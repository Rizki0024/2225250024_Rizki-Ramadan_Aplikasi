// Fungsi murni pengolahan audio PCM untuk Gemini Live.
// Masuk: PCM 16-bit little-endian 16 kHz. Keluar dari Gemini: PCM 16-bit little-endian 24 kHz.

export const INPUT_RATE = 16000;
export const OUTPUT_RATE = 24000;

/** Turunkan laju sampel (rata-rata per jendela) — cukup untuk ucapan, tanpa aliasing berat. */
export function downsample(input, fromRate, toRate = INPUT_RATE) {
  if (toRate >= fromRate) return Float32Array.from(input);
  const ratio = fromRate / toRate;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

export function floatTo16BitPCM(input) {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function int16ToFloat32(input) {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = input[i] / 0x8000;
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return btoa(bin);
}

/** Int16Array → base64 (little-endian, sesuai urutan byte platform web). */
export function pcm16ToBase64(int16) {
  return bytesToBase64(new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength));
}

/** base64 PCM16 LE → Int16Array. Byte ganjil terakhir (bila ada) diabaikan. */
export function base64ToPcm16(b64) {
  const bin = atob(b64);
  const n = bin.length - (bin.length % 2);
  const out = new Int16Array(n / 2);
  for (let i = 0; i < n; i += 2) {
    const v = bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8);
    out[i / 2] = v >= 0x8000 ? v - 0x10000 : v;
  }
  return out;
}

/** Kekuatan sinyal (RMS) 0..1 — untuk indikator mikrofon & gerak bibir. */
export function rms(samples) {
  if (!samples || samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/** Durasi (detik) potongan PCM16 dengan laju tertentu. */
export function durationSeconds(sampleCount, rate) {
  return sampleCount / rate;
}
