---
title: "Angular: Hiệu năng và bảo mật"
status: done
---

# Angular: Hiệu năng và bảo mật

> [!summary] Tóm tắt 30 giây
> - Tải: lazy route, `@defer`, `NgOptimizedImage`, SSR + incremental hydration.
> - Chạy: signals, OnPush, zoneless, `track`, virtual scroll.
> - Đo trước khi tối ưu: Angular DevTools, Chrome Performance, Lighthouse.
> - Bảo mật: Angular tự escape và sanitize, đừng tắt nó.

## Mục lục

- [1. Đo](#1-đo)
- [2. Kích thước tải](#2-kích-thước-tải)
- [3. Ảnh](#3-ảnh)
- [4. Runtime](#4-runtime)
- [5. Animation](#5-animation)
- [6. XSS](#6-xss)
- [7. CSRF, CSP và token](#7-csrf-csp-và-token)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Đo

- **Angular DevTools**: profiler cho biết component nào tốn thời gian CD, xem signal graph.
- Chrome DevTools Performance có track riêng của Angular (`ng.enableProfiling()` ở dev mode).
- Core Web Vitals: LCP, INP, CLS.
- `ng build --stats-json` để phân tích bundle. Đặt `budgets` trong `angular.json`.

## 2. Kích thước tải

| Kỹ thuật | Cách |
|---|---|
| Lazy route | `loadComponent`, `loadChildren` |
| Lazy khối template | `@defer` |
| Lazy service | `injectAsync` |
| Preload | `withPreloading(PreloadAllModules)` |
| AOT, tree-shaking, minify | mặc định khi `ng build` |

Import có chọn lọc, tránh thư viện lớn cho việc nhỏ.

## 3. Ảnh

```ts
imports: [NgOptimizedImage]
```

```html
<img ngSrc="hero.jpg" width="1200" height="600" priority alt="Ảnh bìa" />
<img ngSrc="avatar.jpg" width="48" height="48" alt="" />
<div style="position: relative; height: 300px"><img ngSrc="bg.jpg" fill alt="" /></div>
```

`width`/`height` chống CLS, mặc định lazy, `priority` cho ảnh LCP. Kết hợp image loader của CDN để có `srcset`.

## 4. Runtime

- `computed`/pure pipe thay vì gọi hàm nặng trong template.
- `@for ... track item.id`.
- Danh sách hàng nghìn dòng: CDK virtual scroll.

```html
<cdk-virtual-scroll-viewport itemSize="48" style="height: 400px">
  <div *cdkVirtualFor="let item of items">{{ item.name }}</div>
</cdk-virtual-scroll-viewport>
```

- Debounce input, hủy request cũ.
- Việc tính nặng: Web Worker (`ng g web-worker name`).
- Hủy subscription và timer để khỏi rò rỉ.

## 5. Animation

`@angular/animations` (`trigger`, `state`, `transition`) **deprecated từ v20.2**. Dùng CSS với `animate.enter` / `animate.leave`:

```html
@if (open()) {
  <div animate.enter="fade-in" animate.leave="fade-out">Panel</div>
}
```

```css
.fade-in { animation: fade 200ms ease-out; }
.fade-out { animation: fade 200ms ease-in reverse; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
```

Không trộn hai kiểu trong cùng một component. TestBed tắt animation mặc định.

## 6. XSS

Angular coi mọi giá trị là **không tin cậy**: interpolation luôn hiển thị dạng text, `[innerHTML]`, `[href]` được sanitize.

```html
<p>{{ userInput }}</p>              <!-- an toàn: hiển thị nguyên văn -->
<div [innerHTML]="userHtml"></div>  <!-- bỏ script, handler -->
```

`DomSanitizer.bypassSecurityTrustHtml/Url/ResourceUrl` **tắt** bảo vệ: chỉ dùng với dữ liệu bạn kiểm soát hoàn toàn.

❌ `el.nativeElement.innerHTML = userInput` bỏ qua sanitizer.

❌ Ghép template từ input người dùng rồi compile JIT.

## 7. CSRF, CSP và token

- `HttpClient` tự gắn header XSRF từ cookie cho request ghi **cùng origin** (cấu hình bằng `withXsrfConfiguration`). Server phải phát cookie và kiểm tra.
- CSP: Angular hỗ trợ nonce (`ngCspNonce`, token `CSP_NONCE`) và Trusted Types.
- Token trong `localStorage` bị XSS đọc được: cân nhắc cookie `HttpOnly`, `Secure`, `SameSite`.
- Không nhúng secret vào bundle: mọi thứ ở client đều công khai.
- Guard chỉ là UX, phân quyền ở server.

## 8. Câu hỏi phỏng vấn

> [!question]- Cách tối ưu app Angular chậm?
> Đo trước. Tải: lazy, defer, ảnh, budgets. Runtime: signals/OnPush, track, virtual scroll, hủy leak.

> [!question]- Angular chống XSS thế nào?
> Escape và sanitize theo ngữ cảnh, trừ khi bạn gọi `bypassSecurityTrust*`.

> [!question]- AOT lợi gì cho bảo mật?
> Template biên dịch lúc build, không eval template lúc chạy.

## Tham khảo

- [Performance](https://angular.dev/best-practices/performance)
- [NgOptimizedImage](https://angular.dev/guide/image-optimization)
- [Security](https://angular.dev/best-practices/security)
- [Animations](https://angular.dev/guide/animations)

---

Bài trước: [Testing](./15-testing.md) · Bài sau: [Migration](./17-migration.md)
