---
title: "Câu hỏi phỏng vấn Node.js"
status: done
---

# Câu hỏi phỏng vấn Node.js

> [!summary] Tóm tắt
> - Câu hỏi nhóm theo chủ đề, từ cơ bản đến tình huống thực tế. Tự trả lời trước rồi mới mở đáp án.
> - Mỗi nhóm có link về bài chi tiết.
> - Trả lời tốt: nêu cơ chế, một ví dụ, và đánh đổi.

## Mục lục

- [1. Nền tảng và kiến trúc](#1-nền-tảng-và-kiến-trúc)
- [2. Event loop và bất đồng bộ](#2-event-loop-và-bất-đồng-bộ)
- [3. Module và package](#3-module-và-package)
- [4. Events, Buffer, Streams](#4-events-buffer-streams)
- [5. HTTP, Express, Fastify](#5-http-express-fastify)
- [6. Đa nhiệm](#6-đa-nhiệm)
- [7. Production](#7-production)
- [8. Tình huống](#8-tình-huống)
- [9. Đoán output](#9-đoán-output)

## 1. Nền tảng và kiến trúc

Chi tiết: [Tổng quan](01-nodejs-overview.md).

> [!question]- Node.js là gì?
> Runtime chạy JavaScript ngoài trình duyệt, gồm V8, libuv và thư viện chuẩn.

> [!question]- Node single-threaded, sao phục vụ được nhiều request?
> Phần lớn thời gian của request là chờ I/O. OS thông báo khi socket sẵn sàng, không cần thread cho mỗi connection. JavaScript chỉ chạy khi có việc. Giới hạn xuất hiện khi mỗi request cần nhiều CPU.

> [!question]- Điểm yếu của Node?
> Việc tốn CPU chặn event loop, một lỗi không bắt làm sập cả process, chất lượng package npm không đồng đều.

## 2. Event loop và bất đồng bộ

Chi tiết: [Event loop](02-event-loop.md), [Events và callback](07-events-callbacks.md).

> [!question]- Event loop là gì, gồm phase nào?
> Cơ chế của libuv lấy callback đã sẵn sàng để chạy: timers, pending, idle/prepare, poll, check, close.

> [!question]- Microtask và macrotask?
> Sau mỗi callback, Node chạy hết `nextTick` queue rồi Promise microtask, sau đó mới sang callback khác. Microtask tự sinh microtask liên tục sẽ làm I/O bị starvation.

> [!question]- `setImmediate` và `setTimeout(0)`?
> Trong callback I/O thì `setImmediate` trước vì phase check nằm ngay sau poll. Ở top-level không xác định.

> [!question]- Thread pool dùng cho gì?
> `fs`, `dns.lookup`, một phần `crypto`, `zlib`. Mặc định 4, chỉnh bằng `UV_THREADPOOL_SIZE`. Socket mạng không dùng pool. Khi bốn `scrypt` đang chạy thì lệnh đọc file đến sau phải chờ.

> [!question]- `Promise.all`, `allSettled`, `race`, `any`?
> Xem [bảng ở bài Callbacks và Promise](../../02-languages/javascript/19-callbacks-promises.md#6-kết-hợp-nhiều-promise).

## 3. Module và package

Chi tiết: [Module](03-modules-typescript.md), [npm](04-npm-package-json.md).

> [!question]- CommonJS và ESM?
> Đồng bộ lúc chạy so với phân tích tĩnh, live binding, top-level await. `require` nạp được ESM không có top-level await.

> [!question]- `exports` và `module.exports`?
> `exports` là biến trỏ tới `module.exports`. Gán lại `exports = ...` không có tác dụng.

> [!question]- Lockfile để làm gì?
> Cài lại đúng cùng cây dependency trên mọi máy, kèm hash toàn vẹn.

> [!question]- Node chạy TypeScript được không?
> Được, bằng type stripping: không type-check, không `enum`, decorator, parameter property.

## 4. Events, Buffer, Streams

Chi tiết: [Buffer](08-buffer.md), [Streams](09-streams.md), [ZIP](10-web-streams-zip.md).

> [!question]- `emit` đồng bộ hay không?
> Đồng bộ. Event `error` không có listener sẽ ném lỗi.

> [!question]- Buffer là gì?
> Dãy byte cố định, lớp con của `Uint8Array`, dữ liệu nằm ngoài V8 heap.

> [!question]- Bốn loại stream?
> Readable, Writable, Duplex, Transform.

> [!question]- Backpressure?
> Consumer chậm báo producer dừng: `write()` trả `false`, chờ `drain`. `pipeline` làm tự động và dọn lỗi.

## 5. HTTP, Express, Fastify

Chi tiết: [HTTP](11-http-fetch.md), [Express và Fastify](12-express-fastify.md).

> [!question]- Middleware là gì? Tạo thế nào?
> Hàm `(req, res, next)`, gắn bằng `app.use` hoặc trên route. Ví dụ logger gọi `next()`.

> [!question]- Router trong Express?
> Nhóm route theo tài nguyên rồi gắn vào một prefix: `app.use('/api/users', router)`.

> [!question]- `req.params`, `req.query`, `req.body`?
> Phần động trong path, query string, body đã parse bằng `express.json()` / `urlencoded()`.

> [!question]- PUT khác PATCH? GET có body không?
> PUT thay toàn bộ (idempotent), PATCH sửa một phần. GET không nên gửi body.

> [!question]- CORS là gì?
> Cơ chế trình duyệt kiểm soát origin nào được đọc response. Server cấu hình header, `OPTIONS` preflight cho request "không đơn giản". Không thay cho xác thực.

> [!question]- Xử lý lỗi trong Express?
> Middleware 4 tham số đặt cuối. Express 5 tự chuyển promise reject tới đó.

> [!question]- Test API Express bằng gì?
> `node:test`, Vitest, Jest hoặc Mocha + Chai, cùng Supertest.

> [!question]- Agent với `maxSockets: 10`, API đích trả trong 200 ms. Tối đa bao nhiêu request mỗi giây?
> Khoảng 10 / 0,2 = 50 (HTTP/1.1, mỗi socket một request một lúc). Phần vượt chờ trong queue của agent, latency phía gọi tăng dù API đích không chậm.

> [!question]- Thỉnh thoảng 502 sau load balancer?
> `keepAliveTimeout` của Node ngắn hơn idle timeout của balancer, balancer gửi request lên socket vừa bị đóng. Đặt của Node dài hơn.

## 6. Đa nhiệm

Chi tiết: [child_process](13-child-process.md), [worker và cluster](14-worker-threads-cluster.md).

> [!question]- `spawn`, `exec`, `execFile`, `fork`?
> Stream không shell, shell gom buffer, buffer không shell, process Node có IPC.

> [!question]- worker_threads hay cluster?
> Tính toán nặng dùng worker, phục vụ nhiều request trên nhiều core dùng cluster hoặc nhiều replica.

> [!question]- Vì sao process con treo khi output lớn?
> stdout/stderr đi qua pipe có buffer hữu hạn. Không ai đọc thì con bị chặn ở lệnh ghi, parent lại chờ con thoát.

> [!question]- Gửi object lớn sang worker có chặn main thread không?
> Có, serialize chạy đồng bộ trên thread gửi. Dùng transfer `ArrayBuffer` hoặc chỉ gửi id, đường dẫn.

## 7. Production

Chi tiết: [Lỗi và shutdown](15-error-handling-shutdown.md), [Bộ nhớ](16-memory-profiling.md), [Bảo mật](17-security.md), [Testing](18-testing.md), [LTS](19-new-features-lts.md).

> [!question]- Operational error và programmer error?
> Loại đầu xử lý rồi đi tiếp, loại sau là bug: log và khởi động lại.

> [!question]- Graceful shutdown?
> Nghe `SIGTERM`, báo not ready, `server.close`, gửi `Connection: close` cho response còn dở, chờ việc dở, đóng DB, có deadline ngắn hơn grace period.

> [!question]- Tìm memory leak?
> Theo dõi `heapUsed` / `rss`, chụp và so hai heap snapshot trước và sau tải, lần theo retainers tới biến hoặc listener đang giữ.

> [!question]- Bảo vệ app Node ra sao?
> Validate input, parameterized query, giới hạn body và timeout, quản lý dependency, giữ bản Node được vá.

> [!question]- `--permission` có chặn được package độc không?
> Không nên dựa vào đó. Nó thu hẹp file, network, process mà code tin cậy chạm được; code độc cần isolation ở mức container hoặc VM.

## 8. Tình huống

> [!question]- API đột nhiên chậm, CPU một core 100%, bạn làm gì?
> Đo event loop delay, lấy `--cpu-prof` hoặc profile qua inspector, tìm hot function (vòng lặp, JSON lớn, regex), chuyển sang worker hoặc job queue, thêm giới hạn kích thước input.

> [!question]- Upload file 2 GB thì thiết kế thế nào?
> Không đưa qua RAM. Presigned URL lên object storage, hoặc stream `req` bằng `busboy` qua `pipeline`, giới hạn kích thước, kiểm tra loại file, xử lý sau bằng queue.

> [!question]- Gọi service ngoài hay bị treo?
> Timeout bằng `AbortSignal`, retry có backoff cho thao tác idempotent, circuit breaker, giới hạn đồng thời.

> [!question]- Gửi 100.000 email trong một request?
> Không làm trong request. Đẩy vào queue, trả 202, worker xử lý theo lô với giới hạn tốc độ.

> [!question]- Hai request cùng trừ tiền một tài khoản?
> Dù một thread vẫn có race giữa các `await`: cả hai đọc số dư 100, cả hai ghi 100 − 80. Giải quyết ở database: `UPDATE ... SET balance = balance - 80 WHERE id = ? AND balance >= 80` rồi kiểm số row bị sửa, hoặc transaction với lock.

> [!question]- Cron trong app chạy 3 replica bị chạy 3 lần?
> Dùng scheduler ngoài, hoặc distributed lock, hoặc queue có job duy nhất. Thao tác nên idempotent.

## 9. Đoán output

> [!question]- Bài 1
> ```js
> console.log('A');
> setImmediate(() => console.log('B'));
> process.nextTick(() => console.log('C'));
> Promise.resolve().then(() => console.log('D'));
> console.log('E');
> ```
> Chạy dạng CommonJS: **A, E, C, D, B**. Code đồng bộ trước, rồi `nextTick`, rồi Promise, rồi phase check.

> [!question]- Bài 2
> ```js
> const { EventEmitter } = require('node:events');
> const e = new EventEmitter();
> e.on('x', async () => { console.log(1); await null; console.log(2); });
> e.on('x', () => console.log(3));
> e.emit('x');
> console.log(4);
> ```
> **1, 3, 4, 2.** `emit` gọi đồng bộ, phần sau `await` là microtask.

> [!question]- Bài 3
> ```js
> const fs = require('node:fs');
> fs.readFile(__filename, () => {
>   setTimeout(() => console.log('t'), 0);
>   setImmediate(() => console.log('i'));
>   process.nextTick(() => console.log('n'));
> });
> ```
> **n, i, t.** `nextTick` chạy ngay sau callback hiện tại; từ poll đi tiếp tới check (`setImmediate`) rồi mới vòng lại timers.

## Tham khảo

- [Node.js: Learn](https://nodejs.org/en/learn)
- [Node.js: API](https://nodejs.org/api/)

---

- Trước đó: [Tính năng mới và LTS](19-new-features-lts.md)
