---
title: "worker_threads và cluster: tận dụng nhiều core"
status: done
---

# worker_threads và cluster: tận dụng nhiều core

> [!summary] Tóm tắt
> - **worker_threads**: nhiều thread chạy JS trong một process, cho việc **tốn CPU**.
> - **cluster**: nhiều process cùng nghe một cổng, cho việc phục vụ **nhiều request** trên nhiều core.
> - Dữ liệu giữa thread được **copy** (structured clone), **transfer**, hoặc **chia sẻ** qua `SharedArrayBuffer` + `Atomics`.
> - Dùng **worker pool** có queue giới hạn, đừng tạo worker cho mỗi request. Trên container, thường scale bằng nhiều replica thay vì cluster.

## Mục lục

- [1. Chọn công cụ](#1-chọn-công-cụ)
- [2. worker_threads](#2-worker_threads)
- [3. Truyền và chia sẻ dữ liệu](#3-truyền-và-chia-sẻ-dữ-liệu)
- [4. Worker pool](#4-worker-pool)
- [5. cluster](#5-cluster)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Chọn công cụ

JavaScript của một Node process chạy trên một thread. Một hàm tính 200 ms chiếm thread đó 200 ms: trong thời gian ấy không callback nào khác chạy được, kể cả health check, dù máy còn 15 core rảnh. Có hai hướng giải quyết khác nhau, nhắm vào hai vấn đề khác nhau.

| | worker_threads | cluster | child_process |
|---|---|---|---|
| Đơn vị | Thread | Process | Process |
| Bộ nhớ | Heap riêng, chia sẻ được `SharedArrayBuffer` | Tách biệt | Tách biệt |
| Giao tiếp | `postMessage`, `MessagePort` | IPC | stdio, IPC |
| Crash | Lỗi JS chỉ chết worker, lỗi native hoặc hết RAM có thể kéo cả process | Chỉ chết một process | Chỉ chết process con |
| Dùng cho | Hash, nén, parse, ảnh | HTTP server nhiều core | Chương trình ngoài |

Mỗi worker thread có **V8 isolate, heap và event loop riêng**, nên không có biến JavaScript nào dùng chung giữa các thread (trừ `SharedArrayBuffer`). Cluster worker còn là process riêng hoàn toàn. Đo thử trên một máy Windows với Node 26.15: thêm một worker rỗng tốn khoảng 10 ms và 8 MB, `fork` một Node process tốn khoảng 300 ms và 55 MB. Con số phụ thuộc máy, nhưng chênh lệch bậc độ lớn thì ổn định.

Worker **không** làm I/O nhanh hơn: I/O bất đồng bộ của Node vốn không chặn thread JavaScript.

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

`ticks > 0` chứng tỏ main thread vẫn chạy timer trong lúc worker tính. Gọi `fib(32)` ngay trên main thread thì `ticks` bằng 0.

| Event của `Worker` | Ý nghĩa |
|---|---|
| `online` | Bắt đầu chạy code |
| `message` | Nhận dữ liệu |
| `error` | Exception không bắt trong worker, worker sẽ dừng |
| `exit` | Kết thúc, mã khác 0 là bất thường |

`resourceLimits: { maxOldGenerationSizeMb: 256 }` giới hạn heap của worker: vượt thì worker bị dừng với `ERR_WORKER_OUT_OF_MEMORY`, main thread còn sống. Giới hạn này không tính `ArrayBuffer`. `worker.terminate()` dừng worker kể cả khi nó đang trong vòng lặp vô hạn, là thứ duy nhất làm được điều đó (promise timeout trên cùng thread thì không).

Lưu ý thread pool của libuv ([Event loop](02-event-loop.md)) là **của cả process**: worker gọi `fs` hay `crypto.scrypt` bất đồng bộ vẫn tranh nhau pool mặc định 4 thread đó.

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
| Copy (mặc định) | Tỉ lệ kích thước | Structured clone: không gửi được function (`DataCloneError`), instance của class mất prototype |
| Transfer | Gần như không phụ thuộc kích thước | `ArrayBuffer`, `MessagePort` |
| `SharedArrayBuffer` | Không copy | Phải đồng bộ bằng `Atomics` |

Chi phí copy có hai nửa: serialize chạy trên thread **gửi**, deserialize trên thread **nhận**. Gửi một object vài trăm MB sang worker để "tránh chặn main thread" thì chính bước serialize đã chặn main thread. Nên gửi đường dẫn file, id bản ghi, hoặc transfer `ArrayBuffer`.

Cẩn thận khi transfer `Buffer` nhỏ: Buffer từ `Buffer.from` hay `allocUnsafe` thường là một lát của pool dùng chung ([Buffer](08-buffer.md)), không nên transfer `buf.buffer` của nó. Tạo `Uint8Array` riêng trước.

```js
// shared.mjs
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { once } from 'node:events';

if (isMainThread) {
  const shared = new Int32Array(new SharedArrayBuffer(8));
  const workers = [1, 2, 3, 4].map(() => new Worker(new URL(import.meta.url), { workerData: shared }));
  await Promise.all(workers.map((w) => once(w, 'exit')));
  console.log(Atomics.load(shared, 0));       // 400000
  console.log(shared[1] <= 400000);           // true  (có thể nhỏ hơn vì lost update)
} else {
  for (let i = 0; i < 100_000; i++) {
    Atomics.add(workerData, 0, 1);            // ✅ atomic
    workerData[1]++;                          // ❌ race condition
  }
}
```

`workerData[1]++` là ba bước: đọc, cộng, ghi. Hai thread cùng đọc 10, cùng ghi 11, một lần cộng bị mất. `Atomics.add` làm cả ba bước như một thao tác không thể chen ngang. Cần critical section phức tạp hơn thì có Web Locks API: `navigator.locks` / `worker_threads.locks`.

## 4. Worker pool

Tạo worker tốn thời gian và RAM, và 500 request đồng thời không nên thành 500 thread tranh nhau 8 core. Pool giữ sẵn số worker cỡ `os.availableParallelism()`, mỗi worker làm một việc một lúc, phần còn lại chờ trong queue.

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
  constructor(file, size, maxQueue = 1000) {
    this.maxQueue = maxQueue;
    for (let i = 0; i < size; i++) {
      const w = new Worker(file);
      this.#all.push(w);
      this.#idle.push(w);
    }
  }
  run(data) {
    if (this.#queue.length >= this.maxQueue) return Promise.reject(new Error('pool quá tải'));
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

Vì sao có `maxQueue`: nếu request đến nhanh hơn tốc độ pool xử lý, queue dài ra không giới hạn, latency tăng dần và process chết vì hết RAM. Từ chối sớm (503) tốt hơn. Đoạn trên còn thiếu: thay worker chết, timeout cho từng task, `destroy` chưa reject các task đang chờ. Production nên dùng thư viện đã xử lý các trường hợp đó như **piscina** (5.4).

## 5. cluster

Primary tạo nhiều worker **process** (bằng `child_process.fork`), tất cả cùng phục vụ một cổng. Hai process bình thường không thể cùng `listen` một cổng; cluster làm được vì `listen()` trong worker thực chất là nhờ primary qua IPC.

```mermaid
flowchart LR
    C["client"] --> P["primary<br/>giữ listen socket"]
    P -- "handle của connection qua IPC" --> W1["worker 1"]
    P -- "handle của connection qua IPC" --> W2["worker 2"]
```

Trên các OS trừ Windows, mặc định (`SCHED_RR`) primary accept connection rồi chia **round-robin**. Trên Windows mặc định là `SCHED_NONE`: listen socket được chia cho worker và hệ điều hành quyết định, phân phối có thể lệch rõ rệt.

Đơn vị được chia là **connection**, không phải request. Client dùng keep-alive gửi 1000 request trên một connection thì cả 1000 vào cùng một worker. Load test ít connection có thể thấy một core 100% còn các core khác rảnh.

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

Tự khởi động lại worker chết:

```js
cluster.on('exit', (worker, code, signal) => {
  if (!worker.exitedAfterDisconnect) cluster.fork();
});
```

`exitedAfterDisconnect` phân biệt dừng chủ động với crash. Đoạn trên còn thiếu chặn vòng lặp: nếu worker crash ngay lúc khởi động (sai config), primary fork liên tục. Thêm delay tăng dần hoặc thoát primary sau N lần trong một khoảng thời gian.

Vì mỗi worker độc lập, cluster cho phép **restart không downtime** trên một máy: `disconnect()` từng worker (đóng server, chờ connection hiện có xong), fork worker mới, chờ `listening` rồi mới sang cái tiếp theo. `disconnect` không tự đóng connection của client, nên cần timeout rồi `kill()`. Chi tiết drain xem [Graceful shutdown](15-error-handling-shutdown.md#5-graceful-shutdown).

| | cluster / PM2 | Nhiều container / replica |
|---|---|---|
| Hợp | Một máy ảo, bare metal | Kubernetes, ECS |
| Isolation | Cùng máy, primary chết là mất hết | Tốt hơn |
| Giới hạn tài nguyên, health check | Tự lo | Orchestrator lo |

> [!warning] Process không chia sẻ bộ nhớ
> Session, cache, rate limit, WebSocket room trong RAM sẽ khác nhau giữa các worker. Đưa ra Redis, hoặc bật sticky session. Connection pool tới database cũng nhân theo số process: 8 worker × pool 10 là 80 connection, nhân tiếp số máy.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `new Worker` cho mỗi request | Pool |
| Số worker = số core của **máy host** trong container bị giới hạn CPU | Theo CPU được cấp (kiểm tra `availableParallelism()` trong chính container), rồi đo |
| Gửi object khổng lồ qua lại | Transfer, hoặc để worker tự đọc file / database |
| Đẩy việc I/O vào worker | Dùng API bất đồng bộ trên main thread |
| Nghĩ rằng `cluster` tăng tốc một request | Nó tăng throughput, không giảm thời gian một phép tính |
| Không xử lý `error` và `exit` | Luôn xử lý, thay worker chết |

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng worker_threads, khi nào dùng cluster?
> Worker cho việc tính toán nặng tách khỏi event loop. Cluster cho việc chạy nhiều bản của server trên nhiều core.

> [!question]- Các worker giao tiếp thế nào?
> `postMessage` (structured clone hoặc transfer), `MessageChannel`, `BroadcastChannel`, `SharedArrayBuffer` + `Atomics`.

> [!question]- Chuyển việc nặng sang worker mà main thread vẫn giật?
> Kiểm tra kích thước message: serialize và deserialize chạy đồng bộ trên thread gửi và nhận.

> [!question]- App chạy cluster thì đăng nhập lúc được lúc không, vì sao?
> Session lưu trong RAM của từng process. Chuyển sang store chung hoặc token stateless.

## Tham khảo

- [Node.js: Worker threads](https://nodejs.org/api/worker_threads.html)
- [Node.js: Cluster](https://nodejs.org/api/cluster.html)
- [piscina](https://github.com/piscinajs/piscina)

---

- Trước đó: [child_process](13-child-process.md)
- Tiếp theo: [Error handling và graceful shutdown](15-error-handling-shutdown.md)
