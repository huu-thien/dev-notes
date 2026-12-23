'use client';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import type { Question } from '@/lib/cert/types';
import { isCorrect } from './progress';

export function Options({ q, picked, reveal, onChange }: {
  q: Question; picked: number[]; reveal: boolean; onChange: (next: number[]) => void;
}) {
  const multi = q.answer.length > 1;
  const toggle = (i: number) => {
    if (!multi) return onChange([i]);
    if (picked.includes(i)) return onChange(picked.filter((x) => x !== i));
    if (picked.length < q.answer.length) onChange([...picked, i]);
  };
  return (
    <ul className="options">
      {q.options.map((text, i) => {
        const chosen = picked.includes(i);
        const right = q.answer.includes(i);
        const state = reveal ? (right ? 'right' : chosen ? 'wrong' : '') : chosen ? 'chosen' : '';
        return (
          <li key={i}>
            <button className={`option ${state}`} onClick={() => toggle(i)} disabled={reveal} aria-pressed={chosen}>
              <b>{String.fromCharCode(65 + i)}</b>
              <span>{text}</span>
              {reveal && right && <Check size={16} />}
              {reveal && chosen && !right && <X size={16} />}
            </button>
            {reveal && <p className="why">{q.why[i]}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export default function Quiz({ questions, onDone }: { questions: Question[]; onDone: (correct: number, total: number) => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [reveal, setReveal] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const q = questions[index];

  const restart = () => { setIndex(0); setPicked([]); setReveal(false); setScore(0); setFinished(false); };

  if (finished) {
    return (
      <div className="panel">
        <h3>Kết quả: {score}/{questions.length}</h3>
        <p>{score / questions.length >= 0.8 ? 'Nắm chắc chặng này.' : 'Đọc lại các bài có câu sai rồi làm lại, mốc nên đạt là 80%.'}</p>
        <button className="btn" onClick={restart}>Làm lại</button>
      </div>
    );
  }

  const check = () => { setReveal(true); if (isCorrect(q.answer, picked)) setScore(score + 1); };
  const next = () => {
    if (index === questions.length - 1) { setFinished(true); onDone(score, questions.length); return; }
    setIndex(index + 1); setPicked([]); setReveal(false);
  };

  return (
    <div className="panel">
      <p className="meta">Câu {index + 1}/{questions.length} · Domain {q.domain}{q.answer.length > 1 && ` · chọn ${q.answer.length}`}</p>
      <p className="stem">{q.stem}</p>
      <Options q={q} picked={picked} reveal={reveal} onChange={setPicked} />
      {reveal
        ? <button className="btn on" onClick={next}>{index === questions.length - 1 ? 'Xem kết quả' : 'Câu tiếp'}</button>
        : <button className="btn on" disabled={picked.length !== q.answer.length} onClick={check}>Kiểm tra</button>}
    </div>
  );
}
