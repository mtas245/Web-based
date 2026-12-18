"""Server-authoritative selected-lesson applications.

V2 requires explicit platform verified scopes, unlike the transitional
legacy single-request flow. Creation never changes any lesson status.
"""
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from models.group_application import GroupApplication, GroupApplicationUnit, GroupApplicationStatus
from models.teaching_unit import AssignmentGroup, AssignmentGroupStatus, TeachingUnit, TeachingUnitStatus
from models.verification import TeacherVerification, VerificationStatus
from models.user import User
from schemas.group_application import GroupApplicationRead
from services.verification_service import scopes_for


def serialize(db: Session, application: GroupApplication) -> GroupApplicationRead:
    unit_ids = db.exec(
        select(GroupApplicationUnit.unit_id)
        .where(GroupApplicationUnit.application_id == application.id)
        .order_by(GroupApplicationUnit.id)
    ).all()
    teacher = db.get(User, application.teacher_id)
    return GroupApplicationRead(
        id=application.id, group_id=application.group_id,
        teacher_id=application.teacher_id,
        teacher_name=teacher.full_name if teacher else 'Unknown teacher',
        status=application.status,
        created_at=application.created_at, unit_ids=unit_ids,
    )


def apply_for_units(db: Session, teacher_id: int, group_id: int,
                    unit_ids: list[int]) -> GroupApplicationRead:
    group = db.get(AssignmentGroup, group_id)
    if group is None:
        raise HTTPException(404, detail="Assignment group not found")
    if group.status != AssignmentGroupStatus.OPEN:
        raise HTTPException(409, detail="Assignment group is closed")
    if not unit_ids or len(unit_ids) > 20 or len(unit_ids) != len(set(unit_ids)):
        raise HTTPException(422, detail="Choose 1 to 20 distinct teaching units")

    verification = db.get(TeacherVerification, teacher_id)
    if verification is None or verification.status != VerificationStatus.VERIFIED:
        raise HTTPException(403, detail="Platform qualification verification required")

    approved = {(entry.subject_id, entry.school_level) for entry in scopes_for(db, teacher_id)}
    if not approved:
        raise HTTPException(403, detail="No verified teaching subjects")

    existing = db.exec(
        select(GroupApplication)
        .where(GroupApplication.teacher_id == teacher_id)
        .where(GroupApplication.group_id == group_id)
    ).first()
    if existing:
        raise HTTPException(409, detail="Already applied to this assignment group")

    now = datetime.now()
    units = []
    for unit_id in unit_ids:
        unit = db.get(TeachingUnit, unit_id)
        if unit is None or unit.group_id != group_id:
            raise HTTPException(422, detail="Selected teaching unit does not belong to this group")
        if unit.status != TeachingUnitStatus.OPEN or datetime.combine(unit.date, unit.start_time) <= now:
            raise HTTPException(409, detail="Selected teaching unit is no longer open")
        required_level = "kg" if unit.grade_level in ("KG1", "KG2") else "primary"
        if (unit.subject_id, required_level) not in approved:
            raise HTTPException(403, detail="Selected lesson requires a verified subject and school level")
        units.append(unit)

    # A teacher cannot select overlapping lessons within a single application.
    # This check does not imply a confirmed placement or enforce global scheduling.
    for i, unit in enumerate(units):
        for other in units[i + 1:]:
            if (unit.date == other.date and
                    unit.start_time < other.end_time and other.start_time < unit.end_time):
                raise HTTPException(422, detail="Selected lessons overlap in time")

    try:
        application = GroupApplication(
            group_id=group_id, teacher_id=teacher_id, status=GroupApplicationStatus.PENDING
        )
        db.add(application)
        db.flush()
        for unit in units:
            db.add(GroupApplicationUnit(application_id=application.id, unit_id=unit.id))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, detail="Application already exists or conflicts with another submission") from exc
    except Exception:
        db.rollback()
        raise
    return serialize(db, application)


def teacher_applications(db: Session, teacher_id: int) -> list[GroupApplicationRead]:
    applications = db.exec(
        select(GroupApplication)
        .where(GroupApplication.teacher_id == teacher_id)
        .order_by(GroupApplication.created_at.desc(), GroupApplication.id.desc())
    ).all()
    return [serialize(db, app) for app in applications]


def school_applications(db: Session, school_id: int) -> list[GroupApplicationRead]:
    if school_id is None:
        raise HTTPException(403, detail="School required")
    applications = db.exec(
        select(GroupApplication).join(AssignmentGroup)
        .where(AssignmentGroup.school_id == school_id)
        .order_by(GroupApplication.created_at.desc(), GroupApplication.id.desc())
    ).all()
    return [serialize(db, app) for app in applications]
