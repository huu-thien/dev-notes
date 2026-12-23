'use client';
import { ArrowRight, CheckCircle2, Clock, Timer } from 'lucide-react';
import Link from 'next/link';
import { META } from '@/lib/cert/meta';
import type { RoadmapItem } from '@/lib/cert/types';
import { useProgress } from './progress';

export default function Roadmap({ courseId, items, lessonCounts, examCount }: {
  courseId: string; items: RoadmapItem[]; lessonCounts: Record<string, number>; examCount: number;
}) {
  const meta = META[courseId];
  const { progress } = useProgress(courseId);
  const best = progress.exams.reduce((max, e) => Math.max(max, Math.round((e.correct / e.total) * 100)), 0);

  return (
    <>
      <ul className="domain-list">
        {Object.entries(meta.domains).map(([id, d]) => (
          <li key={id}><b>{d.weight}%</b><span>{meta.domainPrefix}{id}. {d.name}</span></li>
        ))}
      </ul>

      <ol className="roadmap">
        {items.map((item, i) => {
          const done = progress.lessons.filter((l) => l.startsWith(`${item.id}/`)).length;
          const total = lessonCounts[item.id] ?? 0;
          const quiz = progress.quiz[item.id];
          const body = (
            <>
              <i className="road-num">{total > 0 && done >= total ? <CheckCircle2 size={18} /> : i + 1}</i>
              <span className="road-body">
                <b>{item.title}</b>
                <small>{item.summary}</small>
                <small className="road-meta">
                  {item.domains.map((d) => `${meta.domainPrefix}${d}`).join(' · ')}
                  {item.ready && ` · ${done}/${total} bài`}
                  {quiz && ` · quiz ${quiz.correct}/${quiz.total}`}
                </small>
              </span>
              {item.ready ? <ArrowRight size={16} /> : <span className="soon"><Clock size={13} /> Sắp có</span>}
            </>
          );
          return (
            <li key={item.id}>
              {item.ready
                ? <Link href={`/certification/${courseId}/${item.id}/`} className="road ready">{body}</Link>
                : <div className="road">{body}</div>}
            </li>
          );
        })}
      </ol>

      <Link href={`/certification/${courseId}/exam/`} className="road ready exam-link">
        <i className="road-num"><Timer size={18} /></i>
        <span className="road-body"><b>Thi thử tính giờ</b><small>{examCount} câu, {meta.minutes} phút, chấm theo {meta.domainLabel.toLowerCase()}{best > 0 && ` · cao nhất ${best}%`}</small></span>
        <ArrowRight size={16} />
      </Link>
    </>
  );
}
