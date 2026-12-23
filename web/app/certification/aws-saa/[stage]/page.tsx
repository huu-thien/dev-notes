import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import StageView from '@/components/cert/StageView';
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
  return (
    <div className="cert-page">
      <p className="meta"><Link href="/certification/aws-saa/">← Lộ trình AWS SAA</Link></p>
      <h1>{stage.title}</h1>
      <p className="lead">{stage.summary}</p>
      <StageView stage={stage} />
    </div>
  );
}
