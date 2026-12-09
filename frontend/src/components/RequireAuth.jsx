import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProfile } from '../features/profile/profileStore.js';

export const PROFILE_SETUP_PATH = '/profil-awal';

export default function RequireAuth({ children }) {
  const { isLoggedIn, student } = useAuth();
  const profile = useProfile(student?.code);
  const location = useLocation();
  if (!isLoggedIn) return <Navigate to="/masuk" replace state={{ from: location.pathname }} />;
  // Setelah masuk dengan kode: isi nama & kelas dulu (sekali per perangkat; dapat diubah di Pengaturan).
  if (!profile.done && location.pathname !== PROFILE_SETUP_PATH) {
    return <Navigate to={PROFILE_SETUP_PATH} replace state={{ from: location.pathname }} />;
  }
  return children;
}
