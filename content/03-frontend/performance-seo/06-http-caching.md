---
title: "HTTP caching, CDN và Service Worker"
status: done
---

# HTTP caching, CDN và Service Worker

> [!summary] Tóm tắt 30 giây
> - File có **hash trong tên**: `Cache-Control: public, max-age=31536000, immutable`.
> - HTML: `Cache-Control: no-cache` + `ETag`, luôn hỏi lại, không đổi thì nhận **304**.
> - `no-cache` = được lưu nhưng phải revalidate. `no-store` = không lưu.
> - Không gửi header thì browser **tự đoán** (heuristic caching).

## Mục lục

- [1. Các tầng cache](#1-các-tầng-cache)
- [2. Fresh, stale và revalidation](#2-fresh-stale-và-revalidation)
- [3. Cache-Control](#3-cache-control)
- [4. Chiến lược theo loại tài nguyên](#4-chiến-lược-theo-loại-tài-nguyên)
- [5. Vary và CDN](#5-vary-và-cdn)
- [6. Service Worker](#6-service-worker)

## 1. Các tầng cache

```mermaid
flowchart LR
    B["Browser: memory, disk, service worker"] --> CDN["Shared cache: CDN, proxy"]
    CDN --> O["Origin server"]
```

**Private cache** (browser) phục vụ một người. **Shared cache** (CDN) phục vụ nhiều người: cache nhầm response cá nhân ở đây là lộ dữ liệu.

## 2. Fresh, stale và revalidation

Response còn trong `max-age` là **fresh**: dùng ngay, không request. Hết hạn là **stale**: hỏi lại bằng conditional request.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: GET /page
    S-->>B: 200, ETag "abc", no-cache
    B->>S: GET /page, If-None-Match "abc"
    S-->>B: 304 Not Modified (không body)
```

| Validator | Request gửi lại | Ghi chú |
|---|---|---|
| `ETag` | `If-None-Match` | Chính xác, ưu tiên hơn |
| `Last-Modified` | `If-Modified-Since` | Độ phân giải 1 giây |

304 tiết kiệm băng thông nhưng **vẫn tốn một round trip**.

## 3. Cache-Control

| Directive | Nghĩa |
|---|---|
| `max-age=N` | Fresh trong N giây |
| `s-maxage=N` | Như trên, riêng shared cache |
| `no-cache` | Lưu được, **phải revalidate** trước khi dùng |
| `no-store` | Không lưu |
| `private` | Chỉ browser được lưu |
| `public` | Shared cache được lưu, kể cả request có `Authorization` |
| `must-revalidate` | Hết hạn thì không được dùng bản cũ |
| `immutable` | Đừng revalidate khi còn fresh, kể cả reload |
| `stale-while-revalidate=N` | Trả bản cũ ngay, cập nhật ngầm trong N giây sau khi hết hạn |
| `stale-if-error=N` | Origin lỗi thì dùng bản cũ (chủ yếu CDN) |

**Heuristic caching**: không có `Cache-Control`/`Expires` nhưng có `Last-Modified`, cache có thể tự giữ khoảng 10% tuổi của file. Luôn khai báo rõ.

`Expires` và `Pragma: no-cache` là cách cũ của HTTP/1.0.

## 4. Chiến lược theo loại tài nguyên

| Tài nguyên | Header | Lý do |
|---|---|---|
| `app.3f9a1c.js`, ảnh có hash | `public, max-age=31536000, immutable` | Nội dung đổi thì URL đổi (**cache busting**) |
| HTML | `no-cache` | URL cố định, phải luôn mới |
| HTML cá nhân hoá | `private, no-cache` | Không để CDN giữ |
| Dữ liệu nhạy cảm | `no-store` | |
| API công khai đổi chậm | `public, max-age=60, stale-while-revalidate=300` | |
| Ảnh URL cố định (`/logo.png`) | `max-age` ngắn + `ETag` | Không bust được |

Cấu hình Nginx:

```nginx
location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}
location / {
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /index.html;
}
```

Express:

```js
app.use('/assets', express.static('dist/assets', { maxAge: '1y', immutable: true }));
app.get('/{*path}', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile('dist/index.html', { root: import.meta.dirname });
});
```

> [!warning] Đừng đặt immutable cho mọi đường dẫn
> `source: '/(.*)'` với `max-age=31536000, immutable` khoá cả HTML trong cache một năm: người dùng không thấy bản deploy mới và bạn **không thu hồi được**. Chỉ áp cho URL có hash. Next.js đã tự đặt header này cho `/_next/static/`.

Khi deploy, giữ lại chunk cũ một thời gian: tab đang mở vẫn gọi tên file cũ.

## 5. Vary và CDN

`Vary` thêm request header vào cache key:

```http
Vary: Accept-Encoding
```

- `Vary: Accept-Language` nếu cùng URL trả nhiều ngôn ngữ (tốt hơn: URL riêng).
- Tránh `Vary: User-Agent` và `Vary: Cookie`: gần như không bao giờ hit.

CDN: cache key, TTL riêng (`s-maxage`, `CDN-Cache-Control`), purge theo URL hoặc tag. Query param tracking (`utm_*`) làm giảm hit nếu nằm trong key. Response có `Set-Cookie` thường không được cache.

Nén và định dạng: `Content-Encoding: br` hoặc `zstd`. **Compression dictionary transport** (gửi delta so với phiên bản cũ) chưa đủ browser.

## 6. Service Worker

Proxy chạy trong browser, chặn `fetch` của trang trong scope. Cần HTTPS (hoặc localhost).

| Chiến lược | Cách làm | Hợp với |
|---|---|---|
| **Cache First** | Có cache thì trả, không thì tải | Asset có hash, font |
| **Network First** | Thử mạng, lỗi thì cache | HTML, dữ liệu cần mới |
| **Stale While Revalidate** | Trả cache, cập nhật ngầm | Avatar, nội dung đổi vừa |
| Cache Only / Network Only | | App shell precache / thanh toán |

```js
// sw.js
const CACHE = 'static-v2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/offline.html'])));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {                       // network first
    e.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }

  if (new URL(request.url).pathname.startsWith('/assets/')) { // cache first
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) await cache.put(request, res.clone());
      return res;
    })());
  }
});
```

```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}
```

Vòng đời: install → waiting → activate. Bản mới **đợi** tới khi mọi tab dùng bản cũ đóng. `skipWaiting()` bỏ qua nhưng trang cũ có thể gặp asset mới không khớp. Thư viện **Workbox** đóng gói sẵn các chiến lược.

Chỉ thêm Service Worker khi thật sự cần offline: SW lỗi khó gỡ khỏi máy người dùng.

## Lỗi thường gặp

- ❌ Nghĩ `no-cache` là không cache.
- ❌ CDN cache response có dữ liệu người dùng vì thiếu `private`/`no-store`.
- ❌ Cache busting bằng `?v=1` sửa tay.
- ❌ SW cache `sw.js` hoặc HTML theo cache-first.

## Câu hỏi phỏng vấn

> [!question]- no-cache khác no-store?
> no-cache lưu nhưng hỏi lại mỗi lần. no-store không lưu.

> [!question]- ETag hoạt động thế nào?
> Server gắn định danh phiên bản. Lần sau client gửi `If-None-Match`, trùng thì server trả 304 không body.

> [!question]- Deploy rồi mà người dùng vẫn thấy bản cũ?
> Xem header của HTML, cache CDN (cần purge), service worker.

## Tham khảo

- [MDN: HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)
- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111.html)
- [web.dev: Service worker caching strategies](https://web.dev/learn/pwa/serving)

---

[← Đo đạc](05-measuring-performance.md) · [SEO kỹ thuật →](07-technical-seo.md)
