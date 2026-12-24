'use client';
import { ArrowRight, BookA, Check, Clock, Timer } from 'lucide-react';
import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { META, partLabel, partName } from '@/lib/cert/meta';
import type { Domain, RoadmapItem } from '@/lib/cert/types';
import { useProgress } from './progress';

export default function Roadmap({ courseId, items, lessonCounts, examCount, vocab }: {
  courseId: string; items: RoadmapItem[]; lessonCounts: Record<string, number>; examCount?: number;
  vocab?: { topics: number; words: number };
}) {
  const meta = META[courseId];
  const base = `/certification/${courseId}`;
  const { progress } = useProgress(courseId);
  const [domain, setDomain] = useState<Domain>();

  const total = (id: string) => lessonCounts[id] ?? 0;
  const done = (id: string) => Math.min(total(id), progress.lessons.filter((l) => l.startsWith(`${id}/`)).length);
  const allTotal = items.reduce((sum, i) => sum + total(i.id), 0);
  const allDone = items.reduce((sum, i) => sum + done(i.id), 0);
  const nextIndex = items.findIndex((i) => i.ready && done(i.id) < total(i.id));
  const next = items[nextIndex];
  const best = progress.exams.reduce((max, e) => Math.max(max, Math.round((e.correct / e.total) * 100)), 0);

  return (
    <div className="course-grid">
      <aside className="course-side">
        <section className="resume">
          <p>{allDone === 0 ? 'Bắt đầu từ' : next ? 'Học tiếp' : 'Đã học hết các part'}</p>
          <b>{next ? partLabel(nextIndex, next.title) : meta.examInfo ? `Thi thử ${meta.code}` : 'Từ vựng theo chủ đề'}</b>
          <span className="meter" role="progressbar" aria-label="Tiến độ khoá học" aria-valuemin={0} aria-valuemax={allTotal} aria-valuenow={allDone}>
            <i style={{ width: `${allTotal ? (allDone / allTotal) * 100 : 0}%` }} />
          </span>
          <small>{allDone}/{allTotal} bài đã học</small>
          <Link className="btn on" href={next ? `${base}/${next.id}/` : `${base}/${meta.examInfo ? 'exam' : 'vocab'}/`}>{next ? 'Vào part này' : meta.examInfo ? 'Vào phòng thi' : 'Học từ vựng'}</Link>
        </section>

        <section className="weights">
          <h2>Tỷ trọng đề thi</h2>
          <div className="weight-bar" aria-hidden>
            {Object.entries(meta.domains).map(([id, d], i) => (
              <i key={id} className={domain && domain !== Number(id) ? 'off' : ''} style={{ flexGrow: d.weight, '--i': i } as CSSProperties} />
            ))}
          </div>
          <ul>
            {Object.entries(meta.domains).map(([id, d], i) => (
              <li key={id}>
                <button aria-pressed={domain === Number(id)} onClick={() => setDomain(domain === Number(id) ? undefined : Number(id))}>
                  <i style={{ '--i': i } as CSSProperties} /><span>{d.name}</span><b>{d.weight}%</b>
                </button>
              </li>
            ))}
          </ul>
          <small>Bấm vào một {meta.domainLabel.toLowerCase()} để xem part nào dạy phần đó.</small>
        </section>
      </aside>

      <ol className="path">
        {items.map((item, i) => {
          const complete = total(item.id) > 0 && done(item.id) >= total(item.id);
          const quiz = progress.quiz[item.id];
          const state = [complete && 'done', item === next && 'next', domain && !item.domains.includes(domain) && 'off'].filter(Boolean).join(' ');
          const body = (
            <>
              <b>{partName(item.title)}</b>
              <small>{item.summary}</small>
              <span className="path-meta">
                {item.ready
                  ? <span>{done(item.id) > 0 ? `${done(item.id)}/${total(item.id)} bài` : `${total(item.id)} bài`}</span>
                  : <span><Clock size={13} /> Sắp có</span>}
                {quiz && <span>Quiz {quiz.correct}/{quiz.total}</span>}
                {item.domains.map((d) => <i key={d} title={meta.domains[d].name}>{meta.domainPrefix}{d}</i>)}
              </span>
            </>
          );
          return (
            <li key={item.id} className={state}>
              <span className="path-dot">{complete ? <Check size={17} strokeWidth={3} aria-label="Đã xong" /> : i + 1}</span>
              {item.ready ? <Link href={`${base}/${item.id}/`} className="path-item">{body}</Link> : <div className="path-item">{body}</div>}
            </li>
          );
        })}
        {meta.examInfo && (
          <li className="path-end">
            <span className="path-dot"><Timer size={17} /></span>
            <Link href={`${base}/exam/`} className="path-item">
              <b>Thi thử tính giờ <ArrowRight size={16} /></b>
              <small>{examCount} câu trong {meta.examInfo.minutes} phút, chấm theo từng {meta.domainLabel.toLowerCase()}.{best > 0 && ` Điểm cao nhất của bạn: ${best}%.`}</small>
            </Link>
          </li>
        )}
        {vocab && (
          <li className="path-end">
            <span className="path-dot"><BookA size={17} /></span>
            <Link href={`${base}/vocab/`} className="path-item">
              <b>Từ vựng theo chủ đề <ArrowRight size={16} /></b>
              <small>{vocab.words} từ trong {vocab.topics} chủ đề, có nghe phát âm, lật thẻ và kiểm tra.{progress.words.length > 0 && ` Bạn đã thuộc ${progress.words.length} từ.`}</small>
            </Link>
          </li>
        )}
      </ol>
    </div>
  );
}
