"""Explicit offers and confirmed per-unit placements.

No offer by itself fills a lesson. A placement is unique per teaching unit, so
a single lesson cannot be awarded twice even when requests race.
"""
from datetime import datetime
from enum import Enum
from typing import Optional

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class OfferStatus(str, Enum):
    OFFERED = "offered"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    ASSIGNMENT_CANCELLED = "assignment_cancelled"


class GroupOffer(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("application_id", name="uq_one_offer_per_application"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    application_id: int = Field(foreign_key="groupapplication.id", index=True)
    group_id: int = Field(foreign_key="assignmentgroup.id", index=True)
    teacher_id: int = Field(foreign_key="user.id", index=True)
    offered_by: int = Field(foreign_key="user.id")
    status: OfferStatus = Field(default=OfferStatus.OFFERED)
    version: int = Field(default=1, ge=1)
    note: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    responded_at: Optional[datetime] = None


class GroupOfferUnit(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("offer_id", "unit_id", name="uq_offer_unit"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    offer_id: int = Field(foreign_key="groupoffer.id", index=True)
    unit_id: int = Field(foreign_key="teachingunit.id", index=True)


class TeachingUnitPlacement(SQLModel, table=True):
    """Authoritative confirmed assignment; unique unit_id prohibits double-awards."""
    __table_args__ = (UniqueConstraint("unit_id", name="uq_placed_teaching_unit"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    unit_id: int = Field(foreign_key="teachingunit.id", index=True)
    offer_id: int = Field(foreign_key="groupoffer.id", index=True)
    teacher_id: int = Field(foreign_key="user.id", index=True)
    accepted_at: datetime = Field(default_factory=datetime.utcnow)


class GroupOfferHistory(SQLModel, table=True):
    """Immutable snapshot of a finished offer round before a new round starts.

    These records are never updated. The current round stays in GroupOffer.
    """
    __table_args__ = (UniqueConstraint("offer_id", "version", name="uq_group_offer_history_version"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    offer_id: int = Field(foreign_key="groupoffer.id", index=True)
    version: int
    status: OfferStatus
    offered_by: int = Field(foreign_key="user.id")
    note: Optional[str] = None
    created_at: datetime
    responded_at: Optional[datetime] = None
    unit_ids_json: str
    archived_at: datetime = Field(default_factory=datetime.utcnow)



class AcceptedAssignmentCancellation(SQLModel, table=True):
    """Permanent audit record for cancellation of an accepted full offer."""
    __table_args__ = (UniqueConstraint("offer_id", name="uq_cancelled_accepted_offer"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    offer_id: int = Field(foreign_key="groupoffer.id", index=True)
    cancelled_by: int = Field(foreign_key="user.id")
    teacher_id: int = Field(foreign_key="user.id")
    reason: str
    unit_ids_json: str
    cancelled_at: datetime = Field(default_factory=datetime.utcnow)
