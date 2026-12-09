"""Token staging tetap berlaku walau permintaan ditangani instans lain (db.json berbeda di /tmp)."""
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def _client(tmp_path, name):
    return TestClient(create_app(Settings(local_data_dir=tmp_path / name, allowed_origins=["http://localhost:5173"])))


def test_token_valid_across_instances(tmp_path):
    a, b = _client(tmp_path, "a"), _client(tmp_path, "b")
    token = a.post("/api/auth/login", json={"code": "KB-001", "pin": "1234"}).json()["token"]
    r = b.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert r.json()["code"] == "KB-001"
