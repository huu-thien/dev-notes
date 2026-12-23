import type { Metadata } from 'next';
import Link from 'next/link';
import Exam from '@/components/cert/Exam';
import { EXAM } from '@/lib/cert/aws-saa/exam';

export const metadata: Metadata = { title: 'Thi thử AWS SAA-C03' };

export default function ExamPage() {
  return (
    <div className="cert-page narrow">
      <p className="meta"><Link href="/certification/aws-saa/">← Lộ trình AWS SAA</Link></p>
      <h1>Thi thử SAA-C03</h1>
      <Exam questions={EXAM} />
    </div>
  );
}
