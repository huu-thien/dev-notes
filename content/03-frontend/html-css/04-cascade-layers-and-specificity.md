---
title: "Selector, cascade, @layer và specificity"
status: done
---

# Selector, cascade, @layer và specificity

> [!summary] Tóm tắt 30 giây
> - Khi nhiều declaration tranh nhau một property, browser xét theo thứ tự: **origin và `!important` → (context: shadow DOM) → style attribute → layer → specificity → `@scope` proximity → thứ tự xuất hiện**.
> - Specificity là bộ ba `(id, class, type)` so từ trái sang, không cộng dồn thành một số.
> - `@layer` quyết định **trước** specificity: selector yếu ở layer sau vẫn thắng `#id` ở layer trước.
> - `!important` **đảo ngược** thứ tự layer.

## Mục lục

- [1. Các loại selector](#1-các-loại-selector)
- [2. Pseudo-class và pseudo-element](#2-pseudo-class-và-pseudo-element)
- [3. Thuật toán cascade](#3-thuật-toán-cascade)
- [4. Specificity](#4-specificity)
- [5. @layer](#5-layer)
- [6. @scope và nesting](#6-scope-và-nesting)
- [7. Kế thừa](#7-kế-thừa)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)

## 1. Các loại selector

| Loại | Cú pháp | Chọn |
|---|---|---|
| Universal | `*` | Mọi phần tử |
| Type (tên thẻ) | `p` | Mọi `<p>` |
| Class | `.card` | |
| ID | `#main` | |
| Attribute | `[type="email"]`, `[href^="https"]`, `[src$=".svg"]`, `[class*="btn"]`, `[lang\|="vi"]` | Theo thuộc tính. Thêm ` i` để không phân biệt hoa thường |
| Con cháu | `nav a` | Mọi cấp |
| Con trực tiếp | `ul > li` | |
| Anh em liền kề | `h2 + p` | `p` ngay sau `h2` |
| Anh em phía sau | `h2 ~ p` | Mọi `p` sau `h2` cùng cha |
| Danh sách | `h1, h2` | |

Browser khớp selector **từ phải sang trái** (bắt đầu ở phần tử đích rồi đi ngược lên tổ tiên), nên phần bên phải càng cụ thể càng loại nhanh.

## 2. Pseudo-class và pseudo-element

**Pseudo-class** (`:`) chọn phần tử theo **trạng thái hoặc vị trí**. **Pseudo-element** (`::`) chọn **một phần** của phần tử hoặc tạo hộp ảo.

| Nhóm pseudo-class | Ví dụ |
|---|---|
| Tương tác | `:hover`, `:active` (đang nhấn giữ), `:focus`, `:focus-visible`, `:focus-within` |
| Link | `:link`, `:visited`, `:any-link` |
| Form | `:checked`, `:disabled`, `:required`, `:placeholder-shown`, `:user-invalid` |
| Cấu trúc | `:first-child`, `:last-child`, `:only-child`, `:nth-child(2n+1)`, `:nth-child(2 of .item)`, `:first-of-type`, `:empty` |
| Logic | `:is()`, `:where()`, `:not()`, `:has()` |
| Trạng thái UI | `:popover-open`, `:modal`, `:open`, `:target` |

| Pseudo-element | Tác dụng |
|---|---|
| `::before`, `::after` | Hộp con ảo ở đầu/cuối **bên trong** phần tử, cần `content` |
| `::first-line`, `::first-letter` | Dòng đầu, chữ cái đầu |
| `::marker`, `::placeholder`, `::selection` | |
| `::backdrop` | Lớp nền sau modal/popover |

### ::before và ::after

```css
.required::after { content: " *"; color: crimson; }
.quote::before { content: "“"; }
.quote::after  { content: "”"; }
```

| | `::before` | `::after` |
|---|---|---|
| Vị trí | Trước nội dung thật | Sau nội dung thật |
| Vẽ đè mặc định | Nằm dưới `::after` | Nằm trên |
| Mặc định | `display: inline` | `display: inline` |

Lưu ý: không có trên replaced element (`img`, `input`). `content` có thể được screen reader đọc, nội dung quan trọng phải ở HTML. Cú pháp alt text: `content: "★" / "nổi bật";`, `content: "»" / "";` để im lặng.

### :has, :is, :where

```css
/* "parent selector": card có ảnh thì chia 2 cột (:has Widely) */
.card:has(> img) { display: grid; grid-template-columns: 8rem 1fr; }
form:has(:user-invalid) .hint { display: block; }

/* gộp danh sách */
:is(header, footer) a { color: inherit; }
```

`:is()`, `:where()` có forgiving selector list: một selector lạ không làm hỏng cả rule.

## 3. Thuật toán cascade

```mermaid
flowchart TD
    A["Mọi declaration khớp phần tử"] --> B["1. Origin và importance"]
    B --> C["2. Context (shadow tree)"]
    C --> D["3. style attribute"]
    D --> E["4. Cascade layer"]
    E --> F["5. Specificity"]
    F --> G["6. Scope proximity"]
    G --> H["7. Xuất hiện sau thắng"]
```

Bước nào phân được thắng thua thì dừng. Thứ tự origin từ **mạnh đến yếu**:

1. Transition đang chạy
2. `!important` của user agent
3. `!important` của user
4. `!important` của author (web của bạn)
5. Animation đang chạy
6. Author thường
7. User thường
8. User agent thường

Vì vậy `@keyframes` đè được style thường nhưng không đè được `!important`, và transition đè tất cả.

## 4. Specificity

| Thành phần | Cột cộng |
|---|---|
| `#id` | A |
| `.class`, `[attr]`, `:pseudo-class` | B |
| `div`, `::pseudo-element` | C |
| `*`, combinator, `:where()` | Không cộng |
| `:is()`, `:not()`, `:has()` | Bằng đối số **mạnh nhất** |
| `:nth-child(n of S)` | Một pseudo-class + đối số mạnh nhất |

| Selector | (A, B, C) |
|---|---|
| `li` | (0,0,1) |
| `.menu li:hover` | (0,2,1) |
| `#nav .menu a` | (1,1,1) |
| `:is(#a, p) span` | (1,0,1) |
| `:where(#a, p) span` | (0,0,1) |
| `.a.a.a` | (0,3,0) |

`(0,11,0)` vẫn thua `(1,0,0)`: cột không tràn sang nhau.

`style="…"` không nằm trong bộ ba: nó được xét ở bước riêng, thắng mọi selector thường, chỉ thua `!important`.

Thứ tự dễ nhớ (mạnh → yếu) khi **không dùng layer**: `!important` > inline style > id > class/attribute/pseudo-class > element/pseudo-element > universal.

## 5. @layer

```css
@layer reset, base, components, utilities;  /* khai báo thứ tự một lần */

@layer reset {
  * { box-sizing: border-box; margin: 0; }
}
@layer components {
  #checkout .btn.btn-primary { background: navy; }  /* (1,2,0) */
}
@layer utilities {
  .bg-red { background: crimson; }                  /* (0,1,0) vẫn THẮNG */
}
```

| Declaration | Thứ tự mạnh → yếu |
|---|---|
| Thường | **Ngoài layer** > layer khai báo sau > layer khai báo trước |
| `!important` | layer khai báo trước > layer khai báo sau > ngoài layer |

Đảo ngược là chủ ý: layer nền (reset, accessibility) dùng `!important` để nói "không ai được ghi đè".

Đưa CSS bên thứ ba xuống đáy:

```css
@layer vendor, app;
@import url("bootstrap.css") layer(vendor);
@layer app {
  .btn { border-radius: 999px; }  /* thắng mà không cần tăng specificity */
}
```

Layer lồng nhau: `@layer framework.components { }`. Layer ẩn danh `@layer { }` không thêm được về sau.

## 6. @scope và nesting

**CSS Nesting** (Widely từ 06/2026):

```css
.card {
  padding: 1rem;
  & h2 { margin: 0; }
  & + & { margin-block-start: 1rem; }
  &:hover { box-shadow: 0 2px 8px rgb(0 0 0 / .15); }
  @media (width >= 40rem) { padding: 2rem; }
}
```

Khác SCSS: không nối chuỗi được (`&__title` **không** hoạt động trong CSS native). `&` mang specificity của selector mạnh nhất trong rule cha, giống `:is()`.

**`@scope`** (Newly 03/2026) giới hạn phạm vi theo cây DOM, kể cả chặn dưới ("donut"):

```css
@scope (.card) to (.card-content) {
  img { border-radius: .5rem; }   /* ảnh trong card nhưng ngoài .card-content */
  :scope { border: 1px solid #ddd; }
}
```

Khi specificity bằng nhau, scope **gần phần tử hơn** thắng, bất kể thứ tự viết.

## 7. Kế thừa

| Kế thừa sẵn | Không kế thừa |
|---|---|
| `color`, `font-family`, `font-size`, `font-weight`, `font-style`, `line-height`, `letter-spacing`, `text-align`, `visibility`, `cursor`, `list-style`, custom property | `margin`, `padding`, `border`, `background`, `width`, `height`, `position`, `display`, `overflow` |

| Từ khoá | Tác dụng |
|---|---|
| `inherit` | Lấy giá trị của cha |
| `initial` | Giá trị khởi tạo trong đặc tả |
| `unset` | `inherit` nếu property kế thừa, ngược lại `initial` |
| `revert` | Quay về giá trị của origin trước (thường là UA stylesheet) |
| `revert-layer` | Quay về giá trị của layer trước |

```css
button, input, select, textarea { font: inherit; }  /* form control không kế thừa font mặc định */
.widget { all: revert; }
```

Cái được kế thừa là **computed value**. `line-height: 1.5` kế thừa hệ số, `line-height: 1.5em` kế thừa độ dài đã tính.

## 8. Lỗi thường gặp

```css
/* ❌ leo thang specificity */
#page .sidebar ul li a.link { color: blue !important; }

/* ✅ phẳng, có layer */
@layer components { .sidebar-link { color: blue; } }

/* ❌ reset làm specificity cao khó ghi đè */
ul[role="list"] { margin: 0; }
/* ✅ */
:where(ul[role="list"]) { margin: 0; }
```

- Quên rằng CSS **ngoài layer** thắng mọi layer: thư viện không dùng layer sẽ đè utility của bạn.
- `.a .b` mạnh hơn `.c` nên đổi thứ tự file không giúp.
- Đặt `!important` để thắng transition: không được, transition ở trên cùng.

## Câu hỏi phỏng vấn

> [!question]- Kể các cách chọn phần tử trong CSS.
> Theo tên thẻ, id, class, attribute, quan hệ (con cháu, con trực tiếp, anh em), pseudo-class, pseudo-element, và universal.

> [!question]- Pseudo-class khác pseudo-element?
> Pseudo-class chọn **phần tử đang có** theo trạng thái/vị trí (`:hover`). Pseudo-element chọn/tạo **một phần** không có node riêng trong DOM (`::before`).

> [!question]- Thứ tự ưu tiên CSS?
> Origin và `!important`, rồi inline style, layer, specificity (id > class > element), scope proximity, cuối cùng là khai báo sau thắng.

## Tham khảo

- [CSS Cascading and Inheritance Level 6](https://www.w3.org/TR/css-cascade-6/)
- [MDN: Specificity](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Specificity)
- [web.dev: Learn CSS, Cascade layers](https://web.dev/learn/css/cascade)

---

[← Accessibility](03-accessibility.md) · [Box model →](05-box-model.md)
