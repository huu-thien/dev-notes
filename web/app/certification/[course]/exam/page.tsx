import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Exam from '@/components/cert/Exam';
import { COURSES } from '@/lib/cert/courses';

type Props = { params: Promise<{ course: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => Object.values(COURSES).filter((c) => c.exam).map((c) => ({ course: c.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Thi thử ${COURSES[(await params).course]?.code}` };
}

export default async function ExamPage({ params }: Props) {
  const course = COURSES[(await params).course];
  if (!course?.exam) notFound();
  return (
    <div className="cert-page narrow" data-course={course.id}>
      <Link href={`/certification/${course.id}/`} className="back"><ChevronLeft size={15} /> Lộ trình {course.short}</Link>
      <h1>Thi thử {course.code}</h1>
      <Exam courseId={course.id} questions={course.exam} />
    </div>
  );
}
