from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.api.deps import get_current_admin, get_repo, get_settings
from app.core.config import Settings
from app.core.security import create_admin_token, verify_admin_password
from app.schemas.admin import (
    AdminEvaluationDetail,
    AdminEvaluationsResponse,
    AdminEvaluationSummary,
    AdminLoginRequest,
    AdminLoginResponse,
)
from app.services.evaluation import attempt_review
from app.services.repository import Repository

router = APIRouter(prefix="/api/admin", tags=["admin"])

_ADMIN_RATE_KEY = "__ADMIN__"


@router.post("/login", response_model=AdminLoginResponse)
def admin_login(
    body: AdminLoginRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    if not settings.admin_password:
        raise HTTPException(503, "Login guru belum diaktifkan di server. Hubungi pengembang untuk mengatur ADMIN_PASSWORD.")
    limiter = request.app.state.login_limiter
    ip = request.client.host if request.client else "?"
    if limiter.is_locked(_ADMIN_RATE_KEY, ip):
        raise HTTPException(429, "Terlalu banyak percobaan. Coba lagi dalam 5 menit.")

    if not verify_admin_password(body.password, settings.admin_password):
        limiter.record_failure(_ADMIN_RATE_KEY, ip)
        raise HTTPException(401, "Kata sandi guru salah.")

    limiter.reset(_ADMIN_RATE_KEY, ip)
    token, exp = create_admin_token(settings.jwt_secret, settings.token_ttl_hours)
    return AdminLoginResponse(token=token, expires_at=exp)


@router.get("/me")
def admin_me(admin: dict = Depends(get_current_admin)):
    return admin


@router.get("/evaluations", response_model=AdminEvaluationsResponse)
def list_evaluations(
    q: str = Query(default="", max_length=60),
    class_name: str = Query(default="", max_length=40),
    _: dict = Depends(get_current_admin),
    repo: Repository = Depends(get_repo),
):
    rows = repo.list_all_evaluation_attempts()
    classes = sorted({r["class_name"] for r in rows if r.get("class_name")})
    needle = q.strip().lower()
    cls = class_name.strip().lower()
    filtered = [
        r for r in rows
        if (not cls or (r.get("class_name") or "").lower() == cls)
        and (
            not needle
            or needle in (r.get("student_code") or "").lower()
            or needle in (r.get("student_nickname") or "").lower()
        )
    ]
    scores = [float(r["score"]) for r in filtered if r.get("score") is not None]
    summary = AdminEvaluationSummary(
        total_attempts=len(filtered),
        unique_students=len({r["student_code"] for r in filtered}),
        average_score=round(sum(scores) / len(scores), 2) if scores else None,
        highest_score=max(scores) if scores else None,
        classes=classes,
    )
    return AdminEvaluationsResponse(summary=summary, items=filtered)


@router.get("/evaluations/{attempt_id}", response_model=AdminEvaluationDetail)
def get_evaluation_detail(
    attempt_id: UUID,
    _: dict = Depends(get_current_admin),
    repo: Repository = Depends(get_repo),
):
    attempt = repo.get_evaluation_attempt_for_admin(str(attempt_id))
    if not attempt:
        raise HTTPException(404, "Data evaluasi tidak ditemukan.")
    return {**attempt, "review": attempt_review(repo, attempt)}
