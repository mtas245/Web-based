"""Add a version counter and immutable historical offer-round snapshots.

SQLite supports additive columns; existing offer IDs, units and placements
remain unchanged. Prior rounds are archived only when a new round is offered.
"""
from sqlalchemy import inspect, text
from models.group_offer import GroupOfferHistory

VERSION = "2026_11_group_offer_history_v1"
TABLES = (GroupOfferHistory.__table__,)


def apply_group_offer_history_v1(engine):
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version VARCHAR(128) PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        if connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version = :v"),
            {"v": VERSION},
        ).first():
            return
        columns = {col["name"] for col in inspect(connection).get_columns("groupoffer")}
        if "version" not in columns:
            connection.execute(text(
                "ALTER TABLE groupoffer ADD COLUMN version INTEGER NOT NULL DEFAULT 1"
            ))
        GroupOfferHistory.__table__.create(bind=connection, checkfirst=True)
        connection.execute(text(
            "INSERT INTO schema_migrations (version, applied_at) "
            "VALUES (:v, CURRENT_TIMESTAMP)"
        ), {"v": VERSION})
