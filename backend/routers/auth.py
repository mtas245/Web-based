from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session, select
from typing import List, Optional

from database import get_db
from core.dependencies import get_current_user
from models.user import User, Role
from services import document_service
from models.school import School
from models.subject import Subject
from models.verification import TeacherType, TeacherVerification, VerificationStatus, TeacherOnboarding, utcnow
from schemas.auth import RegisterRequest, RegisterResponse, TokenResponse, ChangePasswordRequest
from services.auth_service import register_user, authenticate_user, change_password

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/login", response_model=TokenResponse)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Login with email + password, returns JWT."""
    return authenticate_user(form_data.username, form_data.password, db)


@router.post("/register", response_model=RegisterResponse, status_code=201)
async def register(
    full_name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(...),
    password: str = Form(...),
    subjects: Optional[str] = Form(default=""),   # comma-separated subject IDs
    documents: List[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
):
    """
    Register a new teacher account.
    Accepts multipart/form-data so documents can be uploaded alongside the form fields.
    """
    # Parse subject IDs
    subject_ids = []
    if subjects:
        subject_ids = [int(s) for s in subjects.split(",") if s.strip().isdigit()]

    data = RegisterRequest(
        full_name=full_name,
        email=email,
        phone=phone,
        password=password,
        subjects=subject_ids,
    )
    # Reject oversized, invalid, or forged documents before creating an account.
    validated = await document_service.validate_documents(documents)
    saved_ids: list[str] = []
    try:
        user = register_user(data, db, commit=False)
        saved_ids = document_service.save_documents(validated)
        if saved_ids:
            user.documents_path = ",".join(saved_ids)
            db.add(user)
        db.commit()
    except Exception:
        db.rollback()
        document_service.delete_documents(saved_ids)
        raise
    db.refresh(user)

    return RegisterResponse(
        id=user.id,
        email=user.email,
        is_approved=user.is_approved,
        message="Registration successful. Waiting for admin approval.",
    )


@router.post("/change-password", status_code=204)
def change_pwd(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Change the current user's password."""
    change_password(current_user, data.current_password, data.new_password, db)


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return basic info about the currently logged-in user."""
    return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "role": current_user.role,
        "school_id": current_user.school_id,
        "school_name": (school.name if current_user.school_id and (school := db.get(School, current_user.school_id)) else None),
        "is_approved": current_user.is_approved,
        "personal_number": current_user.personal_number,
        "document_ids": document_service.document_ids(current_user) if current_user.role == Role.TEACHER else [],
    }


@router.get("/documents/{teacher_id}/{document_id}")
def get_qualification_document(
    teacher_id: int,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Only the owning teacher or a platform reviewer may read originals."""
    if current_user.role != Role.PLATFORM_ADMIN and not (
        current_user.role == Role.TEACHER and current_user.id == teacher_id
    ):
        raise HTTPException(status_code=403, detail="Document access denied")
    teacher = db.get(User, teacher_id)
    if teacher is None or teacher.role != Role.TEACHER:
        raise HTTPException(status_code=404, detail="Document not found")
    path = document_service.document_file(teacher, document_id)
    media_type = {
        ".pdf": "application/pdf",
        ".png": "image/png",
        ".jpg": "image/jpeg",
    }[path.suffix]
    return FileResponse(
        path=path,
        media_type=media_type,
        filename="qualification-document" + path.suffix,
        content_disposition_type="attachment",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/registration-subjects", response_model=List[dict])
def registration_subjects(db: Session = Depends(get_db)):
    """Read-only public subject catalog for the sign-up wizard."""
    return [
        {"id": subject.id, "name": subject.name, "level": subject.level, "grades": subject.grades}
        for subject in db.exec(select(Subject).order_by(Subject.name)).all()
    ]


@router.post("/register-guided", response_model=RegisterResponse, status_code=201)
async def register_guided(
    full_name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(...),
    password: str = Form(...),
    teacher_type: TeacherType = Form(...),
    institution: str = Form(...),
    program_name: str = Form(...),
    study_semester: Optional[int] = Form(default=None),
    years_experience: int = Form(default=0),
    teaching_notes: Optional[str] = Form(default=None),
    subjects: str = Form(...),
    documents: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    """Create an account and submit evidence for review as one atomic operation.

    Chosen subjects describe preferences, never reviewer-approved qualifications.
    """
    if not full_name.strip() or not institution.strip() or not program_name.strip():
        raise HTTPException(422, detail="Name, institution and program are required")
    if not phone.strip():
        raise HTTPException(422, detail="Phone number is required")
    if len(password) < 8 or len(password.encode("utf-8")) > 72:
        raise HTTPException(422, detail="Password must be 8-72 UTF-8 bytes")
    if not 0 <= years_experience <= 60:
        raise HTTPException(422, detail="Invalid years of experience")
    if len(institution) > 160 or len(program_name) > 160 or len(full_name) > 160:
        raise HTTPException(422, detail="Education fields are too long")
    if teaching_notes and len(teaching_notes) > 1000:
        raise HTTPException(422, detail="Teaching notes are too long")
    if teacher_type == TeacherType.STUDENT:
        if study_semester is None or not 1 <= study_semester <= 14:
            raise HTTPException(422, detail="Student semester must be between 1 and 14")
    elif study_semester is not None:
        raise HTTPException(422, detail="Semester applies only to students")

    parts = [part.strip() for part in subjects.split(",")]
    if not parts or any(not part.isdecimal() for part in parts):
        raise HTTPException(422, detail="Choose valid teaching subjects")
    subject_ids = [int(part) for part in parts]
    if len(subject_ids) > 40 or len(subject_ids) != len(set(subject_ids)):
        raise HTTPException(422, detail="Invalid or duplicate subject preferences")
    for subject_id in subject_ids:
        if db.get(Subject, subject_id) is None:
            raise HTTPException(422, detail="Unknown teaching subject")

    if not documents or not any(item.filename for item in documents):
        raise HTTPException(422, detail="At least one qualification document is required")
    validated = await document_service.validate_documents(documents)
    if not validated:
        raise HTTPException(422, detail="At least one qualification document is required")

    data = RegisterRequest(
        full_name=full_name.strip(),
        email=email.strip(),
        phone=phone.strip(),
        password=password,
        subjects=subject_ids,
    )
    saved_ids: list[str] = []
    try:
        user = register_user(data, db, commit=False)
        db.add(TeacherOnboarding(
            user_id=user.id,
            institution=institution.strip(),
            program_name=program_name.strip(),
            study_semester=study_semester,
            years_experience=years_experience,
            teaching_notes=teaching_notes.strip() if teaching_notes else None,
        ))
        db.add(TeacherVerification(
            user_id=user.id, teacher_type=teacher_type,
            status=VerificationStatus.PENDING_REVIEW,
            submitted_at=utcnow(),
        ))
        saved_ids = document_service.save_documents(validated)
        user.documents_path = ",".join(saved_ids)
        db.add(user)
        db.commit()
    except Exception:
        db.rollback()
        document_service.delete_documents(saved_ids)
        raise
    db.refresh(user)
    return RegisterResponse(
        id=user.id, email=user.email, is_approved=False,
        message="Registration received; qualification verification is pending.",
    )
