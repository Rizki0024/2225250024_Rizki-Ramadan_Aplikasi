import { beforeEach, describe, expect, it } from 'vitest';
import { buildEvaluationsCsv, clearAdminSession, loadAdminSession, saveAdminSession } from './adminSession.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe('adminSession', () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
  });

  it('menyimpan, membaca, dan menghapus sesi guru secara terpisah', () => {
    saveAdminSession({ token: 'adm-tok', expires_at: new Date(Date.now() + 60_000).toISOString() });
    expect(loadAdminSession()).toEqual(expect.objectContaining({ token: 'adm-tok', role: 'admin' }));
    expect(localStorage.getItem('kb_session')).toBeNull();
    clearAdminSession();
    expect(loadAdminSession()).toBeNull();
  });

  it('menghapus sesi guru yang sudah kedaluwarsa', () => {
    saveAdminSession({ token: 'old-tok', expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(loadAdminSession()).toBeNull();
  });

  it('membangun CSV rekap evaluasi dengan format dan escaping aman', () => {
    const csv = buildEvaluationsCsv([
      {
        student_code: 'KB-001',
        student_nickname: 'Rizki, S.',
        class_name: 'VIII-A',
        score: 75,
        total_questions: 4,
        duration_seconds: 320,
        submitted_at: '2026-12-09T03:00:00Z',
        timed_out: false,
      },
    ]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Kode Siswa,Nama,Kelas,Nilai,Skor Tahap');
    expect(lines[1]).toContain('KB-001,"Rizki, S.",VIII-A,75,18 / 24,320,2026-12-09T03:00:00Z,Tepat waktu');
  });
});
