"""Multi-lesson assignment, application, and offer workflow endpoints."""
from fastapi import APIRouter, Depends
from sqlmodel import Session

from core.dependencies import require_admin, require_teacher
from database import get_db
from models.user import User
from schemas.teaching_unit import AssignmentGroupCreate, AssignmentGroupRead
from schemas.group_application import GroupApplicationCreate, GroupApplicationRead
from schemas.group_offer import GroupOfferCreate, GroupOfferRead, GroupOfferResponse, AcceptedAssignmentCancellationRequest
from services import group_offer_service
from services import group_application_service
from services import teaching_unit_service

router = APIRouter(prefix="/assignment-groups", tags=["assignment-groups"])


@router.post("/", response_model=AssignmentGroupRead, status_code=201)
def create_assignment_group(
    payload: AssignmentGroupCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return teaching_unit_service.create_group(db, admin.school_id, admin.id, payload)


@router.get("/", response_model=list[AssignmentGroupRead])
def list_school_assignment_groups(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return teaching_unit_service.school_groups(db, admin.school_id)


@router.get("/open", response_model=list[AssignmentGroupRead])
def list_open_assignment_groups(
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """Read-only preview; partial applications and eligibility follow separately."""
    return teaching_unit_service.open_groups(db)


@router.get("/applications/my", response_model=list[GroupApplicationRead])
def my_group_applications(
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    return group_application_service.teacher_applications(db, teacher.id)


@router.get("/applications/school", response_model=list[GroupApplicationRead])
def school_group_applications(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return group_application_service.school_applications(db, admin.school_id)


@router.post("/applications/{application_id}/offer", response_model=GroupOfferRead, status_code=201)
def offer_selected_lessons(
    application_id: int,
    payload: GroupOfferCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return group_offer_service.create_offer(
        db, admin.school_id, admin.id, application_id, payload.unit_ids, payload.note,
    )


@router.get("/offers/school", response_model=list[GroupOfferRead])
def list_school_offers(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return group_offer_service.offers_for_school(db, admin.school_id)


@router.get("/offers/my", response_model=list[GroupOfferRead])
def list_my_offers(
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    return group_offer_service.offers_for_teacher(db, teacher.id)


@router.post("/offers/{offer_id}/accept", response_model=GroupOfferRead)
def accept_offer(
    offer_id: int,
    payload: GroupOfferResponse | None = None,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    return group_offer_service.respond_to_offer(
        db, teacher.id, offer_id, accept=True,
        expected_version=payload.expected_version if payload else None,
    )


@router.post("/offers/{offer_id}/decline", response_model=GroupOfferRead)
def decline_offer(
    offer_id: int,
    payload: GroupOfferResponse | None = None,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    return group_offer_service.respond_to_offer(
        db, teacher.id, offer_id, accept=False,
        expected_version=payload.expected_version if payload else None,
    )


@router.post("/offers/{offer_id}/cancel", response_model=GroupOfferRead)
def cancel_pending_offer(
    offer_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """School only: retract an outstanding offer, never an accepted assignment."""
    return group_offer_service.cancel_pending_offer(db, admin.school_id, offer_id)


@router.post("/offers/{offer_id}/cancel-accepted", response_model=GroupOfferRead)
def cancel_accepted_assignment(
    offer_id: int,
    payload: AcceptedAssignmentCancellationRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Cancel all confirmed lessons of one accepted offer with an audit record."""
    return group_offer_service.cancel_accepted_assignment(
        db, admin.school_id, admin.id, offer_id, payload.reason,
    )


@router.get("/{group_id}", response_model=AssignmentGroupRead)
def get_assignment_group(
    group_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return teaching_unit_service.get_school_group(db, group_id, admin.school_id)


@router.patch("/{group_id}/close", response_model=AssignmentGroupRead)
def close_assignment_group(
    group_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return teaching_unit_service.close_group(db, group_id, admin.school_id)


@router.post("/{group_id}/apply", response_model=GroupApplicationRead, status_code=201)
def apply_for_selected_units(
    group_id: int,
    payload: GroupApplicationCreate,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """Apply for an explicitly selected subset; no lesson is filled yet."""
    return group_application_service.apply_for_units(db, teacher.id, group_id, payload.unit_ids)
