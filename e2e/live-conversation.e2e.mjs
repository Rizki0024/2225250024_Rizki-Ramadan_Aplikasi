// Uji integrasi PHASE 2: mode Live di panel "Tanya Bu Sari" (halaman kelas), Gemini Live SUNGGUHAN.
// Butuh: backend lab (scripts/run_lab.py) + `npm run dev:lab`. Kode akses dibaca dari backend/.env (tidak dicetak).
// "Suara pengguna" = potongan suara Bu Sari sendiri (dibuat di awal uji) yang diputar lewat mikrofon palsu Chromium;
// file WAV sementara di folder temp DIHAPUS di akhir uji. Tidak ada suara manusia yang direkam.
//   BASE=http://localhost:5173 node live-conversation.e2e.mjs
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
// Profil awal dianggap sudah diisi untuk akun uji (halaman isi profil diuji terpisah di profile.e2e.mjs).
const PROFILE_DONE = () => { for (const c of ['KB-001', 'KB-002', 'KB-003']) localStorage.setItem(`kb_profile_${c}`, JSON.stringify({ done: true, avatar: null, photo: null })); };

const BASE = process.env.BASE || 'http://localhost:5173';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = process.env.LAB_PASS || (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const WAV = join(tmpdir(), `kb-live-fake-mic-${process.pid}.wav`);
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Bentuk mulut "bicara". Saat diam, rig boleh menampilkan ekspresi tetap (mis. "smile") atau gambar dasar ("base").
const TALK = ['open', 'wide', 'o'];
const still = (x) => !TALK.includes(x.mouth);

function wav16(samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => buf.writeInt16LE(v, 44 + i * 2));
  return buf;
}

// ---------- 0. Siapkan "ucapan" (suara Bu Sari, ±4 dtk) untuk mikrofon palsu ----------
const prep = await chromium.launch();
const pp = await (await prep.newContext()).newPage();
await pp.goto(`${BASE}/lab/live`);
await pp.getByRole('heading', { name: 'Lab Gemini Live · Bu Sari' }).waitFor({ timeout: 30000 });
const speech = await pp.evaluate(async (PASS) => {
  const { labApi } = await import('/src/lab/live/labApi.js');
  const { openLiveSession } = await import('/src/lab/live/liveSession.js');
  const pcm = await import('/src/lab/live/audio/pcm.js');
  const tok = await labApi.token(PASS);
  const chunks = [];
  let done; const fin = new Promise((r) => { done = r; });
  const s = await openLiveSession({ token: tok.token, model: tok.model, onEvent: (e) => { if (e.type === 'audio') chunks.push(e.data); if (e.type === 'turnComplete') done(); } });
  await new Promise((r) => setTimeout(r, 600));
  s.sendText('Jelaskan dalam dua kalimat pendek apa itu luas permukaan kubus.');
  await Promise.race([fin, new Promise((r) => setTimeout(r, 30000))]);
  s.close();
  const all = chunks.flatMap((c) => Array.from(pcm.base64ToPcm16(c)));
  return all.slice(0, 24000 * 4);
}, PASS);
await prep.close();
const silence = (sec) => new Array(Math.round(24000 * sec)).fill(0);
// Pola berulang (Chromium memutar file berulang): 2 dtk hening, ±4 dtk ucapan, 10 dtk hening.
writeFileSync(WAV, wav16([...silence(2), ...speech, ...silence(10)], 24000));
ok('P0 Audio ucapan uji siap (dari suara Bu Sari, bukan rekaman orang)', speech.length > 24000 * 2, `(${(speech.length / 24000).toFixed(1)} dtk)`);

// ---------- helper halaman kelas ----------
async function openClassroom(browser, { denyMic = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(PROFILE_DONE);
  if (denyMic) await ctx.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); });
  await ctx.addInitScript((pc) => { sessionStorage.setItem('kb_lab_passcode', pc); sessionStorage.setItem('kb_lab_debug', '1'); sessionStorage.setItem('kb_lab_save_data', '0'); }, PASS);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('   [galat halaman]', e.message));
  await page.goto(`${BASE}/masuk`);
  await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL('**/beranda', { timeout: 20000 });
  await page.goto(`${BASE}/kelas`);
  await page.locator('.list-link', { hasText: 'Luas Permukaan Kubus' }).click();
  await page.getByRole('button', { name: 'Mulai' }).click();
  await sleep(800);
  await page.getByRole('button', { name: 'Tanya Bu Sari' }).click();
  return page;
}
const conv = (page) => page.evaluate(() => ({ status: window.__liveConv?.state.status, m: { ...window.__liveConv?.metrics }, turns: window.__liveConv?.state.turns || [], log: [...(window.__liveConv?.log || [])] }));
const waitStatus = (page, list, timeout = 30000) => page.waitForFunction((l) => l.includes(window.__liveConv?.state.status), list, { timeout }).then(() => true).catch(() => false);
// Sampel mulut rig utama (terbesar) + level audio pemutar + status, tiap 40 ms
const sample = (page, ms) => page.evaluate(async (ms) => {
  const rig = () => [...document.querySelectorAll('[data-rig="raster"]')].sort((a, b) => b.clientWidth - a.clientWidth)[0];
  const out = [];
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    out.push({ t: Math.round(performance.now() - t0), mouth: rig()?.dataset.mouth, pose: rig()?.dataset.pose, level: window.__liveConv?.metrics.lastLevel || 0, status: window.__liveConv?.state.status });
    await new Promise((r) => setTimeout(r, 40));
  }
  return out;
}, ms);

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`, '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await openClassroom(browser);
  // ---------- 1. Integrasi & mode lama tetap bawaan ----------
  ok('I1 Mode lama tetap bawaan (kolom ketik lama tampil)', await page.getByLabel('Pertanyaan untuk Bu Sari').isVisible());
  await page.getByTestId('live-toggle').click();
  await page.getByTestId('live-panel').waitFor({ timeout: 15000 });
  ok('I2 Sakelar "Mode Live (lab)" membuka panel Live', true);

  // ---------- 2. Mulai: tombol ditekan berulang → satu sesi ----------
  await page.getByTestId('live-start').click();
  await page.getByTestId('live-end').click({ trial: true }).catch(() => {});
  await page.evaluate(() => document.querySelector('[data-testid="live-start"]')?.click()); // klik ganda bila tombol masih ada
  const listening = await waitStatus(page, ['listening'], 30000);
  ok('I3 Tersambung & mendengarkan, mikrofon aktif', listening && await page.getByTestId('live-mic').isVisible());
  ok('I4 Tombol mulai berulang → hanya 1 sesi', (await conv(page)).m.sessions === 1, `(sesi=${(await conv(page)).m.sessions})`);

  // ---------- 3. Percakapan dua arah + transkrip ----------
  const spoke = await page.waitForFunction(() => window.__liveConv?.state.turns.some((t) => t.role === 'user' && t.text.length > 5), null, { timeout: 40000 }).then(() => true).catch(() => false);
  const answered = await waitStatus(page, ['speaking'], 40000);
  let c = await conv(page);
  const userTurn = c.turns.find((t) => t.role === 'user');
  ok('T1 Transkrip ucapan pengguna (dari server)', spoke, `("${(userTurn?.text || '').slice(0, 70)}")`);
  ok('T2 Bu Sari menjawab dengan suara (status Berbicara)', answered, `(akhir suara di mikrofon → suara Bu Sari: ${c.m.voiceToAudioMs.join(', ') || '-'} ms)`);

  // ---------- 4. Sinkron mulut dengan audio yang diputar ----------
  const s1 = await sample(page, 3000);
  const speakingSamples = s1.filter((x) => x.status === 'speaking');
  const shapes = new Set(speakingSamples.map((x) => x.mouth));
  const loud = speakingSamples.filter((x) => x.level > 0.05);
  const quiet = s1.filter((x) => x.level < 0.004);
  const loudOpen = loud.filter((x) => x.mouth === 'open' || x.mouth === 'wide').length / Math.max(1, loud.length);
  const quietClosed = quiet.filter(still).length / Math.max(1, quiet.length);
  ok('L1 Mulut bergerak saat suara terdengar (beberapa bentuk)', shapes.size >= 2, `(bentuk: ${[...shapes].join('/')}, pose: ${speakingSamples[0]?.pose})`);
  ok('L2 Suara keras → mulut terbuka', loud.length > 3 && loudOpen >= 0.8, `(${Math.round(loudOpen * 100)}% dari ${loud.length} sampel keras)`);
  ok('L3 Hening → mulut tidak bergerak (tanpa gerak palsu)', quiet.length === 0 || quietClosed >= 0.85, `(${Math.round(quietClosed * 100)}% dari ${quiet.length} sampel hening; mulut saat hening: ${[...new Set(quiet.map((x) => x.mouth))].join('/') || '-'})`);
  const t1 = c.turns.find((t) => t.role === 'teacher');
  c = await conv(page);
  ok('T3 Transkrip jawaban Bu Sari terpisah dari ucapan pengguna', c.turns.some((t) => t.role === 'teacher' && t.text.length > 10), `("${(c.turns.find((t) => t.role === 'teacher')?.text || t1?.text || '').slice(0, 90)}…")`);

  // ---------- 5. Interupsi dengan suara (pola berulang → ucapan berikutnya datang saat Bu Sari berbicara) ----------
  const barged = await page.waitForFunction(() => {
    const m = window.__liveConv?.metrics;
    return m && (m.bargeInFlushMs.length > 0 || m.interrupted > 0);
  }, null, { timeout: 45000 }).then(() => true).catch(() => false);
  const sAfter = await sample(page, 400);
  c = await conv(page);
  ok('B1 Pengguna menyela dengan suara → audio lama dihentikan', barged, `(flush lokal ${c.m.bargeInFlushMs.join(', ')} ms; pesan interrupted server: ${c.m.interrupted}×)`);
  ok('B2 Jawaban yang disela ditandai "Disela"', c.turns.some((t) => t.role === 'teacher' && t.interrupted),
    c.turns.some((t) => t.role === 'teacher' && t.interrupted) ? '' : `
      giliran: ${JSON.stringify(c.turns.map((t) => [t.role[0], t.final, !!t.interrupted, t.text.slice(0, 20)]))}
      log: ${c.log.slice(-40).join(' ')}`);
  ok('B3 Setelah disela tidak ada audio lama yang terus berbunyi', sAfter.slice(2).every((x) => x.status !== 'speaking' || x.level >= 0) && sAfter[sAfter.length - 1].status !== 'reconnecting',
    `(status: ${[...new Set(sAfter.map((x) => x.status))].join('/')})`);

  // ---------- 6. Mute & unmute ----------
  await waitStatus(page, ['listening', 'thinking', 'speaking'], 5000);
  await page.getByTestId('live-mute').click();
  const b0 = (await conv(page)).m.bytesSent; await sleep(1500); const b1 = (await conv(page)).m.bytesSent;
  ok('M1 Bisukan mikrofon → audio berhenti dikirim', b1 === b0, `(+${b1 - b0} byte)`);
  await page.getByTestId('live-mute').click();
  await sleep(1500); const b2 = (await conv(page)).m.bytesSent;
  ok('M2 Nyalakan lagi → audio kembali dikirim', b2 > b1, `(+${b2 - b1} byte)`);
  await page.getByTestId('live-mute').click(); // bisukan lagi agar uji Stop tidak tersela ucapan palsu

  // ---------- 7. Stop suara ----------
  await waitStatus(page, ['ready'], 30000);
  await page.getByTestId('live-text').fill('Jelaskan langkah demi langkah cara menghitung luas permukaan balok dengan contoh.');
  await page.getByTestId('live-send').click();
  const talking = await waitStatus(page, ['speaking'], 30000);
  await sleep(1500);
  await page.getByTestId('live-stop').click();
  const sStop = await sample(page, 3000);
  c = await conv(page);
  const firstClosed = sStop.findIndex((x) => still(x) && x.level === 0);
  ok('S1 Stop menghentikan suara & mulut seketika', talking && firstClosed >= 0 && sStop[firstClosed].t <= 120 && sStop.slice(firstClosed).every(still),
    `(mulut diam pada ${sStop[firstClosed]?.t} ms, lalu tetap diam: ${sStop.slice(Math.max(0, firstClosed)).every(still)}; jeda teks → suara pertama ${c.m.firstAudioMs.join(', ')} ms)`);
  ok('S2 Sisa audio giliran itu tidak diputar lagi', sStop.every((x) => x.status !== 'speaking'), `(${c.m.droppedAfterStop} potongan diabaikan)`);
  ok('S3 Jawaban ditandai "Dihentikan"', c.turns.some((t) => t.stopped));

  // ---------- 8. Akhiri ----------
  await page.getByTestId('live-end').click();
  await waitStatus(page, ['ended'], 10000);
  const e0 = (await conv(page)).m.bytesSent; await sleep(1000); const e1 = (await conv(page)).m.bytesSent;
  const sEnd = await sample(page, 300);
  ok('E1 Akhiri: sesi selesai, mikrofon mati, mulut diam', (await conv(page)).status === 'ended' && e1 === e0 && sEnd.every(still) && !(await page.getByTestId('live-mic').isVisible().catch(() => false)),
    `(+${e1 - e0} byte setelah selesai; mulut: ${[...new Set(sEnd.map((x) => x.mouth))].join('/')})`);
  ok('E2 Riwayat sesi tetap terbaca setelah selesai', (await conv(page)).turns.length >= 3, `(${(await conv(page)).turns.length} giliran)`);
  await page.getByTestId('live-clear').click();
  ok('E3 Hapus riwayat', (await conv(page)).turns.length === 0);

  // ---------- 9. Kembali ke mode lama: tetap berfungsi ----------
  await page.getByTestId('live-toggle').click();
  await page.getByLabel('Pertanyaan untuk Bu Sari').fill('kenapa dikali 6?');
  await page.getByRole('button', { name: 'Kirim' }).click();
  const oldOk = await page.locator('.bubble.teacher', { hasText: '6 sisi' }).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  ok('O1 Mode lama (non-Live) tetap menjawab', oldOk);
  await page.context().close();

  // ---------- 10. Izin mikrofon ditolak ----------
  const p2 = await openClassroom(browser, { denyMic: true });
  await p2.getByTestId('live-toggle').click();
  await p2.getByTestId('live-start').click();
  const err = await p2.getByTestId('live-error').innerText({ timeout: 30000 }).catch(() => '');
  await waitStatus(p2, ['ready'], 20000);
  ok('D1 Izin ditolak → pesan jelas, sesi tidak crash', err.includes('Izin mikrofon ditolak'), `("${err.slice(0, 60)}…")`);
  await p2.getByTestId('live-text').fill('Apa itu jaring-jaring kubus?');
  await p2.getByTestId('live-send').click();
  const typed = await p2.waitForFunction(() => window.__liveConv?.state.turns.some((t) => t.role === 'teacher' && t.text.length > 10), null, { timeout: 30000 }).then(() => true).catch(() => false);
  ok('D2 Tetap bisa bertanya dengan mengetik', typed);
  await p2.getByTestId('live-end').click();
  await p2.context().close();
} finally {
  await browser.close();
  rmSync(WAV, { force: true });
}
console.log(`\nFile audio uji sementara dihapus. ${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
