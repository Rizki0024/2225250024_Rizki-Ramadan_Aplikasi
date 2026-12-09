"""Profil siswa: nama & kelas diisi/diubah siswa sendiri (kolom lama, tanpa perubahan struktur database)."""
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def client(tmp_path):
    return TestClient(create_app(Settings(local_data_dir=tmp_path, allowed_origins=["http://localhost:5173"])))


def login(c, code="KB-001", pin="1234"):
    r = c.post("/api/auth/login", json={"code": code, "pin": pin})
    assert r.status_code == 200
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_update_own_profile_and_persist(tmp_path):
    c = client(tmp_path)
    h = login(c)
    r = c.post("/api/auth/profile", headers=h, json={"nickname": "  Siti   Aisyah ", "class_name": "viii-b"})
    assert r.status_code == 200 and r.json()["nickname"] == "Siti Aisyah" and r.json()["class_name"] == "VIII-B"
    assert c.get("/api/auth/me", headers=h).json()["nickname"] == "Siti Aisyah"
    # tersimpan: login ulang tetap nama baru
    assert c.post("/api/auth/login", json={"code": "KB-001", "pin": "1234"}).json()["student"]["class_name"] == "VIII-B"
    # kelas boleh dikosongkan
    assert c.post("/api/auth/profile", headers=h, json={"nickname": "Siti", "class_name": ""}).json()["class_name"] is None


def test_profile_requires_login_and_only_changes_own_row(tmp_path):
    c = client(tmp_path)
    assert c.post("/api/auth/profile", json={"nickname": "Budi"}).status_code == 401
    h = login(c)
    other_before = c.post("/api/auth/login", json={"code": "KB-002", "pin": "2345"}).json()["student"]
    c.post("/api/auth/profile", headers=h, json={"nickname": "Siti", "id": other_before["id"]})  # id di body diabaikan
    other_after = c.post("/api/auth/login", json={"code": "KB-002", "pin": "2345"}).json()["student"]
    assert other_after["nickname"] == other_before["nickname"]


def test_profile_validation_messages(tmp_path):
    c = client(tmp_path)
    h = login(c)
    for body, msg in [({"nickname": "A"}, "minimal 2"), ({"nickname": "x" * 41}, "maksimal 40"),
                      ({"nickname": "<script>"}, "hanya boleh"), ({"nickname": "Budi", "class_name": "X" * 21}, "Kelas maksimal")]:
        r = c.post("/api/auth/profile", headers=h, json=body)
        assert r.status_code == 422 and msg in r.json()["detail"], (body, r.json())
