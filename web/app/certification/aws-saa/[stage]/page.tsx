import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import StageView from '@/components/cert/StageView';
import { ROADMAP } from '@/lib/cert/aws-saa/roadmap';
import { STAGES } from '@/lib/cert/aws-saa/stages';

type Props = { params: Promise<{ stage: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(STAGES).map((stage) => ({ stage }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: STAGES[(await params).stage]?.title };
}

export default async function StagePage({ params }: Props) {
  const stage = STAGES[(await params).stage];
  if (!stage) notFound();
  const index = ROADMAP.findIndex((r) => r.id === stage.id);
  const prev = ROADMAP[index - 1];
  const next = ROADMAP[index + 1];
  return (
    <div className="cert-page">
      <p className="meta"><Link href="/certification/aws-saa/">← Lộ trình AWS SAA</Link> · Chặng {index + 1}/{ROADMAP.length}</p>
      <h1>{stage.title}</h1>
      <p className="lead">{stage.summary}</p>
      {/* key: đổi chặng thì làm mới toàn bộ trạng thái bài học, kịch bản, câu hỏi. */}
      <StageView key={stage.id} stage={stage} />
      <nav className="pager">
        {prev?.ready ? <Link className="btn" href={`/certification/aws-saa/${prev.id}/`}>← {prev.title}</Link> : <span />}
        {next?.ready
          ? <Link className="btn" href={`/certification/aws-saa/${next.id}/`}>{next.title} →</Link>
          : <Link className="btn" href="/certification/aws-saa/exam/">Thi thử →</Link>}
      </nav>
    </div>
  );
}
