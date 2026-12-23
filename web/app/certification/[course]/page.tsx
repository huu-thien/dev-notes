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
  return { title: `Lộ trình ${course?.code}` };
}

export default async function CoursePage({ params }: Props) {
  const course = COURSES[(await params).course];
  if (!course) notFound();
  const counts = Object.fromEntries(Object.values(course.stages).map((s) => [s.id, s.lessons.length]));
  const reading = course.reading && allPages.find((p) => p.rel === course.reading!.rel);
  return (
    <div className="cert-page course" data-course={course.id}>
      <header className="course-head">
        <h1>{`${course.title} ${course.accent}`.trim()}</h1>
        <p className="lead">{course.lead}</p>
        {reading && <p><Link href={`/notes/${reading.slug}/`}>{course.reading!.label}</Link></p>}
      </header>
      <Roadmap courseId={course.id} items={course.roadmap} lessonCounts={counts} examCount={course.exam.length} />
      {course.credit && <p className="credit">{course.credit}</p>}
    </div>
  );
}
