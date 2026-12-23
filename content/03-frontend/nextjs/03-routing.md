---
title: "Routing trong App Router"
status: done
---

# Routing trong App Router

> [!summary] Tóm tắt 30 giây
> - Thư mục trong `app/` là **segment** của URL. Chỉ thư mục có `page.tsx` hoặc `route.ts` mới truy cập được.
> - `layout.tsx` bọc các trang con và **không render lại** khi chuyển giữa chúng.
> - Segment động: `[id]`, `[...slug]`, `[[...slug]]`. `params` và `searchParams` là **Promise**.
> - `(group)` gom nhóm không đổi URL, `_folder` ẩn khỏi router, `@slot` cho parallel route, `(.)` `(..)` cho intercepting route.

## Mục lục

- [1. Route theo thư mục](#1-route-theo-thư-mục)
- [2. Page và Layout](#2-page-và-layout)
- [3. Template](#3-template)
- [4. Segment động](#4-segment-động)
- [5. searchParams](#5-searchparams)
- [6. generateStaticParams](#6-generatestaticparams)
- [7. Route group và nhiều root layout](#7-route-group-và-nhiều-root-layout)
- [8. Parallel routes](#8-parallel-routes)
- [9. Intercepting routes và modal](#9-intercepting-routes-và-modal)
- [10. Thứ tự ưu tiên khi khớp URL](#10-thứ-tự-ưu-tiên-khi-khớp-url)

## 1. Route theo thư mục

```text
app/
├── page.tsx                 →  /
├── login/page.tsx           →  /login
├── blog/
│   ├── page.tsx             →  /blog
│   └── [slug]/page.tsx      →  /blog/:slug
└── api/health/route.ts      →  /api/health
```

Mỗi cấp thư mục tương ứng một đoạn giữa hai dấu `/`. `app/dashboard/settings/page.tsx` ứng với `/dashboard/settings`.

## 2. Page và Layout

`page` là component mặc định export của một URL. `layout` nhận `children` và bọc mọi trang nằm dưới nó.

```tsx
// app/layout.tsx: root layout, bắt buộc
import './globals.css'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  )
}
```

```tsx
// app/dashboard/layout.tsx: chỉ áp dụng cho /dashboard/**
import Link from 'next/link'

export default function DashboardLayout({ children }: LayoutProps<'/dashboard'>) {
  return (
    <div>
      <nav>
        <Link href="/dashboard">Tổng quan</Link>
        <Link href="/dashboard/settings">Cài đặt</Link>
      </nav>
      <main>{children}</main>
    </div>
  )
}
```

Layout lồng nhau theo cây thư mục:

```mermaid
flowchart TD
    R["app/layout (html, body)"] --> D["dashboard/layout (menu)"] --> P["dashboard/settings/page"]
```

Đặc điểm quan trọng của layout:

- Khi đi từ `/dashboard` sang `/dashboard/settings`, layout **giữ nguyên**: state, vị trí scroll của sidebar, input đang gõ không mất. Chỉ phần `page` thay đổi.
- Vì không render lại, layout **không nhận `searchParams`** và không biết pathname hiện tại. Cần thì dùng Client Component với `usePathname` / `useSearchParams`.
- Đừng kiểm tra quyền truy cập chỉ trong layout (xem [Authentication](16-authentication.md)).
- Layout không truyền được props xuống `children`. Cần cùng một dữ liệu ở cả hai thì gọi lại hàm lấy dữ liệu, đã được dedupe bằng `cache` (xem [Data fetching](07-data-fetching.md)).

Đánh dấu link đang active:

```tsx
'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <Link href={href} aria-current={pathname === href ? 'page' : undefined}>
      {children}
    </Link>
  )
}
```

> [!note] Khi route có segment động
> Với `cacheComponents`, component đọc `usePathname()` trên route có param chưa biết lúc build cần nằm trong `<Suspense>`.

## 3. Template

`template.tsx` giống layout nhưng tạo **instance mới** mỗi khi segment con đổi: state reset, `useEffect` chạy lại. Dùng khi cần animation vào trang hoặc ghi log mỗi lần xem. Không có nhu cầu đó thì dùng layout.

```tsx
// app/blog/template.tsx
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="fade-in">{children}</div>
}
```

## 4. Segment động

| Thư mục | URL | `params` |
|---|---|---|
| `blog/[slug]` | `/blog/a` | `{ slug: 'a' }` |
| `shop/[category]/[id]` | `/shop/shoes/7` | `{ category: 'shoes', id: '7' }` |
| `docs/[...slug]` | `/docs/a/b` | `{ slug: ['a', 'b'] }` |
| `docs/[[...slug]]` | `/docs` | `{ slug: undefined }` |
| `docs/[[...slug]]` | `/docs/a/b` | `{ slug: ['a', 'b'] }` |

`params` là **Promise** (bắt buộc từ Next.js 16, bản 15 còn cho truy cập đồng bộ tạm thời):

```tsx
// app/shop/[category]/[id]/page.tsx
import { notFound } from 'next/navigation'

export default async function Page({ params }: PageProps<'/shop/[category]/[id]'>) {
  const { category, id } = await params
  const productId = Number(id)
  if (!Number.isInteger(productId)) notFound() // param là input không tin cậy

  return <p>{category} / {productId}</p>
}
```

Trong Client Component dùng `use`:

```tsx
'use client'
import { use } from 'react'

export default function Page({ params }: PageProps<'/blog/[slug]'>) {
  const { slug } = use(params)
  return <h1>{slug}</h1>
}
```

Hoặc dùng hook `useParams()` ở bất kỳ Client Component nào trong cây.

> [!warning] Param luôn là chuỗi do người dùng gõ
> Type là `string`, không phải `number` hay union. Kiểm tra trước khi đưa vào query.

## 5. searchParams

Chỉ `page` nhận `searchParams`. Giá trị là `string`, `string[]` hoặc `undefined`.

```tsx
// app/search/page.tsx  →  /search?q=ao&page=2
export default async function Page({ searchParams }: PageProps<'/search'>) {
  const { q, page } = await searchParams
  const keyword = typeof q === 'string' ? q : ''
  const current = Math.max(1, Number(page) || 1)
  return <p>Tìm "{keyword}", trang {current}</p>
}
```

Đọc `searchParams` làm phần đó phụ thuộc request, không prerender trước được. Xem [Rendering](06-rendering-and-streaming.md).

## 6. generateStaticParams

Khai báo trước các giá trị param để render sẵn lúc build:

```tsx
// app/blog/[slug]/page.tsx
export async function generateStaticParams() {
  const posts: { slug: string }[] = await fetch('https://api.example.com/posts').then((r) =>
    r.json()
  )
  return posts.map((p) => ({ slug: p.slug }))
}
```

- Slug có trong danh sách: HTML được tạo lúc build.
- Slug khác: mặc định render lúc có request đầu tiên rồi lưu lại.
- Với `cacheComponents`, hàm này phải trả về **ít nhất một** param, mảng rỗng gây lỗi build.
- Ở mô hình cũ (không bật `cacheComponents`), `export const dynamicParams = false` trả 404 cho param ngoài danh sách. Khi bật `cacheComponents`, option này không dùng được nữa.

## 7. Route group và nhiều root layout

Thư mục trong ngoặc tròn **không xuất hiện trên URL**:

```text
app/
├── (auth)/
│   ├── layout.tsx          # layout riêng: form ở giữa màn hình
│   ├── login/page.tsx      →  /login
│   └── register/page.tsx   →  /register
└── (main)/
    ├── layout.tsx          # header + footer
    └── products/page.tsx   →  /products
```

Có thể bỏ `app/layout.tsx` và đặt mỗi nhóm một root layout riêng (mỗi cái có `<html>`, `<body>`). Khi đó chuyển giữa hai nhóm là **full page load**. Lưu ý không để hai group cùng tạo ra một URL (ví dụ `(a)/about` và `(b)/about`), sẽ lỗi build.

## 8. Parallel routes

Thư mục `@tên` là một **slot**: nhiều trang cùng render trong một layout, mỗi slot có `loading` và `error` riêng.

```text
app/dashboard/
├── layout.tsx
├── page.tsx
├── @analytics/
│   ├── page.tsx
│   └── default.tsx
└── @team/
    ├── page.tsx
    └── default.tsx
```

```tsx
// app/dashboard/layout.tsx
export default function Layout({ children, analytics, team }: LayoutProps<'/dashboard'>) {
  return (
    <>
      {children}
      <div className="grid grid-cols-2 gap-4">
        {analytics}
        {team}
      </div>
    </>
  )
}
```

Slot không làm thay đổi URL. Khi tải lại trang ở URL con mà một slot không có nội dung khớp, Next.js dùng `default.tsx` của slot đó.

> [!warning] Next.js 16 bắt buộc `default.tsx`
> Mỗi slot phải có `default.tsx`, thiếu là build lỗi. Trả `null` hoặc gọi `notFound()` tùy ý muốn.

Mọi slot đều render trên server kể cả khi layout không hiển thị nó, nên **mỗi slot phải tự kiểm tra quyền**.

## 9. Intercepting routes và modal

Intercepting route "chặn" điều hướng client để hiển thị một route khác ngay trên trang hiện tại, trong khi URL vẫn đổi.

| Ký hiệu | Khớp segment |
|---|---|
| `(.)` | cùng cấp |
| `(..)` | trên một cấp |
| `(..)(..)` | trên hai cấp |
| `(...)` | từ gốc `app/` |

Số cấp tính theo **segment URL**, không tính thư mục `@slot`.

```text
app/
├── layout.tsx                      # nhận thêm slot modal
├── page.tsx                        # feed
├── @modal/
│   ├── default.tsx                 # return null
│   └── (.)photo/[id]/page.tsx      # ảnh trong modal
└── photo/[id]/page.tsx             # trang ảnh đầy đủ
```

```tsx
// app/layout.tsx
export default function RootLayout({ children, modal }: LayoutProps<'/'>) {
  return (
    <html lang="vi">
      <body>
        {children}
        {modal}
      </body>
    </html>
  )
}
```

```tsx
// app/@modal/(.)photo/[id]/page.tsx
import { Modal } from '@/components/modal'

export default async function PhotoModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <Modal>Ảnh số {id}</Modal>
}
```

```tsx
// components/modal.tsx
'use client'
import { useRouter } from 'next/navigation'

export function Modal({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  return (
    <div role="dialog" aria-modal="true">
      <button onClick={() => router.back()}>Đóng</button>
      {children}
    </div>
  )
}
```

```mermaid
flowchart TD
    A["Đang ở feed, bấm Link tới /photo/7"] --> B["Hiện modal trên feed, URL là /photo/7"]
    C["Mở trực tiếp hoặc F5 /photo/7"] --> D["Hiện trang ảnh đầy đủ"]
```

Kết quả: modal chia sẻ được bằng link, nút Back đóng modal, tải lại không mất nội dung. Ví dụ trên giản lược phần accessibility (focus trap, phím Esc). Dùng `<dialog>` hoặc component dialog có sẵn trong dự án thật.

## 10. Thứ tự ưu tiên khi khớp URL

Route cụ thể thắng route chung: segment tĩnh, rồi `[id]`, rồi `[...slug]`, rồi `[[...slug]]`. Ví dụ `/blog/new` khớp `blog/new/page.tsx` trước `blog/[slug]/page.tsx`.

## Lỗi thường gặp

- ❌ `const { id } = params` trong Next.js 16. ✅ `const { id } = await params`.
- ❌ Đọc `searchParams` trong `layout.tsx`. ✅ Đọc ở `page`, hoặc `useSearchParams` trong Client Component.
- ❌ Thiếu `default.tsx` cho slot. ✅ Thêm cho mọi slot.
- ❌ Nghĩ `(auth)` nằm trong URL. ✅ URL là `/login`, không phải `/(auth)/login`.

## Câu hỏi phỏng vấn

> [!question]- Layout và template khác nhau thế nào?
> Layout được giữ lại giữa các lần điều hướng trong phạm vi của nó. Template được tạo mới (mount lại, mất state) khi chuyển sang segment con khác.

> [!question]- Vì sao `params` là Promise?
> Để Next.js bắt đầu render phần không phụ thuộc request trước, chỉ phần `await` giá trị mới phải chờ. Đây là nền tảng cho prerender một phần.

> [!question]- Làm modal có URL riêng thế nào?
> Parallel route (`@modal`) kết hợp intercepting route (`(.)photo/[id]`), kèm `default.tsx` trả `null`.

## Tham khảo

- [Layouts and pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages)
- [Dynamic segments](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
- [Parallel routes](https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes)
- [Intercepting routes](https://nextjs.org/docs/app/api-reference/file-conventions/intercepting-routes)
- [Route groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups)

---

- Trước đó: [Cài đặt và cấu trúc dự án](02-setup-and-project-structure.md)
- Tiếp theo: [Linking và Navigation](04-linking-and-navigation.md)
