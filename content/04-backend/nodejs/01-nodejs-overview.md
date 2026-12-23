---
title: "Node.js: tổng quan và kiến trúc runtime"
status: done
---

# Node.js: tổng quan và kiến trúc runtime

> [!summary] Tóm tắt 30 giây
> - Node.js là **runtime** chạy JavaScript ngoài trình duyệt, gồm **V8** (engine), **libuv** (event loop, I/O, thread pool) và **thư viện chuẩn** (`node:fs`, `node:http`…).
> - Code JavaScript của bạn chạy trên **một thread**. Việc chờ (network, file, timer) không chiếm thread đó.
> - Mạnh ở tải **I/O-bound**. Việc **CPU-bound** phải đưa sang `worker_threads`, process khác hoặc job queue.
> - Tính đến 12/2026: **Node 26** là Active LTS, Node 24 và 22 còn được bảo trì.

## Mục lục

- [1. Node.js là gì](#1-nodejs-là-gì)
- [2. Kiến trúc runtime](#2-kiến-trúc-runtime)
- [3. Một request đi qua Node thế nào](#3-một-request-đi-qua-node-thế-nào)
- [4. Khi nào nên và không nên dùng](#4-khi-nào-nên-và-không-nên-dùng)
- [5. Cài đặt và chọn phiên bản](#5-cài-đặt-và-chọn-phiên-bản)
- [6. Chương trình đầu tiên](#6-chương-trình-đầu-tiên)
- [7. Lộ trình học](#7-lộ-trình-học)
- [8. Lỗi hiểu thường gặp](#8-lỗi-hiểu-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Node.js là gì

JavaScript chỉ là ngôn ngữ. Muốn chạy cần **môi trường chạy** (runtime): trình duyệt, Node.js, Deno, Bun, hoặc các edge runtime.

| | Trình duyệt | Node.js |
|---|---|---|
| Engine | V8, SpiderMonkey, JavaScriptCore | V8 |
| API riêng | DOM, `window`, Web Storage | `node:fs`, `node:net`, `process`, `Buffer` |
| Quyền | Code website bị **sandbox** | Code bạn chạy mặc định có **toàn quyền** của user |
| API chung | `fetch`, `URL`, `AbortController`, Web Streams, `WebSocket`, `structuredClone` | (giống) |

**Lịch sử ngắn**: Ryan Dahl công bố Node.js năm 2009 để viết server không chặn I/O. Cuối 2014 dự án bị fork thành io.js, hai bên hợp nhất năm 2015 (Node 4) và nay thuộc OpenJS Foundation. Về sau Ryan Dahl tạo thêm **Deno**. **Bun** là một runtime khác, dùng engine JavaScriptCore.

## 2. Kiến trúc runtime

```mermaid
flowchart TD
    APP["Code của bạn và package npm"] --> CORE["Thư viện chuẩn viết bằng JS<br/>node:fs, node:http, node:stream"]
    CORE --> BIND["Bindings C++"]
    BIND --> V8["V8<br/>biên dịch và chạy JS, heap, GC"]
    BIND --> UV["libuv<br/>event loop, I/O bất đồng bộ, thread pool"]
    BIND --> DEPS["llhttp, OpenSSL, zlib, c-ares, SQLite, undici"]
    UV --> OS["Hệ điều hành<br/>epoll, kqueue, IOCP, file system"]
```

| Thành phần | Vai trò |
|---|---|
| **V8** | Parse và biên dịch JS (interpreter Ignition rồi các tầng JIT tới TurboFan), heap, garbage collection |
| **libuv** | Event loop, socket non-blocking, timer, thread pool, child process, signal |
| **llhttp** | Parse HTTP/1.1 |
| **OpenSSL** | TLS và `node:crypto` |
| **zlib, brotli, zstd** | Nén (`node:zlib`) |
| **c-ares** | DNS bất đồng bộ cho `dns.resolve*` |
| **undici** | Cài đặt của `fetch` |

```js
// versions.mjs
const { node, v8, uv, undici } = process.versions;
console.log({ node, v8, uv, undici });
// Trên Node 26.15.1: node '26.15.1', v8 '14.6.202.34-node.x', uv '1.52.1', undici 8.x
```

### "Đơn luồng" nghĩa là gì

Node **process** có nhiều thread, nhưng **JavaScript của bạn** mặc định chỉ chạy trên một thread.

| Thread | Làm gì |
|---|---|
| **Main thread** | Chạy JS và event loop |
| **libuv thread pool** (mặc định 4) | File system, `dns.lookup`, một phần `crypto`, `zlib` |
| Thread của V8 | Garbage collection, biên dịch nền |
| **Worker threads** (khi bạn tạo) | Chạy JS song song, mỗi worker có event loop và heap riêng |

Network I/O **không** tốn thread cho mỗi kết nối: libuv hỏi hệ điều hành socket nào sẵn sàng qua epoll (Linux), kqueue (macOS) hoặc IOCP (Windows).

## 3. Một request đi qua Node thế nào

```mermaid
sequenceDiagram
    participant C as Client
    participant OS as Hệ điều hành
    participant L as Event loop (JS)
    participant DB as Database
    C->>OS: HTTP request
    OS->>L: socket có dữ liệu
    L->>DB: gửi query (không chờ)
    Note over L: rảnh, xử lý request khác
    DB->>OS: kết quả
    OS->>L: socket DB có dữ liệu
    L->>C: response
```

Request mất 100 ms nhưng chỉ dùng 2 ms CPU thì trong 98 ms còn lại thread làm việc khác. Ngược lại, một hàm tính toán 2 giây làm **mọi** request khác đợi 2 giây. Chi tiết ở [Event loop](02-event-loop.md).

## 4. Khi nào nên và không nên dùng

| Phù hợp | Cần cân nhắc |
|---|---|
| REST / GraphQL API, BFF, gateway | Xử lý ảnh, video, tính toán nặng ngay trong request |
| Realtime: WebSocket, chat, thông báo | Chia sẻ bộ nhớ phức tạp giữa nhiều core |
| Streaming, proxy, upload / download | Yêu cầu độ trễ cực ổn định (GC pause) |
| CLI, công cụ build, serverless | |

**Vì sao nhiều đội chọn Node cho backend**: một ngôn ngữ cho cả front-end và back-end (dùng chung type, code validate, người làm front-end chuyển sang dễ hơn, đỡ chi phí nhân sự), hệ sinh thái npm lớn, và đủ nhanh cho đa số hệ thống web vì nút thắt thường ở **database** và network.

> [!warning] Đừng chọn theo benchmark "hello world"
> Framework nhẹ như Fastify cho số request mỗi giây cao hơn Express trong bài test rỗng, nhưng khi có query database thì khoảng cách thu hẹp rất nhiều. Và "chậm thì nâng cấp server" không đúng với code **chặn event loop**: thêm core không làm một thread chạy nhanh hơn, phải scale bằng nhiều process hoặc worker.

## 5. Cài đặt và chọn phiên bản

| Dòng | Trạng thái (22/12/2026) | Hết hỗ trợ | Nên dùng |
|---|---|---|---|
| **26** (Lithium) | Active LTS từ 28/10/2026 | 30/04/2029 | Dự án mới |
| **24** (Krypton) | Maintenance LTS | 30/04/2028 | Dự án đang chạy |
| **22** (Jod) | Maintenance LTS | 30/04/2027 | Lên kế hoạch nâng cấp |
| **27** | Alpha, bản chính thức 04/2027 | 30/04/2030 | Chỉ để thử tương thích |
| 20 trở xuống | **End-of-life** | đã hết | Nâng cấp ngay |

Từ Node 27, mỗi năm chỉ có **một** bản major và bản nào cũng thành LTS. Xem [Tính năng mới và lịch LTS](19-new-features-lts.md).

Dùng version manager (**fnm**, **nvm**, **Volta**) để mỗi dự án một phiên bản:

```bash
fnm install 26
fnm use 26
node -v     # v26.x.x
```

```text
# .nvmrc
26
```

```json
{ "engines": { "node": ">=26" } }
```

## 6. Chương trình đầu tiên

Server HTTP chỉ với thư viện chuẩn, tự gọi chính nó rồi tắt:

```js
// hello.mjs
import { createServer } from 'node:http';

const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: 'Hello World', path: req.url }));
});

server.listen(0, async () => {           // cổng 0: hệ điều hành chọn cổng trống
  const { port } = server.address();
  const res = await fetch(`http://localhost:${port}/hi`);
  console.log(res.status, await res.json()); // 200 { message: 'Hello World', path: '/hi' }
  server.close();
});
```

Server thật thì `server.listen(3000)` và để process chạy. Trong lúc phát triển:

```bash
node --watch server.ts                  # tự khởi động lại khi file đổi
node --env-file=.env server.ts          # nạp biến môi trường
node --run dev                          # chạy script trong package.json
```

Node 26 chạy thẳng file `.ts` (chỉ bỏ type, **không** type-check). Xem [Module và TypeScript](03-modules-typescript.md).

## 7. Lộ trình học

| Nhóm | Bài |
|---|---|
| Nền tảng | [Event loop](02-event-loop.md) → [Module và TypeScript](03-modules-typescript.md) → [npm và package.json](04-npm-package-json.md) → [process, config, env](05-process-config-env.md) |
| API lõi | [fs và path](06-fs-path.md) → [Events và callback](07-events-callbacks.md) → [Buffer](08-buffer.md) → [Streams](09-streams.md) → [Web Streams và file ZIP](10-web-streams-zip.md) |
| Web | [HTTP và fetch](11-http-fetch.md) → [Express và Fastify](12-express-fastify.md) |
| Đa nhiệm | [child_process](13-child-process.md) → [worker_threads và cluster](14-worker-threads-cluster.md) |
| Production | [Error handling và shutdown](15-error-handling-shutdown.md) → [Bộ nhớ và profiling](16-memory-profiling.md) → [Bảo mật](17-security.md) → [Testing](18-testing.md) → [Tính năng mới, LTS](19-new-features-lts.md) |
| Ôn tập | [Câu hỏi phỏng vấn](20-interview-questions.md) |

Framework tầng cao hơn: [NestJS](../nestjs/01-introduction.md). Kiến thức chung: [tổng quan backend](../general/01-backend-overview.md), [HTTP và API](../api-design/01-http.md), [authentication](../auth/01-authentication.md), [logging](../logging/01-logging.md).

## 8. Lỗi hiểu thường gặp

| Hiểu sai ❌ | Đúng ✅ |
|---|---|
| Node.js là ngôn ngữ hoặc framework | Là runtime |
| Đơn luồng nên không dùng được nhiều core | `cluster`, nhiều container, `worker_threads` |
| Mọi việc bất đồng bộ đều chạy trên thread pool | Network I/O dùng cơ chế thông báo của OS |
| `async` làm hàm tính toán không còn chặn | `async` không tạo thread |
| Chạy được `.ts` nghĩa là đã kiểm tra type | Node chỉ xoá type, phải chạy `tsc --noEmit` |

## 9. Câu hỏi phỏng vấn

> [!question]- Node.js gồm những thành phần chính nào?
> V8 để chạy JavaScript, libuv cho event loop, I/O bất đồng bộ và thread pool, bindings C++, thư viện chuẩn viết bằng JS, cùng llhttp, OpenSSL, zlib, c-ares, undici.

> [!question]- Vì sao Node phù hợp I/O-bound mà không phù hợp CPU-bound?
> Chờ I/O không chiếm main thread nên một thread ghép được hàng nghìn kết nối. Tính toán thì chiếm trọn thread đó.

> [!question]- V8 khác Node.js ở đâu?
> V8 chỉ thực thi ECMAScript. `setTimeout`, file, socket, module loader do runtime cung cấp.

> [!question]- Nên chạy phiên bản Node nào ở production?
> Bản đang là LTS, khoá phiên bản trong CI và image Docker, nâng trước ngày end-of-life. Không dùng bản Current hay alpha.

## Tham khảo

- [Node.js: About](https://nodejs.org/en/about)
- [Node.js: lịch phát hành](https://github.com/nodejs/release#release-schedule)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)
- [V8](https://v8.dev/docs)

---

- Tiếp theo: [Event loop trong Node.js](02-event-loop.md)
