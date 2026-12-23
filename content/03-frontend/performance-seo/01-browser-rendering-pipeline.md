---
title: "Browser rendering pipeline"
status: done
---

# Browser rendering pipeline

> [!summary] Tóm tắt 30 giây
> - HTML → **DOM**, CSS → **CSSOM** → **style** → **layout** → **paint** → **composite**.
> - CSS **chặn render**, script thường **chặn parser**.
> - Đổi geometry phải layout lại, đổi màu chỉ paint, đổi `transform`/`opacity` thường chỉ composite.
> - Đọc layout ngay sau khi ghi DOM gây **forced synchronous layout**.

## Mục lục

- [1. Từ URL tới pixel](#1-từ-url-tới-pixel)
- [2. Critical rendering path](#2-critical-rendering-path)
- [3. Style, layout, paint, composite](#3-style-layout-paint-composite)
- [4. Reflow và repaint](#4-reflow-và-repaint)
- [5. Layout thrashing](#5-layout-thrashing)
- [6. Layer và compositor](#6-layer-và-compositor)
- [7. Một frame có gì](#7-một-frame-có-gì)

## 1. Từ URL tới pixel

```mermaid
sequenceDiagram
    participant B as Browser
    participant D as DNS
    participant S as Server hoặc CDN
    B->>D: phân giải tên miền
    D-->>B: địa chỉ IP
    B->>S: TCP và TLS (HTTP/3 dùng QUIC)
    B->>S: GET HTML
    S-->>B: byte đầu tiên (TTFB)
    B->>S: GET CSS, JS, font, ảnh
    B->>B: render
```

Mỗi bước là một chỗ tối ưu: redirect, DNS, kết nối, thời gian server, kích thước tài nguyên.

## 2. Critical rendering path

```mermaid
flowchart LR
    H["HTML"] --> DOM
    C["CSS"] --> CSSOM
    DOM --> RT["Style: render tree"]
    CSSOM --> RT
    RT --> L["Layout"]
    L --> P["Paint"]
    P --> CO["Composite"]
```

| Tài nguyên | Chặn gì | Vì sao | Giảm chặn |
|---|---|---|---|
| CSS trong `<head>` | Render | Không muốn hiện trang chưa style (FOUC) | Nhỏ lại, tách theo `media`, inline phần critical |
| `<script src>` thường | Parser | Script có thể `document.write` hoặc sửa DOM | `defer`, `type="module"`, `async` |
| Script sau CSS | Chạy phải chờ CSS | Script có thể đọc computed style | Đặt đúng thứ tự, `defer` |
| Font | Chữ dùng font đó | Chờ tải hoặc fallback | `font-display` |
| Ảnh | Không chặn | | |

`<link rel="stylesheet" media="print">` vẫn được tải nhưng không chặn render trên màn hình.

**Render tree** chỉ gồm thứ được vẽ: `display: none` không có trong đó, `visibility: hidden` vẫn có (chiếm chỗ), `::before` có dù không nằm trong DOM.

## 3. Style, layout, paint, composite

| Bước | Làm gì | Chi phí tăng theo |
|---|---|---|
| **Style** | Khớp selector, cascade, tính computed style | Số phần tử × độ phức tạp selector |
| **Layout** (reflow) | Tính vị trí, kích thước | Số hộp bị ảnh hưởng |
| **Paint** (raster) | Vẽ pixel: chữ, màu, bóng | Diện tích, hiệu ứng như blur |
| **Composite** | Ghép layer theo thứ tự, áp transform/opacity | Số layer |

```mermaid
flowchart LR
    A["đổi width"] --> S["Style"] --> L["Layout"] --> P["Paint"] --> C["Composite"]
    B["đổi color"] --> S2["Style"] --> P2["Paint"] --> C2["Composite"]
    D["đổi transform"] --> S3["Style"] --> C3["Composite"]
```

## 4. Reflow và repaint

| Thay đổi | Kích hoạt |
|---|---|
| Kích thước, margin, padding, font, nội dung chữ, thêm/xoá node, resize | Reflow + repaint |
| `color`, `background`, `visibility`, `box-shadow` | Repaint |
| `transform`, `opacity` (khi animate) | Composite |

```css
/* ❌ layout mỗi frame */
.move { transition: left .3s; position: relative; }
.move.go { left: 200px; }
/* ✅ */
.move { transition: translate .3s; }
.move.go { translate: 200px; }
```

Giới hạn phạm vi ảnh hưởng:

```css
.widget { contain: layout paint; }   /* thay đổi bên trong không lan ra */
.section {
  content-visibility: auto;              /* bỏ qua layout/paint khi ngoài màn hình */
  contain-intrinsic-size: auto 600px;    /* chiều cao ước lượng để thanh cuộn ổn định */
}
```

`content-visibility` là Baseline Newly (09/2025). Nội dung vẫn tìm được bằng Ctrl+F và vẫn trong accessibility tree.

## 5. Layout thrashing

Browser gom thay đổi style và tính một lần trước khi vẽ. Nhưng nếu bạn **đọc** giá trị phụ thuộc layout khi đang có thay đổi chờ, nó phải tính ngay.

Các lệnh đọc ép layout: `offsetWidth/Height/Top`, `clientWidth`, `scrollTop`, `getBoundingClientRect()`, `getComputedStyle()` (với giá trị phụ thuộc layout), `innerText`, `focus()`.

```js
// ❌ ghi, đọc, ghi, đọc: N lần layout
for (const el of items) {
  el.style.width = container.offsetWidth / 2 + 'px';
}

// ✅ đọc một lần, rồi ghi
const half = container.offsetWidth / 2;
for (const el of items) {
  el.style.width = `${half}px`;
}

// ✅ tốt nhất: để CSS làm
// .item { width: 50%; }
```

Theo dõi kích thước hoặc vị trí không cần đọc liên tục: `ResizeObserver`, `IntersectionObserver`.

## 6. Layer và compositor

**Compositor thread** tách khỏi main thread: nhờ vậy cuộn và animation `transform`/`opacity` vẫn mượt khi JS đang bận. Browser tự tạo layer cho phần tử đang animate transform, `position: fixed`, video, canvas…

```css
.drawer { will-change: transform; }  /* gợi ý tạo layer trước */
.old-hack { transform: translateZ(0); } /* mẹo cũ ép layer */
```

| Lợi | Giá |
|---|---|
| Không repaint khi di chuyển | Mỗi layer tốn bộ nhớ GPU ≈ rộng × cao × 4 byte × DPR² |

Chỉ đặt `will-change` khi đo thấy giật, bỏ khi xong. `* { will-change: transform }` làm mọi thứ tệ hơn.

## 7. Một frame có gì

Màn 60Hz: khoảng 16.7ms mỗi frame, 120Hz: 8.3ms. Browser còn việc riêng nên JS của bạn chỉ nên dùng một phần.

```mermaid
flowchart LR
    I["Xử lý input"] --> T["Task và microtask"]
    T --> R["requestAnimationFrame"]
    R --> S["Style"]
    S --> L["Layout"]
    L --> P["Paint"]
    P --> C["Composite"]
```

```js
// ✅ animation theo nhịp màn hình, dùng timestamp để độc lập tần số quét
let start;
function step(t) {
  start ??= t;
  const x = Math.min((t - start) / 2, 300);
  box.style.translate = `${x}px 0`;
  if (x < 300) requestAnimationFrame(step);
}
requestAnimationFrame(step);
```

Thứ tự task, microtask, render: [Event loop](../../02-languages/javascript/20-event-loop.md).

## Lỗi thường gặp

- ❌ Dùng `setInterval(…, 16)` cho animation. ✅ `requestAnimationFrame`.
- ❌ Chèn 1000 node từng cái kèm đọc layout. ✅ `DocumentFragment` hoặc gộp chuỗi một lần.
- ❌ CSS `@import` nối tiếp: tải tuần tự. ✅ `<link>` song song hoặc bundle.

## Câu hỏi phỏng vấn

> [!question]- Reflow khác repaint?
> Reflow tính lại hình học, tốn hơn và kéo theo repaint. Repaint chỉ vẽ lại pixel.

> [!question]- Vì sao CSS chặn render còn ảnh thì không?
> Thiếu CSS thì trang hiện sai hoàn toàn rồi nhảy. Ảnh thiếu chỉ là một ô trống.

## Tham khảo

- [web.dev: Critical rendering path](https://web.dev/learn/performance/understanding-the-critical-path)
- [web.dev: Rendering performance](https://web.dev/articles/rendering-performance)
- [web.dev: Avoid layout thrashing](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing)

---

[← Phỏng vấn HTML/CSS](../html-css/13-interview-questions.md) · [Core Web Vitals →](02-core-web-vitals.md)
