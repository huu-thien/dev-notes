import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSlug from 'rehype-slug';
import rehypeHighlight from 'rehype-highlight';
import { resolveUrl } from '@/lib/content';
import { obsidianEmbeds, remarkCallouts } from '@/lib/markdown';
import Mermaid from './Mermaid';
import Demo from './demos/Demo';

const textOf = (node: any): string => node.value ?? node.children?.map(textOf).join('') ?? '';

export default function Markdown({ body, rel }: { body: string; rel: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkCallouts]}
      rehypePlugins={[rehypeRaw, rehypeSlug, rehypeHighlight]}
      urlTransform={(url) => resolveUrl(rel, url)}
      components={{
        a: ({ node, href = '', ...props }) =>
          href.startsWith('/notes/') ? <Link href={href} {...props} /> : <a href={href} {...props} />,
        img: ({ node, ...props }) => <img loading="lazy" {...props} />,
        table: ({ node, ...props }) => <div className="table-wrap"><table {...props} /></div>,
        pre: ({ node, ...props }) => {
          const code: any = node?.children[0];
          const classes: string[] = code?.properties?.className ?? [];
          if (classes.includes('language-mermaid')) return <Mermaid chart={textOf(code)} />;
          if (classes.includes('language-demo')) return <Demo name={textOf(code).trim()} />;
          return <pre {...props} />;
        },
      }}
    >
      {obsidianEmbeds(body)}
    </ReactMarkdown>
  );
}
