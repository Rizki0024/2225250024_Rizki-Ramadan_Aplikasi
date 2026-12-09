// Uji narasi suara Gemini Bu Sari di halaman KELAS dan VIDEO (lab lokal: scripts/run_lab.py + npm run dev:lab).
// Kode akses dibaca dari backend/.env (tidak dicetak). Audio diputar di Chromium tanpa speaker; tidak ada yang direkam.
//   BASE=http://localhost:5173 node narration.e2e.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
// Profil awal dianggap sudah diisi untuk akun uji (halaman isi profil diuji terpisah di profile.e2e.mjs).
const PROFILE_DONE = () => { for (const c of ['KB-001', 'KB-002', 'KB-003']) localStorage.setItem(`kb_profile_${c}`, JSON.stringify({ done: true, avatar: null, photo: null })); };

const BASE = process.env.BASE || 'http://localhost:5173';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const TALK = ['open', 'wide', 'o'];
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function newPage({ narration = '1' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(PROFILE_DONE);
  await ctx.addInitScript(({ pc, on }) => {
    sessionStorage.setItem('kb_lab_passcode', pc);
    sessionStorage.setItem('kb_lab_narration', on);
    sessionStorage.setItem('kb_lab_debug', '1');
    // Rekam sinyal suara untuk sinkron bibir (tanpa audio)
    window.__speech = [];
    window.addEventListener('kb:speech', (e) => window.__speech.push({ t: Math.round(performance.now()), type: e.detail.type, level: e.detail.level || 0 }));
  }, { pc: PASS, on: narration });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('   [galat halaman]', e.message));
  const tts = [];
  page.on('request', (req) => { if (req.url().includes('/api/lab/live/tts') && !req.url().includes('status')) tts.push(JSON.parse(req.postData() || '{}').text); });
  await page.goto(`${BASE}/masuk`);
  const needLogin = await page.locator('#code').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  if (needLogin) {
    await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 20000 });
  }
  return { page, ctx, tts };
}
const rigMouth = (page) => page.evaluate(() => [...document.querySelectorAll('[data-rig="raster"]')].sort((a, b) => b.clientWidth - a.clientWidth)[0]?.dataset.mouth);
const levelsSince = (page, t) => page.evaluate((t0) => window.__speech.filter((e) => e.type === 'level' && e.t >= t0), t);
const now = (page) => page.evaluate(() => Math.round(performance.now()));

try {
  // ---------- KELAS ----------
  const { page, ctx, tts } = await newPage();
  await page.goto(`${BASE}/kelas/kubus`);
  await page.getByRole('button', { name: 'Mulai' }).click();
  const t0 = await now(page);
  const started = await page.waitForFunction(() => window.__speech.some((e) => e.type === 'level' && e.level > 0.02), null, { timeout: 45000 }).then(() => true).catch(() => false);
  const first = await page.locator('.speech-bubble').innerText(); // subtitle saat audio sudah terdengar
  ok('K1 Naskah kelas dibacakan dengan suara Gemini (permintaan /tts + audio terdengar)', started && tts.length >= 1 && first.includes(tts[0].slice(0, 20)), `(kalimat: "${(tts[0] || '').slice(0, 50)}…")`);
  // sampel mulut ± 3 dtk
  const mouths = [];
  for (let i = 0; i < 60; i += 1) { mouths.push(await rigMouth(page)); await sleep(50); }
  const lv = await levelsSince(page, t0);
  ok('K2 Mulut bergerak mengikuti audio narasi', new Set(mouths).size >= 2 && mouths.some((m) => TALK.includes(m)), `(bentuk: ${[...new Set(mouths)].join('/')}, sinyal level: ${lv.length})`);
  // Jeda di tengah kalimat: tidak boleh melompat ke kalimat berikutnya
  await page.getByRole('button', { name: 'Jeda' }).click();
  const tPause = await now(page);
  const pausedSub = await page.locator('.speech-bubble').innerText();
  await sleep(3000);
  const afterPause = await levelsSince(page, tPause + 300);
  ok('K3 Jeda menghentikan suara & tidak melompat kalimat', (await page.locator('.speech-bubble').innerText()) === pausedSub && afterPause.every((e) => e.level === 0)
    && !TALK.includes(await rigMouth(page)), `(sinyal level setelah jeda: ${afterPause.filter((e) => e.level > 0).length})`);
  // Lanjutkan → kalimat itu dibacakan lagi, lalu maju ke kalimat berikutnya setelah audio selesai
  await page.getByRole('button', { name: 'Lanjutkan' }).click();
  const advanced = await page.waitForFunction((s) => document.querySelector('.speech-bubble')?.innerText !== s, pausedSub, { timeout: 60000 }).then(() => true).catch(() => false);
  ok('K4 Setelah audio selesai, pelajaran maju ke kalimat berikutnya', advanced, `(permintaan narasi: ${tts.length})`);
  const nar = await page.evaluate(() => ({ ...window.__narrator }));
  ok('K5 Tanpa jatuh ke suara perangkat', nar.fallbacks === 0, `(diputar ${nar.spoken}×, ambil audio ${nar.fromNetworkMs?.join('/')} ms${nar.lastError ? `, galat: ${nar.lastError}` : ''})`);
  await ctx.close();

  // ---------- VIDEO ----------
  const v = await newPage();
  await v.page.goto(`${BASE}/video/kubus`);
  await v.page.getByRole('button', { name: 'Putar video' }).click();
  const tv = await now(v.page);
  const vStarted = await v.page.waitForFunction(() => window.__speech.some((e) => e.type === 'level' && e.level > 0.02), null, { timeout: 45000 }).then(() => true).catch(() => false);
  const vm = [];
  for (let i = 0; i < 40; i += 1) { vm.push(await rigMouth(v.page)); await sleep(50); }
  ok('V1 Video: naskah dibacakan dengan suara Gemini', vStarted && v.tts.length >= 1, `(kalimat: "${(v.tts[0] || '').slice(0, 50)}…", sinyal level: ${(await levelsSince(v.page, tv)).length})`);
  ok('V2 Video: mulut bergerak mengikuti audio', vm.some((m) => TALK.includes(m)), `(bentuk: ${[...new Set(vm)].join('/')})`);
  await v.ctx.close();

  // ---------- narasi dimatikan → suara perangkat (perilaku lama) ----------
  const off = await newPage({ narration: '0' });
  await off.page.goto(`${BASE}/kelas/kubus`);
  await off.page.getByRole('button', { name: 'Mulai' }).click();
  await sleep(4000);
  ok('X1 Narasi dimatikan → tidak memakai Gemini (suara perangkat seperti dulu)', off.tts.length === 0);
  await off.ctx.close();
} finally {
  await browser.close();
}
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
