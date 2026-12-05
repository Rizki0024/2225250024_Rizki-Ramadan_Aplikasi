import { describe, expect, it } from 'vitest';
import { createBargeIn, percentiles } from './bargeIn.js';

// pairs: [mic, out] per 40 ms
const feed = (det, pairs) => pairs.map(([m, s], i) => det.update(m, s, i * 40));
const rep = (n, pair) => Array.from({ length: n }, () => pair);
const speech = (i) => 0.15 + 0.1 * Math.sin(i / 3); // level suara Bu Sari yang naik-turun

describe('pendeteksi menyela di perangkat', () => {
  it('sisa gema pelan tidak memicu', () => {
    expect(feed(createBargeIn(), rep(200, [0.008, 0.2])).some(Boolean)).toBe(false);
  });

  it('gema keras sejak awal (kopling tinggi) tidak memicu', () => {
    const pairs = Array.from({ length: 300 }, (_, i) => { const s = speech(i); return [0.25 * s, s]; });
    const det = createBargeIn();
    expect(feed(det, pairs).some(Boolean)).toBe(false);
    expect(det.coupling).toBeGreaterThan(0.2);
  });

  it('suara pengguna jelas di atas gema, bertahan ≥ 280 ms → memicu sekali', () => {
    const echo = Array.from({ length: 60 }, (_, i) => { const s = speech(i); return [0.05 * s, s]; });
    const talk = Array.from({ length: 15 }, (_, i) => { const s = speech(60 + i); return [0.08, s]; });
    const res = feed(createBargeIn(), [...echo, ...talk]);
    expect(res.filter(Boolean)).toHaveLength(1);
    expect(res.indexOf(true)).toBeGreaterThanOrEqual(60 + 7);
  });

  it('bunyi sesaat (< 280 ms) tidak memicu', () => {
    const res = feed(createBargeIn(), [...rep(50, [0.006, 0.2]), ...rep(3, [0.08, 0.2]), ...rep(20, [0.006, 0.2])]);
    expect(res.some(Boolean)).toBe(false);
  });

  it('tidak memicu selama masa belajar awal giliran', () => {
    const res = feed(createBargeIn(), rep(14, [0.1, 0.2])); // 560 ms < 600 ms
    expect(res.some(Boolean)).toBe(false);
  });

  it('reset memungkinkan deteksi lagi di giliran berikutnya', () => {
    const det = createBargeIn();
    feed(det, [...rep(30, [0.006, 0.2]), ...rep(10, [0.08, 0.2])]);
    det.reset();
    expect(feed(det, [...rep(30, [0.006, 0.2]), ...rep(10, [0.08, 0.2])]).some(Boolean)).toBe(true);
  });

  it('persentil', () => {
    expect(percentiles([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual({ p50: 6, p90: 10, p99: 10, max: 10 });
    expect(percentiles([])).toEqual({});
  });
});
