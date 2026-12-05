// Avatar siswa: foto (hanya di perangkat ini) → avatar kartun pilihan → huruf awal nama.
import { AvatarArt } from './avatars.jsx';
import { useProfile } from './profileStore.js';

export default function StudentAvatar({ student, size = 44, className = '' }) {
  const profile = useProfile(student?.code);
  const style = { width: size, height: size };
  if (profile.photo) {
    return <img className={`avatar avatar-photo ${className}`} style={style} src={profile.photo} alt="" aria-hidden="true" />;
  }
  if (profile.avatar) {
    return <span className={`avatar avatar-art ${className}`} style={style} aria-hidden="true"><AvatarArt id={profile.avatar} size={size} /></span>;
  }
  const initial = (student?.nickname || student?.code || '?').trim().charAt(0).toUpperCase();
  return <span className={`avatar avatar-initial ${className}`} style={{ ...style, fontSize: size * 0.42 }} aria-hidden="true">{initial}</span>;
}
