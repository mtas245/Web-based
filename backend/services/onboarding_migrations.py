"""Versioned additive onboarding-table migration (v2).

Existing accounts and review records are never reclassified.
"""
from sqlalchemy import text
from models.verification import TeacherOnboarding

VERSION = "2026_11_onboarding_v1"


def apply_onboarding_v1(engine) -> None:
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version VARCHAR(128) PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        already = connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version=:version"),
            {"version": VERSION},
        ).first()
        if already:
            return
        TeacherOnboarding.__table__.create(bind=connection, checkfirst=True)
        connection.execute(
            text("INSERT INTO schema_migrations (version, applied_at) VALUES (:version, CURRENT_TIMESTAMP)"),
            {"version": VERSION},
        )
