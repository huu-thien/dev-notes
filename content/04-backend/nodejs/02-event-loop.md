---
title: "Event loop, libuv và thread pool phía Node.js"
status: done
---

# Event loop, libuv và thread pool phía Node.js

> [!summary] Tóm tắt 30 giây
> - libuv chia mỗi vòng lặp thành các **phase**: timers → pending → idle/prepare → **poll** → check → close.
> - Giữa mỗi callback, Node chạy hết **`process.nextTick` queue** rồi đến **microtask queue** (Promise).
> - **Thread pool** (mặc định 4) phục vụ `fs`, `dns.lookup`, một phần `crypto` và `zlib`. Network **không** dùng pool.
> - Đo sức khoẻ của loop bằng `monitorEventLoopDelay` và `eventLoopUtilization`.

Bài này tập trung phần riêng của Node. Call stack, microtask, Promise, async/await xem [Event Loop của JavaScript](../../02-languages/javascript/20-event-loop.md).

## Mục lục

- [1. Các phase](#1-các-phase)
- [2. nextTick, microtask, setImmediate](#2-nexttick-microtask-setimmediate)
- [3. Bài toán thứ tự](#3-bài-toán-thứ-tự)
- [4. Khi nào process thoát](#4-khi-nào-process-thoát)
- [5. Thread pool](#5-thread-pool)
- [6. Đừng chặn event loop](#6-đừng-chặn-event-loop)
- [7. Đo event loop](#7-đo-event-loop)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Các phase

```mermaid
flowchart TD
    timers["timers<br/>setTimeout, setInterval"] --> pending["pending callbacks<br/>callback I/O bị hoãn"]
    pending --> idle["idle, prepare<br/>nội bộ"]
    idle --> poll["poll<br/>chờ và chạy callback I/O"]
    poll --> check["check<br/>setImmediate"]
    check --> close["close callbacks<br/>sự kiện close"]
    close --> timers
```

| Phase | Chạy gì | Ghi chú |
|---|---|---|
| **timers** | Timer đã hết hạn | Delay là mức **tối thiểu** |
| **pending callbacks** | Một số callback lỗi I/O của hệ thống | Ví dụ TCP `ECONNREFUSED` trên một số OS |
| **poll** | Callback socket, file | Không có việc thì loop **ngủ** ở đây, không tốn CPU |
| **check** | `setImmediate` | Ngay sau poll |
| **close** | Sự kiện `close` đột ngột | Ví dụ `socket.destroy()` |

> [!note] Thay đổi từ libuv 1.45 (Node 20)
> Timer chỉ còn chạy **sau** phase poll trong mỗi vòng lặp (trước đó cả trước lẫn sau). Đừng viết code phụ thuộc thứ tự giữa `setTimeout(0)` và `setImmediate` ở top-level.

## 2. nextTick, microtask, setImmediate

| | `process.nextTick` | `queueMicrotask` / `then` | `setImmediate` | `setTimeout(fn, 0)` |
|---|---|---|---|---|
| Chạy khi nào | Ngay sau thao tác hiện tại | Sau nextTick queue | Phase check | Phase timers, sau ít nhất 1 ms |
| Làm đói I/O được | Có | Có | Không | Không |
| Dùng khi | Giữ tương thích API cũ | Hoãn rất ngắn | Nhường cho I/O rồi làm tiếp | Hẹn giờ |

Giữa hai callback bất kỳ, Node vét cạn nextTick queue rồi microtask queue:

```js
// between.cjs
setTimeout(() => {
  console.log('T1');
  process.nextTick(() => console.log('tick trong T1'));
  Promise.resolve().then(() => console.log('micro trong T1'));
});
setTimeout(() => console.log('T2'));
// T1
// tick trong T1
// micro trong T1
// T2
```

> [!tip]
> Tài liệu Node xếp `process.nextTick` vào loại **Legacy** so với `queueMicrotask`: vẫn chạy, nhưng code mới nên dùng `queueMicrotask` (chuẩn web).

`nextTick` hay được dùng để phát sự kiện **sau** khi nơi gọi đã đăng ký listener:

```js
// emit-later.mjs
import { EventEmitter } from 'node:events';

class Job extends EventEmitter {
  constructor() {
    super();
    // emit ngay trong constructor thì chưa ai kịp nghe
    process.nextTick(() => this.emit('start'));
  }
}
new Job().on('start', () => console.log('đã bắt đầu')); // đã bắt đầu
```

## 3. Bài toán thứ tự

### Trong callback I/O: cố định

```js
// io-order.cjs
const fs = require('node:fs');

fs.readFile(__filename, () => {
  setTimeout(() => console.log('timeout'), 0);
  setImmediate(() => console.log('immediate'));
  process.nextTick(() => console.log('tick'));
  Promise.resolve().then(() => console.log('promise'));
  console.log('trong callback');
});
// trong callback
// tick
// promise
// immediate
// timeout
```

Loop đang ở poll, phase kế tiếp là check, nên `immediate` luôn trước `timeout`.

### Top-level: phụ thuộc module được thực thi kiểu nào

```js
// top.cjs
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');
// sync
// nextTick
// promise
```

Với ES module, kết quả tuỳ việc module chạy đồng bộ hay từ trong chuỗi Promise của loader:

```js
// top-await.mjs
await 0;                       // module trở thành bất đồng bộ
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');
// sync
// promise
// nextTick
```

| Cách chạy (đo trên Node 26.15) | Thứ tự sau `sync` |
|---|---|
| CommonJS | nextTick, promise |
| ESM làm entry, không có top-level await | nextTick, promise |
| ESM có top-level await, hoặc nạp bằng `import()` | promise, nextTick |

Phiên bản Node cũ in `promise` trước cho mọi ESM, nhiều tài liệu vẫn ghi vậy. Đừng viết code phụ thuộc thứ tự này.

Còn `setTimeout(0)` so với `setImmediate` ở top-level thì **không xác định**: tuỳ lúc loop bắt đầu timer 1 ms đã hết hạn chưa.

## 4. Khi nào process thoát

Process sống khi còn **handle** (server, socket, timer) hoặc **request** I/O đang chờ. Promise đang pending **không** tự giữ process sống.

```js
// exit.mjs
process.on('exit', () => console.log('thoát'));
new Promise(() => {});           // không có handle nào phía sau
const t = setInterval(() => {}, 1000);
t.unref();                       // timer này không giữ process
console.log('hết code');
// hết code
// thoát
```

| Muốn | Dùng |
|---|---|
| Timer nền không cản việc thoát | `timer.unref()` |
| Giữ lại | `timer.ref()` |
| Biết cái gì đang giữ process | `process.getActiveResourcesInfo()` |

> [!warning]
> Top-level `await` một promise không bao giờ xong làm process thoát với **exit code 13** kèm cảnh báo "unsettled top-level await".

## 5. Thread pool

| Dùng thread pool | Không dùng |
|---|---|
| `fs.*` bất đồng bộ (trừ `fs.watch`) | TCP, UDP, HTTP, pipe |
| `dns.lookup` | `dns.resolve*` (c-ares) |
| `crypto.pbkdf2`, `scrypt`, `randomBytes`, `generateKeyPair` bản async | Timer |
| `zlib` bất đồng bộ | Query qua driver thuần JS như `pg`, `mysql2` |
| Addon native dùng `uv_queue_work` | Bản `*Sync` (chạy ngay trên main thread) |

```mermaid
flowchart LR
    JS["Main thread"] -- "fs, pbkdf2, lookup" --> Q["Hàng đợi"]
    Q --> T1["pool thread 1"]
    Q --> T2["pool thread 2"]
    Q --> T3["pool thread 3"]
    Q --> T4["pool thread 4"]
    JS -- "socket" --> OS["epoll, kqueue, IOCP"]
```

```js
// pool.cjs
const { pbkdf2 } = require('node:crypto');
const start = performance.now();
for (let i = 1; i <= 8; i++) {
  pbkdf2('mat-khau', 'salt', 300_000, 64, 'sha512', () =>
    console.log('hash', i, Math.round(performance.now() - start), 'ms'));
}
// 4 dòng đầu xong gần cùng lúc, 4 dòng sau xong muộn hơn khoảng gấp đôi
```

```bash
# Phải đặt TRƯỚC khi process khởi động, tối đa 1024
UV_THREADPOOL_SIZE=8 node pool.cjs          # bash
$env:UV_THREADPOOL_SIZE=8; node pool.cjs    # PowerShell
```

Tăng pool không phải lúc nào cũng lợi: việc tốn CPU bị giới hạn bởi số core (`os.availableParallelism()`). Tăng có ích khi thread chủ yếu **chờ** (ổ đĩa mạng chậm, DNS chậm).

> [!warning] `dns.lookup` và pool dùng chung
> `fetch` và `http.request` mặc định phân giải tên miền bằng `dns.lookup`, chạy trên pool. DNS chậm có thể làm `fs.readFile` phải xếp hàng. Tái sử dụng kết nối (keep-alive) giảm số lần lookup.

## 6. Đừng chặn event loop

| Thủ phạm | Thay bằng |
|---|---|
| `readFileSync`, `pbkdf2Sync`, `execSync` trong request | Bản async |
| `JSON.parse` / `stringify` hàng chục MB | Phân trang, streaming parser |
| Regex backtracking `/(a+)+$/` với input xấu (ReDoS) | Sửa regex, giới hạn độ dài input |
| Vòng lặp tính toán dài | [`worker_threads`](14-worker-threads-cluster.md) hoặc job queue |
| Sort, map hàng triệu phần tử | Làm ở database, chia lô |

Hàm `*Sync` **được phép** lúc khởi động (đọc config một lần trước khi `listen`).

Chia việc lớn thành lô, nhường loop giữa các lô:

```js
// chunk.mjs
import { setImmediate as yieldLoop } from 'node:timers/promises';

async function sumAll(n, batch = 1_000_000) {
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += i;
    if (i % batch === 0) await yieldLoop(); // phải sang phase khác, await Promise.resolve() vô tác dụng
  }
  return total;
}

setTimeout(() => console.log('timer vẫn chen vào được'), 0);
console.log(await sumAll(5_000_000));
// timer vẫn chen vào được
// 12499997500000
```

## 7. Đo event loop

```js
// lag.mjs
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();
const before = performance.eventLoopUtilization();

await sleep(50);
const end = Date.now() + 200;
while (Date.now() < end) {}          // cố tình chặn 200 ms
await sleep(50);

h.disable();
const { utilization } = performance.eventLoopUtilization(before);
console.log('delay lớn nhất > 150 ms:', h.max / 1e6 > 150); // delay lớn nhất > 150 ms: true
console.log('utilization:', utilization.toFixed(2));        // khoảng 0.6 đến 0.7
```

| Chỉ số | Ý nghĩa |
|---|---|
| `monitorEventLoopDelay` (p99, max) | Callback bị trễ bao lâu so với dự kiến |
| `eventLoopUtilization` | Tỉ lệ thời gian loop bận (0 đến 1), tín hiệu autoscale tốt hơn CPU% |

API chậm mà delay **cao** thì có code chiếm CPU (xem [profiling](16-memory-profiling.md)). Delay **thấp** thì đang chờ I/O: database, service ngoài, connection pool.

## 8. Lỗi thường gặp

```js
// ❌ đệ quy nextTick hoặc microtask: timer và I/O không bao giờ được chạy
function loop() { process.nextTick(loop); }

// ✅ setImmediate để poll phase còn được chạy
function loop2() { setImmediate(loop2); }
```

```js
// ❌ I/O đồng bộ trong đường xử lý request
app.get('/cfg', (req, res) => res.json(JSON.parse(fs.readFileSync('cfg.json'))));

// ✅ đọc một lần lúc khởi động
const cfg = JSON.parse(fs.readFileSync('cfg.json'));
app.get('/cfg', (req, res) => res.json(cfg));
```

```js
// ❌ tin vào timer trong bộ nhớ: có thể muộn, và mất khi process restart
setTimeout(expireToken, 60_000);

// ✅ lưu thời điểm hết hạn, kiểm tra khi dùng
const expiresAt = Date.now() + 60_000;
```

## 9. Câu hỏi phỏng vấn

> [!question]- Kể các phase của event loop trong Node.
> timers, pending callbacks, idle/prepare, poll, check, close callbacks. Giữa mỗi callback chạy nextTick queue rồi microtask queue.

> [!question]- `process.nextTick` khác `setImmediate`?
> `nextTick` chạy ngay sau thao tác hiện tại, trước khi loop đi tiếp. `setImmediate` chạy ở phase check, nên nhường được cho I/O. Tên gọi hơi ngược với hành vi.

> [!question]- Tăng `UV_THREADPOOL_SIZE` có làm API nhanh hơn không?
> Chỉ khi nút thắt là các việc đi qua pool và đang xếp hàng. Query database qua mạng không dùng pool. Việc tốn CPU còn bị giới hạn bởi số core.

> [!question]- Trong callback của `fs.readFile` có `setTimeout 0` và `setImmediate`, cái nào trước?
> `setImmediate`, vì check đến ngay sau poll, còn timers đợi vòng sau.

## Tham khảo

- [Node.js: The Event Loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [Node.js: Don't block the event loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)
- [process: nextTick và queueMicrotask](https://nodejs.org/api/process.html#when-to-use-queuemicrotask-vs-processnexttick)

---

- Trước đó: [Tổng quan Node.js](01-nodejs-overview.md)
- Tiếp theo: [Module và TypeScript](03-modules-typescript.md)
