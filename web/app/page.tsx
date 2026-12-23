import { ArrowRight, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { TOPICS } from '@/components/topics';
import { allPages } from '@/lib/content';
import nav from '@/lib/generated/nav.json';

export default function Home() {
  const visible = allPages.filter((p) => !p.hidden);
  const done = visible.filter((p) => p.done);
  return (
    <div className="home">
      <section className="hero">
        <h1>Sổ tay kiến thức <em>lập trình</em></h1>
        <p>{visible.length} trang ghi chú, chia theo {nav.length} chủ đề, kèm sơ đồ và demo tương tác.</p>
      </section>

      <h2><Sparkles size={18} /> Bài đã viết lại</h2>
      <div className="cards">
        {done.map((p) => {
          const { icon: Icon, color } = TOPICS[p.rel.split('/')[0]];
          return (
            <Link key={p.slug} href={`/notes/${p.slug}/`} className="card" style={{ '--c': color } as CSSProperties}>
              <span className="card-icon"><Icon size={20} /></span>
              <b>{p.title}</b>
              <span className="card-more">Đọc bài <ArrowRight size={14} /></span>
            </Link>
          );
        })}
      </div>

      <h2>Chủ đề</h2>
      <div className="cards">
        {nav.map((t: any) => {
          const items = visible.filter((p) => p.rel.split('/')[0] === t.dir);
          const first = items.find((p) => p.done) ?? items[0];
          const { icon: Icon, color } = TOPICS[t.dir];
          return (
            <Link key={t.dir} href={`/notes/${first.slug}/`} className="card" style={{ '--c': color } as CSSProperties}>
              <span className="card-icon"><Icon size={20} /></span>
              <b>{t.title}</b>
              <small>{t.children.filter((c: any) => c.dir).map((c: any) => c.title).join(' · ')}</small>
              <span className="card-more">{items.length} trang <ArrowRight size={14} /></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
