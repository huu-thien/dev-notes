---
title: "CSS và HTML hiện đại theo Baseline"
status: done
---

# CSS và HTML hiện đại theo Baseline

> [!summary] Tóm tắt 30 giây
> - **Baseline** cho biết một tính năng đã có trên bộ browser chính (Chrome, Edge, Firefox, Safari, gồm cả mobile) chưa.
> - **Newly**: vừa đủ bộ. **Widely**: đã đủ bộ được 30 tháng. **Limited**: còn thiếu ít nhất một browser.
> - Widely thì dùng thẳng. Newly thì xét người dùng của bạn. Limited thì chỉ progressive enhancement với `@supports`.
> - Bảng dưới tra ngày **22/12/2026** từ dữ liệu web-features (webstatus.dev).

## Mục lục

- [1. Baseline là gì](#1-baseline-là-gì)
- [2. Widely available](#2-widely-available)
- [3. Newly available](#3-newly-available)
- [4. Chưa đủ trình duyệt](#4-chưa-đủ-trình-duyệt)
- [5. Màu sắc hiện đại](#5-màu-sắc-hiện-đại)
- [6. Custom property và hàm mới](#6-custom-property-và-hàm-mới)
- [7. Typography](#7-typography)
- [8. Progressive enhancement](#8-progressive-enhancement)
- [9. Vendor prefix](#9-vendor-prefix)

## 1. Baseline là gì

```mermaid
flowchart LR
    L["Limited availability"] -- "đủ mọi browser lõi" --> N["Baseline Newly"]
    N -- "sau 30 tháng" --> W["Baseline Widely"]
```

"Newly" không có nghĩa mọi người dùng đã cập nhật: iPhone cũ không nâng được iOS sẽ không có. Đối chiếu analytics và `browserslist` của dự án.

## 2. Widely available

| Tính năng | Newly từ | Ghi chú |
|---|---|---|
| Flex `gap`, `aspect-ratio`, logical properties | 2021 | |
| `<dialog>`, `:focus-visible`, `appearance` | 2022 | |
| `@layer` | 03/2022 | |
| Container size queries | 02/2023 | |
| `color-mix()`, `oklab()`/`oklch()` | 05/2023 | |
| `inert` | 04/2023 | |
| Subgrid | 09/2023 | Widely 03/2026 |
| `:user-valid`, `:user-invalid` | 11/2023 | |
| CSS nesting | 12/2023 | Widely 06/2026 |
| `:has()` | 12/2023 | Widely 06/2026 |
| `loading="lazy"` cho ảnh, iframe | 12/2023 | |
| `light-dark()` | 05/2024 | Widely 11/2026 |
| `text-wrap: balance` | 05/2024 | Widely 11/2026 |
| `dvh`/`svh`/`lvh` | 12/2022 | |

## 3. Newly available

| Tính năng | Từ | Dùng để |
|---|---|---|
| `@starting-style`, `transition-behavior` | 08/2024 | Hiệu ứng vào/ra |
| `<details name>` | 09/2024 | Accordion độc quyền |
| Relative color syntax | 09/2024 | Tạo biến thể màu |
| `@property` | 07/2024 | Kiểu cho custom property |
| `popover` | 01/2025 | Lớp nổi |
| `content-visibility` | 09/2025 | Bỏ qua render ngoài màn hình |
| `::details-content` | 09/2025 | Style phần thân details |
| View Transitions (cùng document) | 10/2025 | Chuyển trạng thái |
| Invoker Commands | 12/2025 | `command`/`commandfor` |
| `shape()` cho `clip-path` | 02/2026 | |
| `@scope` | 03/2026 | Giới hạn selector |
| `contrast-color()` | 04/2026 | Chữ đen/trắng theo nền |
| Container style queries | 05/2026 | |
| `field-sizing: content` | 06/2026 | Input tự co giãn |
| `text-box` (trim khoảng trên/dưới chữ) | 08/2026 | Căn chữ chính xác |
| `sibling-index()`, `sibling-count()` | 08/2026 | Stagger không cần biến inline |
| Scroll-driven animations | 10/2026 | |
| Anchor positioning | 12/2026 | Tooltip, menu |
| Cross-document view transitions | 12/2026 | MPA |
| `popover="hint"`, `<dialog closedby>` | 12/2026 | |
| `attr()` có kiểu, `random()` | 12/2026 | |

> [!warning] Rất mới
> Các mục 12/2026 chỉ có trên bản browser phát hành trong vài tuần gần đây. Vẫn cần fallback.

## 4. Chưa đủ trình duyệt

| Tính năng | Có ở (12/2026) | Cách dùng |
|---|---|---|
| Customizable select (`appearance: base-select`) | Chrome, Edge, Safari | Enhancement |
| `text-wrap: pretty` | Chrome, Edge, Safari | Enhancement vô hại |
| `if()`, `@function` | Chrome, Edge, Safari 27.x | Chưa dựa vào |
| `@mixin` | Chưa browser nào | Dùng SCSS |
| `interpolate-size`, `calc-size()` | Chromium | Enhancement |
| `display: grid-lanes` | Safari | Fallback grid |
| Scroll-state container queries | Chromium | Enhancement |
| `reading-flow` | Chromium | Không dựa vào |
| `interestfor` (interest invokers) | Chromium | |
| `corner-shape` | Chrome, Edge, Safari | Enhancement |
| `::scroll-marker`, `::scroll-button` (carousel CSS) | Chromium | |
| `accent-color` | Hỗ trợ chưa hoàn chỉnh theo web-features | Enhancement vô hại |

## 5. Màu sắc hiện đại

```css
:root {
  color-scheme: light dark;
  --brand: oklch(55% .2 260);
  --brand-hover: oklch(from var(--brand) calc(l - .08) c h);   /* relative color */
  --brand-soft: color-mix(in oklab, var(--brand) 15%, white);
  --bg: light-dark(white, #111);
  --fg: light-dark(#111, #eee);
}
body { background: var(--bg); color: var(--fg); }
.btn { background: var(--brand); color: contrast-color(var(--brand)); }
```

| Không gian | Đặc điểm |
|---|---|
| `rgb`, hex | Quen thuộc, sRGB |
| `hsl` | Dễ chỉnh tay nhưng độ sáng **không đều** theo cảm nhận |
| `oklch` | L đều theo mắt, chroma, hue. Tạo palette nhất quán, dải màu P3 |

`light-dark()` chỉ có tác dụng khi `color-scheme` được khai báo. Cho phép người dùng ép theme:

```css
[data-theme="dark"] { color-scheme: dark; }
[data-theme="light"] { color-scheme: light; }
```

## 6. Custom property và hàm mới

```css
.card { --space: 1rem; padding: var(--space); gap: var(--gap, .5rem); }
```

| Custom property | Biến SCSS |
|---|---|
| Tồn tại lúc chạy, kế thừa theo DOM | Biến mất sau khi compile |
| Đổi được bằng JS, media query | Không |
| Không dùng được trong điều kiện `@media` | Dùng được |

```js
element.style.setProperty('--space', '2rem');
getComputedStyle(element).getPropertyValue('--space');
```

```css
/* stagger (Newly 08/2026) */
li { animation: fade .3s both; animation-delay: calc((sibling-index() - 1) * 50ms); }

/* attr() có kiểu (Newly 12/2026) */
.bar { width: attr(data-pct type(<percentage>), 0%); }

/* if() (Limited) */
.badge { color: if(style(--tone: danger): crimson; else: inherit); }
```

## 7. Typography

```css
h1, h2 { text-wrap: balance; }            /* chia dòng đều, chỉ cho khối ngắn */
p { text-wrap: pretty; }                  /* tránh dòng cuối một chữ */
body { line-height: 1.6; font-size-adjust: from-font; }
.label { text-box: trim-both cap alphabetic; }  /* cắt khoảng thừa trên/dưới */
.num { font-variant-numeric: tabular-nums; }
```

Tiếng Việt có dấu chồng, tránh `line-height` quá thấp ở heading.

## 8. Progressive enhancement

```css
.layout { display: block; }

@supports (display: grid-lanes) { .layout { display: grid-lanes; } }
@supports selector(:has(a)) { … }
@supports not (anchor-name: --a) { … }
```

```js
CSS.supports('field-sizing', 'content');
'popover' in HTMLElement.prototype;
'startViewTransition' in document;
```

Browser bỏ qua declaration không hiểu, nên khai báo hai lần là fallback tự nhiên:

```css
.full { height: 100vh; height: 100dvh; }
```

## 9. Vendor prefix

Prefix được browser dùng để thử nghiệm tính năng chưa chuẩn hoá.

| Prefix | Engine |
|---|---|
| `-webkit-` | Chrome, Safari, Edge, Opera (và Firefox cũng nhận nhiều alias) |
| `-moz-` | Firefox |
| `-ms-` | IE, Edge cũ |
| `-o-` | Opera cũ (Presto) |

```css
/* ❌ lỗi thời: border-radius không cần prefix từ hơn mười năm */
.x { -webkit-border-radius: 5px; -moz-border-radius: 5px; border-radius: 5px; }
```

- Browser hiện nay dùng **flag** thay vì prefix cho tính năng mới.
- Đừng viết tay: dùng Autoprefixer hoặc Lightning CSS theo `browserslist` (Tailwind 4 tự xử lý).
- Còn gặp thật: `-webkit-line-clamp`, `-webkit-backdrop-filter` (Safari trước 18), `::-webkit-scrollbar`.
- Property chuẩn viết **sau** bản prefix.

Tra cứu: [Can I use](https://caniuse.com/), [webstatus.dev](https://webstatus.dev/), khung Baseline ở đầu trang MDN.

## Câu hỏi phỏng vấn

> [!question]- Làm sao quyết định dùng một tính năng CSS mới?
> Xem Baseline, đối chiếu người dùng thật, xác định hỏng thì mất gì. Trang trí: dùng với `@supports`. Chức năng cốt lõi: cần Widely hoặc polyfill.

> [!question]- Vendor prefix là gì?
> Tiền tố cho bản cài đặt thử nghiệm của từng engine. Nay ít cần, để công cụ build thêm.

## Tham khảo

- [web.dev: Baseline](https://web.dev/baseline)
- [Web Platform Status](https://webstatus.dev/)
- [MDN: CSS reference](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference)

---

[← Animation](10-transitions-animations-view-transitions.md) · [Kiến trúc CSS →](12-css-architecture.md)
