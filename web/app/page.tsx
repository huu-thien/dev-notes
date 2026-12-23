import { ArrowRight, Boxes, GraduationCap, Timer } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import HeroArt from '@/components/HeroArt';
import { TOPICS } from '@/components/topics';
import { COURSES } from '@/lib/cert/courses';
import { allPages } from '@/lib/content';
import nav from '@/lib/generated/nav.json';

/** Link tới trang lộ trình đầu tiên nằm trong một mục (nếu có). */
const courseLink = (nodes: any[]): string | undefined =>
  nodes.map((n) => n.href ?? (n.children && courseLink(n.children))).find(Boolean);

export default function Home() {
  const visible = allPages.filter((p) => !p.hidden);
  const topics = (nav as any[]).map((t) => {
    const items = visible.filter((p) => p.rel.split('/')[0] === t.dir);
    const first = items.find((p) => p.done) ?? items[0];
    return {
      dir: t.dir as string,
      title: t.title as string,
      href: (courseLink(t.children) ?? `/notes/${first.slug}/`) as string,
      subs: t.children.filter((c: any) => c.dir).map((c: any) => c.title) as string[],
      count: items.length,
    };
  });

  return (
    <div className="home">
      <section className="hero">
        <div>
          <h1>Sổ tay kiến thức <em>lập trình</em></h1>
          <p>Ghi chú có sơ đồ, demo tương tác và sa bàn 3D. Chọn một khối để bắt đầu.</p>
          <ul className="hero-stats">
            <li><b>{visible.length}</b>trang ghi chú</li>
            <li><b>{topics.length}</b>chủ đề</li>
            <li><b>{Object.keys(COURSES).length}</b>khoá chứng chỉ</li>
          </ul>
          <div className="hero-actions">
            <Link href="/certification/aws-saa/" className="cta">Học AWS SAA <ArrowRight size={16} /></Link>
            <a href="#chu-de" className="cta ghost">Xem chủ đề</a>
          </div>
        </div>
        <HeroArt items={topics} />
      </section>

      {Object.values(COURSES).map((c) => (
        <Link key={c.id} href={`/certification/${c.id}/`} className={`feature ${c.id}`}>
          <span className="feature-icon"><GraduationCap size={28} /></span>
          <span className="feature-body">
            <b>{c.title} {c.accent}: lộ trình 3D &amp; thi thử</b>
            <span className="feature-chips">
              <i><Boxes size={13} /> {c.roadmap.length} chặng, sa bàn 3D</i>
              <i><GraduationCap size={13} /> Quiz từng chặng</i>
              <i><Timer size={13} /> Thi thử {c.exam.length} câu</i>
            </span>
          </span>
          <ArrowRight className="feature-arrow" size={22} />
        </Link>
      ))}

      <h2 id="chu-de">Chủ đề</h2>
      <div className="cards">
        {topics.map((t, i) => {
          const { icon: Icon, color } = TOPICS[t.dir];
          return (
            <Link key={t.dir} href={t.href} className="card" style={{ '--c': color, '--i': i } as CSSProperties}>
              <Icon className="card-mark" size={120} strokeWidth={1.2} />
              <span className="card-icon"><Icon size={22} /></span>
              <b>{t.title}</b>
              <span className="card-tags">
                {t.subs.slice(0, 4).map((s) => <i key={s}>{s}</i>)}
                {t.subs.length > 4 && <i>+{t.subs.length - 4}</i>}
              </span>
              <span className="card-more">{t.count} trang <ArrowRight size={14} /></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
