// Percakapan suara Live Bu Sari: satu sesi aktif, mikrofon berkelanjutan, interupsi, Stop, mute, sambung ulang,
// dan sinyal gerak bibir dari audio yang BENAR-BENAR diputar (AnalyserNode pemutar → event kb:speech "level").
// Khusus lab lokal (lihat docs/live-lab.md). Audio tidak disimpan.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { geminiLiveProvider } from './providers/gemini.js';
import { conversationReducer, initialConversation, reconnectPlan } from './conversation.js';
import { micErrorMessage, startMic } from './audio/micCapture.js';
import { createPlayer } from './audio/pcmPlayer.js';
import { createBargeIn } from './bargeIn.js';
import { createSilenceGate } from './silenceGate.js';
import { exposeDebug } from './debug.js';

const emitSpeech = (type, level = 0) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kb:speech', { detail: { type, level } }));
};
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const now = () => performance.now();

function waitOnline(timeoutMs) {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return Promise.resolve(true);
  return new Promise((res) => {
    const done = (v) => { window.removeEventListener('online', on); clearTimeout(t); res(v); };
    const on = () => done(true);
    const t = setTimeout(() => done(false), timeoutMs);
    window.addEventListener('online', on);
  });
}

function freshMetrics() {
  return { firstAudioMs: [], voiceToAudioMs: [], bargeInFlushMs: [], interrupted: 0, stops: 0, reconnects: 0, droppedAfterStop: 0,
    audioChunks: 0, bytesSent: 0, bytesReceived: 0, sessions: 0, usage: null, lastLevel: 0, startedAt: Date.now(),
    localBarge: [], levelsPlaying: [], levelsIdle: [], segments: [], errors: [], bytesWithheld: 0, streamEnds: 0 };
}

const CAP = 9000; // batas jumlah sampel level (angka saja, tanpa audio)

export function useLiveConversation({ passcode, lesson, halfDuplex = false, bargeMode = 'shadow', volume = 2, aec = true,
  saveData = true, provider = geminiLiveProvider }) {
  const [state, rawDispatch] = useReducer(conversationReducer, initialConversation);
  const actionLog = useRef([]);
  const dispatch = useCallback((a) => {
    actionLog.current.push(`${Math.round(now())}:${a.type}`);
    if (actionLog.current.length > 120) actionLog.current.shift();
    rawDispatch(a);
  }, []);
  const r = useRef({
    session: null, mic: null, player: null, token: null, handle: null, gen: 0, busy: false, ending: false,
    suppress: false, userMuted: false, turnStart: null, playing: false, lastVoiceAt: null, metrics: freshMetrics(),
  }).current;
  const half = useRef(halfDuplex);
  half.current = halfDuplex;
  const barge = useRef({ mode: bargeMode, det: createBargeIn() });
  barge.current.mode = bargeMode;
  const audioOpts = useRef({ volume, aec, saveData });
  audioOpts.current = { volume, aec, saveData };
  useEffect(() => { r.player?.setVolume(volume); }, [r, volume]);
  const ctx = useRef({ passcode, lesson });
  ctx.current = { passcode, lesson, provider };

  const setMicSending = (on) => { if (r.mic && !r.userMuted) r.mic.setMuted(!on); };

  const flushAudio = useCallback(() => {
    r.player?.flush();
    r.playing = false;
    emitSpeech('level', 0);
  }, [r]);

  const onEvent = useCallback((ev) => {
    const m = r.metrics;
    switch (ev.type) {
      case 'setup': dispatch({ type: 'READY' }); break;
      case 'userStart': {
        const barge = r.playing;
        if (barge) { // menyela: hentikan audio lama seketika, jangan tunggu pesan "interrupted" dari server
          const t0 = now(); flushAudio(); m.bargeInFlushMs.push(Math.round(now() - t0));
        }
        r.suppress = false;
        dispatch({ type: 'USER_START', barge });
        break;
      }
      case 'userEnd': dispatch({ type: 'USER_END' }); break;
      case 'inputText': dispatch({ type: 'INPUT_TEXT', text: ev.text }); break;
      case 'audio':
        if (r.suppress) { m.droppedAfterStop += 1; break; }
        try { r.player?.enqueue(ev.data); } catch { dispatch({ type: 'ERROR', message: 'Sebagian audio Bu Sari gagal diputar.' }); break; }
        m.audioChunks += 1;
        m.bytesReceived += Math.floor((ev.data.length * 3) / 4);
        if (r.turnStart !== null) { m.firstAudioMs.push(Math.round(now() - r.turnStart)); r.turnStart = null; }
        // jeda nyata: dari suara terakhir di mikrofon sampai suara Bu Sari pertama
        if (r.lastVoiceAt !== null && !r.playing) { m.voiceToAudioMs.push(Math.round(now() - r.lastVoiceAt)); r.lastVoiceAt = null; }
        if (!r.playing) {
          r.playing = true;
          barge.current.det.reset();
          m.segments.push({ start: Math.round(now()), end: null });
          if (half.current) setMicSending(false);
          dispatch({ type: 'AUDIO_START' });
        }
        break;
      case 'outputText': if (!r.suppress) dispatch({ type: 'OUTPUT_TEXT', text: ev.text }); break;
      case 'interrupted': m.interrupted += 1; r.suppress = false; flushAudio(); if (half.current) setMicSending(true); dispatch({ type: 'INTERRUPTED' }); break;
      case 'turnComplete': r.suppress = false; dispatch({ type: 'TURN_COMPLETE' }); break;
      case 'resumption': r.handle = ev.handle; break;
      case 'goAway': handoverRef.current?.(); break;
      case 'usage': m.usage = ev.usage; break;
      default: break;
    }
  }, [r, flushAudio]);

  // ---- koneksi ----
  const connect = useCallback(async ({ handle = null, newToken = true }) => {
    const { passcode: pc, lesson: ls, provider: pv } = ctx.current;
    if (newToken || !r.cred) r.cred = await pv.getCredential({ passcode: pc, lesson: ls });
    const gen = r.gen + 1;
    r.gen = gen;
    let opened = false; // percobaan yang gagal dibuka tidak boleh memicu sambung ulang (cegah proses paralel)
    const session = await pv.openSession({
      credential: r.cred, handle, onEvent,
      onError: (msg) => { if (gen === r.gen && opened) dispatch({ type: 'ERROR', message: msg }); },
      onClose: ({ code, reason }) => {
        if (!opened || gen !== r.gen || r.ending) return; // sesi lama/gagal, atau pengguna mengakhiri
        r.session = null;
        reconnectRef.current?.(`${code || ''} ${reason || ''}`.trim());
      },
    });
    opened = true;
    if (gen !== r.gen || r.ending) { session.close(); return null; }
    r.session = session;
    r.metrics.sessions += 1;
    return session;
  }, [r, onEvent]);

  const cleanup = useCallback(async () => {
    r.gen += 1;
    const { session, mic, player } = r;
    r.session = null; r.mic = null; r.player = null; r.playing = false; r.suppress = false; r.cred = null; r.handle = null;
    session?.close();
    await mic?.stop();
    await player?.close();
    emitSpeech('end');
  }, [r]);

  // Tidak di-memo: reconnectRef selalu memegang versi terbaru (tanpa closure basi).
  const reconnect = async (firstError) => {
    if (r.reconnecting) return; // hanya satu proses sambung ulang
    r.reconnecting = true;
    try {
      await reconnectLoop(firstError);
    } finally {
      r.reconnecting = false;
    }
  };

  const reconnectLoop = async (firstError) => {
    flushAudio();
    let lastError = firstError || '';
    for (let attempt = 0; ; attempt += 1) {
      if (r.ending) return;
      const plan = reconnectPlan({ attempt, handle: r.handle, tokenExpiresAt: r.cred?.expiresAt, lastError });
      if (plan.action === 'give-up') {
        await cleanup();
        dispatch({ type: 'ENDED', error: 'Koneksi ke Bu Sari terputus dan tidak bisa disambung ulang. Tekan "Mulai percakapan" untuk mencoba lagi.' });
        return;
      }
      dispatch({ type: 'RECONNECTING', notice: navigator.onLine === false ? 'Internet terputus — menunggu koneksi kembali…' : 'Menyambung ulang…' });
      if (!(await waitOnline(60000))) { lastError = 'offline'; continue; }
      await wait(plan.delay);
      if (r.ending) return;
      try {
        const s = await connect({ handle: plan.action === 'resume' ? r.handle : null, newToken: plan.newToken });
        if (!s) return;
        r.metrics.reconnects += 1;
        dispatch({ type: 'NOTICE', notice: plan.action === 'fresh' ? 'Sesi baru dimulai — Bu Sari tidak ingat percakapan sebelumnya.' : '' });
        return;
      } catch (e) {
        lastError = String(e?.message || e);
        r.metrics.errors.push(`${plan.action}${plan.newToken ? '+token baru' : ''}: ${lastError.slice(0, 140)}`);
        if (r.metrics.errors.length > 10) r.metrics.errors.shift();
      }
    }
  };
  const reconnectRef = useRef(reconnect);
  reconnectRef.current = reconnect;

  // GoAway: server akan memutus koneksi (±10 menit) → pindah ke koneksi baru dengan handle sebelum diputus.
  // Handle pemulihan dipakai SETELAH sesi lama ditutup (pemulihan dari sesi yang masih aktif tidak andal).
  const handover = useCallback(async () => {
    if (r.ending || r.reconnecting || !r.session) return;
    const old = r.session;
    r.gen += 1; // onClose sesi lama diabaikan; sambung ulang dijalankan di sini
    r.session = null;
    old.close();
    await reconnectRef.current?.('goAway');
  }, [r]);
  const handoverRef = useRef(handover);
  handoverRef.current = handover;

  // ---- aksi pengguna ----
  const start = useCallback(async () => {
    if (r.busy || r.session) return; // cegah sesi ganda (tombol ditekan berulang)
    r.busy = true; r.ending = false; r.suppress = false; r.userMuted = false; r.metrics = freshMetrics();
    r.gate = createSilenceGate();
    dispatch({ type: 'START' });
    try {
      r.player = createPlayer({
        volume: audioOpts.current.volume,
        onLevel: (v) => { r.metrics.lastLevel = v; if (!r.suppress) emitSpeech('level', v); },
        onIdle: () => {
          r.playing = false;
          const seg = r.metrics.segments[r.metrics.segments.length - 1];
          if (seg && seg.end === null) seg.end = Math.round(now());
          emitSpeech('level', 0);
          if (half.current) setMicSending(true);
          dispatch({ type: 'AUDIO_IDLE' });
        },
      });
      await r.player.resume();
      if (r.player.context.state !== 'running') throw new Error('audio');
    } catch {
      await cleanup();
      dispatch({ type: 'ENDED', error: 'Audio tidak dapat diputar di browser ini. Periksa pengaturan suara, lalu coba lagi.' });
      r.busy = false;
      return;
    }
    try {
      await connect({ newToken: true });
    } catch (e) {
      await cleanup();
      dispatch({ type: 'ENDED', error: String(e?.message || 'Gagal menyambung ke Gemini Live.') });
      r.busy = false;
      return;
    }
    try {
      r.mic = await startMic({
        echoCancellation: audioOpts.current.aec,
        onChunk: (b64, { bytes, level }) => {
          if (!r.session) return;
          if (!audioOpts.current.saveData) { r.session.sendAudio(b64); r.metrics.bytesSent += bytes; return; }
          // Hemat data: hening tidak dikirim; pra-ucapan 320 ms ikut dikirim saat suara mulai.
          const res = r.gate.push({ b64, bytes }, level, now());
          for (const c of res.send) { r.session.sendAudio(c.b64); r.metrics.bytesSent += c.bytes; }
          if (!res.send.length) r.metrics.bytesWithheld += bytes;
          if (res.endStream) { r.session.endAudio(); r.metrics.streamEnds += 1; }
        },
        onLevel: (v) => onMicLevelRef.current(v),
      });
      const ms = r.mic.settings || {};
      r.metrics.mic = { sampleRate: r.mic.sampleRate, echoCancellation: ms.echoCancellation, noiseSuppression: ms.noiseSuppression,
        autoGainControl: ms.autoGainControl };
      r.metrics.settings = { volume: audioOpts.current.volume, aec: audioOpts.current.aec, saveData: audioOpts.current.saveData,
        bargeMode: barge.current.mode, halfDuplex: half.current };
      r.metrics.audioOut = { sampleRate: r.player?.context.sampleRate, baseLatency: r.player?.context.baseLatency,
        outputLatency: r.player?.context.outputLatency };
      dispatch({ type: 'MIC', on: true });
    } catch (e) {
      dispatch({ type: 'ERROR', message: `${micErrorMessage(e)} Kamu tetap bisa mengetik pertanyaan.` });
    } finally {
      r.busy = false;
    }
  }, [r, connect, cleanup]);

  const end = useCallback(async () => {
    r.ending = true;
    await cleanup();
    dispatch({ type: 'ENDED' });
  }, [r, cleanup]);

  const stop = useCallback(() => {
    if (!r.playing && state.status !== 'speaking' && state.status !== 'thinking') return;
    const playing = r.playing;
    r.suppress = true;
    r.metrics.stops += 1;
    flushAudio();
    if (half.current) setMicSending(true);
    dispatch({ type: 'STOP', playing });
  }, [r, flushAudio, state.status]);

  const setMuted = useCallback((muted) => {
    r.userMuted = muted;
    if (r.mic) {
      r.mic.setMuted(muted || (half.current && r.playing));
      if (muted) r.session?.endAudio();
    }
    dispatch({ type: 'MUTE', muted });
  }, [r]);

  const sendText = useCallback((text) => {
    const t = String(text || '').trim();
    if (!t || !r.session) return false;
    if (r.playing) flushAudio(); // pesan baru menyela jawaban yang sedang diputar
    r.suppress = false;
    r.turnStart = now();
    r.session.sendText(t);
    dispatch({ type: 'TEXT_SENT', text: t });
    return true;
  }, [r, flushAudio]);

  const clear = useCallback(() => dispatch({ type: 'CLEAR' }), []);

  // Level mikrofon tiap ±40 ms: jeda nyata, data kalibrasi, dan pendeteksi menyela di perangkat.
  const onMicLevel = useCallback((v) => {
    if (r.userMuted) return;
    const t = Math.round(now());
    const m = r.metrics;
    if (!r.playing) {
      if (v > 0.02) r.lastVoiceAt = now();
      if (v > 0.01 && m.levelsIdle.length < CAP) m.levelsIdle.push([t, +v.toFixed(4)]);
      return;
    }
    if (m.levelsPlaying.length < CAP) m.levelsPlaying.push([t, +v.toFixed(4), +(m.lastLevel || 0).toFixed(4)]);
    const { mode, det } = barge.current;
    if (mode === 'off' || r.suppress) return;
    if (det.update(v, m.lastLevel, t)) {
      m.localBarge.push({ t, mode, mic: +v.toFixed(4), floor: +det.floor.toFixed(4), coupling: +det.coupling.toFixed(3) });
      if (mode === 'on') {
        // Hentikan suara Bu Sari seketika; sisa audio giliran itu diabaikan. Suara pengguna terus dikirim → server menjawab.
        r.suppress = true;
        const t0 = now(); flushAudio(); m.bargeInFlushMs.push(Math.round(now() - t0));
        if (half.current) setMicSending(true);
        dispatch({ type: 'USER_START', barge: true });
      }
    }
  }, [r, flushAudio, dispatch]); // eslint-disable-line react-hooks/exhaustive-deps
  const onMicLevelRef = useRef(onMicLevel);
  onMicLevelRef.current = onMicLevel;

  useEffect(() => () => { r.ending = true; cleanup(); }, [r, cleanup]);

  // Jejak untuk uji otomatis lokal (kode ini hanya ada di mode lab dev).
  useEffect(() => { exposeDebug('__liveConv', { state, metrics: r.metrics, log: actionLog.current }); }, [state, r]);
  // Kait uji otomatis (hanya bila kb_lab_debug=1): putus paksa, GoAway, token kedaluwarsa.
  useEffect(() => {
    exposeDebug('__liveConvTest', {
      drop: () => r.session?.close(),
      goAway: () => handoverRef.current?.(),
      expireToken: () => { if (r.cred) r.cred = { ...r.cred, expiresAt: new Date(Date.now() - 1000).toISOString() }; },
      micStreams: () => (r.mic ? 1 : 0),
    });
  }, [r]);

  return { state, start, end, stop, setMuted, sendText, clear, metrics: r.metrics };
}
