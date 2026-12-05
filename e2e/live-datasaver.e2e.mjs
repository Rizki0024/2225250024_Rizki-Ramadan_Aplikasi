// Pengukuran "Hemat data" (gerbang hening) dengan Gemini Live sungguhan: sesi yang sama dijalankan dua kali
// (gerbang mati vs hidup) dengan "ucapan" identik lewat mikrofon palsu (potongan suara Bu Sari, file sementara).
// Diukur: byte audio terkirim, transkrip ucapan (awal tidak terpotong?), Bu Sari tetap menjawab, jeda jawaban.
//   BASE=http://localhost:5173 node live-datasaver.e2e.mjs
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
// Profil awal dianggap sudah diisi untuk akun uji (halaman isi profil diuji terpisah di profile.e2e.mjs).
const PROFILE_DONE = () => { for (const c of ['KB-001', 'KB-002', 'KB-003']) localStorage.setItem(`kb_profile_${c}`, JSON.stringify({ done: true, avatar: null, photo: null })); };

const BASE = process.env.BASE || 'http://localhost:5173';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const WAV = join(tmpdir(), `kb-live-datasaver-${process.pid}.wav`);
const RUN_MS = Number(process.env.RUN_MS || 40000);
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };

function wav16(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(v, 44 + i * 2));
  return b;
}

// "Ucapan" = kalimat naskah dibacakan suara Bu Sari (dari cache narasi lab), PCM 24 kHz.
const prep = await chromium.launch();
const pp = await (await prep.newContext()).newPage();
await pp.goto(`${BASE}/lab/live`);
const speech = await pp.evaluate(async (pc) => {
  const { API_URL } = await import('/src/services/api.js');
  const r = await fetch(`${API_URL}/api/lab/live/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: pc, text: 'Luas permukaan kubus adalah jumlah luas keenam persegi itu. Jadi bukan isi kubus, melainkan luas kulit luarnya.' }) });
  const buf = await r.arrayBuffer();
  return Array.from(new Int16Array(buf.slice(0, buf.byteLength - (buf.byteLength % 2))));
}, PASS);
await prep.close();
const sil = (s) => new Array(Math.round(24000 * s)).fill(0);
// pola berulang: 3 dtk hening, ucapan (±9 dtk), 18 dtk hening
writeFileSync(WAV, wav16([...sil(3), ...speech, ...sil(18)], 24000));
console.log(`ucapan uji: ${(speech.length / 24000).toFixed(1)} dtk (dari cache narasi, bukan rekaman orang)`);

async function session(saveData) {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${WAV}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext();
  await ctx.addInitScript(PROFILE_DONE);
  await ctx.addInitScript(({ pc, sd }) => { sessionStorage.setItem('kb_lab_passcode', pc); sessionStorage.setItem('kb_lab_debug', '1');
    sessionStorage.setItem('kb_lab_save_data', sd); sessionStorage.setItem('kb_lab_half_duplex', '0'); }, { pc: PASS, sd: saveData ? '1' : '0' });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/masuk`);
  if (await p.locator('#code').waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    await p.fill('#code', 'KB-001'); await p.fill('#pin', '1234'); await p.getByRole('button', { name: 'Masuk' }).click();
    await p.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 20000 });
  }
  await p.goto(`${BASE}/kelas/kubus`);
  await p.getByRole('button', { name: 'Mulai' }).click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Tanya Bu Sari' }).click();
  await p.getByTestId('live-toggle').click();
  await p.getByTestId('live-start').click();
  await p.waitForFunction(() => window.__liveConv?.state.micOn, null, { timeout: 30000 });
  await p.waitForTimeout(RUN_MS);
  const r = await p.evaluate(() => ({ m: { ...window.__liveConv.metrics }, turns: window.__liveConv.state.turns }));
  await p.getByTestId('live-end').click().catch(() => {});
  await b.close();
  return r;
}

try {
  const off = await session(false);
  const on = await session(true);
  const first = (r) => r.turns.find((t) => t.role === 'user')?.text || '';
  const answered = (r) => r.turns.some((t) => t.role === 'teacher' && t.text.length > 10);
  const kb = (n) => `${Math.round(n / 1024)} KB`;
  console.log(`gerbang MATI : kirim ${kb(off.m.bytesSent)} | transkrip "${first(off).slice(0, 70)}" | jeda ${off.m.voiceToAudioMs.join('/')} ms`);
  console.log(`gerbang HIDUP: kirim ${kb(on.m.bytesSent)} | ditahan ${kb(on.m.bytesWithheld)} | audioStreamEnd ${on.m.streamEnds}× | transkrip "${first(on).slice(0, 70)}" | jeda ${on.m.voiceToAudioMs.join('/')} ms`);
  const saved = 1 - on.m.bytesSent / Math.max(1, off.m.bytesSent);
  ok('D1 Data audio terkirim berkurang', saved > 0.3, `(hemat ${Math.round(saved * 100)}% selama ${RUN_MS / 1000} dtk)`);
  ok('D2 Awal ucapan tidak terpotong (kata pertama "luas" ada di transkrip)', /^\W*luas/i.test(first(on)), `("${first(on).slice(0, 40)}")`);
  ok('D3 Transkrip setara dengan gerbang mati', /permukaan/i.test(first(on)) && /kubus/i.test(first(on)));
  ok('D4 Bu Sari tetap menjawab (deteksi bicara Gemini tidak terganggu)', answered(on) && answered(off));
} finally {
  rmSync(WAV, { force: true });
}
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
