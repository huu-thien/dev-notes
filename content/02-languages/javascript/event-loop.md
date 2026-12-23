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

## 1. Các thành phần

| Thành phần | Thuộc về | Vai trò |
|---|---|---|
| **Call stack** | JS engine (V8, SpiderMonkey…) | Chứa các hàm đang chạy, vào sau ra trước (LIFO) |
| **Heap** | JS engine | Nơi cấp phát object, closure |
| **Web APIs** / **libuv** | Browser / Node.js | Đếm giờ, đọc file, chờ network |
| **Microtask queue** | Engine và môi trường | `then`/`catch`/`finally`, phần sau `await`, `queueMicrotask`, `MutationObserver` |
| **Task (macrotask) queue** | Môi trường | `setTimeout`, `setInterval`, I/O, sự kiện UI |

> [!note]
> V8 là **JavaScript engine**, không phải runtime. Node.js là runtime, gồm V8 + libuv + các API của Node.

```mermaid
flowchart LR
    S["Call stack"] -- "gọi API bất đồng bộ" --> A["Web APIs / libuv"]
    A -- "xong việc" --> T["Task queue"]
    S -- "promise được resolve" --> M["Microtask queue"]
    M -- "stack rỗng: chạy HẾT" --> S
    T -- "microtask rỗng: lấy MỘT task" --> S
```

## 2. Thuật toán của một vòng lặp

1. Chạy task hiện tại đến khi call stack rỗng (đoạn script đầu tiên cũng là một task).
2. Chạy **toàn bộ** microtask queue, kể cả microtask mới sinh ra trong lúc chạy.
3. (Browser) Render nếu đến lượt vẽ khung hình; `requestAnimationFrame` chạy ngay trước khi vẽ.
4. Lấy task tiếp theo và quay lại bước 1.

## 3. Mô phỏng từng bước

Bấm **Bước tiếp** để xem từng dòng đi qua stack và queue.

```demo
event-loop
```

## 4. `async` / `await` thực chất là gì

`await` tạm dừng hàm `async`, trả quyền điều khiển về nơi gọi. Phần code phía sau chạy trong một **microtask** khi promise đã xong.

```js
async function run() {
  console.log('A');        // đồng bộ
  await null;
  console.log('C');        // microtask
}

run();
console.log('B');
// A B C
```

## 5. Event loop trong Node.js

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

**Giữa mỗi callback**, Node chạy hết `process.nextTick` queue rồi đến microtask queue (từ Node 11).

```js
// CommonJS (.cjs)
setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');

// sync, nextTick, promise, rồi timeout và immediate (thứ tự 2 dòng cuối KHÔNG cố định)
```

> [!warning] Hai chỗ hay sai
> - `setTimeout(fn, 0)` so với `setImmediate(fn)` ở module chính: **không đảm bảo** thứ tự. Bên trong một callback I/O thì `setImmediate` **luôn chạy trước**.
> - Trong **ES module** (`.mjs`), code top-level được chạy từ trong một microtask, nên `promise` in ra **trước** `nextTick`.

### Thread pool: cái gì dùng, cái gì không

| Dùng thread pool của libuv (mặc định 4 thread) | Không dùng thread pool |
|---|---|
| `fs.*` (bản async) | TCP, HTTP, UDP (dùng epoll / kqueue / IOCP) |
| `dns.lookup` | `dns.resolve*` |
| `crypto.pbkdf2`, `scrypt`, `randomBytes` (async) | Timer |
| `zlib` (async) | Query qua driver thuần JS như `pg`, `mysql2` (chỉ là network) |

Tăng kích thước pool bằng biến môi trường `UV_THREADPOOL_SIZE` (tối đa 1024).

## 6. Lỗi thường gặp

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
import { Worker } from 'node:worker_threads';

app.get('/report', (req, res) => {
  const worker = new Worker(new URL('./report.worker.js', import.meta.url));
  worker.once('message', (total) => res.json({ total }));
  worker.once('error', () => res.status(500).end());
});
```

### Microtask làm đói macrotask

```js
// ❌ Timer không bao giờ được chạy vì microtask queue không bao giờ rỗng
function loop() {
  Promise.resolve().then(loop);
}
loop();
setTimeout(() => console.log('không bao giờ in'), 0);
```

### `await` tuần tự khi có thể song song

```js
// ❌ tổng thời gian = a + b
const user = await getUser(id);
const orders = await getOrders(id);

// ✅ tổng thời gian ≈ max(a, b)
const [user2, orders2] = await Promise.all([getUser(id), getOrders(id)]);
```

## 7. Câu hỏi phỏng vấn

> [!question]- JavaScript đơn luồng, sao Node.js phục vụ được nhiều request cùng lúc?
> Vì phần lớn thời gian của một request là **chờ I/O**. Việc chờ được giao cho hệ điều hành hoặc thread pool, thread chính rảnh để xử lý request khác. Với việc tốn CPU, lợi thế này không còn: cần worker thread, cluster hoặc tách service.

> [!question]- `setTimeout(fn, 0)` có chạy ngay không?
> Không. `fn` chỉ chạy sau khi code đồng bộ và toàn bộ microtask đã xong. Delay là **thời gian chờ tối thiểu**, không phải thời điểm chính xác. Node đổi `0` thành `1` ms; browser ép tối thiểu 4 ms khi timer lồng nhau quá 5 cấp.

> [!question]- Thứ tự in của đoạn code sau?
> ```js
> setTimeout(() => console.log(1));
> new Promise((resolve) => {
>   console.log(2);
>   resolve(3);
> }).then((v) => console.log(v));
> console.log(4);
> ```
> **2, 4, 3, 1.** Hàm truyền vào `new Promise` chạy đồng bộ; `then` là microtask; `setTimeout` là macrotask.

## Tham khảo

- [HTML Standard: event loop processing model](https://html.spec.whatwg.org/multipage/webappapis.html#event-loop-processing-model)
- [Node.js: The event loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [libuv: design overview](https://docs.libuv.org/en/v1.x/design.html)
