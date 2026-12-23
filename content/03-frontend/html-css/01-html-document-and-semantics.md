---
title: "HTML: cấu trúc document và semantic"
status: done
---

# HTML: cấu trúc document và semantic

> [!summary] Tóm tắt 30 giây
> - `<!DOCTYPE html>` không phải thẻ: nó bật **no-quirks mode**. Thiếu nó, browser giả lập hành vi của trình duyệt đời cũ.
> - HTML mô tả **ý nghĩa**, CSS mô tả **hình thức**. Chọn thẻ theo ý nghĩa thì được miễn phí keyboard, screen reader, SEO.
> - HTML parser **không bao giờ báo lỗi**: nó tự sửa theo quy tắc của HTML Standard, nên DOM có thể khác với source bạn viết.
> - `<script>` thường chặn parser. `defer` và `type="module"` chạy sau khi parse xong, `async` chạy ngay khi tải xong.

## Mục lục

- [1. Khung một document](#1-khung-một-document)
- [2. DOCTYPE và các chế độ render](#2-doctype-và-các-chế-độ-render)
- [3. Parser biến HTML thành DOM](#3-parser-biến-html-thành-dom)
- [4. Semantic HTML](#4-semantic-html)
- [5. Content model: inline, block là chuyện của CSS](#5-content-model-inline-block-là-chuyện-của-css)
- [6. Ảnh, media, SVG và canvas](#6-ảnh-media-svg-và-canvas)
- [7. Script: defer, async, module](#7-script-defer-async-module)
- [8. Phần tử tương tác có sẵn](#8-phần-tử-tương-tác-có-sẵn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Khung một document

```html
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Sổ tay frontend</title>
    <meta name="description" content="Ghi chú HTML, CSS, performance.">
    <link rel="stylesheet" href="/app.css">
    <script type="module" src="/app.js"></script>
  </head>
  <body>
    <a class="skip-link" href="#main">Bỏ qua điều hướng</a>

    <header>
      <a href="/">DevNotes</a>
      <nav aria-label="Chính">
        <ul>
          <li><a href="/html" aria-current="page">HTML</a></li>
          <li><a href="/css">CSS</a></li>
        </ul>
      </nav>
    </header>

    <main id="main">
      <article>
        <h1>Semantic HTML</h1>
        <p>Đăng ngày <time datetime="2026-12-22">22/12/2026</time></p>
        <section aria-labelledby="why">
          <h2 id="why">Vì sao cần</h2>
          <p>…</p>
        </section>
      </article>
      <aside aria-label="Bài liên quan">…</aside>
    </main>

    <footer>
      <p><small>© 2026 DevNotes</small></p>
    </footer>
  </body>
</html>
```

| Phần | Vì sao cần |
|---|---|
| `lang` | Screen reader chọn giọng đọc, browser chọn quy tắc ngắt từ, công cụ dịch nhận diện ngôn ngữ |
| `<meta charset="utf-8">` | Phải nằm trong 1024 byte đầu, nếu không parser có thể đoán sai encoding (lỗi chữ tiếng Việt) |
| `viewport` | Thiếu nó, mobile browser dựng trang ở bề rộng ảo (khoảng 980px) rồi thu nhỏ |
| `<title>` | Tên tab, tiêu đề kết quả tìm kiếm, thứ screen reader đọc đầu tiên |

> [!warning] Đừng khoá zoom
> `user-scalable=no` hoặc `maximum-scale=1` chặn người mắt kém phóng to, vi phạm WCAG 1.4.4.

## 2. DOCTYPE và các chế độ render

`<!DOCTYPE html>` (Document Type Declaration) là một chỉ dẫn cho parser, không phải phần tử. Ngày nay nó **không chọn phiên bản HTML** (HTML là một "Living Standard" không đánh số), nó chỉ quyết định chế độ render:

| Chế độ | Khi nào | Hành vi tiêu biểu |
|---|---|---|
| **No-quirks** (standards) | Có `<!DOCTYPE html>` | Theo đặc tả |
| **Limited-quirks** | Một số DOCTYPE XHTML/HTML 4 Transitional | Gần chuẩn, khác cách tính chiều cao dòng chứa ảnh trong bảng |
| **Quirks** | Không có DOCTYPE hoặc DOCTYPE cổ | Ví dụ `width` bao gồm cả padding và border, class/id không phân biệt hoa thường |

Kiểm tra: `document.compatMode` trả `"CSS1Compat"` (no-quirks hoặc limited) hoặc `"BackCompat"` (quirks).

## 3. Parser biến HTML thành DOM

```mermaid
flowchart LR
    B["Bytes"] --> C["Ký tự (decode)"]
    C --> T["Token"]
    T --> N["Node"]
    N --> D["DOM tree"]
    P["Preload scanner"] -. "tải sớm CSS, JS, ảnh" .-> B
```

Parser chạy tăng dần: nhận tới đâu dựng DOM tới đó, nên server stream HTML có thể hiển thị sớm. Khi parser bị chặn bởi script, **preload scanner** vẫn quét tiếp source để tải trước tài nguyên. Nó chỉ thấy những URL nằm trong HTML, không thấy ảnh khai báo trong CSS hay chèn bằng JS.

Parser tự sửa lỗi, đôi khi gây bất ngờ:

```html
<!-- Source -->
<p>Đoạn một <div>khối</div></p>
<table><tr><td>A</td></tr></table>

<!-- DOM thực tế -->
<p>Đoạn một </p><div>khối</div><p></p>
<table><tbody><tr><td>A</td></tr></tbody></table>
```

Đây là nguồn gốc kinh điển của **hydration mismatch** trong React/Next.js: HTML server gửi về bị parser sửa, DOM không còn khớp cây component.

## 4. Semantic HTML

Thẻ semantic nói lên **vai trò** của nội dung. Browser ánh xạ chúng sang role trong accessibility tree.

| Thẻ | Ý nghĩa | Role ngầm định |
|---|---|---|
| `<header>` | Phần mở đầu của trang hoặc của một article/section | `banner` khi không nằm trong `article`, `aside`, `main`, `nav`, `section` |
| `<nav>` | Cụm link điều hướng chính | `navigation` |
| `<main>` | Nội dung chính, chỉ một phần tử hiển thị trên trang | `main` |
| `<article>` | Nội dung tự đứng được (bài viết, comment, card sản phẩm) | `article` |
| `<section>` | Một phần theo chủ đề, thường có heading | `region` khi có accessible name |
| `<aside>` | Nội dung phụ, liên quan gián tiếp | `complementary` |
| `<footer>` | Phần chân: tác giả, bản quyền, link liên quan | `contentinfo` cùng điều kiện với `banner` |
| `<search>` | Vùng tìm kiếm hoặc lọc | `search` |

Chọn thẻ:

```mermaid
flowchart TD
    A["Khối nội dung"] --> B{"Đem sang nơi khác vẫn hiểu được?"}
    B -- "có" --> AR["article"]
    B -- "không" --> C{"Là cụm link điều hướng?"}
    C -- "có" --> NV["nav"]
    C -- "không" --> D{"Có tiêu đề riêng, là một phần của bài?"}
    D -- "có" --> SE["section"]
    D -- "không" --> DV["div"]
```

**Heading** tạo mục lục của trang. Người dùng screen reader nhảy theo heading, nên đi tuần tự `h1` → `h2` → `h3`, không chọn cấp theo cỡ chữ. "Document outline algorithm" (nhiều `h1` lồng trong `section` tự hạ cấp) **chưa từng được browser cài đặt** và đã bị gỡ khỏi HTML Standard.

Các thẻ nghĩa nhỏ hay bị thay bằng `<span>`:

| Thẻ | Dùng cho | Không nhầm với |
|---|---|---|
| `<strong>` / `<em>` | Quan trọng / nhấn giọng | `<b>` / `<i>`: chỉ tách kiểu chữ, không tăng mức quan trọng |
| `<time datetime>` | Ngày giờ máy đọc được | |
| `<figure>` + `<figcaption>` | Hình, code, bảng có chú thích | |
| `<ul>`, `<ol>`, `<dl>` | Danh sách, cặp thuật ngữ và mô tả | Chuỗi `<div>` |
| `<button>` / `<a href>` | Hành động / điều hướng | `<div onclick>` |

## 5. Content model: inline, block là chuyện của CSS

Cách nói quen thuộc "thẻ inline và thẻ block" thực ra là **giá trị `display` mặc định** trong stylesheet của browser, đổi được bằng CSS.

| | `display: inline` | `display: block` | `display: inline-block` |
|---|---|---|---|
| Xuống dòng | Không, nằm cùng dòng chữ | Có | Không |
| Bề rộng mặc định | Ôm nội dung | Chiếm hết containing block | Ôm nội dung |
| `width`, `height` | Bị bỏ qua | Có tác dụng | Có tác dụng |
| Margin dọc | Không đẩy dòng | Có | Có |
| Ví dụ mặc định | `span`, `a`, `strong`, `em` | `div`, `p`, `h1`, `ul`, `li` (`list-item`), `blockquote` | `button`, `input` |

`img`, `video`, `input` là **replaced element**: mặc định `inline` nhưng vẫn nhận `width`/`height`. `br` không phải hộp bình thường, chỉ ngắt dòng.

Phía HTML có quy tắc riêng gọi là **content model**, CSS không đổi được:

- `<p>` chỉ chứa phrasing content, không chứa `<div>`.
- `<a>` và `<button>` không được chứa phần tử tương tác khác (không lồng link trong button).
- Con trực tiếp của `<ul>`/`<ol>` là `<li>` (hoặc `script`, `template`).

## 6. Ảnh, media, SVG và canvas

### img

```html
<img src="cat-800.jpg"
     srcset="cat-400.jpg 400w, cat-800.jpg 800w, cat-1600.jpg 1600w"
     sizes="(width < 600px) 100vw, 600px"
     width="800" height="533"
     alt="Mèo mướp ngủ trên bàn phím">
```

`src` là nguồn ảnh, `alt` là văn bản thay thế (screen reader đọc, hiện khi ảnh lỗi). Theo đặc tả, `alt` **bắt buộc trong hầu hết trường hợp**:

| Ảnh | alt |
|---|---|
| Mang thông tin | Mô tả thông tin đó |
| Trang trí | `alt=""` (screen reader bỏ qua) |
| Nằm trong link/button chỉ có ảnh | Mô tả **đích đến / hành động**, ví dụ `alt="Trang chủ"` |
| Không có thuộc tính `alt` | Sai: screen reader có thể đọc tên file |

`width`/`height` giúp browser giữ chỗ trước khi ảnh tải, tránh [layout shift](../performance-seo/02-core-web-vitals.md).

`<picture>` dùng khi cần **đổi nội dung hoặc định dạng** (art direction), `srcset` + `sizes` khi chỉ đổi độ phân giải:

```html
<picture>
  <source type="image/avif" srcset="hero.avif">
  <source type="image/webp" srcset="hero.webp">
  <img src="hero.jpg" width="1200" height="600" alt="…">
</picture>
```

### SVG và canvas

| | `<svg>` | `<canvas>` |
|---|---|---|
| Mô hình | Vector, **retained mode**: mỗi hình là một node trong DOM | Bitmap, **immediate mode**: vẽ xong chỉ còn pixel |
| Phóng to | Sắc nét | Mờ nếu không vẽ lại theo `devicePixelRatio` |
| Sự kiện | Gắn thẳng vào từng hình | Phải tự hit-test theo toạ độ |
| Accessibility | Có thể đặt `<title>`, role | Phải tự cung cấp nội dung thay thế |
| Hiệu năng | Chậm dần khi hàng nghìn node | Ổn với rất nhiều đối tượng, game, xử lý ảnh |
| Dùng khi | Icon, logo, biểu đồ vừa phải | Game, biểu đồ hàng chục nghìn điểm, WebGL/WebGPU |

### Icon: inline SVG hay icon font (class)

| | SVG | Icon font (`<i class="fa fa-user">`) |
|---|---|---|
| Bản chất | Hình vector | Glyph trong font, gắn bằng class và `::before` |
| Nhiều màu | Được, style từng path | Một màu |
| Tải | Chỉ icon dùng tới | Cả file font |
| Khi font lỗi | Không ảnh hưởng | Hiện ô vuông |
| Accessibility | Kiểm soát rõ | Screen reader có thể đọc ký tự lạ |

`class` bản thân chỉ là móc để CSS chọn phần tử, không phải định dạng icon. Khuyến nghị hiện nay là SVG (inline hoặc sprite `<use>`), lấy từ các bộ như Lucide, Heroicons, Material Symbols, Font Awesome (bản SVG).

```html
<button type="button" aria-label="Đóng">
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2"/>
  </svg>
</button>
```

`currentColor` giúp icon đổi màu theo chữ.

## 7. Script: defer, async, module

| Khai báo | Tải | Chạy | Thứ tự | Dùng khi |
|---|---|---|---|---|
| `<script src>` | Chặn parser | Ngay | Theo source | Hiếm khi cần |
| `defer` | Song song | Sau khi parse xong, trước `DOMContentLoaded` | Theo source | Code ứng dụng |
| `async` | Song song | Ngay khi tải xong | Không đảm bảo | Script độc lập (analytics) |
| `type="module"` | Song song | Mặc định như `defer` | Theo source | Code hiện đại |
| `type="module" async` | Song song | Ngay khi đủ dependency | Không đảm bảo | Module độc lập |

```mermaid
sequenceDiagram
    participant P as Parser
    participant N as Network
    P->>N: gặp script defer
    N-->>P: tải song song
    Note over P: parse tiếp
    P->>P: parse xong
    P->>P: chạy script defer theo thứ tự
    P->>P: DOMContentLoaded
```

## 8. Phần tử tương tác có sẵn

Trạng thái hỗ trợ theo [Baseline](11-modern-css-and-html-baseline.md) tại 22/12/2026.

| Tính năng | Baseline | Thay được |
|---|---|---|
| `<details>` / `<summary>` | Widely | Accordion tự viết |
| `<details name="x">` (mở một cái thì đóng cái khác) | Newly (09/2024) | JS accordion độc quyền |
| `<dialog>` + `showModal()` | Widely | Modal tự viết |
| `popover` | Newly (01/2025) | Dropdown, menu, toast |
| `command` / `commandfor` (Invoker Commands) | Newly (12/2025) | `onclick` chỉ để mở/đóng |
| `<dialog closedby="any">` (bấm ngoài để đóng) | Newly (12/2026) | Code bắt click backdrop |
| `popover="hint"` | Newly (12/2026) | Tooltip tự viết |

```html
<button type="button" commandfor="confirm" command="show-modal">Xoá</button>

<dialog id="confirm" closedby="any" aria-labelledby="confirm-title">
  <h2 id="confirm-title">Xoá bản ghi?</h2>
  <form method="dialog">
    <button value="cancel">Huỷ</button>
    <button value="ok">Xoá</button>
  </form>
</dialog>

<script type="module">
  const dialog = document.querySelector('#confirm');
  dialog.addEventListener('close', () => console.log(dialog.returnValue));
</script>

<button popovertarget="menu">Menu</button>
<div id="menu" popover>Mục 1, mục 2</div>
```

| | `dialog.showModal()` | `popover` |
|---|---|---|
| Chặn tương tác phía sau | Có (phần còn lại thành `inert`) | Không |
| Top layer | Có | Có |
| Đóng bằng Esc | Có | Có (`auto`) |
| Bấm ngoài để đóng | Với `closedby="any"` | Có sẵn (`auto`) |

Vì Newly/Widely khác nhau, hãy đối chiếu với danh sách browser của dự án trước khi bỏ polyfill.

## 9. Lỗi thường gặp

```html
<!-- ❌ Không focus được bằng Tab, không kích hoạt bằng Enter/Space, không có role -->
<div class="btn" onclick="save()">Lưu</div>
<!-- ✅ -->
<button type="button" onclick="save()">Lưu</button>

<!-- ❌ Link giả -->
<a href="#" onclick="openModal()">Mở</a>
<!-- ✅ Hành động thì dùng button -->
<button type="button">Mở</button>

<!-- ❌ id trùng: label và aria-* trỏ sai -->
<input id="email"> … <input id="email">
```

- Nhét `<div>` vào `<p>` hoặc `<tr>` thẳng vào `<table>` rồi ngạc nhiên vì DOM khác source.
- Dùng `<br>` và `&nbsp;` để căn khoảng cách thay vì CSS.
- Dùng `section` như `div` có tên đẹp hơn.

## Câu hỏi phỏng vấn

> [!question]- Semantic HTML mang lại gì cụ thể?
> Accessibility tree đúng (role, landmark, heading) cho screen reader, hành vi bàn phím miễn phí, công cụ tìm kiếm hiểu cấu trúc, code dễ đọc. `div` không có role nên mọi thứ phải tự làm bằng ARIA và JS.

> [!question]- defer khác async?
> Cả hai tải song song. `defer` chạy sau khi parse xong và giữ thứ tự. `async` chạy ngay khi tải xong, có thể cắt ngang parser, không giữ thứ tự.

## Tham khảo

- [HTML Standard](https://html.spec.whatwg.org/multipage/)
- [MDN: HTML elements reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements)
- [web.dev: Learn HTML](https://web.dev/learn/html)

---

Bài tiếp: [Forms →](02-forms.md)
