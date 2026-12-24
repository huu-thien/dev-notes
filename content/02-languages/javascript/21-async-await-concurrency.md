---
title: "async/await, concurrency và hủy tác vụ"
status: done
---

# async/await, concurrency và hủy tác vụ

> [!summary] Tóm tắt
> - `async` làm hàm luôn trả về Promise; `await` tạm dừng **chính hàm đó** và đăng ký phần còn lại làm microtask, không chặn thread.
> - Việc độc lập thì khởi động trước rồi `await Promise.all`; việc phụ thuộc nhau thì `await` tuần tự. Gắn `await` vào `forEach` là lỗi phổ biến nhất.
> - Hủy là **hợp tác**: `AbortController` phát sự kiện `abort`, tác vụ phải tự lắng nghe và dừng. Không có cách hủy một Promise đang chạy.
> - Concurrency (xen kẽ trên một thread) khác parallelism (chạy cùng lúc trên nhiều thread, cần Worker). Tác vụ CPU nặng không được giải bằng `async`.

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

Vấn đề ban đầu: một lệnh chờ I/O (mạng, đĩa) nếu viết đồng bộ sẽ đứng yên cả thread, UI đơ, server không nhận request khác. Callback giải quyết được nhưng lồng nhau khó đọc và khó xử lý lỗi. `async/await` cho phép viết như code tuần tự mà vẫn không chặn thread.

Cơ chế: khi gặp `await p`, engine lưu trạng thái frame của hàm (biến cục bộ, vị trí dừng), trả quyền về event loop, và đăng ký phần còn lại của hàm làm callback của `p`. Khi `p` settle, phần còn lại được đưa vào microtask queue và chạy sau khi code đồng bộ hiện tại kết thúc. Vì vậy thứ tự in ra không phải thứ tự viết.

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

`main()` trả về Promise ngay lập tức, nên dòng `main trả Promise { <pending> }` in trước khi `setTimeout` chạy. Khi `return 'xong'` chạy, Promise của `main` được fulfill với giá trị đó, và `p.then` nhận được.

- `await` chỉ hợp lệ trong `async function` hoặc ở top-level của ES module. Trong CommonJS hay script thường thì cú pháp lỗi.
- `await` nhận mọi giá trị. Nếu không phải Promise, engine vẫn bọc bằng `Promise.resolve` và vẫn nhường một lượt microtask. Đây là lý do `await` luôn làm phần sau chạy sau code đồng bộ.
- `return` giá trị làm Promise fulfill; `throw` làm Promise reject. Lỗi được bắt bằng `try/catch` quanh `await`.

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

Khi `f()` gặp `await 1`, nó dừng và trả quyền về. `console.log('b')` chạy, rồi microtask tiếp tục `f`. Nếu bạn nghĩ `await` "chặn" thì ví dụ này cho thấy điều ngược lại: phần còn lại của dòng đồng bộ vẫn chạy.

## 2. Tuần tự và song song

Hai việc độc lập (ví dụ tải profile và tải danh sách bạn bè) nếu `await` lần lượt sẽ tốn tổng thời gian của cả hai. Muốn chạy song song thì phải **khởi động cả hai trước**, rồi mới `await`. Promise bắt đầu công việc ngay lúc được tạo, không đợi `await`.

```js
const sleep = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

(async () => {
  let t = performance.now();
  await sleep(100);
  await sleep(100);
  console.log(performance.now() - t >= 190); // true: tổng khoảng 200 ms

  t = performance.now();
  await Promise.all([sleep(100), sleep(100)]);
  console.log(performance.now() - t < 190); // true: khoảng 100 ms
})();
```

Cẩn thận với mẫu sau:

```js
const a = getA();
const b = getB();
const x = await a;   // b có thể reject ở đây mà chưa ai nghe
const y = await b;
```

`getB()` đã bắt đầu và có thể reject khi `await a` vẫn đang chờ. Lúc đó Promise của `b` chưa có handler. Node coi đó là unhandled rejection; từ Node 15 mặc định process thoát với lỗi. Cách viết đúng là:

```js
const [x, y] = await Promise.all([getA(), getB()]);
```

`Promise.all` gắn handler cho cả hai ngay từ đầu. Khi một Promise reject, `all` reject ngay và lỗi được truyền ra ngoài. Nếu muốn chờ cả hai dù một cái lỗi, dùng `Promise.allSettled`.

## 3. await trong vòng lặp

`for...of` với `await` bên trong chạy **tuần tự**: vòng sau chỉ bắt đầu khi vòng trước xong. Điều này đúng khi các bước phụ thuộc nhau, ví dụ mỗi bước dùng kết quả của bước trước. Với các bước độc lập, `for` tuần tự làm chậm mà không có lợi gì.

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

`work(1)` chờ 30 ms, `work(3)` chờ 10 ms. Trong vòng `for`, tổng thời gian là 30 + 20 + 10 ms. Với `Promise.all(map)`, `map` gọi cả ba `work` ngay lập tức, tổng chỉ còn khoảng 30 ms.

`forEach` không chờ vì nó bỏ qua giá trị trả về của callback. Callback `async` trả về Promise, `forEach` không làm gì với Promise đó, nên vòng lặp kết thúc ngay và `forEach 3/2/1` in sau `forEach không chờ`. Lỗi trong các callback đó cũng không ai bắt được.

| Mục tiêu | Cách viết |
|---|---|
| Lần lượt, bước sau cần kết quả bước trước | `for...of` + `await` |
| Cùng lúc, số lượng nhỏ, cố định | `Promise.all(items.map(...))` |
| Cùng lúc, số lượng lớn | Giới hạn concurrency (mục 4) |
| Chờ hết, không quan tâm lỗi từng cái | `Promise.allSettled` |
| Không bao giờ dùng để chờ | `forEach(async ...)` |

## 4. Giới hạn concurrency

Gọi `Promise.all` với 10.000 phần tử sẽ mở 10.000 request cùng lúc. Server có thể quá tải, trình duyệt giới hạn số kết nối (thường khoảng 6 mỗi host với HTTP/1.1), và bộ nhớ tăng vì tất cả kết quả chờ đồng thời. Giải pháp là một **pool** cố định số worker, mỗi worker lấy việc tiếp theo khi xong việc hiện tại.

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

Có một chi tiết đáng chú ý: `const i = next++` an toàn vì JavaScript chạy một luồng và không có `await` giữa lúc đọc `next` và lúc tăng nó. Hai worker không thể cùng lấy một chỉ số. Nếu viết `const i = next; await something(); next = i + 1` thì hai worker có thể lấy trùng việc.

Hàm trên đủ cho nhiều trường hợp; dự án thật có thể dùng `p-limit` hoặc `p-map`. Điều cần nhớ là giới hạn này áp dụng trong một process. Nhiều instance server sẽ mỗi instance có pool riêng, nên tổng số request vẫn nhân lên.

## 5. Hủy bằng AbortController

Hủy không thể áp dụng trực tiếp lên một Promise: Promise không có API để dừng công việc bên trong nó. Vì vậy mô hình là hợp tác. Người gọi tạo `AbortController`, truyền `controller.signal` cho tác vụ. Tác vụ đăng ký listener `abort` trên signal. Khi gọi `controller.abort(reason)`, signal chuyển sang trạng thái aborted và phát sự kiện `abort` đồng bộ; listener dọn tài nguyên và reject Promise.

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

Ba việc làm trong ví dụ này. `throwIfAborted()` xử lý trường hợp signal đã bị hủy trước khi bắt đầu. `clearTimeout` ngăn timer đang chạy giữ process sống. `removeEventListener` trong nhánh thành công tránh listener thừa. Nếu bỏ bước dọn dẹp, mỗi lần gọi sẽ để lại một timer và một listener, và đó là một dạng memory leak.

`fetch`, `addEventListener`, stream, `node:fs` và `node:timers/promises` đều nhận `signal`, nên cùng một cơ chế dùng được xuyên suốt. Một mẫu thực tế là hủy request cũ khi người dùng gõ tiếp:

```js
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

Nếu không hủy, các request cũ vẫn chạy và có thể về sau request mới, khiến UI hiện kết quả của chuỗi gõ cũ. Hủy khi bắt đầu request mới loại bỏ điều đó. Lưu ý: hủy phía client chỉ ngắt kết nối và Promise; server có thể vẫn xử lý xong và vẫn ghi dữ liệu. Nếu thao tác có side effect (ví dụ trừ tiền), hủy phía client không hoàn tác được.

## 6. Timeout và retry

Timeout là một `signal` tự abort sau thời gian định trước. `AbortSignal.timeout(ms)` làm đúng việc đó, và khi hết giờ `reason` có `name` là `TimeoutError` (khác với `AbortError` khi hủy thủ công). `AbortSignal.any([...])` gom nhiều signal: signal kết quả abort khi bất kỳ signal nào abort, và `reason` là của signal đã kích hoạt.

```js
const never = (signal) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

const keepAlive = setTimeout(() => {}, 200);   // giữ process sống đủ lâu để thấy kết quả
never(AbortSignal.timeout(20)).catch((e) => console.log(e.name)); // TimeoutError

const user = new AbortController();
const combined = AbortSignal.any([user.signal, AbortSignal.timeout(100)]);
never(combined).catch((e) => console.log(e)); // đóng tab
user.abort('đóng tab');
// in ra: đóng tab | TimeoutError
```

`user.abort('đóng tab')` abort ngay lập tức nên `combined` mang lý do `'đóng tab'`; timer 100 ms không còn ảnh hưởng gì. Timer 20 ms của lệnh `never` đầu tiên vẫn chạy độc lập và báo `TimeoutError` sau đó.

Retry thường đi kèm **exponential backoff**: thời gian chờ tăng gấp đôi sau mỗi lần thất bại. **Jitter** (thêm một phần ngẫu nhiên) ngăn nhiều client cùng retry đúng một thời điểm, tức hiện tượng thundering herd khiến server bị đập lại liên tục.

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

Với `base = 10`, lần thất bại đầu chờ khoảng 5–10 ms, lần sau khoảng 10–20 ms. Hệ số `0.5 + random/2` giữ thời gian chờ trong khoảng nửa đến đủ `base * 2^(n-1)`. Ví dụ này không có giới hạn tổng thời gian; trong thực tế nên kết hợp với timeout để một lần retry không kéo dài vô hạn.

Chỉ retry lỗi **tạm thời** (timeout mạng, 503, 429) và thao tác **idempotent** (gọi hai lần cho kết quả như một lần). Retry một lệnh "tạo đơn hàng" không có idempotency key có thể tạo đơn trùng.

## 7. Race condition

Race condition không cần nhiều thread. Trong JavaScript, mỗi đoạn code đồng bộ là nguyên tử, nhưng giữa hai `await` thì trạng thái có thể đổi. Vấn đề điển hình là kiểm tra rồi mới làm, và hai lần gọi cùng lúc đều thấy "chưa có".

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

Trong `bad`, cả hai lời gọi đồng bộ đều chạy trước khi `load` kịp gán `cached`, nên mỗi lời gọi tự gọi `load`. `good` gán chính Promise vào `pending` ngay lần gọi đầu, nên lần gọi thứ hai nhận cùng Promise. Cache Promise, không cache giá trị, là chìa khóa.

Cần xóa `pending` khi Promise reject, nếu không lỗi sẽ bị cache mãi. Kết quả đến **sai thứ tự** (request cũ về sau request mới) thì xử lý bằng abort (mục 5) hoặc gắn số phiên bản và bỏ kết quả không khớp phiên bản hiện tại.

Khi cần loại trừ nhau (mutex), có thể xếp hàng các tác vụ bằng chuỗi Promise:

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

Mỗi tác vụ nối vào `tail`, nên chỉ một tác vụ chạy tại một thời điểm, và lần kiểm tra số dư đã thấy kết quả của lần trước. `tail = run.catch(() => {})` tách lỗi của một tác vụ khỏi chuỗi để tác vụ sau vẫn chạy. Khóa này chỉ có tác dụng trong **một process**. Khi có nhiều instance, hai instance có thể cùng trừ tiền; khi đó khóa phải nằm ở database (transaction, `SELECT ... FOR UPDATE`, hoặc optimistic lock với cột version) hoặc Redis (lock có TTL).

## 8. Worker: song song thật sự

`async` không làm việc tính toán nặng chạy song song. Một vòng lặp 2 giây CPU vẫn giữ event loop 2 giây, dù hàm được viết bằng `async`. Muốn dùng nhiều lõi, cần đưa việc đó sang thread khác (Worker) hoặc process khác.

| Công cụ | Môi trường | Giao tiếp |
|---|---|---|
| Web Worker | Browser | `postMessage` |
| `worker_threads` | Node | `postMessage`, `SharedArrayBuffer` |
| `cluster` / nhiều process | Node | IPC |

Dữ liệu gửi qua `postMessage` được **structured clone**: engine sao chép object (không chia sẻ tham chiếu), nên thay đổi bên này không ảnh hưởng bên kia. Chi phí clone tăng theo kích thước dữ liệu. Với `ArrayBuffer`, có thể **transfer** quyền sở hữu: bộ nhớ chuyển sang worker, bên gửi không còn dùng được, và không có chi phí sao chép. Nếu cần chia sẻ thật sự, `SharedArrayBuffer` cho cả hai bên cùng đọc ghi một vùng nhớ, và khi đó phải dùng `Atomics` để tránh đọc ghi chồng chéo.

Worker không miễn phí. Mỗi worker có heap và event loop riêng, tốn bộ nhớ và thời gian khởi động. Chỉ dùng khi tác vụ CPU đủ lớn so với chi phí gửi dữ liệu.

## 9. Câu hỏi phỏng vấn

> [!question]- `await` có chặn thread không?
> Không. `await` lưu trạng thái hàm, trả quyền cho event loop, và phần sau được chạy như microtask khi Promise settle. Nhưng nếu đoạn code đồng bộ trước `await` tốn CPU thì vẫn chặn, vì `await` không làm code đó nhanh hơn.

> [!question]- Làm sao hủy một Promise?
> Không hủy được bản thân Promise. Truyền `AbortSignal` cho tác vụ; tác vụ phải lắng nghe `abort`, dọn tài nguyên và reject. Hủy phía client không đảm bảo server dừng hay hoàn tác side effect.

> [!question]- Chạy 10.000 request thế nào?
> Giới hạn concurrency bằng pool worker, timeout từng request bằng `AbortSignal.timeout`, retry có exponential backoff và jitter cho lỗi tạm thời, gom kết quả bằng `allSettled` để một lỗi không hủy cả lô. Nếu nhiều instance, tổng tải vẫn cộng dồn; cần giới hạn ở tầng gateway hoặc queue.

> [!question]- async/await khác `then` ở điểm nào?
> Cùng cơ chế Promise và cùng thứ tự microtask. `await` cho code đọc như tuần tự, `try/catch` bắt lỗi của cả chuỗi, và stack trace dễ đọc hơn khi debug.

> [!question]- Vì sao `forEach(async ...)` là lỗi?
> `forEach` không dùng giá trị trả về của callback, nên không chờ Promise. Lỗi trong callback thành unhandled rejection. Dùng `for...of` cho tuần tự, `Promise.all(map)` cho song song.

## Tham khảo

- [MDN: async function](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function)
- [MDN: AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController)
- [MDN: AbortSignal.any](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static)
- [Node.js: Worker threads](https://nodejs.org/api/worker_threads.html)

---

- Trước đó: [Event loop](20-event-loop.md)
- Tiếp theo: [Module](22-modules.md)
