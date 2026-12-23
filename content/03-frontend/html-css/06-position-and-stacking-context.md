---
title: "Position, stacking context, top layer và anchor positioning"
status: done
---

# Position, stacking context, top layer và anchor positioning

> [!summary] Tóm tắt 30 giây
> - `static`, `relative`, `absolute`, `fixed`, `sticky`. Điểm mấu chốt là **containing block** của phần tử.
> - `absolute` neo vào tổ tiên gần nhất **đã positioned** (mọi giá trị khác `static`), không chỉ `relative`.
> - `z-index` chỉ so sánh **trong cùng stacking context**. `z-index: 9999` không thoát được context của cha.
> - `<dialog>` modal và `popover` nằm ở **top layer**, trên mọi z-index.

## Mục lục

- [1. Năm giá trị position](#1-năm-giá-trị-position)
- [2. Containing block](#2-containing-block)
- [3. Sticky](#3-sticky)
- [4. Stacking context và z-index](#4-stacking-context-và-z-index)
- [5. Top layer](#5-top-layer)
- [6. Anchor positioning](#6-anchor-positioning)

## 1. Năm giá trị position

| Giá trị | Còn giữ chỗ trong flow | Toạ độ tính theo | `top/left…` |
|---|---|---|---|
| `static` (mặc định) | Có | | Bị bỏ qua |
| `relative` | Có | Vị trí gốc của chính nó | Dịch chuyển hình vẽ |
| `absolute` | **Không** | Containing block: tổ tiên positioned gần nhất | Có |
| `fixed` | **Không** | Viewport (trừ ngoại lệ ở mục 2) | Có |
| `sticky` | Có | Scroll container gần nhất | Ngưỡng dính |

```css
.box {
  position: relative;
  top: 100px;   /* xuống 100px so với chỗ cũ, chỗ cũ vẫn bị giữ */
  left: 100px;
  width: 100px;
  height: 100px;
  background: orange;
}

.card { position: relative; }          /* làm mốc */
.card .badge {
  position: absolute;
  inset-block-start: -0.5rem;
  inset-inline-end: -0.5rem;
}

.backdrop { position: fixed; inset: 0; }  /* phủ màn hình */
```

> [!note] Comment trong CSS
> CSS chỉ có `/* */`. Viết `// ghi chú` làm hỏng declaration kế tiếp.

Phần tử `absolute` không khai báo `inset` sẽ đứng ở **static position** (chỗ nó lẽ ra nằm), không phải góc trên trái của cha. Vì bị rút khỏi flow, anh em dàn như không có nó.

## 2. Containing block

```mermaid
flowchart TD
    A{"position của phần tử"} -- "static, relative, sticky" --> B["content box của tổ tiên block gần nhất"]
    A -- "absolute" --> C{"có tổ tiên positioned?"}
    C -- "có" --> D["padding box của tổ tiên đó"]
    C -- "không" --> E["initial containing block"]
    A -- "fixed" --> F{"tổ tiên có transform, filter...?"}
    F -- "không" --> G["viewport"]
    F -- "có" --> H["padding box của tổ tiên đó"]
```

Những thứ biến một tổ tiên thành containing block cho cả `fixed`: `transform`, `translate`, `scale`, `rotate`, `perspective`, `filter`, `backdrop-filter`, `contain: layout/paint`, `content-visibility: auto`, `container-type` (theo đặc tả containment, hãy kiểm tra trên browser mục tiêu), và `will-change` của các property trên.

Đây là lý do "modal fixed bị nhốt trong card đang có hiệu ứng hover transform". Cách sửa: dùng `<dialog>`/`popover`, hoặc portal ra `body`.

## 3. Sticky

Sticky đi theo flow (như relative) cho tới khi cuộn chạm ngưỡng thì "dính" lại, và **bị đẩy đi khi cha của nó cuộn hết**.

```css
header { position: sticky; top: 0; z-index: 10; }
thead th { position: sticky; top: 0; background: white; }
.sidebar { position: sticky; top: 1rem; align-self: start; }
```

Sticky không chạy, kiểm tra:

| Nguyên nhân | Sửa |
|---|---|
| Không đặt `top`/`bottom`/`inset-*` | Đặt ngưỡng |
| Tổ tiên có `overflow: hidden/auto/scroll` | Nó thành scroll container. Dùng `overflow: clip` |
| Cha chỉ cao bằng chính phần tử | Không còn chỗ để dính |
| Flex/grid item bị stretch cao bằng cột | `align-self: start` |

Sticky hiện đã **Widely available**. Lưu ý cũ "không hỗ trợ IE và Edge đời đầu nên không khuyến khích" đã lỗi thời: IE đã ngừng hỗ trợ từ 2022.

## 4. Stacking context và z-index

Trục z vuông góc màn hình. Phần tử có `z-index` cao hơn đè lên phần tử thấp hơn **trong cùng stacking context**. Một context được vẽ như **một khối duy nhất** trong context cha.

`z-index` áp dụng cho phần tử positioned **và cả flex item, grid item** (dù `position: static`).

Tạo stacking context mới:

| Điều kiện |
|---|
| Root `<html>` |
| `position: relative/absolute` + `z-index` khác `auto` |
| `position: fixed` hoặc `sticky` (kể cả không có z-index) |
| Flex/grid item có `z-index` khác `auto` |
| `opacity < 1` |
| `transform`, `translate`, `scale`, `rotate`, `filter`, `backdrop-filter`, `perspective`, `clip-path`, `mask` khác `none` |
| `mix-blend-mode` khác `normal` |
| `isolation: isolate` |
| `will-change` của property tạo context, `contain: layout/paint`, `container-type` |

```html
<div class="a">A (z 1)
  <div class="tooltip">tooltip (z 9999)</div>
</div>
<div class="b">B (z 2)</div>

<style>
  .a { position: relative; z-index: 1; }
  .b { position: relative; z-index: 2; }
  .tooltip { position: absolute; z-index: 9999; }
</style>
```

```mermaid
flowchart TD
    R["root context"] --> A["A: z=1"]
    R --> B["B: z=2"]
    A --> T["tooltip: z=9999, chỉ có giá trị bên trong A"]
```

B vẫn đè tooltip vì so sánh ở root là 1 với 2.

Thứ tự vẽ trong một context (dưới → trên): nền của context → con `z-index` âm → block trong flow → float → inline → positioned `z-index: auto/0` → `z-index` dương.

```css
/* Chủ động cô lập z-index của một component */
.component { isolation: isolate; }

/* Thang z-index có tên thay vì số ngẫu nhiên */
:root { --z-dropdown: 10; --z-sticky: 20; --z-toast: 30; }
```

## 5. Top layer

`dialog.showModal()`, popover đang mở, fullscreen được đưa lên **top layer**: trên mọi stacking context, không bị `overflow` hay `transform` của tổ tiên cắt. Thứ mở sau nằm trên. Không cần z-index, có `::backdrop`.

## 6. Anchor positioning

Đặt tooltip/dropdown bám theo một phần tử khác **không cần JavaScript**. **Baseline Newly từ 12/2026** (Chrome/Edge, Firefox, Safari đều đã có ở bản mới), nên dự án còn hỗ trợ bản cũ vẫn cần fallback hoặc thư viện như Floating UI.

```html
<button popovertarget="tip" class="trigger">Chi tiết</button>
<div id="tip" popover class="tip">Nội dung giải thích</div>
```

```css
.trigger { anchor-name: --trigger; }

.tip {
  position: fixed;
  position-anchor: --trigger;
  inset: auto;                      /* bỏ căn giữa mặc định của popover */
  margin: .5rem 0;
  position-area: bottom;            /* ô phía dưới anchor */
  position-try-fallbacks: flip-block, flip-inline; /* tự lật khi thiếu chỗ */
  min-width: anchor-size(width);
}
```

| Property | Vai trò |
|---|---|
| `anchor-name` | Đặt tên cho phần tử làm mốc |
| `position-anchor` | Phần tử positioned chọn mốc |
| `position-area` | Chọn ô trong lưới 3×3 quanh mốc |
| `anchor()` | Lấy toạ độ cạnh của mốc để dùng trong `top/left` |
| `anchor-size()` | Lấy kích thước mốc |
| `position-try-fallbacks` | Phương án khi tràn |
| `position-visibility` | Ẩn khi mốc bị cuộn khuất |

Fallback:

```css
@supports not (anchor-name: --a) {
  .tip { inset: auto 1rem 1rem 1rem; }  /* hiện như bottom sheet */
}
```

## Lỗi thường gặp

- ❌ Tăng z-index lên 999999. ✅ Tìm tổ tiên tạo stacking context (DevTools → Elements, tab Layers/3D view).
- ❌ `absolute` rồi quên đặt `position: relative` cho cha: bay ra góc trang.
- ❌ `fixed` bên trong phần tử có transform.
- ❌ Header sticky che anchor link. ✅ `scroll-margin-top` trên target.

## Câu hỏi phỏng vấn

> [!question]- Phân biệt relative, absolute, fixed, sticky.
> relative dịch so với chính nó và giữ chỗ. absolute rời flow, neo vào tổ tiên positioned. fixed rời flow, neo viewport. sticky ở trong flow tới ngưỡng cuộn thì dính trong phạm vi cha.

> [!question]- z-index là gì, vì sao đôi khi không có tác dụng?
> Thứ tự xếp theo trục z. Vô hiệu khi phần tử không positioned và không phải flex/grid item, hoặc khi nó bị nhốt trong stacking context có thứ hạng thấp.

## Tham khảo

- [MDN: Stacking context](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context)
- [MDN: position](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position)
- [Chrome: CSS anchor positioning](https://developer.chrome.com/docs/css-ui/anchor-positioning-api)

---

[← Box model](05-box-model.md) · [Flexbox →](07-flexbox.md)
