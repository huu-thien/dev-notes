import { notFound } from 'next/navigation';
import Markdown from '@/components/Markdown';
import { allPages, getPage } from '@/lib/content';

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
  return (
    <article className="prose-note">
      <p className="crumbs">{page.rel}</p>
      {!page.done && <p className="legacy">📝 Bài cũ, chưa viết lại.</p>}
      {!page.hasH1 && <h1>{page.title}</h1>}
      <Markdown body={page.body} rel={page.rel} />
    </article>
  );
}
