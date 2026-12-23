---
title: "Data fetching"
status: done
---

# Data fetching

> [!summary] Tóm tắt 30 giây
> - Ưu tiên lấy dữ liệu trong **Server Component**: `async/await` với `fetch`, ORM hoặc driver database.
> - `fetch` **không cache mặc định** (từ Next.js 15). Muốn cache phải khai báo rõ.
> - Tránh **waterfall**: khởi tạo các request độc lập trước rồi `Promise.all`.
> - Dùng React `cache()` để dedupe query trong một request, đặt trong **Data Access Layer** có `server-only`.

## Mục lục

- [1. Fetch trong Server Component](#1-fetch-trong-server-component)
- [2. Query database](#2-query-database)
- [3. Dedupe request](#3-dedupe-request)
- [4. Data Access Layer](#4-data-access-layer)
- [5. Tuần tự và song song](#5-tuần-tự-và-song-song)
- [6. Preload](#6-preload)
- [7. Xử lý lỗi](#7-xử-lý-lỗi)
- [8. Fetch phía client](#8-fetch-phía-client)
- [9. Chọn cách nào](#9-chọn-cách-nào)

## 1. Fetch trong Server Component

```tsx
// app/blog/page.tsx
type Post = { id: string; title: string }

export default async function Page() {
  const res = await fetch('https://api.example.com/posts')
  if (!res.ok) throw new Error(`Không lấy được bài viết: ${res.status}`)
  const posts: Post[] = await res.json()

  return (
    <ul>
      {posts.map((post) => (
        <li key={post.id}>{post.title}</li>
      ))}
    </ul>
  )
}
```

`res.json()` trả về `any`: annotation ở trên chỉ là lời hứa với TypeScript. Dữ liệu từ bên ngoài nên được validate (Zod) nếu không tin được.

Lưu ý với `cacheComponents`: trang này có dữ liệu chưa cache nên cần `<Suspense>` hoặc `loading.tsx` (xem [Rendering](06-rendering-and-streaming.md)).

> [!warning] Server Component gọi Route Handler của chính mình
> ❌ `fetch('http://localhost:3000/api/posts')` từ Server Component: thêm một vòng HTTP thừa, và lúc build chưa có server nên lỗi. ✅ Gọi thẳng hàm query mà Route Handler đang dùng.

## 2. Query database

```tsx
import { db } from '@/lib/db' // client ORM của bạn, ví dụ Prisma hoặc Drizzle

export default async function Page() {
  const users = await db.user.findMany({ select: { id: true, name: true } })
  return <UserTable users={users} />
}
```

Chọn đúng cột (`select`) để không vô tình gửi dữ liệu nhạy cảm xuống client.

Trong môi trường dev có Fast Refresh, giữ một instance client trên `globalThis` để không mở quá nhiều connection:

```ts
// lib/db.ts
import 'server-only'
import { createClient } from './create-client' // hàm khởi tạo client DB của bạn

const globalForDb = globalThis as unknown as { db?: ReturnType<typeof createClient> }

export const db = globalForDb.db ?? createClient()
if (process.env.NODE_ENV !== 'production') globalForDb.db = db
```

## 3. Dedupe request

Trong **một lần render**:

- `fetch` GET cùng URL và options được **tự động dedupe** (request memoization).
- Query qua ORM thì không, dùng `cache` của React:

```ts
import 'server-only'
import { cache } from 'react'
import { db } from './db'

export const getUser = cache(async (id: string) => {
  return db.user.findUnique({ where: { id }, select: { id: true, name: true } })
})
```

`generateMetadata`, `layout` và `page` cùng gọi `getUser(id)` chỉ query một lần.

| | `cache()` của React | `'use cache'` |
|---|---|---|
| Phạm vi | Một request | Nhiều request, nhiều người dùng |
| Mục đích | Tránh gọi trùng | Tránh tính lại |
| Lưu dữ liệu riêng tư | An toàn | Phải đưa danh tính vào key |

Lưu ý: `cache()` không dedupe giữa các Server Action hoặc Route Handler, và bên trong `'use cache'` nó được cô lập riêng.

## 4. Data Access Layer

Gom mọi truy cập dữ liệu vào một chỗ, kiểm tra quyền **tại đó** và trả **DTO**:

```ts
// lib/dal/orders.ts
import 'server-only'
import { cache } from 'react'
import { db } from '../db'
import { verifySession } from './session' // xem bài Authentication

export const getMyOrders = cache(async () => {
  const session = await verifySession()
  const rows = await db.order.findMany({ where: { userId: session.userId } })
  return rows.map((o) => ({ id: o.id, total: o.total, createdAt: o.createdAt }))
})
```

Lợi ích: page, Server Action, Route Handler dùng chung một quy tắc phân quyền, không thể "quên kiểm tra" ở một nơi.

## 5. Tuần tự và song song

```tsx
// ❌ Waterfall: tổng thời gian = t1 + t2
const user = await getUser(id)
const posts = await getPosts(id)

// ✅ Song song: tổng thời gian = max(t1, t2)
const [user, posts] = await Promise.all([getUser(id), getPosts(id)])
```

```mermaid
gantt
    title Tuần tự và song song
    dateFormat x
    axisFormat %L ms
    section Tuần tự
    getUser  :a1, 0, 100
    getPosts :a2, after a1, 150
    section Song song
    getUser  :b1, 0, 100
    getPosts :b2, 0, 150
```

`Promise.all` fail ngay khi một cái lỗi. Chấp nhận hỏng một phần thì dùng `Promise.allSettled` (xem [async/await](../../02-languages/javascript/21-async-await-concurrency.md)).

Khi request sau **thật sự** phụ thuộc request trước, tách ra component con và bọc Suspense để không chặn phần còn lại:

```tsx
export default async function Page({ params }: PageProps<'/users/[id]'>) {
  const { id } = await params
  const user = await getUser(id)
  return (
    <>
      <h1>{user.name}</h1>
      <Suspense fallback={<p>Đang tải bài viết...</p>}>
        <Posts authorId={user.id} />
      </Suspense>
    </>
  )
}
```

## 6. Preload

Khởi động query sớm, trước một phép kiểm tra chặn:

```tsx
import { getUser } from '@/lib/dal/users' // đã bọc cache()

const preload = (id: string) => {
  void getUser(id)
}

export default async function Page({ params }: PageProps<'/users/[id]'>) {
  const { id } = await params
  preload(id)
  const available = await checkIsAvailable(id)
  return available ? <Profile id={id} /> : null
}
```

## 7. Xử lý lỗi

`fetch` chỉ reject khi lỗi mạng, **không** reject với 404/500. Luôn kiểm tra `res.ok`. Thêm timeout để request chậm không treo render:

```ts
const res = await fetch('https://api.example.com/posts', {
  signal: AbortSignal.timeout(5000),
})
if (res.status === 404) notFound()
if (!res.ok) throw new Error('Upstream error')
```

`throw` sẽ được `error.tsx` bắt. `notFound()` hiện `not-found.tsx` (xem [Xử lý lỗi](11-error-handling.md)).

## 8. Fetch phía client

Cần khi dữ liệu phụ thuộc tương tác liên tục (gõ tìm kiếm, polling, infinite scroll). Nên dùng thư viện có cache và hủy request như SWR hoặc TanStack Query.

```tsx
'use client'
import useSWR from 'swr'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Request failed')
  return res.json() as Promise<{ id: string; name: string }[]>
}

export function Search({ query }: { query: string }) {
  const { data, error, isLoading } = useSWR(
    query ? `/api/search?q=${encodeURIComponent(query)}` : null,
    fetcher
  )
  if (error) return <p>Có lỗi</p>
  if (isLoading) return <p>Đang tìm...</p>
  return (
    <ul>
      {data?.map((i) => (
        <li key={i.id}>{i.name}</li>
      ))}
    </ul>
  )
}
```

(SWR và TanStack Query là thư viện ngoài, cần cài thêm.) Tự viết bằng `useEffect` phải xử lý race condition và `AbortController`.

## 9. Chọn cách nào

| Nhu cầu | Cách làm |
|---|---|
| Hiển thị dữ liệu khi vào trang | Server Component |
| Dữ liệu ít đổi, dùng chung | `'use cache'` ([Caching](08-caching-and-revalidation.md)) |
| Phần chậm, không cần chặn | Suspense, hoặc truyền promise |
| Tương tác liên tục ở client | SWR, TanStack Query |
| Ghi dữ liệu | [Server Actions](09-server-actions.md) |
| Client bên thứ ba cần API | [Route Handlers](10-route-handlers-and-proxy.md) |

## Câu hỏi phỏng vấn

> [!question]- Waterfall là gì, tránh thế nào?
> Request sau chờ request trước dù không phụ thuộc. Tránh bằng `Promise.all`, preload, hoặc tách component và Suspense.

> [!question]- `fetch` trong Next.js 15+ có cache không?
> Không mặc định. Trong một lần render vẫn được memoize. Cache lâu dài cần `'use cache'` hoặc, ở mô hình cũ, `cache: 'force-cache'` / `next.revalidate`.

## Tham khảo

- [Fetching data](https://nextjs.org/docs/app/getting-started/fetching-data)
- [fetch](https://nextjs.org/docs/app/api-reference/functions/fetch)
- [React cache](https://react.dev/reference/react/cache)
- [Data security](https://nextjs.org/docs/app/guides/data-security)

---

- Trước đó: [Rendering và streaming](06-rendering-and-streaming.md)
- Tiếp theo: [Caching và revalidation](08-caching-and-revalidation.md)
