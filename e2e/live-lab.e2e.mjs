// Uji koneksi Gemini Live SUNGGUHAN (lab PHASE 1) — butuh backend lab aktif (GEMINI_API_KEY + LIVE_LAB_ENABLED=1)
// dan `VITE_LIVE_LAB=1 npm run dev`. Kode akses dibaca dari backend/.env (tidak dicetak). Lihat docs/live-lab.md.
//
// A. Teks → Bu Sari menjawab dengan suara: audio keluar, transkrip keluar, jeda suara pertama.
// B+C. Jalur audio masuk tanpa merekam siapa pun: Bu Sari mengucapkan sebuah pertanyaan (sesi B, disimpan di memori
//      saja), lalu audio itu dialirkan sebagai "suara pengguna" ke sesi baru C → VAD, transkrip masuk, jawaban.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:5173';
const envFile = new URL('../backend/.env', import.meta.url);
const PASS = process.env.LAB_PASS || (readFileSync(envFile, 'utf8').match(/^LIVE_LAB_PASSCODE=(.*)$/m)?.[1] || '').trim().replace(/^"|"$/g, '');
const VOICE = process.env.LIVE_VOICE || '';
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext()).newPage();
await page.goto(`${BASE}/lab/live`);
await page.getByRole('heading', { name: 'Lab Gemini Live · Bu Sari' }).waitFor({ timeout: 20000 });

const out = await page.evaluate(async ({ PASS, VOICE }) => {
  const { labApi } = await import('/src/lab/live/labApi.js');
  const { openLiveSession } = await import('/src/lab/live/liveSession.js');
  const pcm = await import('/src/lab/live/audio/pcm.js');
  const { createPlayer } = await import('/src/lab/live/audio/pcmPlayer.js');
  const report = {};
  const voices = await labApi.voices(PASS);
  report.voiceScope = voices.scope;
  report.voices = voices.voices.map((v) => `${v.id}${v.description ? ` (${v.description})` : ''}`);
  const voice = VOICE || voices.voices[0]?.id;
  report.voice = voice;

  // Satu giliran: kirim teks atau audio, kumpulkan event sampai turnComplete.
  async function turn({ text, audio16 }) {
    const tok = await labApi.token(PASS, voice);
    const t0 = performance.now();
    const r = { model: tok.model, audio: [], inText: '', outText: '', events: [], firstAudioMs: null, connectMs: null };
    let done; const finished = new Promise((res) => { done = res; });
    let sentEnd = null;
    const player = createPlayer();
    await player.resume();
    const s = await openLiveSession({
      token: tok.token, model: tok.model,
      onEvent: (ev) => {
        if (ev.type !== 'audio' && ev.type !== 'outputText' && ev.type !== 'inputText') r.events.push(ev.type);
        if (ev.type === 'setup') r.connectMs = Math.round(performance.now() - t0);
        if (ev.type === 'audio') {
          if (r.firstAudioMs === null && sentEnd !== null) r.firstAudioMs = Math.round(performance.now() - sentEnd);
          r.audio.push(ev.data); player.enqueue(ev.data);
        }
        if (ev.type === 'inputText') r.inText += ev.text;
        if (ev.type === 'outputText') r.outText += ev.text;
        if (ev.type === 'turnComplete') done();
      },
      onError: (m) => { r.error = m; done(); },
      onClose: (c) => { r.close = c; done(); },
    });
    const waitSetup = Date.now();
    while (r.connectMs === null && Date.now() - waitSetup < 10000 && !r.error) await new Promise((x) => setTimeout(x, 50));
    if (text) { s.sendText(text); sentEnd = performance.now(); }
    if (audio16) {
      for (let i = 0; i < audio16.length; i += 640) {
        s.sendAudio(pcm.pcm16ToBase64(audio16.subarray(i, i + 640)));
        await new Promise((x) => setTimeout(x, 40)); // waktu nyata, seperti mikrofon
      }
      const silence = new Int16Array(640);
      for (let i = 0; i < 25; i += 1) { s.sendAudio(pcm.pcm16ToBase64(silence)); await new Promise((x) => setTimeout(x, 40)); }
      sentEnd = performance.now() - 1000; // ucapan berakhir sebelum 1 dtk hening
    }
    await Promise.race([finished, new Promise((x) => setTimeout(x, 45000))]);
    s.close(); await player.close();
    const samples = r.audio.reduce((n, b) => n + pcm.base64ToPcm16(b).length, 0);
    return { ...r, audioSeconds: samples / pcm.OUTPUT_RATE, chunks: r.audio.length };
  }

  const a = await turn({ text: 'Halo Bu Sari. Tolong perkenalkan diri dengan singkat, lalu jelaskan kenapa luas permukaan kubus dikali enam.' });
  report.A = { ...a, audio: undefined };
  const b = await turn({ text: 'Ucapkan persis kalimat berikut tanpa tambahan apa pun: "Bu Sari, kenapa luas permukaan kubus dikali enam?"' });
  report.B = { outText: b.outText, audioSeconds: b.audioSeconds, error: b.error };
  // 24 kHz → 16 kHz, lalu alirkan sebagai suara pengguna.
  const spoken = pcm.int16ToFloat32(Int16Array.from(b.audio.flatMap((x) => Array.from(pcm.base64ToPcm16(x)))));
  const audio16 = pcm.floatTo16BitPCM(pcm.downsample(spoken, pcm.OUTPUT_RATE, pcm.INPUT_RATE));
  const c = await turn({ audio16 });
  report.C = { ...c, audio: undefined, sentSeconds: audio16.length / pcm.INPUT_RATE };
  return report;
}, { PASS, VOICE });

console.log(`Suara perempuan tersedia (${out.voiceScope}): ${out.voices.length}`);
for (const v of out.voices.slice(0, 15)) console.log('   - ' + v);
console.log(`Suara dipakai: ${out.voice}\n`);
const A = out.A; const C = out.C;
ok('G1 Token sementara & sesi tersambung (setupComplete)', A.connectMs !== null && !A.error, `(${A.connectMs} ms, model ${A.model})`);
ok('G2 Audio keluar diterima (PCM 24 kHz)', A.audioSeconds > 2, `(${A.audioSeconds.toFixed(1)} dtk, ${A.chunks} potongan)`);
ok('G3 Transkrip jawaban dari sesi yang sama (Bahasa Indonesia)', /kubus|sisi|enam|6/i.test(A.outText), `\n      "${A.outText.trim().slice(0, 300)}"`);
ok('G4 Jeda teks → suara pertama tercatat', A.firstAudioMs !== null, `(${A.firstAudioMs} ms)`);
ok('G5 Audio masuk: transkrip ucapan pengguna terbaca', /kubus|enam|luas/i.test(C.inText), `("${C.inText.trim().slice(0, 120)}", ${C.sentSeconds.toFixed(1)} dtk dialirkan)`);
ok('G6 Bu Sari menjawab ucapan dengan suara', C.audioSeconds > 1, `(${C.audioSeconds.toFixed(1)} dtk; jeda ±${C.firstAudioMs} ms setelah ucapan selesai)\n      "${C.outText.trim().slice(0, 200)}"`);
ok('G7 Tanpa galat koneksi', !A.error && !C.error, [A.error, C.error, JSON.stringify(A.close || C.close || '')].filter(Boolean).join(' | '));
console.log(`\nEvent sesi A: ${A.events.join(', ')}`);
console.log(`Event sesi C: ${C.events.join(', ')}`);
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
