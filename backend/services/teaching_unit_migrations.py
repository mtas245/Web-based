"""Versioned additive migration for teaching-unit groups.

Safe for existing SubstituteRequest/Application rows; no data conversion occurs.
"""
from sqlalchemy import text

from models.teaching_unit import AssignmentGroup, TeachingUnit

VERSION = "2026_11_teaching_units_v1"
TABLES = (AssignmentGroup.__table__, TeachingUnit.__table__)


def apply_teaching_units_v1(engine) -> None:
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version VARCHAR(128) PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        if connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version=:version"),
            {"version": VERSION},
        ).first():
            return
        for table in TABLES:
            table.create(bind=connection, checkfirst=True)
        connection.execute(text(
            "INSERT INTO schema_migrations (version, applied_at) "
            "VALUES (:version, CURRENT_TIMESTAMP)"
        ), {"version": VERSION})
