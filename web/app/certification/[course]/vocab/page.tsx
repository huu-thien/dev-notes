import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Vocab from '@/components/cert/Vocab';
import { COURSES } from '@/lib/cert/courses';

type Props = { params: Promise<{ course: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => Object.values(COURSES).filter((c) => c.vocab).map((c) => ({ course: c.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Từ vựng ${COURSES[(await params).course]?.code}` };
}

export default async function VocabPage({ params }: Props) {
  const course = COURSES[(await params).course];
  if (!course?.vocab) notFound();
  const words = course.vocab.reduce((sum, t) => sum + t.words.length, 0);
  return (
    <div className="cert-page course" data-course={course.id}>
      <Link href={`/certification/${course.id}/`} className="back"><ChevronLeft size={15} /> Lộ trình {course.short}</Link>
      <h1>Từ vựng theo chủ đề</h1>
      <p className="lead">{words} từ hay gặp trong {course.vocab.length} bối cảnh của đề. Đọc qua danh sách, lật thẻ cho nhớ rồi làm bài kiểm tra.</p>
      <Vocab courseId={course.id} topics={course.vocab} />
    </div>
  );
}
