// Koneksi Gemini Live memakai SDK resmi @google/genai dengan TOKEN SEMENTARA dari backend lokal.
// Konfigurasi sesi (model, suara, bahasa, instruksi Bu Sari) dikunci di token oleh backend (fieldMask);
// browser hanya mengisi sessionResumption agar sesi bisa disambung ulang (handle berlaku 2 jam).
import { GoogleGenAI, Modality } from '@google/genai';
import { normalizeMessage } from './normalize.js';

/**
 * Membuka satu sesi. Callback: onEvent(event), onClose({code, reason}), onError(message).
 * Mengembalikan { sendAudio(b64), endAudio(), sendText(text), close() }.
 */
export async function openLiveSession({ token, model, handle = null, onEvent, onClose, onError }) {
  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1beta' } });
  let closed = false;
  const session = await ai.live.connect({
    model,
    config: { responseModalities: [Modality.AUDIO], sessionResumption: handle ? { handle } : {} },
    callbacks: {
      onmessage: (msg) => { for (const ev of normalizeMessage(msg)) onEvent?.(ev); },
      onerror: (e) => onError?.(e?.message || 'Koneksi Gemini Live bermasalah.'),
      onclose: (e) => { closed = true; onClose?.({ code: e?.code, reason: e?.reason || '' }); },
    },
  });
  return {
    sendAudio(b64) {
      if (!closed) session.sendRealtimeInput({ audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } });
    },
    endAudio() {
      if (!closed) session.sendRealtimeInput({ audioStreamEnd: true });
    },
    sendText(text) {
      if (!closed) session.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true });
    },
    close() {
      if (closed) return;
      closed = true;
      try { session.close(); } catch { /* sudah tertutup */ }
    },
    get closed() { return closed; },
  };
}
