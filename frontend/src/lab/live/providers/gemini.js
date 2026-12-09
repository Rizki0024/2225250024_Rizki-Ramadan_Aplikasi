// Adaptor penyedia percakapan suara: Gemini Live (lab lokal). Satu-satunya modul percakapan yang tahu soal Gemini.
// Kontrak netral yang dipakai useLiveConversation (penyedia lain cukup memenuhi kontrak yang sama):
//   getCredential({ passcode, lesson })  → { token, model, expiresAt }
//   openSession({ credential, handle, onEvent, onClose, onError })
//     → { sendAudio(base64Pcm16k), endAudio(), sendText(text), close() }
//   onEvent menerima event netral (normalize.js): setup, userStart, userEnd, inputText, audio (PCM16 24 kHz base64),
//   outputText, interrupted, turnComplete, goAway, resumption, usage.
import { labApi } from '../labApi.js';
import { openLiveSession } from '../liveSession.js';

export const geminiLiveProvider = {
  name: 'gemini-live',
  async getCredential({ passcode, lesson }) {
    const t = await labApi.token(passcode, undefined, lesson);
    return { token: t.token, model: t.model, expiresAt: t.expires_at, voice: t.voice };
  },
  openSession({ credential, handle, onEvent, onClose, onError }) {
    return openLiveSession({ token: credential.token, model: credential.model, handle, onEvent, onClose, onError });
  },
};
