---
title: "Biến môi trường và next.config"
status: done
---

# Biến môi trường và next.config

> [!summary] Tóm tắt 30 giây
> - Biến **không** có tiền tố `NEXT_PUBLIC_` chỉ dùng được ở server.
> - Biến `NEXT_PUBLIC_` được **nhúng thẳng vào bundle lúc build**: ai cũng đọc được, và đổi giá trị phải build lại.
> - Đừng commit file `.env.local`. Validate biến môi trường lúc khởi động.

## Mục lục

- [1. File .env và thứ tự ưu tiên](#1-file-env-và-thứ-tự-ưu-tiên)
- [2. Server và NEXT_PUBLIC](#2-server-và-next_public)
- [3. Build một lần, chạy nhiều môi trường](#3-build-một-lần-chạy-nhiều-môi-trường)
- [4. Validate](#4-validate)
- [5. Dùng ngoài Next.js](#5-dùng-ngoài-nextjs)
- [6. next.config](#6-nextconfig)

## 1. File .env và thứ tự ưu tiên

Next.js tìm theo thứ tự, gặp đâu dừng đó:

1. `process.env` (biến của hệ điều hành, CI, container)
2. `.env.$(NODE_ENV).local`
3. `.env.local` (**bỏ qua khi test**)
4. `.env.$(NODE_ENV)`
5. `.env`

`NODE_ENV` là `development`, `production` hoặc `test`.

```bash
# .env
DB_HOST=localhost
DB_URL=postgres://$DB_HOST:5432/app   # nội suy biến khác
PRICE_LABEL=\$10                      # escape dấu $
```

File `.env*` đặt ở **gốc dự án**, không phải trong `src/`. Commit `.env.example` chỉ có tên biến, không có secret.

## 2. Server và NEXT_PUBLIC

```ts
// Server Component, Server Action, Route Handler: đọc được mọi biến
const dbUrl = process.env.DATABASE_URL

// Client Component: chỉ đọc được NEXT_PUBLIC_
const apiUrl = process.env.NEXT_PUBLIC_API_URL
```

Việc nhúng là thay chuỗi lúc build, nên **truy cập động không được nhúng**:

```ts
// ✅ được thay
process.env.NEXT_PUBLIC_API_URL

// ❌ không được thay ở client
const key = 'NEXT_PUBLIC_API_URL'
process.env[key]
const env = process.env
env.NEXT_PUBLIC_API_URL
```

> [!warning] Không bao giờ để secret trong NEXT_PUBLIC
> Giá trị nằm trong file JS tải về trình duyệt. Đổi tên biến không xóa được secret đã lộ: phải thu hồi và cấp mới.

Trong bundle client, biến không public bị thay bằng chuỗi rỗng. Dùng `import 'server-only'` để lỗi sớm (xem [Server và Client](05-server-and-client-components.md#8-ngăn-rò-rỉ-code-và-dữ-liệu-server)).

## 3. Build một lần, chạy nhiều môi trường

Muốn một Docker image dùng cho staging và production:

- Biến server đọc lúc chạy được, miễn phần đó **không bị prerender**:

```tsx
import { connection } from 'next/server'
import { Suspense } from 'react'

async function ApiBase() {
  await connection() // đảm bảo đọc lúc request, không phải lúc build
  return <p>{process.env.API_BASE_URL}</p>
}

export default function Page() {
  return (
    <Suspense>
      <ApiBase />
    </Suspense>
  )
}
```

- Biến `NEXT_PUBLIC_` đã đóng băng lúc build. Cần giá trị runtime cho client thì đọc ở server rồi truyền xuống bằng props, hoặc có API cấu hình.

## 4. Validate

```ts
// lib/env.ts
import 'server-only'
import { z } from 'zod'

export const env = z
  .object({
    DATABASE_URL: z.url(),
    SESSION_SECRET: z.string().min(32),
  })
  .parse(process.env)
```

Thiếu biến thì lỗi ngay, rõ ràng, thay vì `undefined` âm thầm. Lưu ý: nếu `next build` import file này thì các biến cũng phải có lúc build.

## 5. Dùng ngoài Next.js

Script migrate, cấu hình ORM, test runner cần cùng quy tắc nạp file:

```ts
import { loadEnvConfig } from '@next/env'

loadEnvConfig(process.cwd())
```

## 6. next.config

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true, // cần cài babel-plugin-react-compiler
  output: 'standalone', // cho Docker
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'cdn.example.com' }],
  },
  async redirects() {
    return [{ source: '/old', destination: '/new', permanent: true }]
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}

export default nextConfig
```

| Option | Dùng để |
|---|---|
| `cacheComponents`, `partialPrefetching` | Mô hình caching và prefetch mới |
| `reactCompiler` | Tự memo hóa (ổn định ở 16, không bật mặc định) |
| `turbopack` | Cấu hình bundler |
| `output` | `'standalone'` hoặc `'export'` |
| `basePath`, `assetPrefix` | Deploy dưới đường dẫn con, CDN |
| `serverExternalPackages` | Package không bundle phía server |
| `experimental.*` | Tính năng chưa ổn định, có thể đổi |

`serverRuntimeConfig` / `publicRuntimeConfig` đã bị gỡ ở Next.js 16: dùng biến môi trường.

## Lỗi thường gặp

- ❌ Đổi `NEXT_PUBLIC_*` rồi chỉ restart. ✅ Build lại.
- ❌ Đọc secret trong Client Component rồi thấy rỗng. ✅ Đọc ở server.
- ❌ Commit `.env.local`. ✅ Đưa vào `.gitignore`, thu hồi secret đã lộ.

## Câu hỏi phỏng vấn

> [!question]- Khác nhau giữa biến có và không có `NEXT_PUBLIC_`?
> Không tiền tố: chỉ server. Có tiền tố: được nhúng vào bundle client lúc build, công khai.

## Tham khảo

- [Environment variables](https://nextjs.org/docs/app/guides/environment-variables)
- [next.config.js](https://nextjs.org/docs/app/api-reference/config/next-config-js)

---

- Trước đó: [CSS, UI library và dark mode](14-styling-and-ui.md)
- Tiếp theo: [Authentication](16-authentication.md)
