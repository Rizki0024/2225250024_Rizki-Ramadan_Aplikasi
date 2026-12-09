import { describe, expect, it, vi } from 'vitest';
import {
  buildEvaluationPayload, evaluationArchiveKey, isOutdatedEvaluation, mergeSavedAnswers, submitWithRecovery,
} from './evaluationSubmit.js';

describe('legacy evaluation sessions', () => {
  it('recognizes old question banks and uses a per-attempt archive key', () => {
    expect(isOutdatedEvaluation({ questions: Array.from({ length: 10 }, (_, i) => ({ id: `old-${i}` })) })).toBe(true);
    expect(isOutdatedEvaluation({ questions: Array.from({ length: 4 }, (_, i) => ({ id: `new-${i}` })) })).toBe(false);
    expect(evaluationArchiveKey('KB-001', 'attempt-1')).toBe('kb_eval_archive_KB-001_attempt-1');
  });
});

describe('buildEvaluationPayload', () => {
  it('memformat jawaban tunggal dan bertahap serta menyaring soal aktif', () => {
    const payload = buildEvaluationPayload(
      {
        q1: { t1: 'A', t2: '100' },
        q2: '216',
        q3: '',
        q4: {},
        old_q: '999',
      },
      new Set(['q1', 'q2', 'q3', 'q4']),
    );
    expect(payload).toEqual([
      { question_id: 'q1', answer: '{"t1":"A","t2":"100"}' },
      { question_id: 'q2', answer: '216' },
      { question_id: 'q3', answer: null },
      { question_id: 'q4', answer: null },
    ]);
  });
});

describe('mergeSavedAnswers', () => {
  const serverAttempt = {
    attempt_id: 'new-id',
    questions: [{ id: 'q1' }, { id: 'q2' }],
  };

  it('mempertahankan jawaban jika attemptId sama', () => {
    const res = mergeSavedAnswers(
      { attemptId: 'new-id', deadline: 100, answers: { q1: { t1: 'A' }, stale: 'x' } },
      serverAttempt,
      200,
    );
    expect(res).toEqual({ q1: { t1: 'A' } });
  });

  it('mempertahankan jawaban jika attemptId berganti (mis. server /tmp reset) dan waktu belum habis', () => {
    const res = mergeSavedAnswers(
      { attemptId: 'old-id', deadline: 5000, answers: { q1: { t1: 'B' }, q2: '42' } },
      serverAttempt,
      1000,
    );
    expect(res).toEqual({ q1: { t1: 'B' }, q2: '42' });
  });

  it('mengosongkan jawaban jika attemptId berbeda dan deadline sudah lewat', () => {
    const res = mergeSavedAnswers(
      { attemptId: 'old-id', deadline: 500, answers: { q1: { t1: 'B' } } },
      serverAttempt,
      1000,
    );
    expect(res).toEqual({});
  });
});

describe('submitWithRecovery', () => {
  const freshAttempt = {
    attempt_id: 'fresh-1',
    resumed: false,
    server_time: '2026-12-09T03:00:00Z',
    expires_at: '2026-12-09T03:30:00Z',
    questions: [{ id: 'q1' }, { id: 'q2' }],
  };

  it('mengembalikan hasil langsung bila submit pertama berhasil', async () => {
    const api = {
      submitEvaluation: vi.fn().mockResolvedValue({ attempt_id: 'a1', score: 100 }),
      startEvaluation: vi.fn(),
    };
    const out = await submitWithRecovery({ api, attemptId: 'a1', answers: { q1: 'A' } });
    expect(out).toEqual({ kind: 'submitted', result: { attempt_id: 'a1', score: 100 } });
    expect(api.startEvaluation).not.toHaveBeenCalled();
  });

  it('memulihkan error 404 dengan meminta sesi baru lalu mengirim ulang jawaban tersimpan', async () => {
    const err404 = Object.assign(new Error('Data evaluasi tidak ditemukan.'), { status: 404 });
    const api = {
      submitEvaluation: vi.fn()
        .mockRejectedValueOnce(err404)
        .mockResolvedValueOnce({ attempt_id: 'fresh-1', score: 85 }),
      startEvaluation: vi.fn().mockResolvedValue(freshAttempt),
    };
    const onSessionUpdate = vi.fn();

    const out = await submitWithRecovery({
      api,
      attemptId: 'lost-id',
      answers: { q1: { t1: 'A' }, obsolete: 'ignored' },
      onSessionUpdate,
      now: () => new Date('2026-12-09T03:00:00Z').getTime(),
    });

    expect(api.startEvaluation).toHaveBeenCalledTimes(1);
    expect(onSessionUpdate).toHaveBeenCalledWith(expect.objectContaining({
      attemptId: 'fresh-1',
      questions: freshAttempt.questions,
    }));
    expect(api.submitEvaluation).toHaveBeenNthCalledWith(2, 'fresh-1', [
      { question_id: 'q1', answer: '{"t1":"A"}' },
    ]);
    expect(out).toEqual({ kind: 'submitted', result: { attempt_id: 'fresh-1', score: 85 } });
  });

  it('memperbarui sesi ke attempt baru meski pengiriman ulang gagal karena jaringan', async () => {
    const err404 = Object.assign(new Error('Data evaluasi tidak ditemukan.'), { status: 404 });
    const netErr = Object.assign(new Error('Offline'), { status: 0 });
    const api = {
      submitEvaluation: vi.fn()
        .mockRejectedValueOnce(err404)
        .mockRejectedValueOnce(netErr),
      startEvaluation: vi.fn().mockResolvedValue(freshAttempt),
    };
    const onSessionUpdate = vi.fn();

    await expect(submitWithRecovery({
      api,
      attemptId: 'lost-id',
      answers: { q1: 'A' },
      onSessionUpdate,
    })).rejects.toThrow('Offline');

    expect(onSessionUpdate).toHaveBeenCalledWith(expect.objectContaining({ attemptId: 'fresh-1' }));
  });

  it('mengenali status 400 sebagai sudah dikumpulkan tanpa memanggil startEvaluation', async () => {
    const err400 = Object.assign(new Error('Evaluasi ini sudah dikumpulkan.'), { status: 400 });
    const api = {
      submitEvaluation: vi.fn().mockRejectedValueOnce(err400),
      startEvaluation: vi.fn(),
    };

    const out = await submitWithRecovery({ api, attemptId: 'a1', answers: { q1: 'A' } });
    expect(out).toEqual({ kind: 'already_submitted', attemptId: 'a1' });
    expect(api.startEvaluation).not.toHaveBeenCalled();
  });

  it('tidak memanggil startEvaluation untuk galat jaringan/server non-404', async () => {
    const err500 = Object.assign(new Error('Server error'), { status: 500 });
    const api = {
      submitEvaluation: vi.fn().mockRejectedValueOnce(err500),
      startEvaluation: vi.fn(),
    };

    await expect(submitWithRecovery({ api, attemptId: 'a1', answers: { q1: 'A' } })).rejects.toThrow('Server error');
    expect(api.startEvaluation).not.toHaveBeenCalled();
  });
});
