import type { Metadata } from 'next';
import Link from 'next/link';
import Roadmap from '@/components/cert/Roadmap';
import { ROADMAP } from '@/lib/cert/aws-saa/roadmap';
import { STAGES } from '@/lib/cert/aws-saa/stages';
import { allPages } from '@/lib/content';

export const metadata: Metadata = { title: 'Lộ trình AWS SAA-C03' };

export default function AwsSaa() {
  const counts = Object.fromEntries(Object.values(STAGES).map((s) => [s.id, s.lessons.length]));
  const reading = allPages.find((p) => p.rel === '08-certification/aws-saa-study-pack/README.md');
  const review = allPages.find((p) => p.rel === '08-certification/01-aws-saa-review.md');
  return (
    <div className="home">
      <section className="hero">
        <h1>AWS Solutions Architect <em>Associate</em></h1>
        <p>Lộ trình SAA-C03: học theo chặng, nhìn kiến trúc bằng sa bàn 3D, thử tình huống hỏng hóc rồi làm câu hỏi.</p>
        {reading && <p><Link href={`/notes/${reading.slug}/`} className="underline">Tài liệu đọc thêm (bộ ghi chú AWS SAA)</Link></p>}
        {review && <p><Link href={`/notes/${review.slug}/`} className="underline">Nội dung này đáng tin tới đâu?</Link></p>}
      </section>
      <Roadmap items={ROADMAP} lessonCounts={counts} />
    </div>
  );
}
