'use client';
import { ArrowRight, CheckCircle2, Clock, Timer } from 'lucide-react';
import Link from 'next/link';
import { DOMAINS, type RoadmapItem } from '@/lib/cert/types';
import { useProgress } from './progress';

export default function Roadmap({ items, lessonCounts }: { items: RoadmapItem[]; lessonCounts: Record<string, number> }) {
  const { progress } = useProgress();
  const best = progress.exams.reduce((max, e) => Math.max(max, Math.round((e.correct / e.total) * 100)), 0);

  return (
    <>
      <ul className="domain-list">
        {Object.entries(DOMAINS).map(([id, d]) => (
          <li key={id}><b>{d.weight}%</b><span>D{id}. {d.name}</span></li>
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
                  {item.domains.map((d) => `D${d}`).join(' · ')}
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
                ? <Link href={`/certification/aws-saa/${item.id}/`} className="road ready">{body}</Link>
                : <div className="road">{body}</div>}
            </li>
          );
        })}
      </ol>

      <Link href="/certification/aws-saa/exam/" className="road ready exam-link">
        <i className="road-num"><Timer size={18} /></i>
        <span className="road-body"><b>Thi thử tính giờ</b><small>65 câu, 130 phút, chấm theo domain{best > 0 && ` · cao nhất ${best}%`}</small></span>
        <ArrowRight size={16} />
      </Link>
    </>
  );
}
