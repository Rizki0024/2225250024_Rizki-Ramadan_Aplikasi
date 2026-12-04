"""Cron keep-alive: menjaga proyek Supabase gratis tetap aktif."""
import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.repository.supabase import SupabaseRepository


def _app(tmp_path, **kw):
    return create_app(Settings(local_data_dir=tmp_path, allowed_origins=["http://localhost:5173"], **kw))


def test_keepalive_requires_cron_secret_when_set(tmp_path):
    c = TestClient(_app(tmp_path, cron_secret="rahasia-cron"))
    assert c.get("/api/keepalive").status_code == 401
    assert c.get("/api/keepalive", headers={"Authorization": "Bearer salah"}).status_code == 401
    r = c.get("/api/keepalive", headers={"Authorization": "Bearer rahasia-cron"})
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_keepalive_reports_503_when_database_paused(tmp_path):
    app = _app(tmp_path)
    repo = SupabaseRepository("https://contoh.supabase.co", "sb_secret_palsu")

    def boom(request):
        raise httpx.ConnectError("Could not resolve host", request=request)
    repo._client = httpx.Client(base_url="https://contoh.supabase.co/rest/v1", transport=httpx.MockTransport(boom))
    app.state.repo = repo
    r = TestClient(app).get("/api/keepalive")
    assert r.status_code == 503 and "tidak dapat dihubungi" in r.json()["detail"]


def test_supabase_ping_queries_without_cache():
    seen = []
    repo = SupabaseRepository("https://contoh.supabase.co", "sb_secret_palsu")
    repo._client = httpx.Client(base_url="https://contoh.supabase.co/rest/v1",
                                transport=httpx.MockTransport(lambda req: (seen.append(req.url.path), httpx.Response(200, json=[]))[1]))
    repo.ping(); repo.ping()
    assert seen == ["/rest/v1/materials", "/rest/v1/materials"]
