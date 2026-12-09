// Halaman pertama setelah masuk dengan kode: isi nama & kelas, pilih avatar (bisa diubah lagi di Pengaturan).
import { useLocation, useNavigate } from 'react-router-dom';
import Page from '../components/Layout.jsx';
import ProfileForm from '../features/profile/ProfileForm.jsx';
import Teacher from '../features/characters/BuSari.jsx';

export default function ProfileSetup() {
  const navigate = useNavigate();
  const location = useLocation();
  const next = location.state?.from && location.state.from !== '/profil-awal' ? location.state.from : '/beranda';
  return (
    <Page title="Kenalan dulu, yuk" header={false}>
      <div className="card stack setup-card">
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <Teacher size={86} expression="happy" pose="wave" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Halo! Kenalan dulu, yuk</h1>
            <p className="muted small" style={{ margin: '4px 0 0' }}>Isi nama dan kelasmu. Nanti bisa diubah di Pengaturan.</p>
          </div>
        </div>
        <ProfileForm submitLabel="Simpan & mulai belajar" onSaved={() => navigate(next, { replace: true })} />
      </div>
    </Page>
  );
}
