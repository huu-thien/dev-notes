---
title: "Route Handlers và Proxy (tên cũ: Middleware)"
status: done
---

# Route Handlers và Proxy (tên cũ: Middleware)

> [!summary] Tóm tắt 30 giây
> - `route.ts` định nghĩa API bằng chuẩn Web `Request` / `Response`, export theo tên method.
> - Next.js 16 đổi `middleware.ts` thành **`proxy.ts`**. Proxy chạy **trước** khi render, trên Node.js runtime.
> - Proxy hợp để redirect, rewrite, đặt header. Nó **không phải ranh giới phân quyền**.

## Mục lục

- [1. Route Handler cơ bản](#1-route-handler-cơ-bản)
- [2. Request, params và response](#2-request-params-và-response)
- [3. Caching cho GET](#3-caching-cho-get)
- [4. Webhook, CORS, streaming](#4-webhook-cors-streaming)
- [5. Proxy là gì](#5-proxy-là-gì)
- [6. matcher](#6-matcher)
- [7. Việc Proxy làm được](#7-việc-proxy-làm-được)
- [8. Thứ tự thực thi](#8-thứ-tự-thực-thi)
- [9. Từ middleware sang proxy](#9-từ-middleware-sang-proxy)

## 1. Route Handler cơ bản

```ts
// app/api/users/route.ts
import { z } from 'zod'
import { verifySession } from '@/lib/dal/session'

const Body = z.object({ name: z.string().min(1).max(100) })

export async function GET() {
  await verifySession()
  const users = await db.user.findMany({ select: { id: true, name: true } })
  return Response.json(users)
}

export async function POST(request: Request) {
  await verifySession()
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }
  const user = await db.user.create({ data: parsed.data })
  return Response.json({ id: user.id }, { status: 201 })
}
```

Method hỗ trợ: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`. Method không export trả `405`.

Một segment **không thể** vừa có `page.tsx` vừa có `route.ts`.

## 2. Request, params và response

```ts
// app/api/users/[id]/route.ts
import type { NextRequest } from 'next/server'

export async function GET(request: NextRequest, ctx: RouteContext<'/api/users/[id]'>) {
  const { id } = await ctx.params
  const fields = request.nextUrl.searchParams.get('fields')
  const user = await db.user.findUnique({ where: { id }, select: { id: true, name: true } })
  if (!user) return new Response('Not found', { status: 404 })
  return Response.json({ user, fields }, { headers: { 'Cache-Control': 'private, no-store' } })
}
```

`NextRequest` mở rộng `Request` với `nextUrl` và `cookies`. Đọc body: `request.json()`, `.formData()`, `.text()`. Đọc cookie và header cũng dùng được `cookies()` / `headers()` từ `next/headers`.

Ví dụ trên chưa kiểm tra quyền để ngắn gọn, API thật cần `verifySession` và kiểm tra chủ sở hữu.

Link tới API bằng `<a>`, không dùng `<Link>` (không phải trang).

## 3. Caching cho GET

`GET` **không cache mặc định** (từ Next.js 15).

- Mô hình cũ: `export const dynamic = 'force-static'` để cache.
- Với Cache Components: `GET` theo mô hình như page. Muốn cache dữ liệu, đặt `'use cache'` trong **hàm phụ**, không phải trong thân `GET`:

```ts
import { cacheLife } from 'next/cache'

async function getProducts() {
  'use cache'
  cacheLife('hours')
  return db.product.findMany()
}

export async function GET() {
  return Response.json(await getProducts())
}
```

Bản vá tháng 12/2026 liên quan tới request `HEAD` vào handler `GET` dạng streaming (lỗ hổng DoS). Cập nhật lên bản mới, và cân nhắc export `HEAD` riêng cho handler streaming.

## 4. Webhook, CORS, streaming

Webhook cần **verify chữ ký** trên raw body trước khi tin:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto'

export async function POST(request: Request) {
  const raw = await request.text()
  const signature = request.headers.get('x-signature') ?? ''
  const expected = createHmac('sha256', process.env.WEBHOOK_SECRET!).update(raw).digest('hex')
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response('Invalid signature', { status: 401 })
  }
  // xử lý JSON.parse(raw)
  return new Response(null, { status: 204 })
}
```

Định dạng chữ ký thật tùy nhà cung cấp.

CORS: chỉ mở cho origin cần thiết.

```ts
const headers = {
  'Access-Control-Allow-Origin': 'https://app.example.com',
  'Access-Control-Allow-Methods': 'GET, POST',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers })
}
```

Streaming: trả `new Response(readableStream)` (hợp cho SSE, tải file lớn, output của mô hình AI).

Việc cần chạy sau khi trả response (log, analytics) dùng `after`:

```ts
import { after } from 'next/server'

export async function POST() {
  after(() => console.log('đã xử lý'))
  return Response.json({ ok: true })
}
```

`after` là best-effort, không retry. Việc bắt buộc phải xong (thanh toán, email) hãy đưa vào job queue.

## 5. Proxy là gì

Một file `proxy.ts` duy nhất, ở gốc dự án (hoặc trong `src/`), chạy trước khi request tới route.

```ts
// proxy.ts
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has('session')
  if (!hasSession && request.nextUrl.pathname.startsWith('/dashboard')) {
    const url = new URL('/login', request.url)
    url.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/dashboard/:path*'],
}
```

Đây chỉ là kiểm tra **lạc quan** (cookie có tồn tại) để redirect sớm cho trải nghiệm tốt. Cookie có thể giả mạo, nên trang và action vẫn phải xác thực (xem [Authentication](16-authentication.md)). Tài liệu bảo mật của Next.js hiện không còn coi việc vượt qua Proxy là lỗ hổng: nó không phải ranh giới phân quyền.

## 6. matcher

Không khai báo `matcher` thì Proxy chạy cho **mọi** request, kể cả `_next/static` và ảnh.

```ts
export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
}
```

Dạng object lọc thêm theo header, cookie, query:

```ts
export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image).*)',
      missing: [{ type: 'header', key: 'next-router-prefetch' }],
    },
  ],
}
```

Giá trị `matcher` phải là hằng số (phân tích tĩnh lúc build), không dùng biến.

## 7. Việc Proxy làm được

```ts
import { NextResponse, type NextRequest, type NextFetchEvent } from 'next/server'

export function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl

  // Rewrite: URL giữ nguyên, nội dung lấy từ nơi khác
  if (pathname === '/home') return NextResponse.rewrite(new URL('/', request.url))

  // Header cho request đi tiếp vào app
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-request-id', crypto.randomUUID())

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('x-frame-options', 'DENY') // header trả về client

  event.waitUntil(Promise.resolve()) // việc nền, ví dụ log
  return response
}
```

`NextResponse.next({ request: { headers } })` đổi header gửi **lên** app. `NextResponse.next({ headers })` lại gửi chúng **về client**: đừng nhầm.

Giữ Proxy nhẹ: không query database, không fetch nặng, vì nó chạy cả với prefetch. Proxy không dùng được khi static export.

## 8. Thứ tự thực thi

```mermaid
flowchart TD
    A["headers trong next.config"] --> B["redirects"]
    B --> C["Proxy"]
    C --> D["beforeFiles rewrites"]
    D --> E["File tĩnh, _next, page"]
    E --> F["afterFiles rewrites"]
    F --> G["Route động"]
    G --> H["fallback rewrites"]
```

## 9. Từ middleware sang proxy

```bash
npx @next/codemod@canary middleware-to-proxy .
```

| | `middleware.ts` (cũ) | `proxy.ts` (mới) |
|---|---|---|
| Tên hàm | `middleware` | `proxy` |
| Runtime | Edge (mặc định) | Node.js, không cấu hình được |
| Config | `skipMiddlewareUrlNormalize` | `skipProxyUrlNormalize` |

Cần Edge runtime thì vẫn phải giữ `middleware.ts` (đã bị đánh dấu deprecated).

> [!warning] CVE-2025-29927
> Lỗi ở middleware cho phép bỏ qua hoàn toàn kiểm tra bằng header `x-middleware-subrequest`, ảnh hưởng nhiều bản trước 15.2.3 (và các nhánh 12, 13, 14). Xem [Bảo mật](17-security.md).

## Câu hỏi phỏng vấn

> [!question]- Proxy có thay thế phân quyền trong trang được không?
> Không. Nó chỉ lọc sớm. Kiểm tra quyền phải nằm ở nơi truy cập dữ liệu.

> [!question]- Rewrite và redirect khác nhau thế nào?
> Redirect trả 3xx, URL trên trình duyệt đổi. Rewrite phục vụ nội dung khác nhưng giữ URL.

## Tham khảo

- [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [route.js](https://nextjs.org/docs/app/api-reference/file-conventions/route)
- [proxy.js](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)

---

- Trước đó: [Server Actions](09-server-actions.md)
- Tiếp theo: [Xử lý lỗi và not-found](11-error-handling.md)
