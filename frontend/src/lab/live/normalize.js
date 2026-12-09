// Mengubah pesan server Gemini Live (LiveServerMessage) menjadi daftar event sederhana. Fungsi murni.
// Satu pesan bisa berisi beberapa bagian sekaligus (audio + transkrip), jadi semuanya diproses.

/** @returns {Array<{type: string, [k: string]: any}>} */
export function normalizeMessage(msg) {
  const events = [];
  if (!msg || typeof msg !== 'object') return events;
  if (msg.setupComplete) events.push({ type: 'setup' });
  const va = msg.voiceActivity?.voiceActivityType || msg.voiceActivity?.type;
  if (va === 'ACTIVITY_START') events.push({ type: 'userStart' });
  if (va === 'ACTIVITY_END') events.push({ type: 'userEnd' });
  const sc = msg.serverContent;
  if (sc) {
    if (sc.interrupted) events.push({ type: 'interrupted' });
    if (sc.inputTranscription?.text) events.push({ type: 'inputText', text: sc.inputTranscription.text, finished: !!sc.inputTranscription.finished });
    for (const part of sc.modelTurn?.parts || []) {
      const data = part.inlineData;
      if (data?.data && String(data.mimeType || '').startsWith('audio/')) events.push({ type: 'audio', data: data.data, mimeType: data.mimeType });
    }
    if (sc.outputTranscription?.text) events.push({ type: 'outputText', text: sc.outputTranscription.text, finished: !!sc.outputTranscription.finished });
    if (sc.generationComplete) events.push({ type: 'generationComplete' });
    if (sc.turnComplete) events.push({ type: 'turnComplete', reason: sc.turnCompleteReason || null });
  }
  if (msg.goAway) events.push({ type: 'goAway', timeLeft: msg.goAway.timeLeft || null });
  const sr = msg.sessionResumptionUpdate;
  if (sr && sr.resumable && sr.newHandle) events.push({ type: 'resumption', handle: sr.newHandle });
  if (msg.usageMetadata) events.push({ type: 'usage', usage: msg.usageMetadata });
  return events;
}

/** Gabungkan potongan transkrip menjadi teks yang rapi (spasi tunggal). */
export function appendTranscript(current, piece) {
  const joined = `${current || ''}${piece || ''}`;
  return joined.replace(/\s+/g, ' ').replace(/^\s+/, '');
}
