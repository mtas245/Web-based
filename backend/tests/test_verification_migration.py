"""Verification schema migration remains non-destructive and repeatable."""
from sqlalchemy import inspect, text
from sqlmodel import SQLModel, create_engine

from models.user import User
from models.subject import Subject
from models.school import School
from models.verification import (
    UserAccountState, TeacherVerification, VerifiedQualification, VerificationReview,
)
from services.schema_migrations import apply_verification_v1, VERSION, TABLES


def test_versioned_verification_migration_is_idempotent(tmp_path):
    engine = create_engine("sqlite:///" + str(tmp_path / "legacy.db"))
    legacy_tables = [t for t in SQLModel.metadata.sorted_tables if t not in set(TABLES)]
    SQLModel.metadata.create_all(engine, tables=legacy_tables)
    with engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO user (full_name, email, hashed_password, role, is_approved, created_at) "
            "VALUES ('Legacy Teacher', 'legacy@example.test', 'hash', 'teacher', 1, CURRENT_TIMESTAMP)"
        ))
    apply_verification_v1(engine)
    apply_verification_v1(engine)
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = :version"
        ), {"version": VERSION}).scalar_one() == 1
        assert connection.execute(text(
            "SELECT is_approved FROM user WHERE email = 'legacy@example.test'"
        )).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM verifiedqualification")).scalar_one() == 0
        assert connection.execute(text("SELECT COUNT(*) FROM teacherverification")).scalar_one() == 0
    tables = set(inspect(engine).get_table_names())
    assert {"useraccountstate", "teacherverification", "verifiedqualification",
            "verificationreview"}.issubset(tables)
    engine.dispose()
