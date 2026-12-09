import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PageMotion } from '../components/motion.jsx';
import Teacher from '../features/characters/BuSari.jsx';
import { loadAdminSession, saveAdminSession } from '../features/quiz/adminSession.js';
import { api } from '../services/api.js';

export default function AdminLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { document.title = 'Masuk Guru · Belajar Kubus dan Balok'; }, []);

  if (loadAdminSession() && !busy) return <Navigate to="/guru" replace />;

  const notice = location.state?.notice || '';

  async function onSubmit(e) {
    e.preventDefault();
    if (!password.trim()) {
      setError('Kata sandi guru wajib diisi.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const data = await api.adminLogin(password);
      saveAdminSession(data);
      navigate('/guru', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <PageMotion>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/masuk" className="icon-btn" aria-label="Kembali"><Icon name="back" /></Link>
          <div className="topbar-title">Masuk Guru / Admin</div>
        </div>
      </header>
      <main className="page">
        <div className="container" style={{ maxWidth: 440 }}>
          <form className="card stack" onSubmit={onSubmit} noValidate>
            <div className="center"><Teacher size={110} expression={error ? 'thinking' : 'happy'} pose={error ? 'think' : 'wave'} /></div>
            <h1>Rekap Evaluasi Guru</h1>
            <p className="small muted" style={{ margin: 0 }}>
              Halaman khusus guru/admin untuk melihat riwayat dan rincian jawaban evaluasi seluruh siswa.
            </p>
            {notice ? <div className="alert warn">{notice}</div> : null}
            <div className="field">
              <label htmlFor="admin-password">Kata sandi guru</label>
              <input id="admin-password" className="input" type="password" autoComplete="current-password"
                placeholder="Masukkan kata sandi guru" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error ? <div className="alert error" role="alert">{error}</div> : null}
            <button type="submit" className="btn block" disabled={busy}>{busy ? 'Memproses…' : 'Masuk'}</button>
            <p className="small center" style={{ margin: 0 }}><Link to="/masuk">← Masuk sebagai siswa</Link></p>
          </form>
        </div>
      </main>
    </PageMotion>
  );
}
