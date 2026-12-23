---
title: "Câu hỏi phỏng vấn HTML và CSS"
status: done
---

# Câu hỏi phỏng vấn HTML và CSS

> [!summary] Tóm tắt 30 giây
> - Trả lời theo khung: **định nghĩa một câu → cơ chế → ví dụ → đánh đổi**.
> - Mỗi câu có link tới bài giải thích đầy đủ.

## Mục lục

- [HTML](#html)
- [CSS nền tảng](#css-nền-tảng)
- [Layout](#layout)
- [Responsive và animation](#responsive-và-animation)
- [Kiến trúc và công cụ](#kiến-trúc-và-công-cụ)
- [Bài tập tình huống](#bài-tập-tình-huống)

## HTML

> [!question]- 1. Cấu trúc một file HTML gồm gì?
> `<!DOCTYPE html>`, `<html lang>`, `<head>` (charset, viewport, title, meta, link, script) và `<body>` (header, nav, main với section/article, aside, footer). [Chi tiết](01-html-document-and-semantics.md#1-khung-một-document)

> [!question]- 2. DOCTYPE dùng để làm gì?
> Bật no-quirks (standards) mode. Không phải thẻ HTML, không còn chọn phiên bản. Thiếu nó browser chạy quirks mode. [Chi tiết](01-html-document-and-semantics.md#2-doctype-và-các-chế-độ-render)

> [!question]- 3. Thẻ semantic là gì, ví dụ?
> Thẻ mô tả ý nghĩa thay vì hình thức: `header`, `nav`, `main`, `article`, `section`, `aside`, `footer`. Lợi cho accessibility, SEO, bảo trì. [Chi tiết](01-html-document-and-semantics.md#4-semantic-html)

> [!question]- 4. Inline khác block, ví dụ?
> Block xuống dòng, mặc định rộng hết containing block (`div`, `p`, `h1`, `ul`, `li`, `blockquote`). Inline nằm trong dòng, ôm nội dung, bỏ qua `width`/`height` (`span`, `a`, `strong`, `em`). `img` là inline nhưng là replaced element nên nhận kích thước. Đây là `display` mặc định, đổi được. [Chi tiết](01-html-document-and-semantics.md#5-content-model-inline-block-là-chuyện-của-css)

> [!question]- 5. img có hai thuộc tính chính nào, alt để làm gì?
> `src` (nguồn) và `alt` (văn bản thay thế cho người không thấy ảnh và khi ảnh lỗi). Ảnh trang trí dùng `alt=""`. Nên có thêm `width`/`height` để tránh layout shift.

> [!question]- 6. svg và canvas khác nhau thế nào?
> SVG: vector, mỗi hình là node DOM, gắn sự kiện dễ, sắc nét khi phóng. Canvas: bitmap, vẽ bằng JS, không giữ đối tượng, hợp số lượng lớn và game. [Chi tiết](01-html-document-and-semantics.md#6-ảnh-media-svg-và-canvas)

> [!question]- 7. label dùng để làm gì?
> Đặt tên cho control, bấm nhãn thì focus/toggle control. Liên kết bằng `for` = `id` hoặc bọc control. [Chi tiết](02-forms.md#2-label)

> [!question]- 8. form dùng để làm gì?
> Gom input và gửi lên server: `action`, `method` (GET trên URL, POST trong body), `target` (`_self`, `_blank`, `_parent`, `_top`), `enctype`. [Chi tiết](02-forms.md#1-form-gửi-dữ-liệu-thế-nào)

> [!question]- 9. Icon bằng SVG và bằng class (icon font) khác gì?
> SVG là hình vector: nhiều màu, style từng path, chỉ tải cái dùng. Icon font gắn qua class: dễ dùng, một màu, tải cả font. Lấy SVG từ Lucide, Heroicons, Material Symbols, Font Awesome, Iconmonstr. [Chi tiết](01-html-document-and-semantics.md#6-ảnh-media-svg-và-canvas)

> [!question]- 10. Làm sao làm modal đúng chuẩn?
> `<dialog>` + `showModal()`: top layer, focus, Esc, phần sau inert. [Chi tiết](01-html-document-and-semantics.md#8-phần-tử-tương-tác-có-sẵn)

## CSS nền tảng

> [!question]- 11. Kể các đơn vị CSS.
> Tuyệt đối: `px`, `pt`, `cm`… Tương đối: `%`, `em`, `rem`, `ch`, `lh`, `vw`, `vh`, `dvh`, `cqi`, `fr`. [Chi tiết](09-units-and-responsive-design.md)

> [!question]- 12. Property nào được kế thừa?
> Chủ yếu nhóm chữ: `color`, `font-*`, `line-height`, `text-align`, `letter-spacing`, `visibility`, `cursor`, custom property. [Chi tiết](04-cascade-layers-and-specificity.md#7-kế-thừa)

> [!question]- 13. Có những cách nào chọn element?
> Tên thẻ, id, class, attribute, con cháu/con trực tiếp, anh em, pseudo-class, pseudo-element. [Chi tiết](04-cascade-layers-and-specificity.md#1-các-loại-selector)

> [!question]- 14. Pseudo-class và pseudo-element?
> `:hover`, `:active`, `:focus`, `:first-child`, `:last-child` chọn theo trạng thái/vị trí. `::before`, `::after`, `::first-line`, `::first-letter` chọn hoặc tạo một phần. [Chi tiết](04-cascade-layers-and-specificity.md#2-pseudo-class-và-pseudo-element)

> [!question]- 15. So sánh ::before và ::after.
> Cùng tạo hộp ảo bên trong phần tử, cần `content`. `before` ở đầu, `after` ở cuối và vẽ đè lên `before`. Không dùng được trên `img`, `input`.

> [!question]- 16. Thứ tự ưu tiên CSS?
> `!important` → inline → layer → id → class/attribute/pseudo-class → element → khai báo sau. Với `!important`, thứ tự layer đảo ngược. [Chi tiết](04-cascade-layers-and-specificity.md#3-thuật-toán-cascade)

> [!question]- 17. Giải thích box model.
> Content, padding, border, margin. [Chi tiết](05-box-model.md)

> [!question]- 18. box-sizing: content-box và border-box?
> Với `width: 100px; padding: 10px; border: 5px`: content-box hiển thị rộng **130px**, border-box **100px**.

> [!question]- 19. Margin collapsing là gì?
> Margin dọc chạm nhau của block gộp thành một. Flex/grid item không collapse. [Chi tiết](05-box-model.md#4-margin-collapsing)

> [!question]- 20. Vendor prefix là gì?
> Tiền tố `-webkit-`, `-moz-`, `-ms-`, `-o-` cho bản thử nghiệm. Nay để Autoprefixer/Lightning CSS lo. [Chi tiết](11-modern-css-and-html-baseline.md#9-vendor-prefix)

## Layout

> [!question]- 21. Các giá trị position và z-index?
> `static`, `relative`, `absolute`, `fixed`, `sticky`. `z-index` xếp lớp trong cùng stacking context, áp cho phần tử positioned và flex/grid item. [Chi tiết](06-position-and-stacking-context.md)

> [!question]- 22. Flexbox là gì, dùng khi nào?
> Layout một chiều tự co giãn theo main/cross axis: navigation, card content, action list. [Chi tiết](07-flexbox.md)

> [!question]- 23. flex-grow, flex-shrink, flex-basis?
> basis: kích thước xuất phát (mặc định `auto`). grow: chia phần dư (mặc định 0). shrink: chia phần thiếu theo `shrink × basis` (mặc định 1). [Chi tiết](07-flexbox.md#4-thuật-toán-chia-không-gian)

> [!question]- 24. Grid gồm gì?
> Container, item, track (cột/hàng), gap, line. Đặt item bằng `grid-column: start / end`, `grid-area`. [Chi tiết](08-grid-and-subgrid.md)

> [!question]- 25. float là gì?
> `left`, `right`, `none`: đẩy phần tử sang bên, nội dung chảy quanh. Cha cần `display: flow-root`. [Chi tiết](05-box-model.md#6-float)

> [!question]- 26. Căn giữa một div bằng những cách nào?
> ```css
> .a { display: grid; place-items: center; }
> .b { display: flex; justify-content: center; align-items: center; }
> .c { width: fit-content; margin-inline: auto; }              /* chỉ ngang */
> .d { position: absolute; inset: 0; margin: auto; width: 10rem; height: 5rem; }
> ```

## Responsive và animation

> [!question]- 27. Responsive là gì, media query viết thế nào?
> Một codebase thích nghi nhiều màn hình: layout linh hoạt, ảnh linh hoạt, media/container query. `@media (width <= 600px) { … }`. [Chi tiết](09-units-and-responsive-design.md)

> [!question]- 28. Mobile first khác desktop first?
> Style gốc cho màn nhỏ + `min-width`, hay gốc cho màn lớn + `max-width`. [Chi tiết](09-units-and-responsive-design.md#5-mobile-first-và-desktop-first)

> [!question]- 29. Breakpoint thường dùng?
> Mobile 320-480, tablet 768-1024, desktop 1280-1920. Đặt theo nội dung, không theo thiết bị.

> [!question]- 30. transition khác animation?
> Transition cần thay đổi giá trị để chạy, hai trạng thái. Animation dùng `@keyframes`, nhiều mốc, lặp, tự chạy. [Chi tiết](10-transitions-animations-view-transitions.md#4-transition-hay-animation)

> [!question]- 31. Các thuộc tính animation?
> name, duration, timing-function, delay, iteration-count, direction, fill-mode, play-state.

> [!question]- 32. Transform gồm những hàm nào?
> `translate`, `rotate`, `scale`, `skew`, `matrix`, gốc đặt bằng `transform-origin`.

## Kiến trúc và công cụ

> [!question]- 33. select/option có style giống design được không?
> Ô đóng thì được. Danh sách: hạn chế, trừ khi dùng `appearance: base-select` (chưa đủ browser) hoặc thư viện headless. [Chi tiết](02-forms.md#6-style-control-radio-checkbox-select)

> [!question]- 34. radio có style được không, đổi màu khi chọn bằng gì?
> `appearance: none` rồi style `:checked`, hoặc `accent-color`.

> [!question]- 35. BEM ưu nhược điểm?
> [Chi tiết](12-css-architecture.md#2-bem)

> [!question]- 36. SCSS có những tính năng gì?
> Variables, nesting, partials, mixins, functions, extends, operators, control directives. `@import` đã deprecated, dùng `@use`. [Chi tiết](12-css-architecture.md#3-scss-dart-sass-2)

## Bài tập tình huống

> [!question]- Dropdown bị cắt trong bảng có overflow: auto?
> `absolute` bị scroll container cắt. Dùng `popover` (top layer) + anchor positioning, hoặc portal + Floating UI.

> [!question]- z-index 9999 mà vẫn bị header đè?
> Tổ tiên tạo stacking context có thứ hạng thấp hơn header. Tìm `transform`, `opacity`, `z-index` ở tổ tiên.

> [!question]- Tiêu đề dài làm nút trong flex row bị đẩy ra ngoài?
> `min-width: 0` cho item chứa chữ, `flex-shrink: 0` cho nút.

> [!question]- Trang mobile bị cuộn ngang?
> Tìm phần tử rộng hơn viewport: `100vw`, width px cố định, ảnh không `max-width`, chuỗi dài (`overflow-wrap: anywhere`), content-box + padding.

## Tham khảo

- [web.dev: Learn HTML](https://web.dev/learn/html), [Learn CSS](https://web.dev/learn/css)
- [MDN Web Docs](https://developer.mozilla.org/)

---

[← Kiến trúc CSS](12-css-architecture.md) · [Phần tiếp: Performance và SEO →](../performance-seo/01-browser-rendering-pipeline.md)
