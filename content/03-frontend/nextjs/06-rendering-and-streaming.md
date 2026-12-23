---
title: "Rendering: CSR, SSR, SSG, ISR, PPR và streaming"
status: done
---

# Rendering: CSR, SSR, SSG, ISR, PPR và streaming

> [!summary] Tóm tắt 30 giây
> - Câu hỏi cốt lõi: HTML được tạo **ở đâu** (server hay trình duyệt) và **khi nào** (lúc build hay lúc request).
> - **Static** (SSG) tạo lúc build, **Dynamic** (SSR) tạo mỗi request, **ISR** tạo tĩnh rồi làm mới định kỳ, **CSR** tạo ở trình duyệt.
> - Next.js 16 với `cacheComponents` dùng **Partial Prerendering**: một trang có cả phần tĩnh lẫn phần động.
> - **Streaming** gửi HTML theo từng mảnh: khung trước, phần chậm sau, chia bằng `<Suspense>`.

## Mục lục

- [1. Các chiến lược render](#1-các-chiến-lược-render)
- [2. Mô hình cũ: cả route tĩnh hoặc động](#2-mô-hình-cũ-cả-route-tĩnh-hoặc-động)
- [3. Cache Components và Partial Prerendering](#3-cache-components-và-partial-prerendering)
- [4. Cái gì làm một phần thành động](#4-cái-gì-làm-một-phần-thành-động)
- [5. Streaming với Suspense](#5-streaming-với-suspense)
- [6. loading.tsx](#6-loadingtsx)
- [7. Truyền promise cho client](#7-truyền-promise-cho-client)
- [8. Status code khi streaming](#8-status-code-khi-streaming)
- [9. Đẩy truy cập động xuống thấp](#9-đẩy-truy-cập-động-xuống-thấp)

## 1. Các chiến lược render

| Chiến lược | HTML tạo ở đâu, khi nào | Ưu | Nhược | Hợp với |
|---|---|---|---|---|
| **CSR** | Trình duyệt, sau khi tải JS | Server nhẹ, tương tác phong phú | Màn hình trắng lúc đầu, SEO kém hơn, nặng cho máy yếu | Dashboard sau đăng nhập |
| **SSR** (dynamic) | Server, mỗi request | Dữ liệu luôn mới, cá nhân hóa | Tốn tài nguyên, TTFB phụ thuộc dữ liệu | Trang theo người dùng |
| **SSG** (static) | Server, lúc build | Rất nhanh, cache CDN | Muốn đổi phải build lại | Tài liệu, blog |
| **ISR** | Build, rồi tạo lại nền theo thời gian hoặc sự kiện | Nhanh như tĩnh, vẫn cập nhật | Có khoảng dữ liệu cũ | Sản phẩm, tin tức |
| **PPR** | Khung tĩnh lúc build, phần động lúc request, cùng một response | Nhanh và vẫn cá nhân hóa được | Cần hiểu `<Suspense>` và cache | Đa số trang |

> [!note] Đừng nhầm "dynamic rendering" với CSR
> **Dynamic rendering** là render **trên server** tại thời điểm request. **CSR** là render ở trình duyệt. Client Component vẫn được prerender thành HTML, không phải CSR thuần.

## 2. Mô hình cũ: cả route tĩnh hoặc động

Khi **không** bật `cacheComponents`, Next.js quyết định theo **cả route**:

- Mặc định prerender lúc build.
- Dùng `cookies()`, `headers()`, `searchParams`, hoặc `fetch` với `cache: 'no-store'` thì cả route thành dynamic.
- ISR: `export const revalidate = 3600`.
- Ép chế độ: `export const dynamic = 'force-dynamic'` hoặc `'force-static'`.

```tsx
// Mô hình cũ (không bật cacheComponents)
export const revalidate = 3600 // tạo lại tối đa 1 lần mỗi giờ

export default async function Page() {
  const posts = await fetch('https://api.example.com/posts', {
    next: { revalidate: 3600 },
  }).then((r) => r.json())
  return <pre>{JSON.stringify(posts, null, 2)}</pre>
}
```

Chi tiết ở [Caching](08-caching-and-revalidation.md#8-mô-hình-cũ-không-bật-cachecomponents).

## 3. Cache Components và Partial Prerendering

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}

export default nextConfig
```

Dự án tạo mới bằng `create-next-app` bật sẵn Cache Components. Dự án nâng cấp phải tự bật, và bản major kế tiếp dự kiến bật mặc định rồi bỏ hai option này.

Mô hình mới: mỗi trang có một **static shell** được prerender, gồm:

1. Phần tĩnh thuần (markup, tính toán đồng bộ).
2. Phần được cache bằng `'use cache'`.
3. Fallback của các `<Suspense>` bọc phần động.

```tsx
import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { cacheLife } from 'next/cache'

export default function ShopPage() {
  return (
    <>
      <h1>Cửa hàng</h1> {/* tĩnh */}
      <Categories /> {/* cache */}
      <Suspense fallback={<p>Đang tải giỏ hàng...</p>}>
        <Cart /> {/* động */}
      </Suspense>
    </>
  )
}

async function Categories() {
  'use cache'
  cacheLife('days')
  const res = await fetch('https://api.example.com/categories')
  const categories: { id: string; name: string }[] = await res.json()
  return (
    <ul>
      {categories.map((c) => (
        <li key={c.id}>{c.name}</li>
      ))}
    </ul>
  )
}

async function Cart() {
  const cartId = (await cookies()).get('cartId')?.value
  return <p>Giỏ hàng: {cartId ?? 'trống'}</p>
}
```

```mermaid
flowchart LR
    R["Request"] --> A["Gửi ngay static shell: h1, danh mục, fallback"]
    A --> B["Server chạy Cart"]
    B --> C["Stream HTML của Cart, thay fallback"]
```

Tất cả nằm trong **một** response HTTP.

> [!warning] Build sẽ báo lỗi "blocking route"
> Với `cacheComponents`, truy cập dữ liệu động mà không có `<Suspense>` phía trên và không cache thì Next.js báo lỗi. Ba cách sửa: bọc `<Suspense>`, thêm `'use cache'`, hoặc khai báo `export const instant = false` để chấp nhận route chặn.

## 4. Cái gì làm một phần thành động

| Nguồn | Ghi chú |
|---|---|
| `cookies()`, `headers()`, `draftMode()` | Dữ liệu runtime |
| `params`, `searchParams` | Runtime nếu không có `generateStaticParams` |
| `fetch` hoặc query DB không cache | Dữ liệu chưa cache |
| `connection()` | Ép chờ request thật |
| `Date.now()`, `Math.random()`, `crypto.randomUUID()` | Cần đánh dấu rõ, xem dưới |

Giá trị ngẫu nhiên hoặc thời gian hiện tại bị coi là mơ hồ khi prerender: bạn muốn một giá trị cố định lúc build, hay mới mỗi request? Phải chọn:

```tsx
import { io } from 'next/cache'

async function RequestId() {
  await io() // 16.3+: phần này không prerender
  return <p>{crypto.randomUUID()}</p>
}
```

`io()` đặt trong `<Suspense>`. Trong Client Component dùng `use(io())`. `connection()` từ `next/server` cũng được, nhưng nó đợi một request thật và không dùng được trong `'use cache'`. Muốn giữ nguyên một giá trị cho mọi người thì đưa vào `'use cache'`.

Route không có dữ liệu động nào thì toàn bộ là shell tĩnh. Với route động, `generateStaticParams` cho phép prerender sẵn một số URL.

## 5. Streaming với Suspense

Không streaming: server chờ **mọi** query rồi mới gửi HTML, TTFB bằng query chậm nhất. Streaming: gửi khung trước, phần chậm gửi sau.

```tsx
import { Suspense } from 'react'

export default function Dashboard() {
  return (
    <main>
      <h1>Dashboard</h1>
      <Suspense fallback={<CardSkeleton />}>
        <Revenue />
      </Suspense>
      <Suspense fallback={<CardSkeleton />}>
        <Orders />
      </Suspense>
    </main>
  )
}

function CardSkeleton() {
  return <div style={{ height: 120 }} aria-busy="true" />
}

async function Revenue() {
  const data = await fetch('https://api.example.com/revenue').then((r) => r.json())
  return <p>Doanh thu: {data.total}</p>
}

async function Orders() {
  const data = await fetch('https://api.example.com/orders').then((r) => r.json())
  return <p>Đơn hàng: {data.count}</p>
}
```

Hai boundary **anh em** chạy song song, cái nào xong trước hiện trước. Ảnh hưởng tới Web Vitals:

- **TTFB/FCP**: tốt hơn vì khung về sớm.
- **LCP**: phần tử LCP nên nằm **ngoài** Suspense, nếu không phải chờ boundary.
- **CLS**: skeleton cùng kích thước với nội dung thật.
- **INP**: mỗi boundary hydrate riêng (selective hydration).

Đừng bọc Suspense khi không cần: mỗi boundary là một lần React có thể hiện fallback.

## 6. loading.tsx

`loading.tsx` tự bọc `page` (và các segment con) trong `<Suspense>`:

```tsx
// app/dashboard/loading.tsx
export default function Loading() {
  return <p>Đang tải...</p>
}
```

Nó **không** bọc `layout.tsx` cùng cấp. Nếu layout đọc `cookies()` hay fetch chậm thì fallback này không giúp: hãy đặt `<Suspense>` riêng trong layout.

| | `loading.tsx` | `<Suspense>` |
|---|---|---|
| Phạm vi | Cả segment | Đúng khối cần |
| Dùng khi | Trang phụ thuộc gần như toàn bộ vào dữ liệu | Muốn khung và nhiều phần hiện độc lập |

## 7. Truyền promise cho client

Server bắt đầu fetch nhưng **không await**, truyền promise xuống client:

```tsx
// app/page.tsx
import { Suspense } from 'react'
import { StatsChart, type Stats } from './stats-chart'

async function getStats(): Promise<Stats> {
  const res = await fetch('https://api.example.com/stats')
  return res.json()
}

export default function Page() {
  const statsPromise = getStats()
  return (
    <Suspense fallback={<p>Đang tải biểu đồ...</p>}>
      <StatsChart dataPromise={statsPromise} />
    </Suspense>
  )
}
```

```tsx
// app/stats-chart.tsx
'use client'
import { use } from 'react'

export type Stats = { revenue: number }

export function StatsChart({ dataPromise }: { dataPromise: Promise<Stats> }) {
  const stats = use(dataPromise) // suspend cho tới khi có
  return <p>{stats.revenue}</p>
}
```

Promise phải được tạo trên server (hoặc từ cache ổn định). Tạo promise mới trong thân Client Component rồi `use` nó sẽ lặp vô hạn.

## 8. Status code khi streaming

Đã gửi byte đầu tiên thì **không đổi được** status và header. Hệ quả:

- `notFound()` sau khi stream bắt đầu: vẫn `200`, Next.js chèn `<meta name="robots" content="noindex">`.
- `redirect()` giữa chừng: thành redirect phía client.
- Với Cache Components, shell được gửi trước nên kiểm tra lúc request luôn trả `200`. Cần `404`/`403` thật thì kiểm tra trong [Proxy](10-route-handlers-and-proxy.md) hoặc `redirects` của config.
- Bot chỉ đọc HTML (không chạy JS) được render theo kiểu chặn để metadata nằm trong `<head>`.

Self-host sau nginx cần tắt buffering bằng header `X-Accel-Buffering: no`, nếu không streaming vô tác dụng (xem [Deploy](18-deployment.md)).

## 9. Đẩy truy cập động xuống thấp

```tsx
// ❌ await params ở cao: cả layout không prerender được
export default async function Layout({ children, params }: LayoutProps<'/[team]'>) {
  const { team } = await params
  return (
    <>
      <TeamHeader team={team} />
      {children}
    </>
  )
}
```

```tsx
// ✅ truyền promise xuống, chỉ header phải chờ
export default function Layout({ children, params }: LayoutProps<'/[team]'>) {
  return (
    <>
      <Suspense fallback={<HeaderSkeleton />}>
        {params.then(({ team }) => (
          <TeamHeader team={team} />
        ))}
      </Suspense>
      {children}
    </>
  )
}
```

## Câu hỏi phỏng vấn

> [!question]- SSG, SSR và ISR khác nhau thế nào?
> SSG tạo HTML lúc build. SSR tạo mỗi request. ISR phục vụ bản tĩnh và tạo lại ở nền sau một khoảng thời gian hoặc khi được gọi revalidate.

> [!question]- PPR giải quyết vấn đề gì?
> Trước đây một mảnh động (ví dụ giỏ hàng) kéo cả route sang SSR. PPR prerender khung và phần cache, chỉ stream phần động, trong cùng một request.

> [!question]- Vì sao streaming xong không trả được 404?
> Status nằm ở header, header đã gửi trước phần thân. Muốn 404 thật phải quyết định trước khi stream.

## Tham khảo

- [Caching (Cache Components)](https://nextjs.org/docs/app/getting-started/caching)
- [Streaming](https://nextjs.org/docs/app/guides/streaming)
- [loading.js](https://nextjs.org/docs/app/api-reference/file-conventions/loading)
- [React Suspense](https://react.dev/reference/react/Suspense)

---

- Trước đó: [Server và Client Components](05-server-and-client-components.md)
- Tiếp theo: [Data fetching](07-data-fetching.md)
