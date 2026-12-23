---
title: "HTTP: method, status, header, HTTP/2 và HTTP/3"
status: done
---

# HTTP: method, status, header, HTTP/2 và HTTP/3

> [!summary] Tóm tắt 30 giây
> - HTTP là giao thức **request/response**, **stateless**: mỗi request tự mang đủ thông tin để server xử lý.
> - **Ngữ nghĩa** (method, status, header) nằm ở RFC 9110 và giống nhau cho HTTP/1.1, HTTP/2, HTTP/3. Ba phiên bản chỉ khác cách **đóng gói và vận chuyển**.
> - `GET`, `HEAD`, `OPTIONS`, `QUERY` là **safe**. Thêm `PUT`, `DELETE` vào thì được nhóm **idempotent**. `POST`, `PATCH` không được đảm bảo.
> - **QUERY** (RFC 10008, tháng 6/2026): truy vấn an toàn, idempotent, cache được, nhưng có body.
> - HTTP/2 ghép nhiều stream trên một kết nối TCP. HTTP/3 chạy trên **QUIC** (UDP), mất gói của stream này không chặn stream khác.

## Mục lục

- [1. Một request và response](#1-một-request-và-response)
- [2. Method](#2-method)
- [3. QUERY method](#3-query-method)
- [4. Status code](#4-status-code)
- [5. Header](#5-header)
- [6. HTTP/1.1, HTTP/2, HTTP/3](#6-http11-http2-http3)
- [7. HTTPS](#7-https)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Một request và response

```http
POST /orders?notify=true HTTP/1.1
Host: api.example.com
Content-Type: application/json
Accept: application/json
Authorization: Bearer <token>
Content-Length: 27

{"productId":"p_1","qty":2}
```

```http
HTTP/1.1 201 Created
Location: /orders/o_100
Content-Type: application/json
Cache-Control: no-store

{"id":"o_100","status":"pending"}
```

| Phần | Request | Response |
|---|---|---|
| Dòng đầu | method, target, version | version, status code |
| Header | metadata: host, kiểu nội dung, xác thực | metadata: kiểu nội dung, cache, cookie |
| Body (content) | dữ liệu gửi lên | dữ liệu trả về |

```mermaid
sequenceDiagram
    participant C as Client
    participant D as DNS
    participant S as Server
    C->>D: api.example.com là IP nào
    D-->>C: 203.0.113.10
    C->>S: TCP hoặc QUIC handshake
    C->>S: TLS handshake
    C->>S: HTTP request
    S-->>C: HTTP response
    Note over C,S: Kết nối được giữ lại cho request sau
```

## 2. Method

| Method | Ý nghĩa | Safe | Idempotent | Request body | Response cache được |
|---|---|:-:|:-:|---|---|
| `GET` | Lấy representation | ✅ | ✅ | Không có ngữ nghĩa | ✅ |
| `HEAD` | Như GET nhưng chỉ header | ✅ | ✅ | Không | ✅ |
| `QUERY` | Truy vấn theo nội dung body | ✅ | ✅ | Có | ✅ |
| `OPTIONS` | Hỏi khả năng của resource, preflight | ✅ | ✅ | Hiếm | ❌ |
| `POST` | Xử lý theo quy tắc của resource (tạo con, chạy lệnh) | ❌ | ❌ | Có | Chỉ khi có freshness và `Content-Location` (hiếm dùng) |
| `PUT` | Tạo hoặc **thay toàn bộ** tại URI đã biết | ❌ | ✅ | Có | ❌ |
| `PATCH` | Sửa **một phần** | ❌ | ❌ (không đảm bảo) | Có | Hiếm dùng |
| `DELETE` | Xoá | ❌ | ✅ | Không có ngữ nghĩa chung | ❌ |

- **Safe**: client không yêu cầu thay đổi trạng thái. Server vẫn được ghi log, đếm lượt xem.
- **Idempotent**: gửi N lần giống hệt có **tác dụng mong muốn** như gửi một lần. Response có thể khác: `DELETE` lần đầu trả `204`, lần sau `404`, trạng thái server vẫn như nhau.

> [!warning] GET không được gây side effect
> Crawler, prefetch của browser, proxy tự retry đều tin rằng `GET` an toàn. `GET /users/1/delete` sẽ có ngày bị gọi "vô tình".

### PUT khác PATCH

```http
PUT /users/1
Content-Type: application/json

{"name":"An","email":"an@example.com"}
```

`PUT` thay cả resource: field không gửi coi như không còn. `PATCH` mô tả **thay đổi**, và định dạng của thay đổi phải khai báo qua `Content-Type`:

| Định dạng | RFC | Ví dụ | Đặc điểm |
|---|---|---|---|
| `application/merge-patch+json` | 7396 | `{"name":"Bình","phone":null}` | Đơn giản; `null` nghĩa là xoá field; không sửa được một phần tử của mảng |
| `application/json-patch+json` | 6902 | `[{"op":"replace","path":"/tags/0","value":"a"}]` | Chính xác; op `test` kiểm tra điều kiện trước khi sửa |

```ts
// run: merge-patch.ts
type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const isObject = (v: unknown): v is Record<string, Json> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// Thuật toán JSON Merge Patch (RFC 7396)
function mergePatch(target: Json, patch: Json): Json {
  if (!isObject(patch)) return patch;
  const result: Record<string, Json> = isObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = mergePatch(result[key] ?? null, value);
  }
  return result;
}

const user = { name: 'An', phone: '000', address: { city: 'HN', zip: '1' } };
console.log(JSON.stringify(mergePatch(user, { phone: null, address: { city: 'HCM' } })));
// {"name":"An","address":{"city":"HCM","zip":"1"}}
```

## 3. QUERY method

Vấn đề: bộ lọc phức tạp nhét vào query string thì dài, dễ vượt giới hạn URL của proxy, và lọt vào access log. Dùng `POST /search` thì mất ngữ nghĩa "chỉ đọc": không retry tự động, không cache.

**QUERY** ([RFC 10008](https://www.rfc-editor.org/rfc/rfc10008), Proposed Standard, tháng 6/2026) giải quyết đúng chỗ đó.

```http
QUERY /products HTTP/1.1
Host: api.example.com
Content-Type: application/json
Accept: application/json

{"filter":{"category":["book","game"],"priceMax":100},"sort":["-createdAt"]}
```

Quy tắc chính:

- Server **phải từ chối** request thiếu `Content-Type` hoặc `Content-Type` không khớp nội dung. Không được đoán.
- Lỗi: `400` thiếu/mâu thuẫn media type, `415` không hỗ trợ media type, `422` đúng media type nhưng truy vấn không xử lý được, `406` không trả được theo `Accept`.
- Response header `Accept-Query` công bố các media type truy vấn mà resource chấp nhận.
- Cache được, nhưng **cache key phải gồm cả body**.
- Có thể trả `Location` trỏ tới một URL `GET` tương đương, để lần sau gọi lại bằng GET.
- Khi gặp redirect `301`/`302`/`307`/`308`, lặp lại bằng `QUERY` (không đổi thành GET). `303` mới chuyển sang GET.
- `QUERY` không nằm trong danh sách CORS-safelisted nên gọi cross-origin từ browser luôn có **preflight**.

```ts
// run: query-server.ts
import { createServer } from 'node:http';
import { once } from 'node:events';

const products = [
  { id: 1, category: 'book', price: 50 },
  { id: 2, category: 'game', price: 150 },
  { id: 3, category: 'game', price: 80 },
];

const server = createServer(async (req, res) => {
  if (req.method !== 'QUERY') {
    res.writeHead(405, { Allow: 'QUERY' }).end();
    return;
  }
  if (req.headers['content-type'] !== 'application/json') {
    res.writeHead(415, { 'Accept-Query': 'application/json' }).end();
    return;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk; // demo: production phải giới hạn kích thước
  const { category, priceMax } = JSON.parse(raw) as { category: string; priceMax: number };
  const found = products.filter((p) => p.category === category && p.price <= priceMax);
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(found));
});

server.listen(0);
await once(server, 'listening');
const { port } = server.address() as { port: number };
const url = `http://127.0.0.1:${port}/products`;

const ok = await fetch(url, {
  method: 'QUERY',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ category: 'game', priceMax: 100 }),
});
console.log(ok.status, await ok.text()); // 200 [{"id":3,"category":"game","price":80}]

const bad = await fetch(url, { method: 'QUERY', body: 'x' });
console.log(bad.status, bad.headers.get('accept-query')); // 415 application/json
server.close();
```

NestJS 12 có decorator `@QueryMethod()` (tên này để không đụng decorator tham số `@Query()`):

```ts
import { Body, Controller, QueryMethod } from '@nestjs/common';

@Controller('products')
export class ProductsController {
  @QueryMethod()
  search(@Body() filter: ProductFilter) {
    return this.products.search(filter);
  }
}
```

> [!warning] Kiểm tra cả chuỗi trước khi dùng
> RFC mới, không phải CDN, WAF, API gateway, SDK nào cũng cho method `QUERY` đi qua. Giữ `POST /products/search` làm phương án dự phòng nếu chưa kiểm chứng được hạ tầng.

## 4. Status code

| Nhóm | Ý nghĩa |
|---|---|
| `1xx` | Thông tin tạm thời |
| `2xx` | Thành công |
| `3xx` | Cần làm thêm một bước (thường là redirect) |
| `4xx` | Lỗi phía client: gửi lại y nguyên sẽ lại lỗi (trừ vài mã như 408, 429) |
| `5xx` | Lỗi phía server |

| Mã | Tên | Dùng khi |
|---|---|---|
| `101` | Switching Protocols | Nâng cấp lên WebSocket trên HTTP/1.1 |
| `103` | Early Hints | Gửi trước header `Link` để client preload |
| `200` | OK | Thành công, có body |
| `201` | Created | Đã tạo resource, kèm `Location` |
| `202` | Accepted | Đã nhận, xử lý sau (job bất đồng bộ) |
| `204` | No Content | Thành công, không có body |
| `206` | Partial Content | Trả một đoạn theo `Range` |
| `301` / `308` | Moved Permanently / Permanent Redirect | Đổi vĩnh viễn. `308` **giữ** method và body |
| `302` / `307` | Found / Temporary Redirect | Đổi tạm thời. `307` **giữ** method và body |
| `303` | See Other | Đi `GET` URL khác (sau POST) |
| `304` | Not Modified | Cache của client còn dùng được |
| `400` | Bad Request | Cú pháp, định dạng sai |
| `401` | Unauthorized | **Chưa xác thực** hoặc token sai; kèm `WWW-Authenticate` |
| `403` | Forbidden | Biết bạn là ai nhưng **không đủ quyền** |
| `404` | Not Found | Không có, hoặc cố tình giấu sự tồn tại |
| `405` | Method Not Allowed | Sai method; kèm `Allow` |
| `406` | Not Acceptable | Không đáp ứng được `Accept` |
| `409` | Conflict | Xung đột trạng thái (trùng email, đã huỷ rồi) |
| `410` | Gone | Đã xoá vĩnh viễn |
| `412` | Precondition Failed | `If-Match` không khớp |
| `413` | Content Too Large | Body quá lớn |
| `415` | Unsupported Media Type | Sai `Content-Type` |
| `422` | Unprocessable Content | Cú pháp đúng, nội dung không hợp lệ |
| `425` | Too Early | Từ chối request gửi bằng 0-RTT vì sợ replay |
| `428` | Precondition Required | Bắt buộc gửi `If-Match` |
| `429` | Too Many Requests | Vượt rate limit; nên kèm `Retry-After` |
| `500` | Internal Server Error | Lỗi không lường trước |
| `501` | Not Implemented | Server không hỗ trợ method này |
| `502` | Bad Gateway | Proxy nhận response hỏng từ upstream |
| `503` | Service Unavailable | Quá tải hoặc bảo trì; có thể kèm `Retry-After` |
| `504` | Gateway Timeout | Proxy chờ upstream quá lâu |

> [!tip] 400 hay 422
> Chọn một quy ước và giữ nhất quán. Phổ biến: `400` khi không parse được hoặc sai schema, `422` khi parse được nhưng vi phạm quy tắc nghiệp vụ. `ValidationPipe` của NestJS mặc định trả `400`.

## 5. Header

Tên header **không phân biệt hoa thường**. HTTP/2 và HTTP/3 bắt buộc gửi chữ thường.

| Nhóm | Header | Công dụng |
|---|---|---|
| Nội dung | `Content-Type`, `Content-Length`, `Content-Encoding` | Kiểu, độ dài, nén (`gzip`, `br`, `zstd`) |
| Content negotiation | `Accept`, `Accept-Encoding`, `Accept-Language`, `Vary` | Client đề nghị, server chọn; `Vary` báo cache biết chọn theo header nào |
| Xác thực | `Authorization`, `WWW-Authenticate`, `Cookie`, `Set-Cookie` | Xem [Authentication](../auth/01-authentication.md) |
| Cache | `Cache-Control`, `ETag`, `If-None-Match`, `Last-Modified`, `Age` | Xem [Caching](./05-caching-etag.md) |
| Điều hướng | `Location`, `Link`, `Retry-After` | URL mới, quan hệ (phân trang), hẹn thử lại |
| Proxy | `Forwarded` (RFC 7239), `X-Forwarded-For`, `X-Forwarded-Proto` | IP và scheme gốc; chỉ tin khi do proxy của bạn ghi |
| Bảo mật | `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options` | Cứng hoá phía browser |
| Truy vết | `traceparent` (W3C Trace Context) | Nối log giữa các service, xem [Logging](../logging/01-logging.md) |

- Header tự đặt **không cần** tiền tố `X-`: quy ước đó đã bị khuyến nghị bỏ (RFC 6648).
- Cookie phiên nên có `HttpOnly; Secure; SameSite=Lax` (hoặc `Strict`).

## 6. HTTP/1.1, HTTP/2, HTTP/3

| | HTTP/1.1 | HTTP/2 (RFC 9113) | HTTP/3 (RFC 9114) |
|---|---|---|---|
| Vận chuyển | TCP | TCP | QUIC trên UDP (RFC 9000) |
| Định dạng | Text | Binary frame | Binary frame |
| Nhiều request một kết nối | Tuần tự (keep-alive) | Multiplex nhiều stream | Multiplex, stream độc lập |
| Nén header | Không | HPACK | QPACK |
| Head-of-line blocking | Ở tầng HTTP | Hết ở HTTP, còn ở **TCP** | Hết giữa các stream |
| TLS | Tuỳ chọn | Browser yêu cầu TLS | TLS 1.3 bắt buộc, nằm trong QUIC |
| Đổi mạng (Wi-Fi sang 4G) | Kết nối lại | Kết nối lại | Connection migration bằng connection ID |

```mermaid
flowchart TB
    subgraph H1["HTTP/1.1"]
        A1["Kết nối 1: req A rồi req B"]
        A2["Kết nối 2: req C"]
    end
    subgraph H2["HTTP/2"]
        B1["1 TCP: stream A, B, C xen kẽ. Mất 1 gói thì cả ba chờ"]
    end
    subgraph H3["HTTP/3"]
        C1["1 QUIC: mất gói của stream A, B và C vẫn chạy"]
    end
```

- **Server Push** của HTTP/2 không còn dùng được trong thực tế (Chrome đã gỡ). Thay bằng `103 Early Hints` và `<link rel="preload">`.
- Thứ tự ưu tiên dùng header `Priority` (RFC 9218) thay cho cây ưu tiên cũ của HTTP/2.
- Client biết server có HTTP/3 qua header `Alt-Svc` hoặc bản ghi DNS `HTTPS` (RFC 9460).
- **0-RTT** gửi dữ liệu ngay khi nối lại, nhưng có thể bị **replay**: chỉ dùng cho request safe.
- Ghép domain (domain sharding), gộp file chỉ để giảm số request là mẹo của HTTP/1.1, thường phản tác dụng ở HTTP/2+.

Phía Node.js: `node:http` (1.1), `node:http2` (HTTP/2). HTTP/3 qua `node:quic` còn ở mức **early development** trong Node 26 và cần cờ `--experimental-quic`. Thực tế thường để CDN hoặc reverse proxy (Nginx, Caddy, Envoy) kết thúc HTTP/3 rồi nói HTTP/1.1 hoặc HTTP/2 với app.

## 7. HTTPS

HTTPS là HTTP chạy trên TLS, cho ba thứ: **mã hoá**, **toàn vẹn**, **xác thực server** bằng certificate. TLS 1.3 bắt tay trong 1 RTT. TLS không che được IP đích, và tên miền trong SNI vẫn lộ nếu không dùng ECH. Production luôn bật HTTPS và HSTS.

## 8. Lỗi thường gặp

❌ Trả `200` cho mọi thứ, lỗi nhét trong body:

```json
{ "success": false, "error": "User not found" }
```

✅ Trả `404` kèm [Problem Details](./04-errors-idempotency.md). Monitoring, cache, retry đều dựa vào status code.

❌ Dùng `401` khi user đã đăng nhập nhưng thiếu quyền. ✅ Dùng `403`.

❌ Đặt token, mật khẩu trong URL (`?token=...`): URL vào access log, history, header `Referer`. ✅ Đặt trong `Authorization` hoặc body.

❌ Tin `X-Forwarded-For` do client gửi thẳng. ✅ Cấu hình `trust proxy` theo địa chỉ proxy thật.

❌ Đọc body không giới hạn kích thước. ✅ Giới hạn và trả `413`.

## 9. Câu hỏi phỏng vấn

> [!question]- HTTP stateless nghĩa là gì, vậy sao vẫn đăng nhập được
> Server không bắt buộc nhớ gì giữa hai request. Trạng thái đăng nhập được client gửi lại mỗi lần (cookie chứa session id, hoặc token), server tra session store hoặc kiểm chữ ký token.

> [!question]- POST khác PUT
> `PUT` ghi vào URI mà client chỉ định, thay toàn bộ, idempotent. `POST` giao cho resource xử lý, server thường tự sinh ID, không idempotent: gửi hai lần có thể ra hai đơn hàng.

> [!question]- 401 khác 403, 502 khác 504
> `401`: chưa chứng minh được danh tính. `403`: đã biết danh tính nhưng bị cấm. `502`: proxy nhận response không hợp lệ (hoặc bị ngắt) từ upstream. `504`: upstream không trả lời kịp timeout của proxy.

> [!question]- HTTP/2 đã multiplex, sao còn cần HTTP/3
> HTTP/2 chạy trên một luồng byte TCP duy nhất. Mất một gói, TCP giữ toàn bộ dữ liệu phía sau để đảm bảo thứ tự, nên mọi stream cùng chờ. QUIC đánh thứ tự riêng từng stream, gộp luôn handshake transport và TLS, và giữ được kết nối khi đổi mạng.

> [!question]- Khi nào dùng QUERY thay vì GET hay POST
> Khi thao tác chỉ đọc nhưng tham số lớn, có cấu trúc hoặc nhạy cảm không muốn nằm trên URL. Được retry và cache như GET, có body như POST. Phải kiểm tra proxy, CDN, WAF hỗ trợ.

## Tham khảo

- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [RFC 10008: The HTTP QUERY Method](https://www.rfc-editor.org/rfc/rfc10008)
- [RFC 9113: HTTP/2](https://www.rfc-editor.org/rfc/rfc9113), [RFC 9114: HTTP/3](https://www.rfc-editor.org/rfc/rfc9114), [RFC 9000: QUIC](https://www.rfc-editor.org/rfc/rfc9000)
- [RFC 5789: PATCH](https://www.rfc-editor.org/rfc/rfc5789), [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396), [RFC 6902](https://www.rfc-editor.org/rfc/rfc6902)
- [NestJS Controllers](https://docs.nestjs.com/controllers)

---

Bài trước: [Backend tổng quan](../general/01-backend-overview.md) · Bài sau: [REST và thiết kế resource](./02-rest.md)
