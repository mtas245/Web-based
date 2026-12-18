"""Partial applications to a subset of lessons within an assignment group.

Application status is pending only in this increment. Offers and placements require
a separate state machine so no pending application can silently fill a unit.
"""
from datetime import datetime
from enum import Enum
from typing import Optional

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class GroupApplicationStatus(str, Enum):
    PENDING = "pending"
    WITHDRAWN = "withdrawn"


class GroupApplication(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint("group_id", "teacher_id", name="uq_group_application_teacher"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: int = Field(foreign_key="assignmentgroup.id", index=True)
    teacher_id: int = Field(foreign_key="user.id", index=True)
    status: GroupApplicationStatus = Field(default=GroupApplicationStatus.PENDING)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class GroupApplicationUnit(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint("application_id", "unit_id", name="uq_group_application_unit"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    application_id: int = Field(foreign_key="groupapplication.id", index=True)
    unit_id: int = Field(foreign_key="teachingunit.id", index=True)
