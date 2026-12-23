---
title: "Tối ưu performance và SEO với React và Next.js"
status: done
---

# Tối ưu performance và SEO với React và Next.js

> [!summary] Tóm tắt 30 giây
> - Phiên bản áp dụng: **React 19.3**, **Next.js 16.5** (App Router), React Compiler 1.x.
> - Thứ tự: gửi ít JS (Server Components) → tải đúng lúc (`lazy`, Suspense) → render ít lại (state đúng chỗ, Compiler).
> - `next/image`: `priority` **deprecated** từ Next 16, dùng `preload` hoặc `loading="eager"` + `fetchPriority="high"`.
> - Next 16: metadata bằng `metadata`/`generateMetadata`, cache bằng `"use cache"` (Cache Components).

## Mục lục

- [1. Gửi ít JavaScript hơn](#1-gửi-ít-javascript-hơn)
- [2. Code splitting](#2-code-splitting)
- [3. Render ít lại](#3-render-ít-lại)
- [4. Ảnh, font, script](#4-ảnh-font-script)
- [5. Rendering và caching trong Next.js](#5-rendering-và-caching-trong-nextjs)
- [6. Navigation và prefetch](#6-navigation-và-prefetch)
- [7. SEO trong Next.js](#7-seo-trong-nextjs)
- [8. Cách cũ: Pages Router](#8-cách-cũ-pages-router)

Kiến thức nền nằm ở phần React ([Performance và React Compiler](../react/13-performance-and-compiler.md)) và phần Next.js ([Server và Client Components](../nextjs/05-server-and-client-components.md), [ảnh và font](../nextjs/13-images-and-fonts.md), [metadata và SEO](../nextjs/12-metadata-and-seo.md)), bài này chỉ nói góc tối ưu.

## 1. Gửi ít JavaScript hơn

Server Component không gửi code của nó xuống client. Đặt `'use client'` ở **lá** của cây:

```tsx
// app/products/[id]/page.tsx (Server Component)
import { AddToCart } from './add-to-cart';

async function getProduct(id: string) {
  const res = await fetch(`https://api.example.com/products/${id}`);
  if (!res.ok) throw new Error('Không tải được sản phẩm');
  return res.json() as Promise<{ id: string; name: string; description: string }>;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  return (
    <article>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <AddToCart productId={product.id} />
    </article>
  );
}
```

```tsx
// app/products/[id]/add-to-cart.tsx
'use client';
import { useState } from 'react';

export function AddToCart({ productId }: { productId: string }) {
  const [added, setAdded] = useState(false);
  return (
    <button onClick={() => setAdded(true)} data-id={productId}>
      {added ? 'Đã thêm' : 'Thêm vào giỏ'}
    </button>
  );
}
```

Khi bật Cache Components, dữ liệu không cache phải nằm trong `<Suspense>` hoặc `"use cache"`, nếu không Next báo lỗi prerender.

## 2. Code splitting

```tsx
import { lazy, Suspense, useState } from 'react';

const Chart = lazy(() => import('./chart')); // khai báo NGOÀI component

export function Report() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Xem biểu đồ</button>
      {open && (
        <Suspense fallback={<div style={{ minHeight: 320 }}>Đang tải…</div>}>
          <Chart />
        </Suspense>
      )}
    </>
  );
}
```

- Fallback cùng kích thước để tránh CLS.
- Next.js tự split theo route. `next/dynamic` thêm tuỳ chọn `ssr: false` (chỉ dùng được trong Client Component).
- Cập nhật không gấp bọc `startTransition` hoặc `useDeferredValue` để input không giật.

## 3. Render ít lại

Đo bằng React DevTools Profiler trước khi sửa.

| Cách | Khi nào |
|---|---|
| Đặt state gần nơi dùng | Luôn làm trước |
| Truyền `children` thay vì render bên trong component có state | Cô lập re-render |
| **React Compiler** (1.0 stable từ 10/2025) | Tự memo hoá, giảm `useMemo`/`useCallback` viết tay |
| `memo`, `useMemo`, `useCallback` | Code chưa bật Compiler, hoặc cần kiểm soát cụ thể |
| Virtualization | Danh sách lớn |
| `<Activity mode="hidden">` | Giữ state và chuẩn bị trước phần đang ẩn |

```ts
// next.config.ts
import type { NextConfig } from 'next';

const config: NextConfig = { reactCompiler: true };
export default config;
```

(cần `babel-plugin-react-compiler`)

```tsx
const value = useMemo(() => computeExpensive(a, b), [a, b]);
const onSave = useCallback(() => save(a, b), [a, b]);
```

> [!warning] Context không phải công cụ tối ưu re-render
> Mọi consumer re-render khi `value` đổi, `memo` không chặn được. `useReducer` cũng không tự giảm render. Tách context theo tần suất đổi, hoặc dùng store có selector: xem [state management](../state-management/01-choosing-state.md).

## 4. Ảnh, font, script

```tsx
import Image from 'next/image';
import hero from './hero.jpg';

export function Hero() {
  return (
    <Image
      src={hero}
      alt="Bộ sưu tập mùa đông"
      sizes="100vw"
      placeholder="blur"
      loading="eager"
      fetchPriority="high"
    />
  );
}
```

| Prop | Ghi chú (Next 16) |
|---|---|
| `preload` | Chèn `<link rel="preload">`, không tự đặt priority |
| `priority` | **Deprecated** |
| `loading="eager"` | Tắt lazy cho ảnh trên màn hình đầu |
| `sizes` | Bắt buộc nên có khi dùng `fill` hoặc ảnh responsive |
| `quality` | Phải nằm trong `images.qualities` (mặc định `[75]`) |

Ảnh đã tối ưu được cache ở server/CDN. Ảnh remote phải khai báo `images.remotePatterns`.

```tsx
// app/layout.tsx
import { Inter } from 'next/font/google';
import Script from 'next/script';

const inter = Inter({ subsets: ['latin', 'vietnamese'], display: 'swap' });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.className}>
      <body>
        {children}
        <Script src="https://example.com/analytics.js" strategy="lazyOnload" />
      </body>
    </html>
  );
}
```

`next/font` tự host font lúc build và sinh fallback khớp metric.

| `strategy` | Chạy |
|---|---|
| `beforeInteractive` | Trước hydration, chỉ cho script thật sự cần, đặt ở root layout |
| `afterInteractive` (mặc định) | Sớm, sau một phần hydration |
| `lazyOnload` | Khi rảnh |
| `worker` | Experimental |

React 19 còn có API báo trước tài nguyên trong `react-dom`: `preload`, `preinit`, `preconnect`, `prefetchDNS`, `preloadModule`.

## 5. Rendering và caching trong Next.js

Với `cacheComponents: true` (mặc định của app tạo mới bằng `create-next-app`), mỗi route có **khung tĩnh** prerender và phần động stream vào (Partial Prerendering).

```ts
// next.config.ts
const config = { cacheComponents: true, partialPrefetching: true };
export default config;
```

```tsx
import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { cookies } from 'next/headers';

async function ProductList() {
  'use cache';
  cacheLife('hours');
  cacheTag('products');
  const res = await fetch('https://api.example.com/products');
  const products: { id: string; name: string }[] = await res.json();
  return <ul>{products.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}

async function Greeting() {
  const name = (await cookies()).get('name')?.value ?? 'bạn';
  return <p>Chào {name}</p>;
}

export default function Page() {
  return (
    <>
      <ProductList />                         {/* nằm trong khung tĩnh */}
      <Suspense fallback={<p>…</p>}>
        <Greeting />                          {/* stream theo request */}
      </Suspense>
    </>
  );
}
```

Làm mới theo sự kiện bằng `updateTag` / `revalidateTag`, chi tiết ở [caching và revalidation](../nextjs/08-caching-and-revalidation.md).

Cache header tuỳ chỉnh cho file trong `public/`:

```ts
const config = {
  async headers() {
    return [
      {
        source: '/fonts/:path*',   // ✅ chỉ thư mục file không đổi, không dùng '/(.*)'
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};
export default config;
```

Deploy trên Vercel hay CDN bất kỳ đều hưởng lợi từ header đúng, xem [HTTP caching](06-http-caching.md).

## 6. Navigation và prefetch

```tsx
import Link from 'next/link';

export function Nav() {
  return (
    <nav>
      <Link href="/about">Giới thiệu</Link>
      <Link href="/reports" prefetch={false}>Báo cáo</Link>
    </nav>
  );
}
```

| `prefetch` (App Router 16.5) | Hành vi (chỉ production) |
|---|---|
| mặc định / `"auto"` | Khi vào viewport. Route tĩnh: cả trang. Route động: tới `loading.tsx` gần nhất. Với `partialPrefetching`: App Shell |
| `true` / `"prefetch"` | Prefetch đầy đủ hơn |
| `"navigation"` | Thêm cả nội dung hoãn bằng `navigation()` (tốn server) |
| `false` | Không prefetch |

`<Link>` tự render `<a>`, không bọc thêm `<a>` bên trong (cú pháp trước Next 13).

## 7. SEO trong Next.js

```tsx
// app/blog/[slug]/page.tsx
import type { Metadata } from 'next';

type Props = { params: Promise<{ slug: string }> };
declare function getPost(slug: string): Promise<{ title: string; excerpt: string; cover: string }>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: { title: post.title, description: post.excerpt, images: [post.cover] },
  };
}

export default async function Page({ params }: Props) {
  const post = await getPost((await params).slug);
  const jsonLd = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title };
  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <h1>{post.title}</h1>
    </article>
  );
}
```

Đặt `metadataBase` ở root layout để URL tương đối thành tuyệt đối. Metadata động được **stream**: bot chỉ đọc HTML (ví dụ `facebookexternalhit`) vẫn nhận trong `<head>`.

```ts
// app/sitemap.ts
import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: 'https://www.example.com', lastModified: new Date('2026-12-20') }];
}
```

```ts
// app/robots.ts
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/admin' },
    sitemap: 'https://www.example.com/sitemap.xml',
  };
}
```

React 19 cũng cho đặt `<title>`, `<meta>`, `<link>` ngay trong component, hữu ích cho app không dùng framework.

## 8. Cách cũ: Pages Router

Vẫn chạy và còn gặp nhiều trong dự án thật, nhưng code mới nên dùng App Router.

| Pages Router | App Router |
|---|---|
| `getStaticProps` | Server Component + `"use cache"` |
| `revalidate: 60` | `cacheLife` |
| `getStaticPaths` | `generateStaticParams` |
| `getServerSideProps` | Đọc request data trong `<Suspense>` |
| `next/head` | `metadata` |
| `_document` chèn Google Fonts | `next/font` |

```tsx
export async function getStaticPaths() {
  const posts: { id: string }[] = await (await fetch('https://api.example.com/posts')).json();
  return { paths: posts.map((p) => ({ params: { id: String(p.id) } })), fallback: false };
}

export async function getStaticProps({ params }: { params: { id: string } }) {
  const post = await (await fetch(`https://api.example.com/posts/${params.id}`)).json();
  return { props: { post }, revalidate: 60 };  // ISR: tối đa mỗi 60s tạo lại khi có request
}
```

`revalidate: 60` không phải hẹn giờ rebuild: request đầu tiên sau 60s vẫn nhận bản cũ và kích hoạt tạo lại ở nền.

## Lỗi thường gặp

- ❌ `'use client'` ở root layout.
- ❌ `lazy()` khai báo trong component: state reset mỗi render.
- ❌ Đặt `preload` cho mọi ảnh.
- ❌ Header `immutable` cho `/(.*)`.
- ❌ Fetch trong `useEffect` cho dữ liệu cần SEO.

## Câu hỏi phỏng vấn

> [!question]- Tối ưu một app Next.js chậm bắt đầu từ đâu?
> Đo (field, Lighthouse, `next analyze`), xác định LCP/INP/CLS, rồi: giảm client component, ảnh/font, cache và streaming, script bên thứ ba.

> [!question]- React Compiler thay được memo thủ công không?
> Phần lớn, với code tuân thủ Rules of React. Vẫn cần đặt state đúng chỗ và virtualization.

## Tham khảo

- [Next.js: Image](https://nextjs.org/docs/app/api-reference/components/image), [Caching](https://nextjs.org/docs/app/getting-started/caching), [Link](https://nextjs.org/docs/app/api-reference/components/link), [Metadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
- [React: lazy](https://react.dev/reference/react/lazy), [React Compiler](https://react.dev/learn/react-compiler)
- [React 19.3](https://react.dev/blog/2026/09/09/react-19-3)

---

[← SEO kỹ thuật](07-technical-seo.md) · [Câu hỏi phỏng vấn →](09-interview-questions.md)
