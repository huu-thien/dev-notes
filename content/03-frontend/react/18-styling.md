---
title: "Styling trong React"
status: done
---

# Styling trong React

> [!summary] Tóm tắt 30 giây
> - CSS import thường là **global**: class trùng tên sẽ đè nhau.
> - Cách cô lập: **CSS Modules**, **utility CSS** (Tailwind 4), **CSS-in-JS** (runtime như styled-components, hoặc zero-runtime).
> - `style={{}}` hợp cho giá trị động, không hợp làm cách style chính.
> - Với Server Components, CSS-in-JS runtime cần hỗ trợ riêng; CSS Modules và Tailwind chạy thẳng.

## Mục lục

- [1. CSS thường và vấn đề global](#1-css-thường-và-vấn-đề-global)
- [2. Inline style](#2-inline-style)
- [3. CSS Modules](#3-css-modules)
- [4. Sass](#4-sass)
- [5. clsx](#5-clsx)
- [6. Tailwind và utility CSS](#6-tailwind-và-utility-css)
- [7. CSS-in-JS](#7-css-in-js)
- [8. Stylesheet với React 19](#8-stylesheet-với-react-19)
- [9. So sánh](#9-so-sánh)

## 1. CSS thường và vấn đề global

```js
import './Button.css';   // .button áp cho TOÀN app
```

Giảm xung đột bằng quy ước tên (BEM: `.card__title--active`) hoặc `@scope`, `@layer`. Khi build, CSS được gộp thành file riêng; khi dev được chèn `<style>`. Kiến thức CSS ở [html-css](../html-css/01-html-document-and-semantics.md).

## 2. Inline style

```jsx
<div style={{ width: `${percent}%`, backgroundColor: isOver ? 'crimson' : 'seagreen' }} />
```

Không viết được `:hover`, media query, keyframes. Kết hợp với CSS variable rất gọn:

```jsx
<div className="bar" style={{ '--progress': `${percent}%` }} />
```

```css
.bar::after { content: ''; display: block; width: var(--progress); }
.bar:hover { filter: brightness(1.1); }
```

## 3. CSS Modules

File `*.module.css`: bundler (Vite, webpack) đổi tên class thành duy nhất và trả object map.

```css
/* Button.module.css */
.button { padding: 8px 16px; border-radius: 6px; }
.primary { background: royalblue; color: white; }
.danger { composes: button; background: crimson; }
```

```jsx
import styles from './Button.module.css';

export const Button = () => (
  <button className={`${styles.button} ${styles.primary}`}>Lưu</button>
);
```

- Đặt tên class camelCase để truy cập `styles.primaryButton`.
- Selector thẻ (`button {}`) trong module **vẫn global**; chỉ class và id được cô lập.
- `composes` tái sử dụng class; `:global(.x)` thoát scope.
- Style dùng chung (reset, biến, font): một file global import **một lần** ở `main.tsx` hoặc layout gốc.

## 4. Sass

```bash
npm install -D sass
```

```scss
// Card.module.scss
$radius: 8px;
.card {
  border-radius: $radius;
  &:hover { box-shadow: 0 2px 8px rgb(0 0 0 / 0.15); }
  .title { font-weight: 600; }
}
```

Vite hỗ trợ `.scss` và `.module.scss` sau khi cài. Nesting và biến nay đã có trong CSS thuần, nên chỉ cần Sass khi dùng mixin, hàm, vòng lặp.

## 5. clsx

```jsx
import clsx from 'clsx';

<button className={clsx(styles.button, {
  [styles.active]: isActive,
  [styles.disabled]: disabled,
}, className)} />
```

`clsx` và `classnames` ghép chuỗi class có điều kiện, bỏ qua giá trị falsy. Với Tailwind, thêm `tailwind-merge` để class sau thắng class xung đột trước.

## 6. Tailwind và utility CSS

Bootstrap là thư viện component kèm utility; **Tailwind** là utility-first: ghép class nhỏ ngay trong JSX. Phiên bản 4.x cấu hình bằng CSS.

```bash
npm install tailwindcss @tailwindcss/vite
```

```js
// vite.config.js
import tailwindcss from '@tailwindcss/vite';
export default { plugins: [react(), tailwindcss()] };
```

```css
@import "tailwindcss";
@theme { --color-brand: oklch(62% 0.19 260); }
```

```jsx
<button className="rounded-md bg-brand px-4 py-2 text-white hover:opacity-90 md:px-6 dark:bg-slate-700">
  Lưu
</button>
```

Tên class phải xuất hiện **nguyên vẹn** trong mã nguồn:

```jsx
// ❌ Tailwind không thấy để sinh CSS
<div className={`bg-${color}-500`} />
// ✅
const COLORS = { red: 'bg-red-500', green: 'bg-green-500' };
<div className={COLORS[color]} />
```

Tailwind 3 (cũ) dùng `tailwind.config.js` và `@tailwind base; ...`. **Atomic CSS** là tên chung cho cách làm mỗi class một việc.

## 7. CSS-in-JS

```bash
npm install styled-components   # 6.x
```

```jsx
import styled, { css } from 'styled-components';

const Button = styled.button`
  padding: 8px 16px;
  ${(p) => p.$primary && css`background: royalblue; color: white;`}
`;
const LargeButton = styled(Button)`font-size: 20px;`;   // kế thừa

<LargeButton $primary>Mua</LargeButton>
```

- Style được scope theo component, nhận props, kế thừa được. Prop có tiền tố `$` không bị đẩy xuống DOM.
- Khai báo styled component ở **ngoài** component.
- Loại **runtime** (styled-components, Emotion) tốn CPU tạo style khi chạy và cần cấu hình cho SSR/RSC.
- Loại **zero-runtime** (vanilla-extract, Linaria, Panda CSS, StyleX) sinh CSS lúc build.

## 8. Stylesheet với React 19

```jsx
function Widget() {
  return (
    <>
      <link rel="stylesheet" href="/widget.css" precedence="default" />
      <div className="widget">…</div>
    </>
  );
}
```

Có `precedence`, React đưa vào `<head>`, khử trùng lặp, sắp thứ tự, và **suspend** đến khi CSS tải xong để không nhấp nháy. `useInsertionEffect` dành cho tác giả thư viện CSS-in-JS.

## 9. So sánh

| Cách | Cô lập | Style động | Runtime | RSC | Ghi chú |
|---|---|---|---|---|---|
| CSS thường | ❌ | class | Không | ✅ | Cần quy ước |
| Inline | ✅ | ✅ | Thấp | ✅ | Thiếu pseudo, media |
| CSS Modules | ✅ | class | Không | ✅ | Mặc định tốt |
| Tailwind | ✅ | class | Không | ✅ | Nhanh, nhất quán theo token |
| styled-components | ✅ | props | Có | Cần cấu hình | Phổ biến ở code cũ |
| Zero-runtime | ✅ | variants | Không | ✅ | Cần plugin build |

Thư viện component: shadcn/ui (copy code, dùng Radix/Base UI + Tailwind), MUI, Ant Design, React Aria. Ưu tiên thư viện đã lo accessibility.

## Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `class="x"` | `className="x"` |
| Selector thẻ trong module tưởng đã scope | Dùng class |
| Ghép tên class Tailwind động | Map đầy đủ |
| `styled.div` khai báo trong render | Đưa ra ngoài |

## Câu hỏi phỏng vấn

> [!question]- CSS Modules giải quyết gì?
> Trùng tên class trong global scope, bằng cách đổi tên lúc build.

> [!question]- Nhược điểm CSS-in-JS runtime?
> Tốn CPU khi render, tăng bundle, phức tạp với SSR và Server Components.

## Tham khảo

- [Vite: CSS](https://vite.dev/guide/features#css)
- [CSS Modules](https://github.com/css-modules/css-modules)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [styled-components](https://styled-components.com/docs)

---

- Bài trước: [Routing](17-routing-react-router.md)
- Bài sau: [Testing](19-testing.md)
