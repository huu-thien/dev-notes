---
title: "Loading performance: resource hints, ảnh, font, bundle"
status: done
---

# Loading performance: resource hints, ảnh, font, bundle

> [!summary] Tóm tắt 30 giây
> - Thứ tự ưu tiên: **bỏ bớt** → **nén/thu nhỏ** → **tải sau** → **tải sớm** đúng thứ quan trọng.
> - Ảnh LCP: có trong HTML, không lazy, `fetchpriority="high"`.
> - Preload quá nhiều thì không còn gì được ưu tiên.
> - JavaScript đắt hơn ảnh cùng kích thước: phải parse, compile, chạy trên main thread.

## Mục lục

- [1. Resource hints](#1-resource-hints)
- [2. Ảnh](#2-ảnh)
- [3. Font](#3-font)
- [4. CSS](#4-css)
- [5. JavaScript bundle](#5-javascript-bundle)
- [6. Server, mạng, CDN](#6-server-mạng-cdn)
- [7. Điều hướng tiếp theo](#7-điều-hướng-tiếp-theo)

## 1. Resource hints

| Hint | Làm gì | Dùng khi | Baseline |
|---|---|---|---|
| `dns-prefetch` | Phân giải DNS trước | Origin bên thứ ba có thể dùng | Newly |
| `preconnect` | DNS + TCP + TLS trước | Origin chắc chắn dùng sớm (≤ 3-4 cái) | Widely |
| `preload` | Tải tài nguyên **của trang này** ưu tiên cao | Thứ quan trọng mà parser thấy muộn (font, ảnh trong CSS) | Widely |
| `modulepreload` | Preload + compile ES module | Chuỗi import sâu | Widely |
| `prefetch` | Tải trước cho lần điều hướng **sau** | Trang kế tiếp khả năng cao | Limited (Safari chưa) |
| `fetchpriority` | Tăng/giảm ưu tiên | Ảnh LCP `high`, ảnh carousel ẩn `low` | Newly |

```html
<link rel="preconnect" href="https://cdn.example.com">
<link rel="dns-prefetch" href="https://analytics.example.com">
<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" as="image" imagesrcset="h-800.avif 800w, h-1600.avif 1600w" imagesizes="100vw" fetchpriority="high">
<link rel="modulepreload" href="/assets/router.js">
```

`preload` font **phải có `crossorigin`** kể cả cùng origin, thiếu thì tải hai lần. `as` sai cũng gây tải trùng.

Server có thể gửi `103 Early Hints` chứa `Link: rel=preload` trước khi HTML sẵn sàng.

## 2. Ảnh

| Định dạng | Hợp | Baseline |
|---|---|---|
| AVIF | Ảnh chụp, nén tốt nhất | Widely |
| WebP | Ảnh chụp và đồ hoạ, trong suốt | Widely |
| JPEG | Fallback | |
| PNG | Cần lossless | |
| SVG | Icon, logo, hình vector | |
| JPEG XL | | Limited |

```html
<!-- Đổi độ phân giải -->
<img src="p-800.webp" srcset="p-400.webp 400w, p-800.webp 800w, p-1600.webp 1600w"
     sizes="(width < 48rem) 100vw, 33vw"
     width="800" height="600" loading="lazy" decoding="async" alt="…">

<!-- Đổi khung hình theo màn hình -->
<picture>
  <source media="(width < 40rem)" srcset="hero-square.avif" width="800" height="800">
  <source type="image/avif" srcset="hero-wide.avif">
  <img src="hero-wide.jpg" width="1600" height="700" fetchpriority="high" alt="…">
</picture>
```

Lazy loading:

```html
<img src="a.jpg" loading="lazy" width="400" height="300" alt="…">
<iframe src="https://maps.example.com" loading="lazy" title="Bản đồ"></iframe>
```

Native `loading="lazy"` là đủ trong đa số trường hợp. `IntersectionObserver` dùng khi cần lazy thứ khác (component, background) hoặc tự điều khiển khoảng cách:

```js
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.src = e.target.dataset.src;
    io.unobserve(e.target);
  }
}, { rootMargin: '200px' });
document.querySelectorAll('img[data-src]').forEach((img) => io.observe(img));
```

Cách `data-src` làm preload scanner không thấy ảnh, đừng áp cho ảnh trên màn hình đầu.

**Image sprite** (gộp nhiều icon vào một ảnh, dùng `background-position`) là kỹ thuật thời HTTP/1.1. Với HTTP/2 và HTTP/3, ghép kênh làm lợi ích gần như mất, còn cache kém hơn. Ngày nay dùng SVG inline hoặc SVG sprite `<use>`.

Video thay GIF:

```html
<video autoplay muted loop playsinline width="640" height="360">
  <source src="demo.webm" type="video/webm">
  <source src="demo.mp4" type="video/mp4">
</video>
```

## 3. Font

| Vấn đề | Nghĩa |
|---|---|
| FOIT | Chữ vô hình trong lúc chờ font |
| FOUT | Hiện font fallback rồi đổi |

| `font-display` | Chờ ẩn | Đổi font sau | Dùng |
|---|---|---|---|
| `auto` | Tuỳ browser (thường như block) | | |
| `block` | ~3s | Luôn đổi | Icon font |
| `swap` | Gần như không | Luôn đổi | Ưu tiên thấy chữ |
| `fallback` | ~100ms | Trong ~3s | Cân bằng |
| `optional` | ~100ms | Không đổi trong lần này | Ưu tiên CLS |

```css
@font-face {
  font-family: "Inter";
  src: url("/fonts/inter-var.woff2") format("woff2");
  font-weight: 100 900;          /* variable font: một file, mọi độ đậm */
  font-display: swap;
  unicode-range: U+0000-00FF, U+0102-0103, U+1EA0-1EF9, U+20AB;  /* subset có tiếng Việt */
}

/* Fallback khớp metric để giảm CLS khi swap (số minh hoạ, cần đo theo font thật) */
@font-face {
  font-family: "Inter Fallback";
  src: local("Arial");
  size-adjust: 107%;
  ascent-override: 90%;
  descent-override: 22%;
  line-gap-override: 0%;
}
body { font-family: "Inter", "Inter Fallback", sans-serif; }
```

- Dùng **WOFF2**, tự host, subset (nhớ dải tiếng Việt), ít family và weight.
- Variable font đáng khi dùng từ khoảng 3 weight trở lên.
- Google Fonts: `display=swap` trên URL và `preconnect` tới `fonts.gstatic.com` (kèm `crossorigin`). Next.js dùng `next/font` để tự host lúc build.

## 4. CSS

- Xoá CSS không dùng: Tailwind chỉ sinh class được dùng, dự án khác dùng PurgeCSS (PurifyCSS đã ngừng phát triển). DevTools → Coverage để xem.
- **Critical CSS**: inline phần cần cho màn hình đầu, tải phần còn lại sau. Lợi cho lần tải đầu, nhưng phần inline không cache riêng được.
- Tách theo route và `media`.
- Tránh `@import` trong CSS production.

## 5. JavaScript bundle

```mermaid
flowchart LR
    T["Tải"] --> D["Giải nén"] --> P["Parse và compile"] --> E["Chạy"]
```

| Kỹ thuật | Ý nghĩa |
|---|---|
| **Tree shaking** | Bỏ export không dùng. Cần ESM, code không side effect (`"sideEffects"` trong package.json) |
| **Code splitting** | Chia chunk theo route/tính năng |
| **Dynamic import** | `import()` tải khi cần |
| **Minify + nén** | Brotli hoặc zstd cho text |
| **Thay thư viện nặng** | `Intl` thay moment.js, import lẻ từng hàm |
| **Không gửi** | Server Components, render phía server |

```js
// ❌ kéo cả thư viện
import _ from 'lodash';
// ✅
import debounce from 'lodash-es/debounce';

// Tải khi người dùng cần
document.querySelector('#export').addEventListener('click', async () => {
  const { exportExcel } = await import('./export-excel.js');
  exportExcel();
});
```

Tree shaking có ở mọi bundler hiện đại: Vite 8 (dùng Rolldown), webpack, Rollup, Turbopack (mặc định của Next.js 16), Parcel. Phân tích bundle: `next analyze`, `rollup-plugin-visualizer`, `webpack-bundle-analyzer`.

Chia quá nhỏ tạo waterfall: chunk A tải xong mới biết cần B. Dùng `modulepreload`.

### Script bên thứ ba

Analytics, chat, tag manager thường là nguồn INP xấu. Kiểm kê, bỏ bớt, tải `async`/sau tương tác, dùng facade (ảnh giả nút play thay iframe YouTube):

```html
<button class="yt" data-id="VIDEO_ID" style="aspect-ratio:16/9">▶ Xem video</button>
<script type="module">
  document.querySelector('.yt').addEventListener('click', (e) => {
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${e.currentTarget.dataset.id}?autoplay=1`;
    f.allow = 'autoplay; fullscreen';
    f.title = 'Video';
    f.style.cssText = 'width:100%;aspect-ratio:16/9;border:0';
    e.currentTarget.replaceWith(f);
  });
</script>
```

## 6. Server, mạng, CDN

Giảm TTFB:

- **CDN edge** gần người dùng, cache cả HTML khi được. Xem [HTTP caching](06-http-caching.md).
- HTTP/2, HTTP/3. Bỏ redirect thừa.
- Tối ưu query, cache phía server.
- **Streaming** HTML: gửi khung trước, dữ liệu chậm sau.
- Nén `br` hoặc `zstd` (zstd Newly 02/2026).

> [!warning] SSR không tự giảm TTFB
> SSR phải chạy và lấy dữ liệu trước khi trả byte, TTFB có thể **tăng** so với file tĩnh. Cái SSR cải thiện là FCP/LCP so với client-side render. Muốn TTFB thấp: static, cache, hoặc streaming.

## 7. Điều hướng tiếp theo

**Speculation Rules** cho browser prefetch hoặc prerender trang kế (Chromium và Safari mới, chưa Firefox, coi là enhancement):

```html
<script type="speculationrules">
{
  "prerender": [{
    "where": { "and": [{ "href_matches": "/*" }, { "not": { "href_matches": "/logout" } }] },
    "eagerness": "moderate"
  }]
}
</script>
```

Loại trừ URL có side effect. Prerender tốn băng thông và có thể chạy analytics sớm.

**bfcache**: giữ nguyên trang trong bộ nhớ để Back/Forward tức thì. Đừng dùng `unload`, đóng WebSocket/IndexedDB ở `pagehide`, khôi phục ở `pageshow` (`event.persisted`).

## Lỗi thường gặp

- ❌ Preload 10 thứ.
- ❌ Ảnh 4000px hiển thị 400px.
- ❌ `loading="lazy"` cho ảnh đầu trang.
- ❌ Font preload thiếu `crossorigin`.
- ❌ Lazy component nằm ngay màn hình đầu.

## Câu hỏi phỏng vấn

> [!question]- preload khác prefetch khác preconnect?
> preload: tải ngay cho trang này. prefetch: tải rảnh rỗi cho trang sau. preconnect: chỉ mở kết nối.

> [!question]- Giảm bundle size thế nào?
> Đo trước, bỏ dependency thừa, tree shaking, split theo route, dynamic import, chuyển việc sang server, nén.

## Tham khảo

- [web.dev: Learn Performance](https://web.dev/learn/performance)
- [web.dev: Fetch Priority](https://web.dev/articles/fetch-priority)
- [web.dev: Best practices for fonts](https://web.dev/articles/font-best-practices)
- [MDN: Speculation Rules API](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API)

---

[← Core Web Vitals](02-core-web-vitals.md) · [Runtime performance →](04-runtime-performance.md)
