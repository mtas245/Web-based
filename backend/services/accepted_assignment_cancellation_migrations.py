"""Additive audit table for cancellation of confirmed group assignments."""
from sqlalchemy import text
from models.group_offer import AcceptedAssignmentCancellation

VERSION = "2026_12_accepted_assignment_cancellation_v1"
TABLES = (AcceptedAssignmentCancellation.__table__,)


def apply_accepted_assignment_cancellation_v1(engine):
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version VARCHAR(128) PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        AcceptedAssignmentCancellation.__table__.create(bind=connection, checkfirst=True)
        connection.execute(text(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) "
            "VALUES (:version, CURRENT_TIMESTAMP)"
        ), {"version": VERSION})
