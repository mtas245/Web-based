"""Request and response contracts for lesson-level offers."""
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field

from models.group_offer import OfferStatus
from schemas.teaching_unit import TeachingUnitRead


class GroupOfferCreate(BaseModel):
    unit_ids: list[int]
    units: list[TeachingUnitRead] = Field(min_length=1, max_length=20)
    note: Optional[str] = Field(default=None, max_length=1000)


class GroupOfferRead(BaseModel):
    id: int
    application_id: int
    group_id: int
    teacher_id: int
    teacher_name: str
    offered_by: int
    status: OfferStatus
    note: Optional[str]
    created_at: datetime
    responded_at: Optional[datetime]
    unit_ids: list[int]
