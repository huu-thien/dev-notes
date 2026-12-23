import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Roadmap from '@/components/cert/Roadmap';
import { COURSES } from '@/lib/cert/courses';
import { allPages } from '@/lib/content';

type Props = { params: Promise<{ course: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(COURSES).map((course) => ({ course }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const course = COURSES[(await params).course];
  return { title: `Lộ trình ${course?.short} ${course?.code}` };
}

export default async function CoursePage({ params }: Props) {
  const course = COURSES[(await params).course];
  if (!course) notFound();
  const counts = Object.fromEntries(Object.values(course.stages).map((s) => [s.id, s.lessons.length]));
  const reading = course.reading && allPages.find((p) => p.rel === course.reading!.rel);
  return (
    <div className="home">
      <section className="hero course">
        <div>
          <h1>{course.title} <em>{course.accent}</em></h1>
          <p>{course.lead}</p>
          {reading && <p><Link href={`/notes/${reading.slug}/`} className="underline">{course.reading!.label}</Link></p>}
          {course.credit && <p className="meta">{course.credit}</p>}
        </div>
      </section>
      <Roadmap courseId={course.id} items={course.roadmap} lessonCounts={counts} examCount={course.exam.length} />
    </div>
  );
}
