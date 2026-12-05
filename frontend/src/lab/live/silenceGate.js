// Gerbang hening (fungsi murni): hemat data dengan tidak mengirim audio mikrofon saat jelas hening.
// - Pra-ucapan (preroll): potongan terakhir sebelum suara terdeteksi ikut dikirim → awal ucapan tidak terpotong.
// - Jeda tutup (hangover): tetap mengirim sekian lama setelah suara terakhir → akhir/jeda kata tidak terpotong.
// - Saat gerbang menutup → endStream (klien mengirim audioStreamEnd, sesuai dokumentasi Live API).
// - Ambang = max(minLevel, ratio × lantai bising); lantai = persentil ke-20 level 5 dtk terakhir
//   (bising tetap → lantai naik; ucapan selalu berjeda → lantai tetap rendah, ucapan panjang tidak terpotong).

export const GATE_DEFAULTS = {
  minLevel: 0.012, // RMS minimum dianggap suara
  ratio: 2.5, // ≥ ratio × lantai bising
  prerollChunks: 8, // 8 × 40 ms = 320 ms
  hangoverMs: 1200,
  floorWindow: 125, // 125 × 40 ms = 5 dtk
  floorPercentile: 0.2,
};

export function createSilenceGate(options = {}) {
  const o = { ...GATE_DEFAULTS, ...options };
  let open = false;
  let lastLoud = -Infinity;
  let floor = 0;
  const preroll = [];
  const history = [];
  return {
    get open() { return open; },
    get floor() { return floor; },
    /** chunk: data audio (apa pun); level: RMS; t: ms. → { send: chunk[], endStream: bool } */
    push(chunk, level, t) {
      const lv = Number(level) || 0;
      // Lantai dari riwayat SEBELUM potongan ini; baru dipakai setelah ±0,4 dtk riwayat.
      if (history.length >= 10) {
        const sorted = [...history].sort((a, b) => a - b);
        floor = sorted[Math.floor(o.floorPercentile * (sorted.length - 1))];
      }
      history.push(lv);
      if (history.length > o.floorWindow) history.shift();
      const loud = lv >= Math.max(o.minLevel, o.ratio * floor);
      if (loud) lastLoud = t;
      if (!open && loud) {
        open = true;
        const send = [...preroll, chunk];
        preroll.length = 0;
        return { send, endStream: false };
      }
      if (open) {
        if (t - lastLoud > o.hangoverMs) {
          open = false;
          preroll.length = 0;
          preroll.push(chunk);
          return { send: [], endStream: true };
        }
        return { send: [chunk], endStream: false };
      }
      preroll.push(chunk);
      if (preroll.length > o.prerollChunks) preroll.shift();
      return { send: [], endStream: false };
    },
    reset() { open = false; lastLoud = -Infinity; preroll.length = 0; },
  };
}
