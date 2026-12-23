---
title: "HTTP server, URL và HTTP client (fetch)"
status: done
---

# HTTP server, URL và HTTP client (fetch)

> [!summary] Tóm tắt 30 giây
> - `node:http` là nền của mọi framework web trên Node: `req` là Readable stream, `res` là Writable stream.
> - Parse URL bằng `new URL()`, không dùng `url.parse()` cũ.
> - `fetch` có sẵn (undici). Nó **không** reject khi nhận 4xx/5xx và **nên** luôn đặt timeout bằng `AbortSignal.timeout`.
> - Production: giới hạn kích thước body, đặt timeout, đứng sau reverse proxy.

Khái niệm method, status code, header, REST xem [HTTP](../api-design/01-http.md).

## Mục lục

- [1. Server tối thiểu](#1-server-tối-thiểu)
- [2. Đọc URL, query, body](#2-đọc-url-query-body)
- [3. Trả response](#3-trả-response)
- [4. URL và URLSearchParams](#4-url-và-urlsearchparams)
- [5. Timeout và keep-alive](#5-timeout-và-keep-alive)
- [6. fetch](#6-fetch)
- [7. HTTP/2, HTTPS, WebSocket](#7-http2-https-websocket)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Server tối thiểu

```js
// server.mjs
import { createServer } from 'node:http';

const server = createServer((req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Hello, World!\n');
});

server.listen(0, '127.0.0.1', async () => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
  console.log(res.status, res.headers.get('content-type')); // 200 text/plain; charset=utf-8
  console.log((await res.text()).trim());                   // Hello, World!
  server.close();
});
```

| | `req` (`IncomingMessage`) | `res` (`ServerResponse`) |
|---|---|---|
| Loại | Readable | Writable |
| Hay dùng | `method`, `url`, `headers`, `socket.remoteAddress`, `signal` | `statusCode`, `setHeader`, `writeHead`, `write`, `end`, `headersSent` |

`server.listen(3000, '127.0.0.1')` chỉ nhận từ máy đó. Trong container phải nghe `0.0.0.0`.

## 2. Đọc URL, query, body

```js
// api.mjs
import { createServer } from 'node:http';

const LIMIT = 1024; // byte

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT) throw Object.assign(new Error('Body quá lớn'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON không hợp lệ'), { status: 400 });
  }
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const user = url.pathname.match(/^\/users\/(\d+)$/);

    if (req.method === 'GET' && user) return send(res, 200, { id: Number(user[1]), q: url.searchParams.get('q') });
    if (req.method === 'POST' && url.pathname === '/users') return send(res, 201, await readJson(req));
    send(res, 404, { error: 'Not found' });
  } catch (err) {
    send(res, err.status ?? 500, { error: err.status ? err.message : 'Internal error' });
  }
});

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const show = async (path, init) => {
    const r = await fetch(base + path, init);
    console.log(r.status, await r.text());
  };
  await show('/users/7?q=an');                                     // 200 {"id":7,"q":"an"}
  await show('/users', { method: 'POST', body: '{"name":"An"}' }); // 201 {"name":"An"}
  await show('/users', { method: 'POST', body: '{oops' });         // 400 {"error":"JSON không hợp lệ"}
  await show('/x');                                                // 404 {"error":"Not found"}
  server.close();
});
```

Handler là `async` thì **tự** bắt lỗi: `node:http` không chờ promise, lỗi lọt ra thành `unhandledRejection`.

## 3. Trả response

- Header phải đặt **trước** byte đầu tiên. Đặt sau sẽ lỗi `ERR_HTTP_HEADERS_SENT`.
- Gọi `res.end()` đúng một lần, quên thì request treo.
- `res.writeHeader()` đã bị **xoá ở Node 26**, dùng `writeHead()`.

Stream file và Server-Sent Events:

```js
// stream-response.mjs
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { writeFile, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

await writeFile('report.csv', 'id,name\n1,An\n');

const server = createServer(async (req, res) => {
  if (req.url === '/file') {
    const { size } = await stat('report.csv');
    res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Length': size });
    return pipeline(createReadStream('report.csv'), res).catch(() => {});
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  let n = 0;
  const timer = setInterval(() => {
    res.write(`data: ${++n}\n\n`);
    if (n === 3) res.end();
  }, 10);
  res.on('close', () => clearInterval(timer)); // client ngắt thì dọn
});

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  console.log((await (await fetch(`${base}/file`)).text()).trim().split('\n')); // [ 'id,name', '1,An' ]
  console.log(JSON.stringify(await (await fetch(`${base}/events`)).text()));
  // "data: 1\n\ndata: 2\n\ndata: 3\n\n"
  server.close();
});
```

## 4. URL và URLSearchParams

```js
// url.mjs
const u = new URL('https://example.com:8000/path/name?query=string#hash');
console.log(u.hostname); // example.com
console.log(u.port);     // 8000
console.log(u.pathname); // /path/name
console.log(u.search);   // ?query=string
console.log(u.hash);     // #hash

const v = new URL('/path/name', 'https://example.com');  // tham số 2 là base
v.searchParams.append('query', 'string');
v.hash = 'hash';
console.log(v.href);     // https://example.com/path/name?query=string#hash

const p = new URLSearchParams({ q: 'học node & js', page: '2' });
p.append('tag', 'a');
p.append('tag', 'b');
console.log(p.toString());   // q=h%E1%BB%8Dc+node+%26+js&page=2&tag=a&tag=b
console.log(p.getAll('tag')); // [ 'a', 'b' ]
```

`url.parse()` là API cũ đã deprecated, parse khác chuẩn WHATWG và từng gây lỗi bảo mật. Có thêm `URLPattern` (global) để khớp route: `new URLPattern({ pathname: '/users/:id' }).exec(url)`.

## 5. Timeout và keep-alive

| Thuộc tính server | Mặc định | Chống |
|---|---|---|
| `headersTimeout` | `min(requestTimeout, 60000)` ms | Gửi header nhỏ giọt (Slowloris) |
| `requestTimeout` | 300000 ms | Gửi body quá lâu |
| `keepAliveTimeout` | 5000 ms (cộng thêm `keepAliveTimeoutBuffer` 1000 ms) | Kết nối rảnh chiếm tài nguyên |
| `maxRequestsPerSocket` | không giới hạn | Một kết nối dùng mãi |

```js
const server = createServer({ keepAliveTimeout: 65_000 }, handler);
```

> [!warning] 502 ngẫu nhiên sau load balancer
> Nếu `keepAliveTimeout` của Node **ngắn hơn** idle timeout của load balancer (ALB mặc định 60 s), Node đóng kết nối đúng lúc balancer đang gửi request. Đặt của Node **dài hơn**.

Phía client, `fetch` tự tái sử dụng kết nối. `http.globalAgent` cũng bật `keepAlive` mặc định từ Node 19.

## 6. fetch

```js
// client.mjs
import { createServer } from 'node:http';

const server = createServer((req, res) => {
  if (req.url === '/slow') return void setTimeout(() => res.end('late'), 500);
  if (req.url === '/missing') { res.statusCode = 404; return res.end('no'); }
  res.setHeader('Content-Type', 'application/json');
  res.end('{"ok":true}');
});

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;

  const res = await fetch(`${base}/`);
  console.log(res.ok, await res.json());          // true { ok: true }

  const miss = await fetch(`${base}/missing`);
  console.log(miss.ok, miss.status);              // false 404  (KHÔNG ném lỗi)
  await miss.body?.cancel();                      // không đọc body thì huỷ để trả kết nối

  try {
    await fetch(`${base}/slow`, { signal: AbortSignal.timeout(100) });
  } catch (e) {
    console.log(e.name);                          // TimeoutError
  }
  server.closeAllConnections();
  server.close();
});
```

Wrapper dùng lại được, có retry cho lỗi tạm thời:

```js
// retry.mjs
import { setTimeout as sleep } from 'node:timers/promises';

export async function getJson(url, { retries = 2, timeout = 3000, fetchImpl = fetch } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout) });
      if (res.ok) return await res.json();
      if (res.status < 500 && res.status !== 429) throw Object.assign(new Error(`HTTP ${res.status}`), { fatal: true });
      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (e.fatal || attempt >= retries) throw e;
      await sleep(2 ** attempt * 50 + Math.random() * 50); // backoff + jitter
    }
  }
}

let calls = 0;
const fake = async () => (++calls < 3 ? new Response('', { status: 503 }) : Response.json({ calls }));
console.log(await getJson('http://demo', { fetchImpl: fake })); // { calls: 3 }
```

Chỉ retry thao tác **idempotent** (GET, PUT, DELETE), hoặc POST có idempotency key.

| Cần | Cách |
|---|---|
| Gửi JSON | `method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x)` |
| Gửi file | `FormData` + `await openAsBlob(path)` từ `node:fs` |
| Đọc theo stream | `for await (const chunk of res.body)` |
| Proxy, pool, HTTP/2 nâng cao | Cài package `undici`, dùng `Agent`, `request` |

> [!warning] SSRF
> Không `fetch` URL do người dùng nhập mà không kiểm tra: họ có thể trỏ tới dịch vụ nội bộ hay metadata của cloud. Xem [Bảo mật](17-security.md).

## 7. HTTP/2, HTTPS, WebSocket

- `node:https` / `node:http2`: cùng mô hình, thêm certificate. Thường để reverse proxy (Nginx, load balancer) lo TLS và HTTP/2, HTTP/3.
- `WebSocket` **client** có sẵn (global). Server WebSocket cần thư viện (`ws`) hoặc framework.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Không giới hạn body | Đếm byte, trả 413 |
| `await res.json()` mà không xem `res.ok` | Kiểm tra status trước |
| Không timeout khi gọi service khác | `AbortSignal.timeout` |
| Trả stack trace cho client | Log nội bộ, trả message chung |
| Tin `X-Forwarded-For` từ bất kỳ ai | Chỉ tin từ proxy của mình |

## 9. Câu hỏi phỏng vấn

> [!question]- `req` và `res` là gì ở tầng Node?
> Readable và Writable stream, nên body được đọc theo chunk và response ghi dần được.

> [!question]- `fetch` có ném lỗi khi server trả 500?
> Không. Chỉ reject khi lỗi mạng hoặc bị abort. Phải kiểm tra `res.ok`.

> [!question]- Keep-alive giúp gì?
> Tái sử dụng kết nối TCP/TLS, bỏ chi phí bắt tay và DNS cho mỗi request.

## Tham khảo

- [Node.js: HTTP](https://nodejs.org/api/http.html)
- [Node.js: URL](https://nodejs.org/api/url.html)
- [undici](https://undici.nodejs.org/)
- [MDN: Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API)

---

- Trước đó: [Web Streams và file ZIP](10-web-streams-zip.md)
- Tiếp theo: [Express và Fastify](12-express-fastify.md)
