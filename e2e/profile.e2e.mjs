// Uji profil siswa: setelah masuk dengan kode → isi nama & kelas (+ avatar kartun/foto opsional), dapat diubah di
// Pengaturan. Nama & kelas disimpan di server; avatar/foto hanya di perangkat. Di akhir, nama & kelas dikembalikan.
//   BASE=http://localhost:5173 node profile.e2e.mjs
import { chromium, devices } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:5173';
const results = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

async function login(p, code = 'KB-001', pin = '1234') {
  await p.goto(`${BASE}/masuk`);
  await p.fill('#code', code); await p.fill('#pin', pin);
  await p.getByRole('button', { name: 'Masuk' }).click();
}

try {
  // ---- halaman awal setelah masuk ----
  await login(page);
  await page.waitForURL('**/profil-awal', { timeout: 30000 });
  ok('P1 Setelah masuk dengan kode → halaman isi nama & kelas', true);
  const original = { name: await page.getByTestId('profile-name').inputValue(), cls: await page.getByTestId('profile-class').inputValue() };
  ok('P2 Nama & kelas terisi dari data siswa', original.name.length > 0, `("${original.name}", "${original.cls}")`);
  await page.goto(`${BASE}/beranda`);
  const back = await page.waitForURL('**/profil-awal', { timeout: 15000 }).then(() => true, () => false);
  await page.getByTestId('profile-name').waitFor();
  ok('P3 Belum mengisi profil → halaman lain diarahkan kembali ke isi profil', back, `(${page.url()})`);

  await page.getByTestId('profile-name').fill('A');
  await page.getByTestId('profile-save').click();
  ok('P4 Nama terlalu pendek ditolak dengan pesan jelas', await page.getByRole('alert').filter({ hasText: 'minimal 2' }).isVisible());

  await page.getByTestId('profile-name').fill('Siti Aisyah');
  await page.getByTestId('profile-class').fill('viii-b');
  await page.getByTestId('avatar-panda').click();
  await page.getByTestId('profile-save').click();
  await page.waitForURL('**/beranda', { timeout: 20000 });
  const seen = (loc) => loc.first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  ok('P5 Simpan → masuk beranda dengan nama baru', await seen(page.getByText('Siti Aisyah')));
  ok('P6 Kelas tersimpan (huruf besar)', await seen(page.getByText('VIII-B')));
  ok('P7 Avatar kartun tampil di header', await seen(page.locator('.topbar-avatar .avatar-art')));

  await page.reload();
  ok('P8 Muat ulang: tidak diminta isi profil lagi', !page.url().includes('/profil-awal') && await seen(page.getByText('Siti Aisyah')));

  // ---- ubah di Pengaturan + foto opsional ----
  await page.goto(`${BASE}/pengaturan`);
  await page.getByTestId('profile-name').waitFor();
  ok('P9 Profil dapat diubah di Pengaturan (terisi nama sekarang)', (await page.getByTestId('profile-name').inputValue()) === 'Siti Aisyah');
  await page.getByTestId('profile-name').fill('Siti');
  await page.getByTestId('profile-photo-input').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('profile-photo-preview').waitFor({ timeout: 10000 });
  await page.getByTestId('profile-save').click();
  await page.getByText('Profil tersimpan.').waitFor({ timeout: 10000 });
  ok('P10 Foto opsional tersimpan & tampil di header', await page.locator('.topbar-avatar img.avatar-photo').count() === 1);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('kb_profile_KB-001') || '{}'));
  ok('P11 Foto hanya di perangkat (diperkecil, data JPEG lokal)', /^data:image\/jpeg/.test(stored.photo || '') && stored.photo.length < 40000, `(${(stored.photo || '').length} karakter)`);
  await page.goto(`${BASE}/profil`);
  ok('P12 Halaman Profil memakai nama & foto baru', await page.getByRole('heading', { name: 'Siti' }).isVisible() && await page.locator('img.avatar-photo').count() > 0);

  await page.goto(`${BASE}/pengaturan`);
  await page.getByRole('button', { name: 'Hapus foto, pakai kartun' }).click();
  await page.getByTestId('avatar-singa').click();
  await page.getByTestId('profile-save').click();
  await page.getByText('Profil tersimpan.').waitFor({ timeout: 10000 });
  ok('P13 Hapus foto → kembali ke avatar kartun', await page.locator('.topbar-avatar img').count() === 0 && await page.locator('[aria-label="Avatar Singa"]').count() > 0);

  // ---- akun lain di perangkat yang sama ----
  await page.evaluate(() => localStorage.removeItem('kb_session'));
  await login(page, 'KB-002', '2345');
  await page.waitForURL('**/profil-awal', { timeout: 30000 });
  ok('P14 Akun lain di perangkat yang sama tetap diminta isi profilnya sendiri', true);

  ok('P15 Tidak ada galat JavaScript', errors.length === 0, errors.join(' | '));
} finally {
  // kembalikan nama & kelas KB-001 (data uji) seperti semula
  try {
    const api = process.env.API_URL || 'http://localhost:8000';
    const r = await fetch(`${api}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ code: 'KB-001', pin: '1234' }) });
    const { token } = await r.json();
    await fetch(`${api}/api/auth/profile`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Origin: BASE },
      body: JSON.stringify({ nickname: 'Elang', class_name: 'VIII-A' }) });
    console.log('(data uji KB-001 dikembalikan: Elang, VIII-A)');
  } catch (e) { console.log('(GAGAL mengembalikan data uji KB-001:', e.message, ')'); }
  await browser.close();
}
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`);
process.exit(results.every(Boolean) ? 0 : 1);
