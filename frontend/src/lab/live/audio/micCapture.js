// Mikrofon → PCM16 16 kHz base64 (untuk Gemini Live). Audio hanya diteruskan, tidak pernah disimpan.
import { downsample, floatTo16BitPCM, INPUT_RATE, pcm16ToBase64, rms } from './pcm.js';

export const MIC_ERRORS = {
  NotAllowedError: 'Izin mikrofon ditolak. Izinkan mikrofon untuk localhost di pengaturan browser.',
  SecurityError: 'Mikrofon hanya bisa dipakai di https atau localhost.',
  NotFoundError: 'Mikrofon tidak ditemukan.',
  NotReadableError: 'Mikrofon sedang dipakai aplikasi lain.',
  NotSupportedError: 'Browser ini tidak mendukung akses mikrofon dalam mode ini.',
};

export function micErrorMessage(err) {
  return MIC_ERRORS[err?.name] || `Mikrofon gagal dibuka (${err?.name || err?.message || 'tidak diketahui'}).`;
}

/**
 * Membuka mikrofon. Mengembalikan { stop(), setMuted(bool), sampleRate, settings }.
 * onChunk(base64, { level, bytes }) dipanggil tiap ±40 ms bila tidak dibisukan.
 */
export async function startMic({ onChunk, onLevel, echoCancellation = true } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('getUserMedia tidak tersedia'), { name: 'SecurityError' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation, noiseSuppression: echoCancellation, autoGainControl: true },
  });
  const ctx = new AudioContext();
  let node;
  try {
    await ctx.audioWorklet.addModule(new URL('./recorder-worklet.js', import.meta.url));
    node = new AudioWorkletNode(ctx, 'kb-recorder');
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    await ctx.close();
    throw err;
  }
  const source = ctx.createMediaStreamSource(stream);
  const sink = ctx.createGain();
  sink.gain.value = 0; // worklet perlu tersambung ke tujuan agar berjalan; tanpa bunyi balik
  source.connect(node);
  node.connect(sink).connect(ctx.destination);

  let muted = false;
  node.port.onmessage = (e) => {
    const level = rms(e.data);
    onLevel?.(muted ? 0 : level);
    if (muted) return;
    const pcm = floatTo16BitPCM(downsample(e.data, ctx.sampleRate, INPUT_RATE));
    onChunk?.(pcm16ToBase64(pcm), { level, bytes: pcm.byteLength });
  };

  const track = stream.getAudioTracks()[0];
  let stopped = false;
  return {
    sampleRate: ctx.sampleRate,
    settings: track?.getSettings?.() || {},
    setMuted(v) { muted = !!v; },
    get muted() { return muted; },
    async stop() {
      if (stopped) return;
      stopped = true;
      node.port.onmessage = null;
      try { source.disconnect(); node.disconnect(); sink.disconnect(); } catch { /* sudah terputus */ }
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close().catch(() => {});
    },
  };
}
