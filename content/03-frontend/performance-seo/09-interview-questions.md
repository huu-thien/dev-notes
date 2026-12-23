---
title: "Câu hỏi phỏng vấn Performance và SEO"
status: done
---

# Câu hỏi phỏng vấn Performance và SEO

> [!summary] Tóm tắt 30 giây
> - Câu trả lời tốt luôn bắt đầu bằng **đo**, chỉ ra nút thắt, rồi mới chọn kỹ thuật.
> - Nêu được đánh đổi: preload, SSR, cache, memo đều có giá.

## Mục lục

- [Rendering và chỉ số](#rendering-và-chỉ-số)
- [Loading và runtime](#loading-và-runtime)
- [Caching](#caching)
- [SEO](#seo)
- [Tình huống](#tình-huống)

## Rendering và chỉ số

> [!question]- Chuyện gì xảy ra từ lúc nhập URL tới lúc thấy trang?
> DNS, kết nối TCP/TLS hoặc QUIC, request, parse HTML, tải CSS/JS, DOM + CSSOM, style, layout, paint, composite. [Chi tiết](01-browser-rendering-pipeline.md)

> [!question]- Reflow và repaint khác gì, tránh thế nào?
> Reflow tính lại hình học. Animate bằng `transform`/`opacity`, gộp đọc ghi DOM, dùng `contain`. [Chi tiết](01-browser-rendering-pipeline.md#4-reflow-và-repaint)

> [!question]- Core Web Vitals là gì?
> LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 ở p75. [Chi tiết](02-core-web-vitals.md)

> [!question]- Lighthouse điểm cao nhưng người dùng vẫn kêu chậm, vì sao?
> Lab không đại diện thiết bị, mạng, cache và hành vi thật, không đo INP. Cần RUM.

## Loading và runtime

> [!question]- Tối ưu ảnh thế nào?
> Định dạng AVIF/WebP, đúng kích thước với `srcset`/`sizes`, khai `width`/`height`, lazy phần dưới, ưu tiên ảnh LCP, CDN. [Chi tiết](03-loading-performance.md#2-ảnh)

> [!question]- defer, async, preload, prefetch, preconnect?
> [Script](../html-css/01-html-document-and-semantics.md#7-script-defer-async-module) và [resource hints](03-loading-performance.md#1-resource-hints).

> [!question]- Tree shaking là gì, khi nào không hoạt động?
> Bỏ export không dùng nhờ cấu trúc tĩnh của ESM. Hỏng khi thư viện là CommonJS, module có side effect, import cả namespace rồi truy cập động.

> [!question]- font-display: swap có nhược điểm gì?
> Đổi font sau khi hiện chữ gây nhảy layout. Giảm bằng fallback khớp metric, hoặc `optional`.

> [!question]- Long task là gì?
> Task > 50ms trên main thread. Chia nhỏ, `scheduler.yield()` có fallback, hoặc worker. [Chi tiết](04-runtime-performance.md)

> [!question]- Phát hiện memory leak?
> So heap snapshot sau khi lặp thao tác, tìm detached node, listener, timer. [Chi tiết](04-runtime-performance.md#6-memory-leak)

## Caching

> [!question]- Chiến lược cache cho SPA?
> Asset có hash: một năm + immutable. `index.html`: `no-cache`. API: tuỳ độ tươi. [Chi tiết](06-http-caching.md#4-chiến-lược-theo-loại-tài-nguyên)

> [!question]- Cache First, Network First, Stale While Revalidate?
> Ưu tiên tốc độ, ưu tiên độ mới, và cân bằng. [Chi tiết](06-http-caching.md#6-service-worker)

> [!question]- CDN giúp gì?
> Đưa nội dung gần người dùng, giảm tải origin, TLS kết thúc ở edge, chống đột biến.

## SEO

> [!question]- SEO kỹ thuật gồm gì?
> Crawl/index được, status code đúng, title/description/canonical, robots, sitemap, structured data, rendering, mobile, tốc độ. [Chi tiết](07-technical-seo.md)

> [!question]- CSR, SSR, SSG, ISR chọn thế nào?
> Theo mức cần SEO, độ cá nhân hoá và tần suất dữ liệu đổi. [Chi tiết](07-technical-seo.md#7-rendering-strategy)

> [!question]- SSR có luôn nhanh hơn không?
> Không. Nội dung thấy sớm hơn, nhưng TTFB có thể tăng và hydration vẫn tốn JS.

## Tình huống

> [!question]- LCP của trang sản phẩm là 5s, TTFB 400ms, ảnh 1.8MB được gọi từ useEffect.
> Hai vấn đề: load delay (ảnh chỉ biết sau khi JS chạy) và load duration (ảnh nặng). Đưa `<img>` vào HTML server, `fetchpriority="high"`, nén AVIF đúng kích thước.

> [!question]- Gõ vào ô tìm kiếm bị giật.
> Mỗi phím lọc và render danh sách lớn. Giữ input cập nhật ngay, hoãn danh sách bằng `useDeferredValue`/transition, debounce request, virtualize.

> [!question]- Sau deploy, một số người dùng gặp lỗi ChunkLoadError.
> Tab cũ xin chunk đã bị xoá. Giữ asset bản cũ một thời gian, HTML `no-cache`, bắt lỗi và reload một lần.

> [!question]- Trang mới không xuất hiện trên Google.
> URL Inspection trong Search Console: robots, noindex, canonical, status, nội dung sau render, có link nội bộ và sitemap chưa.

## Tham khảo

- [web.dev: Learn Performance](https://web.dev/learn/performance)
- [Google Search Central](https://developers.google.com/search/docs)

---

[← React và Next.js](08-react-and-nextjs-optimization.md)
