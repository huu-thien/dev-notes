---
title: "HTTP caching và ETag"
status: done
---

# HTTP caching và ETag

> [!summary] Tóm tắt 30 giây
> - `Cache-Control` quyết định **ai** được cache và **bao lâu** response còn **fresh**.
> - Hết fresh thì **revalidate**: gửi `If-None-Match` với `ETag`, không đổi thì server trả `304` không body.
> - `no-cache` là "cache được nhưng phải hỏi lại". `no-store` mới là "không lưu".
> - `ETag` + `If-Match` chống **lost update** (optimistic concurrency).

## Mục lục

- [1. Hai tầng cache](#1-hai-tầng-cache)
- [2. Cache-Control](#2-cache-control)
- [3. Revalidation với ETag](#3-revalidation-với-etag)
- [4. Vary và cache key](#4-vary-và-cache-key)
- [5. If-Match chống ghi đè](#5-if-match-chống-ghi-đè)
- [6. Công thức hay dùng](#6-công-thức-hay-dùng)
- [7. CDN và cache phía server](#7-cdn-và-cache-phía-server)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Hai tầng cache

```mermaid
flowchart LR
    B["Browser: private cache"] --> C["CDN, proxy: shared cache"] --> S["Origin server"]
```

Quy tắc nằm ở [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111). Cache phía server (Redis) là chuyện khác: xem [Caching trong backend](../general/04-caching.md).

## 2. Cache-Control

| Directive (response) | Ý nghĩa |
|---|---|
| `max-age=60` | Fresh 60 giây |
| `s-maxage=300` | Như `max-age` nhưng chỉ cho shared cache, ưu tiên hơn |
| `public` | Shared cache được lưu, kể cả khi request có `Authorization` |
| `private` | Chỉ cache của một người dùng |
| `no-cache` | Được lưu, **phải revalidate** trước khi dùng |
| `no-store` | Không lưu ở đâu |
| `must-revalidate` | Hết fresh thì không được dùng bản cũ |
| `immutable` | Không đổi trong suốt thời gian fresh, khỏi revalidate (RFC 8246) |
| `stale-while-revalidate=30` | Trong 30 giây sau khi hết fresh: trả bản cũ ngay, làm mới ngầm (RFC 5861) |
| `stale-if-error=600` | Origin lỗi thì dùng bản cũ (RFC 5861) |

Không có `Cache-Control` không có nghĩa là không cache: cache được phép tự đoán thời gian (heuristic freshness), thường dựa trên `Last-Modified`. Nên luôn khai báo rõ.

## 3. Revalidation với ETag

`ETag` là "dấu vân tay" của representation.

- **Strong** `"abc"`: giống từng byte.
- **Weak** `W/"abc"`: tương đương về nội dung, không dùng được cho `If-Match` và range.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: GET /users/1
    S-->>C: 200, ETag "v1", Cache-Control max-age=0
    C->>S: GET /users/1, If-None-Match "v1"
    S-->>C: 304 Not Modified, không body
    Note over S: dữ liệu được sửa
    C->>S: GET /users/1, If-None-Match "v1"
    S-->>C: 200, ETag "v2", body mới
```

`Last-Modified` / `If-Modified-Since` làm việc tương tự nhưng chỉ chính xác tới giây. Có `If-None-Match` thì `If-Modified-Since` bị bỏ qua.

```ts
// run: etag.ts
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';

let user = { id: 1, name: 'An', version: 1 };
const etagOf = (s: string) => `"${createHash('sha1').update(s).digest('base64url').slice(0, 12)}"`;

const server = createServer(async (req, res) => {
  const body = JSON.stringify(user);
  const etag = etagOf(body);

  if (req.method === 'GET') {
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304).end();
    return void res.end(body);
  }

  // PUT: bắt buộc If-Match
  if (!req.headers['if-match']) return void res.writeHead(428).end();
  if (req.headers['if-match'] !== etag) return void res.writeHead(412).end();
  let raw = '';
  for await (const c of req) raw += c;
  // kiểm tra lại: trong lúc await đọc body, request khác có thể đã ghi
  if (req.headers['if-match'] !== etagOf(JSON.stringify(user))) return void res.writeHead(412).end();
  user = { ...user, ...JSON.parse(raw), version: user.version + 1 };
  res.writeHead(204, { ETag: etagOf(JSON.stringify(user)) }).end();
});

server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/users/1`;

const first = await fetch(url);
await first.text();
const etag = first.headers.get('etag')!;
console.log(first.status); // 200
console.log((await fetch(url, { headers: { 'If-None-Match': etag } })).status); // 304

const put = (name: string, ifMatch?: string) =>
  fetch(url, {
    method: 'PUT',
    headers: ifMatch ? { 'If-Match': ifMatch } : {},
    body: JSON.stringify({ name }),
  }).then((r) => r.status);

console.log(await put('Bình')); // 428
console.log(await put('Bình', etag)); // 204
console.log(await put('Chi', etag)); // 412
server.close();
```

> [!note]
> `fetch` của Node **không có HTTP cache** nên ta thấy `304` trực tiếp. Trong browser, cache tự revalidate và code JavaScript thường nhận `200` với body lấy từ cache.

Express tự sinh weak ETag cho `res.send` và tự trả `304`. Cách đó tiết kiệm **băng thông**, không tiết kiệm công **truy vấn và serialize**. Muốn bỏ cả công đó, sinh ETag từ `version`/`updatedAt` và kiểm tra trước khi đọc dữ liệu nặng.

```ts
@Get(':id')
@Header('Cache-Control', 'private, no-cache')
async findOne(
  @Param('id') id: string,
  @Headers('if-none-match') inm: string | undefined,
  @Res({ passthrough: true }) res: Response,
) {
  const etag = `"${await this.users.getVersion(id)}"`; // truy vấn rẻ
  res.setHeader('ETag', etag);
  if (inm === etag) {
    res.status(304);
    return;
  }
  return this.users.findDetail(id);
}
```

Đoạn trên so sánh đơn giản. Đầy đủ theo RFC thì `If-None-Match` có thể là danh sách, có `W/` hoặc `*`.

## 4. Vary và cache key

Cache key mặc định là method + URL (với `QUERY` còn gồm body). `Vary` thêm header vào key:

```http
Vary: Accept-Encoding, Origin
```

Thiếu `Vary: Origin` khi trả `Access-Control-Allow-Origin` theo từng origin làm CDN phát nhầm header cho origin khác. `Vary: User-Agent` hoặc `Vary: Cookie` gần như vô hiệu hoá cache.

Header `Cache-Status` (RFC 9211) giúp debug: `Cache-Status: ExampleCDN; hit; ttl=120`. `Age` cho biết response đã nằm trong cache bao lâu.

## 5. If-Match chống ghi đè

Hai admin mở cùng một user, người lưu sau đè người trước (**lost update**). `If-Match` buộc "chỉ ghi nếu vẫn là bản tôi đã đọc". Trong database, việc kiểm tra phải **nằm trong câu UPDATE** để nguyên tử:

```sql
UPDATE users SET name = ?, version = version + 1 WHERE id = ? AND version = ?;
-- 0 dòng bị ảnh hưởng: trả 412
```

Xem thêm [Concurrency và transaction](../general/06-concurrency-transactions.md).

## 6. Công thức hay dùng

| Nội dung | Header |
|---|---|
| File có hash trong tên (`app.9f2a.js`) | `public, max-age=31536000, immutable` |
| HTML trang web | `no-cache` |
| API dữ liệu riêng của user | `private, no-cache` |
| API công khai, đổi chậm | `public, max-age=60, s-maxage=300, stale-while-revalidate=30` |
| Token, dữ liệu nhạy cảm | `no-store` |

Xoá cache CDN (purge) không xoá được cache đã nằm trong browser. Vì vậy asset dùng URL có hash, còn HTML trỏ tới nó thì `no-cache`.

## 7. CDN và cache phía server

| Việc | Cách làm |
|---|---|
| Cho CDN cache lâu hơn browser | `s-maxage`, hoặc header riêng `CDN-Cache-Control` (RFC 9213) |
| Xoá có chọn lọc | Purge theo URL hoặc theo tag (`Cache-Tag`, `Surrogate-Key` tuỳ nhà cung cấp) |
| Nhiều request cùng miss | Bật request collapsing để origin chỉ nhận một request |
| Cache response có cookie | Mặc định đừng. Response có `Set-Cookie` mà bị cache dùng chung là lộ phiên |

```http
Cache-Control: public, max-age=60
CDN-Cache-Control: max-age=600, stale-while-revalidate=30
Cache-Tag: product-42, category-book
```

Khi sản phẩm 42 đổi, service gọi API purge theo tag `product-42`. Browser vẫn giữ bản cũ tối đa 60 giây, CDN thì được làm mới ngay.

**Debug nhanh** bằng curl:

```bash
curl -sI https://api.example.com/products/42
curl -sI -H 'If-None-Match: "v7"' https://api.example.com/products/42
```

Nhìn `Cache-Control`, `ETag`, `Age`, `Cache-Status` (hoặc `X-Cache`). `Age` tăng dần giữa hai lần gọi nghĩa là đang trúng cache.

**Cache poisoning**: nếu response phụ thuộc một header không nằm trong cache key (ví dụ `X-Forwarded-Host` dùng để dựng link), kẻ tấn công gửi giá trị độc và CDN phát lại cho mọi người. Chỉ dựng URL từ cấu hình, và khai `Vary` đúng.

## 8. Lỗi thường gặp

❌ Dữ liệu cá nhân trả `Cache-Control: public`: CDN phát cho người khác. ✅ `private` hoặc `no-store`.

❌ Nghĩ `no-cache` là không cache. ✅ Dùng `no-store`.

❌ `max-age=31536000` cho URL không đổi tên (`/main.js`). ✅ Thêm hash vào tên file.

❌ Kiểm tra `If-Match` ở app rồi `UPDATE` không điều kiện. ✅ Đưa version vào `WHERE`.

## 9. Câu hỏi phỏng vấn

> [!question]- no-cache khác no-store
> `no-cache`: được lưu nhưng phải hỏi origin trước khi dùng lại, thường nhận `304`. `no-store`: không lưu.

> [!question]- ETag giúp gì, không giúp gì
> Giúp bỏ việc tải lại body và phát hiện xung đột ghi. Không bỏ được round trip, và nếu ETag sinh từ body đã render thì server vẫn tốn công tạo body.

> [!question]- Làm sao cập nhật ngay một file đã cache 1 năm
> Không thu hồi được. Đổi URL (content hash hoặc query version).

## Tham khảo

- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
- [RFC 9110, mục 13: Conditional requests](https://www.rfc-editor.org/rfc/rfc9110#section-13)
- [RFC 9211: Cache-Status](https://www.rfc-editor.org/rfc/rfc9211)
- [MDN: HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)

---

Bài trước: [Error và idempotency](./04-errors-idempotency.md) · Bài sau: [Rate limiting](./06-rate-limiting.md)
