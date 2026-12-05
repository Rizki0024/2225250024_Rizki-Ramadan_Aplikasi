// Mesin narasi lab: semua speak() aplikasi (kelas, video, cek pemahaman, tanya-jawab mode biasa) dibacakan dengan
// suara Gemini Bu Sari (sama dengan mode Live) lewat backend lab /api/lab/live/tts (dengan cache).
// Gerak bibir dari audio asli (event kb:speech "level"). Gagal → otomatis kembali ke suara perangkat.
// Hanya dipasang saat `npm run dev:lab` (lewat gerbang src/lab/live/index.js). Audio tidak disimpan di browser.
import { setSpeechEngine } from '../../features/voice/speech.js';
import { API_URL } from '../../services/api.js';
import { createPlayer } from './audio/pcmPlayer.js';
import { exposeDebug } from './debug.js';

const PASS_KEY = 'kb_lab_passcode';
const ON_KEY = 'kb_lab_narration';
const VOL_KEY = 'kb_lab_volume';
const MAX_CHARS = 800;
const read = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const emit = (type, level = 0) => window.dispatchEvent(new CustomEvent('kb:speech', { detail: { type, level } }));

export const narratorStatus = { spoken: 0, fromNetworkMs: [], fallbacks: 0, lastError: '' };
const memory = new Map(); // teks → Int16Array (cache kecil di memori)
let player = null;
let current = null;

export const narrationEnabled = () => read(ON_KEY) !== '0' && !!read(PASS_KEY);

async function fetchPcm(text, signal) {
  if (memory.has(text)) return memory.get(text);
  const t0 = performance.now();
  const res = await fetch(`${API_URL}/api/lab/live/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ passcode: read(PASS_KEY), text }),
  });
  if (!res.ok) {
    const detail = await res.json().then((d) => d.detail).catch(() => '');
    throw new Error(detail || `Narasi gagal (HTTP ${res.status}).`);
  }
  const buf = await res.arrayBuffer();
  const pcm = new Int16Array(buf.slice(0, buf.byteLength - (buf.byteLength % 2)));
  narratorStatus.fromNetworkMs.push(Math.round(performance.now() - t0));
  if (narratorStatus.fromNetworkMs.length > 50) narratorStatus.fromNetworkMs.shift();
  memory.set(text, pcm);
  if (memory.size > 40) memory.delete(memory.keys().next().value);
  return pcm;
}

function ensurePlayer() {
  if (!player) {
    player = createPlayer({
      volume: Number(read(VOL_KEY)) || 2,
      onLevel: (v) => { if (current) emit('level', v); },
      onIdle: () => current?.ended(),
    });
  }
  return player;
}

export const narratorEngine = {
  canSpeak(text) {
    const t = String(text || '').trim();
    return narrationEnabled() && t.length > 0 && t.length <= MAX_CHARS;
  },
  unlock() { try { ensurePlayer().resume(); } catch { /* abaikan */ } },
  stop() { current?.cancel(); },
  speak(text, { onStart, fallback } = {}) {
    current?.cancel();
    let settle;
    const done = new Promise((res) => { settle = res; });
    let finished = false;
    let inner = null;
    const ctrl = new AbortController();
    const finish = (why) => {
      if (finished) return;
      finished = true;
      if (current === handle) current = null; // sebelum flush: onIdle tidak boleh menutup giliran berikutnya
      emit('level', 0);
      emit('end');
      settle(why);
    };
    const handle = {
      cancel() {
        if (finished) return;
        ctrl.abort();
        if (inner) { inner.cancel(); return; }
        finish('cancel'); // tandai batal DULU, baru hentikan audio (agar tidak dianggap "selesai")
        player?.flush();
      },
      ended() { finish('end'); },
    };
    current = handle;
    (async () => {
      try {
        const pcm = await fetchPcm(String(text).trim(), ctrl.signal);
        if (finished) return;
        const p = ensurePlayer();
        await p.resume();
        p.setVolume(Number(read(VOL_KEY)) || 2);
        if (finished) return;
        emit('start');
        onStart?.('voice');
        const dur = p.enqueuePcm(pcm);
        narratorStatus.spoken += 1;
        if (!dur) finish('end');
      } catch (e) {
        if (finished || e?.name === 'AbortError') return;
        narratorStatus.fallbacks += 1;
        narratorStatus.lastError = String(e?.message || e);
        if (current === handle) current = null;
        inner = fallback?.(); // suara perangkat
        if (!inner) { finish('end'); return; }
        inner.done.then((why) => { finished = true; settle(why); });
      }
    })();
    return { done, cancel: () => handle.cancel() };
  },
};

export function installNarrator() {
  setSpeechEngine(narratorEngine);
  exposeDebug('__narrator', narratorStatus);
}
