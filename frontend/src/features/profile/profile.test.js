import { beforeEach, describe, expect, it } from 'vitest';
import { centerSquare, validatePhotoFile } from './photo.js';
import { profileKey, readProfile, writeProfile } from './profileStore.js';
import { AVATAR_IDS } from './avatars.jsx';

const store = new Map();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = { dispatchEvent: () => true };
  globalThis.CustomEvent = class { constructor(t, i) { this.type = t; this.detail = i?.detail; } };
});

describe('profil siswa (di perangkat)', () => {
  it('belum diisi → done false; tersimpan per kode siswa', () => {
    expect(readProfile('KB-001')).toEqual({ done: false, avatar: null, photo: null });
    writeProfile('kb-001', { done: true, avatar: 'panda' });
    expect(readProfile('KB-001')).toMatchObject({ done: true, avatar: 'panda' });
    expect(readProfile('KB-002').done).toBe(false); // siswa lain di perangkat yang sama tidak ikut
    expect(profileKey('kb-001')).toBe('kb_profile_KB-001');
  });
  it('data rusak di penyimpanan tidak membuat galat', () => {
    store.set('kb_profile_KB-001', '{rusak');
    expect(readProfile('KB-001').done).toBe(false);
  });
});

describe('foto profil', () => {
  it('potongan persegi di tengah', () => {
    expect(centerSquare(400, 300)).toEqual({ sx: 50, sy: 0, side: 300 });
    expect(centerSquare(300, 500)).toEqual({ sx: 0, sy: 100, side: 300 });
  });
  it('validasi berkas', () => {
    expect(validatePhotoFile(null)).toMatch(/Pilih foto/);
    expect(validatePhotoFile({ type: 'application/pdf', size: 10 })).toMatch(/gambar/);
    expect(validatePhotoFile({ type: 'image/png', size: 9 * 1024 * 1024 })).toMatch(/terlalu besar/);
    expect(validatePhotoFile({ type: 'image/jpeg', size: 200000 })).toBe('');
  });
});

describe('avatar kartun', () => {
  it('8 pilihan dengan id unik', () => {
    expect(AVATAR_IDS).toHaveLength(8);
    expect(new Set(AVATAR_IDS).size).toBe(8);
  });
});
