---
title: "CSS Grid và subgrid"
status: done
---

# CSS Grid và subgrid

> [!summary] Tóm tắt 30 giây
> - Layout **hai chiều**: định nghĩa track (cột, hàng), item đặt vào theo **line** hoặc **area**.
> - `fr` chia **phần còn lại** sau track cố định và gap.
> - `repeat(auto-fit, minmax(min(16rem, 100%), 1fr))` là lưới responsive không cần media query.
> - **subgrid** (Widely) cho con dùng lại track của cha để thẳng hàng giữa các card.

## Mục lục

- [1. Thuật ngữ](#1-thuật-ngữ)
- [2. Định nghĩa track](#2-định-nghĩa-track)
- [3. Đặt item theo line](#3-đặt-item-theo-line)
- [4. Template areas](#4-template-areas)
- [5. Auto placement, auto-fill và auto-fit](#5-auto-placement-auto-fill-và-auto-fit)
- [6. Căn chỉnh](#6-căn-chỉnh)
- [7. Subgrid](#7-subgrid)
- [8. Grid lanes (masonry)](#8-grid-lanes-masonry)

## 1. Thuật ngữ

```
 line 1        line 2        line 3        line 4
   │   column    │   column    │   column    │
───┼─────────────┼─────────────┼─────────────┼── row line 1
   │    cell     │                           │
───┼─────────────┼─────────── area ──────────┼── row line 2
   │             │                           │
───┼─────────────┼─────────────┼─────────────┼── row line 3
```

| Thuật ngữ | Nghĩa |
|---|---|
| Grid container / item | `display: grid` / con trực tiếp |
| Track | Một cột hoặc hàng |
| Line | Đường ranh, đánh số từ 1, số âm đếm từ cuối |
| Cell / area | Một ô / nhiều ô hình chữ nhật |
| Gap | Khoảng giữa track |

## 2. Định nghĩa track

```css
.grid {
  display: grid;
  grid-template-columns: auto auto auto;      /* 3 cột theo nội dung */
  grid-template-columns: 20% 30% 50%;         /* tỷ lệ, cộng gap sẽ tràn */
  grid-template-columns: 2fr 3fr 5fr;         /* ✅ tỷ lệ, đã trừ gap */
  grid-template-columns: repeat(12, 1fr);
  grid-template-columns: 16rem minmax(0, 1fr);
  grid-template-rows: auto 1fr auto;
  grid-auto-rows: minmax(8rem, auto);         /* hàng sinh thêm */
  gap: 1rem;                                  /* row-gap column-gap */
}
```

| Đơn vị / hàm | Nghĩa |
|---|---|
| `fr` | Phần của không gian còn lại |
| `auto` | Theo nội dung, có thể giãn |
| `min-content`, `max-content`, `fit-content(x)` | Kích thước nội tại |
| `minmax(a, b)` | Khoảng min-max |
| `repeat(n, …)` | Lặp |

`1fr` thực ra là `minmax(auto, 1fr)`: nội dung dài (bảng, `<pre>`) đẩy cột nở ra. Dùng `minmax(0, 1fr)` để cột thật sự bằng nhau.

> [!note] Tên cũ
> `grid-gap`, `grid-row-gap`, `grid-column-gap` là tên cũ, browser vẫn hiểu như alias. Code mới dùng `gap`, `row-gap`, `column-gap`.

## 3. Đặt item theo line

```css
.item {
  grid-column-start: 1;
  grid-column-end: 3;
  grid-row-start: 2;
  grid-row-end: 4;

  /* shorthand: start / end */
  grid-column: 1 / 3;
  grid-row: 2 / span 2;
}
.full   { grid-column: 1 / -1; }          /* hết hàng (grid tường minh) */
.center { grid-area: 2 / 2 / 3 / 4; }     /* row-start / col-start / row-end / col-end */
```

Đặt tên line:

```css
.page {
  grid-template-columns:
    [full-start] 1rem [content-start] minmax(0, 1fr) [content-end] 1rem [full-end];
}
.page > * { grid-column: content; }
.page > .bleed { grid-column: full; }
```

Nhiều item cùng ô sẽ chồng lên nhau, điều khiển bằng `z-index`. Đây là cách đặt chữ trên ảnh không cần `absolute`:

```css
.hero { display: grid; }
.hero > * { grid-area: 1 / 1; }
```

## 4. Template areas

```html
<div class="app">
  <header>Header</header>
  <nav>Nav</nav>
  <main>Main</main>
  <footer>Footer</footer>
</div>
```

```css
.app {
  display: grid;
  min-height: 100dvh;
  grid-template:
    "header" auto
    "nav"    auto
    "main"   1fr
    "footer" auto
    / 1fr;
}
header { grid-area: header; }
nav    { grid-area: nav; }
main   { grid-area: main; }
footer { grid-area: footer; }

@media (width >= 48rem) {
  .app {
    grid-template:
      "header header" auto
      "nav    main"   1fr
      "footer footer" auto
      / 14rem 1fr;
  }
}
```

Mỗi area phải là hình chữ nhật. Dấu `.` là ô trống.

## 5. Auto placement, auto-fill và auto-fit

```css
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
  gap: 1rem;
}
```

`min(16rem, 100%)` tránh tràn khi container hẹp hơn 16rem.

| | `auto-fill` | `auto-fit` |
|---|---|---|
| Track thừa không có item | **Giữ** (để khoảng trống) | **Thu về 0**, item giãn ra |
| Chỉ 1 card trong hàng rộng | Card rộng như một cột | Card rộng cả hàng |

`grid-auto-flow: dense` lấp lỗ trống bằng item sau, đổi thứ tự nhìn so với DOM.

## 6. Căn chỉnh

| Property | Trục | Căn cái gì |
|---|---|---|
| `justify-items` / `align-items` | ngang / dọc | Item trong ô |
| `justify-self` / `align-self` | ngang / dọc | Một item |
| `justify-content` / `align-content` | ngang / dọc | Cả lưới trong container |
| `place-items`, `place-self`, `place-content` | cả hai | Shorthand |

```css
.center { display: grid; place-items: center; min-height: 100dvh; }
```

`align-content: center` còn dùng được trên block thường ở browser hiện đại để căn giữa dọc.

## 7. Subgrid

Vấn đề: mỗi card là grid riêng nên tiêu đề dài ngắn làm phần thân lệch nhau.

```html
<ul class="list">
  <li class="card"><h3>Ngắn</h3><p>Mô tả</p><a href="#">Xem</a></li>
  <li class="card"><h3>Tiêu đề rất dài phải xuống hai dòng</h3><p>Mô tả</p><a href="#">Xem</a></li>
</ul>
```

```css
.list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(15rem, 100%), 1fr));
  gap: 1rem;
  padding: 0;
  list-style: none;
}
.card {
  display: grid;
  grid-row: span 3;                 /* chiếm 3 hàng của cha */
  grid-template-rows: subgrid;      /* dùng chính 3 hàng đó */
  row-gap: .5rem;
}
```

`grid-template-columns: subgrid` làm tương tự cho cột (form label thẳng hàng). Line name của cha được truyền xuống. Baseline: Newly 09/2023, **Widely từ 03/2026**.

## 8. Grid lanes (masonry)

Layout kiểu Pinterest native có tên `display: grid-lanes`. Tại 12/2026 mới có ở Safari, **chưa đủ browser**: dùng làm progressive enhancement, fallback là grid thường.

```css
.wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: 1rem;
}
@supports (display: grid-lanes) {
  .wall { display: grid-lanes; }
}
```

`column-count` cũng tạo hiệu ứng tương tự nhưng thứ tự đọc chạy theo cột.

## Lỗi thường gặp

- ❌ `%` + `gap` gây tràn. ✅ `fr`.
- ❌ `repeat(3, 1fr)` bị nội dung dài phá. ✅ `minmax(0, 1fr)`.
- ❌ `grid-columns-start` (không tồn tại). ✅ `grid-column-start`.
- ❌ `1 / -1` trên hàng sinh ngầm: `-1` chỉ tính grid tường minh.

## Câu hỏi phỏng vấn

> [!question]- Grid gồm những gì, khác flex thế nào?
> Container và item, track, line, cell, area, gap. Grid định nghĩa khung hai chiều trước rồi đặt item. Flex phân bố một chiều theo nội dung.

> [!question]- auto-fit khác auto-fill?
> Khi thiếu item, auto-fit thu track rỗng nên item giãn, auto-fill giữ chỗ.

## Tham khảo

- [MDN: CSS grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout)
- [MDN: Subgrid](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout/Subgrid)
- [web.dev: Learn CSS, Grid](https://web.dev/learn/css/grid)

---

[← Flexbox](07-flexbox.md) · [Đơn vị và responsive →](09-units-and-responsive-design.md)
