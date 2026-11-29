"""API contracts for multi-lesson substitute assignments."""
from datetime import date, datetime, time
from typing import Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from models.request import GRADE_LEVELS
from models.teaching_unit import AssignmentGroupStatus, TeachingUnitStatus


class TeachingUnitCreate(BaseModel):
    date: date
    grade_level: str
    subject_id: int = Field(gt=0)
    start_time: time
    end_time: time
    note: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("date")
    @classmethod
    def future_date(cls, value: date) -> date:
        if value < date.today():
            raise ValueError("Teaching unit date must not be in the past")
        return value

    @field_validator("grade_level")
    @classmethod
    def valid_grade(cls, value: str) -> str:
        if value not in GRADE_LEVELS:
            raise ValueError("Invalid grade level")
        return value

    @model_validator(mode="after")
    def valid_time_range(self):
        if self.start_time >= self.end_time:
            raise ValueError("End time must be later than start time")
        if self.start_time.second or self.end_time.second or self.start_time.microsecond or self.end_time.microsecond:
            raise ValueError("Only HH:MM time precision is supported")
        return self


class AssignmentGroupCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    note: Optional[str] = Field(default=None, max_length=1000)
    units: list[TeachingUnitCreate] = Field(min_length=1, max_length=20)

    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title is required")
        return cleaned

    @model_validator(mode="after")
    def no_same_class_overlaps(self):
        units = self.units
        for i, a in enumerate(units):
            for other in units[i + 1:]:
                if a.date == other.date and a.grade_level == other.grade_level and (
                    a.start_time < other.end_time and other.start_time < a.end_time
                ):
                    raise ValueError("Overlapping lessons for the same class in one group")
        return self


class TeachingUnitRead(BaseModel):
    id: int
    date: date
    position: int
    grade_level: str
    subject_id: int
    start_time: time
    end_time: time
    note: Optional[str]
    status: TeachingUnitStatus


class AssignmentGroupRead(BaseModel):
    id: int
    school_id: int
    school_name: Optional[str] = None
    created_by: int
    title: str
    note: Optional[str]
    status: AssignmentGroupStatus
    created_at: datetime
    units: list[TeachingUnitRead]
