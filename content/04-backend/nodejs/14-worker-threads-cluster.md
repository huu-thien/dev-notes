---
title: "worker_threads và cluster: tận dụng nhiều core"
status: done
---

# worker_threads và cluster: tận dụng nhiều core

> [!summary] Tóm tắt 30 giây
> - **worker_threads**: nhiều thread chạy JS trong một process, cho việc **tốn CPU**.
> - **cluster**: nhiều process cùng nghe một cổng, cho việc phục vụ **nhiều request** trên nhiều core.
> - Dữ liệu giữa thread được **copy** (structured clone), **transfer**, hoặc **chia sẻ** qua `SharedArrayBuffer` + `Atomics`.
> - Dùng **worker pool**, đừng tạo worker cho mỗi request. Trên container, thường scale bằng nhiều replica thay vì cluster.

## Mục lục

- [1. Chọn công cụ](#1-chọn-công-cụ)
- [2. worker_threads](#2-worker_threads)
- [3. Truyền và chia sẻ dữ liệu](#3-truyền-và-chia-sẻ-dữ-liệu)
- [4. Worker pool](#4-worker-pool)
- [5. cluster](#5-cluster)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Chọn công cụ

| | worker_threads | cluster | child_process |
|---|---|---|---|
| Đơn vị | Thread | Process | Process |
| Bộ nhớ | Heap riêng, chia sẻ được `SharedArrayBuffer` | Tách biệt | Tách biệt |
| Giao tiếp | `postMessage`, `MessagePort` | IPC | stdio, IPC |
| Crash | Lỗi JS chỉ chết worker, lỗi native hoặc hết RAM có thể kéo cả process | Chỉ chết một process | Chỉ chết process con |
| Dùng cho | Hash, nén, parse, ảnh | HTTP server nhiều core | Chương trình ngoài |

Worker **không** làm I/O nhanh hơn: I/O bất đồng bộ của Node đã đủ tốt.

## 2. worker_threads

```js
// cpu.mjs
import { Worker, isMainThread, parentPort, workerData, threadId } from 'node:worker_threads';
import { once } from 'node:events';

const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));

if (isMainThread) {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 10);
  const worker = new Worker(new URL(import.meta.url), { workerData: { n: 32 } });
  const [result] = await once(worker, 'message');   // tự reject nếu worker phát 'error'
  clearInterval(timer);
  console.log(result.value, result.thread > 0, ticks > 0); // 2178309 true true
} else {
  parentPort.postMessage({ value: fib(workerData.n), thread: threadId });
}
```

`ticks > 0` chứng tỏ main thread vẫn chạy timer trong lúc worker tính.

| Sự kiện của `Worker` | Ý nghĩa |
|---|---|
| `online` | Bắt đầu chạy code |
| `message` | Nhận dữ liệu |
| `error` | Exception không bắt trong worker |
| `exit` | Kết thúc, mã khác 0 là bất thường |

`resourceLimits: { maxOldGenerationSizeMb: 256 }` giới hạn heap của worker, `worker.terminate()` dừng nó.

## 3. Truyền và chia sẻ dữ liệu

```js
// transfer.mjs
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

const { port1, port2 } = new MessageChannel();
const copy = new Uint8Array([1, 2, 3]);
port1.postMessage(copy);
console.log(copy.byteLength, receiveMessageOnPort(port2).message.byteLength); // 3 3

const moved = new Uint8Array([1, 2, 3]);
port1.postMessage(moved, [moved.buffer]);              // transfer: không copy
console.log(moved.byteLength);                         // 0  (bên gửi mất quyền)
console.log(receiveMessageOnPort(port2).message.byteLength); // 3
port1.close();
```

| Cách | Chi phí | Ghi chú |
|---|---|---|
| Copy (mặc định) | Tỉ lệ kích thước | Structured clone: không gửi được function, class mất prototype |
| Transfer | Gần như 0 | `ArrayBuffer`, `MessagePort` |
| `SharedArrayBuffer` | 0 | Phải đồng bộ bằng `Atomics` |

```js
// shared.mjs
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { once } from 'node:events';

if (isMainThread) {
  const shared = new Int32Array(new SharedArrayBuffer(8));
  const workers = [1, 2, 3, 4].map(() => new Worker(new URL(import.meta.url), { workerData: shared }));
  await Promise.all(workers.map((w) => once(w, 'exit')));
  console.log(Atomics.load(shared, 0));       // 400000
  console.log(shared[1] <= 400000);           // true  (thường nhỏ hơn vì bị ghi đè)
} else {
  for (let i = 0; i < 100_000; i++) {
    Atomics.add(workerData, 0, 1);            // ✅ nguyên tử
    workerData[1]++;                          // ❌ race condition
  }
}
```

Cần khoá phức tạp hơn thì có Web Locks API: `navigator.locks` / `worker_threads.locks`.

## 4. Worker pool

Tạo worker tốn thời gian và vài MB RAM mỗi cái. Giữ sẵn số lượng cỡ `os.availableParallelism()` và xếp hàng công việc.

```js
// pool-worker.mjs
import { parentPort } from 'node:worker_threads';
parentPort?.on('message', (n) => parentPort.postMessage(n * n));
```

```js
// pool.mjs
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

class Pool {
  #idle = [];
  #queue = [];
  #all = [];
  constructor(file, size) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(file);
      this.#all.push(w);
      this.#idle.push(w);
    }
  }
  run(data) {
    return new Promise((resolve, reject) => {
      this.#queue.push({ data, resolve, reject });
      this.#next();
    });
  }
  #next() {
    if (!this.#idle.length || !this.#queue.length) return;
    const worker = this.#idle.pop();
    const { data, resolve, reject } = this.#queue.shift();
    const done = (fn, value) => {
      worker.off('message', onMessage).off('error', onError);
      fn(value);
    };
    const onMessage = (v) => { done(resolve, v); this.#idle.push(worker); this.#next(); };
    const onError = (e) => done(reject, e);   // worker chết, pool thật cần tạo worker thay thế
    worker.on('message', onMessage).on('error', onError);
    worker.postMessage(data);
  }
  destroy() { return Promise.all(this.#all.map((w) => w.terminate())); }
}

const pool = new Pool(new URL('./pool-worker.mjs', import.meta.url), Math.min(2, availableParallelism()));
console.log(await Promise.all([1, 2, 3, 4, 5].map((n) => pool.run(n)))); // [ 1, 4, 9, 16, 25 ]
await pool.destroy();
```

Production nên dùng thư viện đã xử lý sẵn các trường hợp biên như **piscina** (5.4).

## 5. cluster

Primary tạo nhiều worker **process**, tất cả cùng phục vụ một cổng. Trên các OS trừ Windows, mặc định primary nhận kết nối rồi chia **round-robin**, còn trên Windows việc chia do hệ điều hành quyết định.

```js
// cluster.mjs
import cluster from 'node:cluster';
import { createServer } from 'node:http';
import { once } from 'node:events';

const PORT = 38417;

if (cluster.isPrimary) {
  const workers = [cluster.fork(), cluster.fork()];
  await Promise.all(workers.map((w) => once(w, 'listening')));

  const pids = new Set();
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`http://localhost:${PORT}`, { headers: { connection: 'close' } });
    pids.add(await res.text());
  }
  console.log(pids.size >= 1 && pids.size <= 2); // true
  for (const w of workers) w.kill();
} else {
  createServer((req, res) => res.end(String(process.pid))).listen(PORT);
}
```

Tự khởi động lại worker chết (có giới hạn để tránh vòng lặp crash):

```js
cluster.on('exit', (worker, code, signal) => {
  if (!worker.exitedAfterDisconnect) cluster.fork();
});
```

| | cluster / PM2 | Nhiều container / replica |
|---|---|---|
| Hợp | Một máy ảo, bare metal | Kubernetes, ECS |
| Cô lập | Cùng máy | Tốt hơn |
| Giới hạn tài nguyên, health check | Tự lo | Orchestrator lo |

> [!warning] Process không chia sẻ bộ nhớ
> Session, cache, rate limit, WebSocket room trong RAM sẽ khác nhau giữa các worker. Đưa ra Redis, hoặc bật sticky session.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `new Worker` cho mỗi request | Pool |
| Số worker = số core của **máy chủ** trong container bị giới hạn CPU | Theo CPU được cấp (`availableParallelism()`), rồi đo |
| Gửi object khổng lồ qua lại | Transfer, hoặc để worker tự đọc file / database |
| Nghĩ rằng `cluster` tăng tốc một request | Nó tăng thông lượng, không giảm thời gian một phép tính |
| Không xử lý `error` và `exit` | Luôn xử lý, thay worker chết |

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng worker_threads, khi nào dùng cluster?
> Worker cho việc tính toán nặng tách khỏi event loop. Cluster cho việc chạy nhiều bản của server trên nhiều core.

> [!question]- Các worker giao tiếp thế nào?
> `postMessage` (structured clone hoặc transfer), `MessageChannel`, `BroadcastChannel`, `SharedArrayBuffer` + `Atomics`.

> [!question]- App chạy cluster thì đăng nhập lúc được lúc không, vì sao?
> Session lưu trong RAM của từng process. Chuyển sang store chung hoặc token stateless.

## Tham khảo

- [Node.js: Worker threads](https://nodejs.org/api/worker_threads.html)
- [Node.js: Cluster](https://nodejs.org/api/cluster.html)
- [piscina](https://github.com/piscinajs/piscina)

---

- Trước đó: [child_process](13-child-process.md)
- Tiếp theo: [Error handling và graceful shutdown](15-error-handling-shutdown.md)
