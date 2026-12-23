import Link from 'next/link';
import nav from '@/lib/generated/nav.json';
import { allPages } from '@/lib/content';

const topOf = (rel: string) => rel.split('/')[0];

export default function Home() {
  const visible = allPages.filter((p) => !p.hidden);
  const done = visible.filter((p) => p.done);
  return (
    <article className="prose-note">
      <h1>Dev Notes</h1>
      <p>Kho kiến thức lập trình: {visible.length} trang, chia theo 7 chủ đề.</p>
      <h2>Bài đã viết lại</h2>
      <ul>
        {done.map((p) => (
          <li key={p.slug}><Link href={`/notes/${p.slug}/`}>{p.title}</Link></li>
        ))}
      </ul>
      <h2>Chủ đề</h2>
      <div className="cards">
        {nav.map((t: any) => {
          const items = visible.filter((p) => topOf(p.rel) === t.dir);
          const first = items.find((p) => p.done) ?? items[0];
          return (
            <Link key={t.dir} href={`/notes/${first.slug}/`} className="card">
              <b>{t.title}</b>
              <small>{t.children.map((c: any) => c.title).join(', ')}</small>
              <small>{items.length} trang</small>
            </Link>
          );
        })}
      </div>
    </article>
  );
}
