// Pemutar PCM16 24 kHz dari Gemini Live: antrean mulus, flush instan saat disela/stop, dan level suara (RMS)
// dari audio asli untuk gerak bibir. Audio tidak disimpan.
import { base64ToPcm16, int16ToFloat32, OUTPUT_RATE, rms } from './pcm.js';

// volume: penguat (1 = asli). Pembatas (DynamicsCompressor) mencegah suara pecah saat dikuatkan — perlu di HP
// Android, karena saat mikrofon + peredam gema aktif suara diputar lewat jalur volume panggilan yang lebih pelan.
export function createPlayer({ onLevel, onPlaying, onIdle, volume = 1 } = {}) {
  const ctx = new AudioContext({ sampleRate: OUTPUT_RATE });
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  gain.connect(limiter).connect(analyser).connect(ctx.destination);

  const sources = new Set();
  let nextTime = 0;
  let playing = false;
  let raf = 0;
  const frame = new Float32Array(analyser.fftSize);

  const setPlaying = (v) => {
    if (playing === v) return;
    playing = v;
    if (v) { onPlaying?.(); tick(); } else { cancelAnimationFrame(raf); onLevel?.(0); onIdle?.(); }
  };

  function tick() {
    analyser.getFloatTimeDomainData(frame);
    onLevel?.(rms(frame));
    raf = requestAnimationFrame(tick);
  }

  return {
    context: ctx,
    get playing() { return playing; },
    /** Antre satu potongan audio base64; mengembalikan durasi (detik). */
    enqueue(b64) {
      return this.enqueuePcm(base64ToPcm16(b64));
    },
    /** Antre audio PCM16 (Int16Array, 24 kHz mono); mengembalikan durasi (detik). */
    enqueuePcm(int16) {
      if (ctx.state === 'suspended') ctx.resume();
      const samples = int16ToFloat32(int16);
      if (!samples.length) return 0;
      const buffer = ctx.createBuffer(1, samples.length, OUTPUT_RATE);
      buffer.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain);
      const start = Math.max(ctx.currentTime + 0.02, nextTime);
      src.start(start);
      nextTime = start + buffer.duration;
      sources.add(src);
      src.onended = () => {
        sources.delete(src);
        if (sources.size === 0) setPlaying(false);
      };
      setPlaying(true);
      return buffer.duration;
    },
    /** Hentikan & buang semua audio yang sudah diantre (disela / tombol Stop). */
    flush() {
      for (const src of sources) {
        src.onended = null;
        try { src.stop(); } catch { /* belum mulai */ }
        src.disconnect();
      }
      sources.clear();
      nextTime = 0;
      setPlaying(false);
    },
    async resume() { if (ctx.state === 'suspended') await ctx.resume(); },
    setVolume(v) { gain.gain.setTargetAtTime(Math.max(0.5, Math.min(3, Number(v) || 1)), ctx.currentTime, 0.05); },
    async close() {
      this.flush();
      await ctx.close().catch(() => {});
    },
  };
}
