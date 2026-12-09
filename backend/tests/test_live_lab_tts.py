"""Narasi Gemini TTS (lab): cache lokal, model cadangan saat kuota habis, pagar akses — HTTP tiruan."""
import base64
import json

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.live_lab import config as cfg
from app.services.live_lab.tts import Narrator, lesson_texts, number_words, transcript_matches

NO_LIVE = lambda text: (_ for _ in ()).throw(__import__("app.services.live_lab.tokens", fromlist=["x"]).LiveLabError(502, "live mati"))  # noqa: E731

PASS = "kode-lab-rahasia-123"
LOCAL = ("127.0.0.1", 50000)
PCM = (b"\x01\x00\xff\xff" * 600)


class FakeTts:
    def __init__(self, statuses=None):
        self.calls = []
        self.statuses = list(statuses or [])

    def handler(self, request):
        body = json.loads(request.content)
        self.calls.append(body)
        status = self.statuses.pop(0) if self.statuses else 200
        if status != 200:
            return httpx.Response(status, json={"error": {"message": "x"}})
        return httpx.Response(200, json={"steps": [{"type": "model_output", "content": [
            {"type": "audio", "mime_type": "audio/l16; rate=24000", "data": base64.b64encode(PCM).decode()}]}]})

    def client(self):
        return httpx.Client(transport=httpx.MockTransport(self.handler))


def test_narrator_reads_text_verbatim_with_voice_style_and_caches(tmp_path):
    fake = FakeTts()
    n = Narrator("k", "id-id-tutor-1", tmp_path, client=fake.client(), live_reader=NO_LIVE)
    pcm, cached = n.synthesize("Kubus memiliki 6 sisi.")
    assert pcm == PCM and cached is False
    body = fake.calls[0]
    assert body["model"] == cfg.TTS_MODELS[0]
    content = body["input"][0]["content"][0]
    assert content["text"] == "Kubus memiliki 6 sisi." and content["annotations"][0]["style"] == cfg.TTS_STYLE
    assert body["generation_config"]["speech_config"] == [{"voice": "id-id-tutor-1"}]
    assert body["response_format"]["mime_type"] == "audio/l16"
    assert n.synthesize("Kubus memiliki 6 sisi.") == (PCM, True) and len(fake.calls) == 1


def test_narrator_falls_back_to_lite_model_on_quota(tmp_path):
    fake = FakeTts(statuses=[429])
    n = Narrator("k", "id-id-tutor-1", tmp_path, client=fake.client(), live_reader=NO_LIVE)
    assert n.synthesize("Halo.")[0] == PCM
    assert [c["model"] for c in fake.calls] == list(cfg.TTS_MODELS)


def test_lesson_texts_cover_scripts_checks_and_fixed_lines():
    texts = lesson_texts()
    assert len(texts) == len(set(texts)) > 85
    assert any(t.startswith("Coba jawab dulu. ") for t in texts) and "Hebat! Kamu sudah menyelesaikan pelajaran ini." in texts


def test_tts_endpoints_guarded_and_serve_audio(tmp_path):
    app = create_app(Settings(local_data_dir=tmp_path, allowed_origins=["http://localhost:5173"], live_lab_enabled=True,
                              gemini_api_key="kunci-palsu", live_lab_passcode=PASS, live_voice="id-id-tutor-1"))
    fake = FakeTts()
    app.state.live_lab_narrator.client = fake.client()
    app.state.live_lab_narrator.live_reader = NO_LIVE
    c = TestClient(app, client=LOCAL)
    assert c.post("/api/lab/live/tts", json={"passcode": "salah-salah-salah", "text": "x"}).status_code == 401
    assert TestClient(app, client=("10.0.0.5", 1)).post("/api/lab/live/tts", json={"passcode": PASS, "text": "x"}).status_code == 403
    r = c.post("/api/lab/live/tts", json={"passcode": PASS, "text": "Balok punya 3 pasang sisi."})
    assert r.status_code == 200 and r.content == PCM and r.headers["x-cached"] == "0" and "kunci-palsu" not in r.text
    assert c.post("/api/lab/live/tts", json={"passcode": PASS, "text": "Balok punya 3 pasang sisi."}).headers["x-cached"] == "1"
    assert c.post("/api/lab/live/tts", json={"passcode": PASS, "text": "x" * (cfg.TTS_MAX_CHARS + 1)}).status_code == 422
    st = c.post("/api/lab/live/tts/status", json={"passcode": PASS}).json()
    assert st["voice"] == "id-id-tutor-1" and st["total"] == len(lesson_texts()) and st["cached"] == 0


def test_transcript_matching_rejects_additions_and_accepts_verbatim():
    script = "Coba jawab dulu. Sebuah persegi memiliki sisi 5 cm. Berapa luasnya?"
    assert transcript_matches(script, "Coba jawab dulu. Sebuah persegi memiliki sisi 5 cm. Berapa luasnya?")
    assert transcript_matches(script, "coba jawab dulu sebuah persegi memiliki sisi lima cm berapa luasnya")  # angka sebagai kata: ditoleransi
    assert not transcript_matches(script, "Mohon maaf, sebagai Bu Sari, tugas saya hanya membacakan teks dari Anda. " + script)
    assert not transcript_matches(script, "Sebuah persegi memiliki sisi")  # terpotong
    assert not transcript_matches(script, "")


def test_live_reading_is_primary_and_verified(tmp_path):
    fake = FakeTts()
    good = PCM * 3
    calls = []
    def reader(text):
        calls.append(text)
        return (good, "Tambahan kata pengantar. " + text) if len(calls) == 1 else (good, text)
    n = Narrator("k", "id-id-tutor-1", tmp_path, client=fake.client(), live_reader=reader)
    pcm, cached = n.synthesize("Kubus memiliki enam sisi persegi.")
    assert pcm == good and not cached and len(calls) == 2 and fake.calls == []  # percobaan 1 ditolak, 2 diterima, TTS tak dipakai
    assert n.prefetch_state["via"] == {"live": 1}


def test_live_mismatch_falls_back_to_tts(tmp_path):
    fake = FakeTts()
    n = Narrator("k", "id-id-tutor-1", tmp_path, client=fake.client(), live_reader=lambda t: (PCM * 3, "jawaban lain sama sekali"))
    assert n.synthesize("Kubus memiliki enam sisi persegi.") == (PCM, False) and len(fake.calls) == 1


def test_spoken_numbers_and_symbols_match():
    assert [number_words(n) for n in (5, 11, 16, 25, 100, 150, 216, 1000, 2400)] == [
        "lima", "sebelas", "enam belas", "dua puluh lima", "seratus", "seratus lima puluh", "dua ratus enam belas",
        "seribu", "dua ribu empat ratus"]
    script = "Luas persegi = s × s = 5 × 5 = 25 cm²."
    assert transcript_matches(script, "Luas persegi sama dengan s kali s sama dengan lima kali lima sama dengan dua puluh lima sentimeter persegi.")
    assert transcript_matches(script, "Luas persegi = s × s = 5 × 5 = 25 cm².")
    assert not transcript_matches(script, "Luas persegi adalah dua puluh lima.")
    assert transcript_matches("Luasnya 2.400 cm².", "Luasnya dua ribu empat ratus sentimeter persegi.")
    assert transcript_matches("Panjang 12 cm, lebar 8 cm.", "Panjang dua belas sentimeter, lebar delapan sentimeter.")
    assert transcript_matches("Dicm itu bukan satuan.", "Dicm itu bukan satuan.")  # "cm" di dalam kata tidak diubah


def test_dynamic_text_never_written_to_disk_and_purge_keeps_script(tmp_path):
    fake = FakeTts()
    n = Narrator("k", "id-id-tutor-1", tmp_path, client=fake.client(), live_reader=NO_LIVE)
    script = lesson_texts()[0]
    n.synthesize(script)
    assert n.path(script).exists()  # naskah: permanen
    dyn = "Jawaban dinamis untuk pertanyaan siswa tentang kubus."
    assert n.synthesize(dyn) == (PCM, False)
    assert not n.path(dyn).exists()  # dinamis: tidak di disk
    assert n.synthesize(dyn) == (PCM, True) and len(fake.calls) == 2  # dari memori
    (tmp_path / "sisa.tmp").write_bytes(b"x")
    (tmp_path / ("f" * 32 + ".pcm")).write_bytes(b"x")  # berkas lama non-naskah
    removed = n.purge_non_script_cache()
    assert sorted(removed) == sorted(["sisa.tmp", "f" * 32 + ".pcm"]) and n.path(script).exists()
