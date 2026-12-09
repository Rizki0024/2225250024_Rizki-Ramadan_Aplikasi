# agents.md — Panduan untuk AI Coding Agent

Dokumen ini ditujukan bagi agen AI (atau pengembang baru) yang melanjutkan proyek **Belajar Kubus dan Balok**.

## Konteks
- Aplikasi web pembelajaran luas permukaan kubus & balok untuk siswa SMP kelas VIII. Antarmuka **Bahasa Indonesia**.
- Monorepo: `frontend/` (React + Vite + React Three Fiber), `backend/` (FastAPI), `supabase/` (SQL), `docs/` (perencanaan).
- Baca dahulu: `docs/prd.md`, `docs/architecture.md`, `docs/task.md`.

## Aturan wajib
1. **Jangan pernah** menaruh `SUPABASE_SECRET_KEY`, `APP_JWT_SECRET`, atau kunci Supabase apa pun di `frontend/`. Frontend hanya mengenal `VITE_API_URL`.
2. Jangan commit file `.env`. Tambahkan variabel baru ke `.env.example` beserta penjelasannya.
3. Kunci jawaban evaluasi (`answer_key`, `explanation`) **tidak boleh** dikirim ke browser sebelum evaluasi dikumpulkan.
4. Setiap endpoint data siswa wajib memakai dependensi `get_current_student` dan memfilter dengan `student.id` dari token.
5. Aturan parser angka harus identik di `frontend/src/utils/number.js` dan `backend/app/services/numbers.py`; ubah keduanya beserta tesnya.
6. Konten materi dan soal evaluasi hanya diedit di `backend/app/data/*.json`, lalu jalankan `scripts/seed_supabase.py`.
7. Jaga beban kognitif: teks pendek, satu konsep per blok, warna sisi konsisten (biru p×l, merah muda p×t, hijau l×t).
8. Jangan menandai tugas selesai di `docs/task.md` sebelum diuji; catat hasil di `docs/testing.md`.

## Perintah
```bash
# backend
cd backend && python -m venv .venv && .venv/Scripts/activate   # Windows (Linux/macOS: source .venv/bin/activate)
pip install -r requirements-dev.txt
uvicorn app.main:app --reload          # http://localhost:8000/docs
python -m pytest

# frontend
cd frontend && npm install
npm run dev                            # http://localhost:5173
npm test
npm run build
```

## Konvensi kode
- Python: type hints, Pydantic v2 untuk validasi, pesan galat Bahasa Indonesia di `HTTPException.detail`.
- React: komponen fungsi + hooks, satu halaman per file di `src/pages/`, CSS biasa di `src/styles/` dengan variabel dari `design.md`.
- Nama variabel/kode dalam bahasa Inggris; teks yang dilihat pengguna dalam Bahasa Indonesia.

## Tambahan v2 (guru virtual)
9. Naskah kelas (`backend/app/data/lessons.json`), bank tanya-jawab (`tutor_kb.json`), materi, dan latihan tidak boleh memuat ukuran/jawaban soal evaluasi (diuji `test_lessons_do_not_leak_evaluation_items`, `test_content_does_not_leak_staged_evaluation`, `generators.test.js`).
10. `ANTHROPIC_API_KEY` dan `GROQ_API_KEY` hanya di backend. Rantai AI: Claude → Groq → curated (`services/tutor/`), bahan prompt bersama di `prompting.py`. Mode bawaan tanpa kunci (curated) harus selalu berfungsi; kegagalan AI harus kembali ke curated.
11. Guru virtual wajib memberi tahu bahwa ia program komputer, menolak topik di luar materi, dan tidak menyimpan audio.
12. Animasi hanya `transform`/`opacity` dan harus menghormati `prefers-reduced-motion`.
13. Logika pemutar ada di `features/classroom/player.js` (fungsi murni). Ubah beserta `player.test.js`.
14. Aset karakter hanya di `frontend/src/features/characters/` (BuSari → rig raster + cadangan Teacher SVG, parts). Satu-satunya karakter yang ditampilkan adalah Bu Sari; karakter siswa sudah dihapus (avatar profil memakai huruf awal nama). Aset lama `features/teacher` & `features/student` tidak boleh dipakai lagi.

## Tambahan v3.4 (kisi-kisi & RMT)
15. Evaluasi = 4 soal bertahap ML-1..ML-4 dari kisi-kisi pengembang (`docs/question-blueprint.md`). Teks & skor per tahap jangan diubah tanpa persetujuan. Penilaian di `backend/app/services/staged.py` (skor parsial + carry-forward); kunci (`key`, `carry`, `explanation` per tahap) hanya dikirim setelah dikumpulkan.
16. Metode pembelajaran mengikuti RMT (`docs/rmt.md`). Setiap segmen kelas wajib punya `rmt: {phase, focus}`; konten baru mengikuti pola tujuan & manfaat → pertanyaan termediasi → penjelasan → refleksi.
17. Bila AI aktif, semua pertanyaan dijawab AI (kecuali "ulangi"); perubahan aturan di `claude_provider.RULES` harus tetap lulus `test_rmt_pedagogy_in_system_prompt`.

## Tambahan v4 (lab Gemini Live — khusus lokal, dewasa)
18. Gemini Live hanya untuk pengujian **lokal** oleh pengembang dewasa (18+); ketentuan Gemini API melarang aplikasi yang ditujukan/kemungkinan diakses anak < 18 tahun. Kode lab hanya di `frontend/src/lab/` (dimuat lewat alias `@live-lab`, hanya saat `npm run dev` + `VITE_LIVE_LAB=1`) dan `backend/app/services/live_lab/` + `routes/live_lab.py` (didaftarkan hanya bila `lab_blockers()` kosong: lokal, tanpa Supabase, bukan Vercel, ada kunci & kode akses). Jangan impor `src/lab/` atau `@google/genai` dari kode aplikasi; build produksi digagalkan oleh `live-lab-build-guard` dan `scripts/check-no-lab.mjs`. `GEMINI_API_KEY`/`LIVE_LAB_PASSCODE` hanya di `backend/.env` lokal (tidak di Vercel, Git, atau chat). Jangan memakai akun/data siswa, jangan menyimpan audio. File pembelajaran yang dibekukan (materi, soal, alur kelas, login, riwayat, tutor Groq) tidak boleh berubah fungsinya; perubahan yang terpaksa menyentuhnya wajib minta persetujuan dulu. Lihat `docs/live-lab.md`.

## Tambahan v5 (profil siswa)
19. Setelah masuk, siswa wajib mengisi profil di `/profil-awal` (dialihkan oleh `RequireAuth` bila `kb_profile_<KODE>.done` belum ada); profil dapat diubah di Pengaturan. Nama & kelas lewat `POST /api/auth/profile` (`get_current_student`, id dari token). Avatar kartun (`features/profile/avatars.jsx`) dan foto opsional **hanya di perangkat** — foto tidak boleh diunggah ke server/pihak ketiga. Uji: `test_profile.py`, `profile.test.js`, `e2e/profile.e2e.mjs`; suite E2E lain memakai `PROFILE_DONE`.
