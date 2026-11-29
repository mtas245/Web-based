"""Teacher verification API: separate identity, review state and trusted scopes."""
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from core.dependencies import get_current_user, require_platform_admin
from database import get_db
from models.user import Role, User
from models.verification import AccountStatus, TeacherType, VerificationStatus, TeacherVerification
from services import document_service, verification_service

router = APIRouter(prefix="/verification", tags=["verification"])


class SubmissionRequest(BaseModel):
    teacher_type: TeacherType


class VerifiedScope(BaseModel):
    subject_id: int = Field(gt=0)
    school_level: Literal["primary", "kg"]


class ReviewRequest(BaseModel):
    decision: VerificationStatus
    scopes: list[VerifiedScope] = Field(default_factory=list)
    note: str | None = Field(default=None, max_length=1000)


class AccountStatusRequest(BaseModel):
    status: AccountStatus


def _teacher(user: User) -> User:
    if user.role != Role.TEACHER:
        raise HTTPException(403, detail="Teacher access required")
    return user


@router.get("/me")
def my_verification(current_user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    return verification_service.serialize(db, _teacher(current_user))


@router.post("/me/documents", status_code=201)
async def upload_verification_documents(
    documents: list[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    teacher = _teacher(current_user)
    if not verification_service.account_is_active(db, teacher.id):
        raise HTTPException(403, detail="Account is suspended")
    profile = db.get(TeacherVerification, teacher.id)
    if profile is not None and profile.status not in (
        VerificationStatus.DRAFT, VerificationStatus.CHANGES_REQUESTED,
        VerificationStatus.REJECTED,
    ):
        raise HTTPException(409, detail="Documents cannot be changed during review")
    existing = document_service.document_ids(teacher)
    if not documents or len(documents) + len(existing) > document_service.MAX_DOCUMENTS:
        raise HTTPException(422, detail="Maximum three qualification documents per teacher")
    validated = await document_service.validate_documents(documents)
    stored: list[str] = []
    try:
        stored = document_service.save_documents(validated)
        # Keep legacy paths for later migration; only new IDs are downloadable.
        teacher.documents_path = ",".join(
            [v for v in (teacher.documents_path or "").split(",") if v] + stored
        )
        db.add(teacher)
        db.commit()
    except Exception:
        db.rollback()
        document_service.delete_documents(stored)
        raise
    return verification_service.serialize(db, teacher)


@router.post("/me/submit")
def submit_for_review(payload: SubmissionRequest,
                      current_user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    return verification_service.submit(db, _teacher(current_user), payload.teacher_type)


@router.get("/pending")
def pending_reviews(_admin: User = Depends(require_platform_admin),
                    db: Session = Depends(get_db)):
    profiles = db.exec(
        select(TeacherVerification).where(
            TeacherVerification.status == VerificationStatus.PENDING_REVIEW
        )
    ).all()
    return [
        verification_service.serialize(db, teacher)
        for profile in profiles
        if (teacher := db.get(User, profile.user_id)) is not None
    ]


@router.get("/{teacher_id}")
def review_details(teacher_id: int,
                   _admin: User = Depends(require_platform_admin),
                   db: Session = Depends(get_db)):
    teacher = db.get(User, teacher_id)
    if teacher is None or teacher.role != Role.TEACHER:
        raise HTTPException(404, detail="Teacher not found")
    return verification_service.serialize(db, teacher)


@router.post("/{teacher_id}/review")
def review_teacher(teacher_id: int, payload: ReviewRequest,
                   admin: User = Depends(require_platform_admin),
                   db: Session = Depends(get_db)):
    teacher = db.get(User, teacher_id)
    if teacher is None or teacher.role != Role.TEACHER:
        raise HTTPException(404, detail="Teacher not found")
    return verification_service.decide(
        db, teacher, admin, payload.decision,
        [(scope.subject_id, scope.school_level) for scope in payload.scopes],
        payload.note,
    )


@router.patch("/accounts/{user_id}/status")
def update_account_status(user_id: int, payload: AccountStatusRequest,
                          _admin: User = Depends(require_platform_admin),
                          db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, detail="User not found")
    if user.role == Role.PLATFORM_ADMIN:
        raise HTTPException(403, detail="Cannot modify platform administrator accounts here")
    return verification_service.set_account_status(db, user, payload.status)
