"""Versioned schema transition for EduSub v2 verification tables.

Executed after old tables exist and before the application's normal startup.
Adds tables only; does not alter or upgrade legacy is_approved/subject claims.
"""
from sqlalchemy import text

from models.verification import (
    TeacherVerification, UserAccountState, VerificationReview,
    VerifiedQualification,
)

VERSION = "2026_11_verification_v1"
TABLES = (
    UserAccountState.__table__,
    TeacherVerification.__table__,
    VerifiedQualification.__table__,
    VerificationReview.__table__,
)


def apply_verification_v1(engine) -> None:
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version VARCHAR(128) PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        exists = connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version = :version"),
            {"version": VERSION},
        ).first()
        if exists:
            return
        for table in TABLES:
            table.create(bind=connection, checkfirst=True)
        connection.execute(
            text("INSERT INTO schema_migrations (version, applied_at) "
                 "VALUES (:version, CURRENT_TIMESTAMP)"),
            {"version": VERSION},
        )
