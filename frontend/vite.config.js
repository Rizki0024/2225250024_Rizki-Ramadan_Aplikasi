import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const SRC = fileURLToPath(new URL('./src', import.meta.url));
const LAB_DIR = /[\\/]src[\\/]lab[\\/]/;
const LAB_PKG = /[\\/]node_modules[\\/]@google[\\/]genai[\\/]|^@google\/genai/;

/**
 * Pagar lab Gemini Live (docs/live-lab.md): kode src/lab/ & @google/genai TIDAK BOLEH masuk build produksi.
 * Build selalu memakai modul gerbang nonaktif; bila ada modul lab yang tetap ter-resolve, build digagalkan.
 */
function liveLabBuildGuard() {
  return {
    name: 'live-lab-build-guard',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (LAB_PKG.test(source)) this.error(`[live-lab] "${source}" tidak boleh masuk build produksi (diimpor dari ${importer}).`);
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && (LAB_DIR.test(resolved.id) || LAB_PKG.test(resolved.id))) {
        this.error(`[live-lab] Modul lab "${resolved.id}" tidak boleh masuk build produksi (diimpor dari ${importer}).`);
      }
      return resolved;
    },
  };
}

/**
 * Staging = Vercel Preview: frontend memanggil backend Preview pada BRANCH YANG SAMA (proyek kubus-balok-api),
 * bukan backend produksi. Alamat diturunkan dari variabel sistem Vercel saat build. Produksi tidak berubah.
 */
export function previewApiUrl(e = process.env) {
  if (e.VERCEL_ENV !== 'preview') return null;
  if (e.VERCEL_BRANCH_URL) return `https://${e.VERCEL_BRANCH_URL.replace(/^belajar-kubus-balok-/, 'kubus-balok-api-')}`;
  if (e.VERCEL_GIT_COMMIT_REF) {
    const branch = e.VERCEL_GIT_COMMIT_REF.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return `https://kubus-balok-api-git-${branch}-rizki-ae58.vercel.app`;
  }
  return 'https://staging-backend-tidak-diketahui.invalid'; // gagal aman: jangan pernah jatuh ke backend produksi
}

export default defineConfig(({ command, mode }) => {
  const stagingApi = previewApiUrl();
  if (stagingApi) process.env.VITE_API_URL = stagingApi;
  const env = loadEnv(mode, process.cwd(), '');
  // Lab hanya di server dev: `npm run dev:lab` (mode "lab", lintas shell) atau `npm run dev` + VITE_LIVE_LAB=1.
  // Build/preview/tes selalu memakai gerbang nonaktif.
  const lab = command === 'serve' && (mode === 'lab' || (mode === 'development' && env.VITE_LIVE_LAB === '1'));
  return {
    plugins: [react(), liveLabBuildGuard()],
    resolve: {
      alias: {
        '@live-lab': lab ? `${SRC}/lab/live/index.js` : `${SRC}/lab-gate/disabled.js`,
      },
    },
    // Mode lab: hanya bisa dibuka dari komputer ini (127.0.0.1, bukan jaringan lokal). HP dihubungkan lewat
    // `adb reverse` yang meneruskan ke 127.0.0.1 (lihat scripts/android-lab.ps1).
    server: { port: 5173, host: lab ? '127.0.0.1' : true },
    // Three.js (±1 MB) dimuat lazy hanya saat gambar 3D dibuka, jadi batas peringatan dinaikkan.
    build: { chunkSizeWarningLimit: 1300 },
    test: { environment: 'node' },
  };
});
