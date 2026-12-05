// Variabel global untuk uji otomatis lokal SAJA. Aktif hanya bila sessionStorage `kb_lab_debug` = '1'
// (dipasang skrip e2e). Tanpa tanda itu tidak ada transkrip/metrik yang terbuka di `window`.
// Modul ini berada di src/lab/ sehingga tidak pernah masuk build produksi.
export function debugEnabled() {
  try { return sessionStorage.getItem('kb_lab_debug') === '1'; } catch { return false; }
}

export function exposeDebug(name, value) {
  if (typeof window === 'undefined') return;
  if (debugEnabled()) window[name] = value;
  else if (name in window) delete window[name];
}
