# Lab Gemini Live — suara Bu Sari (khusus pengujian lokal pengembang dewasa)

> **Batas operasional proyek.** Gemini Live hanya dipakai di komputer pengembang (localhost) oleh orang dewasa (18+).
> Ketentuan Gemini API (berlaku 23 Mar 2026) mewajibkan pengguna 18+ dan melarang pemakaian sebagai bagian dari aplikasi
> yang ditujukan atau **kemungkinan diakses** anak < 18 tahun. Aplikasi publik (`belajar-kubus-balok.vercel.app`) berisi
> materi SMP sehingga **tidak boleh** memakai Gemini. Batas ini adalah tafsiran proyek, **bukan pengecualian resmi Google**.
> Pada paket gratis, input/output dapat dipakai Google untuk pengembangan produk dan dibaca peninjau manusia —
> **jangan menyebut data pribadi** saat menguji.

## 1. Arsitektur singkat
```
Browser (npm run dev + VITE_LIVE_LAB=1)                 Backend lokal (LIVE_LAB_ENABLED=1)
 /lab/live ─ mikrofon → AudioWorklet → PCM16 16 kHz ─┐    POST /api/lab/live/token  (localhost + kode akses + pembatas)
 AudioContext 24 kHz ← audio Bu Sari ← WebSocket ────┴──▶ Gemini Live ◀── token sementara (model, suara, id-ID,
 transkrip masuk/keluar (sesi yang sama)                 instruksi Bu Sari DIKUNCI di token; sekali pakai, 30 mnt)
```
- Model: `gemini-4-live` · bahasa `id-ID` · keluaran audio + transkrip (`outputAudioTranscription`) · VAD otomatis dengan barge-in.
- Konfigurasi di satu tempat: `backend/app/services/live_lab/config.py`. Instruksi Bu Sari: `instructions.py` (memakai `RULES` RMT yang sama dengan tutor Groq, tanpa mengubahnya).
- SDK browser: `@google/genai` 3.6.1 (devDependency, dipatok). Backend memakai REST resmi lewat `httpx` (tanpa paket baru).

## 2. Pagar agar tidak masuk produksi
| Lapis | Cara kerja |
|---|---|
| Alias `@live-lab` | `vite.config.js`: hanya `serve` + mode `development` + `VITE_LIVE_LAB=1` memakai `src/lab/live/index.js`; build/preview/tes memakai `src/lab-gate/disabled.js` (`LiveLabPage = null`) |
| Plugin `live-lab-build-guard` | Build **gagal** bila modul `src/lab/` atau `@google/genai` ter-resolve |
| `scripts/check-no-lab.mjs` | `postbuild`: memindai `dist/` untuk penanda Gemini/lab; gagal → deploy Vercel gagal |
| Backend `lab_blockers()` | Route `/api/lab/*` tidak didaftarkan bila: lab tidak diaktifkan, tanpa kunci, kode akses < 12 karakter, Supabase aktif, atau berjalan di Vercel |
| Per permintaan | Hanya dari `127.0.0.1`/`::1`, tanpa `X-Forwarded-For`, kode akses benar, maks. 10 token / 10 menit |

## 3. Menjalankan di desktop (PowerShell, CMD, atau Bash)
1. Isi `backend/.env` (lokal saja): `GEMINI_API_KEY=…`, `LIVE_LAB_PASSCODE=…` (acak ≥ 12 karakter), `LIVE_LAB_ENABLED=1`.
   `SUPABASE_URL` boleh tetap ada — peluncur lab mematikannya **hanya untuk proses lab**.
2. **Hentikan backend biasa** bila masih berjalan (Ctrl+C di terminalnya) agar port 8000 kosong.
3. Backend lab (terminal 1):
   ```powershell
   cd backend
   .venv\Scripts\python scripts\run_lab.py
   ```
   Log harus memuat `Lab Gemini Live AKTIF`. Bila syarat kurang, skrip menyebut alasannya; bila port 8000 terpakai,
   skrip memberi tahu dan berhenti. (Port lain: `$env:LIVE_LAB_PORT="8010"` sebelum menjalankan.)
4. Frontend lab (terminal 2): `cd frontend` lalu `npm run dev:lab`, buka **http://localhost:5173/lab/live**.
5. Di halaman lab: isi kode akses → **Muat daftar suara perempuan** → pilih suara → **Mulai sesi** →
   **Uji suara (teks contoh)** lalu **Nyalakan mikrofon** dan bicara. Tombol **Stop suara** dan **Akhiri sesi** tersedia.
6. Setelah memilih suara terbaik, simpan namanya di `LIVE_VOICE=` agar konsisten.

> Catatan: perintah bergaya `SUPABASE_URL= … uvicorn …` dan `VITE_LIVE_LAB=1 npm run dev` hanya berlaku di Bash,
> **tidak** di PowerShell — karena itu dipakai `scripts/run_lab.py` dan `npm run dev:lab`.

Uji otomatis (folder `e2e`, Playwright):
- `npm run lab` — tanpa kunci (backend lab aktif tetapi `GEMINI_API_KEY` kosong): halaman, penolakan, mikrofon palsu, pemutar.
- `npm run live` — dengan kunci: koneksi nyata, audio keluar, transkrip, jalur audio masuk (audio Bu Sari dari memori dialirkan sebagai suara pengguna; tidak ada file audio).
- `npm run conversation` — mode Live di halaman kelas: dua arah, menyela, transkrip, gerak mulut vs level audio, mute, Stop, akhiri, mode lama, izin ditolak. "Suara pengguna" = potongan suara Bu Sari lewat mikrofon palsu Chromium (file WAV sementara dihapus di akhir). Memakai ±4 token; pembatas lab 10 token/10 menit.

## 3b. Mode Live di "Tanya Bu Sari" (PHASE 2)
Di halaman kelas atau video (hanya `npm run dev:lab`), panel **Tanya Bu Sari** punya tombol **Mode Live (lab)**.
Mode lama (Groq/curated + suara perangkat) tetap menjadi bawaan dan tidak berubah.
- **Mulai percakapan** → mikrofon menyala dan tetap aktif; bicara langsung tanpa menekan tombol setiap kali.
- **Menyela:** bicara saat Bu Sari berbicara → audio lama dihentikan seketika di browser (tanpa menunggu server),
  lalu server mengirim `interrupted`. Jawaban yang terpotong diberi label **Disela**.
- **Stop suara:** audio dihentikan dan sisa audio/teks giliran itu diabaikan (label **Dihentikan**).
- **Bisukan mikrofon**, **Akhiri percakapan**, **Hapus riwayat**, kolom ketik (berguna bila izin mikrofon ditolak).
- **Jeda mikrofon saat Bu Sari berbicara:** pilihan bila suara Bu Sari dari speaker terdengar balik dan menyela
  dirinya sendiri (mis. HP tanpa headset). Menyela tetap bisa lewat **Stop suara**.
- **Sambung ulang:** handle pemulihan sesi disimpan; bila koneksi putus atau server mengirim `GoAway` (±10 menit),
  sesi disambung ulang dengan token yang sama (lalu token baru) tanpa kehilangan konteks. Bila gagal, sesi baru
  dimulai dengan pemberitahuan. Token mengunci semua konfigurasi lewat `fieldMask`, kecuali `sessionResumption`.

**Gerak mulut:** pemutar audio Live mengirim event `kb:speech` tipe `level` dari `AnalyserNode` (RMS audio yang
benar-benar diputar, ±60×/detik). Rig memetakan intensitas → mulut tertutup / `open` / `wide` (ambang relatif
terhadap puncak berjalan + histeresis). Selama sinyal level aktif, sinkron kata dan kepakan berkala mesin lama
dimatikan, dan saat hening mulut tertutup. **Keterbatasan:** hanya intensitas, bukan bentuk huruf (Gemini tidak
mengirim data fonem); ada jeda keluaran perangkat ±10–50 ms (Bluetooth bisa lebih lama). Pose `listen`/`think`
tidak punya varian mulut, jadi mulut diam saat mendengarkan.

## 3c. Narasi kelas & video dengan suara Gemini (lab)
Di mode lab, SEMUA `speak()` aplikasi (naskah kelas, video, cek pemahaman, kalimat penutup, jawaban mode biasa)
memakai suara Bu Sari `id-id-tutor-1` lewat `POST /api/lab/live/tts` — bukan suara perangkat.
- `speech.js` punya colokan `setSpeechEngine()`; hanya `src/lab/live/narrator.js` (dimuat gerbang lab) yang memasangnya.
  Di produksi tidak ada mesin terpasang → suara perangkat seperti sebelumnya.
- Naskah dibacakan APA ADANYA: Gemini Live diberi instruksi pengisi suara, lalu **transkrip audio dibandingkan dengan
  naskah** (angka & simbol diubah ke kata di kedua sisi); hanya yang cocok disimpan. Cadangan: Gemini TTS
  (gratis hanya ±10 permintaan/hari/model).
- Hasil disimpan di `backend/.localdata-lab/tts-cache` (PCM 24 kHz; 124 kalimat ≈ 56 MB; diabaikan Git). Di `/lab/live`:
  status "siap x/124", tombol **Siapkan semua narasi** dan **Uji dengar narasi**, sakelar narasi aktif/mati.
- Gerak mulut dari audio narasi (event `level`), Jeda membatalkan tanpa melompat kalimat, gagal → suara perangkat.
- Kalimat yang belum ada di cache (mis. jawaban mode biasa yang dinamis) dibuat saat diucapkan: ±7–12 dtk.

## 4. Android (mis. Vivo Y35, Android 14)
Browser hanya mengizinkan mikrofon di `https` atau `localhost`, dan lab sengaja hanya untuk localhost. HP dihubungkan
lewat kabel USB + `adb reverse` (HP membuka `localhost`, diteruskan ke 127.0.0.1 komputer):
1. HP: **Opsi pengembang → USB debugging** aktif; kabel USB tersambung (mode transfer file).
2. Komputer, sekali saja: `winget install Google.PlatformTools` (Android SDK Platform-Tools resmi Google), lalu buka
   terminal baru.
3. Jalankan backend lab (`scripts\run_lab.py`) dan frontend lab (`npm run dev:lab`).
4. `cd frontend` lalu `powershell -ExecutionPolicy Bypass -File scripts\android-lab.ps1`. Bila HP menampilkan dialog
   **Izinkan USB debugging?**, ketuk **Izinkan** lalu jalankan skrip lagi. Skrip memasang `adb reverse` port 5173 & 8000
   dan memeriksa kedua server.
5. Chrome HP: `http://localhost:5173/masuk` → KB-001 / 1234 → Kelas → Mulai → Tanya Bu Sari → **Mode Live (lab)**.
6. Panel **Info teknis** di mode Live menampilkan jeda, data kirim/terima per menit, sambung ulang, dan token.

Checklist uji HP (isi hasil sebenarnya di `docs/testing.md`):
- [ ] Izin mikrofon diminta & diberikan; ditolak → pesan jelas, tetap bisa mengetik
- [ ] Suara Bu Sari terdengar dari speaker HP; tidak terputus-putus
- [ ] Percakapan dua arah tanpa menekan tombol berulang
- [ ] Menyela saat Bu Sari berbicara → suara lama berhenti; tanpa headset apakah Bu Sari menyela dirinya sendiri?
      (bila ya, coba "Jeda mikrofon saat Bu Sari berbicara")
- [ ] Gerak mulut mengikuti suara; diam saat hening & saat mendengarkan
- [ ] Stop, Bisukan, Akhiri, Hapus riwayat
- [ ] Layar dimatikan / pindah aplikasi lalu kembali → sesi pulih atau berakhir dengan pesan jelas
- [ ] Sesi > 10 menit (uji sambung ulang GoAway)
- [ ] Jeda & data/menit dari Info teknis; baterai: Pengaturan → Baterai sebelum/sesudah 10 menit

## 5. Kuota & biaya
- Paket gratis `gemini-4-live`: ±65.000 token/menit (audio ≈ 25 token/detik). Sesi audio maks. 15 menit tanpa kompresi
  (kompresi jendela konteks aktif), koneksi diputus server ±10 menit (sambung ulang: PHASE 3).
- Pantau di **aistudio.google.com → Usage / Rate limit**. Halaman lab menampilkan `usageMetadata` (token terpakai),
  data terkirim/diterima, dan jeda suara pertama.
- Galat 429 ditampilkan sebagai "kuota habis".

## 6. Privasi
- Tidak ada akun/data siswa: endpoint lab tidak memakai login siswa; tidak ada nama/kode siswa yang dikirim ke Gemini.
- Audio mikrofon hanya diteruskan, tidak disimpan. Transkrip hanya di memori halaman.
- Indikator "● Mikrofon aktif" tampil selama mikrofon menyala.
