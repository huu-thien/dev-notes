---
title: "Stateless và scaling"
status: done
---

# Stateless và scaling

> [!summary] Tóm tắt
> - **Scale up**: máy to hơn. **Scale out**: thêm máy, cần app **stateless**.
> - Stateless: instance nào xử lý request cũng được vì state nằm ở database, Redis, object storage.
> - **Load balancer** chia tải và loại instance lỗi qua **health check**.
> - Deploy không rớt request cần **graceful shutdown**.
> - Thêm instance không tăng sức của database, thành phần thường nghẽn cuối cùng.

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
| Ưu | Không đổi code | Trần cao hơn nhiều, một instance chết vẫn còn instance khác |
| Nhược | Có trần, một điểm chết, đổi cỡ thường phải khởi động lại | Cần stateless, vận hành phức tạp hơn |

Scale up là lựa chọn đúng cho database trong giai đoạn đầu vì không phải sửa gì. App server thì nên scale out sớm: chạy ít nhất 2 instance để deploy và sự cố phần cứng không làm dừng dịch vụ.

Một process Node.js chạy JavaScript trên một thread: máy 8 core chạy một process thì phần lớn core ngồi không. Dùng nhiều process/container (hoặc `node:cluster`), việc CPU nặng đưa sang `worker_threads` hay worker riêng.

## 2. Stateless

**State** ở đây là dữ liệu mà request **sau** cần đến. Nếu nó chỉ nằm trong memory của instance đã xử lý request trước, load balancer chuyển request sau sang instance khác là mất.

| State | ❌ Trong process | ✅ Bên ngoài |
|---|---|---|
| Session | `Map` trong memory | Redis, database, hoặc token ký |
| File upload | Đĩa local | Object storage |
| Cache | `Map` riêng từng instance | Redis (cache local chấp nhận lệch thì được) |
| Cron | `setInterval` trong app | Scheduler chạy một lần, hoặc distributed lock |
| Rate limit | Counter trong memory | Counter ở Redis |
| WebSocket | Danh sách connection local | Thêm pub/sub |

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

Chuyển state ra ngoài không miễn phí: mỗi request thêm một network hop tới Redis, và Redis trở thành thành phần mà cả hệ thống phụ thuộc (cần replica, cần quyết định làm gì khi nó chết). **Token ký** (JWT) tránh được lookup vì state nằm trong token do client giữ, đổi lại khó thu hồi trước hạn, xem [JWT](../auth/04-jwt.md).

Rate limit cho thấy rõ cái bẫy: giới hạn 100 request/phút đếm trong memory, chạy 5 instance thì client thực ra được tới 500.

WebSocket là trường hợp connection **bắt buộc** nằm ở một instance. Muốn gửi tin cho user đang nối vào instance khác, instance hiện tại publish lên pub/sub, instance giữ connection nhận và đẩy xuống. Xem [WebSocket và SSE](../api-design/11-websocket-sse.md).

## 3. Load balancing

```mermaid
flowchart LR
    C["Client"] --> LB["Load balancer"]
    LB --> A["App 1"]
    LB --> B["App 2"]
    LB -. "health check fail: loại ra" .-> X["App 3"]
```

| Thuật toán | Cách chọn | Vấn đề |
|---|---|---|
| Round robin | Lần lượt | Request nặng nhẹ không đều thì có instance dồn việc |
| Least connections | Instance ít request đang mở nhất | Instance lỗi trả `500` rất nhanh lại "rảnh" nhất, hút traffic |
| Random two choices | Chọn ngẫu nhiên 2, lấy cái ít tải hơn | Gần tốt như least connections mà không cần biết toàn cục |
| Hash (IP, key) | Cùng key vào cùng instance | Key nóng làm lệch tải |

Vì sao hash cần **consistent hashing**: với `hash(key) % N`, thêm một instance (N từ 4 lên 5) làm khoảng 80% key đổi chỗ, mọi cache local mất tác dụng cùng lúc. Consistent hashing đặt node và key lên một vòng, key thuộc node kế tiếp theo chiều kim đồng hồ, thêm node chỉ lấy phần key từ các node liền kề (trung bình khoảng 1/N). **Virtual node** (mỗi máy nhiều điểm trên vòng) giúp phần chia đều hơn.

- **L4** (TCP/UDP) chuyển tiếp connection, không đọc HTTP, ít tốn tài nguyên. **L7** đọc được request nên route theo path, header, và chia **từng request**. Khác biệt này quan trọng với HTTP/2 và gRPC: nhiều request đi chung một connection lâu dài, L4 cân bằng connection nên toàn bộ request của một client dồn vào một instance, kể cả sau khi bạn thêm instance mới.
- **Sticky session** (gắn client vào một instance bằng cookie hoặc IP) che được app stateful nhưng tải lệch, instance chết hay deploy là mất session.

## 4. Health check và graceful shutdown

| Probe (Kubernetes) | Câu hỏi | Fail thì |
|---|---|---|
| **Liveness** | Process còn hoạt động không | Restart container |
| **Readiness** | Nhận traffic được chưa | Ngừng gửi request, không restart |
| **Startup** | Khởi động xong chưa | Hoãn hai probe kia; fail quá ngưỡng thì restart |

Liveness **không** nên kiểm tra database. Database chậm 10 giây → mọi pod fail liveness → tất cả restart cùng lúc → khi database hồi phục thì không còn pod nào sẵn sàng, và hàng loạt pod khởi động lại cùng mở connection, đè database lần nữa. Restart chỉ chữa được lỗi **nằm trong process** (deadlock, loop bị kẹt). Readiness kiểm tra dependency cũng phải cân nhắc: dependency chung hỏng thì mọi instance cùng bị rút ra, client nhận `503` cho cả những endpoint không cần dependency đó.

Khi deploy hay scale down, orchestrator gửi `SIGTERM`, chờ một thời hạn (Kubernetes mặc định `terminationGracePeriodSeconds: 30`), rồi `SIGKILL`.

```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant LB as Load balancer
    participant A as App
    O->>A: SIGTERM
    O->>LB: gỡ endpoint (chạy song song)
    Note over A,LB: vài giây LB vẫn còn gửi request mới
    A->>A: readiness = false, chờ vài giây
    A->>A: ngừng nhận connection mới
    A->>A: chờ request đang chạy xong
    A->>A: đóng worker, DB pool
    A-->>O: exit 0
    Note over O: quá thời hạn thì SIGKILL
```

Chỗ hay bị bỏ sót là dòng thứ hai: trong Kubernetes, việc gửi `SIGTERM` và việc gỡ pod khỏi danh sách endpoint diễn ra **song song**. App đóng cổng ngay lập tức thì những request vẫn đang được định tuyến tới sẽ bị từ chối. Vì vậy thường có một khoảng chờ ngắn (`preStop` sleep hoặc chờ trong app) trước khi đóng.

Thứ tự đóng tài nguyên đi ngược chiều phụ thuộc: ngừng nhận việc (HTTP, consumer), chờ việc đang làm, rồi mới đóng DB pool. Đóng pool trước thì request đang chạy lỗi.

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
const force = setTimeout(() => server.closeAllConnections(), 10_000); // quá hạn thì cắt

const late = await fetch(url).then(() => 'ok', () => 'bị từ chối');
console.log(late); // bị từ chối
console.log(await inflight); // done
await closed;
clearTimeout(force);
console.log('closed'); // closed
```

`server.close()` từ chối connection mới và đóng connection idle (Node 19 trở lên), chờ request đang chạy. Nó không tự kết thúc WebSocket hay SSE đang mở: phải chủ động đóng, client kết nối lại sang instance khác. Trong NestJS:

```ts
app.enableShutdownHooks();
// provider implement OnApplicationShutdown để đóng tài nguyên
```

Readiness check dùng `@nestjs/terminus`. Chi tiết Docker/Kubernetes thuộc phần DevOps.

## 5. Scale database

App stateless thêm được rất dễ, mọi instance lại cùng đổ vào một database. Theo thứ tự nên thử:

1. Sửa query, thêm index, sửa N+1.
2. **Connection pool** hợp lý. Tổng connection = số instance × kích thước pool: 10 instance × pool 20 = 200, trong khi `max_connections` mặc định của PostgreSQL là 100, instance khởi động sau sẽ lỗi. Autoscale càng nhiều càng tệ. Cần thì dùng pooler (PgBouncer), xem [Connection management](../../05-database/postgres-study-pack/08-connection-management/03-pool-sizing-queueing-and-backpressure.md).
3. Cache dữ liệu đọc nhiều, xem [Caching](./04-caching.md).
4. Máy database lớn hơn.
5. **Read replica**: chia tải đọc, chấp nhận **replication lag**.
6. **Partition**, rồi **sharding**: chia dữ liệu theo key; join và transaction xuyên shard rất khó, chọn sai shard key thì một shard nóng.

Replication lag gây lỗi theo timeline này:

| Thời điểm | Sự kiện |
|---|---|
| t = 0 | User đổi tên, `UPDATE` commit trên primary |
| t = 10 ms | Trình duyệt tải lại trang, request đọc đi vào replica |
| t = 10 ms | Replica chưa áp dụng thay đổi: trả tên cũ |
| t = 200 ms | Replica bắt kịp |

User tưởng lưu không thành công. Cách xử lý **read-your-writes**: sau khi ghi, cho request của chính user đó đọc primary trong vài giây; hoặc trả luôn dữ liệu mới trong response của lệnh ghi. Quyết định dựa trên dữ liệu (số dư, tồn kho) luôn đọc primary. Replica không giảm tải ghi: mọi replica đều phải áp dụng toàn bộ thay đổi.

## 6. Đo trước khi scale

- **Latency** theo percentile (p50, p95, p99). Trung bình che mất đuôi: 99 request 10 ms và 1 request 2 giây cho trung bình khoảng 30 ms.
- **Throughput** (RPS), **error rate**, **saturation** (CPU, memory, event loop lag, số request đang chờ connection).
- **Little's law**: số request đang xử lý = throughput × latency (giá trị trung bình, hệ ở trạng thái ổn định). 500 RPS × 0,2 giây = 100 request đồng thời.

Little's law giải thích sự cố "chậm dần rồi sập". Pool 20 connection, mỗi query 10 ms thì phục vụ tối đa 20 / 0,01 = 2000 query/giây. Query chậm thành 100 ms thì trần còn 200 query/giây. Traffic vẫn 500/giây, mỗi giây thừa 300 request xếp hàng, latency tăng liên tục cho tới khi timeout hoặc hết memory. Thêm instance app lúc này chỉ làm database bận thêm.

- Autoscale theo chỉ số phản ánh tải thật (RPS, queue depth, event loop lag), không chỉ CPU: app đang chờ I/O nghẽn mà CPU vẫn thấp.
- Autoscale có độ trễ (khởi động instance, warm up), đỉnh đột ngột cần dư công suất sẵn hoặc [load shedding](./07-resilience.md#5-bulkhead-load-shedding-fallback).
- Load test (k6, autocannon) trước sự kiện lớn, tăng tải tới khi thấy thành phần nào bão hoà trước.

## 7. Việc nặng CPU và nhiều core

Một vòng lặp tính toán 500 ms trên main thread làm **mọi** request của process đó đứng 500 ms, kể cả health check.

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

Tạo worker tốn chi phí (một V8 isolate mới), production dùng **pool** (ví dụ `piscina`). Dữ liệu gửi qua lại được copy (structured clone), payload rất lớn thì chi phí copy đáng kể, trừ khi chuyển quyền sở hữu `ArrayBuffer`.

| Công cụ | Dùng khi |
|---|---|
| Nhiều container/process | Tăng số request phục vụ được |
| `node:cluster` | Chạy nhiều process trên một máy không có orchestrator |
| `worker_threads` | Một việc CPU nặng trong request hoặc job |
| Queue + worker riêng | Việc nặng không cần trả ngay |

## 8. Lỗi thường gặp

❌ Lưu upload vào `./uploads` rồi chạy nhiều instance: request tải file rơi vào instance khác trả `404`, deploy lại container là mất file.

❌ Cron trong app chạy N lần khi có N instance.

❌ Scale app gấp 10 làm database hết connection. ✅ Tính tổng pool.

❌ Không xử lý `SIGTERM`: mỗi lần deploy rớt request. Chạy `npm start` làm PID 1 trong container có thể không chuyển tiếp signal như mong đợi, nên chạy thẳng `node`.

❌ Biến toàn cục giữ user hiện tại trong server Node: request khác ghi đè. ✅ Truyền tham số hoặc `AsyncLocalStorage`.

## 9. Câu hỏi phỏng vấn

> [!question]- Stateless có nghĩa là app không có state
> Không. State vẫn có nhưng nằm ở kho dùng chung, instance không giữ gì mà request sau bắt buộc cần.

> [!question]- Traffic tăng 10 lần, bạn làm gì
> Đo tìm bottleneck. App: thêm instance, kiểm tổng pool. Đọc nhiều: cache, CDN, read replica. Ghi nhiều: queue làm phẳng đỉnh, partition. Bảo vệ hệ thống bằng rate limit và load shedding.

> [!question]- Deploy zero downtime cần gì
> Rolling/blue-green, readiness probe, graceful shutdown (kể cả khoảng chờ LB gỡ endpoint), và thay đổi schema tương thích ngược (expand rồi mới contract).

> [!question]- Vì sao liveness không kiểm tra database
> Restart không sửa được database, mà biến một dependency chậm thành toàn bộ instance restart cùng lúc.

## Tham khảo

- [The Twelve-Factor App](https://12factor.net/)
- [Node.js server.close](https://nodejs.org/api/http.html#serverclosecallback)
- [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/), [Pod lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)
- [NestJS Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events), [Terminus](https://docs.nestjs.com/recipes/terminus)

---

Bài trước: [MVC và layered architecture](./02-mvc-layered-architecture.md) · Bài sau: [Caching](./04-caching.md)
