// Status & transkrip percakapan Live Bu Sari — fungsi murni (reducer), mudah diuji.
// Transkrip hanya berasal dari event server (inputTranscription/outputTranscription); tidak ada teks yang dikarang.

export const initialConversation = {
  status: 'idle', // idle | connecting | ready | listening | thinking | speaking | reconnecting | ended | error
  connected: false,
  micOn: false,
  muted: false,
  suppress: false, // setelah tombol Stop: sisa audio/teks giliran itu diabaikan sampai giliran selesai
  turns: [], // { id, role: 'user'|'teacher', text, final, interrupted?, stopped?, at }
  error: '',
  notice: '',
  nextId: 1,
};

const restStatus = (s) => (s.connected ? (s.micOn && !s.muted ? 'listening' : 'ready') : s.status);

function lastOpen(turns, role) {
  const t = turns[turns.length - 1];
  return t && t.role === role && !t.final ? t : null;
}

function appendText(s, role, text, at) {
  const open = lastOpen(s.turns, role);
  if (open) {
    const merged = `${open.text}${text}`.replace(/\s+/g, ' ').replace(/^\s+/, '');
    return { ...s, turns: s.turns.map((t) => (t === open ? { ...t, text: merged } : t)) };
  }
  // giliran peran lain yang masih terbuka ditutup dulu
  const turns = s.turns.map((t) => (t.final ? t : { ...t, final: true }));
  return { ...s, turns: [...turns, { id: s.nextId, role, text: text.replace(/^\s+/, ''), final: false, at }], nextId: s.nextId + 1 };
}

function closeTeacher(s, flags = {}) {
  const open = lastOpen(s.turns, 'teacher');
  if (!open) return s;
  return { ...s, turns: s.turns.map((t) => (t === open ? { ...t, ...flags, final: true } : t)) };
}

/** Tandai jawaban guru terakhir sebagai disela. Dipakai juga bila teksnya sudah final tetapi audionya masih
 *  diputar (Gemini menyelesaikan teks lebih dulu daripada pemutaran). */
function markTeacherInterrupted(s, flag = 'interrupted') {
  const idx = s.turns.map((t) => t.role).lastIndexOf('teacher');
  if (idx < 0 || s.turns[idx].interrupted || s.turns[idx].stopped) return s;
  return { ...s, turns: s.turns.map((t, i) => (i === idx ? { ...t, [flag]: true, final: true } : t)) };
}

function closeUser(s) {
  const open = lastOpen(s.turns, 'user');
  if (!open) return s;
  return { ...s, turns: s.turns.map((t) => (t === open ? { ...t, final: true } : t)) };
}

export function conversationReducer(s, a) {
  const at = a.at ?? Date.now();
  switch (a.type) {
    case 'START': return { ...s, status: 'connecting', error: '', notice: '', suppress: false };
    case 'READY': return { ...s, connected: true, status: s.status === 'speaking' ? 'speaking' : restStatus({ ...s, connected: true }) };
    case 'MIC': return { ...s, micOn: a.on, status: s.status === 'speaking' || s.status === 'thinking' ? s.status : restStatus({ ...s, micOn: a.on }) };
    case 'MUTE': {
      const next = { ...s, muted: a.muted };
      return { ...next, status: s.status === 'speaking' || s.status === 'thinking' ? s.status : restStatus(next) };
    }
    case 'USER_START': {
      // a.barge = audio Bu Sari masih diputar tepat sebelum disela (status bisa sudah berubah karena flush)
      const base = a.barge || s.status === 'speaking' ? markTeacherInterrupted(s) : closeTeacher(s);
      return { ...base, status: 'listening', suppress: false };
    }
    case 'INPUT_TEXT': return a.text ? appendText(s, 'user', a.text, at) : s;
    case 'USER_END': return { ...closeUser(s), status: 'thinking' };
    case 'TEXT_SENT': {
      const closed = s.turns.map((t) => (t.final ? t : { ...t, final: true }));
      return { ...s, turns: [...closed, { id: s.nextId, role: 'user', text: a.text, final: true, at }], nextId: s.nextId + 1, status: 'thinking', suppress: false };
    }
    case 'OUTPUT_TEXT': return s.suppress || !a.text ? s : appendText(closeUser(s), 'teacher', a.text, at);
    case 'AUDIO_START': return s.suppress ? s : { ...closeUser(s), status: 'speaking' };
    case 'AUDIO_IDLE': return s.status === 'speaking' ? { ...s, status: restStatus(s) } : s;
    case 'INTERRUPTED': {
      const open = lastOpen(s.turns, 'teacher');
      const base = open || s.status === 'speaking' ? markTeacherInterrupted(s) : s;
      return { ...base, status: s.connected ? 'listening' : s.status, suppress: false };
    }
    case 'STOP': {
      const base = lastOpen(s.turns, 'teacher') ? closeTeacher(s, { stopped: true }) : a.playing ? markTeacherInterrupted(s, 'stopped') : s;
      return { ...base, suppress: true, status: restStatus(s) };
    }
    case 'TURN_COMPLETE': {
      const next = { ...closeTeacher(s), suppress: false };
      return next.status === 'thinking' ? { ...next, status: restStatus(next) } : next;
    }
    case 'RECONNECTING': return { ...s, connected: false, status: 'reconnecting', notice: a.notice || 'Menyambung ulang…' };
    case 'NOTICE': return { ...s, notice: a.notice || '' };
    case 'ERROR': return { ...s, error: a.message || 'Terjadi galat.', status: a.fatal ? 'error' : s.status, connected: a.fatal ? false : s.connected };
    case 'ENDED': {
      const turns = s.turns.map((t) => (t.final ? t : { ...t, final: true }));
      return { ...s, turns, connected: false, micOn: false, status: a.error ? 'error' : 'ended', suppress: false, error: a.error || s.error };
    }
    case 'CLEAR': return { ...s, turns: [] };
    default: return s;
  }
}

/** Status percakapan → fase tanya-jawab yang dipakai teacherLook() (pose & ekspresi Bu Sari). */
export function phaseForStatus(status) {
  if (status === 'listening') return 'listening';
  if (status === 'thinking' || status === 'connecting' || status === 'reconnecting') return 'thinking';
  if (status === 'speaking') return 'answering';
  return 'idle';
}

export const STATUS_TEXT = {
  idle: 'Belum tersambung', connecting: 'Menyambung…', ready: 'Tersambung (mikrofon mati)', listening: 'Mendengarkan',
  thinking: 'Berpikir', speaking: 'Berbicara', reconnecting: 'Menyambung ulang…', ended: 'Percakapan selesai', error: 'Galat',
};

/** Tentukan cara menyambung ulang setelah koneksi putus. */
export function reconnectPlan({ attempt, handle, tokenExpiresAt, now = Date.now(), lastError = '' }) {
  if (attempt >= 4) return { action: 'give-up' };
  const expired = !tokenExpiresAt || now >= Date.parse(tokenExpiresAt) - 15000 || /used too many|expired|kedaluwarsa/i.test(lastError);
  const delay = [0, 800, 2000, 4000][attempt] ?? 4000;
  if (handle && !expired && attempt < 2) return { action: 'resume', newToken: false, delay };
  if (handle) return { action: 'resume', newToken: true, delay };
  return { action: 'fresh', newToken: true, delay };
}
