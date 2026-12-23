---
title: "Authentication: nguyên tắc thiết kế, session, DAL"
status: done
---

# Authentication: nguyên tắc thiết kế, session, DAL

> [!summary] Tóm tắt 30 giây
> - Server render được trang chỉ khi request **tự mang** thông tin đăng nhập, tức là **cookie**. `localStorage` không tới được server.
> - Lưu session trong cookie `HttpOnly`, `Secure`, `SameSite=Lax`. **Đừng** trả token về cho JavaScript.
> - Kiểm tra quyền ở **Data Access Layer**, sát dữ liệu. Proxy và layout chỉ là lớp lọc phụ.
> - Mỗi Server Action và Route Handler tự xác thực và phân quyền.
> - Nên dùng thư viện (Better Auth, Clerk, Auth0...) thay vì tự viết toàn bộ.

## Mục lục

- [1. Ba khái niệm](#1-ba-khái-niệm)
- [2. localStorage hay cookie](#2-localstorage-hay-cookie)
- [3. Kiến trúc khuyến nghị](#3-kiến-trúc-khuyến-nghị)
- [4. Session: stateless hay database](#4-session-stateless-hay-database)
- [5. Tạo và đọc session](#5-tạo-và-đọc-session)
- [6. Đăng nhập và đăng xuất](#6-đăng-nhập-và-đăng-xuất)
- [7. Data Access Layer](#7-data-access-layer)
- [8. Kiểm tra ở đâu](#8-kiểm-tra-ở-đâu)
- [9. Backend riêng: Next.js làm BFF](#9-backend-riêng-nextjs-làm-bff)
- [10. Cache Components](#10-cache-components)
- [11. CSRF, XSS và các lớp phòng thủ](#11-csrf-xss-và-các-lớp-phòng-thủ)

## 1. Ba khái niệm

| | Câu hỏi | Ví dụ |
|---|---|---|
| **Authentication** | Bạn là ai? | Mật khẩu, OAuth, passkey |
| **Session** | Làm sao nhớ bạn giữa các request? | Cookie |
| **Authorization** | Bạn được làm gì? | Chỉ chủ bài viết được xóa |

## 2. localStorage hay cookie

Backend xác thực request qua một trong hai cách (cả hai đều là header HTTP): `Authorization: Bearer <token>` do JavaScript gắn, hoặc header `Cookie` do trình duyệt tự gửi.

| | Token trong `localStorage` | Cookie `HttpOnly` |
|---|---|---|
| JavaScript đọc được | **Có**, XSS lấy trộm được token | Không |
| Trình duyệt tự gửi | Không | Có |
| Server render biết người dùng | **Không** | Có |
| Nguy cơ CSRF | Thấp | Có, cần `SameSite` và kiểm tra origin |
| Server Component gọi API kèm quyền | Không | Có |

Với Next.js, khi mở `/profile`, chỉ cookie đi kèm request đầu tiên. Lưu token ở `localStorage` buộc trang cần đăng nhập phải lấy dữ liệu ở client, server và client không đồng bộ. Cookie `HttpOnly` **không** chống được mọi thứ (XSS vẫn gửi request thay người dùng được), nhưng ngăn việc đánh cắp token.

> [!warning] Sai lầm kinh điển: cookie `isLogged=true`
> ```ts
> // ❌ KHÔNG làm như thế này
> const isLogged = request.cookies.get('isLogged')?.value === 'true'
> ```
> Bất kỳ ai cũng tự đặt được cookie này bằng DevTools. Cờ do client đặt không chứng minh điều gì. Cookie phải chứa giá trị server **kiểm chứng được**: ID session ngẫu nhiên tra trong database, hoặc token được ký / mã hóa.

Tương tự, component client kiểu `if (!localStorage.getItem('token')) return <Login />` chỉ là trải nghiệm giao diện, không bảo vệ gì: dữ liệu phải được API kiểm tra.

## 3. Kiến trúc khuyến nghị

```mermaid
flowchart TD
    U["Trình duyệt (cookie HttpOnly)"] --> P["proxy.ts: redirect sớm, chỉ xem cookie"]
    P --> RSC["Page / Server Component"]
    P --> SA["Server Action / Route Handler"]
    RSC --> DAL["Data Access Layer: verifySession + phân quyền"]
    SA --> DAL
    DAL --> DB[("Database")]
```

## 4. Session: stateless hay database

| | Stateless (token ký, ví dụ JWT) | Database session |
|---|---|---|
| Cookie chứa | Dữ liệu đã ký hoặc mã hóa | ID ngẫu nhiên |
| Tra database mỗi request | Không | Có |
| Thu hồi ngay | Khó | Dễ (xóa bản ghi) |
| Thư viện | `jose`, `iron-session` | Better Auth, tự viết |

Payload JWT **chỉ được ký, không mã hóa**: ai cũng đọc được. Chỉ để `userId`, `role`, hạn dùng.

## 5. Tạo và đọc session

Ví dụ stateless với `jose` (6.x). Secret tạo bằng `openssl rand -base64 32`.

```ts
// lib/session.ts
import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'

const secret = process.env.SESSION_SECRET
if (!secret || secret.length < 32) throw new Error('SESSION_SECRET thiếu hoặc quá ngắn')
const key = new TextEncoder().encode(secret)

export type SessionPayload = { userId: string; role: 'user' | 'admin' }

const MAX_AGE = 60 * 60 * 24 * 7

export async function createSession(payload: SessionPayload) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(key)

  const store = await cookies()
  store.set('session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  })
}

export async function readSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get('session')?.value
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] })
    return { userId: String(payload.userId), role: payload.role === 'admin' ? 'admin' : 'user' }
  } catch {
    return null
  }
}

export async function destroySession() {
  ;(await cookies()).delete('session')
}
```

Cookie chỉ **ghi** được trong Server Action hoặc Route Handler (và Proxy), không ghi được khi render component.

## 6. Đăng nhập và đăng xuất

```ts
// app/actions/auth.ts
'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createSession, destroySession } from '@/lib/session'
import { findUserByEmail, verifyPassword } from '@/lib/users' // hàm của bạn

const Credentials = z.object({ email: z.email(), password: z.string().min(1).max(200) })

export async function login(_prev: { error?: string }, formData: FormData) {
  const parsed = Credentials.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: 'Thông tin không hợp lệ' }

  const user = await findUserByEmail(parsed.data.email)
  const ok = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false
  // cùng một thông báo cho "sai email" và "sai mật khẩu"
  if (!user || !ok) return { error: 'Email hoặc mật khẩu không đúng' }

  await createSession({ userId: user.id, role: user.role })
  redirect('/dashboard')
}

export async function logout() {
  await destroySession()
  redirect('/login')
}
```

Checklist thêm cho đăng nhập:

- Băm mật khẩu bằng thuật toán chậm (argon2id, scrypt, bcrypt).
- Giới hạn số lần thử (rate limit) theo IP và tài khoản.
- Thông báo không tiết lộ email nào đã đăng ký. (Để đều thời gian phản hồi, có thể verify với một hash giả khi không tìm thấy user.)
- Đổi session sau khi đăng nhập hoặc đổi quyền.
- Nếu redirect theo `?next=`, chỉ nhận đường dẫn nội bộ (xem [Navigation](04-linking-and-navigation.md#4-userouter)).

## 7. Data Access Layer

```ts
// lib/dal.ts
import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { readSession } from './session'

export const verifySession = cache(async () => {
  const session = await readSession()
  if (!session) redirect('/login')
  return session
})

export async function getInvoice(id: string) {
  const { userId, role } = await verifySession()
  const invoice = await db.invoice.findUnique({ where: { id } })
  if (!invoice || (role !== 'admin' && invoice.ownerId !== userId)) return null
  // DTO: chỉ field cần cho giao diện
  return { id: invoice.id, total: invoice.total, status: invoice.status }
}
```

Kiểm tra `ownerId` chống lỗi **IDOR** (đổi ID trên URL để xem dữ liệu người khác).

## 8. Kiểm tra ở đâu

| Vị trí | Vai trò | Đủ một mình? |
|---|---|---|
| Proxy | Redirect sớm, chỉ đọc cookie, không query DB | Không |
| Layout | Hiển thị theo người dùng | **Không**: không render lại khi điều hướng, và không chặn được page hay action |
| Page | Kiểm tra cho trang đó | Chỉ cho việc hiển thị |
| DAL | Nguồn sự thật | **Đây là chỗ bắt buộc** |
| Server Action / Route Handler | Endpoint công khai | Tự kiểm tra, qua DAL |

Parallel route: mọi slot đều render, mỗi slot phải tự kiểm tra.

```ts
// proxy.ts: kiểm tra lạc quan
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  if (!request.cookies.has('session')) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return NextResponse.next()
}

export const config = { matcher: ['/dashboard/:path*', '/profile'] }
```

Trả `401` kèm chữ thô cho một trang (như middleware kiểu cũ) làm trải nghiệm kém. Với trang, redirect tới login. Với API, trả `401`/`403`.

## 9. Backend riêng: Next.js làm BFF

Nhiều hệ thống có API riêng (Java, .NET, NestJS) trả access token. Cách an toàn: Next.js đứng giữa (Backend For Frontend), **giữ token ở server**.

```mermaid
sequenceDiagram
    participant B as Trình duyệt
    participant N as Next.js
    participant A as Auth API
    B->>N: Server Action login(email, password)
    N->>A: POST /login
    A-->>N: access token + refresh token
    N-->>B: Set-Cookie HttpOnly (không trả token cho JS)
    B->>N: Mở /profile (kèm cookie)
    N->>A: GET /me + Authorization Bearer
    A-->>N: Dữ liệu
    N-->>B: HTML đã render
```

```ts
// trong Server Action, sau khi gọi Auth API thành công
;(await cookies()).set('access_token', data.accessToken, {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
  maxAge: data.expiresIn,
})
redirect('/profile')
// ❌ KHÔNG: return { token: data.accessToken }
```

Trả token về client để nhét vào Context làm mất tác dụng của `HttpOnly`. Client cần dữ liệu thì gọi Server Component, Server Action hoặc Route Handler của Next.js, chúng gắn token hộ.

```ts
// lib/api.ts
import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export async function apiFetch(path: `/${string}`) {
  const token = (await cookies()).get('access_token')?.value
  if (!token) redirect('/login')
  const res = await fetch(new URL(path, process.env.API_URL), {
    headers: { authorization: `Bearer ${token}` },
  })
  if (res.status === 401) redirect('/login')
  if (!res.ok) throw new Error(`API ${res.status}`)
  return res.json()
}
```

`path` phải do code quyết định, không ghép từ input người dùng (tránh gửi token tới nơi khác).

Refresh token: không đặt được cookie trong lúc render, nên làm mới ở Proxy, Route Handler hoặc Server Action, và xử lý nhiều request refresh đồng thời.

## 10. Cache Components

Đọc session là dữ liệu runtime nên phải nằm trong `<Suspense>`. Dữ liệu theo người dùng muốn cache thì truyền `userId` **đã xác thực** vào hàm không export:

```ts
import 'server-only'
import { cacheTag } from 'next/cache'
import { verifySession } from './dal'

async function notesFor(userId: string) {
  'use cache'
  cacheTag(`notes:${userId}`)
  return db.note.findMany({ where: { userId } })
}

export async function getMyNotes() {
  const { userId } = await verifySession()
  return notesFor(userId)
}
```

Sau khi ghi: ``updateTag(`notes:${userId}`)``. Đọc thêm [Caching](08-caching-and-revalidation.md#3-cache-key).

## 11. CSRF, XSS và các lớp phòng thủ

**CSRF**: trang khác khiến trình duyệt gửi request kèm cookie của bạn.

- `SameSite=Lax` chặn phần lớn POST khác site.
- Server Action so `Origin` với `Host`.
- **Route Handler tự viết không được bảo vệ sẵn**: kiểm tra `Origin` hoặc dùng CSRF token cho request thay đổi dữ liệu.
- Không thay đổi dữ liệu trong `GET`.

**XSS**: React escape chuỗi mặc định. Các lỗ còn lại: `dangerouslySetInnerHTML`, `href="javascript:..."`, `router.push` với URL lạ. Sanitize HTML từ người dùng (DOMPurify) và đặt CSP (xem [Bảo mật](17-security.md)).

Thư viện auth phổ biến được tài liệu Next.js liệt kê: Better Auth, Clerk, Auth0, NextAuth.js (Auth.js), Supabase, WorkOS... Lưu ý: từ 09/2025, **Auth.js do đội Better Auth quản lý**, dự án mới được khuyên dùng Better Auth. Gói `next-auth` trên npm vẫn là 4.x ở tag mới nhất (v5 còn beta).

## Lỗi thường gặp

- ❌ Tin cookie cờ do client đặt. ✅ Xác minh chữ ký hoặc tra session.
- ❌ Chỉ chặn ở Proxy hoặc layout. ✅ Kiểm tra trong DAL.
- ❌ Trả access token cho client. ✅ Giữ trong cookie `HttpOnly`, server gọi API hộ.
- ❌ Ẩn nút admin rồi coi là đủ. ✅ Kiểm tra quyền trong action.

## Câu hỏi phỏng vấn

> [!question]- Vì sao Next.js hợp với cookie hơn `localStorage`?
> Cookie đi kèm request đầu tiên nên server render đúng người dùng, và `HttpOnly` ngăn JavaScript đọc token.

> [!question]- Kiểm tra đăng nhập trong layout có đủ không?
> Không. Layout không render lại khi chuyển giữa các trang con, và Server Action không đi qua layout.

> [!question]- Stateless và database session, khi nào chọn gì?
> Stateless rẻ, không cần tra DB, khó thu hồi. Database session thu hồi và quản lý thiết bị được, tốn một query.

## Tham khảo

- [Authentication](https://nextjs.org/docs/app/guides/authentication)
- [Data security](https://nextjs.org/docs/app/guides/data-security)
- [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [The Copenhagen Book](https://thecopenhagenbook.com/)
- [jose](https://github.com/panva/jose)
- [Auth.js is now part of Better Auth](https://better-auth.com/blog/authjs-joins-better-auth)

---

- Trước đó: [Biến môi trường và cấu hình](15-environment-variables-and-config.md)
- Tiếp theo: [Bảo mật](17-security.md)
