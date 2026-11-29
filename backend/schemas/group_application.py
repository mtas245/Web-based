"""Contracts for submitting a subset of lessons. Application is pending, not an offer."""
from datetime import datetime
from pydantic import BaseModel, Field
from models.group_application import GroupApplicationStatus


class GroupApplicationCreate(BaseModel):
    unit_ids: list[int] = Field(min_length=1, max_length=20)


class GroupApplicationRead(BaseModel):
    id: int
    group_id: int
    teacher_id: int
    teacher_name: str
    status: GroupApplicationStatus
    created_at: datetime
    unit_ids: list[int]
