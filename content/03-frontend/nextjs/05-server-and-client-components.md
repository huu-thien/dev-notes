---
title: "Server Components và Client Components"
status: done
---

# Server Components và Client Components

> [!summary] Tóm tắt 30 giây
> - Trong App Router mọi component **mặc định là Server Component**: chạy trên server, code không gửi xuống trình duyệt.
> - `'use client'` đánh dấu **ranh giới**: module đó và những gì nó import được đưa vào bundle client.
> - Client Component **vẫn được render ra HTML trên server**, rồi **hydrate** ở trình duyệt.
> - `'use server'` **không** phải để đánh dấu Server Component. Nó đánh dấu **Server Function** (hàm client gọi được).

## Mục lục

- [1. Hai môi trường và ranh giới mạng](#1-hai-môi-trường-và-ranh-giới-mạng)
- [2. So sánh](#2-so-sánh)
- [3. Trang được render như thế nào](#3-trang-được-render-như-thế-nào)
- [4. use client là ranh giới của module](#4-use-client-là-ranh-giới-của-module)
- [5. Ghép Server vào trong Client](#5-ghép-server-vào-trong-client)
- [6. Truyền props qua ranh giới](#6-truyền-props-qua-ranh-giới)
- [7. Context và thư viện bên thứ ba](#7-context-và-thư-viện-bên-thứ-ba)
- [8. Ngăn rò rỉ code và dữ liệu server](#8-ngăn-rò-rỉ-code-và-dữ-liệu-server)
- [9. Hydration mismatch](#9-hydration-mismatch)

## 1. Hai môi trường và ranh giới mạng

```mermaid
flowchart LR
    subgraph Server
      A["Đọc DB, secret, file"]
      B["Server Components"]
    end
    subgraph Client["Trình duyệt"]
      C["state, effect, event"]
      D["window, localStorage"]
    end
    B -->|"HTML + RSC payload (serialize được)"| C
    C -->|"request: điều hướng, Server Function"| B
```

Giữa hai bên là **ranh giới mạng**. Client chỉ lấy được dữ liệu server bằng cách gửi request, và server chỉ gửi được thứ **serialize** được.

## 2. So sánh

| | Server Component | Client Component |
|---|---|---|
| Khai báo | Mặc định | `'use client'` đầu file |
| Chạy ở | Server (lúc build hoặc lúc request) | Server (tạo HTML ban đầu) **và** trình duyệt |
| `async`/`await` trong component | Được | Không (dùng `use()` để đọc promise) |
| Query DB, đọc secret | Được | Không |
| `useState`, `useEffect`, `onClick` | Không | Được |
| `window`, `localStorage` | Không | Chỉ trong effect / event |
| Tăng JavaScript gửi xuống | Không | Có |

**Lợi ích của Server Components:**

- Lấy dữ liệu gần nguồn (cùng mạng với database), không bị waterfall qua internet.
- Secret và logic nhạy cảm ở lại server.
- Kết quả cache và chia sẻ giữa nhiều người dùng được.
- Bundle JS nhỏ hơn nên tải và tương tác nhanh hơn.
- HTML có nội dung sớm, tốt cho FCP, SEO và preview khi chia sẻ link.
- Stream từng phần.

**Cần Client Component khi:** state, effect, event handler, browser API (`localStorage`, `matchMedia`, geolocation), custom hook dùng những thứ trên.

> [!tip] Nguyên tắc
> Giữ càng nhiều Server Component càng tốt. Chỉ tách **phần nhỏ cần tương tác** thành Client Component.

## 3. Trang được render như thế nào

**Lúc build** (route prerender được): Next.js chạy Server Components, tạo HTML và **RSC payload**, kèm các file JS và CSS. Phần phụ thuộc request không được tạo sẵn (xem [Rendering](06-rendering-and-streaming.md)).

**RSC payload** là dạng mô tả cây React: kết quả của Server Components, chỗ trống cho Client Components kèm tham chiếu file JS của chúng, và props truyền cho chúng. Nó **không nằm trong JS bundle**: ở lần tải đầu được nhúng trong HTML, khi điều hướng được tải riêng.

**Lần tải đầu (full page load):**

```mermaid
sequenceDiagram
    participant B as Trình duyệt
    participant S as Server
    B->>S: GET /products
    S->>S: Render Server Components, prerender Client Components
    S-->>B: HTML (stream)
    B->>B: Vẽ HTML, chưa tương tác được
    B->>S: Tải JS
    S-->>B: JS chunks
    B->>B: Đọc RSC payload, hydrate
    Note over B: Đã tương tác được
```

**Hydration** là bước React gắn event handler và state vào HTML có sẵn, thay vì tạo lại DOM.

**Các lần điều hướng sau:** không tải HTML mới. Server trả RSC payload, client render và cập nhật DOM. Client Components render hoàn toàn trên trình duyệt ở bước này.

So với SPA thuần: SPA trả `index.html` gần rỗng, tải JS, chạy JS rồi mới có giao diện, nên có khoảng màn hình trắng. Next.js có HTML ngay, kể cả cho Client Component.

## 4. use client là ranh giới của module

```tsx
// app/products/[id]/page.tsx: Server Component
import { getProduct } from '@/lib/products'
import { AddToCart } from './add-to-cart'

export default async function Page({ params }: PageProps<'/products/[id]'>) {
  const { id } = await params
  const product = await getProduct(id)
  return (
    <article>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <AddToCart productId={product.id} />
    </article>
  )
}
```

```tsx
// app/products/[id]/add-to-cart.tsx
'use client'
import { useState } from 'react'

export function AddToCart({ productId }: { productId: string }) {
  const [quantity, setQuantity] = useState(1)
  return (
    <div>
      <input
        type="number"
        min={1}
        value={quantity}
        onChange={(e) => setQuantity(Number(e.target.value))}
      />
      <button onClick={() => console.log(productId, quantity)}>Thêm vào giỏ</button>
    </div>
  )
}
```

Chỉ `add-to-cart.tsx` (và những gì nó import) vào bundle client.

- Không cần ghi `'use client'` ở **mọi** component con: con được import từ module client tự động là client.
- Chỉ file ở **điểm vào** (được Server Component import) cần directive.
- ❌ Đặt `'use client'` ở `layout.tsx` hoặc `page.tsx` gốc làm cả cây thành client.

## 5. Ghép Server vào trong Client

Client Component **không import** được Server Component để giữ nó là server. Nhưng nhận nó qua `children` hoặc props thì được:

```tsx
// components/collapsible.tsx
'use client'
import { useState } from 'react'

export function Collapsible({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(!open)}>{open ? 'Ẩn' : 'Xem'}</button>
      {open && children}
    </div>
  )
}
```

```tsx
// app/page.tsx: Server Component
import { Collapsible } from '@/components/collapsible'
import { OrderHistory } from '@/components/order-history' // async Server Component

export default function Page() {
  return (
    <Collapsible>
      <OrderHistory />
    </Collapsible>
  )
}
```

`OrderHistory` render trên server, client chỉ nhận kết quả. Lưu ý: nó **được render (và gửi đi) kể cả khi đang đóng**, nên đừng dùng cách này để giấu dữ liệu.

## 6. Truyền props qua ranh giới

| Truyền được | Không truyền được |
|---|---|
| string, number, boolean, `null`, `undefined`, bigint | Hàm thường (trừ Server Function) |
| mảng, object thuần | Instance của class |
| `Date`, `Map`, `Set`, TypedArray | Symbol không đăng ký toàn cục |
| Promise (đọc bằng `use`) | |
| JSX, Server Function | |

```tsx
// ❌ lỗi: hàm không serialize được
<Table onRowClick={(row) => console.log(row)} />
```

Cách sửa: định nghĩa handler trong Client Component, hoặc truyền Server Function.

> [!warning] Mọi prop đều tới trình duyệt
> Truyền cả object `user` từ database xuống Client Component là gửi luôn `passwordHash`, token... Hãy chọn đúng field cần (DTO).

## 7. Context và thư viện bên thứ ba

Server Component không dùng được Context. Tạo provider trong Client Component và đặt **càng sâu càng tốt**:

```tsx
// app/providers.tsx
'use client'
import { createContext, useState } from 'react'

export const ThemeContext = createContext('light')

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme] = useState('light')
  return <ThemeContext value={theme}>{children}</ThemeContext>
}
```

Thư viện dùng `useState` mà không có `'use client'` thì bọc lại:

```tsx
// components/carousel.tsx
'use client'
export { Carousel } from 'some-carousel'
```

(`some-carousel` là tên ví dụ.) Về state management với SSR (mỗi request một store), xem [State management](../state-management/01-choosing-state.md).

## 8. Ngăn rò rỉ code và dữ liệu server

Biến môi trường không có tiền tố `NEXT_PUBLIC_` bị thay bằng chuỗi rỗng trong bundle client, nên hàm dùng secret bị import nhầm sẽ lỗi âm thầm. Chặn ngay lúc build bằng `server-only`:

```ts
// lib/data.ts
import 'server-only'

export async function getData() {
  const res = await fetch('https://api.example.com/data', {
    headers: { authorization: process.env.API_KEY! },
  })
  return res.json()
}
```

Import file này từ Client Component sẽ lỗi build. Ngược lại có `client-only` cho code chỉ chạy ở trình duyệt. Next.js xử lý sẵn hai tên này, cài package npm là tùy chọn.

React còn có **taint API** (bật `experimental.taint`) để báo lỗi khi một object hoặc giá trị nhạy cảm bị truyền sang client. Đây là lớp bảo vệ phụ, không thay cho DTO.

## 9. Hydration mismatch

HTML server và lần render đầu ở client phải giống nhau. Nguyên nhân hay gặp: `Date.now()`, `Math.random()`, định dạng ngày theo locale, `typeof window`, đọc `localStorage` khi render, HTML lồng sai (`<div>` trong `<p>`), extension trình duyệt sửa DOM.

```tsx
'use client'
import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => new Date(iso).toLocaleString(), // ở client
    () => iso // trên server và lúc hydrate
  )
  return <time dateTime={iso}>{text}</time>
}
```

`suppressHydrationWarning` chỉ che cảnh báo cho đúng một element, dùng khi khác biệt là cố ý (ví dụ script đổi theme, xem [Styling](14-styling-and-ui.md)).

## Lỗi thường gặp

- ❌ "Thêm `'use server'` để thành Server Component". ✅ Không cần gì cả, mặc định đã là server.
- ❌ "Client Component chỉ chạy ở trình duyệt, SEO kém". ✅ Nó vẫn được prerender thành HTML.
- ❌ Gọi `window` trong thân component client. ✅ Đưa vào `useEffect` hoặc event handler.
- ❌ Import Server Component vào file `'use client'`. ✅ Truyền qua `children`.

## Câu hỏi phỏng vấn

> [!question]- RSC khác SSR thế nào?
> SSR là tạo HTML trên server rồi hydrate, component vẫn cần JS ở client. Server Components chạy chỉ trên server, không hydrate, không thêm JS, kết quả là RSC payload. Next.js dùng cả hai.

> [!question]- Client Component có render trên server không?
> Có, khi tạo HTML ban đầu. Sau đó được hydrate. Khi điều hướng client thì chỉ render ở trình duyệt.

> [!question]- Làm sao giữ Server Component bên trong một Client Component?
> Truyền nó làm `children` hoặc props từ một Server Component cha.

## Tham khảo

- [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
- [React: use client](https://react.dev/reference/rsc/use-client)
- [React: Server Components](https://react.dev/reference/rsc/server-components)

---

- Trước đó: [Linking và Navigation](04-linking-and-navigation.md)
- Tiếp theo: [Rendering và streaming](06-rendering-and-streaming.md)
