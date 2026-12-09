// Uji mode Live di HP Android SUNGGUHAN (mikrofon & speaker HP) dengan pemantauan dari komputer lewat DevTools (adb).
// Hanya menyentuh tab http://localhost:5173 di Chrome HP; tab lain tidak dibuka/dibaca.
// Syarat: HP tersambung (frontend/scripts/android-lab.ps1 sudah dijalankan), backend & frontend lab menyala.
//   DURATION=240 node phone-live.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const DURATION = Number(process.env.DURATION || 240) * 1000;
const APP = 'http://localhost:5173';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const log = (...a) => console.log(new Date().toLocaleTimeString('id-ID'), ...a);

function findAdb() {
  if (process.env.ADB) return process.env.ADB;
  const pk = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  const dir = existsSync(pk) ? readdirSync(pk).find((d) => d.startsWith('Google.PlatformTools')) : null;
  const p = dir ? join(pk, dir, 'platform-tools', 'adb.exe') : null;
  return p && existsSync(p) ? p : 'adb';
}
const ADB = findAdb();
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8' });

// HP tersambung? (USB bisa terputus bila kabel bergeser atau layar terkunci)
const devices = adb('devices').split('\n').slice(1).filter((l) => /\tdevice\s*$/.test(l));
if (!devices.length) { console.log('HP tidak terdeteksi lewat USB. Sambungkan ulang kabel, buka kunci layar, ketuk "Izinkan" bila diminta.'); process.exit(1); }
for (const port of ['5173', '8000']) adb('reverse', `tcp:${port}`, `tcp:${port}`); // aturan hilang saat USB tersambung ulang

// Soket DevTools Chrome yang aktif (Chrome memakai nama khusus per proses).
const sockets = [...new Set(adb('shell', 'cat /proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop())
  .filter((s) => /^@chrome_devtools_remote/.test(s || '')).map((s) => s.slice(1)))];
const socket = sockets.find((s) => /_\d+$/.test(s)) || sockets[0];
if (!socket) { console.log('Chrome di HP belum terbuka.'); process.exit(1); }
try { adb('forward', '--remove', 'tcp:9222'); } catch { /* belum ada */ }
adb('forward', 'tcp:9222', `localabstract:${socket}`);

// Bawa Chrome ke depan (aplikasi di latar belakang tidak menggambar ulang → klik tertahan).
adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const appPages = () => browser.contexts().flatMap((c) => c.pages()).filter((p) => p.url().startsWith(APP));
let page = appPages()[0];
if (!page) {
  adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `${APP}/masuk`, 'com.android.chrome');
  await new Promise((r) => setTimeout(r, 4000));
  page = appPages()[0];
}
if (!page) { console.log('Tab localhost:5173 tidak ditemukan di Chrome HP.'); process.exit(1); }
await page.bringToFront().catch(() => {});
const device = adb('shell', 'getprop', 'ro.product.model').trim() + ' / Android ' + adb('shell', 'getprop', 'ro.build.version.release').trim();
log('HP:', device);

// ---- siapkan alur sampai mode Live ----
// Klik sungguhan (dihitung sebagai interaksi pengguna); bila elemen tak kunjung "stabil", pakai klik JS.
async function tap(locator, { trusted = false } = {}) {
  try { await locator.click({ timeout: 10000 }); } catch (e) {
    if (trusted) throw new Error(`Tidak bisa mengetuk ${locator}: pastikan Chrome di depan & layar HP menyala.`);
    await locator.evaluate((el) => el.click());
  }
}

// Buka kelas; login (akun fiktif lokal) hanya bila belum masuk.
await page.goto(`${APP}/kelas`);
const needLogin = await Promise.race([
  page.locator('#code').waitFor({ timeout: 20000 }).then(() => true),
  page.locator('.list-link').first().waitFor({ timeout: 20000 }).then(() => false),
]);
if (needLogin) {
  await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 30000 });
  await page.goto(`${APP}/kelas`);
}
// Pengaturan putaran uji (opsional): AEC=0|1, VOLUME=1..3, BARGE=shadow|on|off, HALF=0|1 (bawaan 0: menyela suara bisa)
await page.evaluate(({ aec, vol, barge, half }) => {
  sessionStorage.setItem('kb_lab_half_duplex', half || '0');
  sessionStorage.setItem('kb_lab_debug', '1'); localStorage.setItem('kb_profile_KB-001', JSON.stringify({ done: true, avatar: null, photo: null }));
  if (aec) sessionStorage.setItem('kb_lab_aec', aec);
  if (vol) sessionStorage.setItem('kb_lab_volume', vol);
  if (barge) sessionStorage.setItem('kb_lab_barge_mode', barge);
}, { aec: process.env.AEC, vol: process.env.VOLUME, barge: process.env.BARGE, half: process.env.HALF });
await page.goto(`${APP}/kelas/kubus`);
await tap(page.getByRole('button', { name: 'Mulai' }));
await page.waitForTimeout(1200);
await tap(page.getByRole('button', { name: 'Tanya Bu Sari' }));
await tap(page.getByTestId('live-toggle'));
if (await page.getByTestId('live-passcode').isVisible().catch(() => false)) {
  await page.getByTestId('live-passcode').fill(PASS);
  await tap(page.getByRole('button', { name: 'Simpan kode akses' }));
}
await tap(page.getByTestId('live-start'), { trusted: true });
log('Sesi dimulai di HP. Bila Chrome meminta izin mikrofon, ketuk "Izinkan". Silakan bicara dengan Bu Sari.');

// ---- rekam ----
const outLat = await page.evaluate(() => { const c = new AudioContext(); const v = { base: c.baseLatency, out: c.outputLatency, rate: c.sampleRate }; c.close(); return v; }).catch(() => null);
const samples = [];
let audioMode = null;
const t0 = Date.now();
let lastReport = 0;
while (Date.now() - t0 < DURATION) {
  const s = await page.evaluate(() => {
    const rig = [...document.querySelectorAll('[data-rig="raster"]')].sort((a, b) => b.clientWidth - a.clientWidth)[0];
    const lc = window.__liveConv;
    return { status: lc?.state.status, micOn: lc?.state.micOn, muted: lc?.state.muted, error: lc?.state.error, level: lc?.metrics.lastLevel || 0,
      mouth: rig?.dataset.mouth, pose: rig?.dataset.pose, hidden: document.hidden };
  }).catch(() => null);
  if (s) samples.push({ t: Date.now() - t0, ...s });
  if (s && s.micOn && !audioMode) {
    try { audioMode = adb('shell', 'dumpsys', 'audio').match(/mMode=(\w+)/)?.[1] || '?'; log('Mode audio Android saat mikrofon aktif:', audioMode); } catch { audioMode = '?'; }
  }
  if (Date.now() - lastReport > 15000 && s) {
    lastReport = Date.now();
    const m = await page.evaluate(() => window.__liveConv?.metrics).catch(() => ({}));
    log(`status=${s.status} mic=${s.micOn ? (s.muted ? 'bisu' : 'aktif') : 'mati'} disela=${m?.bargeInFlushMs?.length ?? 0} jeda=${(m?.voiceToAudioMs || []).join('/')}ms ${s.error ? 'galat=' + s.error : ''}`);
  }
  await page.waitForTimeout(100);
}
const final = await page.evaluate(() => ({ state: window.__liveConv?.state, metrics: window.__liveConv?.metrics, log: window.__liveConv?.log })).catch(() => null);
await page.getByTestId('live-end').click().catch(() => {});
await browser.close().catch(() => {});

// ---- ringkasan ----
const TALK = ['open', 'wide', 'o'];
const sp = samples.filter((x) => x.status === 'speaking');
const loud = sp.filter((x) => x.level > 0.05);
const quiet = samples.filter((x) => x.level < 0.004);
const listening = samples.filter((x) => x.status === 'listening' && x.level === 0);
const pct = (a, f) => (a.length ? `${Math.round((a.filter(f).length / a.length) * 100)}% dari ${a.length}` : 'tidak ada sampel');
const m = final?.metrics || {};
const minutes = (Date.now() - (m.startedAt || t0)) / 60000;
const counts = samples.reduce((acc, x) => { acc[x.status] = (acc[x.status] || 0) + 1; return acc; }, {});
console.log('\n===== RINGKASAN UJI HP =====');
console.log('HP:', device, '| durasi', (DURATION / 1000).toFixed(0), 'dtk | sampel', samples.length);
console.log('Proporsi status:', Object.entries(counts).map(([k, v]) => `${k} ${Math.round((v / samples.length) * 100)}%`).join(', '));
console.log('Pengaturan:', JSON.stringify(m.settings || null), '| mode audio Android:', audioMode);
console.log('Mikrofon:', JSON.stringify(m.mic || null), '| Audio keluar:', JSON.stringify(m.audioOut || outLat));
console.log('Jeda akhir ucapan → suara Bu Sari (ms):', (m.voiceToAudioMs || []).join(', ') || '-');
console.log('Jeda teks → suara Bu Sari (ms):', (m.firstAudioMs || []).join(', ') || '-');
console.log('Disela:', (m.bargeInFlushMs || []).length, '× (server interrupted', m.interrupted, '×) | Stop', m.stops, '× | sambung ulang', m.reconnects, '×');
console.log('Mulut — suara keras → terbuka:', pct(loud, (x) => TALK.includes(x.mouth)));
console.log('Mulut — hening → diam:', pct(quiet, (x) => !TALK.includes(x.mouth)));
console.log('Mulut — saat mendengarkan → diam:', pct(listening, (x) => !TALK.includes(x.mouth)));
console.log('Data audio: kirim', Math.round((m.bytesSent || 0) / 1024), 'KB, terima', Math.round((m.bytesReceived || 0) / 1024), 'KB, ±',
  Math.round(((m.bytesSent || 0) + (m.bytesReceived || 0)) / 1024 / Math.max(0.1, minutes)), 'KB/menit | token', m.usage?.totalTokenCount ?? '-');
console.log('Galat terakhir:', final?.state?.error || '-', '| halaman tersembunyi (layar mati/pindah aplikasi):', samples.some((x) => x.hidden) ? 'ya' : 'tidak');
console.log('Giliran:');
for (const t of final?.state?.turns || []) console.log(`  ${t.role === 'user' ? 'Kamu   ' : 'Bu Sari'}${t.interrupted ? ' [disela]' : ''}${t.stopped ? ' [dihentikan]' : ''}: ${t.text.slice(0, 110)}`);
// ---- kalibrasi penyelaan (angka level saja, tanpa audio) ----
const pctl = (vals) => { if (!vals.length) return '-'; const v = [...vals].sort((a, b) => a - b); const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))].toFixed(3); return `p50 ${q(0.5)} · p90 ${q(0.9)} · p99 ${q(0.99)} · maks ${v[v.length - 1].toFixed(3)} (n=${v.length})`; };
const LP = m.levelsPlaying || [];
console.log('');
console.log('--- Kalibrasi menyela ---');
console.log('Mikrofon saat Bu Sari berbicara:', pctl(LP.map((x) => x[1])));
console.log('Rasio mikrofon/speaker saat Bu Sari berbicara:', pctl(LP.filter((x) => x[2] > 0.02).map((x) => x[1] / x[2])));
console.log('Mikrofon saat kamu bicara (Bu Sari diam):', pctl((m.levelsIdle || []).map((x) => x[1])));
const inputs = (final?.log || []).filter((e) => /INPUT_TEXT|USER_START/.test(e)).map((e) => Number(e.split(':')[0]));
(m.segments || []).forEach((seg, i) => {
  const end = seg.end ?? seg.start + 1;
  const mic = LP.filter((x) => x[0] >= seg.start && x[0] <= end).map((x) => x[1]);
  const trig = (m.localBarge || []).filter((b) => b.t >= seg.start && b.t <= end);
  const said = inputs.some((t) => t >= seg.start && t <= end + 2500);
  console.log(`Jawaban #${i + 1}: ${((end - seg.start) / 1000).toFixed(1)} dtk | mic ${pctl(mic)} | deteksi perangkat ${trig.length}× ${trig.map((b) => `@${((b.t - seg.start) / 1000).toFixed(1)}s(mic ${b.mic}, lantai ${b.floor}, kopling ${b.coupling})`).join(' ')} | ada ucapan pengguna tercatat server: ${said ? 'ya' : 'tidak'}`);
});
console.log('Log tindakan (akhir):', (final?.log || []).slice(-30).join(' '));
