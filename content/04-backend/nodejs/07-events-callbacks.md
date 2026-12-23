---
title: "Callback error-first và EventEmitter"
status: done
---

# Callback error-first và EventEmitter

> [!summary] Tóm tắt 30 giây
> - Quy ước callback của Node: `(err, result) => {}`, lỗi là tham số **đầu tiên**.
> - `EventEmitter` là nền tảng của stream, server, process. `emit` gọi listener **đồng bộ**, theo thứ tự đăng ký.
> - Sự kiện `'error'` không có listener sẽ **ném lỗi** và làm sập process.
> - `events.once` và `events.on` nối EventEmitter với `async/await`.

Callback và Promise ở mức ngôn ngữ xem [Callback và Promise](../../02-languages/javascript/19-callbacks-promises.md).

## Mục lục

- [1. Callback error-first](#1-callback-error-first)
- [2. Vấn đề của callback](#2-vấn-đề-của-callback)
- [3. EventEmitter](#3-eventemitter)
- [4. Sự kiện error](#4-sự-kiện-error)
- [5. Kết hợp với async/await](#5-kết-hợp-với-asyncawait)
- [6. EventTarget, AbortSignal, AsyncLocalStorage](#6-eventtarget-abortsignal-asynclocalstorage)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Callback error-first

**Callback** là hàm truyền vào hàm khác để được gọi lại khi việc bất đồng bộ xong.

```js
// square.mjs
function calculateSquare(number, callback) {
  setTimeout(() => {
    if (typeof number !== 'number') {
      callback(new TypeError('Đối số phải là số'));
      return;                          // quên return là gọi callback hai lần
    }
    callback(null, number * number);
  }, 10);
}

const print = (err, result) => {
  if (err) return console.log('Lỗi:', err.message);
  console.log(result);
};

calculateSquare('2', print); // Lỗi: Đối số phải là số
calculateSquare(3, print);   // 9
```

Chuyển sang promise bằng `util.promisify`, hoặc dùng sẵn `node:fs/promises`, `node:timers/promises`, `node:dns/promises`, `node:stream/promises`:

```js
// promisify.mjs
import { promisify } from 'node:util';

function double(n, cb) { setImmediate(() => cb(null, n * 2)); }
const doubleAsync = promisify(double);
console.log(await doubleAsync(21)); // 42
```

## 2. Vấn đề của callback

| Vấn đề | Mô tả | Cách giải |
|---|---|---|
| **Callback hell** | Lồng nhiều tầng, khó đọc | `async/await` |
| **Xử lý lỗi lặp lại** | Mỗi tầng phải `if (err)`, `try/catch` bên ngoài không bắt được | Promise, một `try/catch` |
| **Inversion of control** | Giao callback cho thư viện, không kiểm soát được nó được gọi mấy lần, khi nào | Promise chỉ settle một lần |
| **Lúc đồng bộ lúc bất đồng bộ** ("Zalgo") | Thứ tự chạy khó đoán | Luôn gọi callback bất đồng bộ |

```js
// ❌ callback hell
doFirst((err, a) => {
  if (err) return handle(err);
  doSecond(a, (err, b) => {
    if (err) return handle(err);
    doThird(b, (err, c) => { /* ... */ });
  });
});

// ✅
try {
  const a = await doFirst();
  const b = await doSecond(a);
  const c = await doThird(b);
} catch (err) {
  handle(err);
}
```

## 3. EventEmitter

```js
// timer.mjs
import { EventEmitter } from 'node:events';

class Timer extends EventEmitter {
  start() {
    console.log('Timer started');
    setTimeout(() => this.emit('tick', 1), 10);
    setTimeout(() => this.emit('tick', 2), 20);
    setTimeout(() => this.emit('end', 'Timer end!'), 30);
  }
}

const timer = new Timer();
timer.on('tick', (n) => console.log(`Tick: ${n}`));
timer.once('end', (msg) => console.log(msg));
timer.start();
// Timer started
// Tick: 1
// Tick: 2
// Timer end!
```

`emit` **không** bất đồng bộ:

```js
// sync.mjs
import { EventEmitter } from 'node:events';
const e = new EventEmitter();
e.on('x', () => console.log('A'));
e.on('x', () => console.log('B'));
e.prependListener('x', () => console.log('đầu'));
console.log('trước');
console.log(e.emit('x'), e.emit('không-ai-nghe'));
console.log('sau');
// trước
// đầu
// A
// B
// true false
// sau
```

| Phương thức | Tác dụng |
|---|---|
| `on` / `addListener` | Đăng ký listener |
| `once` | Chạy một lần rồi tự gỡ |
| `off` / `removeListener` | Gỡ, phải truyền **đúng tham chiếu hàm** |
| `removeAllListeners([event])` | Gỡ hết |
| `emit(event, ...args)` | Phát, trả `true` nếu có listener |
| `listenerCount(event)` | Số listener |
| `prependListener` | Chèn lên đầu |
| `setMaxListeners(n)` | Ngưỡng cảnh báo, mặc định 10 |

Hai sự kiện nội bộ: `'newListener'` (phát **trước** khi thêm) và `'removeListener'` (phát sau khi gỡ).

```js
// meta.mjs
import { EventEmitter } from 'node:events';
const e = new EventEmitter();
e.on('newListener', (name) => { if (name !== 'removeListener') console.log('thêm', name); });
e.on('removeListener', (name) => console.log('gỡ', name));
const h = () => {};
e.on('data', h);                       // thêm data
console.log(e.listenerCount('data'));  // 1
e.off('data', h);                      // gỡ data
console.log(e.listenerCount('data'));  // 0
```

Với TypeScript, khai báo kiểu sự kiện qua generic (từ `@types/node`):

```ts
import { EventEmitter } from 'node:events';
type Events = { paid: [orderId: string, amount: number] };
const bus = new EventEmitter<Events>();
bus.on('paid', (id, amount) => {});   // id: string, amount: number
```

## 4. Sự kiện error

```js
// error-event.mjs
import { EventEmitter, errorMonitor } from 'node:events';

const e = new EventEmitter();
try {
  e.emit('error', new Error('không ai nghe'));
} catch (err) {
  console.log('ném:', err.message);          // ném: không ai nghe
}

e.on(errorMonitor, (err) => console.log('giám sát:', err.message)); // chỉ quan sát
e.on('error', (err) => console.log('xử lý:', err.message));
e.emit('error', new Error('boom'));
// giám sát: boom
// xử lý: boom
```

Listener `async` bị reject thì emitter không biết, trừ khi bật `captureRejections`:

```js
// capture.mjs
import { EventEmitter } from 'node:events';
const e = new EventEmitter({ captureRejections: true });
e.on('job', async () => { throw new Error('job lỗi'); });
e.on('error', (err) => console.log('bắt được:', err.message)); // bắt được: job lỗi
e.emit('job');
```

## 5. Kết hợp với async/await

```js
// await-events.mjs
import { EventEmitter, once, on } from 'node:events';

const e = new EventEmitter();
setTimeout(() => e.emit('ready', 'ok'), 10);
const [value] = await once(e, 'ready', { signal: AbortSignal.timeout(1000) });
console.log(value); // ok

let i = 0;
const t = setInterval(() => e.emit('msg', ++i), 5);
for await (const [n] of on(e, 'msg')) {
  console.log(n);
  if (n === 3) break;
}
clearInterval(t);
// 1
// 2
// 3
```

`once` tự reject nếu emitter phát `'error'` trong lúc chờ. Phải đăng ký **trước** khi sự kiện phát, nếu không sẽ chờ mãi.

## 6. EventTarget, AbortSignal, AsyncLocalStorage

Node cũng có `EventTarget` chuẩn web (`AbortSignal`, `WebSocket` dùng nó):

```js
// abort.mjs
import { setTimeout as sleep } from 'node:timers/promises';

const ac = new AbortController();
ac.signal.addEventListener('abort', () => console.log('nhận abort'), { once: true });
setTimeout(() => ac.abort(), 10);
try {
  await sleep(5000, null, { signal: ac.signal });
} catch (e) {
  console.log(e.name);
}
// nhận abort
// AbortError
```

**AsyncLocalStorage** (`node:async_hooks`, stable) giữ ngữ cảnh xuyên suốt chuỗi bất đồng bộ, ví dụ request id cho log mà không phải truyền tham số:

```js
// als.mjs
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const ctx = new AsyncLocalStorage();
const log = (msg) => console.log(`[${ctx.getStore()?.reqId}] ${msg}`);

async function handle(ms) { await sleep(ms); log('xong'); }

ctx.run({ reqId: 'r1' }, () => handle(30));
ctx.run({ reqId: 'r2' }, () => handle(5));
// [r2] xong
// [r1] xong
```

Xem thêm [Logging](../logging/01-logging.md).

## 7. Lỗi thường gặp

```js
// ❌ rò bộ nhớ: mỗi request thêm một listener vào đối tượng sống lâu
app.get('/x', (req, res) => {
  bus.on('update', (d) => res.write(d));
});

// ✅ gỡ khi response đóng
app.get('/x', (req, res) => {
  const onUpdate = (d) => res.write(d);
  bus.on('update', onUpdate);
  res.on('close', () => bus.off('update', onUpdate));
});
```

`MaxListenersExceededWarning` thường là dấu hiệu rò listener. Chỉ tăng `setMaxListeners` khi chắc chắn số listener là hợp lệ.

```js
// ❌ off không có tác dụng: hai hàm khác nhau
e.on('x', () => handle());
e.off('x', () => handle());
```

`EventEmitter` chỉ sống trong **một process**: nhiều instance cần message broker (Redis, Kafka, RabbitMQ).

## 8. Câu hỏi phỏng vấn

> [!question]- `emit` chạy đồng bộ hay bất đồng bộ?
> Đồng bộ, lần lượt theo thứ tự đăng ký.

> [!question]- Vì sao phải nghe sự kiện `error`?
> Không có listener thì `emit('error')` ném lỗi, thành `uncaughtException` và process thoát.

> [!question]- Callback hell giải quyết thế nào?
> `async/await` với API promise, `util.promisify` cho API cũ, tách hàm có tên.

## Tham khảo

- [Node.js: Events](https://nodejs.org/api/events.html)
- [Node.js: AsyncLocalStorage](https://nodejs.org/api/async_context.html)
- [util.promisify](https://nodejs.org/api/util.html#utilpromisifyoriginal)

---

- Trước đó: [fs và path](06-fs-path.md)
- Tiếp theo: [Buffer](08-buffer.md)
