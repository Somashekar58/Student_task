from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


Priority = Literal["high", "medium", "low"]


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    email: EmailStr


class UserResponse(BaseModel):
    id: int
    email: EmailStr

    model_config = ConfigDict(from_attributes=True)


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    subject: str = Field(default="General", max_length=100)
    due_date: datetime | None = None
    priority: Priority = "medium"
    estimated_minutes: int = Field(default=60, ge=5, le=1440)
    notes: str | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    subject: str | None = Field(default=None, max_length=100)
    due_date: datetime | None = None
    priority: Priority | None = None
    estimated_minutes: int | None = Field(default=None, ge=5, le=1440)
    is_complete: bool | None = None
    notes: str | None = None


class TaskResponse(BaseModel):
    id: int
    title: str
    subject: str
    due_date: datetime | None
    priority: Priority
    estimated_minutes: int
    is_complete: bool
    notes: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TaskBatchCreate(BaseModel):
    tasks: list[TaskCreate] = Field(min_length=1, max_length=12)


class QuickAddRequest(BaseModel):
    text: str = Field(min_length=3, max_length=1000)
    local_datetime: str = Field(min_length=5, max_length=100)


class BreakdownRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=500)


class BreakdownItem(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    estimated_minutes: int = Field(ge=5, le=1440)
    priority: Priority


class BreakdownResponse(BaseModel):
    subtasks: list[BreakdownItem] = Field(min_length=3, max_length=6)


class ScheduleRequest(BaseModel):
    available_hours: float = Field(gt=0, le=16)
    start_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    fell_behind: bool = False
    local_datetime: str = Field(min_length=5, max_length=100)


class ScheduleBlock(BaseModel):
    start_time: str
    end_time: str
    task_title: str
    focus_tip: str
    break_included: bool


class ScheduleResponse(BaseModel):
    sessions: list[ScheduleBlock]


class StudyAidResponse(BaseModel):
    summary: list[str] = Field(min_length=3, max_length=3)
    key_takeaways: list[str] = Field(min_length=3, max_length=3)
    flashcards: list["Flashcard"] = Field(min_length=5, max_length=5)


class Flashcard(BaseModel):
    question: str
    answer: str


StudyAidResponse.model_rebuild()
