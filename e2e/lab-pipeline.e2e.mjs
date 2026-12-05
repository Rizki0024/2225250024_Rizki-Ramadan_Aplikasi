// Uji desktop PHASE 1 tanpa kunci Gemini: halaman lab, penolakan backend, izin & pipa mikrofon, pemutar audio.
// Mikrofon = perangkat palsu Chromium (nada uji), bukan suara orang. Tidak ada audio yang disimpan.
import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const PASS = process.env.LAB_PASS || 'uji-lokal-tanpa-kunci-01'; // backend dijalankan TANPA GEMINI_API_KEY untuk uji L3
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${BASE}/lab/live`);
await page.getByRole('heading', { name: 'Lab Gemini Live · Bu Sari' }).waitFor({ timeout: 20000 });
ok('L1 Halaman /lab/live tersedia di mode dev + VITE_LIVE_LAB=1', true);
ok('L2 Peringatan pengembang dewasa & privasi tampil', await page.getByText('pengembang dewasa (18+)').isVisible());

await page.getByTestId('lab-passcode').fill(PASS);
await page.getByTestId('lab-load-voices').click();
const err = await page.getByTestId('lab-error').innerText({ timeout: 10000 }).catch(() => '');
ok('L3 Backend tanpa GEMINI_API_KEY menolak lab dengan pesan jelas', err.includes('Lab Gemini Live tidak aktif'), `("${err.slice(0, 60)}…")`);
ok('L4 Tombol "Mulai sesi" nonaktif tanpa suara terpilih', await page.getByTestId('lab-start').isDisabled());

// --- Mikrofon: izin, peredam gema, PCM 16 kHz, mute, stop
const mic = await page.evaluate(async () => {
  const { startMic } = await import('/src/lab/live/audio/micCapture.js');
  const { base64ToPcm16 } = await import('/src/lab/live/audio/pcm.js');
  let n = 0; let bytes = 0; let maxLevel = 0; let firstSamples = 0;
  const m = await startMic({
    onChunk: (b64, info) => { n += 1; bytes = info.bytes; if (!firstSamples) firstSamples = base64ToPcm16(b64).length; },
    onLevel: (v) => { maxLevel = Math.max(maxLevel, v); },
  });
  await new Promise((r) => setTimeout(r, 1500));
  const before = n;
  m.setMuted(true);
  await new Promise((r) => setTimeout(r, 600));
  const mutedAdded = n - before;
  await m.stop();
  const track = m.settings;
  return { n: before, bytes, maxLevel, sampleRate: m.sampleRate, firstSamples, mutedAdded, echo: track.echoCancellation, noise: track.noiseSuppression };
});
ok('M1 Izin mikrofon diberikan & potongan audio mengalir', mic.n >= 25, `(${mic.n} potongan dalam 1,5 dtk)`);
ok('M2 Diubah ke PCM16 16 kHz (640 sampel = 40 ms per potongan)', mic.firstSamples === 640 && mic.bytes === 1280, `(laju perangkat ${mic.sampleRate} Hz → ${mic.firstSamples} sampel)`);
ok('M3 Level mikrofon terbaca (nada uji)', mic.maxLevel > 0.01, `(maks ${mic.maxLevel.toFixed(3)})`);
ok('M4 Mute menghentikan pengiriman audio', mic.mutedAdded === 0, `(+${mic.mutedAdded} potongan saat mute)`);
ok('M5 Peredam gema & peredam bising diminta aktif', mic.echo === true && mic.noise === true, `(echo=${mic.echo}, noise=${mic.noise})`);

// --- Pemutar 24 kHz: antre, level dari audio asli, flush instan
const out = await page.evaluate(async () => {
  const { createPlayer } = await import('/src/lab/live/audio/pcmPlayer.js');
  const { floatTo16BitPCM, pcm16ToBase64 } = await import('/src/lab/live/audio/pcm.js');
  const sine = new Float32Array(24000).map((_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / 24000));
  const b64 = pcm16ToBase64(floatTo16BitPCM(sine));
  let maxLevel = 0; let idle = 0;
  const p = createPlayer({ onLevel: (v) => { maxLevel = Math.max(maxLevel, v); }, onIdle: () => { idle += 1; } });
  await p.resume();
  const dur = p.enqueue(b64.slice(0, b64.length / 2)) + p.enqueue(b64.slice(b64.length / 2));
  await new Promise((r) => setTimeout(r, 400));
  const playingMid = p.playing;
  const levelMid = maxLevel;
  const t0 = performance.now();
  p.flush();
  const flushMs = performance.now() - t0;
  const playingAfterFlush = p.playing;
  p.enqueue(b64.slice(0, 9600)); // ±0,15 dtk
  await new Promise((r) => setTimeout(r, 700));
  const endedNaturally = !p.playing && idle >= 2;
  await p.close();
  return { rate: p.context.sampleRate, dur, playingMid, levelMid, flushMs, playingAfterFlush, endedNaturally };
});
ok('A1 Konteks audio keluar 24 kHz', out.rate === 24000, `(${out.rate} Hz)`);
ok('A2 Audio diantre mulus (2 potongan = 1,0 dtk)', Math.abs(out.dur - 1) < 0.01 && out.playingMid, `(${out.dur.toFixed(3)} dtk)`);
ok('A3 Level suara dibaca dari audio asli (untuk gerak bibir)', out.levelMid > 0.1, `(RMS ${out.levelMid.toFixed(3)})`);
ok('A4 Stop/disela: flush langsung menghentikan audio', !out.playingAfterFlush && out.flushMs < 20, `(${out.flushMs.toFixed(2)} ms)`);
ok('A5 Antrean selesai sendiri → status idle', out.endedNaturally);

ok('X1 Tidak ada galat JavaScript', errors.length === 0, errors.join(' | '));
await browser.close();

// --- Izin mikrofon ditolak (SIMULASI: headless tidak punya dialog izin; penolakan nyata diuji manual di Chrome)
const b2 = await chromium.launch({ args: ['--use-fake-device-for-media-stream'] });
const p2 = await (await b2.newContext()).newPage();
await p2.goto(`${BASE}/lab/live`);
await p2.getByRole('heading', { name: 'Lab Gemini Live · Bu Sari' }).waitFor({ timeout: 20000 });
const denied = await p2.evaluate(async () => {
  const { startMic, micErrorMessage } = await import('/src/lab/live/audio/micCapture.js');
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  let simulated; try { await startMic({}); simulated = 'tidak ditolak'; } catch (e) { simulated = micErrorMessage(e); }
  navigator.mediaDevices.getUserMedia = real;
  let headless; try { await startMic({}); headless = 'tidak ditolak'; } catch (e) { headless = micErrorMessage(e); }
  return { simulated, headless };
});
ok('M6 Izin ditolak (simulasi NotAllowedError) → pesan jelas', denied.simulated.startsWith('Izin mikrofon ditolak'), `("${denied.simulated.slice(0, 45)}…")`);
ok('M7 Mikrofon tak didukung (headless) → pesan jelas, tanpa crash', denied.headless.startsWith('Browser ini tidak mendukung'), `("${denied.headless.slice(0, 45)}…")`);
await b2.close();

console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
