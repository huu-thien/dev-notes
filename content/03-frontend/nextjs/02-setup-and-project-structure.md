---
title: "Cài đặt và cấu trúc dự án Next.js 16"
status: done
---

# Cài đặt và cấu trúc dự án Next.js 16

> [!summary] Tóm tắt 30 giây
> - Cần **Node.js 20.9 trở lên** và **TypeScript 5.1 trở lên**.
> - Tạo dự án: `pnpm create next-app@latest`. Mặc định đã bật TypeScript, Tailwind CSS, App Router, Turbopack và Cache Components.
> - `next build` **không còn chạy lint**. `next lint` đã bị gỡ, hãy chạy ESLint hoặc Biome trực tiếp.
> - Cấu trúc thư mục quyết định URL. Chỉ file `page.tsx` hoặc `route.ts` mới biến một thư mục thành địa chỉ truy cập được.

## Mục lục

- [1. Môi trường](#1-môi-trường)
- [2. Tạo dự án](#2-tạo-dự-án)
- [3. Các lệnh](#3-các-lệnh)
- [4. Turbopack](#4-turbopack)
- [5. TypeScript và type tự sinh](#5-typescript-và-type-tự-sinh)
- [6. Cấu trúc thư mục](#6-cấu-trúc-thư-mục)
- [7. File đặc biệt trong app](#7-file-đặc-biệt-trong-app)
- [8. Cách tổ chức code](#8-cách-tổ-chức-code)

## 1. Môi trường

| Thành phần | Yêu cầu |
|---|---|
| Node.js | **>= 20.9** (nên dùng bản LTS mới nhất) |
| TypeScript | >= 5.1 |
| Trình duyệt hỗ trợ mặc định | Chrome, Edge, Firefox 111+, Safari 16.4+ |
| Hệ điều hành | Windows (kể cả WSL), macOS, Linux |

> [!warning] Hướng dẫn cũ ghi Node 18
> Next.js 16 đã bỏ Node 18. Nếu CI hoặc Dockerfile còn dùng `node:18` thì build sẽ lỗi.

Công cụ hữu ích:

- **NVM** (hoặc fnm, Volta) để quản lý nhiều phiên bản Node. Xem thêm [phần Node.js](../../04-backend/nodejs/01-interview-nodejs-express.md).
- **Git**.
- **VS Code** với extension ESLint, Tailwind CSS IntelliSense. Theme (ví dụ Dracula), font có ligature (Cascadia Code) và Copilot là sở thích cá nhân.
- Chrome kèm React Developer Tools.

```bash
node -v   # phải >= v20.9
```

## 2. Tạo dự án

```bash
pnpm create next-app@latest my-app --yes
cd my-app
pnpm dev
```

`--yes` dùng cấu hình khuyến nghị. Có thể thay `pnpm` bằng `npm`, `yarn`, `bun`. Mặc định khuyến nghị:

| Lựa chọn | Mặc định |
|---|---|
| TypeScript | Có |
| Linter | ESLint (chọn được Biome hoặc không dùng) |
| React Compiler | Không |
| Tailwind CSS | Có |
| Thư mục `src/` | Không |
| Cache Components | Có |
| `AGENTS.md` (hướng dẫn cho AI coding agent) | Có |

> [!tip] Cài thủ công
> ```bash
> pnpm add next@latest react@latest react-dom@latest
> pnpm add -D typescript @types/react @types/node
> ```
> Rồi tạo `app/layout.tsx` và `app/page.tsx`. Root layout **bắt buộc** có `<html>` và `<body>`.

```tsx
// app/layout.tsx
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  )
}
```

```tsx
// app/page.tsx
export default function Page() {
  return <h1>Xin chào Next.js</h1>
}
```

## 3. Các lệnh

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint"
  }
}
```

| Lệnh | Làm gì |
|---|---|
| `next dev` | Server phát triển, có Fast Refresh. Output ở `.next/dev` |
| `next build` | Build production. Kiểm tra type, **không** chạy lint |
| `next start` | Chạy bản đã build |
| `next typegen` | Sinh type cho route mà không cần build |
| `next build --analyze` | Phân tích bundle (16.5) |
| `next upgrade` | Nâng cấp phiên bản Next.js |

Nâng cấp bằng codemod:

```bash
npx @next/codemod@canary upgrade latest
```

Nếu dự án cũ còn `next lint`:

```bash
npx @next/codemod@canary next-lint-to-eslint-cli .
```

> [!note] Một dự án chỉ chạy một `next dev`
> Next.js khóa thư mục output để tránh hai tiến trình dev hoặc build cùng ghi. Nhờ tách `.next/dev`, `next dev` và `next build` chạy đồng thời được.

## 4. Turbopack

Turbopack là bundler viết bằng Rust và là **mặc định** cho cả `dev` lẫn `build` từ Next.js 16. Next.js 17 dự kiến bỏ hẳn webpack.

```bash
next dev              # Turbopack
next build --webpack  # quay lại webpack (tạm thời)
```

Điều cần biết khi chuyển từ webpack:

- Nếu `next.config` có hàm `webpack()` tùy biến, `next build` bằng Turbopack sẽ **báo lỗi** để bạn không mất cấu hình một cách im lặng. Hãy chuyển sang `turbopack` config hoặc chạy với `--webpack`.
- Cấu hình nằm ở key `turbopack` cấp cao nhất (không còn `experimental.turbo`).
- Webpack plugin không dùng được. Nhiều webpack loader dùng được qua `turbopack.rules`.
- Sass không còn hỗ trợ tiền tố `~` khi import từ `node_modules`.

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      // import file .svg thành React component
      '*.svg': { loaders: ['@svgr/webpack'], as: '*.js' },
    },
  },
}

export default nextConfig
```

## 5. TypeScript và type tự sinh

Next.js sinh type theo cây thư mục khi chạy `dev`, `build` hoặc `typegen`. Ba helper toàn cục, không cần import:

| Helper | Dùng cho |
|---|---|
| `PageProps<'/blog/[slug]'>` | `page.tsx` |
| `LayoutProps<'/dashboard'>` | `layout.tsx` (biết cả named slot) |
| `RouteContext<'/api/users/[id]'>` | tham số thứ hai của Route Handler |

```tsx
// app/blog/[slug]/page.tsx
export default async function Page(props: PageProps<'/blog/[slug]'>) {
  const { slug } = await props.params // string
  return <h1>{slug}</h1>
}
```

Lưu ý: tên route trong helper **không chứa route group**. Layout ở `app/(marketing)/layout.tsx` có type `LayoutProps<'/'>`.

`next-env.d.ts` do Next.js quản lý, đừng sửa tay. Chạy kiểm tra type trong CI:

```bash
next typegen && tsc --noEmit
```

## 6. Cấu trúc thư mục

```text
my-app/
├── app/                  # App Router
│   ├── layout.tsx        # root layout
│   ├── page.tsx          # trang "/"
│   └── globals.css
├── public/               # file tĩnh, truy cập từ "/"
├── next.config.ts        # cấu hình Next.js
├── proxy.ts              # chạy trước request (tùy chọn)
├── instrumentation.ts    # khởi tạo monitoring (tùy chọn)
├── .env.local            # biến môi trường cục bộ, KHÔNG commit
├── next-env.d.ts
├── package.json
└── tsconfig.json
```

Nếu chọn `src/`, thì `app/`, `proxy.ts`, `instrumentation.ts` nằm trong `src/`, còn `public/`, file config và file `.env*` vẫn ở gốc dự án.

`public/logo.png` được truy cập ở `/logo.png`. Đừng đặt file nhạy cảm vào `public/`.

## 7. File đặc biệt trong app

| File | Vai trò |
|---|---|
| `page` | Nội dung riêng của một URL, làm route truy cập được |
| `layout` | Khung bọc dùng chung, giữ state khi chuyển trang con |
| `template` | Giống layout nhưng được mount lại mỗi lần chuyển |
| `loading` | Fallback (Suspense) khi trang đang tải |
| `error` | Error boundary của segment |
| `global-error` | Error boundary của cả root layout |
| `not-found` | UI 404 |
| `default` | Nội dung dự phòng cho parallel route slot |
| `route` | API endpoint (không đi cùng `page` ở cùng segment) |

Các file này lồng nhau theo thứ tự cố định:

```mermaid
flowchart TD
    L["layout"] --> T["template"] --> E["error boundary"] --> S["Suspense (loading)"] --> N["not-found boundary"] --> P["page hoặc layout con"]
```

Hệ quả: `error.tsx` **không** bắt được lỗi của `layout.tsx` cùng segment, vì layout nằm ngoài nó.

File metadata đặt trong `app/`: `favicon.ico`, `icon`, `apple-icon`, `opengraph-image`, `twitter-image`, `sitemap`, `robots`. Xem [Metadata và SEO](12-metadata-and-seo.md).

## 8. Cách tổ chức code

Đặt file thường (component, util) cạnh `page.tsx` là **an toàn**: chúng không thành URL. Hai công cụ để sắp xếp:

- **Private folder** `_folder`: toàn bộ thư mục bị loại khỏi routing. Cần URL bắt đầu bằng `_` thì viết `%5F`.
- **Route group** `(folder)`: gom nhóm mà không thêm vào URL.

```text
app/
├── (shop)/
│   ├── _components/ProductCard.tsx   # không routable
│   ├── layout.tsx
│   └── products/page.tsx             # URL: /products
└── (auth)/
    └── login/page.tsx                # URL: /login
```

Ba kiểu tổ chức phổ biến, chọn một và giữ nhất quán:

| Kiểu | Mô tả | Hợp khi |
|---|---|---|
| Tách khỏi `app/` | `components/`, `lib/` ở gốc, `app/` chỉ chứa route | Dự án nhỏ và vừa |
| Gom trong `app/` | `app/_components`, `app/_lib` | Muốn mọi thứ một chỗ |
| Theo tính năng | `features/cart/`, route chỉ lắp ghép | Dự án lớn, nhiều team |

Path alias mặc định `@/*` trỏ tới gốc dự án:

```ts
import { Button } from '@/components/button'
```

## Lỗi thường gặp

- ❌ Dùng Node 18 rồi build lỗi. ✅ Nâng Node >= 20.9 và ghi vào `engines` hoặc `.nvmrc`.
- ❌ Nghĩ `next build` đã chạy lint. ✅ Thêm bước `lint` riêng trong CI.
- ❌ Tạo thư mục `app/users/` mà không có `page.tsx` rồi thắc mắc 404. ✅ Thêm `page.tsx`.
- ❌ Đặt file `.env` trong `src/`. ✅ Để ở gốc dự án.

## Câu hỏi phỏng vấn

> [!question]- Vì sao đặt component cạnh page mà không bị lộ thành URL?
> App Router chỉ công khai nội dung trả về từ `page` và `route`. File khác trong thư mục không được map thành URL.

> [!question]- Turbopack là gì, khi nào cần quay lại webpack?
> Bundler viết bằng Rust, mặc định từ Next.js 16, tính toán tăng dần nên HMR nhanh. Chỉ dùng `--webpack` khi còn phụ thuộc webpack plugin, và nên xem đó là giải pháp tạm vì webpack sẽ bị gỡ ở Next.js 17.

## Tham khảo

- [Installation](https://nextjs.org/docs/app/getting-started/installation)
- [Project structure](https://nextjs.org/docs/app/getting-started/project-structure)
- [Turbopack](https://nextjs.org/docs/app/api-reference/turbopack)
- [Upgrading to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16)

---

- Trước đó: [Next.js là gì](01-introduction.md)
- Tiếp theo: [Routing](03-routing.md)
