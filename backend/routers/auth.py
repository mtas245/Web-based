from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session
from typing import List, Optional

from database import get_db
from core.dependencies import get_current_user
from models.user import User, Role
from services import document_service
from models.school import School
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
        db.refresh(user)
    except Exception:
        db.rollback()
        document_service.delete_documents(saved_ids)
        raise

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
