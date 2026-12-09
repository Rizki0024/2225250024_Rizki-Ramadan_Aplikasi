// Pendeteksi "menyela" di perangkat (fungsi murni). Dipakai karena di sebagian HP peredam gema bawaan meredam suara
// pengguna selama speaker memutar suara Bu Sari, sehingga VAD server tidak mendeteksi penyelaan.
// Masukan per potongan ±40 ms selama Bu Sari berbicara: level RMS mikrofon (setelah peredam gema) dan level RMS
// suara Bu Sari yang sedang diputar. Perkiraan gema = koefisien kopling × level speaker (dipelajari otomatis) atau
// lantai bising, mana yang lebih besar. Memicu bila mikrofon jauh di atas perkiraan itu cukup lama.

export const BARGE_DEFAULTS = {
  minLevel: 0.02, // RMS minimum suara pengguna
  ratio: 3, // harus ≥ ratio × perkiraan gema/bising
  holdMs: 280, // bertahan sekian lama (± 7 potongan) agar bunyi sesaat tidak memicu
  warmupMs: 600, // awal tiap giliran Bu Sari: hanya belajar, tidak memicu
  floorInit: 0.006,
  floorUp: 0.02,
  floorDown: 0.2,
  couplingInit: 0.2,
  couplingRate: 0.05,
};

export function createBargeIn(options = {}) {
  const o = { ...BARGE_DEFAULTS, ...options };
  let floor = o.floorInit;
  let coupling = o.couplingInit;
  let start = null;
  let aboveSince = null;
  let fired = false;
  return {
    /** Panggil saat Bu Sari mulai berbicara (giliran baru). */
    reset() { start = null; aboveSince = null; fired = false; },
    get floor() { return floor; },
    get coupling() { return coupling; },
    /** Perkiraan gema untuk level speaker tertentu. */
    expected(out) { return Math.max(floor, coupling * (Number(out) || 0)); },
    /** mic, out: RMS; t: ms. Mengembalikan true SEKALI per giliran saat penyelaan terdeteksi. */
    update(mic, out, t) {
      const m = Number(mic) || 0;
      const s = Number(out) || 0;
      if (start === null) start = t;
      const learning = t - start < o.warmupMs;
      const loud = !learning && m >= o.minLevel && m >= o.ratio * this.expected(s);
      if (!loud) {
        floor = Math.max(0.001, floor + (m - floor) * (m < floor ? o.floorDown : o.floorUp));
        if (s > 0.02) coupling += (m / s - coupling) * o.couplingRate;
        aboveSince = null;
        return false;
      }
      if (aboveSince === null) aboveSince = t;
      if (!fired && t - aboveSince >= o.holdMs) { fired = true; return true; }
      return false;
    },
  };
}

/** Ringkas daftar angka (untuk laporan uji). */
export function percentiles(values, ps = [50, 90, 99]) {
  if (!values.length) return {};
  const v = [...values].sort((a, b) => a - b);
  const out = {};
  for (const p of ps) out[`p${p}`] = v[Math.min(v.length - 1, Math.floor((p / 100) * v.length))];
  out.max = v[v.length - 1];
  return out;
}
