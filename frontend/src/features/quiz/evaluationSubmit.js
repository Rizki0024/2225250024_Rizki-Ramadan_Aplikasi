/** Bangun payload jawaban evaluasi sesuai format API; filter ke soal aktif bila tersedia. */
export const CURRENT_EVALUATION_QUESTION_COUNT = 4;

export function isOutdatedEvaluation(saved, expectedCount = CURRENT_EVALUATION_QUESTION_COUNT) {
  return Boolean(saved && (!Array.isArray(saved.questions) || saved.questions.length !== expectedCount));
}

export function evaluationArchiveKey(studentCode, attemptId) {
  return `kb_eval_archive_${studentCode}_${attemptId}`;
}

export function buildEvaluationPayload(answers, allowedIds = null) {
  return Object.entries(answers || {})
    .filter(([question_id]) => !allowedIds || allowedIds.has(question_id))
    .map(([question_id, answer]) => ({
      question_id,
      answer: answer && typeof answer === 'object'
        ? (Object.keys(answer).length ? JSON.stringify(answer) : null)
        : (answer === '' || answer === undefined || answer === null ? null : String(answer)),
    }));
}

/** Pertahankan jawaban tersimpan bila attempt sama atau sesi lokal belum melewati batas waktu. */
export function mergeSavedAnswers(saved, serverAttempt, now = Date.now()) {
  if (!saved?.answers) return {};
  const sameAttempt = saved.attemptId === serverAttempt.attempt_id;
  const stillActive = typeof saved.deadline === 'number' && saved.deadline > now;
  if (!sameAttempt && !stillActive) return {};
  const allowed = new Set((serverAttempt.questions || []).map((q) => q.id));
  return Object.fromEntries(Object.entries(saved.answers).filter(([qid]) => allowed.has(qid)));
}

/**
 * Kirim jawaban evaluasi; bila server mengembalikan 404 (mis. sesi sementara hilang di server serverless),
 * minta sesi baru lalu kirim ulang jawaban yang sudah tersimpan di perangkat.
 */
export async function submitWithRecovery({ api, attemptId, answers, onSessionUpdate, now = Date.now }) {
  try {
    const result = await api.submitEvaluation(attemptId, buildEvaluationPayload(answers));
    return { kind: 'submitted', result };
  } catch (e) {
    if (e.status === 400) return { kind: 'already_submitted', attemptId };
    if (e.status !== 404) throw e;

    const fresh = await api.startEvaluation();
    const currentNow = now();
    const offset = new Date(fresh.server_time).getTime() - currentNow;
    const deadline = new Date(fresh.expires_at).getTime() - offset;
    const allowedIds = new Set((fresh.questions || []).map((q) => q.id));
    onSessionUpdate?.({
      attemptId: fresh.attempt_id,
      questions: fresh.questions,
      deadline,
      resumed: fresh.resumed,
      answers: answers || {},
    });
    try {
      const result = await api.submitEvaluation(fresh.attempt_id, buildEvaluationPayload(answers, allowedIds));
      return { kind: 'submitted', result };
    } catch (err2) {
      if (err2.status === 400) return { kind: 'already_submitted', attemptId: fresh.attempt_id };
      throw err2;
    }
  }
}
