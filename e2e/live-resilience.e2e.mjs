// Uji ketahanan mode Live (lab lokal, Gemini sungguhan): sambung ulang setelah putus, GoAway, token kedaluwarsa,
// internet terputus lalu kembali, konteks percakapan tetap diingat, tidak ada sesi/mikrofon ganda, dan tombol mute
// (≥ 10 putaran, termasuk setelah disela, setelah sambung ulang, dan setelah sesi berakhir).
// Mikrofon = perangkat palsu Chromium berisi HENING (file WAV sementara, dihapus di akhir).
//   BASE=http://localhost:5173 node live-resilience.e2e.mjs
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
// Profil awal dianggap sudah diisi untuk akun uji (halaman isi profil diuji terpisah di profile.e2e.mjs).
const PROFILE_DONE = () => { for (const c of ['KB-001', 'KB-002', 'KB-003']) localStorage.setItem(`kb_profile_${c}`, JSON.stringify({ done: true, avatar: null, photo: null })); };

const BASE = process.env.BASE || 'http://localhost:5173';
const ENV = process.env.BACKEND_ENV || new URL('../backend/.env', import.meta.url);
const PASS = (readFileSync(ENV, 'utf8').match(/^\s*LIVE_LAB_PASSCODE\s*=\s*"?([^"\r\n]*)"?/m)?.[1] || '').trim();
const WAV = join(tmpdir(), `kb-live-silence-${process.pid}.wav`);
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1 dtk hening 16 kHz (diputar berulang)
const n = 16000; const buf = Buffer.alloc(44 + n * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(16000, 24); buf.writeUInt32LE(32000, 28);
buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
writeFileSync(WAV, buf);

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`, '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(PROFILE_DONE);
await ctx.addInitScript((pc) => {
  sessionStorage.setItem('kb_lab_passcode', pc);
  sessionStorage.setItem('kb_lab_debug', '1');
  sessionStorage.setItem('kb_lab_half_duplex', '0');
  sessionStorage.setItem('kb_lab_save_data', '0'); // uji mute mengukur byte terkirim saat hening
  window.__gum = 0; window.__trace = [];
  const T = () => Math.round(performance.now());
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (c) => { window.__gum += 1; window.__trace.push(`${T()} gUM mulai`);
    return orig(c).then((s) => { window.__trace.push(`${T()} gUM selesai`); return s; }, (e) => { window.__trace.push(`${T()} gUM galat ${e.name}`); throw e; }); };
  const add = AudioWorklet.prototype.addModule;
  AudioWorklet.prototype.addModule = function (u, o) { window.__trace.push(`${T()} addModule mulai`);
    return add.call(this, u, o).then((x) => { window.__trace.push(`${T()} addModule selesai`); return x; }, (e) => { window.__trace.push(`${T()} addModule galat ${e}`); throw e; }); };
}, PASS);
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('   [galat halaman]', e.message));
const conv = () => page.evaluate(() => ({ status: window.__liveConv?.state.status, connected: window.__liveConv?.state.connected,
  micOn: window.__liveConv?.state.micOn, muted: window.__liveConv?.state.muted, notice: window.__liveConv?.state.notice,
  error: window.__liveConv?.state.error, m: { ...window.__liveConv?.metrics }, turns: window.__liveConv?.state.turns || [],
  log: [...(window.__liveConv?.log || [])], gum: window.__gum, mic: window.__liveConvTest?.micStreams() }));
const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);
const idle = () => until(() => window.__liveConv && ['ready', 'listening'].includes(window.__liveConv.state.status) && window.__liveConv.state.connected, null, 60000);
async function ask(text) {
  const before = (await conv()).turns.filter((t) => t.role === 'teacher').length;
  await page.getByTestId('live-text').fill(text);
  await page.getByTestId('live-send').click();
  await until((b) => {
    const ts = window.__liveConv.state.turns.filter((t) => t.role === 'teacher');
    return ts.length > b && ts[ts.length - 1].final;
  }, before, 60000);
  await idle();
  const ts = (await conv()).turns.filter((t) => t.role === 'teacher');
  return ts[ts.length - 1]?.text || '';
}
const remembers7 = (t) => /\b7\b|tujuh/i.test(t);
let muteRounds = 0; let muteOk = 0;
async function muteRound(label) {
  muteRounds += 1;
  const enabled = await page.getByTestId('live-mute').isEnabled();
  if (!enabled) { console.log(`   [mute ${label}] tombol nonaktif; log: ${(await conv()).log.slice(-15).join(' ')}`); return; }
  await page.getByTestId('live-mute').click();
  const a = (await conv()).m.bytesSent; await sleep(800); const b = (await conv()).m.bytesSent;
  await page.getByTestId('live-mute').click();
  await sleep(800); const c = (await conv()).m.bytesSent;
  const good = b === a && c > b && !(await conv()).muted;
  if (good) muteOk += 1; else console.log(`   [mute ${label}] bisu +${b - a} byte, nyala +${c - b} byte`);
}

try {
  await page.goto(`${BASE}/masuk`);
  if (await page.locator('#code').waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    await page.fill('#code', 'KB-001'); await page.fill('#pin', '1234');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.includes('/masuk'), { timeout: 20000 });
  }
  await page.goto(`${BASE}/kelas/kubus`);
  await page.getByRole('button', { name: 'Mulai' }).click();
  await sleep(800);
  await page.getByRole('button', { name: 'Tanya Bu Sari' }).click();
  await page.getByTestId('live-toggle').click();
  await page.getByTestId('live-start').click();
  ok('R0 Sesi tersambung & mikrofon aktif', await idle() && await until(() => window.__liveConv.state.micOn, null, 15000),
    `(jejak: ${(await page.evaluate(() => window.__trace)).join(' | ')} | status ${(await conv()).status} | galat "${(await conv()).error}" | log ${(await conv()).log.join(' ')})`);
  for (let i = 0; i < 3; i += 1) await muteRound(`awal-${i + 1}`);

  const a0 = await ask('Ingat ya Bu, rusuk kubus saya 7 cm. Jawab singkat saja.');
  ok('R1 Konteks awal diberikan', a0.length > 0, `("${a0.slice(0, 70)}")`);

  // --- putus paksa → sambung ulang dengan token sama + handle
  const reconnected = (n0) => until((n) => window.__liveConv.metrics.reconnects > n && window.__liveConv.state.connected
    && ['ready', 'listening'].includes(window.__liveConv.state.status), n0, 60000);
  let s0 = await conv();
  await page.evaluate(() => window.__liveConvTest.drop());
  const back1 = await reconnected(s0.m.reconnects);
  let s1 = await conv();
  ok('R2 Putus koneksi → tersambung ulang otomatis', back1 && s1.m.reconnects === s0.m.reconnects + 1, `(sesi ${s1.m.sessions}, pemberitahuan: "${s1.notice}")`);
  const a1 = await ask('Berapa panjang rusuk kubus yang tadi saya sebutkan? Jawab singkat.');
  ok('R3 Konteks tetap diingat setelah sambung ulang', remembers7(a1), `("${a1.slice(0, 80)}")`);
  await muteRound('setelah-sambung-ulang');

  // --- GoAway → pindah koneksi sebelum diputus server
  s0 = await conv();
  await page.evaluate(() => window.__liveConvTest.goAway());
  await reconnected(s0.m.reconnects);
  s1 = await conv();
  console.log('   [diag goAway] status', s1.status, 'connected', s1.connected, 'notice', s1.notice, 'error', s1.error, '| galat sambung ulang', JSON.stringify(s1.m.errors), '| log', s1.log.slice(-12).join(' '));
  const a2 = await ask('Sebutkan lagi panjang rusuk kubus saya. Jawab singkat.');
  ok('R4 GoAway → pindah koneksi, konteks tetap', s1.m.reconnects === s0.m.reconnects + 1 && s1.connected && remembers7(a2), `("${a2.slice(0, 60)}")`);

  // --- token kedaluwarsa → token baru + handle
  s0 = await conv();
  await page.evaluate(() => { window.__liveConvTest.expireToken(); window.__liveConvTest.drop(); });
  const back3 = await reconnected(s0.m.reconnects);
  { const d = await conv(); console.log('   [diag token] status', d.status, 'connected', d.connected, 'notice', d.notice, 'error', d.error, '| galat', JSON.stringify(d.m.errors), '| log', d.log.slice(-10).join(' ')); }
  const a3 = await ask('Apa panjang rusuk kubus saya tadi? Jawab singkat.');
  s1 = await conv();
  ok('R5 Token kedaluwarsa → token baru, konteks tetap', back3 && s1.m.reconnects >= s0.m.reconnects + 1 && remembers7(a3), `("${a3.slice(0, 60)}", notice "${s1.notice}")`);

  // --- internet mati lalu hidup
  s0 = await conv();
  await ctx.setOffline(true);
  await page.evaluate(() => window.__liveConvTest.drop());
  const waiting = await until(() => window.__liveConv.state.status === 'reconnecting' && /internet/i.test(window.__liveConv.state.notice), null, 10000);
  await sleep(4000);
  const stillWaiting = (await conv()).status === 'reconnecting';
  await ctx.setOffline(false);
  const back4 = await reconnected(s0.m.reconnects);
  const a4 = await ask('Sekali lagi, berapa rusuk kubus saya? Jawab singkat.');
  ok('R6 Internet terputus → menunggu (pesan jelas), kembali → tersambung, konteks tetap', waiting && stillWaiting && back4 && remembers7(a4), `("${a4.slice(0, 60)}")`);

  // --- tidak ada sesi/mikrofon ganda
  s1 = await conv();
  ok('R7 Tidak ada mikrofon ganda (getUserMedia sekali, 1 aliran)', s1.gum === 1 && s1.mic === 1, `(getUserMedia ${s1.gum}×, aliran ${s1.mic})`);
  console.log('   [log sambung ulang] ' + s1.log.filter((x) => /RECONNECT|NOTICE|READY|MIC|ENDED|ERROR/.test(x)).join(' '));

  // --- mute setelah disela (pesan baru saat Bu Sari berbicara)
  await page.getByTestId('live-text').fill('Jelaskan panjang lebar cara menghitung luas permukaan balok.');
  await page.getByTestId('live-send').click();
  await until(() => window.__liveConv.state.status === 'speaking', null, 30000);
  await sleep(1200);
  await page.getByTestId('live-text').fill('Cukup, Bu. Terima kasih.');
  await page.getByTestId('live-send').click();
  await sleep(1500);
  await muteRound('setelah-disela');
  await idle();
  for (let i = 0; i < 5; i += 1) await muteRound(`akhir-${i + 1}`);
  ok('M1 Tombol mute berfungsi di semua putaran (termasuk setelah sambung ulang & disela)', muteOk === muteRounds && muteRounds >= 10, `(${muteOk}/${muteRounds})`);

  // --- akhiri sesi
  await page.getByTestId('live-end').click();
  await until(() => window.__liveConv.state.status === 'ended', null, 10000);
  const e0 = (await conv()).m.bytesSent; await sleep(1000); const e = await conv();
  ok('M2 Setelah sesi berakhir: mute nonaktif, mikrofon lepas, tidak ada data terkirim', await page.getByTestId('live-mute').isDisabled() && e.mic === 0 && e.m.bytesSent === e0);
  console.log(`   [ringkas] sesi ${e.m.sessions}, sambung ulang ${e.m.reconnects}, getUserMedia ${e.gum}×`);
} finally {
  await browser.close();
  rmSync(WAV, { force: true });
}
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
