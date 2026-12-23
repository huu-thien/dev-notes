---
title: "Angular: SSR, hybrid rendering, hydration và incremental hydration"
status: done
---

# Angular: SSR, hybrid rendering, hydration và incremental hydration

> [!summary] Tóm tắt 30 giây
> - 3 chế độ theo **từng route**: `Client` (CSR), `Server` (SSR), `Prerender` (SSG).
> - **Hydration** gắn JavaScript vào HTML có sẵn thay vì dựng lại.
> - **Incremental hydration** hydrate từng khối `@defer` khi cần, mặc định bật ở v22 khi dùng `provideClientHydration()`.
> - Angular Universal (`@nguniversal/*`) là cách cũ, nay là `@angular/ssr`.

## Mục lục

- [1. CSR, SSR, SSG](#1-csr-ssr-ssg)
- [2. Thiết lập](#2-thiết-lập)
- [3. Server routes](#3-server-routes)
- [4. Prerender](#4-prerender)
- [5. Hydration](#5-hydration)
- [6. Incremental hydration](#6-incremental-hydration)
- [7. Viết code chạy được trên server](#7-viết-code-chạy-được-trên-server)
- [8. Dữ liệu và transfer cache](#8-dữ-liệu-và-transfer-cache)
- [9. Server và triển khai](#9-server-và-triển-khai)
- [10. Cách cũ: Angular Universal](#10-cách-cũ-angular-universal)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. CSR, SSR, SSG

| | CSR | SSR | SSG (prerender) |
|---|---|---|---|
| HTML tạo ở | browser | server, mỗi request | lúc build |
| Nội dung đầu tiên | chậm | nhanh | nhanh nhất (CDN) |
| SEO | kém ổn định | tốt | tốt |
| Chi phí server | thấp | cao | thấp |
| Dữ liệu cá nhân hóa | được | được | không (trừ phần tải ở client) |
| Hợp với | dashboard sau login | trang động cần SEO | blog, docs, landing |

**Cái giá của SSR**: server tốn CPU cho mỗi request, TTFB tăng nếu lấy dữ liệu chậm, và code phải chạy được ở cả hai môi trường (phức tạp hơn khi phát triển và vận hành).

**Hybrid rendering** = chọn chế độ cho từng route trong cùng một app. Sau lần tải đầu, app vẫn điều hướng như SPA.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server Angular
    participant A as API
    B->>S: GET /product/1
    S->>A: lấy dữ liệu
    A-->>S: JSON
    S-->>B: HTML đầy đủ và state đã serialize
    Note over B: Người dùng thấy nội dung
    B->>B: tải JavaScript, hydrate
    Note over B: Tương tác được
```

SSR cải thiện thời điểm **thấy** nội dung (FCP, LCP), không tự làm trang **tương tác** nhanh hơn: vẫn phải tải JavaScript.

## 2. Thiết lập

```bash
ng new my-app --ssr
ng add @angular/ssr     # dự án có sẵn
```

Sinh ra `server.ts`, `main.server.ts`, `app.config.server.ts`, `app.routes.server.ts`.

## 3. Server routes

```ts
// app.routes.server.ts
import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'dashboard', renderMode: RenderMode.Client },
  { path: 'product/:id', renderMode: RenderMode.Server },
  { path: 'legacy', renderMode: RenderMode.Server, status: 410, headers: { 'X-Robots-Tag': 'noindex' } },
  { path: '**', renderMode: RenderMode.Server },
];
```

```ts
// app.config.server.ts
import { mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';

export const config = mergeApplicationConfig(appConfig, {
  providers: [provideServerRendering(withRoutes(serverRoutes))],
});
```

`withAppShell(AppShell)` dựng khung cho route CSR.

Redirect: SSR dùng status HTTP 301/302, prerender dùng `<meta http-equiv="refresh">`.

## 4. Prerender

```ts
{
  path: 'post/:slug',
  renderMode: RenderMode.Prerender,
  async getPrerenderParams() {
    const posts = inject(PostService); // inject phải gọi TRƯỚC await đầu tiên
    return (await posts.slugs()).map((slug) => ({ slug }));
  },
  fallback: PrerenderFallback.Server,
}
```

| `fallback` | Đường dẫn không prerender |
|---|---|
| `Server` (mặc định) | SSR |
| `Client` | CSR |
| `None` | Angular không xử lý |

`outputMode: "static"` trong `angular.json`: chỉ xuất file tĩnh, không cần Node.

## 5. Hydration

```ts
providers: [provideClientHydration()]
```

Angular **tái sử dụng** DOM server render và gắn listener, tránh nhấp nháy. Điều kiện: DOM server và client phải khớp.

| Nguyên nhân mismatch | Sửa |
|---|---|
| Thao tác DOM trực tiếp (`innerHTML`, `appendChild`) | để Angular render, hoặc `afterNextRender` |
| HTML không hợp lệ (`<div>` trong `<p>`, `<table>` thiếu `<tbody>`) | sửa markup |
| `@if (isBrowser)` cho ra cây khác nhau | render giống nhau, đổi sau khi hydrate |
| Giá trị ngẫu nhiên, thời gian | tính ở server rồi chuyển sang, hoặc chỉ render ở client |

Tạm bỏ qua cho một component: `host: { ngSkipHydration: 'true' }`.

**Event replay**: click trước khi hydrate xong được ghi lại và phát lại (`withEventReplay()`, được bật tự động cùng incremental hydration).

## 6. Incremental hydration

HTML của khối `@defer` được render **đầy đủ trên server**, còn JavaScript chỉ tải và hydrate khi trigger.

```html
<app-product-info />

@defer (on idle; hydrate on viewport) {
  <app-reviews />
} @placeholder {
  <p>Đánh giá</p>
}

@defer (hydrate never) {
  <app-static-footer />
}
```

| Trigger | Ý nghĩa |
|---|---|
| `hydrate on idle / viewport / interaction / hover / immediate / timer(2s)` | hydrate khi sự kiện |
| `hydrate when expr` | chỉ tác dụng với khối dehydrated ngoài cùng |
| `hydrate never` | giữ HTML tĩnh, con cũng không hydrate |

- Trigger `hydrate` chỉ áp dụng cho **lần tải đầu**. Điều hướng phía client dùng trigger thường (`on idle`).
- Khối lồng nhau hydrate từ ngoài vào trong.
- `@placeholder` vẫn cần cho điều hướng client.
- Tắt: `provideClientHydration(withNoIncrementalHydration())`.

## 7. Viết code chạy được trên server

```ts
export class Widget {
  private readonly document = inject(DOCUMENT); // không dùng biến document global

  constructor() {
    afterNextRender(() => {
      const saved = localStorage.getItem('layout'); // chỉ chạy ở browser
    });
  }
}
```

- `window`, `localStorage` không tồn tại trên server.
- Ưu tiên provider theo nền tảng hơn `isPlatformBrowser` rải rác.
- State ở module-level hoặc `useValue` top-level **dùng chung giữa các request**: rò rỉ dữ liệu người dùng. Dùng `useFactory` hoặc service trong DI.
- `REQUEST`, `RESPONSE_INIT`, `REQUEST_CONTEXT` cho truy cập request/response (`null` khi build, CSR, SSG).
- Meta SEO: service `Meta`, `Title`.

## 8. Dữ liệu và transfer cache

Response `HttpClient` lấy trên server được nhúng vào HTML, client dùng lại khi hydrate nên **không gọi lần hai**. Mặc định cache `GET`, `HEAD`, `QUERY` không kèm auth/cookie, bỏ qua response cấm cache.

```ts
provideClientHydration(
  withHttpTransferCacheOptions({
    includePostRequests: false,
    filter: (req) => !req.url.includes('/api/profile'),
  }),
)
http.get('/api/x', { transferCache: false });
```

> [!warning] Dữ liệu trong HTML là công khai
> `includeRequestsWithAuthHeaders`, `includeNonCacheableRequests` có thể đưa dữ liệu riêng vào trang bị CDN cache.

Mỗi response body tối đa 1 MB với fetch backend (lỗi NG02825), chỉnh bằng `maxResponseBodySize` trong `provideServerRendering`.

`TransferState` dùng trực tiếp khi dữ liệu không đi qua HttpClient:

```ts
import { TransferState, makeStateKey, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformServer } from '@angular/common';

const FLAGS = makeStateKey<Record<string, boolean>>('flags');

export class FlagStore {
  private readonly state = inject(TransferState);
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));

  async load() {
    const cached = this.state.get(FLAGS, null);
    if (cached) return cached;
    const flags = await fetchFlags();
    if (this.isServer) this.state.set(FLAGS, flags);
    return flags;
  }
}
```

`TransferState` nay export từ `@angular/core` (trước ở `@angular/platform-browser`).

## 9. Server và triển khai

```ts
import { AngularNodeAppEngine, createNodeRequestHandler, writeResponseToNodeResponse } from '@angular/ssr/node';
import express from 'express';

const app = express();
const angularApp = new AngularNodeAppEngine();

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

export const reqHandler = createNodeRequestHandler(app);
```

Runtime khác (edge, serverless dùng Web `Request`/`Response`): `AngularAppEngine` và `createRequestHandler` từ `@angular/ssr`. Phải cấu hình danh sách host được phép để tránh SSRF: xem hướng dẫn security của Angular.

## 10. Cách cũ: Angular Universal

```bash
ng add @nguniversal/express-engine   # đã ngừng, đừng dùng
npm run build:ssr && npm run serve:ssr
```

Dự án cũ có `app.server.module.ts`, `ngExpressEngine`, `BrowserModule.withServerTransition()`. Hướng chuyển: `ng update` lên v17+ (thay bằng `@angular/ssr`), rồi dùng server routes. Công cụ prerender bên ngoài không còn cần thiết.

## 11. Câu hỏi phỏng vấn

> [!question]- SSR giải quyết gì, không giải quyết gì?
> Thấy nội dung sớm và SEO. Không giảm lượng JavaScript, không tự cải thiện tương tác.

> [!question]- Hydration khác render lại?
> Gắn vào DOM có sẵn, không phá và tạo mới.

> [!question]- Hybrid rendering?
> Mỗi route một chế độ: Client, Server, Prerender.

> [!question]- Incremental hydration lợi gì?
> HTML đầy đủ ngay nhưng JavaScript của từng khối tải khi cần, giảm bundle ban đầu.

> [!question]- Làm sao tránh gọi API hai lần?
> HTTP transfer cache, `id` của resource, hoặc `TransferState`.

## Tham khảo

- [SSR và hybrid rendering](https://angular.dev/guide/ssr)
- [Hydration](https://angular.dev/guide/hydration)
- [Incremental hydration](https://angular.dev/guide/incremental-hydration)

---

Bài trước: [HttpClient](./12-http-and-rxjs-interop.md) · Bài sau: [State management](./14-state-management.md)
