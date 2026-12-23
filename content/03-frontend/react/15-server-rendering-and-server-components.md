---
title: "Server rendering và Server Components"
status: done
---

# Server rendering và Server Components

> [!summary] Tóm tắt 30 giây
> - **SSR** tạo HTML trên server; **hydration** gắn event và state vào HTML đó ở client.
> - **Server Component** chạy chỉ trên server (hoặc lúc build), code của nó **không vào bundle** client. Đây là chuyện khác với SSR.
> - `'use client'` đánh dấu **ranh giới** client; `'use server'` đánh dấu **Server Function** gọi được từ client.
> - Dùng qua framework (Next.js App Router). Luôn coi Server Function là endpoint công khai.

## Mục lục

- [1. SSR và hydration](#1-ssr-và-hydration)
- [2. API server](#2-api-server)
- [3. Hydration mismatch](#3-hydration-mismatch)
- [4. Server Components](#4-server-components)
- [5. Ranh giới use client](#5-ranh-giới-use-client)
- [6. Server Functions](#6-server-functions)
- [7. Bảo mật](#7-bảo-mật)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)

## 1. SSR và hydration

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: GET /products
    S-->>B: HTML (stream từng phần)
    B->>B: hiển thị, chưa tương tác được
    B->>S: tải JS
    S-->>B: bundle
    B->>B: hydrateRoot, gắn event và state
```

```jsx
import { hydrateRoot } from 'react-dom/client';
hydrateRoot(document.getElementById('root'), <App />);
```

React 18+ có **streaming** và **selective hydration**: phần trong `<Suspense>` được gửi sau và hydrate độc lập; phần người dùng bấm vào được ưu tiên.

## 2. API server

| API | Môi trường | Dùng cho |
|---|---|---|
| `renderToPipeableStream` | Node (`react-dom/server`) | SSR streaming trên Node (khuyên dùng) |
| `renderToReadableStream` | Web Streams | Edge, Deno, Bun |
| `renderToString`, `renderToStaticMarkup` | Mọi nơi | Đơn giản, không streaming, không chờ dữ liệu Suspense |
| `prerender`, `prerenderToNodeStream` | `react-dom/static` | SSG, chờ mọi dữ liệu |
| `resume*`, `resumeAndPrerender*` (19.2) | server / static | Partial Pre-rendering: phần tĩnh dựng trước, phần động tiếp tục sau |

```js
import { renderToPipeableStream } from 'react-dom/server';

app.get('*', (req, res) => {
  const { pipe } = renderToPipeableStream(<App url={req.url} />, {
    bootstrapScripts: ['/main.js'],
    onShellReady() {
      res.setHeader('content-type', 'text/html');
      pipe(res);
    },
    onShellError() {
      res.status(500).send('<h1>Lỗi máy chủ</h1>');
    },
  });
});
```

## 3. Hydration mismatch

Render đầu ở client phải giống HTML server.

| Nguyên nhân | Cách xử lý |
|---|---|
| `Date.now()`, `Math.random()`, locale, timezone | Truyền giá trị từ server, hoặc chỉ render ở client |
| `window`, `localStorage` trong render | `use(browser())`, hoặc set sau mount |
| HTML lồng sai (`<p><div/></p>`) | Sửa markup |
| Extension sửa DOM | React 19 bỏ qua thẻ lạ trong `head`/`body` |

```jsx
// ❌
const theme = typeof window !== 'undefined' ? localStorage.getItem('theme') : 'light';

// ✅ React 19.3: server hiện fallback, client render thật
import { use, Suspense } from 'react';
import { browser } from 'react-dom';
function ThemeLabel() {
  use(browser());
  return <span>{localStorage.getItem('theme') ?? 'light'}</span>;
}
<Suspense fallback={<span>…</span>}><ThemeLabel /></Suspense>

// Cách cũ: useEffect(() => setTheme(...), []) rồi render lần hai
```

`suppressHydrationWarning` chỉ cho một cấp, dành cho text chắc chắn khác (timestamp).

## 4. Server Components

```jsx
// Server Component: mặc định trong framework hỗ trợ RSC, không có chỉ thị đặc biệt
import { db } from '@/lib/db';
import AddToCart from './AddToCart';

export default async function ProductPage({ id }) {
  const product = await db.product.findById(id);
  return (
    <article>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <AddToCart productId={product.id} />
    </article>
  );
}
```

| | Server Component | Client Component |
|---|---|---|
| Chạy ở | Server / build | Client (và SSR) |
| `async/await` trong component | ✅ | ❌ (dùng `use`) |
| State, effect, event handler | ❌ | ✅ |
| Database, file, secret | ✅ | ❌ |
| Code vào bundle | Không | Có |
| API browser | Không | Có |

RSC **không thay** SSR: Server Component chạy ra một payload mô tả cây UI (không phải HTML), trong đó có "lỗ" trỏ tới Client Component; SSR có thể biến payload đó thành HTML cho lần tải đầu. Chuyển trang sau đó chỉ cần payload, state client được giữ.

API liên quan: `cache` (dedupe trong một request), `cacheSignal` (19.2, huỷ việc khi request kết thúc).

```js
import { cache, cacheSignal } from 'react';
const getUser = cache(async (id) => {
  const res = await fetch(`https://api.example.com/users/${id}`, { signal: cacheSignal() });
  return res.json();
});
```

Server Components stable từ React 19, nhưng API cho **bundler/framework** để cài đặt RSC không theo semver giữa các minor.

## 5. Ranh giới use client

```jsx
'use client';                      // dòng đầu file
import { useState } from 'react';

export default function AddToCart({ productId }) {
  const [qty, setQty] = useState(1);
  return <button onClick={() => addToCart(productId, qty)}>Thêm {qty}</button>;
}
```

- `'use client'` áp cho module đó và mọi thứ nó **import**. Không có nghĩa "chỉ chạy ở client": nó vẫn SSR.
- Props từ server sang client phải **serialize được**: primitive, object thường, mảng, `Date`, `Map`, `Set`, promise, JSX, Server Function. Không truyền hàm thường hay instance class.
- Client Component không import được Server Component, nhưng **nhận** được nó qua `children`.

```jsx
// Trong Server Component
<ClientTabs>
  <ServerContent />
</ClientTabs>
```

- Đặt ranh giới càng **thấp** càng tốt.

Streaming dữ liệu: server tạo promise (không `await`), client đọc bằng `use`.

## 6. Server Functions

```js
'use server';
import { auth } from '@/lib/auth';

export async function renameProject(prevState, formData) {
  const session = await auth();
  if (!session) return { error: 'Chưa đăng nhập' };

  const id = String(formData.get('id'));
  const name = String(formData.get('name')).trim();
  if (name.length < 3) return { error: 'Tên quá ngắn' };

  const updated = await db.project.updateOwned(session.userId, id, { name });
  return updated ? { error: null } : { error: 'Không có quyền' };
}
```

```jsx
'use client';
import { useActionState } from 'react';
import { renameProject } from './actions';

export function RenameForm({ id }) {
  const [state, action, isPending] = useActionState(renameProject, { error: null });
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input name="name" />
      <button disabled={isPending}>Đổi tên</button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
```

Thuật ngữ: **Server Function** là hàm `'use server'`; gọi nó qua `action` thì gọi là **Server Action**. `'use server'` **không** dùng để đánh dấu Server Component.

## 7. Bảo mật

- Server Function là **endpoint HTTP công khai**: ai cũng gọi được với đối số tuỳ ý. Xác thực, phân quyền, validate bên trong từng hàm.
- Đừng truyền cả record (có hash mật khẩu) xuống Client Component.
- Dùng package `server-only` để chặn import module nhạy cảm từ client.
- Tháng 12/2025 có lỗ hổng **RCE không cần xác thực** và sau đó là DoS/lộ mã nguồn trong các package RSC. Cập nhật `react`, `react-server-dom-*` và framework lên bản vá mới nhất.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `useState` trong Server Component | Tách Client Component |
| `'use client'` ở layout gốc | Đẩy xuống lá |
| Truyền hàm thường từ server sang client | Server Function, hoặc định nghĩa ở client |
| Tin `productId` từ form | Kiểm tra quyền sở hữu |
| `await` lần lượt các dữ liệu độc lập | `Promise.all` hoặc tách Suspense |

## Câu hỏi phỏng vấn

> [!question]- SSR khác Server Components?
> SSR tạo HTML lần đầu, rồi client tải code của mọi component để hydrate. RSC là component không bao giờ chạy ở client, không gửi code, render lại được mà giữ state client. Hai thứ kết hợp được.

> [!question]- Hydration là gì?
> React gắn cây fiber và event vào HTML có sẵn thay vì tạo DOM mới.

> [!question]- `'use client'` và `'use server'` khác gì?
> Một đánh dấu ranh giới module vào bundle client; một biến hàm server thành thứ client gọi qua mạng.

## Tham khảo

- [Server Components](https://react.dev/reference/rsc/server-components)
- [Server Functions](https://react.dev/reference/rsc/server-functions)
- [react-dom/server](https://react.dev/reference/react-dom/server)
- [hydrateRoot](https://react.dev/reference/react-dom/client/hydrateRoot)
- [Security advisory 12/2025](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components)
- Cách dùng trong framework: [Next.js](../nextjs/01-introduction.md)

---

- Bài trước: [Error Boundary](14-error-boundaries.md)
- Bài sau: [TypeScript với React](16-typescript-with-react.md)
