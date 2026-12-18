"""Explicit, auditable teacher verification and qualification scopes.

This schema is separate from the legacy User.is_approved and UserSubject fields.
No existing user or self-declared subject is automatically verified.
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from sqlmodel import Field, SQLModel
from sqlalchemy import UniqueConstraint


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AccountStatus(str, Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class TeacherType(str, Enum):
    QUALIFIED = "qualified_teacher"
    STUDENT = "student"


class VerificationStatus(str, Enum):
    DRAFT = "draft"
    PENDING_REVIEW = "pending_review"
    CHANGES_REQUESTED = "changes_requested"
    VERIFIED = "verified"
    REJECTED = "rejected"


class QualificationStatus(str, Enum):
    VERIFIED = "verified"
    REVOKED = "revoked"


class UserAccountState(SQLModel, table=True):
    """Missing rows are treated as active while old accounts are migrated."""
    user_id: int = Field(primary_key=True, foreign_key="user.id")
    status: AccountStatus = Field(default=AccountStatus.ACTIVE)
    updated_at: datetime = Field(default_factory=utcnow)


class TeacherVerification(SQLModel, table=True):
    user_id: int = Field(primary_key=True, foreign_key="user.id")
    teacher_type: Optional[TeacherType] = None
    status: VerificationStatus = Field(default=VerificationStatus.DRAFT)
    submitted_at: Optional[datetime] = None
    reviewed_at: Optional[datetime] = None
    reviewed_by: Optional[int] = Field(default=None, foreign_key="user.id")
    review_message: Optional[str] = None
    updated_at: datetime = Field(default_factory=utcnow)


class VerifiedQualification(SQLModel, table=True):
    """Only a platform reviewer creates or revokes these entries."""
    __table_args__ = (UniqueConstraint("teacher_id", "subject_id", "school_level", name="uq_verified_qualification_scope"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    teacher_id: int = Field(foreign_key="user.id", index=True)
    subject_id: int = Field(foreign_key="subject.id")
    school_level: str
    status: QualificationStatus = Field(default=QualificationStatus.VERIFIED)
    verified_by: int = Field(foreign_key="user.id")
    verified_at: datetime = Field(default_factory=utcnow)
    revoked_at: Optional[datetime] = None


class VerificationReview(SQLModel, table=True):
    """Append-only decision trail; do not delete when status changes."""
    id: Optional[int] = Field(default=None, primary_key=True)
    teacher_id: int = Field(foreign_key="user.id", index=True)
    reviewer_id: int = Field(foreign_key="user.id")
    decision: VerificationStatus
    note: Optional[str] = None
    reviewed_at: datetime = Field(default_factory=utcnow)


class TeacherOnboarding(SQLModel, table=True):
    """Self-declared education and preferences; never treated as verified scopes."""
    user_id: int = Field(primary_key=True, foreign_key="user.id")
    institution: str
    program_name: str
    study_semester: Optional[int] = None
    years_experience: int = Field(default=0)
    teaching_notes: Optional[str] = None
    updated_at: datetime = Field(default_factory=utcnow)
