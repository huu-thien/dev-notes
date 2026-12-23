---
title: "Đo performance: lab, field, web-vitals, Lighthouse CI"
status: done
---

# Đo performance: lab, field, web-vitals, Lighthouse CI

> [!summary] Tóm tắt 30 giây
> - **Field** (RUM, CrUX) cho biết người dùng đang khổ ở đâu. **Lab** (Lighthouse, DevTools) để tái hiện và sửa.
> - Quy trình: đo → tìm nút thắt → sửa một thứ → đo lại → chặn tái phát bằng budget.
> - Phiên bản áp dụng (22/12/2026): `web-vitals` **6.2.3**, `lighthouse` **13.9.1**, `@lhci/cli` **0.18.0**.

## Mục lục

- [1. Lab và field](#1-lab-và-field)
- [2. Công cụ](#2-công-cụ)
- [3. web-vitals và RUM](#3-web-vitals-và-rum)
- [4. Performance API](#4-performance-api)
- [5. Lighthouse và Lighthouse CI](#5-lighthouse-và-lighthouse-ci)
- [6. Performance budget](#6-performance-budget)

## 1. Lab và field

| | Lab | Field |
|---|---|---|
| Nguồn | Máy giả lập, điều kiện cố định | Người dùng thật |
| Lặp lại được | Có | Không |
| INP | Không (dùng TBT) | Có |
| Có ngay sau khi sửa | Có | Cần thời gian |
| Dùng để | Debug, CI | Ưu tiên, đánh giá |

```mermaid
flowchart LR
    F["Field: phát hiện trang, chỉ số xấu"] --> L["Lab: tái hiện, phân tích"]
    L --> X["Sửa"]
    X --> CI["CI: chặn thụt lùi"]
    CI --> F
```

## 2. Công cụ

| Công cụ | Dữ liệu | Dùng khi |
|---|---|---|
| **PageSpeed Insights** | CrUX (field, 28 ngày) + Lighthouse (lab) | Xem nhanh một URL |
| **Search Console** → Core Web Vitals | Field theo nhóm URL | Góc nhìn toàn site |
| **CrUX API / BigQuery** | Field Chrome | So đối thủ, xu hướng |
| **DevTools → Performance** | Lab, có live metrics | Tìm long task, layout shift, phần LCP |
| **DevTools → Network, Coverage** | Lab | Waterfall, code thừa |
| **Lighthouse** | Lab | Audit, CI |
| **WebPageTest** | Lab nhiều địa điểm, thiết bị | Filmstrip, so sánh |
| **React DevTools Profiler** | Lab | Component render chậm |

Khi đo local: build production, cửa sổ ẩn danh (tránh extension), bật CPU throttling 4x và mạng chậm, chạy nhiều lần.

## 3. web-vitals và RUM

```js
import { onCLS, onINP, onLCP, onTTFB } from 'web-vitals/attribution';

function send(metric) {
  const body = JSON.stringify({
    name: metric.name,
    value: metric.value,
    rating: metric.rating,        // good | needs-improvement | poor
    id: metric.id,                // gộp các lần báo cáo cùng một trang
    page: location.pathname,      // không gửi query string: có thể chứa dữ liệu cá nhân
    debug: metric.name === 'LCP' ? metric.attribution.target
         : metric.name === 'INP' ? metric.attribution.interactionTarget
         : metric.name === 'CLS' ? metric.attribution.largestShiftTarget
         : undefined,
  });
  navigator.sendBeacon('/rum', body);
}

onLCP(send);
onINP(send);
onCLS(send);
onTTFB(send);
```

- `sendBeacon` gửi được cả khi trang đang đóng. Đừng chờ `unload`.
- INP, CLS thường được báo khi trang chuyển sang hidden.
- Gọi mỗi hàm `on*` **một lần** mỗi trang.
- Lưu p75 theo trang, thiết bị, không lấy trung bình.
- v5 đã bỏ `onFID`. v6 thêm soft navigation: `onLCP(send, { reportSoftNavs: true })` (chỉ Chromium 151+).

Trong Next.js có hook `useReportWebVitals` từ `next/web-vitals`.

## 4. Performance API

```js
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    console.log('Long animation frame', Math.round(e.duration), e.scripts?.map((s) => s.sourceURL));
  }
}).observe({ type: 'long-animation-frame', buffered: true });

performance.mark('filter-start');
applyFilter();
performance.measure('filter', 'filter-start');

const [nav] = performance.getEntriesByType('navigation');
console.log('TTFB', nav.responseStart);
```

**Long Animation Frames** (LoAF) chỉ ra script nào làm frame chậm, hiện chỉ Chromium.

Server có thể gửi `Server-Timing: db;dur=53, cache;desc="HIT"` để thấy trong DevTools.

React:

```tsx
import { Profiler, type ProfilerOnRenderCallback } from 'react';

const onRender: ProfilerOnRenderCallback = (id, phase, actualDuration) => {
  console.log({ id, phase, actualDuration });
};

export function App() {
  return (
    <Profiler id="ProductList" onRender={onRender}>
      <ProductList />
    </Profiler>
  );
}
```

`<Profiler>` bị tắt trong build production thường, cần build profiling.

## 5. Lighthouse và Lighthouse CI

```bash
npx lighthouse https://www.example.com --view
```

Điểm Performance là trung bình có trọng số của metric (theo trang scoring của Chrome, bộ trọng số Lighthouse 10): FCP 10%, Speed Index 10%, LCP 25%, TBT 30%, CLS 25%. Các audit "insights/diagnostics" không tính điểm. Điểm dao động giữa các lần chạy: so median.

```js
// lighthouserc.cjs
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'npm start',
      url: ['http://localhost:3000/'],
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['warn', { maxNumericValue: 200 }],
      },
    },
    upload: { target: 'temporary-public-storage' },
  },
};
```

> [!warning] `temporary-public-storage`
> Report được đưa lên URL **công khai** tạm thời. Dự án nội bộ dùng `filesystem` hoặc LHCI server riêng.

```yaml
name: Lighthouse CI
on: [pull_request]
jobs:
  lhci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4   # dùng major mới nhất đang được hỗ trợ
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - run: npm run build
      - run: npx @lhci/cli@0.18.x autorun
```

## 6. Performance budget

| Budget | Ví dụ |
|---|---|
| Kích thước | JS nén mỗi route ≤ 170 KB, ảnh LCP ≤ 200 KB |
| Số lượng | ≤ 2 font file |
| Chỉ số | LCP ≤ 2.5s, TBT ≤ 200ms |

Con số là ví dụ, đặt theo người dùng và hiện trạng. Ép trong CI (LHCI, `size-limit`, `bundlesize`) thì mới có tác dụng.

## Lỗi thường gặp

- ❌ Đo trên dev server.
- ❌ Chạy Lighthouse một lần rồi kết luận.
- ❌ Chỉ đo trang chủ.
- ❌ Gửi URL đầy đủ có token vào RUM.

## Câu hỏi phỏng vấn

> [!question]- Lab và field khác nhau, tin cái nào?
> Field là sự thật về người dùng và là thứ Google dùng. Lab để tái hiện và chặn thụt lùi.

> [!question]- Được báo "trang chậm", bạn làm gì?
> Hỏi chậm lúc nào (tải hay thao tác), xem RUM/CrUX, tái hiện với throttling, đọc waterfall và flame chart, sửa nút thắt lớn nhất, đo lại.

## Tham khảo

- [web.dev: How to measure speed](https://web.dev/articles/how-to-measure-speed)
- [web-vitals](https://github.com/GoogleChrome/web-vitals)
- [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci)
- [Chrome: Lighthouse performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring)

---

[← Runtime performance](04-runtime-performance.md) · [HTTP caching →](06-http-caching.md)
