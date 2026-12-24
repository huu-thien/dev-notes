'use client';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { partLabel } from '@/lib/cert/meta';
import { useProgress } from './progress';

/** Dãy số part ở đầu trang: biết đang ở đâu và nhảy sang part khác. */
export default function StageRail({ courseId, current, items }: {
  courseId: string; current: string; items: { id: string; title: string; ready: boolean; lessons: number }[];
}) {
  const { progress } = useProgress(courseId);
  return (
    <nav className="rail" aria-label="Các part">
      {items.map((s, i) => {
        const done = s.lessons > 0 && progress.lessons.filter((l) => l.startsWith(`${s.id}/`)).length >= s.lessons;
        const label = `${partLabel(i, s.title)}${done ? ' (đã xong)' : ''}`;
        return s.ready
          ? <Link key={s.id} href={`/certification/${courseId}/${s.id}/`} title={label} aria-label={label} aria-current={s.id === current ? 'page' : undefined} className={done ? 'done' : ''}>
              {done && s.id !== current ? <Check size={13} strokeWidth={3} /> : i + 1}
            </Link>
          : <span key={s.id} title={`${label} (sắp có)`}>{i + 1}</span>;
      })}
    </nav>
  );
}
