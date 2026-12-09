// Profil tampilan per siswa yang disimpan HANYA di perangkat ini (localStorage):
//   { done: profil awal sudah diisi, avatar: id avatar kartun | null, photo: dataURL foto kecil | null }
// Nama & kelas disimpan di server (kolom nickname/class_name). Foto TIDAK pernah diunggah ke server.
import { useEffect, useState } from 'react';
import { load, remove, save } from '../../utils/storage.js';

export const PROFILE_EVENT = 'kb:profile';
const EMPTY = { done: false, avatar: null, photo: null };

export const profileKey = (code) => `kb_profile_${String(code || '').toUpperCase()}`;

export function readProfile(code) {
  if (!code) return { ...EMPTY };
  const p = load(profileKey(code), null);
  return p && typeof p === 'object' ? { ...EMPTY, ...p } : { ...EMPTY };
}

export function writeProfile(code, patch) {
  const next = { ...readProfile(code), ...patch };
  save(profileKey(code), next);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PROFILE_EVENT, { detail: { code } }));
  return next;
}

export function clearPhoto(code) {
  return writeProfile(code, { photo: null });
}

export function forgetProfile(code) {
  remove(profileKey(code));
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PROFILE_EVENT, { detail: { code } }));
}

/** Hook: profil tampilan siswa, ikut berubah bila disimpan dari halaman lain. */
export function useProfile(code) {
  const [profile, setProfile] = useState(() => readProfile(code));
  useEffect(() => {
    setProfile(readProfile(code));
    const on = (e) => { if (!e.detail?.code || e.detail.code === code) setProfile(readProfile(code)); };
    window.addEventListener(PROFILE_EVENT, on);
    return () => window.removeEventListener(PROFILE_EVENT, on);
  }, [code]);
  return profile;
}
