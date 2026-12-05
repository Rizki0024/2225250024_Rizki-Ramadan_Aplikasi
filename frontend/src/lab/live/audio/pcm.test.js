import { describe, expect, it } from 'vitest';
import { base64ToPcm16, downsample, floatTo16BitPCM, int16ToFloat32, pcm16ToBase64, rms } from './pcm.js';

describe('pcm', () => {
  it('downsample 48 kHz → 16 kHz memakai rata-rata per 3 sampel', () => {
    const input = Float32Array.from([0, 0.3, 0.6, 1, 1, 1, -1, -1, -1]);
    expect(Array.from(downsample(input, 48000, 16000)).map((v) => +v.toFixed(3))).toEqual([0.3, 1, -1]);
    expect(downsample(input, 16000, 16000)).toHaveLength(9);
  });

  it('float ↔ int16 dijepit dan bolak-balik', () => {
    const pcm = floatTo16BitPCM(Float32Array.from([-2, -1, 0, 0.5, 1, 2]));
    expect(Array.from(pcm)).toEqual([-32768, -32768, 0, 16383, 32767, 32767]);
    expect(int16ToFloat32(Int16Array.from([-32768, 0, 16384]))[2]).toBeCloseTo(0.5, 3);
  });

  it('base64 little-endian bolak-balik, termasuk nilai negatif', () => {
    const pcm = Int16Array.from([0, 1, -1, 256, -32768, 32767]);
    const b64 = pcm16ToBase64(pcm);
    expect(b64).toBe('AAABAP//AAEAgP9/');
    expect(Array.from(base64ToPcm16(b64))).toEqual(Array.from(pcm));
  });

  it('rms', () => {
    expect(rms(Float32Array.from([]))).toBe(0);
    expect(rms(Float32Array.from([0.5, -0.5]))).toBeCloseTo(0.5);
  });
});
