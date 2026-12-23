'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useProgress } from './progress';

export interface CourseCard { id: string; code: string; title: string; exam: number; flat?: boolean; stages: { id: string; lessons: number }[] }

function Card({ course }: { course: CourseCard }) {
  const { progress } = useProgress(course.id);
  const doneIn = (id: string) => progress.lessons.filter((l) => l.startsWith(`${id}/`)).length;
  const done = course.stages.reduce((sum, s) => sum + doneIn(s.id), 0);
  const total = course.stages.reduce((sum, s) => sum + s.lessons, 0);
  return (
    <Link href={`/certification/${course.id}/`} className="course-card" data-course={course.id}>
      <span className="course-code">{course.code}</span>
      <b>{course.title}</b>
      <small>{course.stages.length} chặng {course.flat ? 'bài đọc' : 'với sa bàn 3D'} và quiz, đề thi thử {course.exam} câu</small>
      {/* Mỗi vạch là một chặng, tô theo phần bài đã học. */}
      <span className="ticks" aria-hidden>
        {course.stages.map((s) => <i key={s.id} style={{ '--p': `${s.lessons ? Math.min(100, (doneIn(s.id) / s.lessons) * 100) : 0}%` } as CSSProperties} />)}
      </span>
      <span className="course-go">{done > 0 ? `Đã học ${done}/${total} bài` : 'Bắt đầu lộ trình'} <ArrowRight size={15} /></span>
    </Link>
  );
}

export default function CourseCards({ courses }: { courses: CourseCard[] }) {
  return <div className="course-cards">{courses.map((c) => <Card key={c.id} course={c} />)}</div>;
}
