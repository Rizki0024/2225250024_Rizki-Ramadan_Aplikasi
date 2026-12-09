"""Penerbitan token sementara Gemini Live & daftar suara (REST resmi v1beta, lewat httpx).

Kunci API permanen hanya dipakai di sini (backend) dan tidak pernah dikembalikan ke browser.
Konfigurasi sesi dikunci di dalam token lewat fieldMask (LOCKED_FIELDS): model, suara, bahasa, instruksi Bu Sari,
VAD, transkrip, dan kompresi konteks SELALU diambil dari token — nilai dari browser untuk field ini diabaikan Google
(diuji: klien yang mencoba mengganti instruksi/suara tetap mendapat Bu Sari). Hanya `sessionResumption` yang diisi
browser, agar sesi bisa disambung ulang dengan token yang sama (pemulihan tidak dihitung sebagai pemakaian baru).
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx

from . import config as cfg
from .instructions import system_instruction


class LiveLabError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def valid_voice(voice: str) -> bool:
    return bool(re.match(cfg.VOICE_PATTERN, voice or ""))


# Field yang dikunci token (nama field BidiGenerateContentSetup). sessionResumption sengaja TIDAK termasuk.
LOCKED_FIELDS = ("model", "generationConfig", "systemInstruction", "realtimeInputConfig", "inputAudioTranscription",
                 "outputAudioTranscription", "contextWindowCompression")


def session_setup(voice: str, segment_id: str | None = None) -> dict:
    """Konfigurasi sesi Live yang dikunci di token (tanpa sessionResumption — diisi browser saat menyambung)."""
    return {
        "model": f"models/{cfg.MODEL}",
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}},
                "languageCode": cfg.LANGUAGE,
            },
        },
        "systemInstruction": {"parts": [{"text": system_instruction(segment_id)}]},
        "realtimeInputConfig": {
            "automaticActivityDetection": {"disabled": False},
            "activityHandling": "START_OF_ACTIVITY_INTERRUPTS",
        },
        "inputAudioTranscription": {"languageCodes": [cfg.LANGUAGE]},
        "outputAudioTranscription": {"languageCodes": [cfg.LANGUAGE]},
        "contextWindowCompression": {"slidingWindow": {}},
    }


def _raise_for(r: httpx.Response, what: str) -> None:
    if r.status_code < 300:
        return
    try:
        detail = r.json().get("error", {}).get("message", "")
    except ValueError:
        detail = ""
    if r.status_code in (401, 403):
        raise LiveLabError(502, f"{what}: GEMINI_API_KEY ditolak Google (HTTP {r.status_code}). Periksa kuncinya.")
    if r.status_code == 429:
        raise LiveLabError(429, f"{what}: kuota Gemini habis atau terlalu sering. Tunggu sebentar.")
    raise LiveLabError(502, f"{what}: Google menolak permintaan (HTTP {r.status_code}). {detail[:300]}".strip())


def create_token(client: httpx.Client, api_key: str, voice: str, segment_id: str | None = None,
                 now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    expire = now + timedelta(minutes=cfg.TOKEN_MINUTES)
    new_session = now + timedelta(seconds=cfg.NEW_SESSION_SECONDS)
    body = {
        "uses": 1,
        "expireTime": _iso(expire),
        "newSessionExpireTime": _iso(new_session),
        "bidiGenerateContentSetup": session_setup(voice, segment_id),
        "fieldMask": ",".join(LOCKED_FIELDS),
    }
    try:
        r = client.post(f"{cfg.API_BASE}/auth_tokens", json=body, headers={"x-goog-api-key": api_key})
    except httpx.HTTPError as exc:
        raise LiveLabError(503, f"Tidak dapat menghubungi Google ({exc.__class__.__name__}).") from exc
    _raise_for(r, "Membuat token")
    name = (r.json() or {}).get("name", "")
    if not name.startswith("auth_tokens/"):
        raise LiveLabError(502, "Respons token dari Google tidak dikenali.")
    return {"token": name, "model": cfg.MODEL, "voice": voice, "language": cfg.LANGUAGE,
            "expires_at": _iso(expire), "new_session_expires_at": _iso(new_session)}


def _voice_row(v: dict) -> dict:
    vid = str(v.get("id") or v.get("name") or "")
    vid = vid.split("/")[-1]
    return {"id": vid, "display_name": v.get("displayName") or v.get("display_name") or vid,
            "description": v.get("description", ""), "pitch": v.get("pitch", ""),
            "language_code": v.get("languageCode") or v.get("language_code") or "",
            "accent": v.get("accent", "")}


def list_female_voices(client: httpx.Client, api_key: str) -> dict:
    """Suara bawaan perempuan. Coba id-ID dulu; bila kosong, suara perempuan multibahasa (diatur languageCode id-ID)."""
    def fetch(params: list[tuple[str, str]]) -> list[dict]:
        try:
            r = client.get(f"{cfg.API_BASE}/voices", params=params, headers={"x-goog-api-key": api_key})
        except httpx.HTTPError as exc:
            raise LiveLabError(503, f"Tidak dapat menghubungi Google ({exc.__class__.__name__}).") from exc
        _raise_for(r, "Mengambil daftar suara")
        return [_voice_row(v) for v in (r.json() or {}).get("voices", []) or []]

    base = [("gender", "female"), ("type", "prebuilt"), ("page_size", "100")]
    rows = fetch(base + [("language_code", cfg.LANGUAGE)])
    scope = cfg.LANGUAGE
    if not rows:
        rows = fetch(base)
        scope = "multibahasa"
    rows = [r for r in rows if valid_voice(r["id"])]
    return {"scope": scope, "voices": rows}
