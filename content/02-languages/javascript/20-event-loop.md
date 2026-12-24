---
title: "Event Loop: JavaScript chạy bất đồng bộ như thế nào"
status: done
---

# Event Loop: JavaScript chạy bất đồng bộ như thế nào

> [!summary] Tóm tắt
> - JavaScript chỉ có **một call stack**. Mọi đoạn code chạy trên stack đó, và chỉ khi stack rỗng thì event loop mới lấy việc tiếp theo.
> - Việc chờ (timer, network, file) do **môi trường** (browser, Node.js) giữ. Khi xong, callback được xếp vào **task queue**.
> - Promise callback (`then`, `await`, `queueMicrotask`) nằm trong **microtask queue**. Sau mỗi task, microtask queue được chạy **đến khi rỗng**, kể cả microtask mới sinh ra.
> - Hệ quả: một microtask chạy lâu, hay sinh microtask vô tận, sẽ chặn cả render lẫn task khác.

## Mục lục

- [1. Vì sao cần event loop](#1-vì-sao-cần-event-loop)
- [2. Các thành phần](#2-các-thành-phần)
- [3. Call stack](#3-call-stack)
- [4. Vòng lặp và hệ quả](#4-vòng-lặp-và-hệ-quả)
- [5. Trace từng bước](#5-trace-từng-bước)
- [6. Promise và thứ tự resolve](#6-promise-và-thứ-tự-resolve)
- [7. Microtask chặn render](#7-microtask-chặn-render)
- [8. async / await](#8-async--await)
- [9. Node.js: phase và nextTick](#9-nodejs-phase-và-nexttick)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Bài tập đoán output](#11-bài-tập-đoán-output)

## 1. Vì sao cần event loop

Giả sử một request phải đọc database mất 100 ms, rồi xử lý kết quả mất 1 ms. Nếu thread chính đứng chờ, nó xử lý được khoảng 10 request mỗi giây. Nếu nó đăng ký callback rồi đi xử lý request khác, về lý thuyết nó xử lý được hàng trăm request, miễn là phần CPU của mỗi request nhỏ.

Đa số server đa luồng cấp một thread cho mỗi request. Mỗi thread tốn bộ nhớ cho stack và chi phí chuyển ngữ cảnh. JavaScript chọn cách khác: **một thread chạy code, việc chờ giao cho hệ điều hành và môi trường**. Event loop là phần nối hai bên, quyết định khi nào một callback đã sẵn sàng được đưa vào thread chạy code.

Đây là **concurrency** (nhiều việc đang dở dang cùng lúc), không phải **parallelism** (nhiều đoạn code chạy cùng lúc). Muốn parallelism, dùng Web Worker hoặc `worker_threads`.

## 2. Các thành phần

| Thành phần | Thuộc về | Vai trò |
|---|---|---|
| **Call stack** | JS engine (V8, SpiderMonkey, JavaScriptCore) | Hàm đang chạy, vào sau ra trước |
| **Heap** | JS engine | Cấp phát object, closure, được garbage collector dọn |
| **Web APIs** / **libuv** | Browser / Node.js | Giữ timer, chờ network, đọc file ngoài thread chính |
| **Task queue** | Môi trường | Callback của `setTimeout`, I/O, event như click, input |
| **Microtask queue** | Engine (đặc tả ECMAScript) | Callback của promise (`then`, `await`), `queueMicrotask` |
| **Event loop** | Môi trường | Chọn việc tiếp theo khi stack rỗng |

`setTimeout` không thuộc đặc tả ECMAScript. Engine chỉ có stack, heap và microtask queue; phần còn lại do môi trường cung cấp. Đây là lý do cùng một đoạn code `setTimeout` chạy được trên browser lẫn Node.js nhưng hành vi chi tiết khác nhau.

```mermaid
flowchart LR
    subgraph Engine["JS engine"]
        S["Call stack"]
        H["Heap"]
        M["Microtask queue"]
    end
    S -- "gọi API bất đồng bộ" --> A["Web APIs / libuv"]
    A -- "hết hạn hoặc xong I/O" --> T["Task queue"]
    S -- "promise settle" --> M
    M -- "stack rỗng: chạy đến khi hết" --> S
    T -- "microtask rỗng: lấy MỘT task" --> S
```

## 3. Call stack

Mỗi lần gọi hàm, engine đẩy một **execution context** (biến cục bộ, tham số, địa chỉ trả về) lên stack. Khi `return`, context được lấy ra.

```js
function multiply(a, b) { return a * b; }
function square(n) { return multiply(n, n); }
function print(n) { console.log(square(n)); }
print(4);
```

Stack thay đổi như sau: `script` → `script, print` → `script, print, square` → `script, print, square, multiply`. `multiply` trả về, rồi `square`, rồi `print`. Lúc `console.log` chạy, stack là `script, print, console.log`.

**Stack trace** trong lỗi là ảnh chụp stack tại thời điểm `new Error()` được gọi. Recursion không có điều kiện dừng làm stack vượt giới hạn:

```js
function f() { f(); }
try { f(); } catch (e) { console.log(e.name); } // RangeError
```

Callback bất đồng bộ chạy trên một stack mới, nên `try/catch` bao quanh lúc đăng ký không bắt được lỗi của nó:

```js
try {
  setTimeout(() => { throw new Error('boom'); }, 0);
} catch (e) {
  // không bao giờ vào đây: khi callback chạy, khối try đã rời stack
}

setTimeout(() => {
  try { risky(); } catch (e) { console.error(e); } // ✅ bắt ngay trong callback
}, 0);
```

## 4. Vòng lặp và hệ quả

Event loop lặp lại các bước sau:

1. Chạy một task đến khi call stack rỗng. Đoạn script đầu tiên cũng là một task.
2. Chạy **toàn bộ** microtask queue. Microtask mới sinh ra trong lúc chạy cũng được chạy trong cùng lượt này.
3. Với browser: nếu đến lượt vẽ khung hình, chạy `requestAnimationFrame`, rồi style, layout, paint.
4. Lấy task tiếp theo, quay lại bước 1.

Hai hệ quả quan trọng:

- **Run-to-completion**: một callback đang chạy không bị ngắt giữa chừng. Hai callback trên cùng thread không thể chen vào nhau ở giữa một đoạn đồng bộ, nên không có data race bên trong đoạn đó.
- **Nhưng giữa hai lần `await` thì có**: callback khác có thể chạy khi hàm đang tạm dừng. Dữ liệu được đọc trước `await` có thể đã cũ khi ghi sau `await`.

```js
let balance = 100;
const saveLog = () => new Promise((r) => setTimeout(r, 5));

async function withdraw(amount) {
  if (balance >= amount) {      // ❌ kiểm tra
    await saveLog();            // callback khác chạy ở đây
    balance -= amount;          // ❌ ghi dựa trên kiểm tra cũ
  }
}
await Promise.all([withdraw(80), withdraw(80)]);
console.log(balance); // -60
```

Cả hai lần `withdraw` đều thấy `balance = 100` trước khi có `await`. Cách sửa: trừ ngay, không có `await` giữa kiểm tra và ghi.

```js
async function withdrawSafe(amount) {
  if (balance < amount) return false;
  balance -= amount;            // ✅ kiểm tra và ghi liền nhau
  await saveLog();
  return true;
}
```

Nếu `balance` nằm trong database, cách đúng là để database làm việc đó (ví dụ `UPDATE ... WHERE balance >= $1`), vì nhiều process không chia sẻ biến JavaScript.

## 5. Trace từng bước

Đoạn code sau kết hợp cả ba loại việc: đồng bộ, microtask và task.

```js
console.log('A');
setTimeout(() => console.log('B'), 0);
queueMicrotask(() => console.log('C'));
Promise.resolve().then(() => {
  console.log('D');
  setTimeout(() => console.log('E'), 0);
});
console.log('F');
```

| Bước | Việc đang chạy | Call stack | Microtask queue | Task queue | Console |
|---|---|---|---|---|---|
| 1 | Dòng 1 | `script` | | | `A` |
| 2 | `setTimeout` đăng ký timer 0 ms | `script` | | `[B]` khi timer hết | `A` |
| 3 | `queueMicrotask` | `script` | `[C]` | `[B]` | `A` |
| 4 | `.then` của promise đã resolve | `script` | `[C, D]` | `[B]` | `A` |
| 5 | Dòng cuối, script xong | (rỗng) | `[C, D]` | `[B]` | `A F` |
| 6 | Chạy microtask `C` | `C` | `[D]` | `[B]` | `A F C` |
| 7 | Chạy microtask `D`, đăng ký `E` | `D` | | `[B, E]` | `A F C D` |
| 8 | Microtask rỗng, lấy task đầu tiên | `B` | | `[E]` | `A F C D B` |
| 9 | Lấy task tiếp theo | `E` | | | `A F C D B E` |

Kết quả: `A F C D B E`. Hai điểm dễ nhầm:

- `C` chạy trước `D` vì cả hai nằm trong microtask queue theo thứ tự thêm vào, dù `D` được thêm bởi `then`.
- `E` chạy sau `B`, vì `B` được đăng ký trước. Timer 0 ms không có nghĩa là "chạy ngay".

Đây là trace của bước 5 đến bước 9:

```demo
event-loop
```

## 6. Promise và thứ tự resolve

Một promise ở một trong ba trạng thái và chỉ đổi **một lần**:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> fulfilled: resolve(value)
    pending --> rejected: reject(reason) hoặc throw
    fulfilled --> [*]
    rejected --> [*]
```

Ba quy tắc quyết định thứ tự:

1. Executor trong `new Promise(executor)` chạy **đồng bộ** ngay khi gọi.
2. Callback của `then` luôn chạy trong microtask, kể cả khi promise đã settle từ trước. Nó không bao giờ chạy đồng bộ.
3. `then` trả về một **promise mới**. Mắt xích thứ hai của chuỗi chỉ được đưa vào queue sau khi mắt xích thứ nhất chạy xong.

Hai chuỗi song song vì vậy đan xen nhau:

```js
Promise.resolve().then(() => console.log(1)).then(() => console.log(2));
Promise.resolve().then(() => console.log(3)).then(() => console.log(4));
// 1, 3, 2, 4
```

Sau bước đầu, queue là `[1, 3]`. Chạy `1` đưa `2` vào queue sau `3`; chạy `3` đưa `4` vào sau `2`.

Khi `resolve` nhận một **thenable** (một promise khác), engine tốn thêm hai nhịp microtask để "mở" nó:

```js
new Promise((r) => r(Promise.resolve('X'))).then(console.log);
Promise.resolve()
  .then(() => console.log('a'))
  .then(() => console.log('b'))
  .then(() => console.log('c'));
// a, b, X, c
```

Trace queue: executor đưa job `NewPromiseResolveThenableJob` vào queue. Chuỗi `a` đưa `a` vào queue sau nó. Chạy job thenable đăng ký reaction lên promise trong, rồi chạy `a` đưa `b` vào queue. Chạy reaction resolve promise ngoài, đưa `X` vào. Chạy `b` đưa `c` vào sau `X`. Vì vậy `X` chen vào giữa `b` và `c`.

Bảng kết hợp nhiều promise:

| Hàm | Fulfill khi | Reject khi | Dùng khi |
|---|---|---|---|
| `Promise.all` | Tất cả fulfill | Cái reject đầu tiên | Cần đủ mọi kết quả |
| `Promise.allSettled` | Tất cả đã settle | Không bao giờ | Cần biết từng kết quả |
| `Promise.race` | Cái settle đầu tiên fulfill | Cái settle đầu tiên reject | Timeout |
| `Promise.any` | Cái fulfill đầu tiên | Tất cả reject (`AggregateError`) | Nhiều nguồn dự phòng |

> [!warning] Promise không tự hủy
> Khi `Promise.all` đã reject, các request còn lại vẫn chạy và vẫn gây side effect. Muốn dừng thật sự, truyền `AbortSignal` vào `fetch` hoặc API hỗ trợ signal.

## 7. Microtask chặn render

Browser chỉ có cơ hội vẽ khung hình **giữa hai task**. Microtask queue được chạy hết trước khi browser quay lại vòng lặp, nên một microtask nặng, hoặc một chuỗi microtask vô tận, chặn luôn việc vẽ.

```js
// Trang đứng hình: microtask luôn có việc mới, queue không bao giờ rỗng
function spin() { Promise.resolve().then(spin); }
spin();
```

Với `setTimeout`, mỗi vòng là một task riêng, nên browser vẫn vẽ được giữa các vòng:

```js
function tick() { setTimeout(tick, 0); }   // trang vẫn phản hồi, dù CPU bận
tick();
```

Hệ quả trong thực tế: đổi trạng thái UI rồi làm việc nặng ngay sau đó thì người dùng không thấy trạng thái trung gian, vì browser chưa có cơ hội vẽ.

```js
// ❌ spinner không bao giờ hiện: vẽ chỉ xảy ra sau khi heavyWork xong
spinner.hidden = false;
heavyWork();
spinner.hidden = true;
```

```js
// ✅ đợi qua một khung hình rồi mới làm việc nặng
spinner.hidden = false;
requestAnimationFrame(() => setTimeout(() => {
  heavyWork();
  spinner.hidden = true;
}));
```

Khi việc nặng là một vòng lặp lớn, chia thành nhiều task và nhường lại cho browser:

```js
const yieldToMain = () =>
  globalThis.scheduler?.yield?.() ?? new Promise((r) => setTimeout(r));

async function renderAll(rows) {
  let last = performance.now();
  for (const row of rows) {
    renderRow(row);
    if (performance.now() - last > 40) {
      await yieldToMain();      // phải là task mới; await Promise.resolve() không nhường gì
      last = performance.now();
    }
  }
}
```

Một task dài hơn 50 ms được gọi là **long task**. Trong lúc đó click và gõ phím phải chờ, và điều này ảnh hưởng trực tiếp đến chỉ số INP.

## 8. async / await

`async function` luôn trả về promise. `await x` tạm dừng hàm, trả quyền về cho người gọi. Phần còn lại của hàm được đưa vào microtask queue khi `x` settle.

```js
async function load() {
  console.log('1');
  const data = await getData();    // ~ getData().then(phần còn lại)
  console.log('3', data);
}
load();
console.log('2');
```

Với một promise native, `await` đưa phần còn lại vào microtask queue đúng một nhịp, khi promise đã settle. Vì vậy `await` không nhường cho task nào khác. Nó chỉ nhường cho các microtask đang đứng trước.

`return` và `return await` khác nhau khi có lỗi:

```js
async function a() {
  try { return fetchUser(); }        // ❌ lỗi của fetchUser không rơi vào catch
  catch { return null; }
}
async function b() {
  try { return await fetchUser(); }  // ✅ lỗi được bắt ở đây
  catch { return null; }
}
```

Trong `a`, `return` trả promise ra ngoài trước khi nó reject, nên khối `catch` đã kết thúc. Trong `b`, `await` giữ hàm lại đến khi có kết quả.

Tuần tự và song song:

```js
// Tuần tự: thời gian = tổng các lần gọi
for (const id of ids) await process(id);

// Song song toàn bộ: nhanh, nhưng 10.000 id là 10.000 request cùng lúc
await Promise.all(ids.map((id) => process(id)));

// ❌ forEach không chờ promise: 'xong' in ra trước khi xử lý xong
ids.forEach(async (id) => await process(id));
console.log('xong');
```

## 9. Node.js: phase và nextTick

Node dùng libuv, và libuv chia event loop thành các **phase**. Mỗi phase có queue callback riêng:

```mermaid
flowchart TD
    timers["timers<br/>setTimeout, setInterval"] --> pending["pending callbacks<br/>lỗi I/O bị hoãn"]
    pending --> poll["poll<br/>callback I/O: socket, file"]
    poll --> check["check<br/>setImmediate"]
    check --> close["close callbacks<br/>socket.on('close')"]
    close --> timers
```

Giữa **mỗi callback** (không phải giữa mỗi phase), Node chạy hết queue `process.nextTick`, rồi đến microtask queue. Trong CommonJS và trong ES module không có top-level `await`, vì vậy `nextTick` chạy trước promise khi cả hai được đưa vào cùng lúc.

```js
// CommonJS
setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');
// sync, nextTick, promise, rồi timeout và immediate: thứ tự 2 dòng cuối KHÔNG cố định
```

Bên trong callback I/O, thứ tự **cố định**. Lúc đó loop đang ở phase poll, và phase kế tiếp là check, nên `setImmediate` luôn chạy trước `setTimeout(0)`:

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
> Trong `.mjs` có top-level `await`, thứ tự `nextTick` và `promise` đổi (đã kiểm trên Node v26.15.1). Sau `await` đầu tiên, phần còn lại của module chạy trong microtask, nên `promise` vào trước `nextTick`. Đừng dựa vào thứ tự giữa hai thứ này khi viết code chạy cả hai kiểu module.

`process.nextTick` có thể làm đói I/O: `nextTick` recursion sẽ không bao giờ để loop sang phase khác. Dùng `setImmediate` nếu muốn nhường cho I/O.

Libuv còn có thread pool (mặc định 4 thread) để chạy các việc có API đồng bộ bên dưới: `fs` bản async, `dns.lookup`, `crypto.pbkdf2`, `zlib`. Network I/O như TCP và HTTP không dùng pool, vì hệ điều hành thông báo trực tiếp qua epoll, kqueue hoặc IOCP.

## 10. Lỗi thường gặp

### Việc tốn CPU chặn loop

```js
// ❌ trong lúc vòng lặp này chạy, không request nào khác được xử lý
app.get('/report', (req, res) => {
  let total = 0;
  for (let i = 0; i < 5e9; i++) total += i;
  res.json({ total });
});
```

Đưa việc sang worker thread:

```js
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

Tạo worker cho từng request tốn thời gian khởi động và bộ nhớ. Hệ thống thật nên dùng worker pool (ví dụ `piscina`) hoặc job queue.

| Thủ phạm | Thay bằng |
|---|---|
| `fs.readFileSync`, `pbkdf2Sync`, `execSync` trong request | Bản async |
| `JSON.parse` / `JSON.stringify` object hàng chục MB | Streaming, phân trang |
| Regex backtracking kiểu `/(a+)+$/` với input xấu (ReDoS) | Viết lại regex, giới hạn độ dài input |
| Sort hoặc map mảng hàng triệu phần tử | Làm ở database, chia lô, worker |

### Microtask vô tận làm đói timer

```js
// ❌ setTimeout không bao giờ chạy: microtask queue không bao giờ rỗng
function loop() { Promise.resolve().then(loop); }
loop();
setTimeout(() => console.log('không bao giờ in'), 0);
```

```js
// ✅ nhường về phase khác của loop
function loop() { setImmediate(loop); }
loop();
```

### `setInterval` chồng lên nhau

```js
// ❌ nếu poll() chạy lâu hơn 1 giây, các lần gọi sẽ chồng nhau
setInterval(() => poll(), 1000);

// ✅ hẹn lần sau khi lần này đã xong
async function tick() {
  try { await poll(); }
  finally { setTimeout(tick, 1000); }
}
tick();
```

### Chờ tuần tự khi có thể song song

```js
// ❌ tổng thời gian = a + b
const user = await getUser(id);
const orders = await getOrders(id);

// ✅ tổng thời gian ≈ max(a, b), khi hai việc không phụ thuộc nhau
const [user2, orders2] = await Promise.all([getUser(id), getOrders(id)]);
```

### Đo độ trễ của loop

```js
import { monitorEventLoopDelay } from 'node:perf_hooks';

const h = monitorEventLoopDelay({ resolution: 20 });
h.enable();
setInterval(() => {
  console.log('p99 lag (ms):', h.percentile(99) / 1e6);
  h.reset();
}, 5000).unref();
```

Khi API chậm: nếu lag cao thì có code chiếm CPU (dùng `node --cpu-prof` để tìm hàm nóng). Nếu lag thấp mà request vẫn chậm, loop đang rảnh và request đang chờ I/O: xem database, service bên ngoài, connection pool.

## 11. Bài tập đoán output

> [!question]- Bài 1
> ```js
> setTimeout(() => console.log(1));
> new Promise((resolve) => {
>   console.log(2);
>   resolve(3);
> }).then((v) => console.log(v));
> console.log(4);
> ```
> **2, 4, 3, 1.** Executor chạy đồng bộ; `then` là microtask; `setTimeout` là task.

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
> **script start, a1 start, a2, executor, script end, a1 end, then1, then2, timeout.** `await` đưa `a1 end` vào queue trước `then1`, vì `await` được gọi trước khi `.then` được đăng ký.

> [!question]- Bài 3
> ```js
> for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));
> for (let j = 0; j < 3; j++) setTimeout(() => console.log(j));
> ```
> **3, 3, 3, 0, 1, 2.** `var` chỉ có một biến chung; `let` tạo biến mới cho mỗi vòng lặp, nên mỗi callback giữ một giá trị.

> [!question]- Bài 4
> ```js
> Promise.reject(new Error('x'))
>   .then(() => console.log('A'))
>   .catch(() => console.log('B'))
>   .then(() => console.log('C'))
>   .finally(() => console.log('D'));
> ```
> **B, C, D.** `then` bị bỏ qua khi rejected; `catch` trả về giá trị, nên chuỗi quay lại fulfilled.

## Tham khảo

- [HTML Standard: event loop processing model](https://html.spec.whatwg.org/multipage/webappapis.html#event-loop-processing-model)
- [ECMAScript: Jobs and job queues](https://tc39.es/ecma262/#sec-jobs)
- [Node.js: The event loop, timers, and process.nextTick()](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)

---

- Trước đó: [Callback và Promise](19-callbacks-promises.md)
- Tiếp theo: [async/await và concurrency](21-async-await-concurrency.md)
