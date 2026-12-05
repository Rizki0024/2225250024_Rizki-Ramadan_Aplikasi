"""Lab Gemini Live: pagar keamanan, isi token terkunci, pembatas — dengan HTTP tiruan (tanpa internet)."""
import json
from datetime import datetime, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.live_lab import config as cfg
from app.services.live_lab.config import lab_blockers
from app.services.live_lab.instructions import system_instruction
from app.services.live_lab.tokens import create_token, session_setup

PASS = "kode-lab-rahasia-123"
LOCAL = ("127.0.0.1", 50000)


def lab_settings(tmp_path, **kw):
    base = dict(local_data_dir=tmp_path, allowed_origins=["http://localhost:5173"], live_lab_enabled=True,
                gemini_api_key="kunci-palsu", live_lab_passcode=PASS)
    base.update(kw)
    return Settings(**base)


class FakeGoogle:
    """Meniru REST Gemini: auth_tokens & voices. Mencatat permintaan."""

    def __init__(self, voices=None, token_status=200):
        self.calls = []
        self.voices = voices if voices is not None else {"id-ID": [{"id": "voices/Sari1", "displayName": "Sari1",
                                                                     "description": "Hangat", "pitch": "medium",
                                                                     "languageCode": "id-ID"}]}
        self.token_status = token_status

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else None
        self.calls.append({"method": request.method, "path": request.url.path, "params": dict(request.url.params),
                           "multi": request.url.params.multi_items(), "key": request.headers.get("x-goog-api-key"),
                           "json": body})
        if request.url.path.endswith("/auth_tokens"):
            if self.token_status != 200:
                return httpx.Response(self.token_status, json={"error": {"message": "ditolak"}})
            return httpx.Response(200, json={"name": "auth_tokens/abc123"})
        if request.url.path.endswith("/voices"):
            lang = request.url.params.get("language_code")
            return httpx.Response(200, json={"voices": self.voices.get(lang or "*", [])})
        return httpx.Response(404)

    def client(self):
        return httpx.Client(transport=httpx.MockTransport(self.handler))


def lab_client(tmp_path, fake=None, **kw):
    app = create_app(lab_settings(tmp_path, **kw))
    fake = fake or FakeGoogle()
    if hasattr(app.state, "live_lab_http"):
        app.state.live_lab_http = fake.client()
    return TestClient(app, client=LOCAL), fake, app


def paths(app):
    return {p for p in TestClient(app).get("/openapi.json").json()["paths"]}


# ---------- pagar: kapan lab TIDAK aktif ----------
@pytest.mark.parametrize("kw, reason", [
    ({"live_lab_enabled": False}, "LIVE_LAB_ENABLED"),
    ({"gemini_api_key": ""}, "GEMINI_API_KEY"),
    ({"live_lab_passcode": "pendek"}, "LIVE_LAB_PASSCODE"),
    ({"supabase_url": "https://x.supabase.co", "supabase_secret_key": "sb_secret_x",
      "jwt_secret": "j" * 40}, "Supabase"),
    ({"on_vercel": True}, "Vercel"),
])
def test_lab_disabled_unless_every_condition_met(tmp_path, kw, reason):
    s = lab_settings(tmp_path, **kw)
    assert any(reason in r for r in lab_blockers(s))
    if "supabase_url" in kw:
        return  # create_app akan mencoba Supabase sungguhan; cukup uji lab_blockers
    app = create_app(s)
    assert not any(p.startswith("/api/lab") for p in paths(app))
    assert TestClient(app, client=LOCAL).post("/api/lab/live/status", json={"passcode": PASS}).status_code == 404


def test_default_app_has_no_lab_routes(tmp_path):
    app = create_app(Settings(local_data_dir=tmp_path, allowed_origins=["http://localhost:5173"]))
    assert not any(p.startswith("/api/lab") for p in paths(app))


def test_lab_enabled_locally(tmp_path):
    c, _, app = lab_client(tmp_path)
    assert {"/api/lab/live/status", "/api/lab/live/voices", "/api/lab/live/token"} <= paths(app)
    r = c.post("/api/lab/live/status", json={"passcode": PASS})
    assert r.status_code == 200 and r.json()["model"] == "gemini-4-live" and r.json()["language"] == "id-ID"


# ---------- pagar per permintaan ----------
def test_rejects_non_localhost_and_proxied_requests(tmp_path):
    _, _, app = lab_client(tmp_path)
    remote = TestClient(app, client=("192.168.1.20", 5000))
    assert remote.post("/api/lab/live/status", json={"passcode": PASS}).status_code == 403
    local = TestClient(app, client=LOCAL)
    r = local.post("/api/lab/live/status", json={"passcode": PASS}, headers={"X-Forwarded-For": "203.0.113.9"})
    assert r.status_code == 403


def test_rejects_wrong_passcode(tmp_path):
    c, fake, _ = lab_client(tmp_path)
    for path in ("/status", "/voices", "/token"):
        assert c.post("/api/lab/live" + path, json={"passcode": "salah-salah-salah"}).status_code == 401
    assert fake.calls == []  # tidak ada panggilan ke Google tanpa kode akses


# ---------- token ----------
def test_token_locks_model_voice_language_and_never_returns_api_key(tmp_path):
    c, fake, _ = lab_client(tmp_path)
    c.post("/api/lab/live/voices", json={"passcode": PASS})
    r = c.post("/api/lab/live/token", json={"passcode": PASS, "voice": "Sari1"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["token"] == "auth_tokens/abc123" and out["model"] == "gemini-4-live" and out["voice"] == "Sari1"
    assert "kunci-palsu" not in r.text
    call = fake.calls[-1]
    assert call["path"] == "/v1beta/auth_tokens" and call["key"] == "kunci-palsu"
    body = call["json"]
    assert body["uses"] == 1
    setup = body["bidiGenerateContentSetup"]
    # semua field setup yang dikirim harus terkunci; hanya sessionResumption yang boleh diisi browser
    mask = body["fieldMask"].split(",")
    assert set(setup) == set(mask) and "sessionResumption" not in mask
    assert setup["model"] == "models/gemini-4-live"
    assert setup["generationConfig"]["responseModalities"] == ["AUDIO"]
    speech = setup["generationConfig"]["speechConfig"]
    assert speech["languageCode"] == "id-ID" and speech["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"] == "Sari1"
    assert setup["inputAudioTranscription"] and setup["outputAudioTranscription"]
    assert setup["realtimeInputConfig"]["activityHandling"] == "START_OF_ACTIVITY_INTERRUPTS"
    assert "sessionResumption" not in setup and "slidingWindow" in setup["contextWindowCompression"]


def test_token_times():
    fake = FakeGoogle()
    now = datetime(2026, 12, 4, 10, 0, 0, tzinfo=timezone.utc)
    out = create_token(fake.client(), "k", "Sari1", None, now=now)
    body = fake.calls[0]["json"]
    assert body["expireTime"] == "2026-12-04T10:30:00Z" and body["newSessionExpireTime"] == "2026-12-04T10:01:00Z"
    assert out["expires_at"] == "2026-12-04T10:30:00Z"


def test_token_requires_known_voice(tmp_path):
    c, _, _ = lab_client(tmp_path)
    assert c.post("/api/lab/live/token", json={"passcode": PASS}).status_code == 400  # belum memilih suara
    c.post("/api/lab/live/voices", json={"passcode": PASS})
    assert c.post("/api/lab/live/token", json={"passcode": PASS, "voice": "SuaraLain"}).status_code == 400
    assert c.post("/api/lab/live/token", json={"passcode": PASS, "voice": "../x"}).status_code == 400


def test_token_uses_lesson_context_only_when_valid(tmp_path):
    c, fake, _ = lab_client(tmp_path, live_voice="Sari1")
    r = c.post("/api/lab/live/token", json={"passcode": PASS, "lesson_slug": "kubus", "segment_id": "kub-3"})
    assert r.status_code == 200
    text = fake.calls[-1]["json"]["bidiGenerateContentSetup"]["systemInstruction"]["parts"][0]["text"]
    assert "Pelajaran: Luas Permukaan Kubus" in text and "Pelajaran: Luas Permukaan Balok" not in text
    assert c.post("/api/lab/live/token", json={"passcode": PASS, "lesson_slug": "kubus", "segment_id": "x-9"}).status_code == 404


def test_token_rate_limited(tmp_path):
    c, _, _ = lab_client(tmp_path, live_voice="Sari1")
    codes = [c.post("/api/lab/live/token", json={"passcode": PASS}).status_code for _ in range(cfg.TOKENS_PER_WINDOW + 1)]
    assert codes[:-1] == [200] * cfg.TOKENS_PER_WINDOW and codes[-1] == 429


@pytest.mark.parametrize("status, expect", [(401, 502), (403, 502), (429, 429), (400, 502)])
def test_google_errors_are_reported_without_key(tmp_path, status, expect):
    c, _, _ = lab_client(tmp_path, fake=FakeGoogle(token_status=status), live_voice="Sari1")
    r = c.post("/api/lab/live/token", json={"passcode": PASS})
    assert r.status_code == expect and "kunci-palsu" not in r.text


# ---------- daftar suara ----------
def test_voices_prefers_id_id_then_multilingual(tmp_path):
    c, fake, _ = lab_client(tmp_path)
    r = c.post("/api/lab/live/voices", json={"passcode": PASS}).json()
    assert r["scope"] == "id-ID" and r["voices"][0]["id"] == "Sari1"
    assert ("gender", "female") in fake.calls[0]["multi"] and ("type", "prebuilt") in fake.calls[0]["multi"]
    fake2 = FakeGoogle(voices={"*": [{"id": "Kore", "displayName": "Kore"}]})
    c2, _, _ = lab_client(tmp_path / "b", fake=fake2)
    r2 = c2.post("/api/lab/live/voices", json={"passcode": PASS}).json()
    assert r2["scope"] == "multibahasa" and [v["id"] for v in r2["voices"]] == ["Kore"]


# ---------- instruksi ----------
def test_instruction_keeps_bu_sari_rules_and_voice_style():
    text = system_instruction("kub-3")
    assert "Kamu adalah Bu Sari" in text and "Rigorous Mathematical Thinking" in text
    assert "guru matematika perempuan" in text and "sentimeter persegi" in text
    assert "data pribadi" in text
    setup = session_setup("Sari1")
    assert setup["systemInstruction"]["parts"][0]["text"].count("Pelajaran:") >= 3  # tanpa segmen: semua pelajaran
