---
title: "Node.js: tổng quan và kiến trúc runtime"
status: done
---

# Node.js: tổng quan và kiến trúc runtime

> [!summary] Tóm tắt
> - Node.js là **runtime** chạy JavaScript ngoài trình duyệt, gồm **V8** (engine), **libuv** (event loop, I/O, thread pool) và **thư viện chuẩn** (`node:fs`, `node:http`…).
> - JavaScript của bạn chạy trên **một thread**, mỗi lúc một callback chạy trọn rồi mới tới callback khác. Việc chờ (network, file, timer) được giao cho OS hoặc thread pool nên không chiếm thread đó.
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

JavaScript chỉ là ngôn ngữ. Đặc tả ECMAScript định nghĩa cú pháp, object, Promise, nhưng **không** có lệnh nào đọc file hay mở socket. Những thứ đó do **môi trường chạy** (runtime) cung cấp: trình duyệt, Node.js, Deno, Bun hoặc các edge runtime.

| | Trình duyệt | Node.js |
|---|---|---|
| Engine | V8, SpiderMonkey, JavaScriptCore | V8 |
| API riêng | DOM, `window`, Web Storage | `node:fs`, `node:net`, `process`, `Buffer` |
| Quyền | Code website bị **sandbox** | Code bạn chạy mặc định có **toàn quyền** của user |
| API chung | `fetch`, `URL`, `AbortController`, Web Streams, `WebSocket`, `structuredClone` | (giống) |

Vấn đề Node muốn giải quyết: server kiểu "mỗi kết nối một thread" tốn stack và context switch cho hàng nghìn thread mà phần lớn đang **ngồi chờ** network. Node đảo lại: một thread chạy code, và chỉ chạy khi **đã có việc để làm**; phần chờ đẩy xuống hệ điều hành.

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
| **V8** | Parse và biên dịch JS, heap, garbage collection |
| **libuv** | Event loop, socket non-blocking, timer, thread pool, child process, signal |
| **llhttp** | Parse HTTP/1.1 |
| **OpenSSL** | TLS và `node:crypto` |
| **zlib, brotli, zstd** | Nén (`node:zlib`) |
| **c-ares** | DNS bất đồng bộ cho `dns.resolve*` |
| **undici** | Cài đặt của `fetch` (viết bằng JS) |

```js
// versions.mjs
const { node, v8, uv, undici } = process.versions;
console.log({ node, v8, uv, undici });
// Trên Node 26.15.1: node '26.15.1', v8 '14.6.202.34-node.x', uv '1.52.1', undici 8.x
```

**Binding** là lớp nối: `fs.readFile` là hàm JS, nó kiểm tra tham số rồi gọi một hàm C++, hàm C++ này nhờ libuv thực hiện việc đọc và giữ lại callback JS để gọi khi xong. V8 không biết gì về file; libuv không biết gì về JavaScript.

### V8: từ source tới machine code

V8 không biên dịch cả chương trình ra machine code tối ưu ngay, vì lúc đầu nó chưa biết kiểu dữ liệu nào sẽ chạy qua một hàm. Nó đi theo tầng: **Ignition** (interpreter chạy bytecode, đồng thời ghi nhận kiểu gặp phải), rồi các compiler **Sparkplug**, **Maglev**, **TurboFan**, tầng sau tối ưu hơn nhưng tốn công biên dịch hơn. Chỉ hàm "nóng" mới được đẩy lên.

Code tối ưu dựa trên **giả định** từ kiểu đã thấy. Giả định sai thì V8 **deoptimize**, quay về tầng thấp. Có thể xem tận mắt:

```js
// jit.js
function add(a, b) { return a + b; }
for (let i = 0; i < 100_000; i++) add(i, 1);   // chỉ toàn số nguyên nhỏ
add('a', 'b');                                 // phá giả định
for (let i = 0; i < 100_000; i++) add(i, 1);
```

```text
$ node --trace-opt --trace-deopt jit.js      (Node 26.15, lọc và rút gọn dòng của add)
marking add for optimization to MAGLEV, reason: hot and stable
completed compiling add (target MAGLEV)
bailout (kind: deopt-eager, reason: not a Smi): deoptimizing add      <- gặp 'a'
marking add for optimization to MAGLEV, reason: hot and stable
completed compiling add (target MAGLEV)
marking add for optimization to TURBOFAN_JS, reason: hot and stable
completed optimizing add (target TURBOFAN_JS)
```

`Smi` là small integer. Hệ quả thực tế: hàm trên đường nóng nhận dữ liệu **ổn định về kiểu và hình dạng object** chạy nhanh hơn; và benchmark ngắn đo phần lớn là thời gian warm-up. Đừng viết code theo chi tiết tầng JIT, chúng thay đổi giữa các bản V8.

Bộ nhớ object nằm trong **V8 heap**, chia thế hệ: object mới vào young generation, được dọn nhanh và thường xuyên (Scavenge); object sống sót được chuyển sang old generation, dọn bằng mark-sweep-compact ít thường xuyên hơn. GC tạm dừng JavaScript trong một số pha, đó là "GC pause". Heap có trần (`--max-old-space-size`), vượt trần thì process chết với "JavaScript heap out of memory". Cách điều tra xem [Bộ nhớ và profiling](16-memory-profiling.md).

### "Single-threaded" nghĩa là gì

Node **process** có nhiều thread, nhưng **JavaScript của bạn** mặc định chỉ chạy trên một thread.

| Thread | Làm gì |
|---|---|
| **Main thread** | Chạy JS và event loop |
| **libuv thread pool** (mặc định 4) | File system, `dns.lookup`, một phần `crypto`, `zlib` |
| Thread của V8 | Garbage collection, biên dịch nền |
| **Worker threads** (khi bạn tạo) | Chạy JS song song, mỗi worker có event loop và heap riêng |

Đếm thử trên một máy Windows (Node 26.15): process rỗng đã có 13 thread; sau khi gọi `pbkdf2` lần đầu thành 17 (thêm 4 thread của pool); đặt `UV_THREADPOOL_SIZE=16` thì thành 29. Con số nền tuỳ máy, phần **chênh lệch** mới là thứ cần để ý: pool được tạo khi có việc đầu tiên cần nó.

Network I/O **không** tốn thread cho mỗi kết nối: libuv hỏi hệ điều hành socket nào sẵn sàng qua epoll (Linux), kqueue (macOS) hoặc IOCP (Windows). File thì khác, đa số OS không có API non-blocking thống nhất cho file, nên libuv dùng thread pool để giả lập bất đồng bộ.

Lợi ích đi kèm: vì chỉ một callback JS chạy tại một thời điểm, giữa hai điểm `await` không có code khác chen vào sửa biến của bạn. Cái giá: tại mỗi `await` thì request khác **có** chen vào, nên "đọc, `await`, rồi ghi" vẫn có race condition.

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

Từng bước: kernel nhận gói TCP và đánh dấu socket "đọc được"; event loop đang ngủ ở phase poll được đánh thức; llhttp parse byte thành request; Node gọi handler của bạn; handler gửi query rồi `await`, function tạm dừng và **trả thread về cho loop**; khi socket database có dữ liệu, loop resolve Promise, handler chạy tiếp và ghi response.

Request mất 100 ms nhưng chỉ dùng 2 ms CPU thì trong 98 ms còn lại thread làm việc khác. Ngược lại, hàm tính toán làm mọi request khác đợi. Chạy thử, `/io` chờ 300 ms bằng timer còn `/cpu` quay vòng lặp 300 ms; gọi `/fast` 20 ms sau đó:

```js
// cpu.cjs
const http = require('node:http');
const server = http.createServer((req, res) => {
  if (req.url === '/cpu') { const end = Date.now() + 300; while (Date.now() < end); }
  if (req.url === '/io') return setTimeout(() => res.end('io'), 300);
  res.end(req.url);
});
server.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(base + '/warm').then((r) => r.text());
  for (const slow of ['/io', '/cpu']) {
    const t = performance.now();
    const call = (p) => fetch(base + p).then((r) => r.text())
      .then(() => console.log(slow, '->', p, Math.round(performance.now() - t), 'ms'));
    const a = call(slow);
    await new Promise((r) => setTimeout(r, 20));
    await Promise.all([a, call('/fast')]);
  }
  server.close();
});
// /io -> /fast 26 ms      (không phải đợi)
// /io -> /io 305 ms
// /cpu -> /cpu 302 ms
// /cpu -> /fast 303 ms    (bị kẹt sau /cpu)
```

(Client ở đây nằm chung process nên cũng bị chặn, nhưng kết luận giữ nguyên với client bên ngoài.) Chi tiết ở [Event loop](02-event-loop.md).

## 4. Khi nào nên và không nên dùng

| Phù hợp | Cần cân nhắc |
|---|---|
| REST / GraphQL API, BFF, gateway | Xử lý ảnh, video, tính toán nặng ngay trong request |
| Realtime: WebSocket, chat, thông báo | Chia sẻ bộ nhớ phức tạp giữa nhiều core |
| Streaming, proxy, upload / download | Yêu cầu độ trễ cực ổn định (GC pause) |
| CLI, công cụ build, serverless | |

**Vì sao nhiều đội chọn Node cho backend**: một ngôn ngữ cho cả front-end và back-end (dùng chung type, code validate, người làm front-end chuyển sang dễ hơn), hệ sinh thái npm lớn, và đủ nhanh cho đa số hệ thống web vì nút thắt thường ở **database** và network.

Trade-off cần nói rõ: một process chỉ dùng được một core cho JavaScript, nên muốn tận dụng máy 8 core phải chạy nhiều process (container, `cluster`) hoặc worker, và state trong bộ nhớ (cache, session, bộ đếm rate limit) sẽ **không** chia sẻ giữa chúng. Một exception không được bắt làm sập cả process cùng mọi request đang dở.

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

Nên khoá cùng một major ở máy dev, CI và image Docker: addon native biên dịch theo ABI của từng major, và hành vi mặc định (ví dụ kích thước buffer của stream) có thể đổi giữa các major.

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

`listen` không chặn: nó đăng ký một handle với libuv rồi trả về ngay. Chính handle đó giữ process sống; `server.close()` gỡ nó đi (ngừng nhận kết nối mới) và khi không còn việc gì, process tự thoát.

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
| Single-threaded nên không dùng được nhiều core | `cluster`, nhiều container, `worker_threads` |
| Mọi việc bất đồng bộ đều chạy trên thread pool | Network I/O dùng cơ chế thông báo của OS |
| `async` làm hàm tính toán không còn chặn | `async` không tạo thread |
| Một thread thì không có race condition | Mỗi `await` là một chỗ request khác chen vào |
| Chạy được `.ts` nghĩa là đã kiểm tra type | Node chỉ xoá type, phải chạy `tsc --noEmit` |

## 9. Câu hỏi phỏng vấn

> [!question]- Node.js gồm những thành phần chính nào?
> V8 để chạy JavaScript, libuv cho event loop, I/O bất đồng bộ và thread pool, bindings C++ nối hai phía, thư viện chuẩn viết bằng JS, cùng llhttp, OpenSSL, zlib, c-ares, undici.

> [!question]- Vì sao Node phù hợp I/O-bound mà không phù hợp CPU-bound?
> Chờ I/O không chiếm main thread nên một thread ghép được hàng nghìn kết nối. Tính toán thì chiếm trọn thread đó, mọi callback khác phải đợi.

> [!question]- V8 khác Node.js ở đâu?
> V8 chỉ thực thi ECMAScript và quản lý heap. `setTimeout`, file, socket, module loader do runtime cung cấp.

> [!question]- Nên chạy phiên bản Node nào ở production?
> Bản đang là LTS, khoá phiên bản trong CI và image Docker, nâng trước ngày end-of-life. Không dùng bản Current hay alpha.

## Tham khảo

- [Node.js: About](https://nodejs.org/en/about)
- [Node.js: lịch phát hành](https://github.com/nodejs/release#release-schedule)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)
- [V8](https://v8.dev/docs)

---

- Tiếp theo: [Event loop trong Node.js](02-event-loop.md)
