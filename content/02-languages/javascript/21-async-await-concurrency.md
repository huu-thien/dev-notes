---
title: "async/await, concurrency và hủy tác vụ"
status: done
---

# async/await, concurrency và hủy tác vụ

> [!summary] Tóm tắt 30 giây
> - `async` làm hàm trả promise; `await` tạm dừng **hàm đó**, không chặn thread.
> - Việc độc lập thì khởi động trước rồi `await Promise.all`.
> - Hủy là **hợp tác**: `AbortController` phát tín hiệu, tác vụ phải tự nghe.
> - Concurrency (xen kẽ) khác parallelism (cùng lúc, cần Worker).

## Mục lục

- [1. async và await](#1-async-và-await)
- [2. Tuần tự và song song](#2-tuần-tự-và-song-song)
- [3. await trong vòng lặp](#3-await-trong-vòng-lặp)
- [4. Giới hạn concurrency](#4-giới-hạn-concurrency)
- [5. Hủy bằng AbortController](#5-hủy-bằng-abortcontroller)
- [6. Timeout và retry](#6-timeout-và-retry)
- [7. Race condition](#7-race-condition)
- [8. Worker: song song thật sự](#8-worker-song-song-thật-sự)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. async và await

```js
const doSomethingAsync = () => new Promise((r) => setTimeout(() => r('Kết quả đã sẵn sàng'), 10));

async function main() {
  console.log('trước');
  const result = await doSomethingAsync();
  console.log(result);
  return 'xong';
}
const p = main();
console.log('main trả', p);
p.then(console.log);
// in ra: trước | main trả Promise { <pending> } | Kết quả đã sẵn sàng | xong
```

- `await` chỉ dùng trong `async function` hoặc **top-level của ES module**.
- `await` nhận mọi giá trị; không phải promise thì được bọc bằng `Promise.resolve`, vẫn nhường một nhịp microtask.
- `return` giá trị làm promise fulfill, `throw` làm reject.

```js
async function f() {
  console.log('a');
  await 1;
  console.log('c');
}
f();
console.log('b');
// in ra: a | b | c
```

## 2. Tuần tự và song song

```js
const sleep = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

(async () => {
  let t = performance.now();
  await sleep(100);
  await sleep(100);
  console.log(performance.now() - t >= 190); // true

  t = performance.now();
  await Promise.all([sleep(100), sleep(100)]);
  console.log(performance.now() - t < 190); // true
})();
```

❌ Khởi động trước rồi `await` từng cái: nếu `b` reject trong lúc đang chờ `a`, đó là unhandled rejection.

```js
const a = getA();
const b = getB();
const x = await a;   // b có thể reject ở đây mà chưa ai nghe
const y = await b;
```

✅ `const [x, y] = await Promise.all([getA(), getB()]);`

## 3. await trong vòng lặp

```js
const work = async (id) => {
  await new Promise((r) => setTimeout(r, (4 - id) * 10));
  return id;
};

(async () => {
  for (const id of [1, 2, 3]) console.log('tuần tự', await work(id));
  console.log(await Promise.all([1, 2, 3].map(work)));
  [1, 2, 3].forEach(async (id) => console.log('forEach', await work(id)));
  console.log('forEach không chờ');
})();
// in ra: tuần tự 1 | tuần tự 2 | tuần tự 3 | [ 1, 2, 3 ] | forEach không chờ | forEach 3 | forEach 2 | forEach 1
```

| Mục tiêu | Cách viết |
|---|---|
| Lần lượt, phụ thuộc nhau | `for...of` + `await` |
| Cùng lúc, số lượng nhỏ | `Promise.all(map)` |
| Cùng lúc, số lượng lớn | Giới hạn concurrency |
| Không bao giờ | `forEach(async ...)` khi cần chờ |

## 4. Giới hạn concurrency

```js
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;            // an toàn: không có await giữa đọc và tăng
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

let running = 0, peak = 0;
mapLimit([1, 2, 3, 4, 5], 2, async (x) => {
  peak = Math.max(peak, ++running);
  await new Promise((r) => setTimeout(r, 10));
  running--;
  return x * 2;
}).then((r) => console.log(r, 'đỉnh', peak)); // [ 2, 4, 6, 8, 10 ] đỉnh 2
```

Trong dự án thật có thể dùng `p-limit`, `p-map`.

## 5. Hủy bằng AbortController

```mermaid
sequenceDiagram
    participant C as Caller
    participant S as AbortSignal
    participant T as Tác vụ
    C->>T: run({ signal })
    T->>S: addEventListener('abort')
    C->>S: controller.abort(reason)
    S-->>T: sự kiện abort
    T-->>C: promise reject
```

```js
function sleep(ms, { signal } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve('xong');
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const ac = new AbortController();
sleep(1000, { signal: ac.signal }).catch((e) => console.log(e.name)); // AbortError
ac.abort();
```

`fetch`, `addEventListener`, stream, `node:fs`, `node:timers/promises` đều nhận `signal`.

```js
// hủy request cũ khi người dùng gõ tiếp
let current;
async function search(q) {
  current?.abort();
  current = new AbortController();
  try {
    const res = await fetch(`/search?q=${encodeURIComponent(q)}`, { signal: current.signal });
    return await res.json();
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
  }
}
```

Hủy phía client **không** đảm bảo server ngừng xử lý hay hoàn tác side effect.

## 6. Timeout và retry

```js
const never = (signal) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

const keepAlive = setTimeout(() => {}, 200);
never(AbortSignal.timeout(20)).catch((e) => console.log(e.name)); // TimeoutError

const user = new AbortController();
const combined = AbortSignal.any([user.signal, AbortSignal.timeout(100)]);
never(combined).catch((e) => console.log(e)); // đóng tab
user.abort('đóng tab');
// in ra: đóng tab | TimeoutError
```

Retry với exponential backoff và jitter:

```js
async function retry(fn, { times = 3, base = 10 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (attempt >= times) throw e;
      const wait = base * 2 ** (attempt - 1) * (0.5 + Math.random() / 2);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
retry(async (n) => {
  if (n < 3) throw new Error('tạm lỗi');
  return `thành công ở lần ${n}`;
}).then(console.log); // thành công ở lần 3
```

Chỉ retry lỗi **tạm thời** và thao tác **idempotent**.

## 7. Race condition

Một thread vẫn có race vì dữ liệu đổi giữa hai `await`.

```js
let cached;
let calls = 0;
const load = async () => { calls++; await null; return 'data'; };

async function bad() { return cached ?? (cached = await load()); }

let pending;
function good() { return (pending ??= load()); }   // cache PROMISE, không cache kết quả

(async () => {
  await Promise.all([bad(), bad()]);
  console.log(calls); // 2
  calls = 0;
  await Promise.all([good(), good()]);
  console.log(calls); // 1
})();
```

Nhớ xóa `pending` khi promise reject, nếu không lỗi bị cache mãi. Kết quả đến **sai thứ tự** (request cũ về sau) giải quyết bằng abort hoặc đánh số phiên bản.

Mutex đơn giản bằng chuỗi promise:

```js
let tail = Promise.resolve();
const locked = (fn) => {
  const run = tail.then(fn);
  tail = run.catch(() => {});
  return run;
};
let balance = 100;
const withdraw = (x) => locked(async () => {
  if (balance < x) return false;
  await null;
  balance -= x;
  return true;
});
Promise.all([withdraw(80), withdraw(80)]).then((r) => console.log(r, balance)); // [ true, false ] 20
```

Khóa này chỉ có tác dụng trong **một process**; nhiều instance phải khóa ở database hoặc Redis.

## 8. Worker: song song thật sự

Việc tốn CPU chặn event loop dù viết bằng `async`.

| Công cụ | Môi trường | Giao tiếp |
|---|---|---|
| Web Worker | Browser | `postMessage` |
| `worker_threads` | Node | `postMessage`, `SharedArrayBuffer` |
| `cluster` / nhiều process | Node | IPC |

Dữ liệu gửi qua worker được **structured clone** (hoặc *transfer* đối với `ArrayBuffer`). Chia sẻ `SharedArrayBuffer` thì cần `Atomics` để đồng bộ.

## 9. Câu hỏi phỏng vấn

> [!question]- `await` có chặn thread không?
> Không. Nó tạm dừng hàm async và trả quyền cho event loop.

> [!question]- Làm sao hủy một promise?
> Không hủy được bản thân promise. Truyền `AbortSignal` cho tác vụ để nó dừng và reject.

> [!question]- Chạy 10.000 request thế nào?
> Giới hạn concurrency, retry có backoff, timeout từng request, gom kết quả bằng `allSettled`.

> [!question]- async/await so với then?
> Cùng cơ chế promise. `await` cho code tuần tự, `try/catch` và debug dễ hơn.

## Tham khảo

- [MDN: async function](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function)
- [MDN: AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController)
- [Node.js: Worker threads](https://nodejs.org/api/worker_threads.html)

---

- Trước đó: [Event loop](20-event-loop.md)
- Tiếp theo: [Module](22-modules.md)
