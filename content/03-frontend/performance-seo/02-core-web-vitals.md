---
title: "Core Web Vitals: LCP, INP, CLS"
status: done
---

# Core Web Vitals: LCP, INP, CLS

> [!summary] Tóm tắt 30 giây
> - Ba chỉ số: **LCP** (tải) ≤ 2.5s, **INP** (phản hồi) ≤ 200ms, **CLS** (ổn định hình ảnh) ≤ 0.1.
> - Đánh giá ở **phân vị 75** của lượt truy cập thật, tách mobile và desktop.
> - INP đã **thay FID** (03/2024). FID không còn dùng.
> - Số liệu lab (Lighthouse) không thay được số liệu field (người dùng thật).

## Mục lục

- [1. Ngưỡng](#1-ngưỡng)
- [2. LCP](#2-lcp)
- [3. INP](#3-inp)
- [4. CLS](#4-cls)
- [5. Chỉ số hỗ trợ](#5-chỉ-số-hỗ-trợ)
- [6. SPA và soft navigation](#6-spa-và-soft-navigation)

## 1. Ngưỡng

Theo web.dev (tra ngày 22/12/2026):

| Chỉ số | Good | Needs improvement | Poor |
|---|---|---|---|
| **LCP** | ≤ 2.5 s | 2.5 - 4 s | > 4 s |
| **INP** | ≤ 200 ms | 200 - 500 ms | > 500 ms |
| **CLS** | ≤ 0.1 | 0.1 - 0.25 | > 0.25 |

Trang đạt khi **cả ba** đạt "good" ở phân vị 75: ít nhất 75% lượt truy cập có trải nghiệm tốt. Trung bình cộng không dùng vì che mất nhóm chậm. Google công bố rằng bộ chỉ số ổn định đổi không quá một lần mỗi năm.

## 2. LCP

**Largest Contentful Paint**: thời điểm vẽ xong phần tử nội dung **lớn nhất** trong viewport: `<img>`, ảnh trong `<svg>`, poster/khung đầu video, background image bằng `url()`, khối chữ. Browser ngừng ghi nhận khi người dùng tương tác.

API đo LCP là Baseline Newly từ 12/2025 (Firefox và Safari đã có).

### Bốn phần của LCP

```mermaid
flowchart LR
    A["TTFB"] --> B["Resource load delay"] --> C["Resource load duration"] --> D["Element render delay"]
```

| Phần | Tỷ trọng gợi ý | Nguyên nhân hay gặp | Cách sửa |
|---|---|---|---|
| TTFB | ~40% | Redirect, server chậm, không cache | CDN, cache HTML, stream |
| Load delay | < 10% | Ảnh chỉ lộ ra sau khi chạy JS/CSS, bị `lazy` | Đặt `<img>` trong HTML, `fetchpriority="high"`, preload |
| Load duration | ~40% | File nặng | AVIF/WebP, đúng kích thước, CDN |
| Render delay | < 10% | CSS/JS chặn render, font, client render | Giảm CSS chặn, defer JS, SSR |

```html
<!-- ❌ -->
<img src="hero.jpg" loading="lazy" alt="">

<!-- ✅ -->
<img src="hero-800.avif" srcset="hero-800.avif 800w, hero-1600.avif 1600w" sizes="100vw"
     width="1600" height="900" fetchpriority="high" alt="Sản phẩm mới">
```

## 3. INP

**Interaction to Next Paint**: độ trễ từ lúc người dùng click, tap, nhấn phím tới **frame kế tiếp được vẽ**. Tính trên **cả vòng đời trang**, lấy gần như tương tác tệ nhất (bỏ qua một giá trị cao nhất cho mỗi 50 tương tác). Cuộn, hover, zoom không tính.

```
 click                                               frame mới
  │◄── input delay ──►│◄── processing ──►│◄── presentation ──►│
  │ main thread bận   │ event handler    │ style, layout,     │
  │ việc khác         │ chạy             │ paint              │
```

| Phần | Cách giảm |
|---|---|
| Input delay | Chia long task, giảm JS lúc tải, script bên thứ ba |
| Processing | Handler làm ít, hoãn việc không gấp, đẩy việc nặng sang worker |
| Presentation delay | Giảm kích thước DOM, `content-visibility`, tránh layout thrashing |

```js
// ❌ người dùng đợi cả 300ms mới thấy phản hồi
button.addEventListener('click', () => {
  heavyFilter();        // 300ms
  button.textContent = 'Đã lọc';
});

// ✅ phản hồi trước, nhường browser vẽ, rồi làm tiếp
button.addEventListener('click', async () => {
  button.textContent = 'Đang lọc…';
  await yieldToPaint();
  heavyFilter();
  button.textContent = 'Đã lọc';
});

function yieldToPaint() {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}
```

Chi tiết chia task: [Runtime performance](04-runtime-performance.md).

FID cũ chỉ đo **input delay của tương tác đầu tiên**, nên hầu hết trang đều đạt dù thực tế giật.

## 4. CLS

**Cumulative Layout Shift**: mức xê dịch bất ngờ của nội dung.

`điểm một lần shift = impact fraction × distance fraction`

- impact fraction: phần viewport bị ảnh hưởng (hợp của vị trí trước và sau).
- distance fraction: quãng dịch lớn nhất so với cạnh lớn của viewport.

Ví dụ: khối chiếm 50% viewport bị đẩy xuống 25% chiều cao: impact 0.75, distance 0.25 → 0.1875.

CLS không cộng tất cả: nhóm các shift thành **session window** (cách nhau < 1s, dài tối đa 5s) và lấy cửa sổ lớn nhất. Shift trong 500ms sau input của người dùng không tính. Animation bằng `transform` không tính.

| Nguyên nhân | Cách sửa |
|---|---|
| Ảnh, video, iframe không có kích thước | `width`/`height` hoặc `aspect-ratio` |
| Quảng cáo, embed, banner chèn sau | Giữ chỗ bằng `min-height` |
| Font web đổi metric | `size-adjust`, `ascent-override`, `font-display: optional` |
| Nội dung chèn phía trên nội dung đang đọc | Chèn dạng overlay, hoặc chỉ sau tương tác |
| Skeleton khác kích thước nội dung thật | Làm skeleton đúng cỡ |
| Animate `height`, `top` | `transform` |

```css
.ad-slot { min-height: 250px; }
.video { width: 100%; aspect-ratio: 16 / 9; }
```

API đo layout shift hiện chỉ có ở Chromium, nên CLS field từ Safari/Firefox không thu được.

## 5. Chỉ số hỗ trợ

| Chỉ số | Đo | Ngưỡng good | Loại |
|---|---|---|---|
| **TTFB** | Byte đầu tiên | ≤ 800 ms | Field + lab |
| **FCP** | Nội dung đầu tiên xuất hiện | ≤ 1.8 s | Field + lab |
| **TBT** | Tổng phần vượt 50ms của long task giữa FCP và TTI | ≤ 200 ms | **Lab**, gần với INP |
| **Speed Index** | Tốc độ hiện nội dung theo thị giác | | Lab |

Không đo được INP trong lab nếu không có tương tác, nên Lighthouse dùng TBT làm đại diện.

## 6. SPA và soft navigation

Core Web Vitals truyền thống tính theo lần tải document. Trong SPA, chuyển route không reload nên LCP chỉ tính lần đầu, còn CLS và INP dồn cả phiên.

Chrome 151 bật **Soft Navigations API**, và CrUX công bố thêm bản **thử nghiệm** của ba chỉ số có tính soft navigation (hậu tố `_with_softnavs`). Chỉ số chính thức chưa đổi. Firefox và Safari chưa hỗ trợ. Thư viện `web-vitals` 6 có tuỳ chọn `reportSoftNavs`, xem [Đo đạc](05-measuring-performance.md).

## Lỗi thường gặp

- ❌ Lighthouse 100 nhưng field đỏ: máy dev mạnh, mạng nhanh, cache ấm, không tương tác.
- ❌ Tối ưu trung bình thay vì p75.
- ❌ Lazy-load ảnh LCP.
- ❌ Vẫn báo cáo FID.
- ❌ Đợi số CrUX đổi ngay sau deploy: đó là cửa sổ trượt 28 ngày.

## Câu hỏi phỏng vấn

> [!question]- Ba Core Web Vitals và ngưỡng?
> LCP 2.5s, INP 200ms, CLS 0.1, tại p75.

> [!question]- INP khác FID?
> FID chỉ đo độ trễ đầu vào của tương tác đầu. INP đo toàn bộ độ trễ tới lần vẽ kế tiếp, của mọi tương tác.

> [!question]- LCP cao, bạn debug thế nào?
> Xem phần tử LCP là gì, tách bốn phần (TTFB, load delay, load duration, render delay), sửa phần lớn nhất, đo lại.

## Tham khảo

- [web.dev: Web Vitals](https://web.dev/articles/vitals)
- [web.dev: Defining the thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds)
- [web.dev: Optimize LCP](https://web.dev/articles/optimize-lcp), [INP](https://web.dev/articles/inp), [CLS](https://web.dev/articles/cls)
- [Chrome: Soft navigations](https://developer.chrome.com/docs/web-platform/soft-navigations)

---

[← Rendering pipeline](01-browser-rendering-pipeline.md) · [Loading performance →](03-loading-performance.md)
