"""Satu-satunya tempat pengaturan sesi Gemini Live Bu Sari (model, bahasa, suara, batas)."""
from __future__ import annotations

from app.core.config import Settings

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
MODEL = "gemini-4-live"          # model Live stable (dokumentasi resmi, dicek 4 Des 2026)
LANGUAGE = "id-ID"               # nilai languageCode yang sah untuk suara & pengenalan ucapan
TOKEN_MINUTES = 30               # expireTime token (batas resmi < 20 jam; bawaan 30 menit)
NEW_SESSION_SECONDS = 60         # newSessionExpireTime: token harus dipakai dalam 1 menit
TOKENS_PER_WINDOW = 10           # pembatas penerbitan token
WINDOW_SECONDS = 600
MIN_PASSCODE_LENGTH = 12
VOICE_PATTERN = r"^[A-Za-z0-9_\-]{2,64}$"
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})

# Narasi (naskah kelas/video dibacakan apa adanya) — Gemini TTS, suara sama dengan mode Live (LIVE_VOICE).
TTS_MODELS = ("gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts")  # kedua: cadangan bila kuota habis
TTS_MODEL = TTS_MODELS[0]
TTS_STYLE = ("Guru matematika perempuan yang hangat, sabar, dan jelas, berbicara kepada murid SMP dengan tempo tenang, "
             "intonasi alami, jeda wajar antarkalimat, dan penekanan pada angka serta istilah penting.")
TTS_MAX_CHARS = 800
# Jalur utama narasi: Gemini Live membaca naskah (kuota gratis longgar), diverifikasi lewat transkrip.
NARRATION_INSTRUCTION = (
    "Kamu adalah pengisi suara (voice-over) tokoh Bu Sari, guru matematika perempuan yang hangat, sabar, dan jelas. "
    'Saat pengguna berkata "Mulai", ucapkan NASKAH berikut persis kata demi kata, dari awal sampai akhir, lalu diam. '
    "Jangan menambah sapaan, pengantar, penutup, atau komentar. Intonasi guru yang alami, tempo tenang, jeda wajar. "
    "Simbol: × dibaca kali, cm² dibaca sentimeter persegi, = dibaca sama dengan.")
NARRATION_LIVE_ATTEMPTS = 3
NARRATION_TIMEOUT = 60
DYNAMIC_MEMORY_ITEMS = 20  # kalimat dinamis (bukan naskah) hanya di memori, maks. sekian
TTS_PER_WINDOW = 200  # pembatas permintaan narasi per 10 menit (kalimat dari cache tetap dihitung)


def lab_blockers(settings: Settings) -> list[str]:
    """Alasan lab TIDAK boleh aktif. Kosong = boleh aktif."""
    reasons = []
    if not settings.live_lab_enabled:
        reasons.append("LIVE_LAB_ENABLED tidak bernilai 1")
    if not settings.gemini_api_key:
        reasons.append("GEMINI_API_KEY kosong")
    if len(settings.live_lab_passcode) < MIN_PASSCODE_LENGTH:
        reasons.append(f"LIVE_LAB_PASSCODE kurang dari {MIN_PASSCODE_LENGTH} karakter")
    if settings.storage_mode != "local":
        reasons.append("Supabase aktif (lab hanya boleh dengan data lokal fiktif)")
    if settings.on_vercel:
        reasons.append("berjalan di Vercel (lab hanya untuk komputer lokal)")
    return reasons
