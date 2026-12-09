import json

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.services.content import load_questions
from tests.conftest import login

KEYS = {q["id"]: q for q in load_questions()}


def _admin_app(tmp_path, admin_password="guru-rahasia-123"):
    return create_app(Settings(
        local_data_dir=tmp_path,
        allowed_origins=["http://localhost:5173"],
        admin_password=admin_password,
    ))


def _submit_eval(client, auth_header, all_correct=True):
    s = client.post("/api/evaluations/start", headers=auth_header).json()
    answers = []
    for q in s["questions"]:
        if all_correct:
            parts = {}
            for st in KEYS[q["id"]]["stages"]:
                parts.update({k: str(v) for k, v in st["key"].items()})
            answers.append({"question_id": q["id"], "answer": json.dumps(parts)})
        else:
            answers.append({"question_id": q["id"], "answer": None})
    r = client.post(f"/api/evaluations/{s['attempt_id']}/submit", headers=auth_header, json={"answers": answers})
    assert r.status_code == 200, r.text
    return r.json()


def test_admin_login_disabled_without_password(tmp_path):
    c = TestClient(_admin_app(tmp_path, admin_password=""))
    r = c.post("/api/admin/login", json={"password": "apa-saja"})
    assert r.status_code == 503


def test_admin_login_and_rate_limit(tmp_path):
    c = TestClient(_admin_app(tmp_path, admin_password="sandi-guru-88"))
    for _ in range(5):
        assert c.post("/api/admin/login", json={"password": "salah"}).status_code == 401
    assert c.post("/api/admin/login", json={"password": "sandi-guru-88"}).status_code == 429


def test_admin_and_student_tokens_are_isolated(tmp_path):
    c = TestClient(_admin_app(tmp_path, admin_password="sandi-guru-88"))
    student_auth = login(c, "KB-001", "1234")
    admin_tok = c.post("/api/admin/login", json={"password": "sandi-guru-88"}).json()["token"]
    admin_auth = {"Authorization": f"Bearer {admin_tok}"}

    assert c.get("/api/admin/me", headers=admin_auth).json() == {"role": "admin"}
    assert c.get("/api/admin/me", headers=student_auth).status_code == 401
    assert c.get("/api/admin/evaluations", headers=student_auth).status_code == 401
    assert c.get("/api/auth/me", headers=admin_auth).status_code == 401
    assert c.get("/api/attempts", headers=admin_auth).status_code == 401


def test_admin_lists_all_students_evaluations_and_detail(tmp_path):
    c = TestClient(_admin_app(tmp_path, admin_password="sandi-guru-88"))
    h1 = login(c, "KB-001", "1234")
    h2 = login(c, "KB-002", "2345")
    c.post("/api/auth/profile", headers=h2, json={"nickname": "Siti", "class_name": "VIII-B"})

    # Latihan & sesi belum selesai tidak boleh masuk ke rekap evaluasi guru.
    c.post("/api/practice/attempts", headers=h1, json={
        "level": "kubus", "total_questions": 1, "correct_count": 1, "stars": 3, "duration_seconds": 15,
        "answers": [{"position": 1, "prompt": "p", "answer": "1", "correct_answer": "1", "is_correct": True}],
    })
    res1 = _submit_eval(c, h1, all_correct=True)
    res2 = _submit_eval(c, h2, all_correct=False)
    c.post("/api/evaluations/start", headers=h1)  # in_progress, belum dikumpulkan

    admin_tok = c.post("/api/admin/login", json={"password": "sandi-guru-88"}).json()["token"]
    admin_auth = {"Authorization": f"Bearer {admin_tok}"}

    all_data = c.get("/api/admin/evaluations", headers=admin_auth).json()
    assert all_data["summary"] == {
        "total_attempts": 2,
        "unique_students": 2,
        "average_score": 50.0,
        "highest_score": 100.0,
        "classes": ["VIII-A", "VIII-B"],
    }
    assert {i["student_code"] for i in all_data["items"]} == {"KB-001", "KB-002"}

    filtered = c.get("/api/admin/evaluations", params={"q": "siti", "class_name": "VIII-B"}, headers=admin_auth).json()
    assert len(filtered["items"]) == 1
    assert filtered["items"][0]["id"] == res2["attempt_id"]
    assert filtered["items"][0]["score"] == 0.0

    detail = c.get(f"/api/admin/evaluations/{res1['attempt_id']}", headers=admin_auth).json()
    assert detail["student_code"] == "KB-001"
    assert detail["score"] == 100.0
    assert len(detail["review"]) == 4
    assert sum(item["points"] for item in detail["review"]) == 24

    assert c.get("/api/admin/evaluations/00000000-0000-4000-8000-000000000000", headers=admin_auth).status_code == 404
