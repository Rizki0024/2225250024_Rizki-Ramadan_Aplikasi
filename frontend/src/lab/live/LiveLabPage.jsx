// Halaman uji PHASE 1 Gemini Live (/lab/live) — hanya ada di `npm run dev` + VITE_LIVE_LAB=1.
// Menguji: koneksi, izin mikrofon, audio masuk, audio keluar, dan pemilihan suara perempuan id-ID.
// Belum terhubung ke "Tanya Bu Sari" (itu PHASE 3).
import { useCallback, useEffect, useRef, useState } from 'react';
import { labApi } from './labApi.js';
import { openLiveSession } from './liveSession.js';
import { appendTranscript } from './normalize.js';
import { micErrorMessage, startMic } from './audio/micCapture.js';
import { createPlayer } from './audio/pcmPlayer.js';
import { narratorEngine, narratorStatus } from './narrator.js';
import { exposeDebug } from './debug.js';

const PASS_KEY = 'kb_lab_passcode';
const STATUS_LABEL = {
  idle: 'Belum tersambung', connecting: 'Menyambung…', ready: 'Tersambung', listening: 'Mendengarkan',
  thinking: 'Berpikir', speaking: 'Berbicara', ended: 'Sesi selesai', error: 'Galat',
};
const SAMPLE_PROMPT = 'Halo Bu Sari. Tolong perkenalkan diri dengan singkat, lalu jelaskan kenapa luas permukaan kubus dikali enam.';

const read = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* abaikan */ } };
const now = () => performance.now();

function freshMetrics() {
  return { connectMs: null, firstAudioMs: [], bytesSent: 0, bytesReceived: 0, audioSeconds: 0, chunksIn: 0, chunksOut: 0,
    interrupted: 0, usage: null, events: [] };
}

function Meter({ value, label }) {
  const pct = Math.min(100, Math.round(value * 400));
  return (
    <div className="small" aria-label={label}>
      {label}
      <div style={{ height: 8, background: 'var(--line, #e5e7eb)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--primary, #3b82f6)', transition: 'width 80ms linear' }} />
      </div>
    </div>
  );
}

/** Narasi kelas & video dengan suara Gemini Bu Sari (dibuat sekali, disimpan di cache backend lab). */
function NarrationSection({ passcode }) {
  const [on, setOn] = useState(read('kb_lab_narration') !== '0');
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!passcode) return undefined;
    let alive = true;
    const poll = () => labApi.ttsStatus(passcode).then((x) => { if (alive) { setSt(x); setErr(''); } }).catch((e) => alive && setErr(e.message));
    poll();
    const t = setInterval(poll, 3000);
    return () => { alive = false; clearInterval(t); };
  }, [passcode]);
  const pf = st?.prefetch;
  return (
    <section className="card stack" data-testid="lab-narration">
      <strong>Suara narasi kelas &amp; video</strong>
      <label className="small row" style={{ gap: 6 }}>
        <input type="checkbox" checked={on} data-testid="lab-narration-on"
          onChange={(e) => { setOn(e.target.checked); write('kb_lab_narration', e.target.checked ? '1' : '0'); }} />
        Bacakan naskah kelas, video, dan cek pemahaman dengan suara Gemini Bu Sari (mati = suara perangkat)
      </label>
      {st ? (
        <div className="small" data-testid="lab-narration-status">
          Suara {st.voice} · {st.model} · siap <strong>{st.cached}/{st.total}</strong> kalimat
          {pf?.running ? ` · sedang dibuat (${pf.done}/${pf.total}${pf.failed ? `, gagal ${pf.failed}` : ''})` : ''}
          {pf?.last_error ? ` · galat terakhir: ${pf.last_error}` : ''}
        </div>
      ) : null}
      {err ? <div className="alert error small">{err}</div> : null}
      <div className="btn-row">
        <button type="button" className="btn secondary" disabled={!passcode || pf?.running} data-testid="lab-narration-prefetch"
          onClick={() => labApi.ttsPrefetch(passcode).then(setSt.bind(null, (x) => x)).catch((e) => setErr(e.message))}>
          Siapkan semua narasi
        </button>
        <button type="button" className="btn ghost" disabled={!passcode || !on} data-testid="lab-narration-test"
          onClick={() => { narratorEngine.unlock(); narratorEngine.speak('Halo, saya Bu Sari. Hari ini kita belajar luas permukaan kubus dan balok.', {}); }}>
          Uji dengar narasi
        </button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Kalimat yang belum siap dibuat saat diucapkan (±5–8 dtk). Bila gagal, otomatis memakai suara perangkat
        (terjadi {narratorStatus.fallbacks}×{narratorStatus.lastError ? `: ${narratorStatus.lastError}` : ''}).
      </p>
    </section>
  );
}

export default function LiveLabPage() {
  const [passcode, setPasscode] = useState(read(PASS_KEY));
  const [voices, setVoices] = useState([]);
  const [scope, setScope] = useState('');
  const [voice, setVoice] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [micOn, setMicOn] = useState(false);
  const [micInfo, setMicInfo] = useState(null);
  const [inText, setInText] = useState('');
  const [outText, setOutText] = useState('');
  const [levels, setLevels] = useState({ mic: 0, out: 0 });
  const [metrics, setMetrics] = useState(freshMetrics);
  const [tokenInfo, setTokenInfo] = useState(null);

  const session = useRef(null);
  const mic = useRef(null);
  const player = useRef(null);
  const m = useRef(freshMetrics());
  const turnStart = useRef(null);
  const statusRef = useRef('idle');

  const setState = (s) => { statusRef.current = s; setStatus(s); };
  const sync = () => setMetrics({ ...m.current, firstAudioMs: [...m.current.firstAudioMs] });
  const log = (type, extra) => { m.current.events.push({ t: Math.round(now()), type, ...extra }); if (m.current.events.length > 200) m.current.events.shift(); };

  // Jejak untuk uji otomatis (Playwright). Hanya ada di mode lab dev.
  useEffect(() => {
    exposeDebug('__liveLab', { status, inText, outText, metrics, voice, scope, voicesCount: voices.length, micInfo, error });
  }, [status, inText, outText, metrics, voice, scope, voices.length, micInfo, error]);

  const stopMic = useCallback(async () => {
    const cur = mic.current;
    mic.current = null;
    setMicOn(false);
    setLevels((l) => ({ ...l, mic: 0 }));
    if (cur) { await cur.stop(); session.current?.endAudio(); }
  }, []);

  const endSession = useCallback(async (finalStatus = 'ended') => {
    await stopMic();
    session.current?.close();
    session.current = null;
    await player.current?.close();
    player.current = null;
    setState(finalStatus);
  }, [stopMic]);

  useEffect(() => () => { endSession('ended'); }, [endSession]);

  const loadVoices = async () => {
    setError('');
    write(PASS_KEY, passcode);
    try {
      const r = await labApi.voices(passcode);
      setVoices(r.voices);
      setScope(r.scope);
      if (r.voices.length && !voice) setVoice(r.voices[0].id);
      if (!r.voices.length) setError('Google tidak mengembalikan suara perempuan bawaan.');
    } catch (e) { setError(e.message); }
  };

  const onEvent = (ev) => {
    const mm = m.current;
    switch (ev.type) {
      case 'setup':
        mm.connectMs = Math.round(now() - turnStart.current);
        turnStart.current = null;
        log('setup');
        setState(mic.current ? 'listening' : 'ready');
        break;
      case 'userStart': log('userStart'); setState('listening'); break;
      case 'userEnd': log('userEnd'); turnStart.current = now(); setState('thinking'); break;
      case 'inputText': setInText((t) => appendTranscript(t, ev.text)); break;
      case 'audio': {
        if (turnStart.current !== null) { mm.firstAudioMs.push(Math.round(now() - turnStart.current)); turnStart.current = null; log('firstAudio'); }
        const dur = player.current?.enqueue(ev.data) || 0;
        mm.chunksIn += 1;
        mm.bytesReceived += Math.floor((ev.data.length * 3) / 4);
        mm.audioSeconds += dur;
        if (statusRef.current !== 'speaking') setState('speaking');
        break;
      }
      case 'outputText': setOutText((t) => appendTranscript(t, ev.text)); break;
      case 'interrupted': mm.interrupted += 1; player.current?.flush(); log('interrupted'); setState(mic.current ? 'listening' : 'ready'); break;
      case 'turnComplete': log('turnComplete', { reason: ev.reason }); setOutText((t) => (t ? `${t.trim()}\n` : t)); break;
      case 'goAway': log('goAway', { timeLeft: ev.timeLeft }); break;
      case 'usage': mm.usage = ev.usage; break;
      default: break;
    }
    sync();
  };

  const startSession = async () => {
    if (session.current) return; // hanya satu sesi aktif
    setError('');
    setInText(''); setOutText('');
    m.current = freshMetrics(); sync();
    write(PASS_KEY, passcode);
    setState('connecting');
    turnStart.current = now();
    try {
      const tok = await labApi.token(passcode, voice);
      setTokenInfo({ model: tok.model, voice: tok.voice, language: tok.language, expires_at: tok.expires_at });
      player.current = createPlayer({
        onLevel: (v) => setLevels((l) => ({ ...l, out: v })),
        onIdle: () => { if (statusRef.current === 'speaking') setState(mic.current ? 'listening' : 'ready'); },
      });
      await player.current.resume();
      session.current = await openLiveSession({
        token: tok.token, model: tok.model, onEvent,
        onError: (msg) => { setError(msg); log('error', { msg }); },
        onClose: ({ code, reason }) => {
          log('close', { code, reason });
          session.current = null;
          if (statusRef.current !== 'ended') {
            if (code && code !== 1000) setError(`Koneksi ditutup server (kode ${code}${reason ? `: ${reason}` : ''}).`);
            endSession(code && code !== 1000 ? 'error' : 'ended');
          }
        },
      });
    } catch (e) {
      setError(e.message);
      await endSession('error');
    }
  };

  const toggleMic = async () => {
    if (mic.current) { await stopMic(); if (session.current) setState('ready'); return; }
    if (!session.current) { setError('Mulai sesi dulu.'); return; }
    setError('');
    try {
      mic.current = await startMic({
        onLevel: (v) => setLevels((l) => ({ ...l, mic: v })),
        onChunk: (b64, { bytes }) => {
          session.current?.sendAudio(b64);
          m.current.bytesSent += bytes;
          m.current.chunksOut += 1;
        },
      });
      const s = mic.current.settings;
      setMicInfo({ sampleRate: mic.current.sampleRate, echoCancellation: s.echoCancellation, noiseSuppression: s.noiseSuppression });
      setMicOn(true);
      setState('listening');
    } catch (e) {
      mic.current = null;
      setError(micErrorMessage(e));
    }
  };

  const sendSample = () => {
    if (!session.current) { setError('Mulai sesi dulu.'); return; }
    setOutText('');
    turnStart.current = now();
    setState('thinking');
    session.current.sendText(SAMPLE_PROMPT);
  };

  const stopAudio = () => { player.current?.flush(); };
  const active = !!session.current && status !== 'ended' && status !== 'error';

  return (
    <main className="container stack" style={{ maxWidth: 760, margin: '0 auto', padding: 16 }}>
      <h1 style={{ marginBottom: 0 }}>Lab Gemini Live · Bu Sari</h1>
      <div className="alert info small" role="note">
        Khusus pengujian lokal oleh <strong>pengembang dewasa (18+)</strong>. Tidak tersedia di aplikasi siswa.
        Audio dan teks dikirim ke Google; pada paket gratis data dapat dipakai Google dan dibaca peninjau manusia —
        <strong> jangan menyebut data pribadi</strong>. Audio tidak disimpan aplikasi.
      </div>

      <section className="card stack">
        <strong>1. Kode akses &amp; suara</strong>
        <label className="small">Kode akses lab (LIVE_LAB_PASSCODE)
          <input className="input" type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} data-testid="lab-passcode" autoComplete="off" />
        </label>
        <button type="button" className="btn secondary" onClick={loadVoices} data-testid="lab-load-voices" disabled={!passcode}>Muat daftar suara perempuan</button>
        {voices.length ? (
          <label className="small">Suara Bu Sari ({scope === 'id-ID' ? 'suara id-ID' : 'suara multibahasa, diucapkan dengan languageCode id-ID'})
            <select className="input" value={voice} onChange={(e) => setVoice(e.target.value)} data-testid="lab-voice" disabled={active}>
              {voices.map((v) => <option key={v.id} value={v.id}>{v.display_name}{v.description ? ` — ${v.description}` : ''}{v.pitch ? ` (${v.pitch})` : ''}</option>)}
            </select>
          </label>
        ) : null}
      </section>

      <NarrationSection passcode={passcode} />

      <section className="card stack">
        <strong>2. Sesi</strong>
        <div className="row" role="status" aria-live="polite">
          Status: <strong data-testid="lab-status">{STATUS_LABEL[status]}</strong>
          {micOn ? <span className="badge" style={{ marginLeft: 8 }}>● Mikrofon aktif</span> : null}
        </div>
        <div className="btn-row">
          <button type="button" className="btn" onClick={startSession} disabled={active || status === 'connecting' || !passcode || !voice} data-testid="lab-start">Mulai sesi</button>
          <button type="button" className="btn secondary" onClick={sendSample} disabled={!active} data-testid="lab-sample">Uji suara (teks contoh)</button>
          <button type="button" className="btn secondary" onClick={toggleMic} disabled={!active} data-testid="lab-mic">{micOn ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}</button>
          <button type="button" className="btn ghost" onClick={stopAudio} disabled={!active} data-testid="lab-stop">Stop suara</button>
          <button type="button" className="btn dark" onClick={() => endSession('ended')} disabled={!active && status !== 'connecting'} data-testid="lab-end">Akhiri sesi</button>
        </div>
        <Meter value={levels.mic} label="Level mikrofon" />
        <Meter value={levels.out} label="Level suara Bu Sari (audio asli)" />
        {error ? <div className="alert error small" role="alert" data-testid="lab-error">{error}</div> : null}
      </section>

      <section className="card stack">
        <strong>3. Transkrip (dari sesi yang sama dengan audio)</strong>
        <div className="small"><strong>Kamu:</strong> <span data-testid="lab-in">{inText || '—'}</span></div>
        <div className="small" style={{ whiteSpace: 'pre-wrap' }}><strong>Bu Sari:</strong> <span data-testid="lab-out">{outText || '—'}</span></div>
      </section>

      <section className="card small">
        <strong>4. Pengukuran</strong>
        <ul>
          <li>Model / suara / bahasa: {tokenInfo ? `${tokenInfo.model} / ${tokenInfo.voice} / ${tokenInfo.language}` : '—'}</li>
          <li>Waktu tersambung: {metrics.connectMs ?? '—'} ms</li>
          <li>Jeda sampai suara pertama: {metrics.firstAudioMs.length ? metrics.firstAudioMs.join(', ') + ' ms' : '—'}</li>
          <li>Audio diterima: {metrics.audioSeconds.toFixed(1)} dtk ({metrics.chunksIn} potongan, {(metrics.bytesReceived / 1024).toFixed(0)} KB)</li>
          <li>Audio dikirim: {metrics.chunksOut} potongan ({(metrics.bytesSent / 1024).toFixed(0)} KB)</li>
          <li>Mikrofon: {micInfo ? `${micInfo.sampleRate} Hz, peredam gema ${micInfo.echoCancellation ? 'aktif' : 'tidak aktif'}` : '—'}</li>
          <li>Disela: {metrics.interrupted}×</li>
          <li>Token terpakai (usageMetadata): {metrics.usage?.totalTokenCount ?? '—'}</li>
        </ul>
      </section>
    </main>
  );
}
