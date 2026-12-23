---
title: "Box model, formatting context, float và overflow"
status: done
---

# Box model, formatting context, float và overflow

> [!summary] Tóm tắt 30 giây
> - Mỗi hộp gồm **content → padding → border → margin**.
> - `content-box` (mặc định): `width` chỉ tính content. `border-box`: `width` gồm cả padding và border.
> - Margin dọc của block trong normal flow có thể **collapse**.
> - **BFC** (`display: flow-root`) chặn margin collapse xuyên ra ngoài và ôm trọn float.

## Mục lục

- [1. Bốn lớp của hộp](#1-bốn-lớp-của-hộp)
- [2. box-sizing](#2-box-sizing)
- [3. width, height và intrinsic size](#3-width-height-và-intrinsic-size)
- [4. Margin collapsing](#4-margin-collapsing)
- [5. Formatting context](#5-formatting-context)
- [6. Float](#6-float)
- [7. Overflow](#7-overflow)
- [8. Logical properties](#8-logical-properties)

## 1. Bốn lớp của hộp

```
┌──────────────── margin (trong suốt) ────────────────┐
│  ┌──────────────── border ───────────────────────┐  │
│  │  ┌──────────── padding (có màu nền) ────────┐ │  │
│  │  │            content (width × height)      │ │  │
│  │  └──────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

| Lớp | Là gì | Property |
|---|---|---|
| Content | Chữ, ảnh, phần tử con | `width`, `height`, `inline-size`, `block-size` |
| Padding | Khoảng đệm giữa content và border | `padding-*` |
| Border | Viền bao quanh padding | `border-width`, `border-style`, `border-color` |
| Margin | Khoảng cách tới hộp khác | `margin-*` |

`outline` và `box-shadow` **không** chiếm chỗ trong layout. Padding không nhận giá trị âm, margin thì được. Padding/margin theo `%` tính theo **bề rộng** (inline size) của containing block, kể cả `top`/`bottom`.

## 2. box-sizing

```css
.a, .b { width: 100px; padding: 10px; border: 5px solid; }
.a { box-sizing: content-box; }  /* rộng thực tế: 100 + 2×10 + 2×5 = 130px */
.b { box-sizing: border-box; }   /* rộng thực tế: 100px, content còn 70px */
```

> [!warning] Cộng **cả hai phía**
> Padding 10px và border 5px nằm ở cả trái và phải, nên tổng là 130px, không phải 115px.

| | `content-box` | `border-box` |
|---|---|---|
| `width` gồm | Content | Content + padding + border |
| Margin | Không tính | Không tính |
| `width: 100%` + padding | Tràn cha | Vừa khít |

Reset phổ biến:

```css
*, *::before, *::after { box-sizing: border-box; }
```

## 3. width, height và intrinsic size

`width: auto` của block là "chiếm phần còn lại sau margin, border, padding", còn `width: 100%` là "bằng cha" rồi mới cộng margin, nên dễ tràn.

| Giá trị | Nghĩa |
|---|---|
| `min-content` | Hẹp nhất mà không tràn (từ dài nhất) |
| `max-content` | Rộng như khi không xuống dòng |
| `fit-content` | `min(max-content, max(min-content, chỗ trống))` |
| `fit-content(20ch)` | Như trên, trần 20ch (dùng trong grid track) |
| `stretch` | Lấp đầy containing block, có tính margin. **Limited** (thiếu Firefox) |

```css
.tag    { width: fit-content; margin-inline: auto; }
.prose  { max-width: 65ch; }
.thumb  { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
```

Thứ tự khi xung đột: `min-width` thắng `max-width`, `max-width` thắng `width`.

`height: 100%` chỉ có tác dụng khi cha có chiều cao xác định. Với layout toàn màn hình dùng `min-height: 100dvh`.

`interpolate-size: allow-keywords` và `calc-size()` cho phép animate tới `height: auto`, nhưng **Limited** (chỉ Chromium).

## 4. Margin collapsing

Trong normal flow, margin dọc **chạm nhau** gộp thành một (lấy giá trị lớn nhất, nếu có âm thì cộng số âm nhỏ nhất).

| Trường hợp | Ví dụ | Kết quả |
|---|---|---|
| Hai anh em | A `margin-bottom: 30px`, B `margin-top: 20px` | Cách 30px |
| Cha và con đầu/cuối | Con `margin-top: 40px`, cha không border/padding | Margin "lọt" ra ngoài cha |
| Một âm một dương | 30px và -10px | 20px |
| Hộp rỗng | Margin trên và dưới của chính nó | Gộp |

Không collapse: margin ngang, flex item, grid item, float, `position: absolute/fixed`, khi giữa chúng có padding/border/inline content, hoặc khi cha tạo BFC.

```css
/* ✅ cha giữ margin của con bên trong */
.parent { display: flow-root; }

/* ✅ hoặc dùng layout có gap, khỏi nghĩ về collapse */
.stack { display: flex; flex-direction: column; gap: 1rem; }
```

## 5. Formatting context

**Formatting context** là vùng layout độc lập: bên trong dàn theo luật riêng, không trộn với bên ngoài.

| Loại | Tạo bằng |
|---|---|
| Block (BFC) | Root, `display: flow-root`, `overflow` khác `visible`/`clip`, float, absolute/fixed, `inline-block`, flex/grid item, `contain: layout` |
| Flex | `display: flex` |
| Grid | `display: grid` |

BFC làm ba việc: ôm trọn float con, không chồng lên float bên ngoài, chặn margin collapse với con. `display: flow-root` là cách không tác dụng phụ (`overflow: hidden` cũng tạo BFC nhưng cắt nội dung).

## 6. Float

```css
.avatar { float: inline-start; margin-inline-end: 1rem; shape-outside: circle(); }
.post   { display: flow-root; }  /* cha ôm float */
.note   { clear: both; }         /* nằm dưới mọi float */
```

| Giá trị | Hành vi |
|---|---|
| `left` / `inline-start` | Đẩy về trái, nội dung chảy bên phải |
| `right` / `inline-end` | Ngược lại |
| `none` | Mặc định |

Float sinh ra để **chữ bao quanh ảnh**, và đó là việc còn lại duy nhất nên dùng nó. Layout cột bằng float + clearfix là cách cũ, hãy chuyển sang flex/grid:

```css
/* Cách cũ, còn gặp trong dự án legacy (Bootstrap 3) */
.clearfix::after { content: ""; display: table; clear: both; }
```

## 7. Overflow

| Giá trị | Cắt | Cuộn được | Tạo scroll container |
|---|---|---|---|
| `visible` | Không | Không | Không |
| `hidden` | Có | Chỉ bằng script | **Có** |
| `clip` | Có | Không | Không |
| `scroll` | Có | Luôn hiện thanh cuộn | Có |
| `auto` | Có | Khi cần | Có |

```css
.panel {
  overflow: auto;
  overscroll-behavior: contain;   /* không cuộn lây sang trang */
  scrollbar-gutter: stable;       /* giữ chỗ thanh cuộn, tránh nhảy layout */
}

.truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.clamp-3 {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
```

`-webkit-line-clamp` vẫn là cách thực tế để cắt nhiều dòng: property chuẩn `line-clamp` chưa được hỗ trợ.

## 8. Logical properties

Thay `left/top` bằng hướng theo chữ viết, tự đúng với RTL:

| Physical | Logical (chữ ngang LTR) |
|---|---|
| `width` / `height` | `inline-size` / `block-size` |
| `margin-left` / `margin-right` | `margin-inline-start` / `-end` |
| `padding-top` + `bottom` | `padding-block` |
| `top/right/bottom/left: 0` | `inset: 0` |
| `text-align: left` | `text-align: start` |

## Lỗi thường gặp

- ❌ `width: 100%; padding: 1rem` với content-box gây cuộn ngang.
- ❌ Đặt `height` cố định cho khối chữ: tràn khi zoom hoặc dịch. ✅ `min-height`.
- ❌ Dùng `overflow: hidden` để clearfix rồi mất dropdown/box-shadow.
- ❌ `margin: auto` để căn giữa dọc trong block flow. Trong flex/grid item thì được.

## Câu hỏi phỏng vấn

> [!question]- Giải thích box model.
> Content, padding, border, margin từ trong ra. Kích thước hiển thị phụ thuộc `box-sizing`.

> [!question]- content-box khác border-box?
> `width: 100px; padding: 10px; border: 5px` → content-box rộng 130px, border-box rộng 100px.

> [!question]- float là gì, còn dùng không?
> Đẩy phần tử sang một bên cho nội dung chảy quanh. Nay chủ yếu cho chữ bao ảnh, layout dùng flex/grid.

## Tham khảo

- [MDN: The box model](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Box_model)
- [MDN: Block formatting context](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Display/Block_formatting_context)
- [web.dev: Learn CSS, Box model](https://web.dev/learn/css/box-model)

---

[← Cascade và specificity](04-cascade-layers-and-specificity.md) · [Position và stacking context →](06-position-and-stacking-context.md)
