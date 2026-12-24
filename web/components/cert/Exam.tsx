'use client';
import { Flag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { META } from '@/lib/cert/meta';
import type { Question } from '@/lib/cert/types';
import { isCorrect, useProgress, type ExamDraft } from './progress';
import { Options } from './Quiz';

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function Exam({ courseId, questions }: { courseId: string; questions: Question[] }) {
  const meta = META[courseId];
  const exam = meta.examInfo!;
  const { progress, ready, update } = useProgress(courseId);
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(0);
  const [review, setReview] = useState<Record<string, number[]> | null>(null);
  const draft = progress.draft;
  const q = questions[index];

  const submit = useCallback(() => {
    update((p) => {
      if (!p.draft) return p;
      const byDomain: Record<string, [number, number]> = {};
      let correct = 0;
      for (const item of questions) {
        const row = (byDomain[item.domain] ??= [0, 0]);
        row[1]++;
        if (isCorrect(item.answer, p.draft.answers[item.id])) { row[0]++; correct++; }
      }
      setReview(p.draft.answers);
      setIndex(0);
      return { ...p, draft: undefined, exams: [...p.exams, { at: new Date().toISOString(), correct, total: questions.length, byDomain }] };
    });
  }, [questions, update]);

  useEffect(() => {
    if (!draft) return;
    const tick = () => { setNow(Date.now()); if (Date.now() >= draft.endsAt) submit(); };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [draft?.endsAt, submit]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;
  if (questions.length === 0) return <div className="panel"><p>Đề thi của khoá này đang được soạn, quay lại sau nhé.</p></div>;

  const patch = (fn: (d: ExamDraft) => ExamDraft) => update((p) => (p.draft ? { ...p, draft: fn(p.draft) } : p));
  const start = () => {
    setReview(null); setIndex(0);
    update((p) => ({ ...p, draft: { answers: {}, flags: [], endsAt: Date.now() + exam.minutes * 60_000 } }));
  };
  const last = progress.exams.at(-1);

  if (!draft && !review) {
    return (
      <div className="panel">
        <p>{questions.length} câu, {exam.minutes} phút, {exam.intro}. Đóng tab giữa chừng thì bài vẫn được lưu và đồng hồ vẫn chạy.</p>
        <button className="btn on" onClick={start}>Bắt đầu thi</button>
        {progress.exams.length > 0 && (
          <>
            <h3>Các lần đã thi</h3>
            <ul className="history">
              {progress.exams.slice().reverse().map((e) => (
                <li key={e.at}>{new Date(e.at).toLocaleString('vi-VN')}: <b>{e.correct}/{e.total}</b> ({Math.round((e.correct / e.total) * 100)}%)</li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  const answers = draft?.answers ?? review!;
  const flags = draft?.flags ?? [];
  const answered = questions.filter((x) => answers[x.id]?.length).length;

  return (
    <div>
      {review && last && (
        <div className="panel">
          <h3>{last.correct}/{last.total} ({Math.round((last.correct / last.total) * 100)}%)</h3>
          <table className="domains">
            <thead><tr><th>{meta.domainLabel}</th><th>Trọng số</th><th>Đúng</th></tr></thead>
            <tbody>
              {Object.entries(last.byDomain).map(([d, [ok, total]]) => (
                <tr key={d}><td>{meta.domains[Number(d)].name}</td><td>{meta.domains[Number(d)].weight}%</td><td>{ok}/{total}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="meta">{exam.note}</p>
          <button className="btn" onClick={start}>Thi lại</button>
        </div>
      )}
      {draft && (
        <div className="exam-bar">
          <b className="timer">{clock(draft.endsAt - now)}</b>
          <span>Đã làm {answered}/{questions.length}</span>
          <button className="btn" onClick={() => { if (confirm(`Nộp bài? Còn ${questions.length - answered} câu chưa làm.`)) submit(); }}>Nộp bài</button>
        </div>
      )}
      <div className="numbers">
        {questions.map((x, i) => {
          const state = review ? (isCorrect(x.answer, answers[x.id]) ? 'right' : 'wrong') : answers[x.id]?.length ? 'chosen' : '';
          return (
            <button key={x.id} className={`num ${state} ${i === index ? 'active' : ''} ${flags.includes(x.id) ? 'flag' : ''}`} onClick={() => setIndex(i)}>{i + 1}</button>
          );
        })}
      </div>
      <div className="panel">
        <p className="meta">Câu {index + 1}/{questions.length}{q.answer.length > 1 && ` · chọn ${q.answer.length}`}{review && ` · ${meta.domainLabel} ${q.domain}`}</p>
        <p className="stem">{q.stem}</p>
        <Options key={q.id} q={q} picked={answers[q.id] ?? []} reveal={!!review}
          onChange={(next) => patch((d) => ({ ...d, answers: { ...d.answers, [q.id]: next } }))} />
        <div className="pager">
          <button className="btn" disabled={index === 0} onClick={() => setIndex(index - 1)}>Câu trước</button>
          {draft && (
            <button className={flags.includes(q.id) ? 'btn on' : 'btn'}
              onClick={() => patch((d) => ({ ...d, flags: d.flags.includes(q.id) ? d.flags.filter((f) => f !== q.id) : [...d.flags, q.id] }))}>
              <Flag size={13} /> Đánh dấu
            </button>
          )}
          <button className="btn" disabled={index === questions.length - 1} onClick={() => setIndex(index + 1)}>Câu tiếp</button>
        </div>
      </div>
    </div>
  );
}
