---
title: "Stateless và scaling"
status: done
---

# Stateless và scaling

> [!summary] Tóm tắt 30 giây
> - **Scale up**: máy to hơn. **Scale out**: thêm máy, cần app **stateless**.
> - Stateless: instance nào xử lý request cũng được vì state nằm ở database, Redis, object storage.
> - **Load balancer** chia tải và loại instance lỗi qua **health check**.
> - Deploy không rớt request cần **graceful shutdown**.
> - Database thường là nút cổ chai cuối cùng.

## Mục lục

- [1. Scale up và scale out](#1-scale-up-và-scale-out)
- [2. Stateless](#2-stateless)
- [3. Load balancing](#3-load-balancing)
- [4. Health check và graceful shutdown](#4-health-check-và-graceful-shutdown)
- [5. Scale database](#5-scale-database)
- [6. Đo trước khi scale](#6-đo-trước-khi-scale)
- [7. Việc nặng CPU và nhiều core](#7-việc-nặng-cpu-và-nhiều-core)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Scale up và scale out

| | Vertical (scale up) | Horizontal (scale out) |
|---|---|---|
| Cách làm | Thêm CPU, RAM | Thêm instance |
| Ưu | Không đổi code | Gần như không trần, chịu lỗi tốt |
| Nhược | Có trần, một điểm chết | Cần stateless, vận hành phức tạp hơn |

Một process Node.js chạy JavaScript trên một thread: dùng nhiều core bằng nhiều process/container (hoặc `node:cluster`), việc CPU nặng đưa sang `worker_threads` hay worker riêng.

## 2. Stateless

| State | ❌ Trong process | ✅ Bên ngoài |
|---|---|---|
| Session | `Map` trong bộ nhớ | Redis, database, hoặc token ký |
| File upload | Đĩa local | Object storage |
| Cache | `Map` riêng từng instance | Redis (cache local chấp nhận lệch thì được) |
| Cron | `setInterval` trong app | Scheduler chạy một lần, hoặc lock phân tán |
| WebSocket | Danh sách kết nối local | Thêm pub/sub |

```ts
// run: stateful.ts
function createInstance(sessions = new Map<string, string>()) {
  return {
    login: (sid: string, user: string) => void sessions.set(sid, user),
    whoami: (sid: string) => sessions.get(sid) ?? '401',
  };
}

const a = createInstance();
const b = createInstance();
a.login('s1', 'an');
console.log(b.whoami('s1')); // 401

const shared = new Map<string, string>(); // đóng vai Redis
const c = createInstance(shared);
const d = createInstance(shared);
c.login('s1', 'an');
console.log(d.whoami('s1')); // an
```

## 3. Load balancing

```mermaid
flowchart LR
    C["Client"] --> LB["Load balancer"]
    LB --> A["App 1"]
    LB --> B["App 2"]
    LB -. "health check fail: loại ra" .-> X["App 3"]
```

| Thuật toán | Cách chọn |
|---|---|
| Round robin | Lần lượt |
| Least connections | Instance ít kết nối nhất |
| Random two choices | Chọn ngẫu nhiên 2, lấy cái ít tải hơn |
| Hash (IP, key) | Cùng key vào cùng instance; consistent hashing giảm xáo trộn khi thêm bớt |

- **L4** (TCP/UDP): nhanh, không hiểu HTTP. **L7**: route theo path, header, chia theo từng request (cần cho HTTP/2, gRPC).
- **Sticky session** che được app stateful nhưng chia tải lệch, instance chết là mất phiên.

## 4. Health check và graceful shutdown

| Probe | Câu hỏi | Fail thì |
|---|---|---|
| **Liveness** | Process còn sống không | Restart |
| **Readiness** | Nhận traffic được chưa | Ngừng gửi request |
| **Startup** | Khởi động xong chưa | Chưa chạy các probe khác |

Liveness **không** nên kiểm tra database: database chậm sẽ khiến mọi pod bị restart hàng loạt.

Khi nhận `SIGTERM`:

```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant A as App
    O->>A: SIGTERM
    A->>A: readiness = false
    A->>A: ngừng nhận kết nối mới
    A->>A: chờ request đang chạy xong
    A->>A: đóng DB pool, queue
    A-->>O: exit 0
    Note over O: quá thời hạn thì SIGKILL
```

```ts
// run: graceful.ts
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

const server = createServer(async (_req, res) => {
  await sleep(100);
  res.end('done');
});
server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

const inflight = fetch(url).then((r) => r.text());
await sleep(30);
const closed = new Promise<void>((r) => server.close(() => r())); // production: gọi trong process.on('SIGTERM')
console.log(await inflight); // done
await closed;
console.log('closed'); // closed
```

`server.close()` từ chối kết nối mới và đóng kết nối idle, chờ request đang chạy. Thêm hẹn giờ ép thoát để không treo. Trong NestJS:

```ts
app.enableShutdownHooks();
// provider implement OnApplicationShutdown để đóng tài nguyên
```

Readiness check dùng `@nestjs/terminus`. Chi tiết Docker/Kubernetes thuộc phần DevOps.

## 5. Scale database

Theo thứ tự nên thử:

1. Sửa query, thêm index, sửa N+1.
2. **Connection pool** hợp lý. Tổng kết nối = số instance × kích thước pool, không được vượt giới hạn database. Cần thì dùng pooler (PgBouncer).
3. Cache dữ liệu đọc nhiều.
4. Máy database lớn hơn.
5. **Read replica**: chia tải đọc, chấp nhận **replication lag** (vừa ghi xong đọc replica có thể thấy dữ liệu cũ; đọc từ primary cho trường hợp cần "read your writes").
6. **Partition**, rồi **sharding**: chia dữ liệu theo key, join và transaction xuyên shard rất khó.

## 6. Đo trước khi scale

- **Latency** theo percentile (p50, p95, p99), không chỉ trung bình.
- **Throughput** (RPS), **error rate**, **saturation** (CPU, bộ nhớ, event loop lag, pool chờ).
- **Little's law**: số request đang xử lý ≈ throughput × latency. 500 RPS × 0,2 giây = 100 request đồng thời.
- Autoscale theo chỉ số phản ánh tải thật (RPS, độ dài queue), không chỉ CPU.
- Load test (k6, autocannon) trước sự kiện lớn.

## 7. Việc nặng CPU và nhiều core

```ts
// run: workers.ts
import { Worker } from 'node:worker_threads';

const code = `
  const { parentPort, workerData } = require('node:worker_threads');
  let sum = 0;
  for (let i = 1; i <= workerData; i++) sum += i;
  parentPort.postMessage(sum);
`;
const run = (n: number) =>
  new Promise<number>((resolve, reject) => {
    const w = new Worker(code, { eval: true, workerData: n });
    w.once('message', resolve);
    w.once('error', reject);
  });

console.log((await Promise.all([run(100), run(1000)])).join()); // 5050,500500
```

Tạo worker tốn chi phí, production dùng **pool** (ví dụ `piscina`).

| Công cụ | Dùng khi |
|---|---|
| Nhiều container/process | Tăng số request phục vụ được |
| `node:cluster` | Chạy nhiều process trên một máy không có orchestrator |
| `worker_threads` | Một việc CPU nặng trong request hoặc job |
| Queue + worker riêng | Việc nặng không cần trả ngay |

## 8. Lỗi thường gặp

❌ Lưu upload vào `./uploads` rồi chạy nhiều instance.

❌ Cron trong app chạy N lần khi có N instance.

❌ Scale app gấp 10 làm database hết connection. ✅ Tính tổng pool.

❌ Không xử lý `SIGTERM`: mỗi lần deploy rớt request. Chạy `npm start` làm PID 1 trong container có thể không chuyển tiếp signal, nên chạy thẳng `node`.

❌ Biến toàn cục giữ user hiện tại trong server Node: request khác ghi đè. ✅ Truyền tham số hoặc `AsyncLocalStorage`.

## 9. Câu hỏi phỏng vấn

> [!question]- Stateless có nghĩa là app không có state
> Không. State vẫn có nhưng nằm ở kho dùng chung, instance không giữ gì mà request sau bắt buộc cần.

> [!question]- Traffic tăng 10 lần, bạn làm gì
> Đo tìm nút cổ chai. App: thêm instance. Đọc nhiều: cache, CDN, read replica. Ghi nhiều: queue làm phẳng đỉnh, partition. Bảo vệ hệ thống bằng rate limit và load shedding.

> [!question]- Deploy zero downtime cần gì
> Rolling/blue-green, readiness probe, graceful shutdown, và thay đổi schema tương thích ngược (expand rồi mới contract).

## Tham khảo

- [The Twelve-Factor App](https://12factor.net/)
- [Node.js server.close](https://nodejs.org/api/http.html#serverclosecallback)
- [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [NestJS Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events), [Terminus](https://docs.nestjs.com/recipes/terminus)

---

Bài trước: [MVC và layered architecture](./02-mvc-layered-architecture.md) · Bài sau: [Caching](./04-caching.md)
