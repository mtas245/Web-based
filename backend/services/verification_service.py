"""Verification workflow. All decisions and scopes are server-owned."""
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlmodel import Session, select

from models.user import User, Role
from models.subject import Subject, UserSubject
from models.verification import (
    AccountStatus, QualificationStatus, TeacherType, TeacherVerification,
    UserAccountState, VerificationReview, VerificationStatus,
    VerifiedQualification, TeacherOnboarding,
)
from services import document_service


def utcnow():
    return datetime.now(timezone.utc)


def account_is_active(db: Session, user_id: int) -> bool:
    state = db.get(UserAccountState, user_id)
    return state is None or state.status == AccountStatus.ACTIVE


def verification_for(db: Session, user_id: int) -> TeacherVerification:
    profile = db.get(TeacherVerification, user_id)
    if profile is None:
        profile = TeacherVerification(user_id=user_id)
        db.add(profile)
        db.flush()
    return profile


def scopes_for(db: Session, user_id: int) -> list[VerifiedQualification]:
    return db.exec(
        select(VerifiedQualification)
        .where(VerifiedQualification.teacher_id == user_id)
        .where(VerifiedQualification.status == QualificationStatus.VERIFIED)
    ).all()


def serialize(db: Session, teacher: User) -> dict:
    verification = db.get(TeacherVerification, teacher.id)
    state = db.get(UserAccountState, teacher.id)
    education = db.get(TeacherOnboarding, teacher.id)
    preferences = db.exec(select(UserSubject.subject_id).where(UserSubject.user_id == teacher.id)).all()
    return {
        "teacher_id": teacher.id,
        "teacher_type": verification.teacher_type if verification else None,
        "verification_status": verification.status if verification else VerificationStatus.DRAFT,
        "account_status": state.status if state else AccountStatus.ACTIVE,
        "review_message": verification.review_message if verification else None,
        "submitted_at": verification.submitted_at if verification else None,
        "reviewed_at": verification.reviewed_at if verification else None,
        "document_ids": document_service.document_ids(teacher),
        "education": {
            "institution": education.institution,
            "program_name": education.program_name,
            "study_semester": education.study_semester,
            "years_experience": education.years_experience,
            "teaching_notes": education.teaching_notes,
        } if education else None,
        "preferred_subject_ids": preferences,
        "verified_scopes": [
            {"subject_id": entry.subject_id, "school_level": entry.school_level}
            for entry in scopes_for(db, teacher.id)
        ],
    }


def submit(db: Session, teacher: User, teacher_type: TeacherType) -> dict:
    if not account_is_active(db, teacher.id):
        raise HTTPException(403, detail="Account is suspended")
    profile = verification_for(db, teacher.id)
    if profile.status not in (VerificationStatus.DRAFT, VerificationStatus.CHANGES_REQUESTED, VerificationStatus.REJECTED):
        raise HTTPException(409, detail="Verification cannot be submitted in this state")
    if not document_service.document_ids(teacher):
        raise HTTPException(422, detail="Upload at least one qualification document first")
    profile.teacher_type = teacher_type
    profile.status = VerificationStatus.PENDING_REVIEW
    profile.submitted_at = utcnow()
    profile.review_message = None
    profile.updated_at = utcnow()
    db.add(profile)
    db.commit()
    return serialize(db, teacher)


def decide(db: Session, teacher: User, reviewer: User, decision: VerificationStatus,
           scopes: list[tuple[int, str]], note: str | None) -> dict:
    if teacher.role != Role.TEACHER:
        raise HTTPException(404, detail="Teacher not found")
    profile = db.get(TeacherVerification, teacher.id)
    if profile is None or profile.status != VerificationStatus.PENDING_REVIEW:
        raise HTTPException(409, detail="Teacher has no pending verification")
    if not account_is_active(db, teacher.id):
        raise HTTPException(409, detail="Suspended account cannot be verified")
    if decision not in (VerificationStatus.VERIFIED, VerificationStatus.CHANGES_REQUESTED, VerificationStatus.REJECTED):
        raise HTTPException(422, detail="Invalid review decision")
    if decision == VerificationStatus.VERIFIED:
        if not scopes:
            raise HTTPException(422, detail="Verified scope is required")
        if not document_service.document_ids(teacher):
            raise HTTPException(422, detail="Qualification evidence is required")
        if len(scopes) != len(set(scopes)):
            raise HTTPException(422, detail="Duplicate qualification scopes")
        for subject_id, school_level in scopes:
            subject = db.get(Subject, subject_id)
            if subject is None or school_level not in ("primary", "kg") or subject.level != school_level:
                raise HTTPException(422, detail="Invalid subject and school level combination")
    elif scopes:
        raise HTTPException(422, detail="Only verified decisions may grant qualifications")
    elif not note or not note.strip():
        raise HTTPException(422, detail="A reason is required for this review decision")

    # Replace any earlier verified scope with the reviewer's explicit current decision.
    previous = db.exec(
        select(VerifiedQualification)
        .where(VerifiedQualification.teacher_id == teacher.id)
        .where(VerifiedQualification.status == QualificationStatus.VERIFIED)
    ).all()
    now = utcnow()
    requested = set(scopes) if decision == VerificationStatus.VERIFIED else set()
    for entry in previous:
        if (entry.subject_id, entry.school_level) not in requested:
            entry.status = QualificationStatus.REVOKED
            entry.revoked_at = now
            db.add(entry)
    for subject_id, school_level in requested:
        existing = db.exec(
            select(VerifiedQualification)
            .where(VerifiedQualification.teacher_id == teacher.id)
            .where(VerifiedQualification.subject_id == subject_id)
            .where(VerifiedQualification.school_level == school_level)
        ).first()
        if existing:
            existing.status = QualificationStatus.VERIFIED
            existing.verified_by = reviewer.id
            existing.verified_at = now
            existing.revoked_at = None
            db.add(existing)
        else:
            db.add(VerifiedQualification(
                teacher_id=teacher.id, subject_id=subject_id,
                school_level=school_level, verified_by=reviewer.id,
            ))
    profile.status = decision
    profile.reviewed_at = now
    profile.reviewed_by = reviewer.id
    profile.review_message = note.strip() if note else None
    profile.updated_at = now
    db.add(profile)
    db.add(VerificationReview(
        teacher_id=teacher.id, reviewer_id=reviewer.id,
        decision=decision, note=profile.review_message,
    ))
    # Legacy compatibility only: no new teaching access unless verified.
    teacher.is_approved = decision == VerificationStatus.VERIFIED
    db.add(teacher)
    db.commit()
    return serialize(db, teacher)


def set_account_status(db: Session, user: User, status: AccountStatus) -> dict:
    state = db.get(UserAccountState, user.id)
    if state is None:
        state = UserAccountState(user_id=user.id)
    state.status = status
    state.updated_at = utcnow()
    db.add(state)
    db.commit()
    return {"user_id": user.id, "account_status": state.status}
