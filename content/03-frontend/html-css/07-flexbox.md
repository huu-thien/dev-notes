---
title: "Flexbox"
status: done
---

# Flexbox

> [!summary] Tóm tắt 30 giây
> - Layout **một chiều**: xếp item dọc theo **main axis**, căn theo **cross axis**. Hợp navigation, toolbar, card content, action list.
> - `flex: <grow> <shrink> <basis>`: bắt đầu từ basis, **dư** thì chia theo grow, **thiếu** thì co theo `shrink × basis`.
> - Item có `min-width: auto` nên không co nhỏ hơn nội dung. Sửa bằng `min-width: 0`.

## Mục lục

- [1. Trục và thuật ngữ](#1-trục-và-thuật-ngữ)
- [2. Thuộc tính của container](#2-thuộc-tính-của-container)
- [3. Thuộc tính của item](#3-thuộc-tính-của-item)
- [4. Thuật toán chia không gian](#4-thuật-toán-chia-không-gian)
- [5. Mẫu layout hay dùng](#5-mẫu-layout-hay-dùng)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)

## 1. Trục và thuật ngữ

```mermaid
flowchart TB
  CS["cross-start"]
  subgraph F["flex-direction: row"]
    direction LR
    MS(["main-start"]) --> I1["item"] --> I2["item"] --> I3["item"] -->|main axis| ME(["main-end"])
  end
  CE["cross-end"]
  CS -->|cross axis| F
  F --> CE
```

| Thuật ngữ | Nghĩa |
|---|---|
| Flex container / item | Phần tử có `display: flex` / con trực tiếp của nó |
| Main axis | Trục xếp item, đổi theo `flex-direction` (không phải lúc nào cũng ngang) |
| Cross axis | Vuông góc với main |
| Main size / cross size | Kích thước item theo từng trục |

## 2. Thuộc tính của container

```css
.container {
  display: flex;                 /* hoặc inline-flex */
  flex-direction: row;           /* row | row-reverse | column | column-reverse */
  flex-wrap: nowrap;             /* nowrap | wrap | wrap-reverse */
  flex-flow: row wrap;           /* gộp direction + wrap */
  justify-content: flex-start;   /* main axis */
  align-items: stretch;          /* cross axis, từng dòng */
  align-content: normal;         /* cross axis, phân bố các dòng */
  gap: 1rem 2rem;                /* row-gap column-gap */
}
```

| `flex-direction` | Hướng |
|---|---|
| `row` (mặc định) | Theo chiều chữ viết, trái → phải với tiếng Việt |
| `row-reverse` | Phải → trái |
| `column` | Trên → dưới |
| `column-reverse` | Dưới → trên |

| `flex-wrap` | |
|---|---|
| `nowrap` (mặc định) | Một dòng, item bị co |
| `wrap` | Không đủ chỗ thì xuống dòng |
| `wrap-reverse` | Dòng mới nằm **phía trên** |

| `justify-content` | Phân bố khoảng trống theo main |
|---|---|
| `flex-start` | Dồn về main-start (khác `row-reverse`: reverse đảo cả thứ tự) |
| `flex-end` | Dồn về main-end |
| `center` | Giữa |
| `space-between` | Đầu cuối sát mép, khoảng giữa bằng nhau |
| `space-around` | Mỗi item có khoảng hai bên bằng nhau, nên mép ngoài bằng nửa khoảng giữa |
| `space-evenly` | Mọi khoảng, kể cả mép, bằng nhau |

| `align-items` | Theo cross |
|---|---|
| `stretch` (hành vi mặc định) | Kéo đầy dòng, **trừ khi** item có `height`/`width` riêng hoặc margin `auto` |
| `flex-start` / `flex-end` | Sát cross-start / cross-end |
| `center` | Giữa |
| `baseline` | Thẳng đường cơ sở của chữ |

`align-content` (`flex-start | flex-end | center | space-between | space-around | space-evenly | stretch`) chỉ có ý nghĩa khi `flex-wrap` cho phép nhiều dòng.

`justify-items` / `justify-self` **không** áp dụng cho flex, dùng margin auto.

## 3. Thuộc tính của item

| Property | Mặc định | Tác dụng |
|---|---|---|
| `order` | `0` | Đổi thứ tự **hiển thị**, không đổi thứ tự đọc/Tab |
| `flex-grow` | `0` | Phần khoảng **dư** được nhận |
| `flex-shrink` | `1` | Mức co khi **thiếu**. `0` là không co |
| `flex-basis` | `auto` | Kích thước xuất phát theo main. `auto` thì lấy `width`/`height`, không có thì theo nội dung |
| `align-self` | `auto` | Ghi đè `align-items` cho riêng item |

Shorthand `flex`:

| Viết | Tương đương | Dùng khi |
|---|---|---|
| `flex: initial` | `0 1 auto` | Mặc định: không giãn, được co |
| `flex: auto` | `1 1 auto` | Giãn/co, có tính kích thước nội dung |
| `flex: none` | `0 0 auto` | Cứng |
| `flex: 1` | `1 1 0%` | Chia đều bất kể nội dung |
| `flex: 2` | `2 1 0%` | Gấp đôi phần của `flex: 1` |

## 4. Thuật toán chia không gian

**Khi dư** (container 600px, ba item basis 100px, grow 1, 1, 2):

- Dư = 600 − 300 = 300px. Tổng grow = 4.
- Kết quả: 100+75, 100+75, 100+150 = **175, 175, 250**.

`flex-grow: 2` không làm item rộng gấp đôi, chỉ **nhận phần dư gấp đôi**. Muốn đúng tỷ lệ thì basis phải 0 (`flex: 2`).

**Khi thiếu** (container 400px, item A basis 300px shrink 1, B basis 200px shrink 1):

- Thiếu 100px. Trọng số = shrink × basis: A = 300, B = 200.
- A co 100 × 300/500 = 60 → **240px**. B co 40 → **160px**.

Item to co nhiều hơn để không item nào bị bóp về 0 trước.

```mermaid
flowchart TD
    A["Tính flex base size"] --> B{"Tổng so với container"}
    B -- "dư" --> G["chia theo flex-grow"]
    B -- "thiếu" --> S["co theo shrink nhân basis"]
    G --> C["kẹp theo min/max, phân bổ lại"]
    S --> C
    C --> D["căn chỉnh justify và align"]
```

## 5. Mẫu layout hay dùng

```css
/* Căn giữa tuyệt đối */
.center { display: flex; justify-content: center; align-items: center; min-height: 100dvh; }

/* Đẩy một nhóm sang phải */
.toolbar { display: flex; gap: .5rem; }
.toolbar .logout { margin-inline-start: auto; }

/* Footer luôn ở đáy */
body { display: flex; flex-direction: column; min-height: 100dvh; margin: 0; }
main { flex: 1; }

/* Card tự xuống hàng */
.cards { display: flex; flex-wrap: wrap; gap: 1rem; }
.cards > * { flex: 1 1 16rem; }   /* hàng cuối có thể giãn rộng hơn: cần thẳng cột thì dùng grid */

/* Sidebar cố định, nội dung co giãn */
.layout { display: flex; }
.sidebar { flex: 0 0 16rem; }
.content { flex: 1; min-width: 0; }
```

`gap` cho flex đã Widely từ lâu, không cần hack margin âm.

## 6. Lỗi thường gặp

**Chữ dài làm vỡ layout**

```css
/* ❌ item không co dưới min-content, ellipsis không chạy */
.name { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* ✅ */
.name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
```

Trong `column`, tương tự cần `min-height: 0` để vùng con cuộn được.

**Ảnh méo** vì `align-items: stretch`: thêm `align-self: flex-start` hoặc `object-fit`.

**Căn giữa rồi mất phần đầu khi tràn:**

```css
.center { justify-content: safe center; }  /* tràn thì quay về start */
/* hoặc margin: auto trên item */
```

**`width: 100px` mà item vẫn nhỏ hơn**: `flex-shrink` mặc định 1. Đặt `flex-shrink: 0`.

## Câu hỏi phỏng vấn

> [!question]- flex-grow, flex-shrink, flex-basis khác gì?
> basis là kích thước xuất phát, grow chia phần dư, shrink chia phần thiếu (nhân với basis).

> [!question]- Khi nào flex, khi nào grid?
> Một chiều, kích thước do nội dung quyết định: flex. Hai chiều, cần thẳng hàng thẳng cột: grid. Xem [Grid](08-grid-and-subgrid.md).

## Tham khảo

- [MDN: Flexbox](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Flexible_box_layout)
- [CSS Flexible Box Layout Module](https://www.w3.org/TR/css-flexbox-1/)
- [web.dev: Learn CSS, Flexbox](https://web.dev/learn/css/flexbox)

---

[← Position](06-position-and-stacking-context.md) · [Grid và subgrid →](08-grid-and-subgrid.md)
