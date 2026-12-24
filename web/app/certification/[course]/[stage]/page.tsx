import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import StageRail from '@/components/cert/StageRail';
import StageView from '@/components/cert/StageView';
import { COURSES } from '@/lib/cert/courses';
import { partName } from '@/lib/cert/meta';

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
    <div className="cert-page" data-course={course.id}>
      <header className="stage-head">
        <div className="stage-nav">
          <Link href={`${base}/`} className="back"><ChevronLeft size={15} /> Lộ trình {course.short}</Link>
          <StageRail courseId={course.id} current={stage.id}
            items={course.roadmap.map((r) => ({ id: r.id, title: r.title, ready: r.ready, lessons: course.stages[r.id]?.lessons.length ?? 0 }))} />
        </div>
        <h1>{stage.title}</h1>
        <p className="lead">{stage.summary}</p>
      </header>
      {/* key: đổi part thì làm mới toàn bộ trạng thái bài học, kịch bản, câu hỏi. */}
      <StageView key={`${course.id}/${stage.id}`} courseId={course.id} stage={stage} />
      <nav className="stage-pager" aria-label="Part trước và sau">
        {prev?.ready ? <Link href={`${base}/${prev.id}/`}><small>Part trước</small>{partName(prev.title)}</Link> : <span />}
        {next?.ready
          ? <Link className="next" href={`${base}/${next.id}/`}><small>Part sau</small>{partName(next.title)}</Link>
          : <Link className="next" href={`${base}/${course.exam ? 'exam' : 'vocab'}/`}><small>Hết part</small>{course.exam ? `Thi thử ${course.code}` : 'Từ vựng theo chủ đề'}</Link>}
      </nav>
    </div>
  );
}
