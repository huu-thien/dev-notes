import pages from './generated/pages.json';
import assets from './generated/assets.json';

export type Page = (typeof pages)[number];

export const allPages: Page[] = pages;
const bySlug = new Map(pages.map((p) => [p.slug, p]));
const byRel = new Map(pages.map((p) => [p.rel, p]));
const assetMap = assets as Record<string, string>;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export const getPage = (slug: string) => bySlug.get(slug);

function join(fromRel: string, target: string) {
  const stack = fromRel.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Đổi link tương đối trong markdown thành URL trên web. */
export function resolveUrl(fromRel: string, url: string): string {
  if (/^([a-z]+:|\/\/|#)/i.test(url)) return url;
  const [rawPath, hash] = url.split('#');
  const target = safeDecode(rawPath);
  const rel = join(fromRel, target);
  const suffix = hash ? `#${hash}` : '';

  const page = byRel.get(rel) ?? byRel.get(`${rel}/README.md`);
  if (page) return `/notes/${page.slug}/${suffix}`;

  // Obsidian cho phép chỉ ghi tên file, nên tìm theo tên nếu đường dẫn không khớp.
  const name = target.split('/').pop();
  const asset = assetMap[rel] ?? Object.entries(assetMap).find(([k]) => k.split('/').pop() === name)?.[1];
  return asset ? `${base}/files/${asset}` : url;
}
