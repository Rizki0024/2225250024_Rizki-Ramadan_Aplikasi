"""Endpoint lab Gemini Live (hanya didaftarkan bila lab_blockers() kosong; lihat main.py).

Pengaman berlapis: hanya dari komputer ini (loopback, tanpa proxy), wajib kode akses lab,
dan dibatasi jumlah token. Tidak memakai akun/data siswa.
"""
from __future__ import annotations

import hmac
import threading

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.services.content import find_segment
from app.services.live_lab import config as cfg
from app.services.live_lab.tokens import LiveLabError, create_token, list_female_voices, valid_voice
from app.services.live_lab.tts import lesson_texts

router = APIRouter(prefix="/api/lab/live", tags=["lab"])


class LabIn(BaseModel):
    passcode: str = Field(min_length=1, max_length=200)


class TtsIn(LabIn):
    text: str = Field(min_length=1, max_length=cfg.TTS_MAX_CHARS)


class TokenIn(LabIn):
    voice: str | None = Field(default=None, max_length=64)
    lesson_slug: str | None = Field(default=None, max_length=40)
    segment_id: str | None = Field(default=None, max_length=40)


def _guard(request: Request, passcode: str) -> None:
    host = request.client.host if request.client else ""
    if host not in cfg.LOOPBACK_HOSTS or request.headers.get("x-forwarded-for"):
        raise HTTPException(403, "Lab Gemini Live hanya dapat dipakai dari komputer pengembang (localhost).")
    expected = request.app.state.settings.live_lab_passcode
    if not hmac.compare_digest(passcode.encode(), expected.encode()):
        raise HTTPException(401, "Kode akses lab salah.")


def _fail(exc: LiveLabError) -> HTTPException:
    return HTTPException(exc.status, exc.message)


@router.post("/status")
def status(body: LabIn, request: Request):
    _guard(request, body.passcode)
    s = request.app.state.settings
    return {"enabled": True, "model": cfg.MODEL, "language": cfg.LANGUAGE, "default_voice": s.live_voice or None}


@router.post("/voices")
def voices(body: LabIn, request: Request):
    _guard(request, body.passcode)
    try:
        result = list_female_voices(request.app.state.live_lab_http, request.app.state.settings.gemini_api_key)
    except LiveLabError as exc:
        raise _fail(exc) from exc
    request.app.state.live_lab_voices = {v["id"] for v in result["voices"]}
    return result


@router.post("/token")
def token(body: TokenIn, request: Request):
    _guard(request, body.passcode)
    if not request.app.state.live_lab_limiter.allow("lab"):
        raise HTTPException(429, "Terlalu banyak sesi lab dalam 10 menit. Tunggu sebentar.")
    s = request.app.state.settings
    voice = (body.voice or s.live_voice or "").strip()
    if not voice:
        raise HTTPException(400, "Pilih suara perempuan dulu (muat daftar suara) atau isi LIVE_VOICE di backend/.env.")
    known = request.app.state.live_lab_voices
    if not valid_voice(voice) or (known and voice not in known and voice != s.live_voice):
        raise HTTPException(400, "Suara tidak dikenal. Pilih dari daftar suara perempuan.")
    segment_id = None
    if body.lesson_slug and body.segment_id:
        if not find_segment(body.lesson_slug, body.segment_id):
            raise HTTPException(404, "Bagian pelajaran tidak ditemukan.")
        segment_id = body.segment_id
    try:
        return create_token(request.app.state.live_lab_http, s.gemini_api_key, voice, segment_id)
    except LiveLabError as exc:
        raise _fail(exc) from exc


# ---------- narasi (Gemini TTS) ----------
@router.post("/tts")
def tts(body: TtsIn, request: Request):
    """Audio PCM16 24 kHz mono untuk satu kalimat (dari cache bila sudah pernah dibuat)."""
    _guard(request, body.passcode)
    if not request.app.state.live_lab_tts_limiter.allow("tts"):
        raise HTTPException(429, "Terlalu banyak permintaan narasi. Tunggu sebentar.")
    try:
        pcm, cached = request.app.state.live_lab_narrator.synthesize(body.text)
    except LiveLabError as exc:
        raise _fail(exc) from exc
    return Response(content=pcm, media_type="audio/l16; rate=24000; channels=1",
                    headers={"X-Cached": "1" if cached else "0", "Cache-Control": "no-store"})


@router.post("/tts/status")
def tts_status(body: LabIn, request: Request):
    _guard(request, body.passcode)
    n = request.app.state.live_lab_narrator
    texts = lesson_texts()
    return {"voice": n.voice, "model": f"{cfg.MODEL} (diverifikasi transkrip) + cadangan {cfg.TTS_MODEL}", "total": len(texts), "cached": sum(n.cached(t) for t in texts),
            "prefetch": dict(n.prefetch_state)}


@router.post("/tts/prefetch")
def tts_prefetch(body: LabIn, request: Request):
    """Buat semua narasi pelajaran yang belum ada di cache (latar belakang)."""
    _guard(request, body.passcode)
    n = request.app.state.live_lab_narrator
    if not n.prefetch_state["running"]:
        threading.Thread(target=n.prefetch, args=(lesson_texts(),), daemon=True).start()
    return {"started": True, "prefetch": dict(n.prefetch_state)}

