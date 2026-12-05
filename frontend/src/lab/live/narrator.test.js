import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Pemutar tiruan: mencatat antrean & memanggil onIdle saat flush/selesai (seperti pemutar asli).
const fakePlayer = { queued: 0, playing: false, opts: null };
vi.mock('./audio/pcmPlayer.js', () => ({
  createPlayer: (opts) => {
    fakePlayer.opts = opts;
    return {
      resume: async () => {},
      setVolume: () => {},
      enqueuePcm: (pcm) => { fakePlayer.queued += 1; fakePlayer.playing = true; return pcm.length / 24000; },
      flush: () => { if (fakePlayer.playing) { fakePlayer.playing = false; opts.onIdle?.(); } },
    };
  },
}));
const engineRef = { engine: null };
vi.mock('../../features/voice/speech.js', () => ({ setSpeechEngine: (e) => { engineRef.engine = e; } }));
vi.mock('../../services/api.js', () => ({ API_URL: 'http://localhost:8000' }));

const store = new Map();
const events = [];
beforeEach(() => {
  store.clear(); events.length = 0; fakePlayer.queued = 0; fakePlayer.playing = false;
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  globalThis.window = { dispatchEvent: (e) => events.push(e.detail.type), __narrator: null };
  globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init.detail; } };
  globalThis.fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Int16Array(2400).buffer }));
});
afterEach(() => { vi.resetModules(); });

const load = async () => {
  const mod = await import('./narrator.js');
  mod.installNarrator();
  return mod;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('mesin narasi lab', () => {
  it('aktif hanya bila ada kode akses dan tidak dimatikan; teks terlalu panjang → suara perangkat', async () => {
    const { narratorEngine } = await load();
    expect(engineRef.engine).toBe(narratorEngine);
    expect(narratorEngine.canSpeak('Halo')).toBe(false);
    store.set('kb_lab_passcode', 'kode-lab-rahasia');
    expect(narratorEngine.canSpeak('Halo')).toBe(true);
    expect(narratorEngine.canSpeak('x'.repeat(801))).toBe(false);
    store.set('kb_lab_narration', '0');
    expect(narratorEngine.canSpeak('Halo')).toBe(false);
  });

  it('memutar audio, memanggil onStart, selesai saat audio habis → "end"', async () => {
    store.set('kb_lab_passcode', 'kode-lab-rahasia');
    const { narratorEngine } = await load();
    const onStart = vi.fn();
    const s = narratorEngine.speak('Kubus memiliki 6 sisi.', { onStart });
    await tick(); await tick();
    expect(onStart).toHaveBeenCalledWith('voice');
    expect(fakePlayer.queued).toBe(1);
    expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body)).toEqual({ passcode: 'kode-lab-rahasia', text: 'Kubus memiliki 6 sisi.' });
    fakePlayer.playing = false; fakePlayer.opts.onIdle();
    await expect(s.done).resolves.toBe('end');
    expect(events).toContain('start');
    expect(events.at(-1)).toBe('end');
  });

  it('dibatalkan saat diputar → "cancel" (bukan "end"), dan tidak menutup kalimat berikutnya', async () => {
    store.set('kb_lab_passcode', 'kode-lab-rahasia');
    const { narratorEngine } = await load();
    const a = narratorEngine.speak('Kalimat satu.');
    await tick(); await tick();
    const b = narratorEngine.speak('Kalimat dua.'); // speak baru membatalkan yang lama (flush → onIdle)
    await expect(a.done).resolves.toBe('cancel');
    await tick(); await tick();
    let bDone = null;
    b.done.then((w) => { bDone = w; });
    await tick();
    expect(bDone).toBe(null); // kalimat dua masih berjalan
    b.cancel();
    await expect(b.done).resolves.toBe('cancel');
  });

  it('backend gagal → kembali ke suara perangkat (fallback) dan dicatat', async () => {
    store.set('kb_lab_passcode', 'kode-lab-rahasia');
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ detail: 'kuota habis' }) }));
    const { narratorEngine, narratorStatus } = await load();
    const fallback = vi.fn(() => ({ done: Promise.resolve('end'), cancel() {} }));
    const s = narratorEngine.speak('Halo.', { fallback });
    await expect(s.done).resolves.toBe('end');
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(narratorStatus.fallbacks).toBe(1);
    expect(narratorStatus.lastError).toBe('kuota habis');
  });
});
