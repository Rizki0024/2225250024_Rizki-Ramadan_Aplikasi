"""Titik masuk FastAPI: `uvicorn app.main:app --reload`."""
from __future__ import annotations

import hmac
import logging
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import admin, attempts, auth, evaluations, lessons, materials, practice, tutor
from app.core.config import Settings, load_settings
from app.core.security import LoginLimiter
from app.services.repository import RepositoryUnavailable, build_repository
from app.services.tutor import TutorLimiter

log = logging.getLogger("kubus-balok")

_FIELD_NAMES = {"code": "Kode siswa", "pin": "PIN", "answers": "Jawaban", "level": "Level", "question": "Pertanyaan"}


def _validation_message(exc: RequestValidationError) -> str:
    err = exc.errors()[0] if exc.errors() else {}
    msg = str(err.get("msg", "Data yang dikirim tidak valid."))
    if msg.startswith("Value error, "):
        return msg.removeprefix("Value error, ")
    loc = [p for p in err.get("loc", []) if isinstance(p, str) and p != "body"]
    field = _FIELD_NAMES.get(loc[-1], loc[-1]) if loc else "Data"
    if err.get("type") == "missing":
        return f"{field} wajib diisi."
    if err.get("type") == "uuid_parsing":
        return "Data tidak ditemukan."
    return f"{field} tidak valid."


def _setup_live_lab(app: FastAPI, settings: Settings) -> None:
    """Lab Gemini Live: route hanya didaftarkan bila SEMUA syarat aman terpenuhi (docs/live-lab.md)."""
    if not settings.live_lab_enabled:
        return
    from app.services.live_lab.config import TOKENS_PER_WINDOW, TTS_PER_WINDOW, WINDOW_SECONDS, lab_blockers

    blockers = lab_blockers(settings)
    if blockers:
        log.warning("Lab Gemini Live TIDAK diaktifkan: %s", "; ".join(blockers))
        return
    import httpx

    from app.api.routes import live_lab

    app.state.live_lab_http = httpx.Client(timeout=15.0)
    app.state.live_lab_limiter = TutorLimiter(TOKENS_PER_WINDOW, WINDOW_SECONDS)
    app.state.live_lab_voices = set()
    from app.services.live_lab.tts import Narrator

    app.state.live_lab_tts_limiter = TutorLimiter(TTS_PER_WINDOW, WINDOW_SECONDS)
    app.state.live_lab_narrator = Narrator(settings.gemini_api_key, settings.live_voice or "id-id-tutor-1",
                                           settings.local_data_dir / "tts-cache")
    removed = app.state.live_lab_narrator.purge_non_script_cache()
    if removed:
        log.warning("Cache narasi: %s berkas non-naskah dihapus (kalimat dinamis tidak disimpan permanen).", len(removed))
    app.include_router(live_lab.router)
    log.warning("Lab Gemini Live AKTIF (khusus localhost, pengembang dewasa).")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    settings.validate()

    app = FastAPI(title="Belajar Kubus dan Balok API", version="1.0.0")
    app.state.settings = settings
    app.state.repo = build_repository(settings)
    app.state.login_limiter = LoginLimiter(settings.login_max_failures, settings.login_lock_seconds)
    app.state.tutor_limiter = TutorLimiter(settings.tutor_max_requests, 600)
    # Rantai guru virtual AI: Claude (berbayar, opsional) → Groq (gratis, opsional) → curated (selalu ada).
    app.state.ai_tutors = []
    if settings.anthropic_api_key:
        from app.services.tutor.claude_provider import ClaudeTutor

        app.state.ai_tutors.append(ClaudeTutor(settings.anthropic_api_key, settings.tutor_model))
    if settings.groq_api_key:
        from app.services.tutor.groq_provider import DEFAULT_MODELS, GroqTutor

        app.state.ai_tutors.append(GroqTutor(settings.groq_api_key, settings.groq_models or DEFAULT_MODELS))
    app.state.claude_tutor = next((t for t in app.state.ai_tutors if t.name == "claude"), None)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_origin_regex=settings.staging_origin_regex or None,  # hanya di staging (Preview)
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        status = 404 if any(e.get("type") == "uuid_parsing" for e in exc.errors()) else 422
        return JSONResponse({"detail": _validation_message(exc)}, status_code=status)

    @app.exception_handler(RepositoryUnavailable)
    async def _unavailable(_: Request, exc: RepositoryUnavailable):
        log.error("Database tidak tersedia: %s", exc)
        return JSONResponse({"detail": "Database sedang tidak dapat dihubungi. Coba lagi sebentar."},
                            status_code=503)

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception):
        log.exception("Galat tak terduga: %s", exc)
        return JSONResponse({"detail": "Terjadi galat di server. Coba lagi."}, status_code=500)

    @app.get("/api/health", tags=["health"])
    def health():
        return {"status": "ok", "storage": settings.storage_mode, **({"env": "staging"} if settings.staging else {}),
                "tutor": app.state.ai_tutors[0].name if app.state.ai_tutors else "curated",
                "time": datetime.now(timezone.utc).isoformat()}

    @app.get("/api/keepalive", include_in_schema=False)
    def keepalive(request: Request):
        """Dipanggil Vercel Cron sekali sehari (lihat vercel.json) agar Supabase gratis tidak di-pause karena tidak aktif."""
        if settings.cron_secret and not hmac.compare_digest(
                request.headers.get("authorization", ""), f"Bearer {settings.cron_secret}"):
            return JSONResponse({"detail": "Tidak diizinkan."}, status_code=401)
        app.state.repo.ping()
        return {"status": "ok", "storage": settings.storage_mode}

    @app.get("/", include_in_schema=False)
    def root():
        return {"app": "Belajar Kubus dan Balok API", "docs": "/docs"}

    for r in (auth.router, admin.router, materials.router, lessons.router, tutor.router, evaluations.router, practice.router, attempts.router):
        app.include_router(r)

    _setup_live_lab(app, settings)

    log.info("Mode penyimpanan: %s", settings.storage_mode)
    return app


app = create_app()
