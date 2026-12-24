---
title: "HTTP server, URL và HTTP client (fetch)"
status: done
---

# HTTP server, URL và HTTP client (fetch)

> [!summary] Tóm tắt
> - `node:http` là nền của mọi framework web trên Node: `req` là Readable stream, `res` là Writable stream.
> - Parse URL bằng `new URL()`, không dùng `url.parse()` cũ.
> - Keep-alive giữ TCP connection cho nhiều request. `http.Agent` là **connection pool** phía client: `maxSockets` quyết định mức đồng thời, phần dư nằm trong queue.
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
| Hay dùng | `method`, `url`, `headers`, `socket.remoteAddress`, `signal` (từ 26.1) | `statusCode`, `setHeader`, `writeHead`, `write`, `end`, `headersSent` |

Đằng sau callback này là một chuỗi bước: libuv nhận TCP connection, parser của Node (llhttp) đọc byte, và **ngay khi đủ phần header** thì callback được gọi. Lúc đó body có thể vẫn đang trên đường truyền. Vì vậy `req` là stream: code tự quyết định đọc body, đọc tới đâu, hay từ chối sớm. Nếu handler đọc chậm, stream ngừng đọc socket, TCP receive window đầy dần và client buộc phải gửi chậm lại ([backpressure](09-streams.md)).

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

Ba điểm trong `readJson` đáng chú ý:

- Giới hạn được kiểm tra **trong lúc đọc**, không phải sau khi gom xong. Kiểm sau thì một body 2 GB đã nằm hết trong RAM. `Content-Length` chỉ dùng để từ chối sớm, vì request dạng `Transfer-Encoding: chunked` không có header này.
- Chunk là Buffer. Ghép bằng `Buffer.concat` rồi mới `toString`, vì một ký tự UTF-8 có thể bị cắt giữa hai chunk.
- `throw` giữa vòng `for await` sẽ **destroy** `req`. Với body lớn, client có thể thấy connection bị reset thay vì nhận được 413. Nếu cần client đọc được status, hãy đọc bỏ phần còn lại (có trần thời gian) hoặc để reverse proxy chặn.

Handler là `async` thì **tự** bắt lỗi: `node:http` không chờ promise, lỗi lọt ra thành `unhandledRejection`.

## 3. Trả response

- Status và header đi trên dây **trước** body. Byte body đầu tiên được ghi là header đã gửi, đặt thêm sẽ lỗi `ERR_HTTP_HEADERS_SENT`.
- Gọi `res.end()` đúng một lần, quên thì request treo.
- Không đặt `Content-Length` thì Node dùng `Transfer-Encoding: chunked` (HTTP/1.1), nên vẫn giữ được connection.
- `res.write()` trả `false` khi client nhận chậm hơn tốc độ ghi: dữ liệu đang dồn trong RAM của server. `pipeline` xử lý việc này tự động.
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

`pipeline` quan trọng ở chỗ: client ngắt giữa chừng thì nó destroy luôn file stream, không để rò file descriptor. `readStream.pipe(res)` không làm việc đó.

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

### 5.1 Keep-alive làm gì

Mở một connection mới tốn DNS lookup, TCP handshake (1 round trip) và thường thêm TLS handshake. Sau đó TCP còn phải "slow start" lại. Với **keep-alive** (mặc định của HTTP/1.1), response xong thì socket không đóng mà chờ request kế tiếp. Đổi lại, mỗi socket rảnh vẫn chiếm một file descriptor và bộ nhớ ở cả hai đầu, nên hai bên đều phải có giới hạn thời gian rảnh. Trên HTTP/1.1, một socket mỗi lúc chỉ mang **một** request đang chờ response.

### 5.2 Agent: connection pool phía client

`http.request` không tự mở socket, nó xin từ một `http.Agent`. Agent nhóm socket theo đích (host, port và cấu hình TLS) thành ba tập:

```mermaid
flowchart LR
    R["request mới"] --> Q{"có socket rảnh<br/>trong freeSockets?"}
    Q -- "có" --> U["dùng lại<br/>sockets"]
    Q -- "không" --> M{"số socket < maxSockets?"}
    M -- "có" --> N["mở socket mới<br/>sockets"]
    M -- "không" --> W["chờ trong requests"]
    U -- "response xong" --> F["freeSockets"]
    N -- "response xong" --> F
```

```js
// agent.mjs
import http from 'node:http';

let connections = 0;
const server = http.createServer((req, res) => setTimeout(() => res.end(String(req.socket.remotePort)), 50));
server.on('connection', () => connections++);

server.listen(0, '127.0.0.1', async () => {
  const { port } = server.address();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });
  const get = () => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, agent }, (res) => {
      res.resume().on('end', resolve);                // phải đọc hết body thì socket mới được trả về pool
    }).on('error', reject);
  });

  const all = Promise.all([1, 2, 3, 4, 5].map(get));
  console.log(Object.values(agent.sockets).flat().length);   // 2  (đang dùng)
  console.log(Object.values(agent.requests).flat().length);  // 3  (đang chờ)
  await all;
  console.log(connections);                                  // 2  (5 request, 2 connection)
  agent.destroy();
  server.close();
});
```

5 request, mỗi cái 50 ms, `maxSockets: 2` nên chạy thành 3 lượt, khoảng 150 ms. `maxSockets` vì thế vừa là "tái sử dụng" vừa là **giới hạn đồng thời**: đặt quá thấp thì request dồn trong `agent.requests` và latency tăng dù server đích đang rảnh; để `Infinity` (mặc định) thì lúc đích chậm, client mở hàng nghìn socket và có thể làm đích sập hẳn.

| Option của `Agent` | Mặc định | Ý nghĩa |
|---|---|---|
| `keepAlive` | `false` (riêng `http.globalAgent` là `true` từ Node 19) | Giữ socket sau response |
| `maxSockets` / `maxTotalSockets` | `Infinity` | Trần socket mỗi đích / mọi đích |
| `maxFreeSockets` | 256 | Trần socket rảnh mỗi đích |
| `scheduling` | `'lifo'` | Lấy socket vừa dùng gần nhất, ít khả năng đã bị server đóng |
| `timeout` | không (`globalAgent`: 5 s) | Socket timeout |

`new http.Agent({ keepAlive: true })` phải dùng chung cho cả ứng dụng. Tạo agent mới trong mỗi request thì pool vô tác dụng. Khi bỏ agent, gọi `agent.destroy()`.

`fetch` **không** dùng `http.Agent`: nó chạy trên undici với pool riêng (`Dispatcher`). Muốn chỉnh pool cho `fetch` phải cài package `undici` và truyền `dispatcher`.

### 5.3 Phía server: các timeout

| Thuộc tính server | Mặc định | Chống |
|---|---|---|
| `headersTimeout` | `min(requestTimeout, 60000)` ms | Gửi header nhỏ giọt (Slowloris) |
| `requestTimeout` | 300000 ms | Gửi cả request quá lâu |
| `keepAliveTimeout` | 5000 ms (cộng thêm `keepAliveTimeoutBuffer` 1000 ms) | Connection rảnh chiếm tài nguyên |
| `maxRequestsPerSocket` | 0 (không giới hạn) | Một connection dùng mãi |

`headersTimeout` và `requestTimeout` được kiểm theo chu kỳ (option `connectionsCheckingInterval`, mặc định 30 s), nên thời điểm cắt thực tế có thể trễ tới một chu kỳ. Hết hạn thì server trả `408`. Hai timeout này nói về việc **nhận** request, không giới hạn thời gian handler xử lý: handler treo thì bạn phải tự đặt timeout cho các lời gọi bên trong.

```js
const server = createServer({ keepAliveTimeout: 65_000 }, handler);
```

### 5.4 Race của keep-alive và 502 sau load balancer

Đóng connection rảnh không phải thao tác tức thời ở cả hai đầu. Client (hoặc load balancer) có thể gửi request đúng lúc gói `FIN` của server đang trên đường tới:

```mermaid
sequenceDiagram
    participant C as Client / load balancer
    participant S as Server Node
    C->>S: request 1
    S-->>C: response 1
    Note over C,S: socket rảnh
    S--)C: FIN (hết keepAliveTimeout)
    C->>S: request 2 trên socket đó
    S-->>C: RST
    Note over C: ECONNRESET, balancer trả 502
```

Cách xử lý là để bên **gửi request** đóng trước. Server Node đứng sau load balancer phải có `keepAliveTimeout` **dài hơn** idle timeout của balancer (ALB mặc định 60 s, nên thường đặt 65 s). Phía client Node, agent đọc gợi ý `Keep-Alive: timeout=N` của server và bỏ socket sớm hơn 1 s (`agentKeepAliveTimeoutBuffer`), nhưng điều đó chỉ thu hẹp race chứ không xoá hẳn. Code còn phải biết retry:

```js
// reused.mjs
import http from 'node:http';

const seen = new WeakSet();
const server = http.createServer((req, res) => {
  if (seen.has(req.socket)) return req.socket.destroy();   // giả lập: đóng đúng lúc request thứ hai tới
  seen.add(req.socket);
  res.end('ok');
});

server.listen(0, async () => {
  const agent = new http.Agent({ keepAlive: true });
  const get = () => new Promise((resolve) => {
    const req = http.get({ port: server.address().port, agent }, (res) => {
      res.resume().on('end', () => resolve(`ok, reused=${req.reusedSocket}`));
    });
    req.on('error', (e) => resolve(`${e.code}, reused=${req.reusedSocket}`));
  });

  console.log(await get());   // ok, reused=false
  console.log(await get());   // ECONNRESET, reused=true
  console.log(await get());   // ok, reused=false
  agent.destroy();
  server.close();
});
```

`reusedSocket === true` cùng `ECONNRESET` là dấu hiệu của race này, và retry một lần là hợp lý **với request idempotent**. Với POST thì không thể biết server đã xử lý hay chưa.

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
  await miss.body?.cancel();                      // không đọc body thì huỷ để giải phóng connection

  try {
    await fetch(`${base}/slow`, { signal: AbortSignal.timeout(100) });
  } catch (e) {
    console.log(e.name);                          // TimeoutError
  }
  server.closeAllConnections();
  server.close();
});
```

`fetch` resolve ngay khi có **header**. Body đến sau, qua `res.json()` hoặc `res.body`. Hai hệ quả: `signal` từ `AbortSignal.timeout` vẫn còn hiệu lực trong lúc đọc body (timeout tính cho cả request), và một response không ai đọc cũng không ai huỷ sẽ giữ connection cho tới khi garbage collector dọn, làm pool mở thêm socket mới.

Wrapper dùng lại được, có retry cho lỗi tạm thời:

```js
// retry.mjs
import { setTimeout as sleep } from 'node:timers/promises';

export async function getJson(url, { retries = 2, timeout = 3000, fetchImpl = fetch } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout) });
      if (res.ok) return await res.json();
      await res.body?.cancel();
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

`4xx` không retry vì gửi lại vẫn sai, trừ `429`. Jitter (phần ngẫu nhiên) để nhiều client không cùng retry một lúc. Retry nhân tải lên đích đang yếu (ở đây tối đa 3 lần), và nếu nhiều tầng cùng retry thì số lần nhân với nhau. Chỉ retry thao tác **idempotent** (GET, PUT, DELETE), hoặc POST có idempotency key.

| Cần | Cách |
|---|---|
| Gửi JSON | `method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x)` |
| Gửi file | `FormData` + `await openAsBlob(path)` từ `node:fs` |
| Đọc theo stream | `for await (const chunk of res.body)` |
| Proxy, chỉnh pool, HTTP/2 nâng cao | Cài package `undici`, dùng `Agent`, `request` |

> [!warning] SSRF
> Không `fetch` URL do người dùng nhập mà không kiểm tra: họ có thể trỏ tới dịch vụ nội bộ hay metadata của cloud. Xem [Bảo mật](17-security.md).

## 7. HTTP/2, HTTPS, WebSocket

- `node:https` / `node:http2`: cùng mô hình, thêm certificate. HTTP/2 ghép nhiều request trên **một** connection (multiplexing), nên logic pool và giới hạn đồng thời khác hẳn HTTP/1.1. Thường để reverse proxy (Nginx, load balancer) lo TLS, HTTP/2 và HTTP/3.
- `WebSocket` **client** có sẵn (global). Server WebSocket cần thư viện (`ws`) hoặc framework.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Không giới hạn body | Đếm byte, trả 413 |
| `await res.json()` mà không xem `res.ok` | Kiểm tra status trước |
| Không timeout khi gọi service khác | `AbortSignal.timeout` |
| `new http.Agent()` trong mỗi request | Một agent dùng chung |
| Không đọc cũng không huỷ response body | `res.resume()` (`http`), `res.body?.cancel()` (`fetch`) |
| Trả stack trace cho client | Log nội bộ, trả message chung |
| Tin `X-Forwarded-For` từ bất kỳ ai | Chỉ tin từ proxy của mình |

## 9. Câu hỏi phỏng vấn

> [!question]- `req` và `res` là gì ở tầng Node?
> Readable và Writable stream, nên body được đọc theo chunk và response ghi dần được.

> [!question]- `fetch` có ném lỗi khi server trả 500?
> Không. Chỉ reject khi lỗi mạng hoặc bị abort. Phải kiểm tra `res.ok`.

> [!question]- Keep-alive giúp gì?
> Tái sử dụng TCP/TLS connection, bỏ chi phí handshake và DNS lookup cho mỗi request. Đổi lại phải quản lý socket rảnh và race lúc đóng.

> [!question]- Service gọi API khác chậm dần khi tải tăng, dù API kia vẫn nhanh?
> Kiểm tra connection pool: `maxSockets` thấp làm request chờ trong `agent.requests`, hoặc response body không được đọc nên socket không trả về pool.

> [!question]- Thỉnh thoảng 502 sau load balancer, log app không có gì?
> `keepAliveTimeout` của Node ngắn hơn idle timeout của balancer: balancer gửi request lên socket vừa bị Node đóng.

## Tham khảo

- [Node.js: HTTP](https://nodejs.org/api/http.html)
- [Node.js: URL](https://nodejs.org/api/url.html)
- [undici](https://undici.nodejs.org/)
- [MDN: Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API)

---

- Trước đó: [Web Streams và file ZIP](10-web-streams-zip.md)
- Tiếp theo: [Express và Fastify](12-express-fastify.md)
