import { ArrowLeft, ArrowRight, Clock, FileClock } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { CSSProperties } from 'react';
import Markdown from '@/components/Markdown';
import Toc from '@/components/Toc';
import { TOPICS } from '@/components/topics';
import { allPages, getPage } from '@/lib/content';
import nav from '@/lib/generated/nav.json';

type Props = { params: Promise<{ slug?: string[] }> };

export const dynamicParams = false;
export const generateStaticParams = () => allPages.map((p) => ({ slug: p.slug.split('/') }));

const find = async (params: Props['params']) => getPage(((await params).slug ?? []).join('/'));

export async function generateMetadata({ params }: Props) {
  return { title: (await find(params))?.title };
}

export default async function Note({ params }: Props) {
  const page = await find(params);
  if (!page) notFound();

  const topic = page.rel.split('/')[0];
  const siblings = allPages.filter((p) => !p.hidden && p.rel.split('/')[0] === topic);
  const i = siblings.findIndex((p) => p.slug === page.slug);
  const prev = i > 0 ? siblings[i - 1] : undefined;
  const next = i >= 0 ? siblings[i + 1] : undefined;
  const minutes = Math.max(1, Math.round(page.body.split(/\s+/).length / 220));
  // Tên thư mục hiển thị giống sidebar (lấy từ nav).
  let level: any[] = nav;
  const crumbs = page.rel.split('/').slice(0, -1).map((dir) => {
    const node = level.find((n) => n.dir === dir);
    level = node?.children ?? [];
    return node?.title ?? dir;
  });

  return (
    <div className="page" key={page.slug} style={{ '--c': TOPICS[topic]?.color ?? 'var(--accent)' } as CSSProperties}>
      <article className="prose-note">
        <div className="meta">
          <span className="crumbs">{crumbs.join(' › ')}</span>
          <span className="pill"><Clock size={12} /> {minutes} phút đọc</span>
          {!page.done && <span className="pill muted"><FileClock size={12} /> Bài cũ, chưa viết lại</span>}
        </div>
        {!page.hasH1 && <h1>{page.title}</h1>}
        <Markdown body={page.body} rel={page.rel} />
        <nav className="pager">
          {prev ? <Link href={`/notes/${prev.slug}/`}><small><ArrowLeft size={13} /> Bài trước</small>{prev.title}</Link> : <span />}
          {next ? <Link href={`/notes/${next.slug}/`} className="next"><small>Bài sau <ArrowRight size={13} /></small>{next.title}</Link> : <span />}
        </nav>
      </article>
      <Toc />
    </div>
  );
}
