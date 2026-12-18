"""Request and response contracts for lesson-level offers."""
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field

from models.group_offer import OfferStatus
from schemas.teaching_unit import TeachingUnitRead


class GroupOfferCreate(BaseModel):
    unit_ids: list[int] = Field(min_length=1, max_length=20)
    note: Optional[str] = Field(default=None, max_length=1000)


class GroupOfferResponse(BaseModel):
    # Required from version 2 onward to prevent a stale page accepting a newer offer.
    expected_version: Optional[int] = Field(default=None, ge=1)


class GroupOfferHistoryRead(BaseModel):
    version: int
    status: OfferStatus
    offered_by: int
    note: Optional[str]
    created_at: datetime
    responded_at: Optional[datetime]
    unit_ids: list[int]
    units: list[TeachingUnitRead]


class AcceptedAssignmentCancellationRead(BaseModel):
    cancelled_by: int
    reason: str
    cancelled_at: datetime
    unit_ids: list[int]


class AcceptedAssignmentCancellationRequest(BaseModel):
    reason: str = Field(min_length=10, max_length=1000)


class GroupOfferRead(BaseModel):
    id: int
    application_id: int
    version: int
    group_id: int
    teacher_id: int
    teacher_name: str
    offered_by: int
    status: OfferStatus
    note: Optional[str]
    created_at: datetime
    responded_at: Optional[datetime]
    unit_ids: list[int]
    units: list[TeachingUnitRead]
    history: list[GroupOfferHistoryRead]
    assignment_cancellation: Optional[AcceptedAssignmentCancellationRead] = None
