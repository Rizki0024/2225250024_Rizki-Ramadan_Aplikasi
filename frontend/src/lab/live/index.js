// Gerbang lab Gemini Live AKTIF — hanya dimuat lewat alias '@live-lab' saat `npm run dev:lab`
// (atau `npm run dev` + VITE_LIVE_LAB=1). Khusus pengujian lokal oleh pengembang dewasa. Lihat docs/live-lab.md.
import { lazy } from 'react';
import { installNarrator } from './narrator.js';

export const LIVE_LAB = true;
export const LiveLabPage = lazy(() => import('./LiveLabPage.jsx'));
export const LiveConversation = lazy(() => import('./LiveConversation.jsx'));

// Narasi kelas/video memakai suara Gemini Bu Sari (bisa dimatikan di /lab/live). Tanpa kode akses → suara perangkat.
installNarrator();
