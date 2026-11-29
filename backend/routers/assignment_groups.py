"""Multi-lesson assignment APIs; no application or offer actions yet."""
from fastapi import APIRouter, Depends
from sqlmodel import Session

from core.dependencies import require_admin, require_teacher
from database import get_db
from models.user import User
from schemas.teaching_unit import AssignmentGroupCreate, AssignmentGroupRead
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
