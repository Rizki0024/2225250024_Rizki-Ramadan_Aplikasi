from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.quiz import ReviewItem


class AdminLoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class AdminLoginResponse(BaseModel):
    token: str
    expires_at: datetime
    role: str = "admin"


class AdminEvaluationItem(BaseModel):
    id: str
    student_code: str
    student_nickname: str
    class_name: str | None = None
    score: float | None = None
    correct_count: int | None = None
    wrong_count: int | None = None
    total_questions: int
    duration_seconds: int | None = None
    started_at: datetime
    submitted_at: datetime | None = None
    timed_out: bool = False


class AdminEvaluationSummary(BaseModel):
    total_attempts: int
    unique_students: int
    average_score: float | None = None
    highest_score: float | None = None
    classes: list[str]


class AdminEvaluationsResponse(BaseModel):
    summary: AdminEvaluationSummary
    items: list[AdminEvaluationItem]


class AdminEvaluationDetail(AdminEvaluationItem):
    review: list[ReviewItem]
