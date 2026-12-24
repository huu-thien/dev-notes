---
title: "Callback error-first và EventEmitter"
status: done
---

# Callback error-first và EventEmitter

> [!summary] Tóm tắt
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

**Callback** là function truyền vào function khác để được gọi lại khi việc bất đồng bộ xong.

Vì sao lỗi không `throw` như bình thường: lúc callback chạy, function khởi tạo việc đó đã return từ lâu, `try/catch` bao quanh lời gọi ban đầu không còn trên call stack. Lỗi chỉ còn cách đi vào callback dưới dạng **giá trị**, và Node chốt vị trí đầu tiên để không ai quên nó.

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

`throw` bên trong callback của `setTimeout` hay của I/O sẽ thành `uncaughtException` và làm process thoát.

Chuyển sang promise bằng `util.promisify`, hoặc dùng sẵn `node:fs/promises`, `node:timers/promises`, `node:dns/promises`, `node:stream/promises`:

```js
// promisify.mjs
import { promisify } from 'node:util';

function double(n, cb) { setImmediate(() => cb(null, n * 2)); }
const doubleAsync = promisify(double);
console.log(await doubleAsync(21)); // 42
```

`promisify` chỉ đúng khi function theo đúng quy ước: callback là tham số **cuối**, dạng `(err, value)`, gọi **một lần**. Callback gọi nhiều lần thì chỉ lần đầu có tác dụng; method cần `this` phải `bind` trước khi promisify.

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

"Zalgo" cụ thể là thế này: function đọc cache trả ngay khi có, đọc đĩa khi chưa có.

```js
// ❌ lần đầu callback chạy SAU dòng kế tiếp, lần sau chạy TRƯỚC
function load(key, cb) {
  if (cache.has(key)) return cb(null, cache.get(key));
  fs.readFile(key, cb);
}

// ✅ nhánh cache cũng hoãn
function load(key, cb) {
  if (cache.has(key)) return queueMicrotask(() => cb(null, cache.get(key)));
  fs.readFile(key, cb);
}
```

Bug kiểu này chỉ xuất hiện khi cache đã ấm, nên test lần đầu luôn qua. Nó còn làm recursion trên nhánh đồng bộ tràn stack.

## 3. EventEmitter

Callback hợp với "một việc, một kết quả". Nhiều nguồn trong Node phát **nhiều lần, nhiều loại** (server có kết nối mới, stream có chunk mới, lỗi, đóng) và có thể nhiều nơi cùng quan tâm: đó là việc của `EventEmitter`.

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

Bên trong chỉ là một map từ tên sự kiện sang mảng function. `emit` duyệt mảng và **gọi trực tiếp từng cái**, không queue, không event loop.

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

Ba hệ quả của việc gọi đồng bộ:

- Listener chậm làm `emit` chậm và chặn mọi thứ.
- Một listener `throw` thì các listener **sau nó không chạy**, lỗi bay ra khỏi `emit` tới nơi gọi.
- `emit` làm việc trên **bản chụp** danh sách listener: thêm hay gỡ trong lúc đang phát chỉ có hiệu lực từ lần sau.

```js
// snapshot.mjs
import { EventEmitter } from 'node:events';
const e = new EventEmitter();
const b = () => console.log('  B');
e.on('x', () => { console.log('  A'); e.off('x', b); e.on('x', () => console.log('  C')); });
e.on('x', b);
console.log('emit 1'); e.emit('x');   // A, B   (B đã bị gỡ nhưng vẫn chạy lượt này)
console.log('emit 2'); e.emit('x');   // A, C
```

| Phương thức | Tác dụng |
|---|---|
| `on` / `addListener` | Đăng ký listener |
| `once` | Chạy một lần rồi tự gỡ |
| `off` / `removeListener` | Gỡ, phải truyền **đúng reference của function** |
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

`'error'` được đối xử đặc biệt: không có listener thì `emit` **ném** chính lỗi đó. Lý do thiết kế là không cho lỗi của socket hay file biến mất trong im lặng.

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

`try/catch` ở trên bắt được chỉ vì `emit` được gọi ngay trong `try`. Trong thực tế, socket hay stream phát `'error'` từ callback I/O, không có `try` nào của bạn trên stack, nên thành `uncaughtException`. Mọi server, socket, stream sống lâu cần `on('error', …)` (hoặc dùng [`pipeline`](09-streams.md#5-pipe-và-pipeline)).

Listener `async` bị reject thì emitter không biết (nó bỏ qua giá trị trả về), rejection thành `unhandledRejection`, mặc định làm process thoát. Bật `captureRejections` để chuyển nó về `'error'`:

```js
// capture.mjs
import { EventEmitter } from 'node:events';
const e = new EventEmitter({ captureRejections: true });
e.on('job', async () => { throw new Error('job lỗi'); });
e.on('error', (err) => console.log('bắt được:', err.message)); // bắt được: job lỗi
e.emit('job');
```

`emit` cũng **không đợi** listener async: nó return ngay ở `await` đầu tiên của listener.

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

`once` tự reject nếu emitter phát `'error'` trong lúc chờ. Phải đăng ký **trước** khi sự kiện phát, nếu không sẽ chờ mãi. Cái bẫy tinh vi hơn là hai `await once` nối tiếp:

```js
// lost.mjs
import { EventEmitter, once } from 'node:events';
const f = new EventEmitter();
process.nextTick(() => { f.emit('ready'); f.emit('data', 1); });   // hai emit liền nhau

await once(f, 'ready');
const r = await Promise.race([
  once(f, 'data').then(() => 'nhận data'),
  new Promise((done) => setTimeout(done, 20, 'mất data')),
]);
console.log(r); // mất data
```

`emit('ready')` chỉ **resolve** Promise; phần sau `await` chạy ở microtask, tức là sau khi `emit('data')` đã phát xong mà chưa ai nghe. Sửa: tạo cả hai Promise trước rồi mới `await`. `on()` thì không mất vì nó đăng ký một lần và giữ sự kiện trong queue, nhưng nguồn nhanh hơn vòng lặp thì queue đó phình (không có backpressure như stream).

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

Huỷ trong JavaScript là **hợp tác**: `abort()` chỉ phát tín hiệu, API nhận `signal` phải tự dọn. Signal đã abort rồi thì listener đăng ký sau không được gọi, nên kiểm tra `signal.aborted` trước.

**AsyncLocalStorage** (`node:async_hooks`, stable) giữ context xuyên suốt chuỗi bất đồng bộ, ví dụ request id cho log mà không phải truyền tham số:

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

Một biến toàn cục `currentReqId` sẽ bị r2 ghi đè trước khi r1 log. ALS hoạt động được vì runtime gắn store vào mỗi Promise, timer, callback **lúc nó được tạo** và khôi phục lại khi chạy (từ Node 24 cài đặt mặc định dựa trên `AsyncContextFrame`). Với EventEmitter, vì `emit` là lời gọi trực tiếp, listener thấy context của nơi **emit**, không phải nơi đăng ký:

```js
// als-emit.mjs
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
const als = new AsyncLocalStorage();
const bus = new EventEmitter();
als.run('đăng ký', () => bus.on('x', () => console.log(als.getStore())));
als.run('emit', () => bus.emit('x'));   // emit
```

Xem thêm [Logging](../logging/01-logging.md).

## 7. Lỗi thường gặp

```js
// ❌ rò bộ nhớ: mỗi request thêm một listener vào object sống lâu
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

`bus` giữ function, function giữ closure chứa `res`: GC không dọn được cái nào. `MaxListenersExceededWarning` thường là dấu hiệu rò listener (chạy `node --trace-warnings` để biết chỗ đăng ký). Chỉ tăng `setMaxListeners` khi chắc chắn số listener là hợp lệ.

```js
// ❌ off không có tác dụng: hai function khác nhau
e.on('x', () => handle());
e.off('x', () => handle());
```

`EventEmitter` chỉ sống trong **một process** và không lưu sự kiện: process chết là mất, nhiều instance cần message broker (Redis, Kafka, RabbitMQ).

## 8. Câu hỏi phỏng vấn

> [!question]- `emit` chạy đồng bộ hay bất đồng bộ?
> Đồng bộ, lần lượt theo thứ tự đăng ký. Một listener ném lỗi thì các listener sau không chạy.

> [!question]- Vì sao phải nghe sự kiện `error`?
> Không có listener thì `emit('error')` ném lỗi, thành `uncaughtException` và process thoát.

> [!question]- Callback hell giải quyết thế nào?
> `async/await` với API promise, `util.promisify` cho API cũ, tách function có tên.

## Tham khảo

- [Node.js: Events](https://nodejs.org/api/events.html)
- [Node.js: AsyncLocalStorage](https://nodejs.org/api/async_context.html)
- [util.promisify](https://nodejs.org/api/util.html#utilpromisifyoriginal)

---

- Trước đó: [fs và path](06-fs-path.md)
- Tiếp theo: [Buffer](08-buffer.md)
