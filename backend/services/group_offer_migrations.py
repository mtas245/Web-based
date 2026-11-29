"""Additive, repeatable offer and placement schema migration."""
from sqlalchemy import text
from models.group_offer import GroupOffer, GroupOfferUnit, TeachingUnitPlacement

VERSION = "2026_11_group_offers_v1"
TABLES = (GroupOffer.__table__, GroupOfferUnit.__table__, TeachingUnitPlacement.__table__)


def apply_group_offers_v1(engine):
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
            "INSERT INTO schema_migrations (version, applied_at) VALUES (:version, CURRENT_TIMESTAMP)"
        ), {"version": VERSION})
