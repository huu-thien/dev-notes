---
title: "CORS"
status: done
---

# CORS

> [!summary] Tóm tắt 30 giây
> - **Same-origin policy** của browser chặn JavaScript đọc response từ origin khác. **CORS** là cách server **nới** hạn chế đó.
> - Origin = scheme + host + port.
> - Request "không đơn giản" bị hỏi trước bằng **preflight** `OPTIONS`.
> - CORS **không phải** cơ chế bảo vệ API: curl, server khác không bị ảnh hưởng.

## Mục lục

- [1. Origin là gì](#1-origin-là-gì)
- [2. Simple request và preflight](#2-simple-request-và-preflight)
- [3. Các header](#3-các-header)
- [4. Server demo](#4-server-demo)
- [5. Cấu hình NestJS và Express](#5-cấu-hình-nestjs-và-express)
- [6. Truy cập mạng nội bộ](#6-truy-cập-mạng-nội-bộ)
- [7. CORS, cookie và các header liên quan](#7-cors-cookie-và-các-header-liên-quan)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Origin là gì

| So với `https://app.example.com` | Cùng origin |
|---|---|
| `https://app.example.com/path` | ✅ |
| `http://app.example.com` | ❌ khác scheme |
| `https://api.example.com` | ❌ khác host (cùng **site** nhưng khác origin) |
| `https://app.example.com:8443` | ❌ khác port |

## 2. Simple request và preflight

Request không cần preflight khi **đồng thời**:

- Method là `GET`, `HEAD` hoặc `POST`.
- Chỉ có header "an toàn" (`Accept`, `Accept-Language`, `Content-Language`, `Content-Type`, `Range` đơn giản) với giá trị hợp lệ.
- `Content-Type` là `text/plain`, `application/x-www-form-urlencoded` hoặc `multipart/form-data`.

Vậy `Content-Type: application/json`, header `Authorization`, method `PUT`/`PATCH`/`DELETE`/`QUERY` đều gây preflight.

```mermaid
sequenceDiagram
    participant B as Browser (app.example.com)
    participant A as API (api.example.com)
    B->>A: OPTIONS /orders, Origin, Access-Control-Request-Method PUT
    A-->>B: 204, Allow-Origin, Allow-Methods, Allow-Headers
    B->>A: PUT /orders, Origin
    A-->>B: 200, Allow-Origin
    Note over B: thiếu Allow-Origin thì JS không đọc được response
```

> [!warning] Simple request vẫn đến được server
> Browser gửi request rồi mới chặn **việc đọc response**. Form POST cross-site vẫn thực thi: phải chống **CSRF** riêng (cookie `SameSite`, CSRF token, kiểm tra `Origin`).

## 3. Các header

| Header | Chiều | Ý nghĩa |
|---|---|---|
| `Origin` | request | Browser tự gắn |
| `Access-Control-Request-Method` / `-Headers` | preflight | Hỏi trước |
| `Access-Control-Allow-Origin` | response | Một origin cụ thể hoặc `*`, **không** phải danh sách |
| `Access-Control-Allow-Methods` / `-Headers` | preflight | Cho phép gì |
| `Access-Control-Allow-Credentials: true` | response | Cho gửi và đọc khi có cookie |
| `Access-Control-Expose-Headers` | response | Header ngoài nhóm mặc định mà JS được đọc (`ETag`, `Location`) |
| `Access-Control-Max-Age` | preflight | Cache kết quả preflight (browser có trần riêng) |

Với credentials (`fetch(url, { credentials: 'include' })`):

- `Allow-Origin` **không được** là `*`. `*` trong `Allow-Headers`/`Allow-Methods`/`Expose-Headers` cũng không còn nghĩa wildcard.
- Cookie cross-**site** cần `SameSite=None; Secure`, và có thể bị browser chặn vì là third-party cookie. Đặt app và API cùng site sẽ ít rắc rối hơn.

## 4. Server demo

```ts
// run: cors.ts
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';

const ALLOWED = new Set(['https://app.example.com']);

function cors(req: IncomingMessage, res: ServerResponse): boolean {
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, QUERY');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
    res.writeHead(204).end();
    return true;
  }
  return false;
}

const server = createServer((req, res) => {
  if (!cors(req, res)) res.end('ok');
});
server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

for (const origin of ['https://app.example.com', 'https://evil.example']) {
  const r = await fetch(url, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT' },
  });
  console.log(r.status, r.headers.get('access-control-allow-origin'));
}
// 204 https://app.example.com
// 204 null
server.close();
```

Đoạn này chỉ kiểm tra header server trả ra. Việc **chặn** là do browser thực hiện, Node không áp dụng CORS.

## 5. Cấu hình NestJS và Express

```ts
// NestJS
const app = await NestFactory.create(AppModule);
app.enableCors({
  origin: ['https://app.example.com'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'QUERY'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Location', 'ETag'],
  maxAge: 600,
});
```

```ts
// Express
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors({ origin: 'https://app.example.com', credentials: true }));
```

Danh sách `methods` mặc định của package `cors` không gồm `QUERY`, cần khai báo nếu dùng.

Giải pháp khác: **proxy cùng origin**. Reverse proxy (hoặc dev server của Vite, Next.js rewrites) phục vụ `/api` chung origin với frontend thì không còn CORS.

## 6. Truy cập mạng nội bộ

Chrome (từ bản 142) hỏi quyền người dùng khi trang web công khai gọi tới địa chỉ mạng nội bộ hoặc localhost (**Local Network Access**). Cơ chế này thay cho đề xuất Private Network Access dùng preflight trước đó. CORS vẫn cần để đọc response. Trình duyệt khác triển khai theo lộ trình riêng.

## 7. CORS, cookie và các header liên quan

CORS thường đi cùng câu hỏi "cookie có được gửi không". Hai chuyện khác nhau:

| Trường hợp | Cookie `SameSite=Lax` có được gửi qua `fetch` | Cần CORS |
|---|---|---|
| `app.example.com` → `api.example.com` | Có (same-site), cần `credentials: 'include'` | Có |
| `app.example.com` → `api.other.com` | Không (cross-site) | Có |
| Cùng origin | Có | Không |

```ts
// Client gọi API khác origin kèm cookie
await fetch('https://api.example.com/me', { credentials: 'include' });
```

Server có thể chống CSRF bằng cách đọc `Sec-Fetch-Site` và `Origin`:

```ts
// run: csrf-check.ts
const ALLOWED = new Set(['https://app.example.com']);
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function allowRequest(method: string, h: { origin?: string; 'sec-fetch-site'?: string }) {
  if (SAFE.has(method)) return true;
  if (h['sec-fetch-site'] === 'same-origin') return true;
  if (h.origin) return ALLOWED.has(h.origin);
  return !h['sec-fetch-site']; // không phải browser: để lớp xác thực quyết định
}

console.log(allowRequest('POST', { origin: 'https://app.example.com', 'sec-fetch-site': 'same-site' })); // true
console.log(allowRequest('POST', { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })); // false
console.log(allowRequest('POST', {})); // true
```

Các header hay bị nhầm với CORS:

| Header | Bảo vệ gì |
|---|---|
| `Cross-Origin-Resource-Policy` | Resource của bạn có được trang khác nhúng không |
| `Cross-Origin-Opener-Policy` | Tách cửa sổ khỏi trang mở nó |
| `Cross-Origin-Embedder-Policy` | Trang chỉ nhúng resource đã cho phép |
| `Content-Security-Policy` | Trang của bạn được tải và gọi tới đâu (`connect-src`) |

**Debug preflight** không cần browser:

```bash
curl -i -X OPTIONS https://api.example.com/orders \
  -H 'Origin: https://app.example.com' \
  -H 'Access-Control-Request-Method: PUT' \
  -H 'Access-Control-Request-Headers: content-type, authorization'
```

Kiểm tra lần lượt: status `2xx`, `Allow-Origin` đúng origin, method và header yêu cầu đều có trong danh sách, không bị redirect (preflight gặp redirect là thất bại).

## 8. Lỗi thường gặp

❌ Phản chiếu mọi origin kèm credentials, mọi website đọc được dữ liệu của user đang đăng nhập:

```ts
app.enableCors({ origin: true, credentials: true }); // nguy hiểm
```

✅ Whitelist origin cụ thể.

❌ Kiểm tra `origin.endsWith('example.com')` (khớp cả `evilexample.com`). ✅ So sánh đầy đủ bằng `Set`.

❌ Guard xác thực chặn luôn `OPTIONS` (preflight không mang `Authorization`). ✅ Xử lý CORS trước auth.

❌ Sửa lỗi CORS ở frontend bằng `mode: 'no-cors'`: response thành opaque, không đọc được. ✅ Sửa ở server.

❌ Response lỗi 500 từ proxy thiếu header CORS, console chỉ báo "CORS error". ✅ Xem tab Network và log server để thấy lỗi thật.

## 9. Câu hỏi phỏng vấn

> [!question]- CORS là gì và giải quyết thế nào
> Cơ chế cho server khai báo origin nào được đọc response trong browser. Giải quyết: cấu hình `Access-Control-Allow-*` đúng whitelist, hoặc dùng proxy để cùng origin.

> [!question]- Postman gọi được, browser báo CORS
> CORS do browser thực thi. Postman không có same-origin policy.

> [!question]- CORS có chống CSRF không
> Không đủ. Simple request vẫn được gửi kèm cookie (tuỳ `SameSite`). Cần `SameSite`, CSRF token hoặc kiểm tra `Origin`/`Sec-Fetch-Site`.

## Tham khảo

- [Fetch Standard: CORS protocol](https://fetch.spec.whatwg.org/#http-cors-protocol)
- [MDN: CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- [Chrome: Local Network Access](https://developer.chrome.com/blog/local-network-access)
- [NestJS CORS](https://docs.nestjs.com/security/cors)

---

Bài trước: [Rate limiting](./06-rate-limiting.md) · Bài sau: [OpenAPI](./08-openapi.md)
