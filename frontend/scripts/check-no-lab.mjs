// Pemindai build produksi: gagal (exit 1) bila ada jejak lab Gemini Live di dist/.
// Dijalankan otomatis setelah `npm run build` (postbuild), termasuk saat deploy Vercel.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const MARKERS = [
  'generativelanguage.googleapis.com', 'BidiGenerateContent', 'gemini-4-live', '@google/genai',
  'auth_tokens/', '/api/lab/live', 'kb-recorder', 'Lab Gemini Live', 'LIVE_LAB', 'live_lab',
  'Mode Live (lab)', 'live-toggle', 'kb_lab_passcode', 'sessionResumption',
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let files;
try {
  files = walk(DIST).filter((f) => /\.(js|mjs|css|html|json|map|txt)$/.test(f));
} catch {
  console.error('[check-no-lab] Folder dist/ tidak ditemukan. Jalankan `vite build` dulu.');
  process.exit(1);
}

const hits = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const m of MARKERS) if (text.includes(m)) hits.push(`${relative(DIST, f)} → "${m}"`);
}

if (hits.length) {
  console.error('[check-no-lab] GAGAL: jejak lab Gemini Live ditemukan di build produksi:');
  for (const h of hits) console.error('  - ' + h);
  process.exit(1);
}
console.log(`[check-no-lab] Lulus: ${files.length} file di dist/ bersih dari kode lab Gemini Live (${MARKERS.length} penanda diperiksa).`);
