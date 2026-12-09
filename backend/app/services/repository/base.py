"""Antarmuka penyimpanan. Route API hanya bergantung pada kelas ini."""
from __future__ import annotations

from abc import ABC, abstractmethod


class RepositoryUnavailable(Exception):
    """Database tidak dapat dihubungi."""


class Repository(ABC):
    mode: str = "abstract"

    def ping(self) -> None:
        """Query ringan ke database (tanpa cache). Dipakai cron keep-alive agar proyek Supabase gratis tidak di-pause."""

    # --- siswa ---
    @abstractmethod
    def get_student_by_code(self, code: str) -> dict | None: ...

    @abstractmethod
    def get_student(self, student_id: str) -> dict | None: ...

    @abstractmethod
    def touch_login(self, student_id: str) -> None: ...

    def update_student_profile(self, student_id: str, nickname: str, class_name: str | None) -> dict | None:
        """Ubah nama & kelas milik siswa itu sendiri (kolom yang sudah ada). Mengembalikan data siswa terbaru."""
        raise NotImplementedError

    # --- konten ---
    @abstractmethod
    def list_materials(self) -> list[dict]: ...

    @abstractmethod
    def get_material(self, slug: str) -> dict | None: ...

    @abstractmethod
    def list_evaluation_questions(self) -> list[dict]: ...

    @abstractmethod
    def list_all_questions(self) -> list[dict]:
        """Semua soal termasuk nonaktif (untuk membuka riwayat lama)."""

    # --- attempt ---
    @abstractmethod
    def create_attempt(self, data: dict) -> dict: ...

    @abstractmethod
    def get_attempt(self, attempt_id: str, student_id: str) -> dict | None:
        """Hanya mengembalikan attempt milik student_id."""

    @abstractmethod
    def find_open_evaluation(self, student_id: str) -> dict | None: ...

    @abstractmethod
    def update_attempt(self, attempt_id: str, data: dict, only_if_status: list[str] | None = None) -> dict | None:
        """Mengembalikan baris terbaru, atau None jika status tidak cocok (mencegah kirim ganda)."""

    @abstractmethod
    def list_attempts(self, student_id: str) -> list[dict]:
        """Attempt yang sudah dikumpulkan, terbaru dahulu."""

    def list_all_evaluation_attempts(self) -> list[dict]:
        """Rekap semua attempt evaluasi yang sudah dikumpulkan (khusus guru/admin)."""
        raise NotImplementedError

    def get_evaluation_attempt_for_admin(self, attempt_id: str) -> dict | None:
        """Detail satu attempt evaluasi yang sudah dikumpulkan beserta identitas siswa (khusus guru/admin)."""
        raise NotImplementedError

    # --- jawaban ---
    @abstractmethod
    def insert_answers(self, rows: list[dict]) -> None: ...

    @abstractmethod
    def list_answers(self, attempt_id: str) -> list[dict]: ...
