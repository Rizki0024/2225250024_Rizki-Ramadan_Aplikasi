"""Narasi Bu Sari dengan suara Gemini (lab lokal). Naskah dibacakan APA ADANYA — hasil diverifikasi lewat transkrip.

Jalur pembuatan (per kalimat, hasil disimpan di cache lokal LOCAL_DATA_DIR/tts-cache, PCM16 24 kHz mono):
1. Gemini Live (`gemini-4-live`, kuota gratis longgar): instruksi "ucapkan NASKAH persis", lalu transkrip keluaran
   dibandingkan dengan naskah; hanya disimpan bila cocok (transcript_matches).
2. Cadangan: Gemini TTS (`TTS_MODELS`, gratis hanya ±10 permintaan/hari/model).
Suara = LIVE_VOICE (sama dengan mode Live). Isi cache = suara sintetis Bu Sari dari naskah — bukan rekaman pengguna.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import re
import threading
import time
import unicodedata
from pathlib import Path

import httpx

from app.services.content import load_lessons

from . import config as cfg
from .tokens import LiveLabError, _raise_for

log = logging.getLogger("kubus-balok.live-lab")

# Kalimat yang diucapkan halaman kelas selain naskah (lihat pages/Classroom.jsx).
FIXED_LINES = ("Hebat! Kamu sudah menyelesaikan pelajaran ini.",)
LIVE_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"


def lesson_texts() -> list[str]:
    texts: list[str] = []
    for lesson in load_lessons():
        for seg in lesson["segments"]:
            texts += [line["say"] for line in seg["script"]]
            check = seg.get("check")
            if check:
                texts.append(f"Coba jawab dulu. {check['question']}")
                texts.append(f"Benar! {check['explain']}")
                texts.append(f"Belum tepat. {check['explain']}")
    texts += FIXED_LINES
    seen: set[str] = set()
    return [t for t in texts if t and not (t in seen or seen.add(t))]


_ONES = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"]


def number_words(n: int) -> str:
    """Bilangan bulat (0..999.999) → kata Bahasa Indonesia, mis. 25 → 'dua puluh lima'."""
    if n < 12:
        return _ONES[n]
    if n < 20:
        return f"{_ONES[n - 10]} belas"
    if n < 100:
        return f"{_ONES[n // 10]} puluh" + (f" {_ONES[n % 10]}" if n % 10 else "")
    if n < 200:
        return "seratus" + (f" {number_words(n - 100)}" if n > 100 else "")
    if n < 1000:
        return f"{_ONES[n // 100]} ratus" + (f" {number_words(n % 100)}" if n % 100 else "")
    if n < 2000:
        return "seribu" + (f" {number_words(n - 1000)}" if n > 1000 else "")
    return f"{number_words(n // 1000)} ribu" + (f" {number_words(n % 1000)}" if n % 1000 else "")


# Simbol diucapkan sebagai kata (sama dengan arahan pengisi suara).
_SPOKEN = [("cm²", " sentimeter persegi "), ("m²", " meter persegi "), ("cm³", " sentimeter kubik "), ("²", " kuadrat "),
           ("×", " kali "), ("=", " sama dengan "), ("+", " tambah "), ("−", " kurang "), ("÷", " bagi "), ("%", " persen ")]


def _words(text: str) -> list[str]:
    t = text.lower()
    for sym, spoken in _SPOKEN:
        t = t.replace(sym, spoken)
    t = re.sub(r"(?<=\d)[.,](?=\d{3}\b)", "", t)  # 2.400 → 2400
    t = re.sub(r"\d+", lambda m: f" {number_words(int(m.group()))} " if len(m.group()) <= 6 else " ", t)
    t = re.sub(r"\bcm\b", " sentimeter ", t)
    t = unicodedata.normalize("NFKD", t)
    return re.sub(r"[^a-z\s]", " ", t).split()


def transcript_matches(script: str, transcript: str, min_recall: float = 0.9, max_extra: float = 0.15) -> bool:
    """True bila transkrip audio memuat (hampir) semua kata naskah dan hampir tanpa kata tambahan.
    Angka & simbol diubah menjadi kata di kedua sisi ("25" = "dua puluh lima", "×" = "kali")."""
    a, b = _words(script), _words(transcript)
    if not a or not b:
        return False
    bag: dict[str, int] = {}
    for w in b:
        bag[w] = bag.get(w, 0) + 1
    hit = 0
    for w in a:
        if bag.get(w):
            hit += 1
            bag[w] -= 1
    return hit / len(a) >= min_recall and (len(b) - hit) / len(b) <= max_extra


def narration_instruction(text: str) -> str:
    return (cfg.NARRATION_INSTRUCTION + " NASKAH: " + text)


class Narrator:
    def __init__(self, api_key: str, voice: str, cache_dir: Path, client: httpx.Client | None = None,
                 live_reader=None) -> None:
        self.api_key = api_key
        self.voice = voice
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.client = client or httpx.Client(timeout=90.0)
        self.live_reader = live_reader or self._read_with_live
        self._locks: dict[str, threading.Lock] = {}
        self._guard = threading.Lock()
        self.prefetch_state = {"running": False, "done": 0, "total": 0, "failed": 0, "last_error": "", "via": {}}
        # Hanya naskah pelajaran yang boleh disimpan permanen di disk. Kalimat dinamis (mis. jawaban tanya-jawab)
        # hanya di memori proses (LRU kecil) dan hilang saat backend berhenti.
        self.script_texts = frozenset(lesson_texts())
        self._memory: dict[str, bytes] = {}
        self._migrate_legacy_cache()

    # ---- cache ----
    def key(self, text: str) -> str:
        return hashlib.sha256(f"narasi-v1|{self.voice}|{text}".encode()).hexdigest()[:32]

    def path(self, text: str) -> Path:
        return self.cache_dir / f"{self.key(text)}.pcm"

    def cached(self, text: str) -> bool:
        return self.path(text).exists()

    def persistent(self, text: str) -> bool:
        return text in self.script_texts

    def purge_non_script_cache(self) -> list[str]:
        """Hapus berkas cache yang PASTI bukan naskah pelajaran (kunci tidak cocok dengan naskah mana pun) dan sisa .tmp."""
        keep = {f"{self.key(t)}.pcm" for t in self.script_texts}
        removed = []
        for f in self.cache_dir.iterdir():
            if f.is_file() and (f.suffix == ".tmp" or (f.suffix == ".pcm" and f.name not in keep)):
                f.unlink()
                removed.append(f.name)
        return removed

    def _migrate_legacy_cache(self) -> None:
        """Kunci lama (bergantung model/gaya TTS) → kunci baru; narasi yang sudah dibuat tetap terpakai."""
        for text in lesson_texts():
            old = self.cache_dir / (hashlib.sha256(
                f"{cfg.TTS_MODEL}|{self.voice}|{cfg.TTS_STYLE}|{text}".encode()).hexdigest()[:32] + ".pcm")
            new = self.path(text)
            if old.exists() and not new.exists():
                old.replace(new)

    def _lock(self, k: str) -> threading.Lock:
        with self._guard:
            return self._locks.setdefault(k, threading.Lock())

    # ---- jalur 1: Gemini Live, diverifikasi transkrip ----
    def _read_with_live(self, text: str) -> tuple[bytes, str]:
        from websockets.sync.client import connect  # ikut uvicorn[standard]; hanya dipakai lab lokal

        setup = {"setup": {
            "model": f"models/{cfg.MODEL}",
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": self.voice}}, "languageCode": cfg.LANGUAGE}},
            "systemInstruction": {"parts": [{"text": narration_instruction(text)}]},
            "outputAudioTranscription": {},
        }}
        audio, transcript = bytearray(), []
        try:
            with connect(LIVE_WS, additional_headers={"x-goog-api-key": self.api_key}, open_timeout=15,
                         max_size=None) as ws:
                ws.send(json.dumps(setup))
                json.loads(ws.recv(timeout=15))  # setupComplete
                ws.send(json.dumps({"clientContent": {"turns": [{"role": "user", "parts": [{"text": "Mulai"}]}],
                                                       "turnComplete": True}}))
                deadline = time.monotonic() + cfg.NARRATION_TIMEOUT
                done_at = None
                while time.monotonic() < deadline:
                    try:
                        msg = json.loads(ws.recv(timeout=0.5 if done_at else 10))
                    except TimeoutError:
                        if done_at:
                            break
                        continue
                    sc = msg.get("serverContent") or {}
                    for part in (sc.get("modelTurn") or {}).get("parts", []):
                        data = (part.get("inlineData") or {}).get("data")
                        if data:
                            audio += base64.b64decode(data)
                    if (sc.get("outputTranscription") or {}).get("text"):
                        transcript.append(sc["outputTranscription"]["text"])
                    if sc.get("turnComplete") and done_at is None:
                        done_at = time.monotonic()  # tunggu sebentar: transkrip bisa datang belakangan
                    if done_at and time.monotonic() - done_at > 1.5:
                        break
        except Exception as exc:  # noqa: BLE001 — galat jaringan/protokol → coba jalur lain
            raise LiveLabError(502, f"Live: {exc.__class__.__name__}: {str(exc)[:160]}") from exc
        return bytes(audio), "".join(transcript)

    # ---- jalur 2: Gemini TTS (cadangan) ----
    def _tts(self, text: str) -> bytes:
        last: LiveLabError | None = None
        for model in cfg.TTS_MODELS:
            body = {
                "model": model,
                "input": [{"type": "user_input", "content": [{"type": "text", "text": text,
                           "annotations": [{"type": "speech_metadata", "style": cfg.TTS_STYLE}]}]}],
                "response_format": {"type": "audio", "mime_type": "audio/l16"},
                "generation_config": {"speech_config": [{"voice": self.voice}]},
            }
            try:
                r = self.client.post(f"{cfg.API_BASE}/interactions", json=body, headers={"x-goog-api-key": self.api_key})
            except httpx.HTTPError as exc:
                last = LiveLabError(503, f"Tidak dapat menghubungi Google ({exc.__class__.__name__}).")
                continue
            if r.status_code == 429 or r.status_code >= 500:
                last = LiveLabError(429 if r.status_code == 429 else 502, f"TTS {model}: HTTP {r.status_code}")
                continue
            _raise_for(r, "Membuat suara narasi")
            audio = [c for st in r.json().get("steps", []) if st.get("type") == "model_output"
                     for c in st.get("content", []) if c.get("type") == "audio"]
            if audio:
                return base64.b64decode(audio[-1]["data"])
            last = LiveLabError(502, "Respons TTS tanpa audio.")
        raise last or LiveLabError(502, "TTS gagal.")

    def synthesize(self, text: str) -> tuple[bytes, bool]:
        """PCM16 24 kHz mono. Mengembalikan (audio, dari_cache)."""
        text = text.strip()
        p = self.path(text)
        keep_on_disk = self.persistent(text)
        with self._lock(p.name):
            if keep_on_disk and p.exists():
                return p.read_bytes(), True
            if not keep_on_disk and text in self._memory:
                return self._memory[text], True
            pcm, via, errors = b"", "", []
            for attempt in range(cfg.NARRATION_LIVE_ATTEMPTS):
                try:
                    audio, transcript = self.live_reader(text)
                except LiveLabError as exc:
                    errors.append(exc.message)
                    continue
                if len(audio) > 4800 and transcript_matches(text, transcript):
                    pcm, via = audio, "live"
                    break
                errors.append(f"Live percobaan {attempt + 1}: bacaan tidak sesuai naskah")
            if not pcm:
                try:
                    pcm, via = self._tts(text), "tts"
                except LiveLabError as exc:
                    errors.append(exc.message)
                    raise LiveLabError(exc.status, "; ".join(errors)[-300:]) from exc
            if keep_on_disk:
                tmp = p.with_suffix(".tmp")
                tmp.write_bytes(pcm)
                tmp.replace(p)
            else:
                self._memory[text] = pcm
                while len(self._memory) > cfg.DYNAMIC_MEMORY_ITEMS:
                    self._memory.pop(next(iter(self._memory)))
            self.prefetch_state["via"][via] = self.prefetch_state["via"].get(via, 0) + 1
            return pcm, False

    def prefetch(self, texts: list[str]) -> None:
        """Buat semua narasi yang belum ada di cache (dijalankan di thread latar)."""
        st = self.prefetch_state
        if st["running"]:
            return
        todo = [t for t in texts if not self.cached(t)]
        st.update(running=True, done=len(texts) - len(todo), total=len(texts), failed=0, last_error="")
        try:
            for text in todo:
                try:
                    self.synthesize(text)
                    st["done"] += 1
                except LiveLabError as exc:
                    st["failed"] += 1
                    st["last_error"] = exc.message
        finally:
            st["running"] = False
            log.warning("Narasi Gemini: %s/%s siap, %s gagal, jalur %s", st["done"], st["total"], st["failed"], st["via"])
