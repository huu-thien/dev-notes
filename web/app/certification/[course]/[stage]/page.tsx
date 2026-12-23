import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import StageView from '@/components/cert/StageView';
import { COURSES } from '@/lib/cert/courses';

type Props = { params: Promise<{ course: string; stage: string }> };

export const dynamicParams = false;
export const generateStaticParams = () =>
  Object.values(COURSES).flatMap((c) => Object.keys(c.stages).map((stage) => ({ course: c.id, stage })));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, stage } = await params;
  return { title: COURSES[course]?.stages[stage]?.title };
}

export default async function StagePage({ params }: Props) {
  const { course: courseId, stage: stageId } = await params;
  const course = COURSES[courseId];
  const stage = course?.stages[stageId];
  if (!stage) notFound();
  const base = `/certification/${course.id}`;
  const index = course.roadmap.findIndex((r) => r.id === stage.id);
  const prev = course.roadmap[index - 1];
  const next = course.roadmap[index + 1];
  return (
    <div className="cert-page">
      <p className="meta"><Link href={`${base}/`}>← Lộ trình {course.short}</Link> · Chặng {index + 1}/{course.roadmap.length}</p>
      <h1>{stage.title}</h1>
      <p className="lead">{stage.summary}</p>
      {/* key: đổi chặng thì làm mới toàn bộ trạng thái bài học, kịch bản, câu hỏi. */}
      <StageView key={`${course.id}/${stage.id}`} courseId={course.id} stage={stage} />
      <nav className="pager">
        {prev?.ready ? <Link className="btn" href={`${base}/${prev.id}/`}>← {prev.title}</Link> : <span />}
        {next?.ready
          ? <Link className="btn" href={`${base}/${next.id}/`}>{next.title} →</Link>
          : <Link className="btn" href={`${base}/exam/`}>Thi thử →</Link>}
      </nav>
    </div>
  );
}
