---
title: "Kiến trúc CSS: BEM, SCSS, CSS Modules, Tailwind"
status: done
---

# Kiến trúc CSS: BEM, SCSS, CSS Modules, Tailwind

> [!summary] Tóm tắt 30 giây
> - Vấn đề gốc: CSS **global**, dễ đụng tên, leo thang specificity, không biết dòng nào còn dùng.
> - **BEM** giải bằng quy ước tên, **CSS Modules** bằng công cụ, **Tailwind** bằng utility, `@layer`/`@scope` bằng chính CSS.
> - Phiên bản áp dụng (22/12/2026): Tailwind CSS **4.3.5**, Dart Sass **2.3.0**.

## Mục lục

- [1. Vấn đề cần giải](#1-vấn-đề-cần-giải)
- [2. BEM](#2-bem)
- [3. SCSS (Dart Sass 2)](#3-scss-dart-sass-2)
- [4. CSS Modules](#4-css-modules)
- [5. Tailwind CSS 4](#5-tailwind-css-4)
- [6. CSS-in-JS](#6-css-in-js)
- [7. So sánh và chọn](#7-so-sánh-và-chọn)

## 1. Vấn đề cần giải

| Vấn đề | Triệu chứng |
|---|---|
| Namespace toàn cục | `.title` của hai team đè nhau |
| Specificity leo thang | `!important` khắp nơi |
| Phụ thuộc thứ tự file | Đổi thứ tự import là vỡ |
| Dead code | Không dám xoá |
| Giá trị rải rác | 17 sắc xám |

Nền chung nên có dù chọn gì: design token bằng custom property, `@layer`, selector phẳng.

## 2. BEM

**B**lock **E**lement **M**odifier: quy ước đặt tên class.

| Thành phần | Nghĩa | Cú pháp |
|---|---|---|
| Block | Khối độc lập, tự đứng được | `.card` |
| Element | Phần thuộc block, không tồn tại riêng | `.card__title` (hai gạch dưới) |
| Modifier | Biến thể hoặc trạng thái | `.card--featured`, `.card__title--small` (hai gạch ngang) |

```html
<article class="card card--featured">
  <h3 class="card__title">Tiêu đề</h3>
  <button class="card__button card__button--disabled" disabled>Mua</button>
</article>
```

```css
.card { padding: 1rem; }
.card--featured { border: 2px solid gold; }
.card__title { margin: 0; }
.card__button--disabled { opacity: .5; }
```

- Modifier đi **kèm** class gốc, không thay thế.
- Không lồng element: `.card__header__title` ❌, viết `.card__title`.
- Quy ước modifier chuẩn là `--` (có biến thể `_modifier` kiểu Yandex), không dùng `__` vì đó là element.

| Ưu | Nhược |
|---|---|
| Cấu trúc đọc được từ tên class | Tên dài |
| Specificity thấp, đồng đều `(0,1,0)` | HTML nhiều class |
| Ít đụng tên, dễ tìm kiếm | Dựa vào kỷ luật, không có công cụ ép |
| Không cần build | Thừa với dự án nhỏ. Ít giá trị khi đã dùng CSS Modules hoặc CSS-in-JS |

## 3. SCSS (Dart Sass 2)

SCSS là superset cú pháp của CSS, **compile thành CSS** trước khi chạy. Chỉ dùng **Dart Sass** (package `sass`). `node-sass` và LibSass đã hết vòng đời.

### Module: @use và @forward

```scss
// abstracts/_tokens.scss
$primary: #3498db;
$breakpoint-md: 48rem;
```

```scss
// main.scss
@use "sass:math";
@use "abstracts/tokens" as t;

body { background: t.$primary; }
.half { width: math.div(100%, 2); }
```

File bắt đầu bằng `_` là **partial**, không compile riêng. `@forward` dùng để gom nhiều module thành một entry.

> [!warning] Cách cũ và migration
> - `@import "variables";` **deprecated** từ Dart Sass 1.80, sẽ bị gỡ ở 3.0. Dùng `@use`/`@forward`, công cụ `sass-migrator module` chuyển giúp.
> - **Dart Sass 2.0** (12/2026) đã bỏ: `/` làm phép chia (dùng `math.div()` hoặc `calc()`), hàm màu global `lighten()`, `darken()`, `alpha()`, `red()`… (dùng `color.adjust()`, `color.scale()`, `color.channel()`), legacy JS API, và báo lỗi với combinator thừa (`a > > b`).

```scss
// ❌ Cũ
.a { width: 100% / 3; color: darken($primary, 10%); }
// ✅
@use "sass:color";
@use "sass:math";
.a { width: math.div(100%, 3); color: color.adjust($primary, $lightness: -10%); }
```

### Tính năng

```scss
// Nesting và nối tên (CSS native không nối được)
.nav {
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: inline-block; }
  a  { text-decoration: none; &:hover { text-decoration: underline; } }
  &__logo { height: 2rem; }
}

// Mixin: tái sử dụng khối khai báo, có tham số và @content
@use "sass:map";
$bp: (md: 48rem, lg: 64rem);
@mixin up($name) {
  @media (width >= map.get($bp, $name)) { @content; }
}
.grid { @include up(md) { display: grid; } }

// Function: trả về giá trị
@function total-width($width, $padding) { @return $width + $padding * 2; }
.box { width: total-width(200px, 20px); }   // 240px

// Extend và placeholder: gộp selector
%message { border: 1px solid #ccc; padding: 10px; color: #333; }
.success { @extend %message; border-color: green; }
.error   { @extend %message; border-color: red; }

// Điều khiển luồng
@each $name, $color in (info: blue, warn: orange) {
  .alert--#{$name} { border-color: $color; }
}
@for $i from 1 through 4 { .mt-#{$i} { margin-top: #{$i * .25}rem; } }
// cũng có @if / @else if / @else và @while
```

Toán tử: `$a + $b` với đơn vị **tương thích**. `100% - 20px` Sass không tính được lúc build: viết `calc(100% - 20px)`.

| `@mixin` | `@extend` |
|---|---|
| Copy declaration vào từng chỗ | Gộp selector lại với nhau |
| Có tham số | Không |
| Dùng được trong `@media` | Hạn chế |
| Nén gzip tốt, dễ đoán | Selector có thể phình khó lường |

Ngày nay CSS đã có biến, nesting, `color-mix()`. SCSS còn đáng giá ở mixin, vòng lặp, module lúc build.

## 4. CSS Modules

Công cụ build (Vite, Next.js, webpack) biến class thành tên duy nhất theo file.

```css
/* Button.module.css */
.button { padding: .5rem 1rem; }
.primary { composes: button; background: navy; color: white; }
:global(.dark) .primary { background: #334; }
```

```tsx
import styles from './Button.module.css';

export function Button({ children }: { children: React.ReactNode }) {
  return <button className={styles.primary}>{children}</button>;
}
```

Ưu: scope cục bộ, CSS thuần, không runtime, dùng được với React Server Components, xoá component là xoá CSS. Nhược: chia sẻ style và biến thể động phải tự tổ chức, TypeScript cần khai báo kiểu để autocomplete.

> [!note]
> "CSS Modules" ở đây là quy ước của bundler, khác với "CSS module scripts" (`import sheet from "./a.css" with { type: "css" }`) của web platform, chưa đủ browser.

## 5. Tailwind CSS 4

Utility-first: ghép class nhỏ ngay trong markup. v4 cấu hình bằng CSS và yêu cầu **Safari 16.4+, Chrome 111+, Firefox 128+** (cần hỗ trợ cũ hơn thì ở lại v3.4).

```ts
// vite.config.ts (Vite 8)
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({ plugins: [tailwindcss()] });
```

Next.js dùng PostCSS plugin `@tailwindcss/postcss`.

```css
/* app.css */
@import "tailwindcss";

@theme {
  --color-brand-500: oklch(62% .19 260);   /* sinh bg-brand-500, text-brand-500… */
  --font-display: "Satoshi", sans-serif;
  --breakpoint-3xl: 120rem;
}

@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@utility content-auto { content-visibility: auto; }

@layer components {
  .prose-note { border-inline-start: 4px solid var(--color-brand-500); }
}
```

```html
<button class="rounded-md bg-brand-500 px-4 py-2 text-white hover:bg-brand-500/90
               focus-visible:outline-2 disabled:opacity-50 md:text-lg dark:bg-slate-700">
  Lưu
</button>

<div class="@container">
  <div class="grid gap-4 @md:grid-cols-2">…</div>
</div>
```

- Theme token trở thành CSS variable thật.
- Tự dò file nguồn, không cần mảng `content`. Thêm nguồn bằng `@source`, safelist bằng `@source inline()`.
- **Đừng ghép tên class bằng chuỗi**: scanner đọc text nguyên văn.

```tsx
// ❌ không sinh CSS
<div className={`bg-${color}-500`} />
// ✅
const bg = { red: 'bg-red-500', blue: 'bg-blue-500' } as const;
<div className={bg[color]} />
```

- 4.3 thêm utility cho scrollbar, zoom, tab-size, thêm logical utility.

### Migration v3 → v4

Chạy `npx @tailwindcss/upgrade` (Node 20+) trên branch riêng rồi đọc diff.

| v3 | v4 |
|---|---|
| `@tailwind base/components/utilities` | `@import "tailwindcss"` |
| `tailwind.config.js` tự nhận | `@theme`, hoặc khai báo `@config` |
| `shadow-sm` / `shadow` | `shadow-xs` / `shadow-sm` (tương tự `rounded`, `blur`) |
| `outline-none` | `outline-hidden` |
| `ring` (3px) | `ring-3` (`ring` nay 1px) |
| `bg-opacity-50` | `bg-black/50` |
| `flex-shrink-0` | `shrink-0` |
| `!bg-red-500` | `bg-red-500!` |
| `bg-[--c]` | `bg-(--c)` |
| `hover:` luôn áp | chỉ khi thiết bị có hover |
| Border mặc định gray-200 | `currentColor` |
| Dùng kèm Sass/Less | Không hỗ trợ |

`@apply` trong CSS Module cần `@reference "../app.css";`.

## 6. CSS-in-JS

| Loại | Ví dụ | Lưu ý |
|---|---|---|
| Runtime | styled-components, Emotion | Sinh CSS lúc render, tốn CPU, cần `'use client'` và cấu hình SSR registry trong App Router |
| Zero-runtime | vanilla-extract, Panda CSS, Linaria, StyleX | Extract CSS lúc build |

```tsx
import styled from 'styled-components';

const Button = styled.button`
  background: #0070f3;
  color: white;
  padding: 10px 20px;
  border-radius: 5px;
  &:hover { background: #005bb5; }
`;
```

Codebase cũ giữ được, dự án mới ưu tiên CSS Modules, Tailwind hoặc zero-runtime.

## 7. So sánh và chọn

| | BEM + SCSS | CSS Modules | Tailwind | Runtime CSS-in-JS |
|---|---|---|---|---|
| Chống đụng tên | Quy ước | Tự động | Không cần đặt tên | Tự động |
| Runtime cost | Không | Không | Không | Có |
| Dead CSS | Khó | Theo component | Chỉ sinh class dùng | Theo component |
| Style theo props | Modifier | Class / CSS var | Map class | Rất tiện |
| Hợp | Site server-render, legacy | App component, muốn CSS thuần | Team muốn design system nhanh | Codebase sẵn có |

## Lỗi thường gặp

- ❌ Trộn ba hệ thống không có thứ tự layer.
- ❌ SCSS nest 5 cấp: selector dài, specificity cao. ✅ Tối đa 2-3 cấp.
- ❌ `@apply` mọi thứ để "làm gọn HTML": mất lợi ích utility. ✅ Tách component.
- ❌ Ghép class Tailwind động.

## Câu hỏi phỏng vấn

> [!question]- BEM ưu nhược điểm, vì sao dùng?
> Ưu: cấu trúc rõ, tái sử dụng, ít đụng tên, dễ đọc cho team lớn. Nhược: tên dài, nhiều class, dựa vào kỷ luật, thừa với dự án nhỏ hoặc khi đã có scope tự động.

> [!question]- SCSS có gì hơn CSS?
> Variables, nesting, partials/module, mixin, function, extend, toán tử, @if/@for/@each/@while. Một phần đã có trong CSS native.

> [!question]- Tailwind v4 khác v3?
> Config trong CSS (`@theme`), một dòng import, engine mới, dựa trên cascade layer và `color-mix()`, yêu cầu browser mới hơn.

## Tham khảo

- [BEM: getbem.com](https://getbem.com/)
- [Sass documentation](https://sass-lang.com/documentation/) và [breaking changes](https://sass-lang.com/documentation/breaking-changes/)
- [CSS Modules](https://github.com/css-modules/css-modules)
- [Tailwind CSS docs](https://tailwindcss.com/docs) và [upgrade guide](https://tailwindcss.com/docs/upgrade-guide)

---

[← Baseline](11-modern-css-and-html-baseline.md) · [Câu hỏi phỏng vấn →](13-interview-questions.md)
