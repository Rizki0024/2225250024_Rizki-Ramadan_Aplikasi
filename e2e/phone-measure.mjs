// Pengukuran performa di HP Android sungguhan (acuan: Vivo Y35 / Android 14) untuk 3 skenario lab:
//   S0 halaman diam, S1 video dengan narasi Gemini, S2 sesi Live (pertanyaan diketik, mikrofon aktif di ruangan).
// CPU & RAM: `top` (proses com.android.chrome*), baterai: estimasi `batterystats` per UID Chrome (statistik di-reset
// dan HP disetel sementara "tidak mengisi daya" agar tercatat; dikembalikan di akhir). Data: metrik audio aplikasi.
// Hanya menyentuh tab http://localhost:5173. Syarat: HP tersambung USB + server lab menyala.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const APP = 'http://localhost:5173';
const DUR = { s0: 60, s1: Number(process.env.S1 || 150), s2: Number(process.env.S2 || 150) };
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const log = (...a) => console.log(new Date().toLocaleTimeString('id-ID'), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findAdb() {
  const pk = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  const dir = existsSync(pk) ? readdirSync(pk).find((d) => d.startsWith('Google.PlatformTools')) : null;
  return process.env.ADB || (dir ? join(pk, dir, 'platform-tools', 'adb.exe') : 'adb');
}
const ADB = findAdb();
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024 });

const toMB = (v) => { const n = parseFloat(v); if (/G$/i.test(v)) return n * 1024; if (/K$/i.test(v)) return n / 1024; return n; };
function chromeTop() {
  // 2 iterasi, ambil yang kedua (persen CPU akurat untuk 1 dtk terakhir)
  const out = adb('shell', 'top -b -n 2 -d 1 -o PID,USER,RES,%CPU,ARGS');
  const blocks = out.split(/Tasks:/);
  const last = blocks[blocks.length - 1].split('\n').filter((l) => /com\.android\.chrome/.test(l));
  let cpu = 0; let res = 0; let user = '';
  for (const l of last) {
    const parts = l.trim().split(/\s+/);
    if (/^u0_a\d+$/.test(parts[1])) user = parts[1]; // UID aplikasi Chrome (bukan proses renderer terisolasi u0_i…)
    res += toMB(parts[2]); cpu += parseFloat(parts[3]) || 0;
  }
  return { cpu, res, user, procs: last.length };
}
function batteryReset() {
  adb('shell', 'dumpsys', 'batterystats', '--reset');
  adb('shell', 'dumpsys', 'battery', 'unplug');
  adb('shell', 'svc', 'power', 'stayon', 'true'); // layar tetap menyala walau "tidak mengisi daya"
  adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
}
function batteryRead(user) {
  const uid = user.replace('u0_a', 'u0a');
  const out = adb('shell', 'dumpsys', 'batterystats');
  const sec = out.split('Estimated power use (mAh):')[1] || '';
  const line = sec.split('\n').find((l) => l.includes(`UID ${uid}:`));
  const total = (sec.match(/Global\s*\n?\s*screen:\s*([\d.]+)/) || [])[1];
  return { chrome: line ? parseFloat(line.split(':')[1]) : null, raw: line?.trim() || '(tidak tercatat)', screen: total };
}

async function measure(name, seconds, page, during) {
  batteryReset();
  const samples = [];
  const t0 = Date.now();
  const bg = (async () => { while (Date.now() - t0 < seconds * 1000) { samples.push(chromeTop()); await sleep(3000); } })();
  await during?.();
  await bg;
  const user = samples.find((s) => s.user)?.user || '';
  const bat = batteryRead(user);
  const avg = (k) => samples.reduce((a, s) => a + s[k], 0) / Math.max(1, samples.length);
  const max = (k) => Math.max(...samples.map((s) => s[k]));
  const r = { name, seconds, cpuAvg: avg('cpu'), cpuMax: max('cpu'), resAvg: avg('res'), resMax: max('res'), procs: max('procs'),
    batteryChromeMah: bat.chrome, batteryRaw: bat.raw, n: samples.length };
  log(`${name}: CPU Chrome rata-rata ${r.cpuAvg.toFixed(1)}% (maks ${r.cpuMax.toFixed(1)}%, dari 800% = 8 inti) | RAM (RES) rata-rata ${r.resAvg.toFixed(0)} MB (maks ${r.resMax.toFixed(0)}) | ${r.procs} proses | baterai Chrome ${bat.chrome ?? '-'} mAh dalam ${seconds} dtk`);
  return r;
}

const STAY_ON_ORIG = adb('shell', 'settings', 'get', 'global', 'stay_on_while_plugged_in').trim();
// ---- sambung ke Chrome HP ----
for (const port of ['5173', '8000']) adb('reverse', `tcp:${port}`, `tcp:${port}`);
adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
let socket;
for (let i = 0; i < 15 && !socket; i += 1) {
  await sleep(1000);
  const sock = [...new Set(adb('shell', 'cat /proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop())
    .filter((s) => /^@chrome_devtools_remote/.test(s || '')).map((s) => s.slice(1)))];
  socket = sock.find((s) => /_\d+$/.test(s)) || sock[0];
}
try { adb('forward', '--remove', 'tcp:9222'); } catch { /* belum ada */ }
adb('forward', 'tcp:9222', `localabstract:${socket}`);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith(APP));
if (!page) { console.log('Tab localhost:5173 tidak ada di Chrome HP.'); process.exit(1); }
await page.bringToFront().catch(() => {});
log('HP:', adb('shell', 'getprop', 'ro.product.model').trim(), '/ Android', adb('shell', 'getprop', 'ro.build.version.release').trim());

const results = [];
try {
  await page.goto(`${APP}/kelas`);
  if (await page.locator('#code').waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234'); await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 30000 });
  }
  await page.evaluate((pc) => { sessionStorage.setItem('kb_lab_passcode', pc); sessionStorage.setItem('kb_lab_debug', '1'); localStorage.setItem('kb_profile_KB-001', JSON.stringify({ done: true, avatar: null, photo: null }));
    sessionStorage.setItem('kb_lab_narration', '1'); sessionStorage.setItem('kb_lab_save_data', '1'); sessionStorage.setItem('kb_lab_half_duplex', '0'); }, PASS);

  // S0: halaman kelas diam
  await page.goto(`${APP}/kelas/kubus`);
  results.push(await measure('S0 halaman diam', DUR.s0, page));

  // S1: video dengan narasi Gemini
  await page.goto(`${APP}/video/kubus`);
  await page.getByRole('button', { name: 'Putar video' }).click();
  results.push(await measure('S1 video + narasi Gemini', DUR.s1, page));
  const nar = await page.evaluate(() => ({ ...(window.__narrator || {}) })).catch(() => ({}));
  log(`   narasi: ${nar.spoken || 0} kalimat, suara perangkat ${nar.fallbacks || 0}×`);

  // S2: sesi Live (pertanyaan diketik tiap 30 dtk; mikrofon aktif mendengar ruangan, hemat data aktif)
  await page.goto(`${APP}/kelas/kubus`);
  await page.getByRole('button', { name: 'Mulai' }).click(); await sleep(800);
  await page.getByRole('button', { name: 'Tanya Bu Sari' }).click();
  await page.getByTestId('live-toggle').click();
  await page.getByTestId('live-start').click();
  await page.waitForFunction(() => window.__liveConv?.state.micOn, null, { timeout: 30000 });
  const qs = ['Kenapa luas permukaan kubus dikali enam?', 'Apa bedanya luas permukaan dan volume?', 'Bagaimana menghitung luas permukaan balok?',
    'Apa itu jaring-jaring kubus?', 'Berikan satu contoh soal kubus.'];
  results.push(await measure('S2 sesi Live', DUR.s2, page, async () => {
    for (let i = 0; i < Math.floor(DUR.s2 / 30); i += 1) {
      await page.getByTestId('live-text').fill(qs[i % qs.length]).catch(() => {});
      await page.getByTestId('live-send').click().catch(() => {});
      await sleep(30000);
    }
  }));
  const m = await page.evaluate(() => ({ ...window.__liveConv.metrics })).catch(() => ({}));
  const minutes = DUR.s2 / 60;
  log(`   Live: kirim ${Math.round(m.bytesSent / 1024)} KB, terima ${Math.round(m.bytesReceived / 1024)} KB, ditahan (hening) ${Math.round((m.bytesWithheld || 0) / 1024)} KB`
    + ` → ±${Math.round((m.bytesSent + m.bytesReceived) / 1024 / minutes)} KB/menit | jeda teks→suara ${m.firstAudioMs?.join('/')} ms | sambung ulang ${m.reconnects}`);
  await page.getByTestId('live-end').click().catch(() => {});
} finally {
  try { adb('shell', 'dumpsys', 'battery', 'reset'); log('Status pengisian daya HP dikembalikan (dumpsys battery reset).'); } catch (e) { log('GAGAL mengembalikan status baterai:', e.message); }
  try {
    adb('shell', 'settings', 'put', 'global', 'stay_on_while_plugged_in', STAY_ON_ORIG || '0');
    log(`Pengaturan layar dikembalikan (stay_on_while_plugged_in=${STAY_ON_ORIG || '0'}).`);
  } catch (e) { log('GAGAL mengembalikan pengaturan layar:', e.message); }
  await browser.close().catch(() => {});
}
console.log('\nJSON:', JSON.stringify(results));
