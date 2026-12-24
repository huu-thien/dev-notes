---
title: "HTTP caching và ETag"
status: done
---

# HTTP caching và ETag

> [!summary] Tóm tắt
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

Request đi qua từng tầng. Tầng nào có bản lưu còn fresh thì trả luôn, các tầng sau **không biết request đã xảy ra**. Đó là lý do cache nhanh, và cũng là lý do bạn không thu hồi được một response đã phát với `max-age` dài.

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

Cache tính **age** (response đã tồn tại bao lâu, gồm cả header `Age` do cache phía trước ghi) rồi so với **freshness lifetime**. `age < lifetime` là fresh. Với `public, max-age=60, stale-while-revalidate=30`, một CDN xử lý như sau:

| Thời điểm | Request tới CDN | CDN làm gì | Client nhận |
|---|---|---|---|
| t=0 | lần đầu | miss, hỏi origin, lưu | `200` bản v1, `Age: 0` |
| t=40 | | age 40 < 60: fresh, không hỏi origin | v1, `Age: 40` |
| t=75 | | stale 15 s, còn trong cửa sổ 30 s: trả ngay, đồng thời revalidate ngầm | v1, `Age: 75` |
| t=76 | | đã nhận bản mới từ origin | v2 |
| (nếu không có request nào tới t=120) | t=120 | quá 60+30: phải chờ origin | bản mới, trả chậm hơn |

`max-age` tính cho từng tầng từ lúc origin sinh response, không cộng dồn: browser nhận response có `max-age=60, Age: 40` chỉ coi nó fresh thêm 20 giây.

Không có `Cache-Control` không có nghĩa là không cache: cache được phép tự đoán thời gian (heuristic freshness), thường là 10% khoảng cách từ `Last-Modified` tới `Date`. File sửa 100 ngày trước có thể bị dùng lại 10 ngày mà không hỏi. Nên luôn khai báo rõ.

## 3. Revalidation với ETag

`ETag` là "dấu vân tay" của representation, do server chọn cách sinh (hash nội dung, version, `updatedAt`); client không được suy diễn.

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

Lần revalidate trên wire:

```http
GET /users/1 HTTP/1.1
Host: api.example.com
If-None-Match: "v1"

HTTP/1.1 304 Not Modified
ETag: "v1"
Cache-Control: private, no-cache
```

`304` không có body. Cache lấy body đã lưu, cập nhật header theo response `304` (nên freshness được tính lại) và giao cho code như một `200`. Server phải gửi lại `ETag`, `Cache-Control`, `Vary` như khi trả `200`.

`If-None-Match` dùng **weak comparison** (`W/"v1"` khớp `"v1"`), còn `If-Match` dùng **strong comparison** (ETag weak không bao giờ khớp). Bẫy thực tế: Nginx khi nén gzip đổi ETag strong thành weak, client gửi lại `W/"..."` trong `If-Match` và luôn nhận `412`.

`Last-Modified` / `If-Modified-Since` làm việc tương tự nhưng chỉ chính xác tới giây: hai lần sửa trong cùng một giây không phân biệt được. Có `If-None-Match` thì `If-Modified-Since` bị bỏ qua.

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

Express tự sinh weak ETag cho `res.send` và tự trả `304`. Cách đó tiết kiệm **bandwidth**, không tiết kiệm công **query và serialize**: server vẫn dựng xong body rồi mới hash và vứt đi. Muốn bỏ cả công đó, sinh ETag từ `version`/`updatedAt` và kiểm tra trước khi đọc dữ liệu nặng.

```ts
@Get(':id')
@Header('Cache-Control', 'private, no-cache')
async findOne(
  @Param('id') id: string,
  @Headers('if-none-match') inm: string | undefined,
  @Res({ passthrough: true }) res: Response,
) {
  const etag = `"${await this.users.getVersion(id)}"`; // query rẻ
  res.setHeader('ETag', etag);
  if (inm === etag) {
    res.status(304);
    return;
  }
  return this.users.findDetail(id);
}
```

Đoạn trên so sánh đơn giản. Đầy đủ theo RFC thì `If-None-Match` có thể là danh sách, có `W/` hoặc `*`. Version phải đổi khi **bất cứ thứ gì** xuất hiện trong representation đổi: nếu `findDetail` ghép tên phòng ban từ bảng khác mà version chỉ của bảng user, client giữ tên cũ mãi.

## 4. Vary và cache key

Cache key mặc định là method + URL (với `QUERY` còn gồm body). `Vary` thêm header vào key:

```http
Vary: Accept-Encoding, Origin
```

Trace khi thiếu `Vary: Origin` mà server trả `Access-Control-Allow-Origin` theo từng origin:

1. Trang `https://a.example.com` gọi `GET /config`. CDN miss, origin trả `Access-Control-Allow-Origin: https://a.example.com`, CDN lưu theo key `GET /config`.
2. Trang `https://b.example.com` gọi cùng URL. CDN hit, trả nguyên header của `a`.
3. Browser của `b` thấy origin không khớp và chặn. Lỗi chỉ xuất hiện khi `a` tới trước, nên trông như ngẫu nhiên.

`Vary: User-Agent` hoặc `Vary: Cookie` tạo quá nhiều biến thể nên gần như vô hiệu hoá cache.

Header `Cache-Status` (RFC 9211) giúp debug: `Cache-Status: ExampleCDN; hit; ttl=120`. `Age` cho biết response đã nằm trong cache bao lâu.

Request dùng method không safe (`PUT`, `POST`, `DELETE`) thành công đi qua một cache sẽ làm cache đó **invalidate** bản lưu của URL ấy (RFC 9111 mục 4.4). Nhưng chỉ cache trên đường đi đó: browser của người khác và các URL khác (danh sách chứa user này) không biết gì.

## 5. If-Match chống ghi đè

Hai admin mở cùng một user, người lưu sau đè người trước (**lost update**). `If-Match` buộc "chỉ ghi nếu vẫn là bản tôi đã đọc":

| Thời điểm | Admin A | Admin B | Server |
|---|---|---|---|
| t1 | `GET` → `ETag "7"` | | version 7 |
| t2 | | `GET` → `ETag "7"` | version 7 |
| t3 | `PUT`, `If-Match "7"`, đổi email | | khớp, ghi, version 8 |
| t4 | | `PUT`, `If-Match "7"`, đổi tên | 7 ≠ 8: `412`, không ghi |
| t5 | | `GET` → `ETag "8"`, thấy email mới, sửa lại tên | ghi, version 9 |

Không có `If-Match`, ở t4 bản của B (chứa email cũ) ghi đè và thay đổi của A mất mà không ai nhận lỗi. `428 Precondition Required` dùng để bắt client phải gửi `If-Match`.

Trong database, việc kiểm tra phải **nằm trong câu UPDATE** để atomic:

```sql
UPDATE users SET name = ?, version = version + 1 WHERE id = ? AND version = ?;
-- 0 dòng bị ảnh hưởng: trả 412
```

Đọc version, so sánh trong app rồi `UPDATE` không điều kiện thì hai request cùng qua được bước so sánh. Demo ở mục 3 phải kiểm tra lại sau `await` cũng vì lý do này. Xem thêm [Concurrency và transaction](../general/06-concurrency-transactions.md).

## 6. Công thức hay dùng

| Nội dung | Header |
|---|---|
| File có hash trong tên (`app.9f2a.js`) | `public, max-age=31536000, immutable` |
| HTML trang web | `no-cache` |
| API dữ liệu riêng của user | `private, no-cache` |
| API công khai, đổi chậm | `public, max-age=60, s-maxage=300, stale-while-revalidate=30` |
| Token, dữ liệu nhạy cảm | `no-store` |

Xoá cache CDN (purge) không xoá được cache đã nằm trong browser. Vì vậy asset dùng URL có hash, còn HTML trỏ tới nó thì `no-cache`. Deploy xong, lần tải trang sau revalidate HTML, nhận tên file mới, và chỉ tải những file đổi hash.

## 7. CDN và cache phía server

| Việc | Cách làm |
|---|---|
| Cho CDN cache lâu hơn browser | `s-maxage`, hoặc header riêng `CDN-Cache-Control` (RFC 9213) |
| Xoá có chọn lọc | Purge theo URL hoặc theo tag (`Cache-Tag`, `Surrogate-Key` tuỳ nhà cung cấp) |
| Nhiều request cùng miss | Bật request collapsing để origin chỉ nhận một request |
| Cache response có cookie | Mặc định đừng. Response có `Set-Cookie` mà bị cache dùng chung là lộ session |

Khi một key phổ biến hết hạn, hàng nghìn request cùng miss và đổ xuống origin một lúc (cache stampede). Request collapsing giữ các request đến sau chờ request đầu; `stale-while-revalidate` thì cho chúng bản cũ.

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

Nhìn `Cache-Control`, `ETag`, `Age`, `Cache-Status` (hoặc `X-Cache`). `Age` tăng dần giữa hai lần gọi nghĩa là đang hit cache. `curl -I` gửi `HEAD`; nếu server xử lý `HEAD` khác `GET`, dùng `curl -s -D - -o /dev/null`.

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
