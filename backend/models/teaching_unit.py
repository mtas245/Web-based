"""EduSub v2 teaching-unit groups, separate from legacy SubstituteRequest.

No historical request or application is implicitly converted into a teaching unit.
"""
from datetime import date, datetime, time
from enum import Enum
from typing import Optional

from sqlmodel import Field, SQLModel


class AssignmentGroupStatus(str, Enum):
    OPEN = "open"
    CLOSED = "closed"


class TeachingUnitStatus(str, Enum):
    OPEN = "open"
    FILLED = "filled"
    CLOSED = "closed"


class AssignmentGroup(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    school_id: int = Field(foreign_key="school.id", index=True)
    created_by: int = Field(foreign_key="user.id")
    title: str
    note: Optional[str] = None
    status: AssignmentGroupStatus = Field(default=AssignmentGroupStatus.OPEN)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class TeachingUnit(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: int = Field(foreign_key="assignmentgroup.id", index=True)
    position: int
    date: date
    grade_level: str
    subject_id: int = Field(foreign_key="subject.id")
    start_time: time
    end_time: time
    note: Optional[str] = None
    status: TeachingUnitStatus = Field(default=TeachingUnitStatus.OPEN)
