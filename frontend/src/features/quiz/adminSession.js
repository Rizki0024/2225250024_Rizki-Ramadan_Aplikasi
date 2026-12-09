import { ADMIN_SESSION_KEY } from '../../services/api.js';
import { load, remove, save } from '../../utils/storage.js';

export function loadAdminSession() {
  const s = load(ADMIN_SESSION_KEY);
  if (!s?.token) return null;
  if (s.expires_at && new Date(s.expires_at).getTime() <= Date.now()) {
    remove(ADMIN_SESSION_KEY);
    return null;
  }
  return s;
}

export function saveAdminSession(data) {
  save(ADMIN_SESSION_KEY, { token: data.token, expires_at: data.expires_at, role: 'admin' });
}

export function clearAdminSession() {
  remove(ADMIN_SESSION_KEY);
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildEvaluationsCsv(items) {
  const header = ['Kode Siswa', 'Nama', 'Kelas', 'Nilai', 'Skor Tahap', 'Durasi (detik)', 'Waktu Dikumpulkan', 'Status Waktu'];
  const rows = (items || []).map((item) => {
    const stageScore = item.total_questions === 4 && item.score !== null && item.score !== undefined
      ? `${Math.round((item.score * 24) / 100)} / 24`
      : `${item.correct_count ?? 0} / ${item.total_questions ?? 0}`;
    return [
      item.student_code,
      item.student_nickname,
      item.class_name || '',
      item.score ?? '',
      stageScore,
      item.duration_seconds ?? '',
      item.submitted_at || item.started_at || '',
      item.timed_out ? 'Terlambat' : 'Tepat waktu',
    ].map(csvCell).join(',');
  });
  return [header.map(csvCell).join(','), ...rows].join('\r\n');
}
