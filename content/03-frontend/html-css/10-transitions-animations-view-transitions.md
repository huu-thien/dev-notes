---
title: "Transform, transition, animation và view transition"
status: done
---

# Transform, transition, animation và view transition

> [!summary] Tóm tắt 30 giây
> - **Transition**: đi từ A sang B khi giá trị thay đổi. **Animation**: `@keyframes` nhiều mốc, tự chạy, lặp được.
> - Animate `transform` và `opacity` để tránh layout và paint.
> - Vào/ra từ `display: none`: `@starting-style` + `transition-behavior: allow-discrete`.
> - **View Transition** tạo hiệu ứng giữa hai trạng thái DOM (SPA và MPA).

## Mục lục

- [1. Transform](#1-transform)
- [2. Transition](#2-transition)
- [3. Animation và keyframes](#3-animation-và-keyframes)
- [4. Transition hay animation](#4-transition-hay-animation)
- [5. Xuất hiện và biến mất](#5-xuất-hiện-và-biến-mất)
- [6. Scroll-driven animation](#6-scroll-driven-animation)
- [7. View Transition](#7-view-transition)
- [8. Hiệu năng và a11y](#8-hiệu-năng-và-a11y)

## 1. Transform

Transform đổi hình dạng, vị trí **sau khi layout xong**, không đẩy phần tử khác.

| Hàm | Tác dụng |
|---|---|
| `translate(x, y)` | Dịch chuyển |
| `rotate(angle)` | Xoay (`deg`, `rad`, `turn`) |
| `scale(x, y)` | Phóng/thu |
| `skew(x, y)` | Nghiêng |
| `matrix(a,b,c,d,e,f)` | Ma trận 2D tổng hợp |

```css
.el { transform: translate(50px, 100px) rotate(45deg) scale(1.5); }
```

Thứ tự viết có ý nghĩa: áp dụng như phép nhân ma trận, `rotate() translate()` khác `translate() rotate()`.

Property riêng lẻ (Widely) cho phép animate độc lập, thứ tự cố định translate → rotate → scale → transform:

```css
.el { translate: 50px 0; rotate: 45deg; scale: 1.1; }
```

`transform-origin` là điểm gốc (mặc định `50% 50%`), nhận `%`, độ dài hoặc `top/right/bottom/left/center`:

```css
.door { transform-origin: left center; rotate: y 30deg; }
```

Transform không áp dụng cho inline box thường.

## 2. Transition

```css
.box {
  width: 100px;
  height: 100px;
  background: purple;
  /* property | duration | timing-function | delay */
  transition: scale .3s ease-out, background-color .3s linear .1s;
}
.box:hover { scale: 1.2; background-color: orchid; }
```

| Property | Ý nghĩa |
|---|---|
| `transition-property` | Property nào (`all` tiện nhưng khó kiểm soát) |
| `transition-duration` | Kéo dài bao lâu |
| `transition-timing-function` | `ease` (mặc định), `linear`, `ease-in/out`, `cubic-bezier()`, `steps()`, `linear()` |
| `transition-delay` | Đợi bao lâu |
| `transition-behavior` | `allow-discrete` cho property rời rạc |

Transition cần **một thay đổi giá trị** kích hoạt (hover, thêm class, đổi style bằng JS). Đặt `transition` ở trạng thái gốc để cả chiều vào và ra đều mượt. Không cần prefix `-webkit-`.

`linear()` (Widely) mô phỏng lò xo/nảy:

```css
.pop { transition: scale .5s linear(0, .6 20%, 1.15 40%, .95 60%, 1.02 80%, 1); }
```

## 3. Animation và keyframes

```css
@keyframes slide {
  0%   { translate: 0; }
  50%  { translate: 50px 0; }
  100% { translate: 0; }
}

.box {
  animation-name: slide;
  animation-duration: 4s;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
/* shorthand */
.box { animation: slide 4s ease-in-out 0s infinite normal none running; }
```

| Property | Giá trị |
|---|---|
| `animation-name` | Tên `@keyframes` |
| `animation-duration` | `2s`, `500ms` |
| `animation-timing-function` | Áp cho **từng đoạn** giữa hai keyframe |
| `animation-delay` | Số âm: bắt đầu từ giữa chừng |
| `animation-iteration-count` | Số hoặc `infinite` |
| `animation-direction` | `normal`, `reverse`, `alternate`, `alternate-reverse` |
| `animation-fill-mode` | `none`, `forwards` (giữ khung cuối), `backwards` (áp khung đầu khi đang delay), `both` |
| `animation-play-state` | `running`, `paused` |
| `animation-composition` | `replace`, `add`, `accumulate` |

Kết hợp với transform:

```css
@keyframes roll {
  0%   { translate: 0;       rotate: 0deg; }
  50%  { translate: 100px 0; rotate: 180deg; }
  100% { translate: 200px 0; rotate: 360deg; }
}
.ball { width: 100px; height: 100px; background: blue; animation: roll 5s ease-in-out infinite alternate; }
```

Custom property chỉ nội suy được khi đăng ký kiểu bằng `@property` (Newly 07/2024):

```css
@property --angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
.ring { background: conic-gradient(from var(--angle), red, blue, red); animation: spin 3s linear infinite; }
@keyframes spin { to { --angle: 360deg; } }
```

## 4. Transition hay animation

| | Transition | Animation |
|---|---|---|
| Kích hoạt | Khi giá trị đổi | Ngay khi rule áp dụng (thêm class, load) |
| Số mốc | 2 (đầu, cuối) | Nhiều keyframe |
| Lặp | Không | Có |
| Điều khiển | Đơn giản | `play-state`, direction, fill |
| Sự kiện JS | `transitionend` | `animationstart/iteration/end` |
| Hợp | Hover, mở/đóng | Spinner, hiệu ứng nhiều bước |

Từ JS có Web Animations API:

```js
const anim = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'both' });
await anim.finished;
```

## 5. Xuất hiện và biến mất

`display: none` vốn không transition được. `@starting-style` (Newly) định nghĩa điểm xuất phát khi phần tử mới hiện, `allow-discrete` hoãn đổi `display` tới hết hiệu ứng.

```html
<button popovertarget="toast">Hiện</button>
<div id="toast" popover>Đã lưu</div>
```

```css
#toast {
  opacity: 0;
  translate: 0 1rem;
  transition: opacity .25s, translate .25s,
              display .25s allow-discrete, overlay .25s allow-discrete;
}
#toast:popover-open {
  opacity: 1;
  translate: 0;
  @starting-style { opacity: 0; translate: 0 1rem; }
}
```

`overlay` (giữ phần tử ở top layer khi đang thoát) hiện chỉ Chromium: nơi khác mất hiệu ứng thoát của top layer, không hỏng chức năng. `@starting-style` phải viết **sau** hoặc lồng trong rule trạng thái mở.

Accordion mượt:

```css
/* chạy mọi browser hiện đại */
.panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .3s; }
.panel.open { grid-template-rows: 1fr; }
.panel > div { overflow: hidden; }

/* progressive enhancement, chỉ Chromium */
:root { interpolate-size: allow-keywords; }
details::details-content { height: 0; overflow: clip; transition: height .3s, content-visibility .3s allow-discrete; }
details[open]::details-content { height: auto; }
```

## 6. Scroll-driven animation

Tiến độ animation gắn với vị trí cuộn thay vì thời gian. **Baseline Newly từ 10/2026.**

```css
@keyframes grow { from { scale: 0 1; } to { scale: 1 1; } }
.progress {
  position: fixed; inset: 0 0 auto; height: 4px; background: #2563eb;
  transform-origin: left;
  animation: grow linear both;
  animation-timeline: scroll(root);   /* đặt SAU shorthand animation */
}

@keyframes reveal { from { opacity: 0; translate: 0 2rem; } }
.card {
  animation: reveal linear both;
  animation-timeline: view();
  animation-range: entry 0% entry 100%;
}
```

| Hàm | Tiến độ theo |
|---|---|
| `scroll()` | Vị trí cuộn của scroll container |
| `view()` | Phần tử đi qua viewport |

## 7. View Transition

Browser chụp trạng thái cũ, bạn đổi DOM, rồi nó nội suy sang trạng thái mới.

```mermaid
sequenceDiagram
    participant J as Code
    participant B as Browser
    J->>B: startViewTransition(update)
    B->>B: chụp ảnh trạng thái cũ
    B->>J: gọi update
    J->>B: đổi DOM
    B->>B: chụp trạng thái mới
    B->>B: animate pseudo-element cũ và mới
```

**Cùng document** (Baseline Newly 10/2025):

```js
function render(next) {
  const apply = () => { document.querySelector('#view').textContent = next; };
  if (!document.startViewTransition) return apply();
  document.startViewTransition(apply);
}
```

```css
.hero-img { view-transition-name: hero; }   /* phần tử "bay" giữa hai trạng thái, tên phải duy nhất */
::view-transition-old(root), ::view-transition-new(root) { animation-duration: .25s; }
::view-transition-group(hero) { animation-timing-function: ease-in-out; }
```

`view-transition-class` cho phép style nhiều tên cùng lúc.

**Giữa hai document** (MPA, Baseline Newly 12/2026), cả hai trang cùng origin khai báo:

```css
@view-transition { navigation: auto; }
```

Trong React 19.3, component `<ViewTransition>` đã stable và chạy với update trong `startTransition`/Suspense, xem [Concurrent features trong React](../react/12-concurrent-features.md).

## 8. Hiệu năng và a11y

| Animate | Phải làm lại | Đánh giá |
|---|---|---|
| `transform`, `opacity` (và thường `filter`) | Composite | ✅ |
| `color`, `background`, `box-shadow` | Paint + composite | Vừa phải |
| `width`, `height`, `top`, `margin` | Layout + paint + composite | ❌ |

`will-change: transform` báo trước để tạo layer, chỉ dùng khi đo thấy cần: mỗi layer tốn bộ nhớ. Xem [rendering pipeline](../performance-seo/01-browser-rendering-pipeline.md).

```css
@media (prefers-reduced-motion: no-preference) {
  .card { transition: translate .3s; }
}
```

Tránh nhấp nháy quá 3 lần mỗi giây (WCAG 2.3.1). Nội dung tự chuyển động hơn 5 giây cần nút dừng.

## Lỗi thường gặp

- ❌ Đặt `transition` trong `:hover`: lúc rời chuột giật.
- ❌ `animation-timeline` viết trước `animation` nên bị shorthand reset.
- ❌ Hai phần tử trùng `view-transition-name`: transition bị huỷ.
- ❌ `transition: all` kéo theo property không mong muốn.

## Câu hỏi phỏng vấn

> [!question]- animation khác transition?
> Xem bảng mục 4.

> [!question]- Vì sao nên animate transform thay vì left?
> `left` đổi geometry nên chạy lại layout mỗi frame trên main thread. `transform` chỉ cần composite, thường chạy trên compositor thread.

## Tham khảo

- [MDN: CSS animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Animations)
- [MDN: View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API)
- [MDN: Scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations)

---

[← Đơn vị và responsive](09-units-and-responsive-design.md) · [CSS/HTML hiện đại →](11-modern-css-and-html-baseline.md)
