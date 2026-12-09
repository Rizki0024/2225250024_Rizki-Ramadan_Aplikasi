import { describe, expect, it } from 'vitest';
import { previewApiUrl } from '../../vite.config.js';

describe('alamat backend staging (Vercel Preview)', () => {
  it('produksi & lokal: tidak diubah', () => {
    expect(previewApiUrl({ VERCEL_ENV: 'production', VERCEL_BRANCH_URL: 'belajar-kubus-balok-git-main-rizki-ae58.vercel.app' })).toBe(null);
    expect(previewApiUrl({})).toBe(null);
  });
  it('preview: backend Preview pada branch yang sama', () => {
    expect(previewApiUrl({ VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'belajar-kubus-balok-git-stg-rizki-ae58.vercel.app' }))
      .toBe('https://kubus-balok-api-git-stg-rizki-ae58.vercel.app');
    expect(previewApiUrl({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'Stg_Suara' }))
      .toBe('https://kubus-balok-api-git-stg-suara-rizki-ae58.vercel.app');
  });
  it('preview tanpa info branch: gagal aman, bukan backend produksi', () => {
    expect(previewApiUrl({ VERCEL_ENV: 'preview' })).toMatch(/\.invalid$/);
  });
});
