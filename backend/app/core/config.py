"""Konfigurasi aplikasi dari environment variable (lihat .env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BACKEND_DIR / "app" / "data"

load_dotenv(BACKEND_DIR / ".env")

_DEV_JWT_SECRET = "dev-only-secret-ganti-di-produksi-0123456789"


@dataclass(frozen=True)
class Settings:
    supabase_url: str = ""
    supabase_secret_key: str = ""
    jwt_secret: str = _DEV_JWT_SECRET
    token_ttl_hours: int = 8
    allowed_origins: list[str] = field(default_factory=lambda: ["http://localhost:5173"])
    evaluation_minutes: int = 30
    submit_grace_seconds: int = 120
    local_data_dir: Path = BACKEND_DIR / ".localdata"
    login_max_failures: int = 5
    login_lock_seconds: int = 300
    anthropic_api_key: str = ""
    tutor_model: str = "claude-opus-5-5"
    tutor_max_requests: int = 30
    groq_api_key: str = ""
    groq_models: tuple[str, ...] = ()
    cron_secret: str = ""
    admin_password: str = ""
    # Lab Gemini Live: HANYA pengujian lokal oleh pengembang dewasa (lihat docs/live-lab.md).
    gemini_api_key: str = ""
    live_lab_enabled: bool = False
    live_lab_passcode: str = ""
    live_voice: str = ""
    on_vercel: bool = False
    # Staging = Vercel Preview (VERCEL_ENV=preview): tidak pernah memakai database produksi (lihat load_settings).
    staging: bool = False
    staging_origin_regex: str = ""

    @property
    def storage_mode(self) -> str:
        return "supabase" if self.supabase_url and self.supabase_secret_key else "local"

    def validate(self) -> None:
        if self.storage_mode == "supabase":
            if self.jwt_secret == _DEV_JWT_SECRET or len(self.jwt_secret) < 32:
                raise RuntimeError(
                    "APP_JWT_SECRET wajib diisi (minimal 32 karakter acak) saat memakai Supabase."
                )


# Domain frontend Preview di Vercel (proyek belajar-kubus-balok, tim rizki-ae58).
STAGING_ORIGIN_REGEX = r"https://belajar-kubus-balok(-git-[a-z0-9-]+|-[a-z0-9]+)-rizki-ae58\.vercel\.app"


def load_settings() -> Settings:
    env = os.environ
    origins = [o.strip().rstrip("/") for o in env.get("ALLOWED_ORIGINS", "http://localhost:5173").split(",")]
    # Pengaman staging: deployment Preview Vercel TIDAK memakai Supabase (data siswa sungguhan) kecuali diizinkan
    # eksplisit dengan STAGING_USE_SUPABASE=1 (mis. proyek Supabase staging terpisah). Data fiktif di /tmp.
    staging = env.get("VERCEL_ENV", "").strip() == "preview"
    use_db = not staging or env.get("STAGING_USE_SUPABASE", "").strip() == "1"
    default_dir = "/tmp/kb-staging" if staging else str(BACKEND_DIR / ".localdata")
    return Settings(
        supabase_url=env.get("SUPABASE_URL", "").strip().rstrip("/") if use_db else "",
        supabase_secret_key=env.get("SUPABASE_SECRET_KEY", "").strip() if use_db else "",
        staging=staging,
        staging_origin_regex=STAGING_ORIGIN_REGEX if staging else "",
        jwt_secret=env.get("APP_JWT_SECRET", "").strip() or _DEV_JWT_SECRET,
        token_ttl_hours=int(env.get("TOKEN_TTL_HOURS", "8")),
        allowed_origins=[o for o in origins if o],
        evaluation_minutes=int(env.get("EVALUATION_MINUTES", "30")),
        local_data_dir=Path(env.get("LOCAL_DATA_DIR", default_dir)),
        anthropic_api_key=env.get("ANTHROPIC_API_KEY", "").strip(),
        tutor_model=env.get("TUTOR_MODEL", "claude-opus-5-5").strip() or "claude-opus-5-5",
        tutor_max_requests=int(env.get("TUTOR_MAX_REQUESTS", "30")),
        groq_api_key=env.get("GROQ_API_KEY", "").strip(),
        groq_models=tuple(m.strip() for m in env.get("GROQ_MODELS", "").split(",") if m.strip()),
        cron_secret=env.get("CRON_SECRET", "").strip(),
        admin_password=env.get("ADMIN_PASSWORD", "").strip(),
        gemini_api_key=env.get("GEMINI_API_KEY", "").strip(),
        live_lab_enabled=env.get("LIVE_LAB_ENABLED", "").strip().lower() in ("1", "true", "yes"),
        live_lab_passcode=env.get("LIVE_LAB_PASSCODE", "").strip(),
        live_voice=env.get("LIVE_VOICE", "").strip(),
        on_vercel=bool(env.get("VERCEL", "").strip()),
    )
