"""Menjalankan backend LAB Gemini Live di komputer lokal — bekerja di PowerShell, CMD, maupun Bash.

    cd backend
    .venv/Scripts/python scripts/run_lab.py        # Windows
    .venv/bin/python scripts/run_lab.py            # Linux/macOS

Yang dilakukan (hanya untuk proses ini; backend/.env TIDAK diubah):
- Supabase dimatikan → memakai data lokal fiktif di backend/.localdata-lab (tanpa akun/data siswa sungguhan).
- Hanya mendengarkan di 127.0.0.1:8000 (tidak bisa diakses dari jaringan).
- Berhenti dengan pesan jelas bila syarat lab belum lengkap (kunci, kode akses, LIVE_LAB_ENABLED).
Nilai kunci tidak pernah dicetak. Lihat docs/live-lab.md.
"""
from __future__ import annotations

import os
import socket
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]


def prepare_env(environ: dict) -> None:
    """Ubah lingkungan proses agar lab memakai data lokal. Dipanggil SEBELUM aplikasi diimpor."""
    # String kosong di os.environ tidak ditimpa load_dotenv (override=False), jadi Supabase dari .env diabaikan.
    environ["SUPABASE_URL"] = ""
    environ["SUPABASE_SECRET_KEY"] = ""
    environ["LOCAL_DATA_DIR"] = environ.get("LIVE_LAB_DATA_DIR") or str(BACKEND / ".localdata-lab")
    environ.pop("VERCEL", None)


def port_free(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        try:
            sock.bind((host, port))
        except OSError:
            return False
    return True


def main() -> int:
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    prepare_env(os.environ)

    from app.core.config import load_settings
    from app.services.live_lab.config import lab_blockers

    settings = load_settings()
    blockers = lab_blockers(settings)
    if blockers:
        print("Lab Gemini Live BELUM bisa aktif. Periksa backend/.env:")
        for reason in blockers:
            print("  - " + reason)
        return 1
    port = int(os.environ.get("LIVE_LAB_PORT", "8000"))
    if not port_free(port):
        print(f"Port {port} sedang dipakai program lain (kemungkinan backend biasa yang masih berjalan).")
        print("Hentikan dulu dengan Ctrl+C di terminal tempat backend itu berjalan, lalu jalankan skrip ini lagi.")
        return 1
    print("Lab Gemini Live: data lokal fiktif (Supabase dimatikan untuk proses ini), hanya http://127.0.0.1:8000")
    print("Buka frontend lab: cd frontend && npm run dev:lab  ->  http://localhost:5173/lab/live")

    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
