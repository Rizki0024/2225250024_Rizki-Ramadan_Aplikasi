import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import Page from '../components/Layout.jsx';
import { ErrorBox, Loading, ProcessBadge, Stars } from '../components/common.jsx';
import { AnimatedStars, CardLink, Stagger } from '../components/motion.jsx';
import Icon from '../components/Icon.jsx';
import WeekChart from '../features/progress/WeekChart.jsx';
import { summarize } from '../features/progress/progress.js';
import { BookArt, CubeArt, TrophyArt } from '../features/illustrations/Illustrations.jsx';
import { motion } from 'motion/react';
import { LEVELS } from '../features/practice/generators.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { api } from '../services/api.js';
import { formatDateTime, formatDuration } from '../utils/number.js';
import ReviewItem, { formatClockSec, isStagedEval, STAGED_MAX, stagedPoints } from '../features/quiz/ReviewItem.jsx';

const levelTitle = (id) => LEVELS.find((l) => l.id === id)?.title || id;
const attemptTitle = (a) => (a.mode === 'evaluasi' ? 'Evaluasi' : `Latihan: ${levelTitle(a.level)}`);

function useLoad(fetcher) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const run = useCallback(() => {
    setError(null);
    fetcher().then(setData).catch(setError);
  }, [fetcher]);
  useEffect(() => { run(); }, [run]);
  return { data, error, retry: run };
}

export function ResultList() {
  const { student } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['evaluasi', 'latihan'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'semua';
  const [tab, setTab] = useState(initialTab);
  const { data, error, retry } = useLoad(api.attempts);
  useEffect(() => {
    const requested = searchParams.get('tab');
    setTab(['evaluasi', 'latihan'].includes(requested) ? requested : 'semua');
  }, [searchParams]);
  useEffect(() => {
    // Chrome Android can restore this route from its back/forward cache without remounting it.
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') retry();
    };
    window.addEventListener('pageshow', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('pageshow', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [retry]);
  const evals = data?.filter((a) => a.mode === 'evaluasi') || [];
  const practices = data?.filter((a) => a.mode === 'latihan') || [];
  const filtered = data ? (tab === 'evaluasi' ? evals : tab === 'latihan' ? practices : data) : [];
  const best = evals.length ? Math.max(...evals.map((a) => a.score)) : null;
  const plan = summarize(student.code, data);

  function chooseTab(next) {
    setTab(next);
    if (next === 'semua') setSearchParams({}, { replace: true });
    else setSearchParams({ tab: next }, { replace: true });
  }

  return (
    <Page title="Hasil Belajar">
      <div className="card stack">
        <div className="row between">
          <div>
            <h1 style={{ marginBottom: 0 }}>{student.nickname}</h1>
            <span className="muted">Kode {student.code}{student.class_name ? ` · Kelas ${student.class_name}` : ''}</span>
          </div>
          {best !== null ? (
            <div className="center"><div className="small muted">Nilai evaluasi terbaik</div><div className="score-big" style={{ fontSize: '2rem' }}>{Math.round(best)}</div></div>
          ) : null}
        </div>
      </div>
      <h2 style={{ marginBottom: 0 }}>Rencana belajar</h2>
      <Stagger className="plan-tiles">
        <CardLink to="/materi" className="plan-tile bg-lilac">
          <span className="tile-go" aria-hidden="true"><Icon name="arrow" size={18} /></span>
          <span className="tile-art"><BookArt size={40} /></span>
          <span><span className="tile-label">Materi dibuka</span><br /><span className="tile-num">{plan.read}<small>/ 4</small></span></span>
        </CardLink>
        <CardLink to="/kelas" className="plan-tile bg-blue">
          <span className="tile-go" aria-hidden="true"><Icon name="arrow" size={18} /></span>
          <span className="tile-art"><CubeArt size={40} /></span>
          <span><span className="tile-label">Kelas guru selesai</span><br /><span className="tile-num">{plan.lessons}<small>/ 4</small></span></span>
        </CardLink>
        <CardLink to="/latihan" className="plan-tile bg-yellow">
          <span className="tile-go" aria-hidden="true"><Icon name="arrow" size={18} /></span>
          <span className="tile-art"><TrophyArt size={40} /></span>
          <span><span className="tile-label">Bintang latihan</span><br /><span className="tile-num">{plan.totalStars}<small>/ {plan.maxStars}</small></span></span>
        </CardLink>
      </Stagger>
      <div className="card stack">
        <div className="row between"><strong>Rata-rata progres</strong><span className="pct" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--blue-900)' }}>{plan.percent}%</span></div>
        <div className="slider-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={plan.percent} aria-label="Rata-rata progres">
          <motion.div className="slider-fill" initial={{ width: 0 }} animate={{ width: `${plan.percent}%` }} transition={{ duration: 0.8 }} />
          <motion.div className="slider-thumb" initial={{ left: '15px' }} animate={{ left: `calc(15px + (100% - 30px) * ${plan.percent / 100})` }} transition={{ duration: 0.8 }} />
        </div>
      </div>
      <div className="card stack">
        <div className="row between"><strong>Aktivitas 7 hari terakhir</strong><span className="small muted">latihan + evaluasi</span></div>
        <WeekChart attempts={data} />
      </div>
      {error ? <ErrorBox error={error} onRetry={retry} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && data.length === 0 ? (
        <div className="card center stack">
          <p>{tab === 'evaluasi' ? 'Belum ada riwayat evaluasi.' : tab === 'latihan' ? 'Belum ada riwayat latihan.' : 'Belum ada riwayat. Yuk mulai belajar!'}</p>
          <Link className="btn" to={tab === 'evaluasi' ? '/evaluasi' : '/latihan'}>{tab === 'evaluasi' ? 'Mulai evaluasi' : 'Mulai latihan'}</Link>
        </div>
      ) : null}
      {data && data.length ? (
        <div className="stack">
          <div className="row between">
            <h2 style={{ marginBottom: 0 }}>Riwayat</h2>
            <div className="row" role="tablist" aria-label="Filter riwayat">
              {[
                ['semua', `Semua (${data.length})`],
                ['evaluasi', `Evaluasi (${evals.length})`],
                ['latihan', `Latihan (${practices.length})`],
              ].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id}
                  className={`btn small${tab === id ? '' : ' secondary'}`} onClick={() => chooseTab(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {filtered.length ? (
            <Stagger className="stack" key={tab}>
              {filtered.map((a) => (
                <CardLink key={a.id} to={`/hasil/${a.id}`} className="list-link">
                  <span className="grow">
                    <strong>{attemptTitle(a)}</strong>
                    <span>{formatDateTime(a.submitted_at || a.started_at)} · {formatDuration(a.duration_seconds)}</span>
                    <span style={{ display: 'block' }}>{isStagedEval(a) ? `Skor ${stagedPoints(a)} dari ${STAGED_MAX}` : <>Benar {a.correct_count} · Salah {a.wrong_count}</>}{a.mode === 'latihan' ? ' · ' : ''}{a.mode === 'latihan' ? <Stars count={a.stars || 0} /> : null}</span>
                  </span>
                  <strong style={{ fontSize: '1.4rem', color: 'var(--blue-800)' }}>{Math.round(a.score)}</strong>
                </CardLink>
              ))}
            </Stagger>
          ) : (
            <div className="card center stack">
              <p style={{ margin: 0 }}>{tab === 'evaluasi' ? 'Belum ada riwayat evaluasi.' : 'Belum ada riwayat latihan.'}</p>
              <Link className="btn" to={tab === 'evaluasi' ? '/evaluasi' : '/latihan'}>
                {tab === 'evaluasi' ? 'Mulai evaluasi' : 'Mulai latihan'}
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </Page>
  );
}

const cheer = (score) => (score >= 75 ? 'Hebat' : score >= 50 ? 'Bagus' : 'Tetap semangat');

export function ResultDetail() {
  const { student } = useAuth();
  const { id } = useParams();
  const location = useLocation();
  const fresh = location.state?.result;
  const fetcher = useCallback(() => (fresh ? Promise.resolve(null) : api.attempt(id)), [id, fresh]);
  const { data: fetched, error, retry } = useLoad(fetcher);
  const data = fresh ? { ...fresh, mode: 'evaluasi' } : fetched;

  return (
    <Page title="Hasil" back="/hasil">
      {error ? <ErrorBox error={error} onRetry={retry} /> : null}
      {!data && !error ? <Loading /> : null}
      {data ? (
        <>
          {location.state?.fresh ? <div className="alert ok">Evaluasi berhasil dikumpulkan dan tersimpan.</div> : null}
          <div className="card result-card">
            <div className="result-hero">
              <span className="float-y" style={{ display: 'inline-block' }}><TrophyArt size={96} /></span>
              <h1 className="who">{cheer(data.score)}, {student.nickname}!</h1>
              {data.mode === 'latihan' ? <div><span className="small muted">Latihan: {levelTitle(data.level)}</span><br /><AnimatedStars count={data.stars || 0} big /></div> : null}
              <div style={{ fontWeight: 900 }}>Nilai Akhir</div>
              <div className="score-big">{Math.round(data.score)}</div>
            </div>
            <div className="result-stats">
              {data.review?.some((i) => i.type === 'staged') ? (
                <>
                  <div className="row"><span><span className="dot" style={{ background: '#22c55e' }} />Skor tahap</span><strong>{data.review.reduce((n, i) => n + (i.points || 0), 0)} / {data.review.reduce((n, i) => n + (i.max_points || 0), 0)}</strong></div>
                  {data.review.map((i) => (
                    <div key={i.position} className="row small"><span><ProcessBadge process={i.process} /></span><strong>{i.points} / {i.max_points}</strong></div>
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
            <div className="btn-row" style={{ gridColumn: '1 / -1' }}>
              <button type="button" className="btn" onClick={() => document.getElementById('pembahasan')?.scrollIntoView({ behavior: 'smooth' })}>Lihat Pembahasan</button>
              <Link className="btn secondary" to="/beranda">Kembali ke Beranda</Link>
            </div>
          </div>
          <h2 id="pembahasan">Pembahasan</h2>
          <div className="stack">
            {data.review.map((item) => <ReviewItem key={item.position} item={item} />)}
          </div>
          <div className="btn-row">
            <Link className="btn" to="/hasil">Riwayat</Link>
            <Link className="btn secondary" to="/beranda">Beranda</Link>
          </div>
        </>
      ) : null}
    </Page>
  );
}
