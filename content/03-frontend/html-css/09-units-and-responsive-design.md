---
title: "Đơn vị CSS và responsive design"
status: done
---

# Đơn vị CSS và responsive design

> [!summary] Tóm tắt 30 giây
> - `rem` theo font-size của root, `em` theo font-size của **chính phần tử** (với `font-size` thì theo cha).
> - Mobile full-height: `dvh`/`svh`, không phải `vh`.
> - **Media query** hỏi về viewport/thiết bị, **container query** hỏi về kích thước vùng chứa component.
> - Mobile-first: style gốc cho màn nhỏ, thêm dần bằng `min-width`.

## Mục lục

- [1. Đơn vị tuyệt đối và tương đối](#1-đơn-vị-tuyệt-đối-và-tương-đối)
- [2. Đơn vị viewport](#2-đơn-vị-viewport)
- [3. Hàm toán và fluid typography](#3-hàm-toán-và-fluid-typography)
- [4. Media query](#4-media-query)
- [5. Mobile first và desktop first](#5-mobile-first-và-desktop-first)
- [6. Breakpoint](#6-breakpoint)
- [7. Container query](#7-container-query)
- [8. Checklist responsive](#8-checklist-responsive)

## 1. Đơn vị tuyệt đối và tương đối

**Tuyệt đối**: `px`, `pt`, `pc`, `cm`, `mm`, `Q`, `in` (1in = 96px). Trên màn hình, `px` là **CSS pixel**, không phải pixel vật lý: màn DPR 3 vẽ 1px CSS bằng 3×3 pixel. Nó vẫn thay đổi theo zoom.

**Tương đối**:

| Đơn vị | Theo |
|---|---|
| `%` | Tuỳ property: thường là containing block. `font-size` theo cha, `translate` theo chính nó |
| `em` | Font-size của phần tử. Khi dùng cho `font-size`: của cha |
| `rem` | Font-size của `<html>`, mặc định 16px do người dùng cấu hình |
| `ch`, `ex`, `cap`, `ic` | Bề rộng số "0", chiều cao x, chữ hoa, ký tự tượng hình |
| `lh`, `rlh` | Line-height của phần tử / root (`lh` Widely) |
| `vw`, `vh`, `vmin`, `vmax` | 1% viewport |
| `cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax` | 1% query container |
| `fr` | Phần dư trong grid |

`em` **cộng dồn**:

```css
ul { font-size: .9em; }  /* lồng 3 cấp: 0.9 × 0.9 × 0.9 = 0.729 */
```

| Dùng | Cho |
|---|---|
| `rem` | font-size, spacing toàn cục, breakpoint |
| `em` | padding của button, icon (co theo cỡ chữ) |
| `px` | border, shadow |
| `ch` | độ rộng cột chữ (45-75ch) |
| `%`, `fr` | chia layout |

> [!warning] Đừng đặt `html { font-size: 10px }`
> Nó ghi đè cỡ chữ người dùng chọn. Nếu muốn tính nhẩm, dùng `62.5%` còn chấp nhận được, nhưng tốt nhất giữ mặc định.

## 2. Đơn vị viewport

Trên mobile, thanh địa chỉ co giãn làm "100vh" mơ hồ.

| Đơn vị | Viewport | Khi nào |
|---|---|---|
| `svh` (small) | Khi UI browser **hiện đầy** | Nội dung phải luôn thấy hết |
| `lvh` (large) | Khi UI browser **thu gọn** (`vh` thường bằng cái này) | Nền trang trí |
| `dvh` (dynamic) | Thay đổi theo trạng thái thực | Full-screen app, nhưng gây relayout khi cuộn |

```css
.hero { min-height: 100svh; }
.app  { height: 100dvh; }
```

Cả nhóm `sv*`, `lv*`, `dv*` đã **Widely**. `100vw` gồm cả thanh cuộn dọc cổ điển nên hay gây cuộn ngang: dùng `100%`.

## 3. Hàm toán và fluid typography

| Hàm | Ví dụ |
|---|---|
| `calc()` | `width: calc(100% - 20px)` |
| `min()` | `width: min(100% - 2rem, 70rem)` |
| `max()` | `padding: max(1rem, env(safe-area-inset-bottom))` |
| `clamp(min, ưa thích, max)` | `font-size: clamp(1.5rem, 1rem + 2vw, 3rem)` |

Quanh `+` và `-` trong `calc` **bắt buộc có dấu cách**.

```css
h1 { font-size: clamp(1.75rem, 1.2rem + 2.5vw, 3rem); }
.container { width: min(100% - 2rem, 72rem); margin-inline: auto; }
```

Luôn cộng một phần `rem` vào giá trị giữa: chỉ dùng `vw` thì zoom không phóng được chữ (lỗi WCAG 1.4.4). Giữ max không quá khoảng 2.5 lần min.

## 4. Media query

Media query áp dụng rule khi điều kiện về môi trường đúng.

```css
@media screen and (max-width: 600px) {
  body { background: lightblue; }
}

/* Range syntax (Baseline, Widely) */
@media (width <= 600px) { … }
@media (600px <= width < 900px) { … }
@media (orientation: landscape) { … }
@media (min-resolution: 2dppx) { … }         /* màn mật độ cao, 1dppx = 96dpi */
@media (hover: hover) and (pointer: fine) { … }  /* chuột */
@media (prefers-color-scheme: dark) { … }
@media (prefers-reduced-motion: reduce) { … }
@media print { nav { display: none; } }
```

- `only screen` là mẹo che rule khỏi browser cổ, ngày nay không cần.
- `handheld`, `tv`, `projection`… là media type **đã deprecated**, không khớp gì. `(device-type: handheld)` **không tồn tại**. Muốn nhận thiết bị cảm ứng dùng `(pointer: coarse)` và `(hover: none)`.
- Breakpoint bằng `em`/`rem` co giãn theo cỡ chữ người dùng.

## 5. Mobile first và desktop first

```css
/* Mobile first */
body { font-size: 1rem; }
@media (width >= 37.5rem) { body { font-size: 1.125rem; } }

/* Desktop first */
body { font-size: 1.125rem; }
@media (width < 37.5rem) { body { font-size: 1rem; } }
```

| | Mobile first | Desktop first |
|---|---|---|
| Bắt đầu | Màn nhỏ | Màn lớn |
| Query | `min-width` (thêm dần) | `max-width` (gỡ bớt) |
| Ưu | CSS cho mobile gọn, buộc ưu tiên nội dung quan trọng | Tiện khi đã có site desktop |
| Nhược | Cần nghĩ từ ràng buộc nhỏ | Hay phải ghi đè nhiều, mobile gánh CSS thừa |
| Hợp | Dự án mới, traffic mobile cao | Dashboard nội bộ, legacy |

Chọn theo người dùng thật (analytics) và hiện trạng codebase. Mặc định cho dự án mới: mobile first.

## 6. Breakpoint

Con số thường gặp (tham khảo, không phải chuẩn):

| Nhóm | Bề rộng (CSS px) |
|---|---|
| Mobile | 320, 375, 480 |
| Tablet | 768, 1024 |
| Laptop/Desktop | 1280, 1366, 1440, 1600, 1920 |

Tailwind 4 mặc định: `sm` 40rem, `md` 48rem, `lg` 64rem, `xl` 80rem, `2xl` 96rem. Nguyên tắc: đặt breakpoint **tại nơi layout bắt đầu xấu**, không theo model máy.

## 7. Container query

Cùng một card nằm ở sidebar hẹp và cột chính rộng: media query không phân biệt được.

```html
<div class="card-wrap">
  <article class="card"><img src="p.jpg" alt=""><div><h3>Tên</h3><p>Mô tả</p></div></article>
</div>
```

```css
.card-wrap { container: card / inline-size; }   /* name / type */

.card { display: grid; gap: 1rem; }

@container card (width >= 30rem) {
  .card { grid-template-columns: 10rem 1fr; }
}

.card h3 { font-size: clamp(1rem, 5cqi, 1.5rem); }
```

| | Media query | Container query |
|---|---|---|
| Hỏi về | Viewport, thiết bị, sở thích | Tổ tiên khai báo `container-type` |
| Dùng cho | Layout trang | Component tái sử dụng |

Lưu ý: phần tử **không query được chính nó**, phải bọc ngoài. `container-type: inline-size` khiến container không còn lấy bề rộng theo nội dung (có thể co về 0 trong flex/shrink-to-fit).

| Loại query | Baseline (12/2026) |
|---|---|
| Size query | **Widely** |
| Style query `@container style(--variant: dark)` với custom property | **Newly** (05/2026) |
| Scroll-state query `@container scroll-state(stuck: top)` | **Limited** (Chromium) |

```css
@container style(--density: compact) { .row { padding-block: .25rem; } }
```

## 8. Checklist responsive

- [ ] Có `<meta name="viewport">`.
- [ ] `img, video { max-width: 100%; height: auto; }`
- [ ] Không có bề rộng px cố định cho khối lớn, không cuộn ngang ở 320px.
- [ ] Target chạm tối thiểu 24×24 (khuyến nghị 44-48px).
- [ ] Input có font-size ≥ 16px (tránh iOS tự zoom).
- [ ] Bảng rộng được bọc `overflow-x: auto`.
- [ ] Safe area cho máy tai thỏ: `viewport-fit=cover` + `env(safe-area-inset-*)`.
- [ ] Ảnh dùng `srcset`/`sizes`.

## Câu hỏi phỏng vấn

> [!question]- px, em, rem, %, vw, vh khác nhau?
> px cố định theo CSS pixel. em theo font-size phần tử (cộng dồn). rem theo root. % theo containing block hoặc tuỳ property. vw/vh theo viewport.

> [!question]- Mobile first khác desktop first?
> Xem mục 5: khác style gốc và chiều của media query.

## Tham khảo

- [MDN: CSS values and units](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Values_and_units)
- [MDN: Container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries)
- [web.dev: Learn Responsive Design](https://web.dev/learn/design)

---

[← Grid](08-grid-and-subgrid.md) · [Animation và view transition →](10-transitions-animations-view-transitions.md)
