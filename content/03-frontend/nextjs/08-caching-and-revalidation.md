---
title: "Caching và revalidation: use cache, cacheLife, cacheTag"
status: done
---

# Caching và revalidation: use cache, cacheLife, cacheTag

> [!summary] Tóm tắt 30 giây
> - Với `cacheComponents: true`, mọi dữ liệu **động theo mặc định**. Muốn cache thì ghi `'use cache'`.
> - `cacheLife` đặt thời gian sống, `cacheTag` gắn nhãn để xóa theo yêu cầu.
> - Sau khi ghi dữ liệu: `updateTag` (người dùng thấy ngay, chỉ trong Server Action), `revalidateTag(tag, 'max')` (stale-while-revalidate), `refresh`, `revalidatePath`.
> - **Không** đọc `cookies()` trong `'use cache'`: đọc ở ngoài rồi truyền vào làm tham số.

## Mục lục

- [1. Bức tranh tổng thể](#1-bức-tranh-tổng-thể)
- [2. use cache](#2-use-cache)
- [3. Cache key](#3-cache-key)
- [4. cacheLife](#4-cachelife)
- [5. Vòng đời stale, revalidate, expire](#5-vòng-đời-stale-revalidate-expire)
- [6. Revalidation theo yêu cầu](#6-revalidation-theo-yêu-cầu)
- [7. Lưu cache ở đâu](#7-lưu-cache-ở-đâu)
- [8. Mô hình cũ (không bật cacheComponents)](#8-mô-hình-cũ-không-bật-cachecomponents)
- [9. Cache phía client](#9-cache-phía-client)

## 1. Bức tranh tổng thể

```mermaid
flowchart TD
    Q["Component cần dữ liệu"] --> C{"Có use cache?"}
    C -->|Không| D["Chạy mỗi request, cần Suspense"]
    C -->|Có| K{"Key đã có trong cache?"}
    K -->|"Có, còn tươi"| H["Trả ngay"]
    K -->|"Có, đã stale"| S["Trả bản cũ, làm mới ở nền"]
    K -->|"Không hoặc đã hết hạn"| R["Chạy hàm, lưu kết quả"]
```

Cần bật `cacheComponents` trong `next.config.ts` (xem [Rendering](06-rendering-and-streaming.md#3-cache-components-và-partial-prerendering)).

## 2. use cache

Đặt ở ba mức:

```ts
// Mức hàm
export async function getProducts() {
  'use cache'
  return db.product.findMany()
}
```

```tsx
// Mức component
export async function ProductList() {
  'use cache'
  const products = await db.product.findMany()
  return <ul>{products.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
}
```

```ts
// Mức file: mọi export phải là async function
'use cache'

export async function getA() {
  return 1
}
```

Quy tắc:

- Chỉ dùng cho hàm `async`.
- Tham số và giá trị trả về phải serialize được: kiểu nguyên thủy, object thuần, mảng, `Date`, `Map`, `Set`, TypedArray. Return được cả JSX. Không nhận instance class, `URL`, hay hàm (trừ khi chỉ truyền xuyên qua).
- JSX như `children` được **truyền xuyên qua** mà không vào key, nên component cache vẫn nhận nội dung động:

```tsx
async function Frame({ children }: { children: React.ReactNode }) {
  'use cache'
  const nav = await getNavigation()
  return (
    <div>
      <Menu items={nav} />
      {children} {/* phần động, không cache */}
    </div>
  )
}
```

- Lỗi ném ra từ hàm cache mất class tùy biến, đừng dựa vào `instanceof` ở ngoài.

## 3. Cache key

Key gồm: định danh hàm, **tham số**, biến được **closure** bắt từ ngoài, và thông tin về bản build/deploy. Cùng key thì dùng chung kết quả cho **mọi người dùng**.

```ts
export async function getOrders(userId: string, status: string) {
  'use cache'
  return db.order.findMany({ where: { userId, status } })
}
```

`getOrders('1', 'paid')` và `getOrders('2', 'paid')` là hai entry khác nhau.

> [!warning] Dữ liệu riêng tư
> Kết quả phụ thuộc người dùng thì **danh tính phải nằm trong tham số**, và giá trị đó phải lấy từ session đã xác thực, không phải từ URL hay form. Key và tag được lưu dạng plaintext, đừng nhét secret vào.

Không được đọc `cookies()`, `headers()`, `searchParams` bên trong (lỗi `next-request-in-use-cache`, có thể build qua nhưng lỗi lúc chạy). Cách đúng:

```tsx
async function Profile() {
  const { userId } = await verifySession() // đọc cookie ở ngoài
  const profile = await getProfile(userId) // truyền vào
  return <p>{profile.name}</p>
}

async function getProfile(userId: string) {
  'use cache'
  cacheTag(`user:${userId}`)
  return db.user.findUnique({ where: { id: userId }, select: { name: true } })
}
```

Hàm `getProfile` không nên export ra chỗ mà người khác truyền `userId` tùy ý.

Khi thật sự cần đọc request bên trong cache, có `'use cache: private'`: được đọc `cookies()`/`headers()`/`searchParams`, kết quả **chỉ cache ở trình duyệt**, không lưu trên server.

## 4. cacheLife

```ts
import { cacheLife } from 'next/cache'

export async function getPosts() {
  'use cache'
  cacheLife('hours')
  return db.post.findMany()
}
```

Profile có sẵn:

| Profile | stale | revalidate | expire |
|---|---|---|---|
| `default` | 5 phút | 15 phút | không hết hạn |
| `seconds` | 30 giây | 1 giây | 60 giây |
| `minutes` | 5 phút | 1 phút | 1 giờ |
| `hours` | 5 phút | 1 giờ | 1 ngày |
| `days` | 5 phút | 1 ngày | 1 tuần |
| `weeks` | 5 phút | 1 tuần | 30 ngày |
| `max` | 5 phút | 30 ngày | 1 năm |

Tùy biến:

```ts
// next.config.ts
const nextConfig = {
  cacheComponents: true,
  cacheLife: {
    catalog: { stale: 300, revalidate: 900, expire: 86400 },
  },
}
```

```ts
cacheLife('catalog')
// hoặc khai báo trực tiếp
cacheLife({ revalidate: 60, expire: 3600 })
```

Mỗi lần gọi hàm chỉ được thực thi **một** `cacheLife`. Cache lồng nhau mà bên trong có thời gian rất ngắn thì nên khai báo `cacheLife` rõ ở hàm ngoài, nếu không build có thể lỗi.

## 5. Vòng đời stale, revalidate, expire

- **stale**: client dùng bản đã có mà không hỏi server. Client áp tối thiểu 30 giây.
- **revalidate**: quá thời gian này, request kế tiếp nhận bản cũ và server làm mới ở nền.
- **expire**: quá thời gian này không trả bản cũ nữa, phải tạo lại. `expire` phải lớn hơn `revalidate`.

Cache sống quá ngắn bị **loại khỏi prerender** (thành phần động): `revalidate: 0`, hoặc `expire` dưới 5 phút. Điều này đúng với profile `seconds`.

## 6. Revalidation theo yêu cầu

Gắn tag:

```ts
import { cacheTag, cacheLife } from 'next/cache'

export async function getProduct(id: string) {
  'use cache'
  cacheLife('days')
  cacheTag('products', `product:${id}`)
  return db.product.findUnique({ where: { id } })
}
```

Xóa khi ghi:

```ts
'use server'
import { updateTag } from 'next/cache'
import { requireAdmin } from '@/lib/dal/session'

export async function renameProduct(id: string, name: string) {
  await requireAdmin()
  await db.product.update({ where: { id }, data: { name } })
  updateTag(`product:${id}`)
  updateTag('products')
}
```

| API | Gọi ở đâu | Hành vi |
|---|---|---|
| `updateTag(tag)` | Chỉ Server Action | Hết hạn ngay, request kế chờ dữ liệu mới, render lại route hiện tại. Dùng cho "đọc thấy chính điều mình vừa ghi" |
| `revalidateTag(tag, 'max')` | Server Action, Route Handler | Đánh dấu stale: trả bản cũ, làm mới ở nền. Hợp cho webhook CMS |
| `revalidatePath('/blog')` | Server Action, Route Handler | Làm mới theo đường dẫn |
| `refresh()` từ `next/cache` | Server Action | Làm mới router phía client, không xóa tag |

> [!warning] `revalidateTag` một tham số đã lỗi thời
> Next.js 16 yêu cầu tham số thứ hai (profile). Dạng cũ `revalidateTag('posts')` báo lỗi TypeScript. Trong Server Action nếu cần hết hạn ngay, dùng `updateTag`.

Webhook từ CMS:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache'

export async function POST(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.REVALIDATE_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const { tag } = (await request.json()) as { tag?: string }
  if (!tag) return new Response('Bad request', { status: 400 })
  revalidateTag(tag, 'max')
  return Response.json({ ok: true })
}
```

Nếu `REVALIDATE_SECRET` chưa được đặt, chuỗi so sánh thành `Bearer undefined`: kiểm tra biến này tồn tại khi khởi động.

## 7. Lưu cache ở đâu

| Directive | Nơi lưu | Dùng khi |
|---|---|---|
| `'use cache'` | Bộ nhớ của server (LRU). Môi trường serverless thường không giữ được giữa các request | Dữ liệu dùng chung, rẻ để tạo lại |
| `'use cache: remote'` | Cache handler bền vững (Redis, KV...). Từ 16.5 dùng lại được giữa các lần deploy với Turbopack | Nhiều instance, dữ liệu đắt |
| `'use cache: private'` | Chỉ trong trình duyệt | Cần đọc cookie bên trong |

Self-host nhiều instance cần cấu hình cache handler dùng chung (xem [Deploy](18-deployment.md)).

## 8. Mô hình cũ (không bật cacheComponents)

Vẫn gặp nhiều trong dự án 14/15:

```ts
// fetch không cache mặc định, phải khai báo
await fetch(url, { cache: 'force-cache', next: { revalidate: 3600, tags: ['posts'] } })
await fetch(url, { cache: 'no-store' })
```

```ts
import { unstable_cache } from 'next/cache'

export const getCachedUser = unstable_cache(
  async (id: string) => db.user.findUnique({ where: { id } }),
  ['user'], // key parts
  { tags: ['users'], revalidate: 3600 }
)
```

```ts
// Route segment config
export const revalidate = 3600
export const dynamic = 'force-static' // 'auto' | 'force-dynamic' | 'error' | 'force-static'
```

Khi chuyển sang Cache Components:

| Cũ | Mới |
|---|---|
| `export const revalidate = 3600` | `'use cache'` + `cacheLife` |
| `export const dynamic = 'force-dynamic'` | Bỏ đi, mặc định đã động |
| `export const dynamic = 'force-static'` | `'use cache'` |
| `unstable_cache` | `'use cache'` + `cacheTag` |
| `fetch(..., { next: { tags } })` | `cacheTag` trong hàm cache |

`dynamic`, `revalidate`, `fetchCache`, `dynamicParams` và `runtime` không dùng được khi bật Cache Components. Một khác biệt: Data Cache của `fetch` cũ được giữ qua các lần deploy, còn `'use cache'` mặc định nằm trong bộ nhớ.

## 9. Cache phía client

Router giữ RSC payload đã tải để quay lại nhanh. Với Cache Components, thời gian `stale` của `cacheLife` điều khiển việc này. Với mô hình cũ: trang động có `staleTime` 0 (từ Next 15), chỉnh bằng `experimental.staleTimes`.

`updateTag`, `refresh`, `revalidatePath` trong Server Action làm mới cache client. `revalidateTag` thì thường không (trừ khi profile hết hạn ngay).

## Lỗi thường gặp

- ❌ Đọc `cookies()` trong `'use cache'`. ✅ Đọc ngoài, truyền tham số.
- ❌ Cache dữ liệu người dùng mà key không có `userId`. ✅ Đưa `userId` từ session vào tham số.
- ❌ `revalidateTag('x')`. ✅ `revalidateTag('x', 'max')` hoặc `updateTag('x')`.
- ❌ Kỳ vọng cache bộ nhớ dùng chung giữa nhiều pod. ✅ Cấu hình cache handler hoặc `'use cache: remote'`.

## Câu hỏi phỏng vấn

> [!question]- `updateTag` và `revalidateTag` khác nhau thế nào?
> `updateTag` hết hạn ngay, chỉ gọi từ Server Action, người vừa ghi thấy dữ liệu mới. `revalidateTag(tag, 'max')` cho phép trả bản cũ trong lúc làm mới ở nền, gọi được từ Route Handler.

> [!question]- Cache key của `'use cache'` gồm những gì?
> Định danh hàm, tham số, biến closure, cùng thông tin bản build. Vì thế dữ liệu riêng phải có danh tính trong tham số.

> [!question]- Vì sao bản mới chọn mặc định động?
> Cache ngầm khiến người dùng bất ngờ với dữ liệu cũ. Khai báo rõ bằng directive giúp đọc code là biết cái gì được cache.

## Tham khảo

- [Caching](https://nextjs.org/docs/app/getting-started/caching)
- [use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife)
- [updateTag](https://nextjs.org/docs/app/api-reference/functions/updateTag) và [revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)

---

- Trước đó: [Data fetching](07-data-fetching.md)
- Tiếp theo: [Server Actions](09-server-actions.md)
