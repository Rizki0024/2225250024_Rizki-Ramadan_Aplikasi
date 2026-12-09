import { ProcessBadge } from '../../components/common.jsx';
import SolutionSteps from '../../components/SolutionSteps.jsx';
import { StagedReview } from './StagedQuestion.jsx';

// Evaluasi kisi-kisi: 4 soal bertahap, skor maksimum 24 (lihat docs/question-blueprint.md).
export const STAGED_MAX = 24;
export const isStagedEval = (a) => a.mode === 'evaluasi' && a.total_questions === 4;
export const stagedPoints = (a) => Math.round(((a.score || 0) * STAGED_MAX) / 100);

export const formatClockSec = (sec) => (
  sec === null || sec === undefined ? '–' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
);

export default function ReviewItem({ item }) {
  if (item.type === 'staged') {
    return (
      <div className={`card stack review-item ${item.is_correct ? 'ok' : 'bad'}`}>
        <strong>Soal {item.position}</strong>
        <StagedReview item={item} />
      </div>
    );
  }
  const studentLabel = item.type === 'mc'
    ? item.options?.find((o) => o.id === item.student_answer)?.label
    : item.student_answer ? `${item.student_answer}${item.unit ? ` ${item.unit}` : ''}` : null;
  return (
    <div className={`card stack review-item ${item.is_correct ? 'ok' : 'bad'}`}>
      <div className="q-head">
        <strong>Soal {item.position} {item.is_correct ? '✔' : '✘'}</strong>
        <ProcessBadge process={item.process} />
      </div>
      <p style={{ margin: 0 }}>{item.prompt}</p>
      <p className="small" style={{ margin: 0 }}>
        Jawabanmu: <strong>{studentLabel || '(tidak dijawab)'}</strong>
        {!item.is_correct ? <> · Jawaban benar: <strong>{item.correct_label}</strong></> : null}
      </p>
      {item.explanation ? (
        <details open={!item.is_correct}>
          <summary>Pembahasan</summary>
          <SolutionSteps solution={item.explanation} />
        </details>
      ) : null}
    </div>
  );
}
