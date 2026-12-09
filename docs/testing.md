# Rencana & Laporan Pengujian

Aturan: sebuah fitur hanya ditandai **Lulus** jika benar-benar sudah diuji. Kolom *Hasil* diisi saat pengujian dilakukan.

## 1. Uji otomatis

| Lapisan | Alat | Perintah | Cakupan |
|---|---|---|---|
| Backend | pytest + FastAPI TestClient (mode lokal) | `cd backend && python -m pytest` | Login (benar/salah/format/kunci), token, materi, evaluasi (start/resume/submit/penilaian/kepemilikan), latihan (validasi), riwayat, parser angka, integritas bank soal |
| Frontend | Vitest | `cd frontend && npm test` | Parser angka Indonesia, generator soal latihan (jawaban konsisten, bilangan bulat), aturan bintang |
| Build | Vite | `cd frontend && npm run build` | Kode frontend dapat dikompilasi untuk produksi |

## 2. Uji manual (checklist)

| No | Skenario | Langkah | Hasil diharapkan | Hasil |
|---|---|---|---|---|
| M1 | Login benar | KB-001 / 1234 | Masuk, "Halo, Elang" | ✅ Lulus (E2E) |
| M2 | Login salah | KB-001 / 0000 | "Kode siswa atau PIN salah." | ✅ Lulus (E2E) |
| M3 | Input kosong / format | kosongkan PIN; PIN "12a" | Pesan validasi tanpa memanggil server | ✅ Lulus (E2E) |
| M4 | Kunci percobaan | 6× PIN salah | Pesan tunggu 5 menit | ✅ Lulus (pytest; belum diuji lewat UI) |
| M5 | Navigasi | Buka semua 6 menu, tombol ←, Keluar | Tidak ada halaman kosong/galat; rute terlindungi mengarah ke Login | ✅ Lulus (E2E) |
| M6 | Materi kubus & balok | Baca 4 materi, buka pembahasan contoh | Semua bagian contoh tampil (Diketahui…Interpretasi) | ✅ Lulus (E2E) |
| M7 | Visualisasi 3D | Putar dengan jari/mouse, ubah ukuran, buka jaring | Label & luas berubah sesuai; animasi halus | ✅ Lulus (E2E, Chromium + SwiftShader) |
| M8 | Fallback 2D | Pilih "Tampilan 2D" | Gambar SVG + jaring-jaring tampil | ✅ Lulus (E2E) |
| M9 | Input jawaban | kosong, "abc", "4,5", "1.800" | Pesan sesuai aturan; nilai terbaca benar | ✅ Lulus (E2E + unit test) |
| M10 | Latihan | Selesaikan 1 level | Umpan balik langsung, pembahasan, progres, skor, bintang | ✅ Lulus (E2E) |
| M11 | Evaluasi | Kerjakan 10 soal | Tidak ada kunci selama mengerjakan; nilai, benar/salah, pembahasan setelah kirim | ✅ Lulus (E2E) |
| M12 | Timer | Muat ulang halaman saat evaluasi | Waktu berlanjut, jawaban tidak hilang | ✅ Lulus (E2E, setelah perbaikan bug) |
| M13 | Simpan online | Cek tabel `quiz_attempts` di Supabase | Baris baru dengan nilai yang sama | ✅ Lulus (Supabase, 13 Nov 2026) |
| M14 | Riwayat | Buka Hasil Belajar | Latihan & evaluasi tercantum; pembahasan evaluasi dapat dibuka | ✅ Lulus (E2E, mode lokal) |
| M15 | HP Android | Chrome Android, lebar ±360–412 px | Tidak ada scroll horizontal; tombol mudah disentuh; keyboard angka muncul | 🟡 Lulus di emulasi Pixel 7 (412 px); belum di HP Android fisik |
| M16 | Laptop | Chrome/Edge 1366 px | Tata letak 2 kolom pada materi & visualisasi | ✅ Lulus (E2E 1366 px) |
| M17 | Offline | Matikan data saat evaluasi, kirim | Banner offline; jawaban tersimpan; "Kirim ulang" berhasil setelah online | ✅ Lulus (E2E, mode offline Playwright) |
| M18 | Server mati | Hentikan backend, coba login | Pesan "Server belum bisa dihubungi…" | ✅ Lulus (E2E) |
| M19 | Keamanan DB | Panggil REST Supabase dengan anon key ke `students`/`questions` | Ditolak / data kosong | ✅ Lulus (Supabase, 13 Nov 2026) |
| M20 | Akses data siswa lain | Pakai token A untuk `GET /api/attempts/<id milik B>` | 404 | ✅ Lulus (pytest + E2E) |
| M21 | Integrasi FE–BE produksi | Alur lengkap di URL Vercel | Semua langkah berhasil | ✅ Lulus (produksi Vercel, 13 Nov 2026) |

Uji M19:
```bash
curl "https://<project>.supabase.co/rest/v1/students?select=*" -H "apikey: <publishable/anon key>"
# Diharapkan: galat izin (permission denied) atau [] — bukan data siswa
```

## 3. Laporan hasil

Lihat bagian **Laporan** di bawah. Bagian ini diperbarui setiap kali pengujian dijalankan.

### Laporan — 13 November 2026 (lingkungan lokal, backend mode lokal)

**Uji otomatis**

| Lapisan | Hasil |
|---|---|
| Backend pytest | **42/42 lulus** (auth, validasi, penguncian login, token palsu, evaluasi start/resume/submit, permintaan start bersamaan, kepemilikan data, latihan, parser angka, integritas & kebenaran matematis bank soal) |
| Frontend Vitest | **25/25 lulus** (parser angka identik dengan backend, aturan bintang, 400 set soal acak diperiksa: tanpa NaN, kunci bulat, opsi unik, kunci cocok dengan perhitungan) |
| Build produksi | **Berhasil**. Bundel awal ±102 KB gzip; Three.js (±256 KB gzip) dimuat terpisah hanya saat gambar 3D dibuka |

**Uji ujung-ke-ujung (Playwright, Chromium headless)** — emulasi Pixel 7 + laptop 1366×768, frontend dev server + backend lokal: **36/36 cek lulus** ditambah uji server mati (M18).

**Bug yang ditemukan dan diperbaiki saat pengujian**

| Bug | Penyebab | Perbaikan |
|---|---|---|
| Jawaban evaluasi hilang setelah muat ulang | Dua permintaan `start` bersamaan membuat dua attempt | Penjaga di frontend + kunci per siswa di backend + tes `test_concurrent_start_creates_single_attempt` |
| Label p/l/t tidak tampil di 3D & peringatan React | Komponen `Html` drei membuat React root terpisah | Label diganti sprite bertekstur kanvas (tanpa DOM) |
| Three.js ikut dimuat di halaman awal | Pengaturan `manualChunks` | Pengaturan dihapus; Three.js kembali lazy |

**Uji integrasi Supabase sungguhan (13 Nov 2026)** — backend lokal terhubung ke proyek Supabase, memakai akun uji sementara yang dihapus setelahnya: **17/17 lulus**. Cakupan: login, materi dari DB, evaluasi tanpa kunci jawaban, nilai tersimpan di `quiz_attempts` (M13), 10 baris `quiz_answers`, latihan, riwayat, pembahasan. RLS (M19): kunci publik (publishable) **ditolak (401)** untuk `students`, `questions`, `quiz_attempts`, `quiz_answers`, serta tidak dapat menulis nilai; `materials` boleh dibaca publik sesuai rancangan.

**Uji ujung-ke-ujung produksi (13 Nov 2026)** — frontend https://belajar-kubus-balok.vercel.app + backend https://kubus-balok-api.vercel.app + Supabase, emulasi Pixel 7 & laptop 1366 px, dua akun uji sementara (dihapus setelahnya): **36/36 lulus** (M21), termasuk penyimpanan online, muat ulang evaluasi, mode offline + kirim ulang, dan isolasi data antarsiswa. CORS diperiksa: hanya domain frontend yang diizinkan.

**Belum diuji (jujur):** HP Android fisik (M15). Uji 3D dilakukan dengan renderer perangkat lunak, bukan GPU HP. Uji 3D dilakukan dengan renderer perangkat lunak (SwiftShader), bukan GPU HP.

## 4. Pengujian versi 2 (guru virtual) — 14 November 2026

Lingkungan: branch `redesign-guru-virtual`, backend mode lokal (data bersih), Chromium headless (Playwright), emulasi Pixel 7 & laptop 1366 px.

### Ringkasan
| Lapisan | Hasil | Catatan |
|---|---|---|
| Backend pytest | **71/71 lulus** | 42 lama + 29 baru (lessons, tutor curated, keamanan endpoint, validasi, batas permintaan, provider Claude dengan client tiruan, fallback) |
| Frontend Vitest | **42/42 lulus** | 25 lama + 17 baru (pemutar pelajaran, interupsi & lanjut, klasifikasi "sudah paham?") |
| Build produksi | **Berhasil** | bundel awal 153 KB gzip (sebelumnya 102 KB; tambahan Motion + kelas guru) |
| E2E fitur lama | **36/36 lulus** | tanpa perubahan pada skrip uji |
| E2E fitur baru | **33/33 lulus** | `e2e/v2.e2e.mjs` |

### Cakupan E2E v2
| Kode | Skenario | Hasil |
|---|---|---|
| B1–B4 | Beranda v2, tab bar, progres bertambah, *reduced motion* dihormati | ✅ |
| C1 | Karakter guru tampil & berganti ekspresi (mendengarkan, berpikir, apresiasi) | ✅ |
| D1–D12 | Daftar pelajaran, mode fokus, papan bertahap + sorotan, jeda, cek pemahaman, lanjut bagian, selesai, status "Selesai" | ✅ |
| E1–E5 | Mikrofon aktif + indikator, konfirmasi transkrip, izin mikrofon ditolak → ketik, jawaban suara "sudah paham" | ✅ (mikrofon tiruan) |
| F1–F6 | Jawaban sesuai konteks, "sudah paham?", penjelasan alternatif, **lanjut dari baris yang disela**, tolak di luar topik, perhitungan terpandu | ✅ |
| G1–G3 | Layanan tutor 503, offline saat bertanya, muat ulang tanpa kehilangan progres | ✅ |
| M16 | Laptop: papan & guru berdampingan | ✅ |

### Bug yang ditemukan & diperbaiki selama pengujian v2
| Bug | Perbaikan |
|---|---|
| Pertanyaan tak relevan ("kubus bisa menggelinding?") dijawab rumus kubus karena satu kata umum + bonus konteks | Aturan pencocokan sebagian diperketat + tes regresi |
| "54 bagi 12" tidak dihitung (tanpa kata "berapa") | Urutan pemeriksaan aritmetika diperbaiki |
| Tombol "Sudah/Belum paham" baru muncul setelah jawaban panjang selesai dibacakan (±18 dtk) | Tombol tampil begitu jawaban datang; menekannya menghentikan suara |
| Jawaban suara "sudah" bisa terkirim sebagai pertanyaan (closure basi) | Memakai `ref` |

### Belum dapat diuji (jujur)
| Skenario | Alasan |
|---|---|
| Mikrofon & suara sungguhan di HP Android (Chrome) | Butuh perangkat fisik — **lakukan manual**: izinkan mikrofon, tanya "kenapa dikali enam", periksa suara id-ID |
| Kualitas suara Bahasa Indonesia | Tergantung mesin TTS perangkat (headless tidak punya suara id-ID → mode teks diuji) |
| Mesin Claude dengan kunci asli | Tidak ada API key (berbayar); diuji dengan client tiruan termasuk kegagalan & penolakan |
| Koneksi lambat sungguhan | Hanya offline & layanan gagal yang disimulasikan |
| Versi v2 di produksi (Vercel + Supabase) | Branch belum di-push/deploy; menunggu persetujuan |

### Regresi setelah desain v2.1 (14 November 2026)
pytest **71/71**, vitest **42/42**, build berhasil, E2E fitur lama **36/36** (data bersih), E2E v2 **33/33**.
Catatan: pada satu run pertama setelah perubahan kode, E2E lama sempat *timeout* (kemungkinan server dev Vite sedang mengompilasi modul baru). Run ulang pada data bersih lulus 36/36. Dicatat sebagai potensi uji *flaky*.

## 5. Pengujian v3 — redesign mengikuti papan desain (14 November 2026)

| Lapisan | Hasil |
|---|---|
| Backend pytest | **71/71** (backend tidak diubah) |
| Frontend Vitest | **49/49** (+7: garis waktu video, aksi GOTO, poin & lencana) |
| Build produksi | berhasil; bundel awal ±167 KB gzip |
| E2E fitur lama | **36/36** (data bersih) |
| E2E guru virtual (v2) | **33/33** |
| E2E v3 (`e2e/v3.e2e.mjs`) | **32/32**: halaman awal, 6 menu, poin, navigasi bawah, laci menu (Escape), visualisasi (Putar, Jaring-jaring, Mode 2D), slide materi (Lanjut/Kembali/bacakan/Lihat semua), video (waktu berjalan, CC, Ringkasan Materi, Ajukan Pertanyaan, kembali), pengaturan (tampilan guru, kurangi animasi, tersimpan), profil (lencana + syarat), keluar |

**Perubahan selektor pada skrip uji lama** (cakupan pemeriksaan tidak dikurangi):
| Pemeriksaan | Sebelum | Sesudah | Alasan |
|---|---|---|---|
| Petunjuk | heading "Cara memakai aplikasi" | "Cara Menggunakan Aplikasi" | teks sesuai referensi |
| Materi | langsung mencari rumus | klik "Lihat semua" dulu | materi kini per slide |
| Visualisasi | balok tampil awal; tombol "Buka jaring-jaring", "2D/3D" | klik tab Balok; "Jaring-jaring"; "Mode 2D" | kontrol sesuai referensi |
| Evaluasi | tombol "Berikutnya" | "Selanjutnya" | label sesuai referensi |
| Hasil | heading "Nilai Evaluasi", `.stats` | teks "Nilai Akhir", `.result-stats` | kartu hasil baru |
| Beranda (v2) | heading "Belajar Bersama", tab "Guru", `.progress-card` | tautan "Belajar Bersama Guru", `.progress-hero` | beranda grid 6 menu |

**Masalah yang ditemukan & diperbaiki saat uji visual v3**: label 3D terlalu besar menutupi kubus; navigasi bawah menutupi tombol slide materi; judul logo terbaca "BelajarKubus" oleh pembaca layar; teks kelas guru kurang kontras di atas gradasi; baris pengaturan terlalu sempit; lencana belum bisa diketuk di HP.

**Belum diuji**: HP Android fisik (suara, mikrofon, performa 3D) dan versi v3 di produksi.

## 6. Pengujian v3.1 — aset karakter baru (15 November 2026)
pytest **71/71**, vitest **49/49**, build berhasil, E2E fitur lama **36/36** (data bersih), E2E guru virtual **33/33**, E2E v3 **33/33**.
Perubahan uji: v2 B4 kini memeriksa kelas animasi `.c-body` milik aset baru; v3 S1 (ganti tampilan guru "berkerudung") **dihapus karena fiturnya dihapus atas permintaan**, diganti S1 (7 pose guru + 3 pose siswa di galeri) dan S1b (tidak ada sisa pilihan lama).
Pemeriksaan visual galeri `/karakter` menemukan & memperbaiki: rambut kaku → bergelombang; tangan kecil & menggantung → lebih besar, tubuh dipotong di pinggang; leher terlalu panjang (guru & siswa); tangan pose berpikir/mendengar tertutup tubuh/rambut → dipindah ke lapisan depan; lengan kemeja siswa tak terlihat di latar putih → diberi garis tepi.

## 7. Pengujian v3.2 — mesin rig karakter raster (15 November 2026)
| Lapisan | Hasil |
|---|---|
| Vitest | **54/54** (+5 logika rig: validasi manifest, pemetaan pose, bentuk mulut per vokal, kedip/ekspresi/bicara, mask area) |
| Build | berhasil |
| E2E rig (`e2e/rig.e2e.mjs`) | **9/9** — gambar uji dibangkitkan kanvas & disajikan via intersepsi jaringan: cadangan SVG tanpa aset, rig raster dengan aset, cadangan pose, berkedip, sinkron bibir (sinyal kata), Penyetel Rig, manifest rusak ditolak. Hasil tempel varian diperiksa visual: mulut/mata hanya berubah di kotak area |
| E2E guru virtual (v2) | **33/33** |
| E2E v3 | **33/33** |

Catatan:
- H8 (laci tertutup dengan Escape) sempat gagal: fungsi benar (5/5 tertutup), tetapi animasi tutup 0,5–0,9 dtk melebihi jeda tetap 0,5 dtk di tes. Perbaikan: animasi laci dipercepat (±0,37 dtk) dan tes menunggu laci tertutup (maks. 3 dtk), bukan jeda tetap.
- Satu run v3 berhenti karena `/karakter` *timeout* saat dimuat, tepat setelah file diubah (server dev sedang memproses ulang). Diukur ulang: halaman dimuat ±0,5 dtk (3×), run ulang lulus 33/33. Dicatat sebagai potensi uji *flaky*.
- Belum diuji: aset karakter asli (belum tersedia) dan sinkron bibir dengan suara id-ID sungguhan di HP.


## 8. Pengujian v3.3 — aset asli Bu Sari terpasang (15 November 2026)
Aset: 25 gambar dari pengembang (6 pose; varian mata/mulut dibuat dengan inpainting). Diproses dengan `frontend/scripts/build_character_assets.py`: latar putih JPG *think*/*listen* dihapus (termasuk sisa latar yang terkurung rambut), varian disimpan dengan topeng per piksel (`"mask": "baked"`), frame tampilan kepala–pinggang. Total aset 3,6 MB (varian 10–30 KB).

| Lapisan | Hasil |
|---|---|
| Pemeriksa aset `scripts/check-character-assets.mjs` | **35 OK, 0 gagal** |
| Vitest | **56/56** (+2: frame tampilan, topeng baked) |
| Build | berhasil |
| E2E fitur lama (data bersih) | **36/36** |
| E2E guru virtual (v2) | **33/33** |
| E2E v3 | **33/33** |
| E2E rig | **10/10** (+R9: aset asli tampil, tidak ada gambar rusak; R1 kini menyimulasikan manifest hilang) |

Perubahan uji: pemilih `svg.teacher` diganti `[data-character="teacher"]` (berlaku untuk rig raster & SVG cadangan); v2 B4 memeriksa `.c-body` atau `.rig-body`.
Pemeriksaan visual: galeri `/karakter`, kelas desktop, beranda HP; wajah saat kedip, kata "balok" (mulut lebar), "kubus" (bulat), "sisi" (terbuka), ekspresi bangga. Ditemukan & diperbaiki: bercak terang di rambut dekat mata kanan saat varian mata tampil (AI sedikit mengubah helai rambut; kotak + mask elips ikut menempelkannya) → diganti topeng per piksel.
Belum diuji: sinkron bibir dengan suara id-ID sungguhan dan performa di HP Android fisik.

## 9. Karakter siswa dihapus (15 November 2026)
Atas permintaan pengembang hanya Bu Sari yang ditampilkan: `features/characters/Student.jsx` dihapus; halaman awal & laci menu memakai Bu Sari (pose melambai); avatar profil memakai huruf awal nama siswa; bagian "Siswa" di galeri dihapus.

| Lapisan | Hasil |
|---|---|
| pytest | **72/72** (+1 `test_local_repository.py`) |
| Vitest | **56/56** |
| Build | berhasil |
| E2E fitur lama (data bersih) | **36/36** |
| E2E guru virtual (v2) | **33/33** |
| E2E v3 | **33/33** (H1 kini: Bu Sari di halaman awal & tidak ada karakter siswa; S1: 7 pose Bu Sari, 0 karakter siswa) |
| E2E rig | **10/10** |

Ditemukan saat regresi & diperbaiki: penyimpanan lokal JSON (hanya mode pengembangan/E2E, bukan Supabase) sesekali gagal `PermissionError: Access is denied` saat mengganti `db.json` di Windows → evaluasi gagal dikirim (500). Perbaikan: kunci penulisan, file sementara unik, coba ulang. Tes baru gagal pada kode lama dan lulus pada kode baru.
Catatan: satu run legacy sempat berhenti saat Playwright mengambil *screenshot* halaman penuh (timeout alat uji, bukan fungsi aplikasi); run ulang dengan data bersih lulus 36/36.

## 10. Deploy v3 ke produksi (15 November 2026)
`redesign-v3` digabung (*fast-forward*) ke `main` dan di-push; Vercel membangun ulang frontend & backend otomatis. Tidak ada perubahan skema Supabase; mode tutor produksi `curated` (tanpa biaya).

Uji asap produksi **tanpa menulis data** (emulasi Pixel 7): **12/12** setelah koreksi P9.
- Halaman awal menampilkan Bu Sari (rig raster), tanpa karakter siswa; galeri 13 rig, 0 gambar rusak; Bu Sari berkedip; halaman masuk tampil; halaman siswa tanpa login diarahkan ke Masuk; tidak ada galat JavaScript.
- API sehat (`storage: supabase`, `tutor: curated`); rute guru virtual tersedia; CORS hanya mengizinkan domain frontend.
- Endpoint data siswa tanpa token → **401** (`/api/attempts`, `/api/auth/me`, `/api/evaluations/start`, `/api/tutor/ask`). `/api/lessons` & `/api/materials` sengaja publik (konten ajar); respons tidak memuat `answer_key`/`explanation`. (P9 awalnya mengharapkan 401 untuk `/api/lessons` — ekspektasi tes yang salah, bukan bug.)
- Bundel JS frontend dipindai: tidak ada kunci rahasia.

Belum diuji di produksi: alur login → kelas → evaluasi dengan akun sungguhan (perlu akun uji sementara di Supabase atau akun siswa nyata), suara id-ID & mikrofon di HP Android fisik.

## 11. Perbaikan suara Bu Sari di HP Android (15 November 2026)
Laporan pengembang: di HP, video pembelajaran tidak bersuara. Penyebab yang ditemukan di `features/voice/speech.js` & `pages/VideoLesson.jsx`:
1. Sebagian HP Android menamai suara Indonesia dengan kode Java lama `in-ID`/`in_ID`; aplikasi hanya mencari `id…` → suara tidak ditemukan → mode teks (bisu). Kini `isIndonesianLang` menerima `id`/`in` dengan `-` atau `_`; di Android tanpa suara terdaftar, ucapan tetap dikirim dengan `lang = id-ID` ke mesin TTS bawaan.
2. Halaman Video tidak menunggu daftar suara dimuat (di HP dimuat terlambat) → kini `speak()` menunggu `voicesReady()`.
3. Bug Chrome Android: `speak()` tepat setelah `cancel()` kadang diabaikan → jeda 80 ms bila masih berbicara; `resume()` sebelum `speak()`.
4. Galat suara dianggap "selesai" sehingga video berjalan diam-diam → kini dicatat (`voiceStatus.error`) dan dilanjutkan dengan mode teks.
5. `unlockSpeech()` dipanggil langsung di ketukan tombol Putar/Mulai (Video & Kelas).
Tambahan: peringatan suara di halaman Video (sama seperti Kelas) dan **Tes suara** + diagnosis di Pengaturan (suara dipakai, daftar suara Indonesia, galat).

| Lapisan | Hasil |
|---|---|
| Vitest | **60/60** (+4 `speech.test.js`: kode `in-ID`/`in_ID`, pilihan suara lokal, suara Android dipakai, galat → mode teks) |
| Build | berhasil |
| E2E legacy / v2 / v3 / rig | **36/36**, **33/33**, **33/33**, **10/10** (rig: R2/R9 kini menunggu semua rig dirender — sempat gagal karena menghitung terlalu cepat; 3× berturut-turut lulus) |
| Tes suara di emulasi Pixel 7 | jalur "bawaan Android (id-ID)" berjalan, laporan diagnosis tampil, tanpa galat JS |

Belum terbukti: bunyi sungguhan di HP Android fisik — menunggu uji ulang pengembang memakai tombol **Tes suara**.

## 12. Revisi: AI Bu Sari, evaluasi kisi-kisi bertahap, metode RMT (16 November 2026)
Perubahan: (1) tutor AI-first bila `ANTHROPIC_API_KEY` diisi + *system prompt* RMT, tanpa AI tidak mengulang jawaban sama; (2) evaluasi = 4 soal kisi-kisi ML-1..ML-4 bertahap, skor per tahap, carry-forward, total 24; (3) naskah kelas & materi direvisi mengikuti RMT (tujuan & manfaat, pertanyaan termediasi, fase Input/Elaborasi/Output/Refleksi, segmen baru cer-5 Reasoning & cer-6 memeriksa pekerjaan); (4) latihan level Literasi & Bank Soal; (5) suara: daftar suara cukup ditunggu sekali.

| Lapisan | Hasil |
|---|---|
| pytest | **77/77** (baru: penskoran parsial & carry-forward sesuai kisi-kisi, kunci dicek ulang dengan hitungan langsung, kunci/pembahasan tidak bocor saat mengerjakan, AI menjawab semua kecuali "ulangi", mode tanpa AI tidak mengulang jawaban, unsur RMT di *system prompt*, anti-kebocoran ukuran & jawaban ke konten, fase RMT di setiap segmen) |
| Vitest | **66/66** (baru: level Literasi 4 indikator tanpa angka evaluasi, Bank Soal, pemeriksaan pekerjaan teman, daftar suara ditunggu sekali) |
| Build | berhasil |
| E2E fitur lama | **38/38** (evaluasi kini: tahap & poin tampil, muat ulang menyimpan isian tahap, kirim offline → ulang, skor x/24, pembahasan per tahap 21 tahap, riwayat dibuka ulang; M16b slide pembuka "Tujuan & manfaat") |
| E2E guru virtual | **33/33** (D6 batas waktu 20 → 45 dtk karena kalimat pembuka tujuan; E2 kini menunggu ekspresi maks. 3 dtk — sempat gagal 1× karena waktu, 3 run berikutnya lulus) |
| E2E v3 / rig | **33/33**, **10/10** |

Tes anti-kebocoran dibuktikan bisa gagal: menyisipkan "Kotak 50 cm, 30 cm, dan 20 cm" ke naskah kelas → gagal sesuai harapan. Saat menulis tes ditemukan & diperbaiki: contoh "pekerjaan Rina" semula memakai urutan 60 + 50 + 30 yang mirip ML-3 → diganti balok 9 × 6 × 4 cm. Nilai 2.400 cm² (contoh kotak sepatu 30 × 20 × 12) sama dengan luas Kotak A ML-1 secara kebetulan → dicatat sebagai pengecualian beralasan di tes.

**Belum diuji (jujur):** jawaban AI sungguhan (belum ada kunci API; diuji dengan klien tiruan), migrasi & seed di Supabase produksi (menunggu pengembang menjalankan SQL), suara di HP Android fisik.

### Deploy revisi ke produksi (16 November 2026)
Pengembang menjalankan migrasi `2026-11-16_soal_bertahap.sql` di Supabase → `seed_supabase.py`: 14 soal (ML-1..ML-4 aktif, EV-01..EV-10 nonaktif, tidak dihapus). Pemeriksaan baca-saja kode baru terhadap Supabase produksi: 4 soal tersusun mudah → sulit, tidak ada kunci/pembahasan di data untuk siswa, kunci setiap soal bernilai 6/6, riwayat lama tetap terbaca. `main` di-push → Vercel; uji asap produksi **12/12** (P9 diperbarui: daftar kelas memang publik, tanpa kunci jawaban); `/api/health` → `tutor: curated` (AI belum aktif). Endpoint evaluasi/riwayat tanpa token → 401.
Belum diuji di produksi: mengerjakan evaluasi dengan akun siswa sungguhan.

## 13. AI gratis via Groq (18 November 2026)
Rantai guru virtual: Claude (berbayar, opsional) → **Groq** (gratis, `GROQ_API_KEY`) → curated. Groq memakai *system prompt* ringkas (aturan RMT + pelajaran yang sedang dibuka; < 6.000 karakter), `reasoning_effort: low` & `include_reasoning: false` untuk gpt-oss, dan berpindah model (gpt-oss-120b → llama-3.3-70b → gpt-oss-20b) saat HTTP 429/5xx dengan mengistirahatkan model sesuai `retry-after`. Jawaban dibersihkan dari markdown/LaTeX karena dibacakan. Label jawaban di layar: "Dijawab AI · bisa keliru, cek dengan guru" / "Jawaban dasar Bu Sari".

| Lapisan | Hasil |
|---|---|
| pytest | **83/83** (+6 `test_groq.py`, klien HTTP tiruan: prompt ringkas & parameter penalaran, pindah model + istirahat 429, semua gagal → curated, tanda di luar materi, urutan Claude → Groq, aktif dari variabel lingkungan) |
| Vitest | **66/66** |
| Build | berhasil |
| E2E | lihat catatan di bawah |

**Catatan lingkungan uji:** di komputer pengembang, Chromium dengan SwiftShader (rendering CPU) kini sangat lambat (screenshot resolusi HP > 20 dtk, kanvas 3D > 20 dtk), sementara tanpa SwiftShader screenshot ±0,6 dtk dan halaman berjalan ±60 fps. Bukan kerusakan aplikasi. Penyesuaian tes: screenshot memakai `scale: 'css'` dan tidak menggugurkan tes bila lambat (hanya dokumentasi); v2 tidak lagi memakai SwiftShader (tidak menguji 3D); tunggu kanvas 3D di legacy 20 → 60 dtk. Hasil: legacy **38/38** (data bersih, dijalankan sendirian), v2 **33/33** (2× berturut-turut, dijalankan sendirian), v3 **33/33**, rig **10/10**. Saat v2 dijalankan bersamaan dengan v3, D7/F4 sempat gagal karena perebutan CPU; dijalankan sendirian lulus.

**Belum diuji:** panggilan Groq sungguhan (menunggu `GROQ_API_KEY` dari pengembang).

## 14. Uji Groq sungguhan di produksi (19 November 2026)
`GROQ_API_KEY` diisi pengembang di Vercel. `/api/health` → `"tutor":"groq"`; `/api/tutor/status` → `chain: ["groq","curated"]`. Diuji dengan akun demo KB-001:

| Pertanyaan | Sumber | Waktu | Hasil |
|---|---|---|---|
| kenapa luas permukaan kubus dikali 6? | groq | 1,4 dtk | ✅ penjelasan 6 sisi persegi sama besar + pertanyaan pemandu |
| kalau rusuknya 5 cm berapa luasnya? | groq | 1,8 dtk | ✅ membimbing sampai 6 × 25 cm², langkah akhir diserahkan ke siswa |
| apa bedanya luas permukaan sama volume? | groq | 1,5 dtk | ✅ cm² vs cm³, "kulit" vs "isi" |
| siapa presiden pertama indonesia? | groq | 1,0 dtk | ✅ ditolak (di luar materi), diajak kembali |
| kamu manusia atau robot? | groq | 1,3 dtk | ✅ mengaku program komputer, ⚠️ sempat ditandai di luar materi |

Perbaikan: aturan 10 memperjelas bahwa pertanyaan tentang Bu Sari bukan di luar materi; `clean_answer` menormalkan tanda hubung/spasi khusus (U+2011, U+00A0) agar dibacakan wajar. pytest **85/85** (+2 tes).

## 15. Login gagal "Database sedang tidak dapat dihubungi" (4 Desember 2026)
Diagnosis: `/api/health` backend OK, tetapi `/api/auth/login` → 503. Domain proyek Supabase tidak dikenali DNS (juga lewat 8.8.8.8) → proyek Supabase gratis di-*pause* karena tidak aktif ±7 hari (uji terakhir 19 Nov). Pemulihan: *Restore project* di dashboard Supabase (oleh pengembang).
Pencegahan: endpoint `/api/keepalive` (query ringan tanpa cache ke `materials`, dilindungi `CRON_SECRET`) + Vercel Cron harian di `backend/vercel.json`. pytest **88/88** (+3 `test_keepalive.py`: wajib rahasia bila diisi, 503 saat database dijeda, ping tanpa cache).
Hasil setelah *Restore* + deploy: login KB-001 200, materi 200, riwayat 200; `/api/keepalive` tanpa rahasia → 401 (CRON_SECRET aktif). Jadwal cron dicek pengembang di Vercel → Settings → Cron Jobs.

## 16. Lab Gemini Live — PHASE 1 (4 Desember 2026)
Batas: hanya lokal, pengembang dewasa, tidak masuk build produksi (lihat `docs/live-lab.md`). Baseline regresi: commit `4d45a59`.

| Uji | Hasil |
|---|---|
| Hash 119 file pembelajaran beku (materi, soal, halaman, alur kelas, login, riwayat, tutor Groq, Supabase, karakter) | **Tidak ada yang berubah** |
| Snapshot API lokal (4 pelajaran, 4 materi, 4 soal evaluasi publik) | **Identik**; satu-satunya beda adalah `position` soal yang memang diacak per percobaan. Kunci jawaban tidak ada di respons publik. |
| Endpoint API saat lab mati | 14 endpoint yang sama; tidak ada `/api/lab/*` |
| Build produksi + pemindai `check-no-lab` | Lulus (6 file bersih, 10 penanda). Juga lulus dengan `VITE_LIVE_LAB=1` (build mengabaikannya). |
| Pagar build (uji negatif) | Impor paksa `src/lab/live/index.js` dan `liveSession.js` → **build ditolak** oleh `live-lab-build-guard`; penanda disusupkan ke `dist/` → pemindai **gagal (exit 1)** |
| Bundle produksi vs baseline | Aset & ukuran sama; JS utama berbeda **satu token `null`** (anak rute lab yang kosong); CSS identik |
| pytest | **108/108** (88 lama + 20 `test_live_lab.py`: pagar Vercel/Supabase/kunci/kode akses/localhost/proxy, isi token terkunci, waktu token, suara dikenal, konteks pelajaran, pembatas, galat Google tanpa membocorkan kunci, daftar suara) |
| Vitest | **75/75** (66 lama + 9 lab: PCM, base64, normalisasi pesan) |
| E2E lama | legacy **38/38**, v3 **33/33**, rig **10/10**, v2 **31/33** — D7/F4 gagal **juga pada kode baseline `4d45a59`** (uji A/B, port & backend sama, 2× masing-masing) → bukan regresi; penyebab: tes menekan "Jeda" tepat di batas antarbaris (jeda di tengah baris terbukti berfungsi) |
| Desktop lab tanpa kunci (`e2e/lab-pipeline.e2e.mjs`) | **17/17**: halaman lab, peringatan 18+/privasi, backend menolak tanpa kunci, mikrofon palsu Chromium → PCM16 16 kHz (640 sampel/40 ms), level, mute, peredam gema aktif, pemutar 24 kHz, level RMS dari audio asli, flush 0,3 ms, idle; izin ditolak (simulasi) & tak didukung → pesan jelas |
| Android / Vivo Y35 | **Belum diuji** |

### 16b. Perbaikan cara menjalankan + uji Gemini sungguhan (4 Desember 2026)
Kendala pengembang: perintah dokumentasi bergaya Bash (`SUPABASE_URL= … uvicorn`) **tidak berjalan di PowerShell**
("The term 'SUPABASE_URL=' is not recognized"); tanpa itu `SUPABASE_URL` dari `.env` aktif sehingga `lab_blockers()` menolak
("Supabase aktif"); dan port 8000 masih dipakai backend biasa (mode Supabase). Perbaikan: `backend/scripts/run_lab.py`
(lintas shell; Supabase dikosongkan hanya untuk proses lab, data `.localdata-lab`, 127.0.0.1, cek port terpakai) dan
`npm run dev:lab` (mode Vite `lab`). pytest `test_run_lab.py` **2/2**; dijalankan dari PowerShell → `Lab Gemini Live AKTIF`, storage `local`.

Uji nyata dengan kunci pengembang (backend lab di port 8010 karena 8000 dipakai backend pengembang):
| Uji | Hasil |
|---|---|
| Daftar suara perempuan (`GET /v1beta/voices`, gender=female, id-ID) | 3 suara id-ID: `id-id-podcaster-2`, `id-id-storyteller-1`, `id-id-tutor-1` ("55-year-old Math Tutor from Jakarta, Standard Indonesian… warm, gentle") |
| Token sementara | 200, `auth_tokens/…`, model `gemini-4-live`, kedaluwarsa 30 menit |
| `e2e/live-lab.e2e.mjs` dengan `id-id-tutor-1` | **7/7**: tersambung 3,7 dtk; teks → suara pertama **690 ms**; 19,9 dtk audio 24 kHz; transkrip keluar Bahasa Indonesia sesuai materi ("Halo, saya Bu Sari, guru virtual matematika kamu. Kubus memiliki enam sisi…"); audio masuk 18,8 dtk → VAD `userStart`/`userEnd` + transkrip masuk terbaca → Bu Sari menjawab dengan suara (jeda ±1,0 dtk setelah ucapan selesai); tanpa galat |
| Catatan jujur | Sesi B diminta mengucapkan sebuah pertanyaan, tetapi Bu Sari malah menjelaskan konsep; jadi "suara pengguna" di sesi C berisi penjelasan, bukan pertanyaan. Jalur audio masuk tetap terbukti (transkrip + VAD + jawaban). Kealamian suara **belum dinilai** — harus didengar pengembang. |
| Android / Vivo Y35 | Belum diuji |


## 17. Lab Gemini Live — PHASE 2: mode Live di "Tanya Bu Sari" (4 Desember 2026)
Perubahan pada file beku hanya pada 4 file yang disetujui (tambahan saja): `AskPanel.jsx`, `CharacterRig.jsx`, `rigLogic.js`, `rigLogic.test.js`. 115 file beku lain identik (hash).

Temuan & perbaikan selama pengujian:
- `LIVE_VOICE` terbukti terbaca oleh proses baru (`'id-id-tutor-1'`); backend lab pengembang yang dinyalakan 14:36 belum memuatnya karena `.env` diubah 14:43 → perlu dinyalakan ulang.
- Sambung ulang dengan token terkunci penuh ditolak Google ("Token has been used too many times") → token kini memakai `fieldMask` (semua field terkunci kecuali `sessionResumption`). Uji nyata: klien yang mencoba mengganti instruksi ("bajak laut, bahasa Inggris") & suara tetap mendapat Bu Sari berbahasa Indonesia; setelah koneksi diputus dan disambung dengan token sama + handle, Bu Sari ingat konteks ("rusuk 7 cm").
- Gerak mulut: kepakan berkala mesin lama (140 ms) sempat aktif saat hening karena `Classroom.jsx` mengirim `speaking=true` selama menjawab → selama sinyal level Live aktif, hanya level yang menggerakkan mulut; saat hening mulut tertutup (bukan bentuk ekspresi "explaining").
- "Disela" tidak tertandai karena Gemini menyelesaikan teks sebelum audio selesai diputar dan `flush()` memicu AUDIO_IDLE lebih dulu → event menyela/Stop membawa tanda `barge`/`playing`.
- PowerShell `$env:X=""` menghapus variabel sehingga backend uji 8020 sempat membaca Supabase dari `.env`; dihentikan sebelum uji apa pun dijalankan (hanya `/api/health`), lalu dijalankan ulang lewat Bash dengan `storage: local`.

| Uji | Hasil |
|---|---|
| pytest | **110/110** (+2 `test_run_lab.py`; `test_live_lab.py` memeriksa `fieldMask`) |
| Vitest | **91/91** (+20 `conversation.test.js`, +5 gerak bibir level & `faceState` mode level di `rigLogic.test.js`) |
| Build produksi + pemindai (14 penanda, termasuk `Mode Live (lab)`, `live-toggle`, `sessionResumption`) | Lulus; teks/sakelar Live tidak ada di bundle |
| Bundle vs baseline `4d45a59` | Aset & CSS identik; JS utama +876 byte (pendengar level mulut di rig — tanpa event `level` tidak aktif) |
| Snapshot API (lokal) | Materi/naskah & soal evaluasi **identik** |
| E2E lama (server non-lab 5181/8020) | legacy **38/38**, v3 **33/33**, rig **10/10**, v2 **31/33** (D7/F4 sama dengan baseline; tanya-jawab lama F1–F3 lulus) |
| `e2e/live-conversation.e2e.mjs` (Gemini sungguhan, halaman kelas, mikrofon palsu = suara Bu Sari) | **25/25 tiga kali berturut-turut**: satu sesi walau tombol ditekan berulang; transkrip pengguna & Bu Sari terpisah dari server; jeda akhir suara di mikrofon → suara Bu Sari 1,0–2,8 dtk; mulut `base/open/wide` mengikuti level (suara keras → terbuka 93–100%, hening → tertutup 100%); menyela → audio lama dihentikan seketika (flush lokal 0 ms) + `interrupted` server, label "Disela"; mute (+0 byte) / unmute; Stop → mulut diam 0 ms, 9–13 potongan sisa diabaikan, label "Dihentikan"; Akhiri → +0 byte, mulut diam; hapus riwayat; mode lama tetap menjawab; izin ditolak (simulasi) → pesan jelas + tetap bisa mengetik |
| Catatan jujur | Pada 1 dari 5 putaran awal (sebelum perbaikan "Disela"), tombol mute sempat nonaktif setelah penyelaan; penyebab belum ditemukan dan tidak muncul lagi di 3 putaran berikutnya. Jalur sambung ulang di antarmuka (GoAway ±10 menit / koneksi putus) belum diuji otomatis — mekanismenya terbukti di eksperimen API. Mikrofon & speaker sungguhan (gema), Android/Vivo Y35, baterai & data belum diuji. |

## 18. Uji HP sungguhan — Vivo Y35 (V2205), Android 14, Chrome 158 (4 Desember 2026)
Koneksi: USB debugging + `adb reverse` (frontend/scripts/android-lab.ps1); pemantauan lewat DevTools (`e2e/phone-live.mjs`, hanya tab localhost:5173). Mikrofon & speaker HP sungguhan, tanpa headset, penguji dewasa (pengembang).

| Temuan | Data |
|---|---|
| Halaman lab di HP | secure context (localhost), getUserMedia & AudioWorklet tersedia, layar 392×745 |
| Mode audio Android saat mikrofon aktif | `MODE_IN_COMMUNICATION` (dipasang Chrome untuk peredam gema) → suara diputar lewat volume panggilan (speaker 6/6, sudah maksimum) → terdengar kecil. Ditambah penguat volume 1–3× dengan pembatas (bawaan 2×) dan pilihan peredam gema. |
| Uji 1 (16.24) | jeda akhir ucapan → suara 0,7–1,4 dtk; mulut: suara keras→terbuka 99% (n=415), hening→diam 100%, mendengarkan→diam 100%; latensi keluaran 37 ms; ±1,2 MB/menit; **menyela 0×** |
| Penyebab menyela gagal | Opsi "Jeda mikrofon saat Bu Sari berbicara" aktif (tersimpan di HP) → level mikrofon saat Bu Sari bicara = 0,000 (n=1089): suara pengguna tidak dikirim. Perbaikan: peringatan jelas di panel saat opsi aktif; skrip uji mematikannya. |
| Uji A ulang (16.46; peredam gema aktif, volume 2×, opsi jeda mikrofon mati) | **menyela berhasil**: server mendeteksi ucapan saat Bu Sari berbicara (`USER_START` + `interrupted`), audio dihentikan, jawaban ditandai "Disela", Bu Sari menanggapi ("Baik, silakan … saya tunggu di sini"). Pendeteksi perangkat (mode uji) memicu pada saat yang sama (mic 0,21 vs lantai 0,0016); 0 pemicu palsu. Sisa gema setelah peredam: p90 0,008, p99 0,013 saat pengguna diam; suara pengguna 0,10–0,30. Mulut: 91% terbuka saat keras, 100% diam saat hening/mendengarkan. |
| Belum diuji di HP | sesi > 10 menit (sambung ulang), baterai, peredam gema mati (putaran B), halaman video |

## 19. Narasi kelas & video dengan suara Gemini (lab, 4–5 Desember 2026)
Persetujuan pengembang: mengubah `speech.js` (colokan mesin suara) untuk narasi lab. Produksi tidak berubah (pemindai 14 penanda lulus; tidak ada jejak narasi di bundle).

| Uji | Hasil |
|---|---|
| Gemini TTS `gemini-3.8-flash-tts` + suara `id-id-tutor-1` | Berhasil (PCM 24 kHz, ±7,5 dtk per kalimat), tetapi **kuota gratis 10 permintaan/hari/model** (pesan resmi Google) → hanya cadangan |
| Gemini Live sebagai pengisi suara | Instruksi "NASKAH di system instruction + pesan Mulai": 3/3 kalimat dibaca persis (transkrip 100% cocok). Varian lain menambah pengantar ("Mohon maaf, sebagai Bu Sari…") → ditolak verifikasi |
| Pembuatan semua narasi | **124/124** kalimat (85 baris naskah + cek pemahaman + penutup), 0 gagal setelah pencocok angka/simbol diperbaiki ("25" = "dua puluh lima", "×" = "kali", "2.400" = "dua ribu empat ratus"); ±10 dtk/kalimat |
| pytest | **118/118** (+8 `test_live_lab_tts.py`: cache, model cadangan, verifikasi transkrip, angka/simbol, pagar endpoint) |
| Vitest | **102/102** (+4 `narrator.test.js`: aktif bila ada kode akses, selesai → "end", batal → "cancel" tanpa menutup kalimat berikutnya, gagal → suara perangkat) |
| `e2e/narration.e2e.mjs` (desktop, Gemini sungguhan, lab) | **8/8**: kelas & video dibacakan suara Gemini; mulut mengikuti audio; Jeda tidak melompat kalimat; maju setelah audio selesai; 0× jatuh ke suara perangkat; audio dari cache 25–94 ms; narasi dimatikan → perilaku lama |
| E2E lama (server non-lab) | legacy **38/38**, v3 **33/33**, rig **10/10**, v2 **31/33** (D7/F4 sama dengan baseline) |
| HP Vivo Y35 (Android 14, Chrome, `e2e/phone-video.mjs`, video kubus ±2,5 menit, pengguna menekan Putar) | **17 kalimat** dibacakan suara Gemini, **0×** jatuh ke suara perangkat; audio dari cache 44–111 ms (satu 998 ms); 7.210 sinyal level; mulut: suara keras → terbuka 84% (n=746), hening → diam 97% (n=334). Catatan: sampel diambil lewat DevTools dari komputer (±100 ms), jadi mulut & level tidak selalu terbaca pada saat yang persis sama. |
| Belum diuji | penilaian telinga pengembang atas narasi di HP; kalimat dinamis (jawaban mode biasa) dibuat saat diucapkan ±7–12 dtk |

## 20. PHASE 3 — finalisasi arsitektur suara + staging (5 Desember 2026)
### Perbaikan & hasil uji
| Bagian | Perubahan | Bukti |
|---|---|---|
| A1 Cache narasi | Hanya 124 kalimat naskah disimpan di disk; kalimat dinamis hanya di memori (maks. 20); berkas non-naskah/.tmp dihapus saat backend lab menyala | pytest `test_dynamic_text_never_written_to_disk_and_purge_keeps_script`; cache 124/124, 0 berkas non-naskah ditemukan |
| A2 Variabel debug | `window.__liveConv/__narrator/__liveLab/__liveConvTest` hanya bila `sessionStorage.kb_lab_debug=1` (`src/lab/live/debug.js`); produksi tidak memuat src/lab | pemindai build 14 penanda: bersih |
| A3 Sambung ulang | Bug: proses sambung ulang paralel (onClose percobaan gagal ikut memicu) & GoAway membuka sesi baru sebelum menutup yang lama → beberapa siklus RECONNECTING/ENDED. Perbaikan: satu proses, percobaan gagal diabaikan, GoAway = tutup lalu lanjutkan dengan handle | `e2e/live-resilience.e2e.mjs` **10/10**: putus koneksi, GoAway, token kedaluwarsa (token baru + handle), internet mati→hidup (pesan "Internet terputus…"), konteks "rusuk 7 cm" tetap diingat di semua kasus, getUserMedia 1×, 1 aliran mikrofon |
| A4 Mute | Penyebab terbukti: (1) sambung ulang paralel bisa mengakhiri sesi → mikrofon dilepas → tombol nonaktif; (2) tombol memang nonaktif ±130 ms antara "tersambung" dan "mikrofon siap" (normal) | mute **10/10** putaran (termasuk setelah sambung ulang & setelah disela); setelah sesi berakhir: nonaktif, 0 byte |
| A5 Hemat data | Gerbang hening (`silenceGate.js`): pra-ucapan 320 ms, jeda tutup 1,2 dtk, lantai bising persentil-20 (5 dtk), `audioStreamEnd`; sakelar "Hemat data" (bawaan aktif) | `e2e/live-datasaver.e2e.mjs` **4/4**: 1.249 KB → 548 KB per 40 dtk (**hemat 56%**), transkrip identik (kata pertama tidak terpotong), Bu Sari tetap menjawab (jeda 1,58 → 1,42 dtk). Belum divalidasi dengan ucapan sungguhan di ruangan bising (HP). |
| A6 Adaptor penyedia | `src/lab/live/providers/gemini.js` (getCredential, openSession); hook tidak lagi mengimpor Gemini | Vitest 110/110, E2E Live tetap lulus |
| B Staging | Preview Vercel: backend tanpa Supabase (data fiktif /tmp) kecuali `STAGING_USE_SUPABASE=1`; CORS regex hanya domain Preview frontend; frontend Preview → backend Preview branch sama (`previewApiUrl`, gagal aman `.invalid`) | pytest `test_staging.py` 4/4; Vitest `previewApi.test.js`; simulasi build Preview → `kubus-balok-api-git-stg-rizki-ae58.vercel.app`; backend produksi menolak origin Preview (preflight 400) |

### Regresi akhir
pytest **123/123** · Vitest **110/110** · build produksi + pemindai lulus · E2E lama: legacy **38/38**, v3 **33/33**, rig **10/10**, v2 **31/33** (D7/F4 = kegagalan lama sejak sebelum PHASE 1, bukan regresi) · E2E Live lokal: narasi **8/8**, percakapan **25/25**, ketahanan **10/10**, hemat data **4/4** · hash: hanya 5 file yang disetujui berubah; data/soal/login/tutor Groq/Supabase tidak berubah.

### Pengukuran HP (Vivo Y35, Android 14) — yang benar-benar terukur
| Skenario | Hasil |
|---|---|
| S0 halaman kelas diam (60 dtk) | CPU Chrome rata-rata 13,4% (maks 79%; skala 800% = 8 inti), RAM (RES, semua proses Chrome) rata-rata 789 MB, maks 840 MB, 6 proses |
| Sebelumnya (uji HP 4 Des) | Live: jeda ucapan→suara 0,7–1,4 dtk, latensi keluaran 37 ms, data ±1,2–2,1 MB/menit (tanpa hemat data); narasi video: 17 kalimat, audio cache 44–111 ms |
| Baterai, S1 (video), S2 (Live) | **Tidak terukur**: simulasi "tidak mengisi daya" (`dumpsys battery unplug`) memutus koneksi USB debugging di Vivo Y35; HP perlu `dumpsys battery reset` + `settings put global stay_on_while_plugged_in 0` (atau restart HP) |

### Staging online
Branch `stg` (commit 8cea072) → Vercel Preview **berhasil dibangun** (kedua proyek). URL: `https://belajar-kubus-balok-git-stg-rizki-ae58.vercel.app` & `https://kubus-balok-api-git-stg-rizki-ae58.vercel.app` → saat ini **HTTP 302 (Vercel Authentication / Deployment Protection)**, jadi uji online belum bisa dijalankan. Produksi tidak berubah (`main` = 4d45a59; health `supabase`+`groq`; 14 endpoint, tanpa `/api/lab`).

## 21. Uji staging online (Vercel Preview `stg`, 5 Desember 2026)
URL: frontend `https://belajar-kubus-balok-git-stg-rizki-ae58.vercel.app` · backend `https://kubus-balok-api-git-stg-rizki-ae58.vercel.app`
(Deployment Protection dimatikan untuk Preview oleh pengembang). Preview dibangun ulang (commit kosong b501f8e) agar memuat variabel Preview terbaru.

| # | Uji | Hasil |
|---|---|---|
| 1 | Akses tanpa login Vercel | frontend HTTP 200, backend `/api/health` HTTP 200 |
| 2 | Frontend ↔ backend staging | bundle memanggil `kubus-balok-api-git-stg-rizki-ae58.vercel.app`; preflight CORS 200 dengan `Access-Control-Allow-Origin` = domain staging |
| 3 | Data fiktif, bukan Supabase produksi | `/api/health` → `"storage":"local","env":"staging"`; login KB-001 (akun demo fiktif) 200 |
| 4 | Tanya Bu Sari memakai Groq | **TIDAK**: `/api/health` `"tutor":"curated"`, `/api/tutor/status` `chain: ['curated']`, jawaban `source: curated` — juga setelah build ulang. `GROQ_API_KEY` belum terbaca di runtime Preview backend |
| 5 | Fungsi (desktop Chromium, suite E2E lama diarahkan ke staging) | legacy **38/38** (login, materi + 3D, latihan tersimpan, evaluasi bertahap /24, riwayat & pembahasan, isolasi antar-akun), v3 **33/33** (video berjalan, materi per slide, tombol bacakan/TTS, navigasi), rig **10/10** (karakter & animasi), v2 **31/33** (tanya-jawab suara/ketik, jawaban sesuai konteks, menolak topik lain; D7/F4 = kegagalan lama sejak sebelum PHASE 1) |
| 6 | Gemini Live & lab tidak tersedia | OpenAPI 14 endpoint tanpa `/api/lab`; `POST /api/lab/live/status` → 404; bundle: 0 jejak `generativelanguage`/`gemini-4-live`/`@google/genai`/`api/lab`/`kb_lab` |
| 7 | Rahasia di frontend | 0 kecocokan `AIza`, `gsk_`, `sb_secret` di bundle staging |
| 8 | Android | Emulasi Pixel 7 (suite v2) lulus seperti di atas; **HP Vivo Y35 sungguhan belum diuji** (HP tidak tersambung) |
| 9 | Produksi | tidak disentuh: `main` = 4d45a59; produksi `supabase` + `groq` |

### 21b. Groq di staging (setelah pengembang menambah `GROQ_API_KEY` lingkungan Preview, 5 Des 2026)
- Penyebab sebelumnya: variabel tipe Secret hanya berlingkungan **Production** (lingkungan Secret tidak bisa diubah) → dibuat variabel baru khusus **Preview**; build ulang lewat commit kosong di `stg`.
- `/api/health` staging → `"storage":"local","env":"staging","tutor":"groq"`; `/api/tutor/status` → `chain: ['groq','curated']`.
- API: "kenapa luas permukaan kubus dikali 6?" → `source: groq`, sesuai materi, 0,9 dtk.
- Browser (desktop & emulasi Pixel 7): jawaban tampil dengan label "Dijawab AI · bisa keliru…", tanpa sakelar Mode Live, 0 galat JS.
- **Temuan (sama dengan produksi, kode tutor tidak berubah):** "siapa presiden pertama Indonesia?" → `in_scope: false` tetapi Groq tetap menyebut jawabannya sebelum mengajak kembali ke materi (aturan: tidak menjawab topik lain). Uji 19 Nov menolak dengan benar → perilaku model tidak konsisten.
- Catatan konfigurasi: `SUPABASE_URL`/`SUPABASE_SECRET_KEY` di Vercel berlaku "Production and Preview" — pengaman `VERCEL_ENV=preview` di kode yang mencegah staging memakai database produksi (terbukti `storage: local`).


## 22. Profil siswa: isi nama & kelas setelah masuk + avatar (5 Desember 2026)
Fitur: setelah masuk dengan kode, halaman pertama adalah `/profil-awal` (nama panggilan, kelas, avatar kartun, foto opsional). Bisa diubah lagi di Pengaturan → Profil. Nama & kelas disimpan di server (`POST /api/auth/profile`, id siswa dari token). Avatar/foto **hanya di perangkat** (localStorage `kb_profile_<KODE>`, foto diperkecil 192 px JPEG, tidak diunggah).
- pytest: 126 lulus (termasuk `test_profile.py` 3 tes: simpan & validasi, tanpa token ditolak, hanya akun sendiri).
- Vitest: 115 lulus (termasuk `profile.test.js`). Build + `check-no-lab` lulus.
- E2E `e2e/profile.e2e.mjs` (Pixel 7, server lokal tanpa Supabase): **15/15** — diarahkan ke isi profil setelah masuk; halaman lain dialihkan sampai profil diisi; nama terlalu pendek ditolak; simpan → beranda dengan nama, kelas (huruf besar) & avatar; muat ulang tidak diminta lagi; ubah di Pengaturan; foto opsional tampil & tersimpan lokal (±1 KB); hapus foto → kartun; akun lain di perangkat sama diminta isi profilnya sendiri; 0 galat JS. Data uji KB-001 dikembalikan setelah uji.
- Regresi (akun uji diberi profil terisi lewat `PROFILE_DONE`): legacy 38/38, v3 33/33, rig 10/10, v2 31/33 (D7/F4 gagal sejak sebelum PHASE 1, bukan regresi).
- Catatan: di perangkat baru siswa diminta mengonfirmasi profil sekali lagi (nama & kelas sudah terisi dari server). Di staging (penyimpanan `/tmp` per instans serverless) perubahan nama bisa hilang saat instans berganti; di produksi tersimpan di Supabase (kolom `nickname`, `class_name` yang sudah ada — tanpa perubahan struktur database).

## 23. Perbaikan "Sesi berakhir" di staging (5 Desember 2026)
- Gejala (uji HP pengguna): beberapa menit setelah masuk, staging mengeluarkan siswa ke halaman masuk dengan pesan "Sesi berakhir".
- Penyebab: tiap instans serverless Preview membuat `db.json` sendiri di `/tmp` dengan id siswa `uuid4` acak; token dari instans A ditolak instans B (401). Produksi (Supabase, id tetap, sesi 8 jam) tidak terdampak.
- Perbaikan: id siswa demo = `uuid5` dari kode (`demo_student_id`). Tes `test_local_ids.py` (token berlaku di instans lain); pytest 127 lulus.
- Staging: id KB-001 sesuai `ce7bd1e6-…`; 80 permintaan `/api/auth/me` paralel dengan satu token → 80× 200.
- Sisa keterbatasan staging (bukan produksi): riwayat evaluasi & perubahan nama tersimpan per instans dan bisa tidak muncul/kembali semula.
