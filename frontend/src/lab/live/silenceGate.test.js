import { describe, expect, it } from 'vitest';
import { createSilenceGate } from './silenceGate.js';

// levels per potongan 40 ms → kumpulkan potongan yang dikirim & berapa kali stream ditutup
function run(levels, opts) {
  const g = createSilenceGate(opts);
  const sent = []; let ends = 0;
  levels.forEach((lv, i) => {
    const r = g.push(i, lv, i * 40);
    sent.push(...r.send);
    if (r.endStream) ends += 1;
  });
  return { sent, ends, g };
}

describe('gerbang hening', () => {
  it('hening total → tidak ada yang dikirim', () => {
    expect(run(Array(100).fill(0)).sent).toEqual([]);
  });

  it('ucapan: pra-ucapan 320 ms ikut terkirim (awal tidak terpotong), lalu semua potongan ucapan', () => {
    const levels = [...Array(30).fill(0), ...Array(25).fill(0.1), ...Array(60).fill(0)];
    const { sent, ends } = run(levels);
    expect(sent[0]).toBe(30 - 8); // 8 potongan sebelum suara pertama
    expect(sent).toContain(30);
    for (let i = 30; i < 55; i += 1) expect(sent).toContain(i);
    expect(ends).toBe(1);
  });

  it('jeda pendek antarkata (< 1,2 dtk) tidak menutup gerbang', () => {
    const levels = [...Array(10).fill(0.1), ...Array(20).fill(0), ...Array(10).fill(0.1), ...Array(50).fill(0)];
    const { sent, ends } = run(levels);
    for (let i = 0; i < 40; i += 1) expect(sent).toContain(i); // termasuk 800 ms jeda
    expect(ends).toBe(1);
  });

  it('jeda tutup: masih mengirim ±1,2 dtk setelah suara terakhir, lalu berhenti', () => {
    const { sent } = run([...Array(10).fill(0.1), ...Array(100).fill(0)]);
    const last = Math.max(...sent);
    expect(last).toBeGreaterThanOrEqual(9 + 29); // 30 potongan × 40 ms = 1,2 dtk
    expect(last).toBeLessThanOrEqual(9 + 31);
  });

  it('bising tetap (lantai naik) tidak membuka gerbang terus-menerus; suara jauh di atas bising tetap terdeteksi', () => {
    const noise = Array(200).fill(0).map((_, i) => 0.015 + 0.003 * Math.sin(i));
    const { sent: s1 } = run(noise);
    expect(s1.length).toBeLessThan(60); // hanya sesaat di awal sebelum lantai menyesuaikan
    const { sent: s2 } = run([...noise, ...Array(10).fill(0.15)]);
    expect(s2).toContain(205);
  });
});
