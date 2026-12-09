"""Pengaman staging (Vercel Preview): tidak pernah memakai database produksi; produksi tidak berubah."""
import re

from fastapi.testclient import TestClient

from app.core import config as config_module
from app.core.config import load_settings
from app.main import create_app

PROD_ENV = {"SUPABASE_URL": "https://x.supabase.co", "SUPABASE_SECRET_KEY": "sb_secret_x", "APP_JWT_SECRET": "j" * 40,
            "VERCEL": "1"}


def _settings(monkeypatch, **env):
    for k in ("VERCEL_ENV", "STAGING_USE_SUPABASE", "LOCAL_DATA_DIR", "SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.delenv(k, raising=False)
    for k, v in {**PROD_ENV, **env}.items():
        monkeypatch.setenv(k, v)
    return load_settings()


def test_preview_never_uses_supabase(monkeypatch):
    s = _settings(monkeypatch, VERCEL_ENV="preview")
    assert s.storage_mode == "local" and s.staging and s.local_data_dir.as_posix().endswith("/tmp/kb-staging")


def test_preview_can_opt_in_to_separate_staging_db(monkeypatch):
    s = _settings(monkeypatch, VERCEL_ENV="preview", STAGING_USE_SUPABASE="1")
    assert s.storage_mode == "supabase"


def test_production_unchanged(monkeypatch):
    s = _settings(monkeypatch, VERCEL_ENV="production")
    assert s.storage_mode == "supabase" and not s.staging and s.staging_origin_regex == ""


def test_staging_cors_allows_only_preview_frontend(monkeypatch, tmp_path):
    s = _settings(monkeypatch, VERCEL_ENV="preview", LOCAL_DATA_DIR=str(tmp_path))
    rx = re.compile(config_module.STAGING_ORIGIN_REGEX)
    assert rx.fullmatch("https://belajar-kubus-balok-git-stg-rizki-ae58.vercel.app")
    assert rx.fullmatch("https://belajar-kubus-balok-abc123def-rizki-ae58.vercel.app")
    assert not rx.fullmatch("https://evil.vercel.app") and not rx.fullmatch("https://belajar-kubus-balok-git-x-other.vercel.app")
    c = TestClient(create_app(s))
    ok = c.options("/api/health", headers={"Origin": "https://belajar-kubus-balok-git-stg-rizki-ae58.vercel.app",
                                           "Access-Control-Request-Method": "GET"})
    bad = c.options("/api/health", headers={"Origin": "https://evil.vercel.app", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "https://belajar-kubus-balok-git-stg-rizki-ae58.vercel.app"
    assert "access-control-allow-origin" not in bad.headers
    h = c.get("/api/health").json()
    assert h["storage"] == "local" and h["env"] == "staging"
    assert not any(p.startswith("/api/lab") for p in c.get("/openapi.json").json()["paths"])
