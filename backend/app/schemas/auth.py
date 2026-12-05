from __future__ import annotations

import re
from datetime import datetime

from pydantic import BaseModel, field_validator

from app.models.constants import CODE_PATTERN, PIN_PATTERN


class LoginRequest(BaseModel):
    code: str
    pin: str

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = (v or "").strip().upper()
        if not v:
            raise ValueError("Kode siswa wajib diisi.")
        if not re.match(CODE_PATTERN, v):
            raise ValueError("Format kode siswa tidak valid. Contoh: KB-001.")
        return v

    @field_validator("pin")
    @classmethod
    def _pin(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("PIN wajib diisi.")
        if not re.match(PIN_PATTERN, v):
            raise ValueError("PIN harus 4–6 angka.")
        return v


class StudentOut(BaseModel):
    id: str
    code: str
    nickname: str
    class_name: str | None = None


class LoginResponse(BaseModel):
    token: str
    expires_at: datetime
    student: StudentOut


_NAME_RE = re.compile(r"^[^\W\d_][\w .'\-]*$", re.UNICODE)
_CLASS_RE = re.compile(r"^[\w .\-/]*$", re.UNICODE)


class ProfileUpdate(BaseModel):
    """Nama & kelas yang diisi siswa setelah masuk (dapat diubah lagi di Pengaturan)."""
    nickname: str
    class_name: str | None = None

    @field_validator("nickname")
    @classmethod
    def _nickname(cls, v: str) -> str:
        v = " ".join((v or "").split())
        if len(v) < 2:
            raise ValueError("Nama minimal 2 huruf.")
        if len(v) > 40:
            raise ValueError("Nama maksimal 40 karakter.")
        if not _NAME_RE.match(v):
            raise ValueError("Nama hanya boleh berisi huruf, angka, spasi, titik, tanda petik, atau tanda hubung.")
        return v

    @field_validator("class_name")
    @classmethod
    def _class_name(cls, v: str | None) -> str | None:
        v = " ".join((v or "").split()).upper()
        if not v:
            return None
        if len(v) > 20 or not _CLASS_RE.match(v):
            raise ValueError("Kelas maksimal 20 karakter, contoh: VIII-A.")
        return v

