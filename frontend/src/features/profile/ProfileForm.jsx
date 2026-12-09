// Formulir profil siswa: nama & kelas (disimpan di server), avatar kartun atau foto (hanya di perangkat ini).
// Dipakai di halaman awal setelah masuk (/profil-awal) dan di Pengaturan.
import { useRef, useState } from 'react';
import { api } from '../../services/api.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { AVATARS, AvatarArt } from './avatars.jsx';
import { fileToAvatarDataUrl, validatePhotoFile } from './photo.js';
import { readProfile, writeProfile } from './profileStore.js';

const CLASS_SUGGESTIONS = ['VII-A', 'VII-B', 'VIII-A', 'VIII-B', 'VIII-C', 'IX-A', 'IX-B'];

export default function ProfileForm({ submitLabel = 'Simpan', onSaved }) {
  const { student, updateStudent } = useAuth();
  const stored = readProfile(student?.code);
  const [nickname, setNickname] = useState(student?.nickname || '');
  const [className, setClassName] = useState(student?.class_name || '');
  const [avatar, setAvatar] = useState(stored.avatar || (stored.photo ? null : AVATARS[0].id));
  const [photo, setPhoto] = useState(stored.photo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef(null);

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const problem = validatePhotoFile(file);
    if (problem) { setError(problem); return; }
    try {
      setError('');
      setPhoto(await fileToAvatarDataUrl(file));
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setSaved(false);
    const name = nickname.trim();
    if (name.length < 2) { setError('Isi namamu (minimal 2 huruf).'); return; }
    setBusy(true);
    try {
      const updated = await api.updateProfile({ nickname: name, class_name: className.trim() });
      updateStudent(updated);
      writeProfile(updated.code, { done: true, avatar: photo ? null : avatar, photo: photo || null });
      setSaved(true);
      onSaved?.(updated);
    } catch (err) {
      setError(err.message || 'Profil belum tersimpan. Coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack profile-form" onSubmit={submit} noValidate>
      <label className="field">
        <span className="field-label">Nama panggilan</span>
        <input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40}
          autoComplete="nickname" placeholder="Contoh: Siti" data-testid="profile-name" required />
      </label>
      <label className="field">
        <span className="field-label">Kelas</span>
        <input className="input" value={className} onChange={(e) => setClassName(e.target.value)} maxLength={20}
          list="class-suggestions" placeholder="Contoh: VIII-A" data-testid="profile-class" />
        <datalist id="class-suggestions">{CLASS_SUGGESTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      </label>

      <fieldset className="field avatar-picker">
        <legend className="field-label">Pilih gambar profil</legend>
        <div className="avatar-grid" role="radiogroup" aria-label="Avatar kartun">
          {AVATARS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={!photo && avatar === a.id} aria-label={a.name}
              className={`avatar-choice${!photo && avatar === a.id ? ' selected' : ''}`} data-testid={`avatar-${a.id}`}
              onClick={() => { setAvatar(a.id); setPhoto(null); }}>
              <AvatarArt id={a.id} size={58} title={a.name} />
            </button>
          ))}
        </div>
        <div className="photo-row">
          {photo ? <img src={photo} alt="Foto profil" className="photo-preview" data-testid="profile-photo-preview" /> : null}
          <div className="stack" style={{ gap: 6 }}>
            <button type="button" className="btn secondary small" onClick={() => fileRef.current?.click()}>
              {photo ? 'Ganti foto' : 'Pakai foto sendiri (opsional)'}
            </button>
            {photo ? <button type="button" className="btn ghost small" onClick={() => setPhoto(null)}>Hapus foto, pakai kartun</button> : null}
            <span className="small muted">Foto hanya disimpan di perangkat ini dan tidak diunggah ke server.</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} data-testid="profile-photo-input" />
        </div>
      </fieldset>

      {error ? <div className="alert error small" role="alert">{error}</div> : null}
      {saved && !onSaved ? <div className="alert ok small" role="status">Profil tersimpan.</div> : null}
      <button type="submit" className="btn block" disabled={busy} data-testid="profile-save">{busy ? 'Menyimpan…' : submitLabel}</button>
    </form>
  );
}
