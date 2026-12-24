import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import CourseCards from '@/components/cert/CourseCards';
import HeroArt from '@/components/HeroArt';
import TechLogo, { hasLogo } from '@/components/TechLogo';
import { TOPICS } from '@/components/topics';
import { COURSES } from '@/lib/cert/courses';
import { allPages } from '@/lib/content';
import nav from '@/lib/generated/nav.json';

interface Sub { id: string; title: string; href: string }

/** Link tới bài đầu tiên đã viết xong trong một mục, không có thì lấy bài đầu tiên. */
const firstPage = (nodes: any[]): string => {
  const pages = nodes.flatMap(function flat(n: any): any[] { return n.children ? n.children.flatMap(flat) : [n]; });
  return `/notes/${(pages.find((p) => p.done) ?? pages[0]).slug}/`;
};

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
      // Mục có logo đứng trước. Khoá chứng chỉ không có thư mục nên lấy tên ở cuối đường dẫn.
      subs: t.children.filter((c: any) => c.dir || t.dir === '08-certification')
        .map((c: any) => ({ id: c.dir ?? c.href.split('/')[2], title: c.title, href: c.href ?? firstPage(c.children) }) as Sub)
        .sort((a: Sub, b: Sub) => Number(hasLogo(b.id)) - Number(hasLogo(a.id))) as Sub[],
      count: items.length,
    };
  });

  return (
    <div className="home">
      <section className="hero">
        <div>
          <h1>Học tới đâu, ghi tới đó</h1>
          <p>Những gì tôi học được qua nhiều năm đi làm, gom về một chỗ để ôn phỏng vấn và luyện thi chứng chỉ.</p>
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

      <h2>Luyện thi chứng chỉ</h2>
      <CourseCards courses={Object.values(COURSES).map((c) => ({
        id: c.id, code: c.code, title: `${c.title} ${c.accent}`, blurb: c.blurb,
        stages: c.roadmap.map((r) => ({ id: r.id, lessons: c.stages[r.id]?.lessons.length ?? 0 })),
      }))} />

      <h2 id="chu-de">Chủ đề</h2>
      <div className="cards">
        {topics.map((t, i) => {
          const { icon: Icon, color } = TOPICS[t.dir];
          return (
            <article key={t.dir} className="card" style={{ '--c': color, '--i': i } as CSSProperties}>
              <div className="card-head">
                <span className="card-icon"><Icon size={22} /></span>
                <h3><Link href={t.href}>{t.title}</Link><small>{t.count ? `${t.count} trang` : `${t.subs.length} khoá`}</small></h3>
                <ArrowRight className="card-go" size={18} aria-hidden />
              </div>
              <ul className="card-subs">
                {t.subs.map((s) => <li key={s.id}><Link href={s.href}><TechLogo id={s.id} />{s.title}</Link></li>)}
              </ul>
            </article>
          );
        })}
      </div>
    </div>
  );
}
