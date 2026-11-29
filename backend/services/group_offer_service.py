"""Safe offer -> acceptance -> placement transitions for lesson groups.

A successful acceptance is the sole operation that fills lessons. Flush the
offer status first to acquire SQLite's single-writer lock before checking
confirmed placements, then commit all allocations in one transaction.
"""
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy import text
from sqlmodel import Session, select

from models.group_application import GroupApplication, GroupApplicationUnit, GroupApplicationStatus
from models.group_offer import GroupOffer, GroupOfferUnit, TeachingUnitPlacement, OfferStatus
from models.teaching_unit import AssignmentGroup, AssignmentGroupStatus, TeachingUnit, TeachingUnitStatus
from models.user import User
from models.verification import TeacherVerification, VerificationStatus
from models.request import SubstituteRequest
from models.application import Application, ApplicationStatus
from schemas.group_offer import GroupOfferRead
from schemas.teaching_unit import TeachingUnitRead
from services.verification_service import scopes_for


def _offer_units(db: Session, offer_id: int) -> list[int]:
    return db.exec(
        select(GroupOfferUnit.unit_id)
        .where(GroupOfferUnit.offer_id == offer_id)
        .order_by(GroupOfferUnit.id)
    ).all()


def serialize(db: Session, offer: GroupOffer) -> GroupOfferRead:
    teacher = db.get(User, offer.teacher_id)
    unit_ids = _offer_units(db, offer.id)
    units = [db.get(TeachingUnit, unit_id) for unit_id in unit_ids]
    return GroupOfferRead(
        id=offer.id, application_id=offer.application_id,
        group_id=offer.group_id, teacher_id=offer.teacher_id,
        teacher_name=teacher.full_name if teacher else "Unknown teacher",
        offered_by=offer.offered_by, status=offer.status, note=offer.note,
        created_at=offer.created_at, responded_at=offer.responded_at,
        unit_ids=unit_ids,
        units=[TeachingUnitRead.model_validate(unit, from_attributes=True) for unit in units if unit is not None],
    )


def create_offer(db: Session, school_id: int, admin_id: int,
                 application_id: int, unit_ids: list[int], note: str | None) -> GroupOfferRead:
    application = db.get(GroupApplication, application_id)
    if application is None:
        raise HTTPException(404, detail="Group application not found")
    group = db.get(AssignmentGroup, application.group_id)
    if group is None or group.school_id != school_id:
        raise HTTPException(404, detail="Group application not found")
    if group.status != AssignmentGroupStatus.OPEN or application.status != GroupApplicationStatus.PENDING:
        raise HTTPException(409, detail="Group or application is not open")
    if not unit_ids or len(unit_ids) > 20 or len(unit_ids) != len(set(unit_ids)):
        raise HTTPException(422, detail="Choose 1 to 20 distinct lessons")
    if db.exec(select(GroupOffer).where(GroupOffer.application_id == application_id)).first():
        raise HTTPException(409, detail="An offer already exists for this application")

    requested = set(unit_ids)
    applied = set(db.exec(
        select(GroupApplicationUnit.unit_id)
        .where(GroupApplicationUnit.application_id == application_id)
    ).all())
    if not requested.issubset(applied):
        raise HTTPException(422, detail="Cannot offer lessons outside the application")
    now = datetime.now()
    for unit_id in unit_ids:
        unit = db.get(TeachingUnit, unit_id)
        if unit is None or unit.group_id != group.id or unit.status != TeachingUnitStatus.OPEN:
            raise HTTPException(409, detail="Lesson is no longer available")
        if datetime.combine(unit.date, unit.start_time) <= now:
            raise HTTPException(409, detail="Cannot offer a past lesson")
        if db.exec(select(TeachingUnitPlacement).where(
            TeachingUnitPlacement.unit_id == unit_id
        )).first():
            raise HTTPException(409, detail="Lesson has already been assigned")
    try:
        offer = GroupOffer(
            application_id=application_id, group_id=group.id,
            teacher_id=application.teacher_id, offered_by=admin_id,
            status=OfferStatus.OFFERED, note=note.strip() if note else None,
        )
        db.add(offer)
        db.flush()
        for unit_id in unit_ids:
            db.add(GroupOfferUnit(offer_id=offer.id, unit_id=unit_id))
        db.commit()
        return serialize(db, offer)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, detail="An offer already exists") from exc
    except Exception:
        db.rollback()
        raise


def _assert_teacher_is_still_qualified(db: Session, teacher_id: int, units: list[TeachingUnit]):
    verification = db.get(TeacherVerification, teacher_id)
    if verification is None or verification.status != VerificationStatus.VERIFIED:
        raise HTTPException(403, detail="Teacher must remain verified")
    scopes = {(entry.subject_id, entry.school_level) for entry in scopes_for(db, teacher_id)}
    for unit in units:
        level = "kg" if unit.grade_level in ("KG1", "KG2") else "primary"
        if (unit.subject_id, level) not in scopes:
            raise HTTPException(403, detail="Teacher no longer holds the required qualification")


def _overlap(a, b):
    return a.date == b.date and a.start_time < b.end_time and b.start_time < a.end_time


def _assert_no_confirmed_overlap(db: Session, teacher_id: int, units: list[TeachingUnit]):
    confirmed = db.exec(
        select(TeachingUnit).join(TeachingUnitPlacement, TeachingUnitPlacement.unit_id == TeachingUnit.id)
        .where(TeachingUnitPlacement.teacher_id == teacher_id)
    ).all()
    for unit in units:
        if any(_overlap(unit, other) for other in confirmed):
            raise HTTPException(409, detail="Teacher has a conflicting confirmed teaching unit")
    for index, unit in enumerate(units):
        if any(_overlap(unit, other) for other in units[index + 1:]):
            raise HTTPException(409, detail="Offered teaching units overlap")
    # Also honor confirmed legacy assignments when they have a known time slot.
    legacy = db.exec(
        select(SubstituteRequest).join(Application, Application.request_id == SubstituteRequest.id)
        .where(Application.teacher_id == teacher_id)
        .where(Application.status == ApplicationStatus.APPROVED)
    ).all()
    for request in legacy:
        if not request.time_slot:
            continue
        try:
            start_str, end_str = request.time_slot.split("-")
            start = datetime.strptime(start_str.strip(), "%H:%M").time()
            end = datetime.strptime(end_str.strip(), "%H:%M").time()
        except ValueError:
            continue
        for unit in units:
            if request.date == unit.date and unit.start_time < end and start < unit.end_time:
                raise HTTPException(409, detail="Teacher has a conflicting confirmed legacy assignment")


def respond_to_offer(db: Session, teacher_id: int, offer_id: int, accept: bool) -> GroupOfferRead:
    offer = db.get(GroupOffer, offer_id)
    if offer is None or offer.teacher_id != teacher_id:
        raise HTTPException(404, detail="Offer not found")
    if offer.status != OfferStatus.OFFERED:
        raise HTTPException(409, detail="Offer already processed")
    group = db.get(AssignmentGroup, offer.group_id)
    if group is None or group.status != AssignmentGroupStatus.OPEN:
        raise HTTPException(409, detail="Assignment group is no longer open")

    if not accept:
        try:
            offer.status = OfferStatus.DECLINED
            offer.responded_at = datetime.utcnow()
            db.add(offer)
            db.commit()
            return serialize(db, offer)
        except Exception:
            db.rollback()
            raise

    try:
        # Early write obtains SQLite's writer lock. Conflicting accept requests
        # must serialize before they re-read other placements.
        offer.status = OfferStatus.ACCEPTED
        offer.responded_at = datetime.utcnow()
        db.add(offer)
        db.flush()

        units = []
        now = datetime.now()
        for unit_id in _offer_units(db, offer.id):
            unit = db.get(TeachingUnit, unit_id)
            if unit is None or unit.group_id != group.id or unit.status != TeachingUnitStatus.OPEN:
                raise HTTPException(409, detail="An offered lesson is no longer open")
            if datetime.combine(unit.date, unit.start_time) <= now:
                raise HTTPException(409, detail="An offered lesson has expired")
            units.append(unit)
        if not units:
            raise HTTPException(409, detail="Offer contains no lessons")

        _assert_teacher_is_still_qualified(db, teacher_id, units)
        if db.exec(
            select(TeachingUnitPlacement).where(
                TeachingUnitPlacement.unit_id.in_([unit.id for unit in units])
            )
        ).first():
            raise HTTPException(409, detail="One of these lessons is already assigned")
        _assert_no_confirmed_overlap(db, teacher_id, units)

        # Other still-open offers including an allocated unit become unusable.
        # Cancel the whole competing offer rather than leaving a misleading
        # accept button for a lesson that has already been filled.
        competing = db.exec(
            select(GroupOffer)
            .join(GroupOfferUnit, GroupOfferUnit.offer_id == GroupOffer.id)
            .where(GroupOfferUnit.unit_id.in_([unit.id for unit in units]))
            .where(GroupOffer.id != offer.id)
            .where(GroupOffer.status == OfferStatus.OFFERED)
        ).all()
        for other_offer in competing:
            other_offer.status = OfferStatus.CANCELLED
            other_offer.responded_at = datetime.utcnow()
            db.add(other_offer)

        for unit in units:
            unit.status = TeachingUnitStatus.FILLED
            db.add(unit)
            db.add(TeachingUnitPlacement(
                unit_id=unit.id, offer_id=offer.id, teacher_id=teacher_id,
            ))
        db.commit()
        return serialize(db, offer)
    except HTTPException:
        db.rollback()
        raise
    except (IntegrityError, OperationalError) as exc:
        db.rollback()
        raise HTTPException(409, detail="Offer acceptance conflicted with another assignment") from exc
    except Exception:
        db.rollback()
        raise



def cancel_pending_offer(db: Session, school_id: int, offer_id: int) -> GroupOfferRead:
    """School administrator cancels only a not-yet-accepted offer.

    Acquiring SQLite's writer lock before validating the state serializes this
    operation with teacher acceptance and competing allocation transactions.
    Accepted placements cannot be cancelled through this endpoint.
    """
    if school_id is None:
        raise HTTPException(403, detail="School required")
    try:
        # No-op UPDATE still obtains the SQLite writer lock and causes the
        # subsequent state read to observe the latest committed transition.
        db.exec(
            text("UPDATE groupoffer SET status = status WHERE id = :id"),
            params={"id": offer_id},
        )
        db.expire_all()
        offer = db.get(GroupOffer, offer_id)
        if offer is None:
            raise HTTPException(404, detail="Offer not found")
        group = db.get(AssignmentGroup, offer.group_id)
        if group is None or group.school_id != school_id:
            raise HTTPException(404, detail="Offer not found")
        if offer.status != OfferStatus.OFFERED:
            raise HTTPException(409, detail="Only pending offers can be cancelled")
        offer.status = OfferStatus.CANCELLED
        offer.responded_at = datetime.utcnow()
        db.add(offer)
        db.commit()
        return serialize(db, offer)
    except HTTPException:
        db.rollback()
        raise
    except OperationalError as exc:
        db.rollback()
        raise HTTPException(409, detail="Offer is being processed; please retry") from exc
    except Exception:
        db.rollback()
        raise

def offers_for_teacher(db: Session, teacher_id: int) -> list[GroupOfferRead]:
    offers = db.exec(
        select(GroupOffer).where(GroupOffer.teacher_id == teacher_id)
        .order_by(GroupOffer.created_at.desc(), GroupOffer.id.desc())
    ).all()
    return [serialize(db, offer) for offer in offers]


def offers_for_school(db: Session, school_id: int) -> list[GroupOfferRead]:
    offers = db.exec(
        select(GroupOffer).join(AssignmentGroup, AssignmentGroup.id == GroupOffer.group_id)
        .where(AssignmentGroup.school_id == school_id)
        .order_by(GroupOffer.created_at.desc(), GroupOffer.id.desc())
    ).all()
    return [serialize(db, offer) for offer in offers]
