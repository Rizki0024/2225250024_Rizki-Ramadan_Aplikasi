// Mode percakapan suara Live (lab lokal, dewasa) di dalam panel "Tanya Bu Sari".
// Hanya dimuat lewat alias '@live-lab' di `npm run dev:lab`; tidak ada di build produksi.
import { useEffect, useRef, useState } from 'react';
import { phaseForStatus, STATUS_TEXT } from './conversation.js';
import { useLiveConversation } from './useLiveConversation.js';

const PASS_KEY = 'kb_lab_passcode';
const HALF_KEY = 'kb_lab_half_duplex';
const BARGE_KEY = 'kb_lab_barge_mode';
const VOL_KEY = 'kb_lab_volume';
const AEC_KEY = 'kb_lab_aec';
const SAVE_KEY = 'kb_lab_save_data';
const read = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* abaikan */ } };
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const avg = (a) => (a.length ? `${Math.round(a.reduce((x, y) => x + y, 0) / a.length)} ms (${a.length}×)` : '—');

/** Angka pengujian untuk HP (jeda, data, durasi). Diperbarui tiap detik; tanpa data pribadi. */
function TechInfo({ metrics, status }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const minutes = Math.max(1 / 60, (Date.now() - metrics.startedAt) / 60000);
  const total = metrics.bytesSent + metrics.bytesReceived;
  return (
    <details className="small" data-testid="live-tech">
      <summary>Info teknis (untuk pengujian)</summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        <li>Status: {status} · durasi sesi {minutes.toFixed(1)} menit · sambung ulang {metrics.reconnects}×</li>
        <li>Jeda akhir ucapan → suara Bu Sari: {avg(metrics.voiceToAudioMs)}</li>
        <li>Jeda teks → suara Bu Sari: {avg(metrics.firstAudioMs)}</li>
        <li>Disela: {metrics.bargeInFlushMs.length}× (server {metrics.interrupted}×) · Stop: {metrics.stops}×</li>
        <li>Data audio: kirim {kb(metrics.bytesSent)}, terima {kb(metrics.bytesReceived)} · ±{kb(total / minutes)}/menit · dihemat {kb(metrics.bytesWithheld || 0)}</li>
        <li>Deteksi sela di perangkat: {metrics.localBarge.length}× ({metrics.localBarge.map((b) => b.mode).join(', ') || '—'})</li>
        <li>Token terpakai: {metrics.usage?.totalTokenCount ?? '—'}</li>
      </ul>
    </details>
  );
}

const clock = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function LiveConversation({ lessonSlug, segment, onPhase }) {
  const [passcode, setPasscode] = useState(read(PASS_KEY));
  const [draftPass, setDraftPass] = useState('');
  const [halfDuplex, setHalfDuplex] = useState(read(HALF_KEY) === '1');
  const [bargeMode, setBargeMode] = useState(read(BARGE_KEY) || 'shadow');
  const [volume, setVolume] = useState(Number(read(VOL_KEY)) || 2);
  const [aec, setAec] = useState(read(AEC_KEY) !== '0');
  const [saveData, setSaveData] = useState(read(SAVE_KEY) !== '0');
  const [text, setText] = useState('');
  const logEnd = useRef(null);
  const live = useLiveConversation({ passcode, lesson: { slug: lessonSlug, segmentId: segment?.id }, halfDuplex, bargeMode, volume, aec, saveData });
  const { state } = live;
  const active = state.connected || ['connecting', 'reconnecting'].includes(state.status);

  useEffect(() => { onPhase?.(phaseForStatus(state.status)); }, [state.status, onPhase]);
  useEffect(() => { logEnd.current?.scrollIntoView?.({ block: 'nearest' }); }, [state.turns]);

  if (!passcode) {
    return (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); const v = draftPass.trim(); if (v) { write(PASS_KEY, v); setPasscode(v); } }}>
        <label className="small">Kode akses lab (LIVE_LAB_PASSCODE di backend/.env)
          <input className="input" type="password" autoComplete="off" value={draftPass} onChange={(e) => setDraftPass(e.target.value)} data-testid="live-passcode" />
        </label>
        <button type="submit" className="btn secondary" disabled={!draftPass.trim()}>Simpan kode akses</button>
      </form>
    );
  }

  const send = (e) => {
    e.preventDefault();
    if (live.sendText(text)) setText('');
  };

  return (
    <div className="stack" data-testid="live-panel">
      <p className="small muted" style={{ margin: 0 }}>
        Mode Live (lab lokal, pengembang 18+). Suara dikirim ke Google dan tidak disimpan aplikasi. Jangan menyebut data pribadi.
      </p>

      <div className="row" role="status" aria-live="polite" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className={`badge${state.status === 'listening' ? ' points' : ''}`} data-testid="live-status" data-status={state.status}>
          {STATUS_TEXT[state.status]}
        </span>
        {state.micOn ? (
          <span className="badge" data-testid="live-mic">{state.muted ? 'Mikrofon dibisukan' : '● Mikrofon aktif'}</span>
        ) : null}
      </div>
      {state.notice ? <div className="alert info small" data-testid="live-notice">{state.notice}</div> : null}
      {state.error ? <div className="alert error small" role="alert" data-testid="live-error">{state.error}</div> : null}

      <div className="chat" role="log" aria-live="polite" data-testid="live-log">
        {state.turns.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>Tekan "Mulai percakapan", lalu bicara langsung. Kamu boleh menyela Bu Sari kapan saja.</p>
        ) : null}
        {state.turns.map((t) => (
          <div key={t.id} className={`bubble-row ${t.role === 'user' ? 'student' : 'teacher'}`} data-testid={`live-turn-${t.role}`}>
            <div className={`bubble ${t.role === 'user' ? 'student' : 'teacher'}`}>
              <div className="small muted">{t.role === 'user' ? 'Kamu' : 'Bu Sari'} · {clock(t.at)}{t.final ? '' : ' · …'}</div>
              {t.text || (t.final ? '' : '…')}
              {t.interrupted ? <div className="bubble-source">Disela</div> : null}
              {t.stopped ? <div className="bubble-source">Dihentikan</div> : null}
              {t.role === 'teacher' && t.final && t.text ? (
                <button type="button" className="btn ghost small" onClick={() => navigator.clipboard?.writeText(t.text)}>Salin</button>
              ) : null}
            </div>
          </div>
        ))}
        <div ref={logEnd} />
      </div>

      <div className="btn-row">
        {!active ? (
          <button type="button" className="btn" onClick={live.start} data-testid="live-start">Mulai percakapan</button>
        ) : (
          <button type="button" className="btn dark" onClick={live.end} data-testid="live-end">Akhiri percakapan</button>
        )}
        <button type="button" className="btn secondary" onClick={() => live.setMuted(!state.muted)} disabled={!state.micOn} data-testid="live-mute">
          {state.muted ? 'Nyalakan mikrofon' : 'Bisukan mikrofon'}
        </button>
        <button type="button" className="btn ghost" onClick={live.stop} disabled={!['speaking', 'thinking'].includes(state.status)} data-testid="live-stop">
          Stop suara
        </button>
        <button type="button" className="btn ghost" onClick={live.clear} disabled={!state.turns.length} data-testid="live-clear">Hapus riwayat</button>
      </div>

      <label className="small row" style={{ gap: 6 }}>
        <input type="checkbox" checked={halfDuplex} data-testid="live-half"
          onChange={(e) => { setHalfDuplex(e.target.checked); write(HALF_KEY, e.target.checked ? '1' : '0'); }} />
        Jeda mikrofon saat Bu Sari berbicara (pakai bila suara Bu Sari terdengar balik dan menyela dirinya sendiri; menyela tetap bisa lewat tombol "Stop suara")
      </label>
      {halfDuplex ? (
        <div className="alert info small" data-testid="live-half-warning">
          Opsi "Jeda mikrofon" aktif: menyela dengan suara <strong>tidak bisa</strong> selama Bu Sari berbicara. Gunakan tombol "Stop suara", atau matikan opsi ini.
        </div>
      ) : null}

      <label className="small">Volume Bu Sari: {volume.toFixed(2)}× (dengan pembatas agar tidak pecah)
        <input type="range" min="1" max="3" step="0.25" value={volume} data-testid="live-volume" style={{ width: '100%' }}
          onChange={(e) => { const v = Number(e.target.value); setVolume(v); write(VOL_KEY, String(v)); }} />
      </label>
      <label className="small">Peredam gema mikrofon (berlaku saat percakapan dimulai ulang)
        <select className="input" value={aec ? '1' : '0'} data-testid="live-aec" disabled={active}
          onChange={(e) => { setAec(e.target.value === '1'); write(AEC_KEY, e.target.value); }}>
          <option value="1">Aktif — disarankan tanpa headset</option>
          <option value="0">Mati — uji: suara bisa lebih keras, tetapi Bu Sari bisa mendengar dirinya sendiri</option>
        </select>
      </label>

      <label className="small row" style={{ gap: 6 }}>
        <input type="checkbox" checked={saveData} data-testid="live-save-data"
          onChange={(e) => { setSaveData(e.target.checked); write(SAVE_KEY, e.target.checked ? '1' : '0'); }} />
        Hemat data: audio tidak dikirim saat kamu diam (awal ucapan tetap terkirim)
      </label>

      <label className="small">Deteksi menyela di perangkat (bila HP meredam suaramu saat Bu Sari berbicara)
        <select className="input" value={bargeMode} data-testid="live-barge-mode"
          onChange={(e) => { setBargeMode(e.target.value); write(BARGE_KEY, e.target.value); }}>
          <option value="shadow">Uji — hanya dicatat</option>
          <option value="on">Aktif — hentikan Bu Sari saat kamu bicara</option>
          <option value="off">Mati — hanya deteksi server</option>
        </select>
      </label>

      <TechInfo metrics={live.metrics} status={state.status} />

      <form className="ask-input" onSubmit={send}>
        <input className="input" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Atau ketik pertanyaan…"
          aria-label="Ketik pertanyaan untuk Bu Sari (mode Live)" disabled={!state.connected} data-testid="live-text" />
        <button type="submit" className="btn secondary" disabled={!state.connected || !text.trim()} data-testid="live-send">Kirim</button>
      </form>
    </div>
  );
}
