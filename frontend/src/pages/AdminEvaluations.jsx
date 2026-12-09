import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { ErrorBox, Loading, ProcessBadge } from '../components/common.jsx';
import { PageMotion } from '../components/motion.jsx';
import { buildEvaluationsCsv, clearAdminSession, loadAdminSession } from '../features/quiz/adminSession.js';
import ReviewItem, { formatClockSec, isStagedEval, STAGED_MAX, stagedPoints } from '../features/quiz/ReviewItem.jsx';
import { api } from '../services/api.js';
import { formatDateTime, formatDuration } from '../utils/number.js';

function AdminFrame({ title, back = null, onLogout, children }) {
  useEffect(() => { document.title = `${title} · Guru · Belajar Kubus dan Balok`; }, [title]);
  return (
    <PageMotion>
      <header className="topbar">
        <div className="container topbar-inner">
          {back ? <Link to={back} className="icon-btn" aria-label="Kembali"><Icon name="back" /></Link> : null}
          <div className="topbar-title">{title}</div>
          <div className="topbar-user">
            <span className="name">Guru / Admin</span>
            <button type="button" className="icon-btn" aria-label="Keluar" title="Keluar" onClick={onLogout}>
              <Icon name="logout" size={20} />
            </button>
          </div>
        </div>
      </header>
      <main className="page">
        <div className="container stack">{children}</div>
      </main>
    </PageMotion>
  );
}

function useAdminAuthRedirect() {
  const navigate = useNavigate();
  const logout = useCallback((notice = '') => {
    clearAdminSession();
    navigate('/guru/masuk', { replace: true, state: notice ? { notice } : undefined });
  }, [navigate]);

  useEffect(() => {
    const onExpired = () => logout('Sesi guru berakhir. Silakan masuk lagi.');
    window.addEventListener('kb:admin-auth-expired', onExpired);
    return () => window.removeEventListener('kb:admin-auth-expired', onExpired);
  }, [logout]);

  return logout;
}

export function AdminEvaluations() {
  const logout = useAdminAuthRedirect();
  const [query, setQuery] = useState('');
  const [className, setClassName] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const session = loadAdminSession();

  const load = useCallback(() => {
    if (!loadAdminSession()) return;
    setLoading(true);
    setError(null);
    api.adminEvaluations({ q: query, className })
      .then(setData)
      .catch(setError)
      .finally(() => setLoading(false));
  }, [query, className]);

  useEffect(() => { load(); }, [load]);

  if (!session) return <Navigate to="/guru/masuk" replace />;

  function downloadCsv() {
    if (!data?.items?.length) return;
    const csv = `\uFEFF${buildEvaluationsCsv(data.items)}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-evaluasi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const summary = data?.summary;
  const items = data?.items || [];

  return (
    <AdminFrame title="Rekap Evaluasi Siswa" onLogout={() => logout('')}>
      <div className="card stack">
        <div className="row between">
          <div>
            <h1 style={{ marginBottom: 4 }}>Riwayat Evaluasi Semua Siswa</h1>
            <p className="small muted" style={{ margin: 0 }}>Ketuk salah satu baris untuk melihat rincian skor dan jawaban tiap tahap.</p>
          </div>
          <div className="row">
            <button type="button" className="btn secondary small" onClick={load} disabled={loading}>Muat ulang</button>
            <button type="button" className="btn small" onClick={downloadCsv} disabled={!items.length}>Unduh CSV</button>
          </div>
        </div>

        <div className="row">
          <div className="field" style={{ flex: '2 1 220px' }}>
            <label htmlFor="admin-search">Cari kode atau nama siswa</label>
            <input id="admin-search" className="input" placeholder="Contoh: KB-001 atau Rizki" value={query}
              onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="field" style={{ flex: '1 1 150px' }}>
            <label htmlFor="admin-class">Filter kelas</label>
            <select id="admin-class" className="input" value={className} onChange={(e) => setClassName(e.target.value)}>
              <option value="">Semua kelas</option>
              {(summary?.classes || []).map((cls) => <option key={cls} value={cls}>{cls}</option>)}
            </select>
          </div>
        </div>
      </div>

      {summary ? (
        <div className="card stats">
          <div><strong>{summary.total_attempts}</strong>Pengumpulan</div>
          <div><strong>{summary.unique_students}</strong>Siswa</div>
          <div><strong>{summary.average_score !== null ? Math.round(summary.average_score) : '–'}</strong>Rata-rata</div>
          <div><strong>{summary.highest_score !== null ? Math.round(summary.highest_score) : '–'}</strong>Tertinggi</div>
        </div>
      ) : null}

      {error ? <ErrorBox error={error} onRetry={load} /> : null}
      {loading && !data ? <Loading text="Memuat rekap evaluasi…" /> : null}

      {!loading && !error && items.length === 0 ? (
        <div className="card center stack">
          <p style={{ margin: 0 }}>Belum ada evaluasi yang dikumpulkan{query || className ? ' sesuai filter ini' : ''}.</p>
          {query || className ? (
            <button type="button" className="btn secondary" onClick={() => { setQuery(''); setClassName(''); }}>Reset filter</button>
          ) : null}
        </div>
      ) : null}

      {items.length ? (
        <div className="stack">
          {items.map((item) => (
            <Link key={item.id} to={`/guru/evaluasi/${item.id}`} className="list-link">
              <span className="grow">
                <strong>{item.student_nickname} <span className="muted small">({item.student_code}{item.class_name ? ` · ${item.class_name}` : ''})</span></strong>
                <span>{formatDateTime(item.submitted_at || item.started_at)} · {formatDuration(item.duration_seconds)}{item.timed_out ? ' · Melewati waktu' : ''}</span>
                <span style={{ display: 'block' }}>
                  {isStagedEval(item) ? `Skor ${stagedPoints(item)} dari ${STAGED_MAX}` : `Benar ${item.correct_count} · Salah ${item.wrong_count}`}
                </span>
              </span>
              <strong style={{ fontSize: '1.4rem', color: 'var(--blue-800)' }}>{Math.round(item.score ?? 0)}</strong>
            </Link>
          ))}
        </div>
      ) : null}
    </AdminFrame>
  );
}

export function AdminEvaluationDetail() {
  const { id } = useParams();
  const logout = useAdminAuthRedirect();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const session = loadAdminSession();

  const load = useCallback(() => {
    if (!loadAdminSession()) return;
    setError(null);
    api.adminEvaluationDetail(id).then(setData).catch(setError);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (!session) return <Navigate to="/guru/masuk" replace />;

  return (
    <AdminFrame title="Detail Evaluasi Siswa" back="/guru" onLogout={() => logout('')}>
      {error ? <ErrorBox error={error} onRetry={load} /> : null}
      {!data && !error ? <Loading text="Memuat detail evaluasi…" /> : null}
      {data ? (
        <>
          <div className="card result-card">
            <div className="result-hero">
              <div className="small muted">Kode {data.student_code}{data.class_name ? ` · Kelas ${data.class_name}` : ''}</div>
              <h1 className="who" style={{ marginTop: 4 }}>{data.student_nickname}</h1>
              <div style={{ fontWeight: 900, marginTop: 8 }}>Nilai Akhir</div>
              <div className="score-big">{Math.round(data.score ?? 0)}</div>
              <div className="small muted">{formatDateTime(data.submitted_at || data.started_at)}</div>
            </div>
            <div className="result-stats">
              {data.review?.some((i) => i.type === 'staged') ? (
                <>
                  <div className="row">
                    <span><span className="dot" style={{ background: '#22c55e' }} />Skor tahap</span>
                    <strong>{data.review.reduce((n, i) => n + (i.points || 0), 0)} / {data.review.reduce((n, i) => n + (i.max_points || 0), 0)}</strong>
                  </div>
                  {data.review.map((i) => (
                    <div key={i.position} className="row small">
                      <span><ProcessBadge process={i.process} /></span>
                      <strong>{i.points} / {i.max_points}</strong>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div className="row"><span><span className="dot" style={{ background: '#22c55e' }} />Benar</span><strong>{data.correct_count}</strong></div>
                  <div className="row"><span><span className="dot" style={{ background: '#ef4444' }} />Salah</span><strong>{data.wrong_count}</strong></div>
                </>
              )}
              <div className="row"><span><span className="dot" style={{ background: '#3b82f6' }} />Waktu</span><strong>{formatClockSec(data.duration_seconds)}</strong></div>
              {data.timed_out ? <div className="alert warn small">Dikumpulkan setelah batas waktu.</div> : null}
            </div>
          </div>

          <h2>Rincian Jawaban &amp; Pembahasan</h2>
          <div className="stack">
            {data.review.map((item) => <ReviewItem key={item.position} item={item} />)}
          </div>
        </>
      ) : null}
    </AdminFrame>
  );
}
