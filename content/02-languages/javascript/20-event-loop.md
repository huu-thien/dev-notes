---
title: "Event Loop: JavaScript chạy bất đồng bộ như thế nào"
status: done
---

# Event Loop: JavaScript chạy bất đồng bộ như thế nào

> [!summary] Tóm tắt 30 giây
> - Code JavaScript của bạn chạy trên **một thread** với **một call stack**.
> - Việc chờ đợi (timer, network, file) do **môi trường chạy** (browser hoặc Node.js) đảm nhận, không nằm trên call stack.
> - Xong việc, callback được xếp vào **queue**. **Event loop** chỉ đưa callback lên khi call stack đã rỗng.
> - **Microtask** (Promise) luôn được chạy hết trước **macrotask** kế tiếp (timer, I/O).

## Mục lục

- [1. Vì sao cần event loop](#1-vì-sao-cần-event-loop)
- [2. Các thành phần](#2-các-thành-phần)
- [3. Call stack hoạt động ra sao](#3-call-stack-hoạt-động-ra-sao)
- [4. Thuật toán của một vòng lặp](#4-thuật-toán-của-một-vòng-lặp)
- [5. Mô phỏng từng bước](#5-mô-phỏng-từng-bước)
- [6. Promise và microtask](#6-promise-và-microtask)
- [7. async / await](#7-async--await)
- [8. Event loop trong browser](#8-event-loop-trong-browser)
- [9. Event loop trong Node.js](#9-event-loop-trong-nodejs)
- [10. Thread pool của libuv](#10-thread-pool-của-libuv)
- [11. Lỗi thường gặp và cách sửa](#11-lỗi-thường-gặp-và-cách-sửa)
- [12. Đo và debug](#12-đo-và-debug)
- [13. Bài tập đoán output](#13-bài-tập-đoán-output)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần event loop

Giả sử đọc database mất 100 ms và xử lý kết quả mất 1 ms.

| Cách làm | Thread chính làm gì trong 100 ms chờ | Số request mỗi giây (xấp xỉ, một thread) |
|---|---|---|
| **Blocking**: đứng chờ kết quả | Không làm gì | 1000 / 101 ≈ 10 |
| **Non-blocking**: đăng ký callback rồi đi tiếp | Nhận và xử lý request khác | Tới gần 1000 / 1 = 1000 (nếu DB chịu được) |

Một số mô hình server cấp mỗi request một thread: code dễ đọc, nhưng mỗi thread tốn bộ nhớ cho stack và tốn chi phí chuyển ngữ cảnh. JavaScript chọn hướng khác: **một thread chạy code, việc chờ giao cho hệ thống**. Event loop là cơ chế nối hai phần đó lại.

> [!note] Concurrency không phải parallelism
> Event loop cho **concurrency**: nhiều việc đang dang dở cùng lúc. Nó không cho **parallelism**: tại một thời điểm chỉ một đoạn JavaScript của bạn đang chạy. Muốn chạy song song phải dùng Web Worker hoặc `worker_threads`.

## 2. Các thành phần

| Thành phần | Thuộc về | Vai trò |
|---|---|---|
| **Call stack** | JS engine (V8, SpiderMonkey…) | Chứa các hàm đang chạy, vào sau ra trước (LIFO) |
| **Heap** | JS engine | Nơi cấp phát object, closure; được garbage collector dọn |
| **Web APIs** / **libuv** | Browser / Node.js | Đếm giờ, đọc file, chờ network |
| **Microtask queue** | Engine và môi trường | `then`/`catch`/`finally`, phần sau `await`, `queueMicrotask`, `MutationObserver` |
| **Task (macrotask) queue** | Môi trường | `setTimeout`, `setInterval`, I/O, sự kiện click/input, `MessageChannel` |
| **Event loop** | Môi trường | Quyết định việc gì được đưa lên call stack tiếp theo |

> [!note]
> V8 là **JavaScript engine**, không phải runtime. Node.js là runtime, gồm V8 + libuv + các API của Node. `setTimeout` không nằm trong đặc tả ngôn ngữ ECMAScript: nó do môi trường cung cấp.

```mermaid
flowchart LR
    subgraph Engine["JS engine"]
        S["Call stack"]
        H["Heap"]
    end
    S -- "gọi API bất đồng bộ" --> A["Web APIs / libuv"]
    A -- "xong việc" --> T["Task queue"]
    S -- "promise được resolve" --> M["Microtask queue"]
    M -- "stack rỗng: chạy HẾT" --> S
    T -- "microtask rỗng: lấy MỘT task" --> S
```

## 3. Call stack hoạt động ra sao

Mỗi lần gọi hàm, engine đẩy một **execution context** (biến cục bộ, tham số, `this`, địa chỉ quay về) lên stack; hàm `return` thì lấy ra.

```js
function multiply(a, b) { return a * b; }
function square(n) { return multiply(n, n); }
function print(n) { console.log(square(n)); }
print(4);
```

| Bước | Stack (đáy → đỉnh) |
|---|---|
| 1 | `script` |
| 2 | `script` → `print` |
| 3 | `script` → `print` → `square` |
| 4 | `script` → `print` → `square` → `multiply` |
| 5 | `script` → `print` → `console.log` |
| 6 | (rỗng) |

**Stack trace** khi có lỗi chính là ảnh chụp stack tại thời điểm `Error` được tạo. Đệ quy không có điểm dừng làm stack tràn:

```js
function f() { f(); }
f(); // RangeError: Maximum call stack size exceeded
```

Callback bất đồng bộ chạy trên một **stack mới**, nên `try/catch` bọc bên ngoài lúc đăng ký không bắt được lỗi của nó:

```js
// ❌ không bắt được: khi callback chạy, khối try đã rời stack từ lâu
try {
  setTimeout(() => { throw new Error('boom'); }, 0);
} catch (e) { /* không bao giờ vào đây */ }
```

```js
// ✅ bắt ngay bên trong callback
setTimeout(() => {
  try { risky(); } catch (e) { console.error(e); }
}, 0);
```

## 4. Thuật toán của một vòng lặp

1. Chạy task hiện tại đến khi call stack rỗng (đoạn script đầu tiên cũng là một task).
2. Chạy **toàn bộ** microtask queue, kể cả microtask mới sinh ra trong lúc chạy.
3. (Browser) Render nếu đến lượt vẽ khung hình.
4. Lấy task tiếp theo và quay lại bước 1.

```text
while (true) {
  task = chọnMộtTask(cácTaskQueue);   // browser được quyền ưu tiên queue nào đó, ví dụ input
  chạy(task);
  while (microtaskQueue.length) chạy(microtaskQueue.shift());
  if (đếnLượtVẽ) { chạy rAF; style; layout; paint; }
}
```

Hai hệ quả quan trọng:

- Một task đang chạy **không bị ngắt ngang** (run-to-completion). Vì thế không có data race giữa hai callback trên cùng một thread.
- Dữ liệu vẫn có thể thay đổi **giữa hai lần `await`**, vì callback khác được chen vào đó.

```js
// ❌ race condition dù chỉ có một thread
let balance = 100;
async function withdraw(amount) {
  if (balance >= amount) {
    await saveLog(amount);   // callback khác chen vào ở đây
    balance -= amount;
  }
}
await Promise.all([withdraw(80), withdraw(80)]);
console.log(balance); // -60
```

```js
// ✅ kiểm tra và trừ liền nhau, không có await ở giữa
async function withdraw(amount) {
  if (balance < amount) return false;
  balance -= amount;
  await saveLog(amount);
  return true;
}
```

Nếu `balance` nằm trong database thì phải xử lý ở database (ví dụ `UPDATE ... WHERE balance >= $1`), vì nhiều process không chia sẻ biến.

## 5. Mô phỏng từng bước

Chọn một kịch bản rồi bấm **Bước tiếp**.

```demo
event-loop
```

## 6. Promise và microtask

Một promise ở một trong ba trạng thái và chỉ chuyển **một lần**:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> fulfilled: resolve(value)
    pending --> rejected: reject(reason) hoặc throw
    fulfilled --> [*]
    rejected --> [*]
```

Quy tắc cần nhớ:

1. Hàm truyền vào `new Promise(executor)` chạy **đồng bộ, ngay lập tức**.
2. Callback của `then` luôn chạy trong microtask, kể cả khi promise đã xong từ trước.
3. `then` trả về **promise mới**. Nó chỉ xong sau khi callback chạy, nên mắt xích thứ hai của chuỗi vào queue muộn hơn mắt xích thứ nhất.
4. Hai chuỗi song song sẽ **đan xen** nhau.

```js
Promise.resolve().then(() => console.log('A1')).then(() => console.log('A2'));
Promise.resolve().then(() => console.log('B1')).then(() => console.log('B2'));
// A1 B1 A2 B2
```

5. `resolve` nhận một **promise** (thenable) thì tốn thêm **2 nhịp microtask** để "mở" nó:

```js
new Promise((r) => r(Promise.resolve('X'))).then(console.log);
Promise.resolve()
  .then(() => console.log('a'))
  .then(() => console.log('b'))
  .then(() => console.log('c'));
// a b X c
```

### Kết hợp nhiều promise

| Hàm | Fulfill khi | Reject khi | Dùng khi |
|---|---|---|---|
| `Promise.all` | Tất cả fulfill | **Một** cái reject | Cần đủ mọi kết quả |
| `Promise.allSettled` | Tất cả đã xong | Không bao giờ | Muốn biết từng cái thành công hay lỗi |
| `Promise.race` | Cái xong đầu tiên fulfill | Cái xong đầu tiên reject | Timeout |
| `Promise.any` | Cái fulfill đầu tiên | Tất cả reject (`AggregateError`) | Nhiều nguồn dự phòng |

> [!warning] `Promise.all` reject không hủy các việc còn lại
> Các request khác vẫn chạy tiếp và vẫn gây side effect. Muốn hủy phải dùng `AbortController`.

```js
// Timeout và hủy thật sự
const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
```

## 7. async / await

Hàm `async` luôn trả về promise. `await x` tạm dừng hàm, trả quyền điều khiển cho nơi gọi; khi `x` xong, phần còn lại được chạy trong microtask.

```js
async function load() {
  console.log('1');
  const data = await getData();
  console.log('3', data);
}
load();
console.log('2');
```

Tương đương về ý tưởng:

```js
function load() {
  console.log('1');
  return getData().then((data) => console.log('3', data));
}
```

### `return` và `return await`

```js
async function a() {
  try { return fetchUser(); }        // ❌ lỗi của fetchUser KHÔNG rơi vào catch
  catch { return null; }
}
async function b() {
  try { return await fetchUser(); }  // ✅ lỗi được bắt tại đây
  catch { return null; }
}
```

### Tuần tự, song song, giới hạn song song

```js
// Tuần tự: tổng thời gian = tổng các lần gọi
for (const id of ids) await process(id);

// Song song toàn bộ: nhanh, nhưng 10.000 id là 10.000 request cùng lúc
await Promise.all(ids.map((id) => process(id)));

// ❌ forEach không chờ promise: dòng 'xong' in ra trước khi xử lý xong
ids.forEach(async (id) => await process(id));
console.log('xong');
```

Giới hạn số việc chạy đồng thời, không cần thư viện:

```js
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;               // an toàn vì không có await giữa đọc và tăng
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

await mapLimit(ids, 5, process);
```

### Promise bị reject mà không ai bắt

Từ Node 15, **unhandled rejection làm process thoát** theo mặc định.

```js
save(order);                        // ❌ quên await: lỗi không ai bắt
await save(order);                  // ✅
void save(order).catch(logError);   // ✅ cố ý không chờ, nhưng vẫn bắt lỗi
```

## 8. Event loop trong browser

```mermaid
flowchart LR
    T["1 task"] --> M["Toàn bộ microtask"]
    M --> R{"Đến lượt vẽ?"}
    R -- "có" --> F["rAF → style → layout → paint"]
    R -- "không" --> T
    F --> T
```

- Màn hình 60 Hz cho mỗi khung hình khoảng **16,7 ms**, gồm cả JS, layout và paint.
- Task dài hơn **50 ms** được gọi là **long task**: trong lúc đó click và gõ phím không được phản hồi (ảnh hưởng chỉ số INP).
- Vòng lặp microtask vô tận làm trang **treo cứng**; vòng `setTimeout` vô tận thì không, vì browser vẫn chen được việc vẽ vào giữa các task.

```js
// ❌ người dùng không thấy spinner: chưa kịp vẽ thì đã vào việc nặng
spinner.hidden = false;
heavyWork();
spinner.hidden = true;
```

```js
// ✅ chờ qua một khung hình rồi mới làm việc nặng
spinner.hidden = false;
requestAnimationFrame(() => setTimeout(() => {
  heavyWork();
  spinner.hidden = true;
}));
```

Chia nhỏ việc lớn để trang vẫn phản hồi:

```js
const yieldToMain = () =>
  globalThis.scheduler?.yield?.() ?? new Promise((r) => setTimeout(r));

async function renderAll(rows) {
  let last = performance.now();
  for (const row of rows) {
    renderRow(row);
    if (performance.now() - last > 40) {
      await yieldToMain();        // phải là TASK mới; await Promise.resolve() không có tác dụng
      last = performance.now();
    }
  }
}
```

## 9. Event loop trong Node.js

libuv chia vòng lặp thành các **phase**, mỗi phase có queue riêng:

```mermaid
flowchart TD
    timers["timers<br/>setTimeout, setInterval"] --> pending["pending callbacks<br/>một số lỗi I/O của hệ điều hành"]
    pending --> idle["idle, prepare<br/>dùng nội bộ"]
    idle --> poll["poll<br/>nhận và chạy callback I/O"]
    poll --> check["check<br/>setImmediate"]
    check --> close["close callbacks<br/>socket.on('close')"]
    close --> timers
```

| Phase | Chạy gì | Ghi chú |
|---|---|---|
| **timers** | Callback của timer đã hết hạn | Delay là tối thiểu, không chính xác tuyệt đối |
| **pending** | Callback I/O bị hoãn từ vòng trước | Ví dụ lỗi `ECONNREFUSED` của TCP trên một số hệ điều hành |
| **poll** | Callback của socket, file | Nếu không còn việc gì, loop **ngủ tại đây** chờ I/O, không quay vòng tốn CPU |
| **check** | `setImmediate` | Chạy ngay sau poll |
| **close** | Sự kiện `close` đột ngột | Ví dụ `socket.destroy()` |

Process **tự thoát** khi không còn handle hay request nào đang chờ. Một `setInterval` hoặc server đang listen giữ process sống; gọi `timer.unref()` nếu không muốn timer giữ nó lại.

### `process.nextTick` và microtask

**Giữa mỗi callback**, Node chạy hết `nextTick` queue rồi đến microtask queue (từ Node 11).

```js
setTimeout(() => {
  console.log('T1');
  process.nextTick(() => console.log('tick in T1'));
  Promise.resolve().then(() => console.log('micro in T1'));
});
setTimeout(() => console.log('T2'));
// T1, tick in T1, micro in T1, T2
```

| | `process.nextTick` | `queueMicrotask` / `then` | `setImmediate` |
|---|---|---|---|
| Chạy khi nào | Ngay sau thao tác hiện tại | Sau nextTick queue | Ở phase check |
| Có thể làm đói I/O | Có | Có | Không |
| Nên dùng | Code tương thích API cũ | Hoãn rất ngắn | Nhường cho I/O |

### Thứ tự giữa timeout và immediate

```js
// CommonJS (.cjs)
setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');
// sync, nextTick, promise, rồi timeout và immediate (thứ tự 2 dòng cuối KHÔNG cố định)
```

Bên trong callback I/O thì thứ tự **cố định**, vì loop đang ở poll và phase kế tiếp là check:

```js
const fs = require('node:fs');
fs.readFile(__filename, () => {
  setTimeout(() => console.log('timeout'), 0);
  setImmediate(() => console.log('immediate'));
  process.nextTick(() => console.log('tick'));
  Promise.resolve().then(() => console.log('promise'));
});
// tick, promise, immediate, timeout
```

> [!warning] ES module khác CommonJS
> Trong **ES module** (`.mjs`), thứ tự phụ thuộc cách module được chạy (đo trên Node 26.15.1):
> - File chạy chính, không có top-level `await`: `nextTick` in trước `promise`, giống CommonJS.
> - Sau một top-level `await`, hoặc module được nạp bằng `await import()`: code đang chạy trong microtask, nên `promise` in **trước** `nextTick`.

## 10. Thread pool của libuv

| Dùng thread pool (mặc định 4 thread) | Không dùng thread pool |
|---|---|
| `fs.*` (bản async) | TCP, HTTP, UDP (dùng epoll / kqueue / IOCP) |
| `dns.lookup` | `dns.resolve*` |
| `crypto.pbkdf2`, `scrypt`, `randomBytes` (async) | Timer |
| `zlib` (async) | Query qua driver thuần JS như `pg`, `mysql2` (chỉ là network) |

Tự kiểm chứng:

```js
const crypto = require('node:crypto');
const start = Date.now();
for (let i = 1; i <= 8; i++) {
  crypto.pbkdf2('a', 'b', 600_000, 64, 'sha512', () =>
    console.log('hash', i, Date.now() - start, 'ms'));
}
```

Kết quả đo trên một máy 16 luồng CPU (số của bạn sẽ khác):

| `UV_THREADPOOL_SIZE` | Hành vi quan sát được |
|---|---|
| 4 (mặc định) | Hai đợt: 4 hash xong ở ~700–850 ms, 4 hash sau ở ~1570–1750 ms |
| 8 | Một đợt: cả 8 xong ở ~1260–1440 ms |

Mỗi hash chậm hơn khi chạy 8 cùng lúc, nhưng tổng thời gian ngắn hơn. Tăng pool không phải lúc nào cũng có lợi: việc tốn CPU bị giới hạn bởi số core.

> [!warning] Thread pool dùng chung
> Nhiều `dns.lookup` chậm có thể làm `fs.readFile` phải xếp hàng. Đặt `UV_THREADPOOL_SIZE` **trước khi process khởi động** (tối đa 1024).

## 11. Lỗi thường gặp và cách sửa

### Chặn event loop

```js
// ❌ Trong lúc vòng lặp chạy, không request nào khác được xử lý
app.get('/report', (req, res) => {
  let total = 0;
  for (let i = 0; i < 5e9; i++) total += i;
  res.json({ total });
});
```

```js
// ✅ Đẩy việc tốn CPU sang worker thread
// report.worker.js
import { parentPort, workerData } from 'node:worker_threads';
let total = 0;
for (let i = 0; i < workerData.n; i++) total += i;
parentPort.postMessage(total);

// server.js
import { Worker } from 'node:worker_threads';
app.get('/report', (req, res) => {
  const worker = new Worker(new URL('./report.worker.js', import.meta.url), {
    workerData: { n: 5e9 },
  });
  worker.once('message', (total) => res.json({ total }));
  worker.once('error', () => res.status(500).end());
});
```

Tạo worker mới cho mỗi request tốn vài chục mili giây và nhiều bộ nhớ; hệ thống thật nên dùng **worker pool** (ví dụ `piscina`) hoặc đưa việc vào job queue.

Những thủ phạm chặn loop hay bị bỏ sót:

| Thủ phạm | Thay bằng |
|---|---|
| `fs.readFileSync`, `pbkdf2Sync`, `execSync` trong request | Bản async |
| `JSON.parse` / `stringify` object hàng chục MB | Streaming parser, phân trang |
| Regex backtracking kiểu `/(a+)+$/` với input xấu (ReDoS) | Viết lại regex, giới hạn độ dài input |
| Sort hoặc map mảng hàng triệu phần tử | Làm ở database, chia lô, worker |

### Microtask làm đói macrotask

```js
// ❌ Timer không bao giờ được chạy vì microtask queue không bao giờ rỗng
function loop() { Promise.resolve().then(loop); }
loop();
setTimeout(() => console.log('không bao giờ in'), 0);
```

```js
// ✅ nhường cho các phase khác
function loop() { setImmediate(loop); }
```

### `await` tuần tự khi có thể song song

```js
// ❌ tổng thời gian = a + b
const user = await getUser(id);
const orders = await getOrders(id);

// ✅ tổng thời gian ≈ max(a, b)
const [user2, orders2] = await Promise.all([getUser(id), getOrders(id)]);
```

### `setInterval` chồng lên nhau

```js
// ❌ nếu poll() lâu hơn 1 giây, các lần gọi chạy chồng lên nhau
setInterval(async () => await poll(), 1000);

// ✅ chỉ hẹn lần sau khi lần này đã xong
async function tick() {
  try { await poll(); }
  finally { setTimeout(tick, 1000); }
}
```

## 12. Đo và debug

```js
import { monitorEventLoopDelay } from 'node:perf_hooks';

const h = monitorEventLoopDelay({ resolution: 20 });
h.enable();
setInterval(() => {
  console.log('p99 lag (ms):', h.percentile(99) / 1e6);
  h.reset();
}, 5000).unref();
```

| Công cụ | Dùng để |
|---|---|
| `monitorEventLoopDelay` | Cảnh báo khi loop bị trễ |
| `node --cpu-prof app.js` | Sinh file profile, mở bằng DevTools để tìm hàm nóng |
| `node --inspect` + Chrome DevTools | Đặt breakpoint, xem async stack trace |
| DevTools → Performance (browser) | Tìm long task, xem frame bị rớt |

Quy trình khi API chậm bất thường: đo lag → nếu lag cao thì có code chiếm CPU (profile) → nếu lag thấp thì đang chờ I/O (xem database, service ngoài, connection pool).

## 13. Bài tập đoán output

> [!question]- Bài 1
> ```js
> setTimeout(() => console.log(1));
> new Promise((resolve) => {
>   console.log(2);
>   resolve(3);
> }).then((v) => console.log(v));
> console.log(4);
> ```
> **2, 4, 3, 1.** Executor chạy đồng bộ; `then` là microtask; `setTimeout` là macrotask.

> [!question]- Bài 2
> ```js
> async function a1() {
>   console.log('a1 start');
>   await a2();
>   console.log('a1 end');
> }
> async function a2() { console.log('a2'); }
>
> console.log('script start');
> setTimeout(() => console.log('timeout'), 0);
> a1();
> new Promise((r) => { console.log('executor'); r(); })
>   .then(() => console.log('then1'))
>   .then(() => console.log('then2'));
> console.log('script end');
> ```
> **script start, a1 start, a2, executor, script end, a1 end, then1, then2, timeout.**

> [!question]- Bài 3
> ```js
> for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));
> for (let j = 0; j < 3; j++) setTimeout(() => console.log(j));
> ```
> **3, 3, 3, 0, 1, 2.** `var` chỉ có một biến dùng chung; `let` tạo biến mới cho mỗi vòng.

> [!question]- Bài 4
> ```js
> Promise.reject(new Error('x'))
>   .then(() => console.log('A'))
>   .catch(() => console.log('B'))
>   .then(() => console.log('C'))
>   .finally(() => console.log('D'));
> ```
> **B, C, D.** `then` bị bỏ qua khi rejected; sau `catch` chuỗi trở lại fulfilled.

## 14. Câu hỏi phỏng vấn

> [!question]- JavaScript đơn luồng, sao Node.js phục vụ được nhiều request cùng lúc?
> Vì phần lớn thời gian của một request là **chờ I/O**. Network I/O được hệ điều hành thông báo qua epoll/kqueue/IOCP, không cần một thread cho mỗi kết nối. Với việc tốn CPU, lợi thế này không còn: cần worker thread, cluster hoặc tách service.

> [!question]- `setTimeout(fn, 0)` có chạy ngay không?
> Không. `fn` chỉ chạy sau khi code đồng bộ và toàn bộ microtask đã xong. Node đổi `0` thành `1` ms; browser ép tối thiểu 4 ms khi timer lồng nhau quá 5 cấp, và còn giãn timer ở tab chạy nền.

> [!question]- Microtask và macrotask khác nhau thế nào?
> Sau mỗi task, toàn bộ microtask được chạy, kể cả cái mới sinh ra. Còn task thì mỗi vòng (browser) chỉ lấy một, giữa các task browser có thể vẽ.

> [!question]- Làm sao tận dụng nhiều core?
> Chạy nhiều process (`cluster`, PM2, nhiều container) cho tải I/O; dùng `worker_threads` cho việc tốn CPU trong một process.

## Tham khảo

- [HTML Standard: event loop processing model](https://html.spec.whatwg.org/multipage/webappapis.html#event-loop-processing-model)
- [Node.js: The event loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)

---

- Trước đó: [Callback và Promise](19-callbacks-promises.md)
- Tiếp theo: [async/await và concurrency](21-async-await-concurrency.md)
