---
title: "SEO kỹ thuật: crawl, index, meta, structured data, sitemap"
status: done
---

# SEO kỹ thuật: crawl, index, meta, structured data, sitemap

> [!summary] Tóm tắt 30 giây
> - Ba giai đoạn: **crawl → render → index**. Hỏng ở bước đầu thì phần sau vô nghĩa.
> - `robots.txt` chặn **crawl**, `noindex` chặn **index**. Chặn crawl thì bot không đọc được `noindex`.
> - Google render được JavaScript, nhiều bot khác thì không: nội dung quan trọng nên có trong HTML từ server.
> - Không có mẹo thay được nội dung hữu ích.

## Mục lục

- [1. Crawl, render, index](#1-crawl-render-index)
- [2. Meta và thẻ trong head](#2-meta-và-thẻ-trong-head)
- [3. robots.txt và robots meta](#3-robotstxt-và-robots-meta)
- [4. Canonical và URL](#4-canonical-và-url)
- [5. Sitemap](#5-sitemap)
- [6. Structured data](#6-structured-data)
- [7. Rendering strategy](#7-rendering-strategy)
- [8. Tìm kiếm có AI](#8-tìm-kiếm-có-ai)
- [9. Checklist](#9-checklist)

## 1. Crawl, render, index

```mermaid
flowchart LR
    D["Phát hiện URL: link, sitemap"] --> C["Crawl"]
    C -- "200" --> R["Render bằng Chromium"]
    R --> I["Index"]
    I --> Q["Xếp hạng theo truy vấn"]
    C -- "4xx, 5xx" --> X["Có thể bỏ qua render"]
```

- Googlebot chỉ theo `<a href="…">` thật. `onclick` điều hướng hoặc route bằng `#/trang` không được coi là link.
- Googlebot không cuộn hay bấm như người: nội dung chỉ tải sau tương tác có thể không được thấy.
- Google index chủ yếu bằng bản **mobile**.
- Status code phải đúng: `200`, `301/308` (chuyển vĩnh viễn), `302/307` (tạm), `404/410`, `503` (bảo trì). Trang "không tìm thấy" trả 200 là **soft 404**.

## 2. Meta và thẻ trong head

```html
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Áo khoác gió nam chống nước | ShopX</title>
  <meta name="description" content="Áo gió 2 lớp, chống nước, đổi trả 30 ngày.">
  <link rel="canonical" href="https://shop.example.com/ao-khoac-gio-nam">

  <!-- Open Graph: thẻ preview khi chia sẻ -->
  <meta property="og:type" content="website">
  <meta property="og:title" content="Áo khoác gió nam">
  <meta property="og:description" content="Chống nước, đổi trả 30 ngày.">
  <meta property="og:url" content="https://shop.example.com/ao-khoac-gio-nam">
  <meta property="og:image" content="https://shop.example.com/og/ao-gio.jpg">
  <meta name="twitter:card" content="summary_large_image">

  <!-- Đa ngôn ngữ: khai báo đủ các bản, gồm chính nó -->
  <link rel="alternate" hreflang="vi" href="https://shop.example.com/ao-khoac-gio-nam">
  <link rel="alternate" hreflang="en" href="https://shop.example.com/en/windbreaker">
  <link rel="alternate" hreflang="x-default" href="https://shop.example.com/en/windbreaker">
</head>
```

| Thẻ | Vai trò |
|---|---|
| `title` | Tín hiệu quan trọng, mỗi trang duy nhất. Google có thể viết lại |
| `description` | Không phải yếu tố xếp hạng trực tiếp, ảnh hưởng tỷ lệ click. Google có thể chọn đoạn khác |
| `keywords` | Google bỏ qua |
| `og:image` | Dùng URL tuyệt đối, khoảng 1200×630 |

## 3. robots.txt và robots meta

```txt
# https://shop.example.com/robots.txt
User-agent: *
Disallow: /search
Disallow: /cart

Sitemap: https://shop.example.com/sitemap.xml
```

```html
<meta name="robots" content="noindex, follow">
<meta name="robots" content="max-snippet:160, max-image-preview:large">
```

```http
X-Robots-Tag: noindex
```

| Công cụ | Chặn | Dùng cho |
|---|---|---|
| `robots.txt Disallow` | Crawl | Tiết kiệm crawl, trang lọc vô hạn |
| `noindex` / `X-Robots-Tag` | Index | Trang không muốn xuất hiện (header dùng được cho PDF) |
| Đăng nhập | Cả hai | Dữ liệu riêng tư |

- URL bị `Disallow` **vẫn có thể được index** (không có nội dung) nếu nơi khác link tới.
- `robots.txt` là công khai, không phải bảo mật.
- Đừng chặn CSS/JS cần để render.
- Môi trường staging: chặn bằng auth, và nhớ đừng đem `noindex` lên production.
- Đừng render `noindex` rồi gỡ bằng JS: Google có thể không chạy JS khi đã thấy `noindex`.

## 4. Canonical và URL

Cùng nội dung ở nhiều URL (`?utm=…`, `?sort=…`, http/https, www) làm tín hiệu bị phân tán. `rel="canonical"` **gợi ý** bản chính, Google có thể chọn khác.

- Canonical tuyệt đối, chỉ một thẻ, đặt trong HTML từ server. Nếu JS can thiệp thì phải cùng giá trị.
- Đổi URL vĩnh viễn: redirect 301/308.
- Trang 2, 3 của phân trang canonical về **chính nó**, không về trang 1. `rel=prev/next` Google không còn dùng.
- URL đọc được, dùng gạch nối, ổn định.

## 5. Sitemap

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://shop.example.com/ao-khoac-gio-nam</loc>
    <lastmod>2026-12-20</lastmod>
  </url>
</urlset>
```

| Quy tắc (Google) | |
|---|---|
| Giới hạn | 50.000 URL hoặc 50 MB chưa nén mỗi file, lớn hơn dùng sitemap index |
| `lastmod` | Chỉ được tin khi chính xác nhất quán |
| `priority`, `changefreq` | **Bị bỏ qua** |
| Nội dung | Chỉ URL canonical, trả 200, muốn được index |
| Gửi | Search Console hoặc dòng `Sitemap:` trong robots.txt |

Sitemap giúp phát hiện URL, không bảo đảm index. Next.js có `app/sitemap.ts` và `app/robots.ts`, không cần gói ngoài (`next-sitemap` là cách cũ, chủ yếu cho Pages Router).

## 6. Structured data

Mô tả nội dung theo từ vựng **Schema.org** để công cụ hiểu và có thể hiện **rich result**. Google khuyến nghị JSON-LD.

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Áo khoác gió nam",
  "image": ["https://shop.example.com/img/ao-gio.jpg"],
  "offers": {
    "@type": "Offer",
    "price": "499000",
    "priceCurrency": "VND",
    "availability": "https://schema.org/InStock",
    "url": "https://shop.example.com/ao-khoac-gio-nam"
  }
}
</script>
```

- Dữ liệu phải **khớp nội dung hiển thị**. Khai khống (review giả) có thể bị phạt thủ công.
- Khi sinh từ dữ liệu người dùng, escape `<` để tránh thoát khỏi thẻ script:

```js
const json = JSON.stringify(data).replace(/</g, '\\u003c');
```

- Markup đúng không bảo đảm có rich result.
- Danh sách rich result **thay đổi**: HowTo đã bỏ (2023), FAQ rich result bị gỡ (05/2026), một số loại khác bị bỏ trong 2025-2026. Tra trang gallery trước khi đầu tư.
- Kiểm tra bằng Rich Results Test và Schema Markup Validator.

## 7. Rendering strategy

| Chiến lược | HTML tạo khi nào | SEO | TTFB | Hợp |
|---|---|---|---|---|
| **CSR** (SPA) | Ở browser | Rủi ro: phụ thuộc render queue, bot không chạy JS thấy trang trống | Thấp (shell) | App sau đăng nhập |
| **SSR** | Mỗi request | Tốt | Phụ thuộc server | Nội dung theo request |
| **SSG** | Lúc build | Tốt | Rất thấp | Docs, blog, landing |
| **ISR** / revalidate | Tĩnh, làm mới theo thời gian hoặc sự kiện | Tốt | Thấp | Catalog, tin tức |
| **Streaming / Partial Prerendering** | Khung tĩnh, phần động stream sau | Tốt | Thấp | Trang pha trộn |

**Dynamic rendering** (trả bản prerender riêng cho bot) là giải pháp chắp vá, Google không còn khuyến nghị: dùng SSR, SSG hoặc hydration.

Chi tiết với React/Next: [Tối ưu React và Next.js](08-react-and-nextjs-optimization.md).

## 8. Tìm kiếm có AI

Theo tài liệu Google (2026): để xuất hiện trong tính năng AI của Search, trang cần được index và đủ điều kiện hiện snippet. **Không cần** `llms.txt`, markup riêng cho AI hay schema đặc biệt, Google Search bỏ qua `llms.txt`. Giới hạn trích dẫn bằng `nosnippet`, `max-snippet`. Các công cụ khác có thể có quy tắc riêng.

## 9. Checklist

- [ ] Mỗi trang có `title`, `description`, canonical đúng.
- [ ] Nội dung chính và link có trong HTML từ server.
- [ ] Status code đúng, không soft 404, không chuỗi redirect.
- [ ] `robots.txt`, sitemap hợp lệ, production không dính `noindex`.
- [ ] HTTPS, mobile dùng tốt, [Core Web Vitals](02-core-web-vitals.md) đạt.
- [ ] Heading và [semantic HTML](../html-css/01-html-document-and-semantics.md), `alt` cho ảnh.
- [ ] Theo dõi Search Console: coverage, URL Inspection.

## Lỗi thường gặp

- ❌ `Disallow` trang đang muốn gỡ khỏi index. ✅ Cho crawl và đặt `noindex`.
- ❌ Mọi trang canonical về trang chủ.
- ❌ Title giống nhau toàn site.
- ❌ Điều hướng bằng `<div onClick={() => router.push()}>`.

## Câu hỏi phỏng vấn

> [!question]- robots.txt khác noindex?
> Một cái điều khiển crawl, một cái điều khiển index.

> [!question]- SPA có SEO được không?
> Google render được nhưng chậm hơn và nhiều rủi ro, bot khác và thẻ preview mạng xã hội thường không chạy JS. Trang cần SEO nên SSR/SSG.

## Tham khảo

- [Google Search Central: SEO starter guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)
- [JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)
- [Build a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [Structured data gallery](https://developers.google.com/search/docs/appearance/structured-data/search-gallery)

---

[← HTTP caching](06-http-caching.md) · [React và Next.js →](08-react-and-nextjs-optimization.md)
