// Klien endpoint lab backend lokal (/api/lab/live/*). Kode akses lab dikirim di body, bukan kunci Gemini.
import { API_URL } from '../../services/api.js';

async function post(path, body) {
  let res;
  try {
    res = await fetch(`${API_URL}/api/lab/live${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Backend lokal tidak dapat dihubungi. Jalankan backend dengan LIVE_LAB_ENABLED=1 (lihat docs/live-lab.md).');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 404) throw new Error('Lab Gemini Live tidak aktif di backend. Periksa syarat di docs/live-lab.md (log backend menyebut alasannya).');
  if (!res.ok) throw new Error(data.detail || `Gagal (HTTP ${res.status}).`);
  return data;
}

export const labApi = {
  ttsStatus: (passcode) => post('/tts/status', { passcode }),
  ttsPrefetch: (passcode) => post('/tts/prefetch', { passcode }),
  status: (passcode) => post('/status', { passcode }),
  voices: (passcode) => post('/voices', { passcode }),
  /** voice kosong → backend memakai LIVE_VOICE. lesson = { slug, segmentId } untuk konteks pelajaran yang dibuka. */
  token: (passcode, voice, lesson) => post('/token', {
    passcode, voice: voice || undefined, lesson_slug: lesson?.slug, segment_id: lesson?.segmentId,
  }),
};
