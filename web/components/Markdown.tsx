import Link from 'next/link';
import { MarkdownAsync } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSlug from 'rehype-slug';
import rehypeShiki from '@shikijs/rehype';
import { CircleHelp, Info, Lightbulb, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { resolveUrl } from '@/lib/content';
import { obsidianEmbeds, rehypeWidgets, remarkCallouts, remarkDropToc } from '@/lib/markdown';
import CodeBlock from './CodeBlock';
import Mermaid from './Mermaid';
import Demo from './demos/Demo';

const ICONS: Record<string, LucideIcon | undefined> = {
  note: Info, tip: Lightbulb, warning: TriangleAlert, summary: Sparkles, question: CircleHelp,
};

const heading = (Tag: 'h2' | 'h3') =>
  function Heading({ node, children, id, ...props }: ComponentProps<'h2'> & { node?: unknown }) {
    return (
      <Tag id={id} {...props}>
        {children}
        {id && <a className="anchor" href={`#${id}`} aria-label="Liên kết tới mục này">#</a>}
      </Tag>
    );
  };

export default function Markdown({ body, rel }: { body: string; rel: string }) {
  return (
    <MarkdownAsync
      remarkPlugins={[remarkGfm, remarkDropToc, remarkCallouts]}
      rehypePlugins={[
        rehypeRaw,
        rehypeSlug,
        rehypeWidgets,
        [rehypeShiki, {
          themes: { light: 'github-light', dark: 'one-dark-pro' },
          defaultColor: false,
          lazy: true,
          langs: [],
          defaultLanguage: 'text',
          fallbackLanguage: 'text',
          addLanguageClass: true,
        }],
      ]}
      urlTransform={(url) => resolveUrl(rel, url)}
      components={{
        h2: heading('h2'),
        h3: heading('h3'),
        a: ({ node, href = '', ...props }) =>
          href.startsWith('/notes/') ? <Link href={href} {...props} /> : <a href={href} {...props} />,
        img: ({ node, ...props }) => <img loading="lazy" {...props} />,
        table: ({ node, ...props }) => <div className="table-wrap"><table {...props} /></div>,
        p: ({ node, children, ...props }) => {
          const Icon = ICONS[(props as Record<string, string>)['data-callout']];
          return <p {...props}>{Icon && <Icon size={18} aria-hidden />}{Icon ? <span>{children}</span> : children}</p>;
        },
        summary: ({ node, children, ...props }) => {
          const Icon = ICONS[(props as Record<string, string>)['data-callout']] ?? CircleHelp;
          return <summary {...props}><Icon size={18} aria-hidden /><span>{children}</span></summary>;
        },
        div: ({ node, ...props }) => {
          const data = props as Record<string, string>;
          if (data['data-widget'] === 'mermaid') return <Mermaid chart={data['data-source']} />;
          if (data['data-widget'] === 'demo') return <Demo name={data['data-source'].trim()} />;
          return <div {...props} />;
        },
        pre: ({ node, ...props }) => {
          const code: any = node?.children[0];
          // Shiki ghi class dưới dạng `class` hoặc `className` tuỳ phiên bản.
          const classes = [code?.properties?.className, code?.properties?.class].flat().join(' ');
          const lang = /language-([\w+-]+)/.exec(classes)?.[1];
          return <CodeBlock lang={lang && lang !== 'text' ? lang : ''}><pre {...props} /></CodeBlock>;
        },
      }}
    >
      {obsidianEmbeds(body)}
    </MarkdownAsync>
  );
}
