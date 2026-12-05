// Uji narasi video di HP Android sungguhan: menyiapkan halaman video (lab) lalu mengukur selama pengguna menonton.
// Hanya menyentuh tab http://localhost:5173 di Chrome HP. Pengguna sendiri yang menekan Putar (ketukan sungguhan).
//   DURATION=120 node phone-video.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const DURATION = Number(process.env.DURATION || 120) * 1000;
const APP = 'http://localhost:5173';
const SLUG = process.env.SLUG || 'kubus';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const log = (...a) => console.log(new Date().toLocaleTimeString('id-ID'), ...a);
const TALK = ['open', 'wide', 'o'];

function findAdb() {
  const pk = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  const dir = existsSync(pk) ? readdirSync(pk).find((d) => d.startsWith('Google.PlatformTools')) : null;
  return process.env.ADB || (dir ? join(pk, dir, 'platform-tools', 'adb.exe') : 'adb');
}
const ADB = findAdb();
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', timeout: 20000 });

for (const port of ['5173', '8000']) adb('reverse', `tcp:${port}`, `tcp:${port}`);
adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
// Tunggu soket DevTools Chrome muncul (Chrome yang baru dibuka butuh beberapa detik).
let socket;
for (let i = 0; i < 15 && !socket; i += 1) {
  await new Promise((r) => setTimeout(r, 1000));
  const sock = [...new Set(adb('shell', 'cat /proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop())
    .filter((s) => /^@chrome_devtools_remote/.test(s || '')).map((s) => s.slice(1)))];
  socket = sock.find((s) => /_\d+$/.test(s)) || sock[0];
}
if (!socket) { console.log('Chrome di HP belum siap (soket DevTools tidak ada). Buka Chrome di HP lalu coba lagi.'); process.exit(1); }
try { adb('forward', '--remove', 'tcp:9222'); } catch { /* belum ada */ }
adb('forward', 'tcp:9222', `localabstract:${socket}`);

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const appPages = () => browser.contexts().flatMap((c) => c.pages()).filter((p) => p.url().startsWith(APP));
let page = appPages()[0];
if (!page) {
  adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `${APP}/masuk`, 'com.android.chrome');
  await new Promise((r) => setTimeout(r, 4000));
  page = appPages()[0];
}
if (!page) { console.log('Tab localhost:5173 tidak ditemukan di Chrome HP.'); process.exit(1); }

// Login (akun fiktif lokal) bila perlu, pasang kode akses lab & narasi aktif, buka video.
await page.goto(`${APP}/kelas`);
const needLogin = await Promise.race([
  page.locator('#code').waitFor({ timeout: 20000 }).then(() => true),
  page.locator('.list-link').first().waitFor({ timeout: 20000 }).then(() => false),
]);
if (needLogin) {
  await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 30000 });
}
await page.evaluate((pc) => {
  sessionStorage.setItem('kb_lab_passcode', pc);
  sessionStorage.setItem('kb_lab_narration', '1');
  sessionStorage.setItem('kb_lab_debug', '1'); localStorage.setItem('kb_profile_KB-001', JSON.stringify({ done: true, avatar: null, photo: null }));
  if (!sessionStorage.getItem('kb_lab_volume')) sessionStorage.setItem('kb_lab_volume', '2');
}, PASS);
await page.addInitScript(() => {
  window.__speech = [];
  window.addEventListener('kb:speech', (e) => window.__speech.push({ t: Math.round(performance.now()), type: e.detail.type, level: e.detail.level || 0 }));
});
await page.goto(`${APP}/video/${SLUG}`);
await page.getByRole('button', { name: 'Putar video' }).waitFor({ timeout: 30000 });
log(`Video "${SLUG}" siap di HP. Silakan ketuk tombol Putar di layar HP dan dengarkan Bu Sari.`);

// ---- rekam ----
const samples = [];
const t0 = Date.now();
let lastReport = 0;
while (Date.now() - t0 < DURATION) {
  const s = await page.evaluate(() => {
    const rig = [...document.querySelectorAll('[data-rig="raster"]')].sort((a, b) => b.clientWidth - a.clientWidth)[0];
    const lv = window.__speech?.filter((e) => e.type === 'level').slice(-1)[0];
    return { mouth: rig?.dataset.mouth, level: lv?.level || 0, cc: document.querySelector('.video-cc')?.innerText?.slice(0, 40) || '', hidden: document.hidden };
  }).catch(() => null);
  if (s) samples.push(s);
  if (Date.now() - lastReport > 15000) {
    lastReport = Date.now();
    const n = await page.evaluate(() => ({ ...(window.__narrator || {}) })).catch(() => ({}));
    log(`dibacakan ${n.spoken || 0} kalimat | suara perangkat ${n.fallbacks || 0}× | teks: "${s?.cc || '-'}"`);
  }
  await page.waitForTimeout(100);
}
const n = await page.evaluate(() => ({ ...(window.__narrator || {}) })).catch(() => ({}));
const ev = await page.evaluate(() => window.__speech || []).catch(() => []);
await browser.close().catch(() => {});

const loud = samples.filter((x) => x.level > 0.05);
const quiet = samples.filter((x) => x.level < 0.004);
const pct = (a, f) => (a.length ? `${Math.round((a.filter(f).length / a.length) * 100)}% dari ${a.length}` : 'tidak ada sampel');
console.log('\n===== RINGKASAN NARASI VIDEO DI HP =====');
console.log('Kalimat dibacakan suara Gemini:', n.spoken || 0, '| jatuh ke suara perangkat:', n.fallbacks || 0, n.lastError ? `(${n.lastError})` : '');
console.log('Waktu ambil audio (ms):', (n.fromNetworkMs || []).join(', ') || '-');
console.log('Sinyal level audio:', ev.filter((e) => e.type === 'level').length, '| awal kalimat:', ev.filter((e) => e.type === 'start').length);
console.log('Mulut — suara keras → terbuka:', pct(loud, (x) => TALK.includes(x.mouth)));
console.log('Mulut — hening → diam:', pct(quiet, (x) => !TALK.includes(x.mouth)));
console.log('Halaman sempat tersembunyi:', samples.some((x) => x.hidden) ? 'ya' : 'tidak');
