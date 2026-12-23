---
title: "Linking, điều hướng và prefetch"
status: done
---

# Linking, điều hướng và prefetch

> [!summary] Tóm tắt 30 giây
> - Có 4 cách chuyển trang: `<Link>`, `useRouter()` (client), `redirect()` (server), History API.
> - Ưu tiên `<Link>`: là thẻ `<a>` thật, có prefetch, giữ layout.
> - Điều hướng trong App Router không tải lại trang: trình duyệt xin **RSC payload** của phần thay đổi.
> - Với `partialPrefetching`, mỗi route được prefetch sẵn một **App Shell** nên bấm là thấy khung ngay.

## Mục lục

- [1. Điều gì xảy ra khi chuyển trang](#1-điều-gì-xảy-ra-khi-chuyển-trang)
- [2. Link](#2-link)
- [3. Prefetch](#3-prefetch)
- [4. useRouter](#4-userouter)
- [5. redirect và permanentRedirect](#5-redirect-và-permanentredirect)
- [6. History API](#6-history-api)
- [7. Phản hồi khi đang chuyển trang](#7-phản-hồi-khi-đang-chuyển-trang)
- [8. Chọn cách nào](#8-chọn-cách-nào)

## 1. Điều gì xảy ra khi chuyển trang

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant R as Router trên client
    participant S as Next.js server
    Note over R,S: Link xuất hiện trong viewport
    R->>S: Prefetch (nền)
    S-->>R: Phần đã prerender
    U->>R: Bấm link
    R->>U: Hiện ngay shell đã có
    R->>S: Xin phần còn thiếu
    S-->>R: RSC payload (stream)
    R->>U: Điền nội dung, giữ layout chung
```

Layout chung được giữ nguyên, chỉ segment thay đổi được tải. Từ Next.js 16, router còn **gộp layout dùng chung** khi prefetch nhiều link và chỉ xin phần chưa có trong cache.

## 2. Link

```tsx
import Link from 'next/link'

export function Menu() {
  return (
    <nav>
      <Link href="/products">Sản phẩm</Link>
      <Link href="/products?sort=price" scroll={false}>Sắp theo giá</Link>
      <Link href={{ pathname: '/search', query: { q: 'ao' } }}>Tìm áo</Link>
      <Link href="/login" replace>Đăng nhập</Link>
    </nav>
  )
}
```

| Prop | Ý nghĩa |
|---|---|
| `href` | Đường dẫn (chuỗi hoặc object). Bắt buộc |
| `replace` | Thay mục hiện tại trong history thay vì thêm mới |
| `scroll` | Mặc định `true`: giữ vị trí nếu trang vẫn trong tầm nhìn, nếu không cuộn tới đầu phần trang mới |
| `prefetch` | Kiểu prefetch, xem mục 3 |
| `onNavigate` | Chạy trước khi điều hướng client, gọi `preventDefault()` để chặn |
| `transitionTypes` | Gắn nhãn cho View Transition |

Cảnh báo rời trang khi form chưa lưu:

```tsx
'use client'
import Link from 'next/link'

export function GuardedLink({ dirty }: { dirty: boolean }) {
  return (
    <Link
      href="/"
      onNavigate={(e) => {
        if (dirty && !window.confirm('Bỏ thay đổi?')) e.preventDefault()
      }}
    >
      Về trang chủ
    </Link>
  )
}
```

`onNavigate` chỉ chặn điều hướng client của `Link`, không chặn đóng tab (dùng sự kiện `beforeunload`).

## 3. Prefetch

Prefetch chỉ chạy ở **production** khi link vào viewport.

| `prefetch` | Ý nghĩa |
|---|---|
| Không truyền, `null`, `"auto"`, `"shell"` | Mặc định |
| `true`, `"prefetch"` | Prefetch sâu hơn |
| `"navigation"` | Thêm ở 16.5, xem [tài liệu Link](https://nextjs.org/docs/app/api-reference/components/link) |
| `false` | Không prefetch |

Hành vi mặc định phụ thuộc cấu hình:

| | Không bật `partialPrefetching` | Bật `partialPrefetching` |
|---|---|---|
| Mặc định | Route tĩnh: prefetch cả trang. Route động: chỉ tới `loading.js` gần nhất | Mỗi route một **App Shell** (khung không phụ thuộc URL cụ thể), tải một lần và dùng lại |
| `prefetch={true}` | Prefetch cả trang | Giải thêm dữ liệu theo URL (`params`, `searchParams`) và nội dung đã cache |

```ts
// next.config.ts
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true, // yêu cầu cacheComponents
}
```

Bảng dữ liệu hàng nghìn dòng, mỗi dòng một link: cân nhắc `prefetch={false}` để tránh tải thừa. Lưu ý khi đó lần bấm đầu sẽ chậm hơn.

## 4. useRouter

Dùng trong Client Component khi điều hướng do code quyết định (sau khi xử lý xong một việc). Import từ `next/navigation`, **không phải** `next/router` (của Pages Router).

```tsx
'use client'
import { useRouter } from 'next/navigation'

export function Toolbar() {
  const router = useRouter()
  return (
    <>
      <button onClick={() => router.push('/dashboard')}>Đi tới</button>
      <button onClick={() => router.replace('/login')}>Thay thế</button>
      <button onClick={() => router.back()}>Quay lại</button>
      <button onClick={() => router.refresh()}>Tải lại dữ liệu</button>
      <button onClick={() => router.prefetch('/settings')}>Prefetch</button>
    </>
  )
}
```

`router.refresh()` xin lại Server Components của route hiện tại và giữ state client. Nó **không** xóa cache phía server: muốn dữ liệu cache mới phải revalidate (xem [Caching](08-caching-and-revalidation.md)).

> [!warning] Không đưa URL không tin cậy vào `push` / `replace`
> `router.push('javascript:...')` sẽ **thực thi mã** trong trang (XSS). Nếu nhận `?next=` từ URL, chỉ chấp nhận đường dẫn nội bộ:
> ```ts
> export function safeRedirect(next: string | null, fallback = '/') {
>   if (!next?.startsWith('/')) return fallback
>   const base = 'http://internal.invalid'
>   const url = new URL(next, base)
>   return url.origin === base ? url.pathname + url.search + url.hash : fallback
> }
> ```
> Kiểm tra kiểu `startsWith('/') && !startsWith('//')` chưa đủ, vì trình duyệt coi `/\evil.com` là URL tới domain khác.

## 5. redirect và permanentRedirect

```tsx
// app/account/page.tsx
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'

export default async function Page() {
  const session = await getSession()
  if (!session) redirect('/login')
  return <p>Xin chào</p>
}
```

| Nơi gọi | Kết quả |
|---|---|
| Server Component, Route Handler | HTTP 307 (mặc định `replace`) |
| Server Action | Mặc định `push`. Form không có JS nhận 303 |
| Khi đang streaming | Chèn thẻ meta redirect vì header đã gửi |
| Client Component khi render | Được |
| Event handler phía client | **Không** được, dùng `useRouter` |

`permanentRedirect` trả 308 (chuyển vĩnh viễn, ảnh hưởng SEO và cache trình duyệt).

`redirect` hoạt động bằng cách **throw**. Đừng đặt trong `try` mà `catch` nuốt mất:

```ts
// ❌ catch bắt luôn redirect
try {
  await save()
  redirect('/done')
} catch (e) {
  console.error(e)
}

// ✅
try {
  await save()
} catch (e) {
  return { error: 'Lưu thất bại' }
}
redirect('/done')
```

Redirect biết trước, không phụ thuộc dữ liệu, khai báo trong `next.config`:

```ts
async redirects() {
  return [{ source: '/old-blog/:slug', destination: '/blog/:slug', permanent: true }]
}
```

Redirect theo cookie hoặc header trước khi render thì dùng [Proxy](10-route-handlers-and-proxy.md).

## 6. History API

`window.history.pushState` và `replaceState` được tích hợp với router, cập nhật `usePathname` và `useSearchParams` mà **không** gọi server. Hợp cho trạng thái giao diện như bộ lọc phía client.

```tsx
'use client'
import { useSearchParams } from 'next/navigation'

export function SortButtons() {
  const searchParams = useSearchParams()

  function sort(order: 'asc' | 'desc') {
    const next = new URLSearchParams(searchParams.toString())
    next.set('sort', order)
    window.history.pushState(null, '', `?${next.toString()}`)
  }

  return (
    <>
      <button onClick={() => sort('asc')}>Tăng</button>
      <button onClick={() => sort('desc')}>Giảm</button>
    </>
  )
}
```

Component dùng `useSearchParams` trên trang prerender phải nằm trong `<Suspense>`, nếu không phần cây từ boundary gần nhất sẽ render ở client hoặc build báo lỗi.

## 7. Phản hồi khi đang chuyển trang

Ba mức, từ rộng tới hẹp:

1. `loading.tsx` cho cả segment (xem [Rendering và streaming](06-rendering-and-streaming.md)).
2. `<Suspense>` quanh từng khối.
3. `useLinkStatus` ngay trên link, khi prefetch chưa xong:

```tsx
'use client'
import Link, { useLinkStatus } from 'next/link'

function Pending() {
  const { pending } = useLinkStatus()
  return pending ? <span aria-label="Đang tải"> ⏳</span> : null
}

export function ReportsLink() {
  return (
    <Link href="/reports" prefetch={false}>
      Báo cáo
      <Pending />
    </Link>
  )
}
```

> [!note] Cuộn mượt
> Từ Next.js 16, router không còn tự tắt `scroll-behavior: smooth` khi chuyển trang. Muốn hành vi cũ, thêm `data-scroll-behavior="smooth"` vào thẻ `<html>`.

## 8. Chọn cách nào

| Tình huống | Dùng |
|---|---|
| Menu, link trong nội dung | `<Link>` |
| Sau khi client xử lý xong (ví dụ đóng modal) | `useRouter` |
| Sau Server Action, hoặc guard trong server | `redirect` |
| Chỉ đổi query cho UI, không cần dữ liệu server | History API |
| Link ra domain ngoài | `<a>` thường |

## Câu hỏi phỏng vấn

> [!question]- `<Link>` khác `<a>` thế nào?
> `Link` render ra `<a>` nhưng chặn click để điều hướng client, giữ layout và state, và prefetch trước. `<a>` thường tải lại cả trang.

> [!question]- Vì sao `redirect` không nên nằm trong `try`?
> Nó throw một lỗi đặc biệt để framework xử lý. `catch` sẽ nuốt mất lỗi này.

> [!question]- `router.refresh()` có xóa cache server không?
> Không. Nó chỉ xin lại cây Server Components. Dữ liệu đã cache vẫn trả về cho tới khi được revalidate.

## Tham khảo

- [Linking and navigating](https://nextjs.org/docs/app/getting-started/linking-and-navigating)
- [Link](https://nextjs.org/docs/app/api-reference/components/link)
- [useRouter](https://nextjs.org/docs/app/api-reference/functions/use-router)
- [redirect](https://nextjs.org/docs/app/api-reference/functions/redirect)

---

- Trước đó: [Routing](03-routing.md)
- Tiếp theo: [Server và Client Components](05-server-and-client-components.md)
