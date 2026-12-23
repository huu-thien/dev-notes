---
title: "Accessibility (a11y)"
status: done
---

# Accessibility (a11y)

> [!summary] Tóm tắt 30 giây
> - Chuẩn tham chiếu: **WCAG 2.2**, mức thường yêu cầu là **AA**. Bốn nguyên tắc **POUR**: Perceivable, Operable, Understandable, Robust.
> - Quy tắc số một của ARIA: **dùng HTML native trước**. ARIA chỉ đổi cái screen reader nghe, không thêm hành vi.
> - Mọi thứ làm được bằng chuột phải làm được bằng bàn phím, và focus phải nhìn thấy.
> - Tool tự động chỉ bắt được một phần lỗi. Phải tự Tab qua trang và nghe bằng screen reader.

## Mục lục

- [1. Vì sao và chuẩn nào](#1-vì-sao-và-chuẩn-nào)
- [2. Accessibility tree](#2-accessibility-tree)
- [3. ARIA](#3-aria)
- [4. Bàn phím và focus](#4-bàn-phím-và-focus)
- [5. Ẩn nội dung đúng cách](#5-ẩn-nội-dung-đúng-cách)
- [6. Màu, chữ, chuyển động](#6-màu-chữ-chuyển-động)
- [7. Nội dung động và SPA](#7-nội-dung-động-và-spa)
- [8. Kiểm thử](#8-kiểm-thử)

## 1. Vì sao và chuẩn nào

Người dùng có thể mù, mắt kém, mù màu, điếc, khó vận động tay, khó tập trung, hoặc đơn giản là đang cầm điện thoại một tay dưới nắng. Nhiều nơi còn là yêu cầu pháp lý (ví dụ European Accessibility Act áp dụng từ 28/06/2025).

| Mức WCAG | Ý nghĩa | Ví dụ tiêu chí |
|---|---|---|
| A | Tối thiểu | Có text thay thế, dùng được bằng bàn phím |
| **AA** | Mức hợp đồng/luật thường yêu cầu | Tương phản 4.5:1, focus nhìn thấy, target tối thiểu 24×24 CSS px |
| AAA | Cao nhất, khó đạt toàn site | Tương phản 7:1 |

WCAG 2.2 thêm so với 2.1 (chọn lọc): **Focus Not Obscured** (2.4.11), **Dragging Movements** (2.5.7: kéo thả phải có cách thay thế), **Target Size Minimum** (2.5.8), **Redundant Entry** (3.3.7), **Accessible Authentication** (3.3.8). WCAG 3.0 còn là bản nháp.

## 2. Accessibility tree

Browser dựng thêm một cây từ DOM + CSS cho công nghệ hỗ trợ. Mỗi node có:

| Thuộc tính | Câu hỏi | Nguồn |
|---|---|---|
| **Role** | Đây là cái gì? | Thẻ hoặc `role` |
| **Name** | Tên gì? | `aria-labelledby` → `aria-label` → label/nội dung/`alt` → `title` (thứ tự ưu tiên) |
| **State / Value** | Đang thế nào? | `checked`, `disabled`, `aria-expanded`… |
| **Description** | Giải thích thêm | `aria-describedby` |

```mermaid
flowchart LR
    D["DOM + CSS"] --> A["Accessibility tree"]
    A --> API["API của hệ điều hành"]
    API --> SR["Screen reader, switch, voice control"]
```

DevTools → Elements → tab Accessibility cho xem cây này.

## 3. ARIA

Năm quy tắc (rút gọn): dùng native trước, không đổi ngữ nghĩa native, mọi widget ARIA phải dùng được bằng bàn phím, không `aria-hidden` lên phần tử focus được, mọi control tương tác phải có tên.

```html
<!-- ❌ role="button" không cho Enter/Space, không focus được -->
<div role="button">Lưu</div>

<!-- ❌ phải tự viết lại mọi thứ button đã có -->
<div role="button" tabindex="0" onclick="save()"
     onkeydown="if (event.key === 'Enter' || event.key === ' ') save()">Lưu</div>

<!-- ✅ -->
<button type="button" onclick="save()">Lưu</button>
```

| Attribute | Dùng khi |
|---|---|
| `aria-label` | Tên cho control chỉ có icon |
| `aria-labelledby` | Lấy tên từ phần tử đang hiển thị (ưu tiên hơn `aria-label`) |
| `aria-expanded` | Nút đóng/mở vùng khác |
| `aria-current="page"` | Link của trang hiện tại |
| `aria-pressed` | Nút bật/tắt |
| `aria-invalid`, `aria-describedby` | Ô nhập bị lỗi và thông báo lỗi |
| `aria-live`, `role="status"`, `role="alert"` | Thông báo thay đổi |

> [!tip] "No ARIA is better than bad ARIA"
> Widget phức tạp (combobox, tabs, tree) làm theo [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) hoặc dùng thư viện headless đã kiểm thử.

Ví dụ disclosure:

```html
<button type="button" aria-expanded="false" aria-controls="filters">Bộ lọc</button>
<div id="filters" hidden>…</div>
<script type="module">
  const btn = document.querySelector('[aria-controls="filters"]');
  const panel = document.querySelector('#filters');
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    panel.hidden = open;
  });
</script>
```

Với HTML hiện đại, `<button popovertarget>` tự quản lý trạng thái expanded mà không cần script.

## 4. Bàn phím và focus

| Phím | Kỳ vọng |
|---|---|
| Tab / Shift+Tab | Đi qua các control theo thứ tự DOM |
| Enter | Kích hoạt link, button |
| Space | Kích hoạt button, toggle checkbox |
| Phím mũi tên | Di chuyển **bên trong** widget (radio group, tabs, menu) |
| Esc | Đóng dialog, popover, menu |

| `tabindex` | Nghĩa |
|---|---|
| `0` | Đưa vào thứ tự Tab theo vị trí DOM |
| `-1` | Chỉ focus bằng script |
| `> 0` | ❌ Phá thứ tự toàn trang, không dùng |

```css
/* ❌ người dùng bàn phím mất dấu */
:focus { outline: none; }

/* ✅ chỉ hiện khi browser cho rằng cần (thường là bàn phím) */
:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }

/* Header sticky không che phần tử đang focus (WCAG 2.4.11) */
html { scroll-padding-block-start: 5rem; }
```

**Skip link** để bỏ qua menu:

```css
.skip-link { position: absolute; inset-block-start: -10rem; }
.skip-link:focus { inset-block-start: .5rem; }
```

**Modal**: `showModal()` đã lo đưa focus vào, làm phần còn lại `inert`, đóng bằng Esc, trả focus khi đóng. Tự viết modal thì phải tự làm cả bốn việc, thuộc tính `inert` (Widely) giúp khoá vùng phía sau.

Thứ tự hiển thị phải khớp thứ tự DOM. `order`, `flex-direction: row-reverse`, grid placement chỉ đổi mắt nhìn, không đổi thứ tự Tab/đọc.

## 5. Ẩn nội dung đúng cách

| Kỹ thuật | Nhìn thấy | Screen reader | Focus được |
|---|---|---|---|
| `display: none` / `hidden` | Không | Không | Không |
| `visibility: hidden` | Không (giữ chỗ) | Không | Không |
| `opacity: 0` | Không | **Có** | **Có** |
| `.sr-only` | Không | Có | Có |
| `aria-hidden="true"` | **Có** | Không | Có (nguy hiểm) |
| `inert` | Có | Không | Không |

```css
.sr-only {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
```

## 6. Màu, chữ, chuyển động

| Yêu cầu AA | Ngưỡng |
|---|---|
| Chữ thường | 4.5:1 |
| Chữ lớn (≥ 24px, hoặc ≥ 18.66px đậm) | 3:1 |
| Viền control, icon có nghĩa, focus indicator | 3:1 |
| Zoom chữ | 200% không mất nội dung |
| Reflow | Rộng 320 CSS px không cuộn ngang |

- Không truyền thông tin **chỉ bằng màu**: lỗi cần thêm icon và chữ.
- Dùng `rem` cho font-size để tôn trọng cỡ chữ người dùng.
- `contrast-color()` (Newly 04/2026) tự chọn chữ đen hoặc trắng trên một nền, nhưng vẫn phải kiểm tra tương phản với nền trung tính.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
    scroll-behavior: auto !important;
  }
}
```

Cách tốt hơn là chiều ngược lại: chỉ thêm chuyển động trong `@media (prefers-reduced-motion: no-preference)`. Ngoài ra có `prefers-color-scheme`, `prefers-contrast`, `forced-colors` (Windows High Contrast).

## 7. Nội dung động và SPA

Screen reader không tự biết DOM đổi. Live region phải **tồn tại sẵn** trước khi thay nội dung:

```html
<p role="status" id="status"></p>      <!-- polite: đợi đọc xong -->
<p role="alert" id="error"></p>        <!-- assertive: ngắt lời, chỉ cho lỗi quan trọng -->
```

```js
document.querySelector('#status').textContent = 'Tìm thấy 12 kết quả';
```

Chuyển trang trong SPA không reload nên cần: đổi `document.title`, đưa focus về heading hoặc `main`, hoặc thông báo qua live region. Next.js có route announcer sẵn.

```js
function afterNavigate(title) {
  document.title = title;
  const h1 = document.querySelector('main h1');
  h1.tabIndex = -1;
  h1.focus();
}
```

## 8. Kiểm thử

1. Rút chuột, dùng Tab/Enter/Space/Esc đi hết luồng chính.
2. Zoom 200% và 400%, thu viewport về 320px.
3. Lighthouse hoặc axe DevTools để bắt lỗi cơ học (thiếu tên, tương phản, id trùng).
4. Nghe bằng NVDA (Windows, miễn phí), VoiceOver (macOS/iOS), TalkBack (Android).
5. Bật reduced motion, forced colors.

> [!warning] Điểm Lighthouse 100 không có nghĩa là accessible
> Tool không biết `alt="image"` là vô nghĩa hay thứ tự đọc có hợp lý không.

## Lỗi thường gặp

- ❌ Icon button không có tên. ✅ `aria-label` hoặc text `.sr-only`.
- ❌ `aria-label` trên `div` không role: nhiều screen reader bỏ qua.
- ❌ Toast tự biến mất chứa thông tin duy nhất về lỗi.
- ❌ Tooltip chỉ mở bằng hover. ✅ Mở cả khi focus, đóng được bằng Esc.

## Câu hỏi phỏng vấn

> [!question]- Khi nào dùng ARIA?
> Khi HTML không có phần tử tương ứng (tabs, combobox, tree) hoặc cần bổ sung trạng thái/tên. Có phần tử native thì dùng native. ARIA không thêm hành vi bàn phím.

> [!question]- display: none, visibility: hidden, opacity: 0 khác gì về a11y?
> Hai cái đầu gỡ khỏi accessibility tree và thứ tự Tab. `opacity: 0` vẫn được đọc và vẫn bấm được.

## Tham khảo

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/)
- [MDN: Accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility)

---

[← Forms](02-forms.md) · [Cascade, layer, specificity →](04-cascade-layers-and-specificity.md)
