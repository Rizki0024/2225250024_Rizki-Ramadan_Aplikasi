"""Peluncur lab (scripts/run_lab.py): Supabase dari .env diabaikan HANYA untuk proses lab."""
import importlib.util
import os
import socket
from pathlib import Path

from dotenv import load_dotenv

SPEC = importlib.util.spec_from_file_location("run_lab", Path(__file__).resolve().parents[1] / "scripts" / "run_lab.py")
run_lab = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(run_lab)


def test_prepare_env_blanks_supabase_so_dotenv_cannot_restore_it(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text("SUPABASE_URL=https://x.supabase.co\nSUPABASE_SECRET_KEY=sb_secret_x\nVERCEL=1\n")
    env = {"VERCEL": "1"}
    run_lab.prepare_env(env)
    assert env["SUPABASE_URL"] == "" and env["SUPABASE_SECRET_KEY"] == "" and "VERCEL" not in env
    assert env["LOCAL_DATA_DIR"].endswith(".localdata-lab")
    for k in ("SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.setenv(k, env[k])
    load_dotenv(env_file)  # sama seperti app.core.config (override=False)
    assert os.environ["SUPABASE_URL"] == "" and os.environ["SUPABASE_SECRET_KEY"] == ""


def test_port_free_detects_busy_port():
    with socket.socket() as busy:
        busy.bind(("127.0.0.1", 0))
        busy.listen(1)
        assert run_lab.port_free(busy.getsockname()[1]) is False
