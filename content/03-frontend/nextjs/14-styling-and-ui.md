---
title: "CSS, UI library và dark mode"
status: done
---

# CSS, UI library và dark mode

> [!summary] Tóm tắt 30 giây
> - Lựa chọn mặc định: **Tailwind CSS v4** cho phần lớn style, **CSS Modules** cho style riêng phức tạp, file global cho reset và biến.
> - CSS-in-JS runtime cần cấu hình registry và chỉ dùng trong Client Component.
> - UI library: loại **styled sẵn** (MUI, Ant Design), loại **headless** (Base UI, Radix), và **shadcn/ui** (copy code vào dự án).
> - Dark mode không nhấp nháy: script nhỏ trong `<head>` đặt theme trước khi vẽ, kèm `suppressHydrationWarning`.

## Mục lục

- [1. Global CSS](#1-global-css)
- [2. Tailwind CSS v4](#2-tailwind-css-v4)
- [3. CSS Modules](#3-css-modules)
- [4. Class có điều kiện](#4-class-có-điều-kiện)
- [5. Sass và CSS-in-JS](#5-sass-và-css-in-js)
- [6. Thứ tự CSS](#6-thứ-tự-css)
- [7. UI library](#7-ui-library)
- [8. shadcn/ui](#8-shadcnui)
- [9. Dark mode](#9-dark-mode)

## 1. Global CSS

```css
/* app/globals.css */
@import 'tailwindcss';

:root {
  --background: #ffffff;
  --foreground: #111111;
}

body {
  background: var(--background);
  color: var(--foreground);
}
```

Import **một lần** trong root layout: `import './globals.css'`. Dùng cho reset, biến CSS, style thẻ cơ bản (`html`, `body`, heading). Lưu ý: global CSS không bị gỡ khi điều hướng client, nên đừng đặt style riêng của một trang vào đây hoặc vào file global khác import từ trang.

## 2. Tailwind CSS v4

v4 cấu hình **trong CSS**, không cần `tailwind.config.js`:

```css
@import 'tailwindcss';

@theme {
  --color-brand: oklch(0.55 0.2 260);
}

@layer components {
  .card {
    @apply rounded-lg border p-4;
  }
}
```

`bg-brand`, `text-brand` có ngay. `@layer` giữ độ ưu tiên rõ ràng: utility thắng `components`, `components` thắng `base`.

Cách nối vào build: dự án mới dùng Turbopack với loader `@tailwindcss/turbopack`, còn webpack/Rspack dùng plugin PostCSS `@tailwindcss/postcss`. `create-next-app` cấu hình sẵn, đừng tự đổi nếu không cần.

## 3. CSS Modules

Class được scope theo file, không đụng nhau. Có sẵn, không cần cài.

```css
/* components/price.module.css */
.price {
  font-variant-numeric: tabular-nums;
}
.sale {
  color: crimson;
}
```

```tsx
import styles from './price.module.css'

export function Price({ value, sale }: { value: number; sale?: boolean }) {
  return (
    <span className={sale ? `${styles.price} ${styles.sale}` : styles.price}>
      {value.toLocaleString('vi-VN')} ₫
    </span>
  )
}
```

Hợp để viết selector phức tạp mà utility không tiện, hoặc override class của thư viện bằng `:global`:

```css
.wrapper :global(.third-party-title) {
  font-size: 1rem;
}
```

## 4. Class có điều kiện

```tsx
import clsx from 'clsx'

export function Button({ active, disabled }: { active?: boolean; disabled?: boolean }) {
  return (
    <button className={clsx('rounded px-3 py-1', active && 'bg-blue-600 text-white', {
      'opacity-50': disabled,
    })}>
      OK
    </button>
  )
}
```

Với Tailwind, khi class có thể xung đột (`p-2` và `p-4`), dùng thêm `tailwind-merge`. shadcn gói sẵn thành hàm `cn()`.

## 5. Sass và CSS-in-JS

Sass: `pnpm add -D sass`, dùng được `.scss` và `.module.scss`. Với Turbopack, không còn cú pháp `~` khi import từ `node_modules`.

CSS-in-JS:

| Loại | Ví dụ | Lưu ý |
|---|---|---|
| Runtime | styled-components, Emotion | Cần registry dùng `useServerInsertedHTML`, chỉ dùng trong Client Component, thêm chi phí runtime |
| Có sẵn | styled-jsx | Cần registry khi dùng App Router |
| Zero-runtime | vanilla-extract, CSS Modules, Tailwind | Hợp với Server Components |

Dự án mới không có ràng buộc thì Tailwind kết hợp CSS Modules là đủ.

## 6. Thứ tự CSS

Thứ tự trong bundle theo **thứ tự import**. Muốn ổn định:

- Import global CSS ở root layout.
- Import CSS Module trong component dùng nó.
- Đừng để hai file import lẫn nhau theo thứ tự khác nhau giữa các trang.
- Kiểm tra bằng `next build` và `next start`, vì thứ tự ở dev có thể khác production.

## 7. UI library

| Loại | Ví dụ | Ưu | Nhược | Hợp khi |
|---|---|---|---|---|
| Styled sẵn | MUI, Ant Design, PrimeReact | Nhiều component, làm nhanh | Đổi diện mạo khó, bundle lớn | Admin, không có thiết kế riêng |
| Headless (unstyled) | Base UI, Radix UI, React Aria | Accessibility tốt, tự do thiết kế | Phải tự viết style | Thiết kế riêng |
| Copy vào dự án | shadcn/ui | Sở hữu code, sửa thoải mái | Tự cập nhật, tự bảo trì | Phần lớn dự án Tailwind |

PrimeReact có chế độ unstyled nhưng mặc định là styled.

Thư viện dùng state hoặc context thì component nằm ở client. Phần lớn đã có `'use client'` sẵn, không thì bọc lại (xem [Server và Client](05-server-and-client-components.md#7-context-và-thư-viện-bên-thứ-ba)). Import đúng component cần dùng để bundle nhỏ.

## 8. shadcn/ui

Không phải thư viện cài từ npm để import, mà là CLI **sao chép code component** vào dự án. Nhờ đó vừa có giao diện đẹp sẵn, vừa sửa được tận gốc.

```bash
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest add button dialog
```

```tsx
import { Button } from '@/components/ui/button'

export default function Page() {
  return <Button variant="outline">Lưu</Button>
}
```

> [!note] Thay đổi gần đây (shadcn 4.x)
> Từ 07/2026, `shadcn init` chọn **Base UI** làm mặc định. Radix vẫn được hỗ trợ, chọn bằng tùy chọn `--base`. Dự án cũ dùng Radix không bị ảnh hưởng. Tra [changelog](https://ui.shadcn.com/docs/changelog) trước khi làm, vì công cụ này đổi nhanh.

Theme chỉnh qua biến CSS trong `globals.css` ([theming](https://ui.shadcn.com/docs/theming)).

## 9. Dark mode

Vấn đề: server không biết người dùng chọn theme gì (lưu ở `localStorage`), nên HTML ra theme sáng rồi JS mới đổi sang tối, gây **nhấp nháy**.

```mermaid
sequenceDiagram
    participant S as Server
    participant B as Trình duyệt
    S-->>B: HTML mặc định (sáng)
    B->>B: Script trong head đọc localStorage, thêm class dark
    B->>B: Vẽ lần đầu (đã đúng theme)
    B->>B: React hydrate
```

### Tự viết

```tsx
// app/layout.tsx
import './globals.css'

const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
```

```css
/* Tailwind v4: biến thể dark theo class */
@custom-variant dark (&:where(.dark, .dark *));
```

```tsx
'use client'
export function ThemeToggle() {
  return (
    <button
      onClick={() => {
        const dark = document.documentElement.classList.toggle('dark')
        localStorage.setItem('theme', dark ? 'dark' : 'light')
      }}
    >
      Đổi giao diện
    </button>
  )
}
```

`suppressHydrationWarning` chỉ bỏ qua khác biệt thuộc tính của thẻ `<html>`, vì script đã sửa class trước khi React chạy. Nếu dùng CSP nghiêm ngặt, script inline cần nonce hoặc hash.

### Dùng next-themes

`next-themes` (0.4.x) làm sẵn phần trên:

```tsx
// app/providers.tsx
'use client'
import { ThemeProvider } from 'next-themes'

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
    </ThemeProvider>
  )
}
```

Bọc trong root layout và giữ `suppressHydrationWarning` trên `<html>`. Giá trị `theme` chỉ biết ở client: component hiển thị nó phải chờ mount, nếu không sẽ hydration mismatch.

Đọc theme từ cookie bằng `cookies()` trong root layout cũng được, nhưng làm **cả app** mất prerender tĩnh, nên script inline thường tốt hơn.

## Câu hỏi phỏng vấn

> [!question]- CSS Modules giải quyết gì?
> Xung đột tên class toàn cục: tên được băm theo file.

> [!question]- Vì sao CSS-in-JS runtime khó dùng với Server Components?
> Nó cần JavaScript chạy để sinh style, còn Server Components không chạy ở client. Phải dùng registry và Client Component.

> [!question]- Làm dark mode không nhấp nháy?
> Áp class trên `<html>` bằng script đồng bộ trong `<head>`, trước lần vẽ đầu tiên.

## Tham khảo

- [CSS](https://nextjs.org/docs/app/getting-started/css)
- [CSS-in-JS](https://nextjs.org/docs/app/guides/css-in-js)
- [Preventing flash before hydration](https://nextjs.org/docs/app/guides/preventing-flash-before-hydration)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [shadcn/ui](https://ui.shadcn.com/docs)

---

- Trước đó: [Ảnh và font](13-images-and-fonts.md)
- Tiếp theo: [Biến môi trường và cấu hình](15-environment-variables-and-config.md)
