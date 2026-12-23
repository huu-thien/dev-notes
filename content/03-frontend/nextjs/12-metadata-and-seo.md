---
title: "Metadata và SEO"
status: done
---

# Metadata và SEO

> [!summary] Tóm tắt 30 giây
> - Khai báo `metadata` tĩnh hoặc `generateMetadata` động trong `layout` / `page` (chỉ Server Component).
> - Next.js tự thêm `charset` và `viewport`. Metadata con ghi đè và gộp nông với cha.
> - File quy ước `sitemap.ts`, `robots.ts`, `opengraph-image` tự sinh thẻ và endpoint.
> - Server rendering giúp bot đọc nội dung. Thứ hạng còn phụ thuộc nội dung và tốc độ.

## Mục lục

- [1. Metadata tĩnh](#1-metadata-tĩnh)
- [2. generateMetadata](#2-generatemetadata)
- [3. Streaming metadata](#3-streaming-metadata)
- [4. Viewport](#4-viewport)
- [5. File metadata](#5-file-metadata)
- [6. Ảnh Open Graph động](#6-ảnh-open-graph-động)
- [7. JSON-LD](#7-json-ld)
- [8. Checklist SEO](#8-checklist-seo)

## 1. Metadata tĩnh

```tsx
// app/layout.tsx
import type { Metadata } from 'next'

export const metadata: Metadata = {
  metadataBase: new URL('https://shop.example.com'),
  title: { default: 'Shop', template: '%s | Shop' },
  description: 'Cửa hàng trực tuyến',
  openGraph: { type: 'website', locale: 'vi_VN', siteName: 'Shop' },
}
```

```tsx
// app/about/page.tsx  →  tiêu đề: "Giới thiệu | Shop"
export const metadata: Metadata = {
  title: 'Giới thiệu',
  alternates: { canonical: '/about' },
}
```

Metadata các cấp được gộp **nông**: con khai báo `openGraph` thì thay cả object `openGraph` của cha.

## 2. generateMetadata

```tsx
// app/blog/[slug]/page.tsx
import type { Metadata, ResolvingMetadata } from 'next'
import { cache } from 'react'

const getPost = cache(async (slug: string) => db.post.findUnique({ where: { slug } }))

export async function generateMetadata(
  { params }: PageProps<'/blog/[slug]'>,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) return {}
  const previous = (await parent).openGraph?.images ?? []

  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: { title: post.title, images: [post.cover, ...previous] },
  }
}

export default async function Page({ params }: PageProps<'/blog/[slug]'>) {
  const { slug } = await params
  const post = await getPost(slug) // cùng request: không query lại
  return <h1>{post?.title}</h1>
}
```

Với `fetch` thì tự được memoize, với ORM dùng `cache()`.

## 3. Streaming metadata

Ở trang động, Next.js có thể gửi HTML trước rồi chèn thẻ metadata sau, để không chặn nội dung. Bot chỉ đọc HTML (danh sách cấu hình bằng `htmlLimitedBots`) được chờ metadata để thẻ nằm sẵn trong `<head>`.

> [!note] Với Cache Components
> Nếu `generateMetadata` đọc dữ liệu runtime (cookie...) trong khi phần còn lại của trang hoàn toàn tĩnh, Next.js yêu cầu bạn nói rõ ý định: thêm một component động gọi `await connection()` bọc trong `<Suspense>`, hoặc nếu dữ liệu là bên ngoài thì dùng `'use cache'` trong hàm lấy dữ liệu.

## 4. Viewport

Tách riêng khỏi `metadata`:

```tsx
import type { Viewport } from 'next'

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
}
```

Đừng chặn zoom (`maximumScale: 1`), ảnh hưởng khả năng truy cập.

## 5. File metadata

| File | Sinh ra |
|---|---|
| `app/favicon.ico`, `icon.png`, `apple-icon.png` | Thẻ icon |
| `opengraph-image.*`, `twitter-image.*` | Ảnh chia sẻ |
| `sitemap.ts` | `/sitemap.xml` |
| `robots.ts` | `/robots.txt` |

```ts
// app/sitemap.ts
import type { MetadataRoute } from 'next'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await db.post.findMany({ select: { slug: true, updatedAt: true } })
  return [
    { url: 'https://shop.example.com', changeFrequency: 'daily', priority: 1 },
    ...posts.map((p) => ({
      url: `https://shop.example.com/blog/${p.slug}`,
      lastModified: p.updatedAt,
    })),
  ]
}
```

```ts
// app/robots.ts
import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/admin/' },
    sitemap: 'https://shop.example.com/sitemap.xml',
  }
}
```

`robots.txt` chỉ là lời đề nghị, không bảo vệ trang `/admin`.

## 6. Ảnh Open Graph động

```tsx
// app/blog/[slug]/opengraph-image.tsx
import { ImageResponse } from 'next/og'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 64,
          background: 'white',
        }}
      >
        {slug}
      </div>
    ),
    size
  )
}
```

`ImageResponse` chỉ hỗ trợ một phần CSS (flexbox được, `display: grid` thì không). Từ Next.js 16, `params` ở đây là Promise.

## 7. JSON-LD

Dữ liệu có cấu trúc cho kết quả tìm kiếm:

```tsx
export function ProductJsonLd({ name, price }: { name: string; price: number }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    offers: { '@type': 'Offer', price, priceCurrency: 'VND' },
  }
  return (
    <script
      type="application/ld+json"
      // thay "<" để chuỗi từ database không đóng được thẻ script
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}
```

Thiếu bước `replace` là lỗ hổng XSS.

## 8. Checklist SEO

- Mỗi trang có `title`, `description` riêng, `canonical`.
- HTML có đúng một `<h1>`, heading theo thứ tự, ảnh có `alt`, link là `<a href>` thật (`Link`).
- Nội dung quan trọng render trên server.
- `sitemap`, `robots`, trả `404` đúng cho nội dung đã xóa, `301`/`308` khi đổi URL.
- Core Web Vitals: LCP, CLS, INP (xem [Performance và SEO](../performance-seo/01-browser-rendering-pipeline.md)).
- `<html lang="vi">`, và `alternates.languages` nếu đa ngôn ngữ.

## Câu hỏi phỏng vấn

> [!question]- `metadata` và `generateMetadata` khác gì?
> `metadata` là object tĩnh. `generateMetadata` là hàm async khi cần dữ liệu theo params hoặc từ API. Một segment chỉ dùng một trong hai, và chỉ trong Server Component.

> [!question]- Client Component có set metadata được không?
> Không qua Metadata API. Đặt ở page/layout server và render Client Component bên trong. React 19 cho phép render thẻ `<title>` trong component, nhưng Metadata API là cách nên dùng.

## Tham khảo

- [Metadata and OG images](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)
- [generateMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
- [Metadata files](https://nextjs.org/docs/app/api-reference/file-conventions/metadata)
- [ImageResponse](https://nextjs.org/docs/app/api-reference/functions/image-response)

---

- Trước đó: [Xử lý lỗi](11-error-handling.md)
- Tiếp theo: [Ảnh và font](13-images-and-fonts.md)
