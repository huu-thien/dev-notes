'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import CertLogo from './CertLogo';
import { useProgress } from './progress';

export interface CourseCard { id: string; code: string; title: string; blurb: string; stages: { id: string; lessons: number }[] }

function Card({ course, index }: { course: CourseCard; index: number }) {
  const { progress } = useProgress(course.id);
  const doneIn = (id: string) => progress.lessons.filter((l) => l.startsWith(`${id}/`)).length;
  const done = course.stages.reduce((sum, s) => sum + doneIn(s.id), 0);
  const total = course.stages.reduce((sum, s) => sum + s.lessons, 0);
  return (
    <Link href={`/certification/${course.id}/`} className="course-card" data-course={course.id} style={{ '--i': index } as CSSProperties}>
      <span className="course-top">
        <CertLogo id={course.id} />
        <span className="course-code">{course.code}<i>{course.stages.length} part</i></span>
      </span>
      <b>{course.title}</b>
      <small>{course.blurb}</small>
      {/* Mỗi vạch là một part, tô theo phần bài đã học. */}
      <span className="ticks" aria-hidden>
        {course.stages.map((s, i) => <i key={s.id} style={{ '--n': i, '--p': `${s.lessons ? Math.min(100, (doneIn(s.id) / s.lessons) * 100) : 0}%` } as CSSProperties} />)}
      </span>
      <span className="course-go">{done > 0 ? `Đã học ${done}/${total} bài` : 'Bắt đầu lộ trình'} <ArrowRight size={15} /></span>
    </Link>
  );
}

export default function CourseCards({ courses }: { courses: CourseCard[] }) {
  return <div className="course-cards">{courses.map((c, i) => <Card key={c.id} course={c} index={i} />)}</div>;
}
