---
title: "Xử lý lỗi, not-found và loading"
status: done
---

# Xử lý lỗi, not-found và loading

> [!summary] Tóm tắt 30 giây
> - Lỗi **dự kiến** (validation, không tìm thấy): trả về giá trị hoặc gọi `notFound()`.
> - Lỗi **bất ngờ**: để `error.tsx` (error boundary) bắt. File này **phải** là Client Component.
> - `error.tsx` không bắt lỗi của `layout.tsx` cùng segment. Lỗi root layout cần `global-error.tsx`.
> - Ở production, chi tiết lỗi server không gửi xuống client, chỉ có `digest` để đối chiếu log.

## Mục lục

- [1. Hai loại lỗi](#1-hai-loại-lỗi)
- [2. error.tsx](#2-errortsx)
- [3. global-error.tsx](#3-global-errortsx)
- [4. Error boundary cấp component](#4-error-boundary-cấp-component)
- [5. not-found](#5-not-found)
- [6. forbidden và unauthorized](#6-forbidden-và-unauthorized)
- [7. Lỗi không được boundary bắt](#7-lỗi-không-được-boundary-bắt)
- [8. Log và giám sát](#8-log-và-giám-sát)

## 1. Hai loại lỗi

| Loại | Ví dụ | Xử lý |
|---|---|---|
| Dự kiến | Email trùng, form sai, không tìm thấy | Trả giá trị, `notFound()` |
| Bất ngờ | DB sập, bug | `throw`, error boundary |

```mermaid
flowchart TD
    A["Có lỗi"] --> B{"Dự kiến được?"}
    B -->|Có| C["Trả kết quả / notFound()"]
    B -->|Không| D["throw"]
    D --> E["error.tsx gần nhất"]
    E -->|"Lỗi ở root layout"| F["global-error.tsx"]
```

## 2. error.tsx

```tsx
// app/dashboard/error.tsx
'use client'

import { useEffect } from 'react'
import type { ErrorInfo } from 'next/error'

export default function ErrorPage({ error, retry }: ErrorInfo) {
  useEffect(() => {
    console.error(error) // gửi tới dịch vụ giám sát
  }, [error])

  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined

  return (
    <div role="alert">
      <h2>Đã có lỗi xảy ra</h2>
      {digest && <p>Mã lỗi: {digest}</p>}
      <button onClick={() => retry()}>Thử lại</button>
    </div>
  )
}
```

- `error` có kiểu `unknown`: kiểm tra trước khi đọc thuộc tính.
- `retry()` (ổn định từ 16.3) **xin lại dữ liệu từ server và render lại** segment. Đây là cái thường cần.
- `reset()` chỉ xóa trạng thái lỗi và render lại phía client, không fetch lại.
- Lỗi từ Server Component ở production bị thay bằng message chung kèm `digest` để không lộ thông tin.

Boundary đặt ở segment nào thì bắt lỗi của page và các segment con ở đó. Đặt càng gần nơi lỗi thì phần còn lại của trang càng được giữ nguyên.

```text
app/
├── error.tsx              # bắt lỗi toàn app (trừ root layout)
├── dashboard/
│   ├── layout.tsx         # lỗi ở đây do app/error.tsx bắt
│   ├── error.tsx          # bắt lỗi của page và con
│   └── page.tsx
```

## 3. global-error.tsx

Thay thế cả root layout khi root layout lỗi, nên phải tự có `<html>` và `<body>`:

```tsx
// app/global-error.tsx
'use client'

import type { ErrorInfo } from 'next/error'

export default function GlobalError({ retry }: ErrorInfo) {
  return (
    <html lang="vi">
      <body>
        <title>Lỗi</title>
        <h2>Ứng dụng gặp sự cố</h2>
        <button onClick={() => retry()}>Thử lại</button>
      </body>
    </html>
  )
}
```

File này không dùng được global CSS của root layout và không export được `metadata`.

## 4. Error boundary cấp component

`catchError` từ `next/error` tạo boundary cho một khối, không cần file riêng:

```tsx
'use client'
import { catchError, type ErrorInfo } from 'next/error'

function Fallback(props: { title: string }, { retry }: ErrorInfo) {
  return (
    <div role="alert">
      <p>{props.title} bị lỗi</p>
      <button onClick={() => retry()}>Thử lại</button>
    </div>
  )
}

export default catchError(Fallback)
```

```tsx
import WidgetBoundary from './widget-boundary'

export default function Page() {
  return (
    <WidgetBoundary title="Biểu đồ">
      <Chart />
    </WidgetBoundary>
  )
}
```

## 5. not-found

```tsx
// app/blog/[slug]/page.tsx
import { notFound } from 'next/navigation'

export default async function Page({ params }: PageProps<'/blog/[slug]'>) {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) notFound()
  return <h1>{post.title}</h1>
}
```

```tsx
// app/blog/[slug]/not-found.tsx
import Link from 'next/link'

export default function NotFound() {
  return (
    <>
      <h2>Không tìm thấy bài viết</h2>
      <Link href="/blog">Về danh sách</Link>
    </>
  )
}
```

`app/not-found.tsx` ở gốc còn xử lý mọi URL không khớp route nào. Khi đang streaming, status vẫn là 200 kèm `noindex` (xem [Rendering](06-rendering-and-streaming.md#8-status-code-khi-streaming)).

`notFound()`, `redirect()` hoạt động bằng cách throw, đừng để `catch` nuốt mất.

## 6. forbidden và unauthorized

`forbidden()` (403) và `unauthorized()` (401) cùng các file `forbidden.tsx`, `unauthorized.tsx` vẫn là **experimental**:

```ts
// next.config.ts
const nextConfig = {
  experimental: { authInterrupts: true },
}
```

```tsx
import { forbidden } from 'next/navigation'

export default async function AdminPage() {
  const session = await verifySession()
  if (session.role !== 'admin') forbidden()
  return <h1>Admin</h1>
}
```

## 7. Lỗi không được boundary bắt

Error boundary **không** bắt lỗi trong event handler hoặc code bất đồng bộ ngoài render:

```tsx
'use client'
import { useState } from 'react'

export function SaveButton() {
  const [message, setMessage] = useState('')
  return (
    <>
      <button
        onClick={async () => {
          try {
            await save()
          } catch {
            setMessage('Lưu thất bại')
          }
        }}
      >
        Lưu
      </button>
      <p role="alert">{message}</p>
    </>
  )
}
```

Ngoại lệ: lỗi ném trong `startTransition` **có** nổi lên error boundary.

## 8. Log và giám sát

`instrumentation.ts` cho phép khởi tạo công cụ giám sát (Sentry, OpenTelemetry) và bắt lỗi server:

```ts
// instrumentation.ts
import type { Instrumentation } from 'next'

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const digest = (error as { digest?: string }).digest
  console.error(digest, request.path, context.routeType)
}
```

`digest` hiện trên UI khớp với log server, giúp tra lỗi mà không lộ stack trace.

## Lỗi thường gặp

- ❌ `error.tsx` thiếu `'use client'`. ✅ Luôn có.
- ❌ Mong `error.tsx` bắt lỗi layout cùng cấp. ✅ Đặt boundary ở segment cha.
- ❌ Hiển thị `error.message` thô cho người dùng. ✅ Thông báo chung, chi tiết vào log.
- ❌ `try/catch` bọc `redirect` / `notFound`. ✅ Gọi ngoài `try`.

## Câu hỏi phỏng vấn

> [!question]- Vì sao `error.tsx` phải là Client Component?
> Error boundary dựa trên cơ chế React chạy ở client (state để hiện fallback và thử lại).

> [!question]- `digest` dùng làm gì?
> Mã băm của lỗi server, gửi xuống client thay cho chi tiết, dùng để tìm đúng dòng log.

## Tham khảo

- [Error handling](https://nextjs.org/docs/app/getting-started/error-handling)
- [error.js](https://nextjs.org/docs/app/api-reference/file-conventions/error)
- [not-found.js](https://nextjs.org/docs/app/api-reference/file-conventions/not-found)
- [forbidden](https://nextjs.org/docs/app/api-reference/functions/forbidden)

---

- Trước đó: [Route Handlers và Proxy](10-route-handlers-and-proxy.md)
- Tiếp theo: [Metadata và SEO](12-metadata-and-seo.md)
