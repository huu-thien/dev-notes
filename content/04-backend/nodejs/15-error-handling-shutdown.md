---
title: "Xử lý lỗi và graceful shutdown"
status: done
---

# Xử lý lỗi và graceful shutdown

> [!summary] Tóm tắt 30 giây
> - Phân biệt **lỗi vận hành** (dự kiến được, xử lý và đi tiếp) với **lỗi lập trình** (bug, nên để process chết và khởi động lại).
> - `try/catch` chỉ bắt lỗi đồng bộ và lỗi của promise được `await`. Callback, event, stream có kênh lỗi riêng.
> - `unhandledRejection` làm process thoát theo mặc định (từ Node 15).
> - Khi nhận `SIGTERM`: ngừng nhận việc mới, chờ việc đang làm, đóng kết nối, có **deadline** cưỡng chế.

Cơ chế `Error`, `throw`, `try/catch` của ngôn ngữ xem [Error handling](../../02-languages/javascript/18-error-handling.md).

## Mục lục

- [1. Hai loại lỗi](#1-hai-loại-lỗi)
- [2. Lỗi đến từ đâu](#2-lỗi-đến-từ-đâu)
- [3. Lớp lỗi của ứng dụng](#3-lớp-lỗi-của-ứng-dụng)
- [4. Chốt chặn cấp process](#4-chốt-chặn-cấp-process)
- [5. Graceful shutdown](#5-graceful-shutdown)
- [6. Health check và Kubernetes](#6-health-check-và-kubernetes)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Hai loại lỗi

| | Lỗi vận hành (operational) | Lỗi lập trình (programmer) |
|---|---|---|
| Ví dụ | Input sai, timeout, 404, DB tạm mất | `undefined is not a function`, sai logic |
| Xử lý | Trả mã lỗi, retry, fallback | Sửa code |
| Process | Tiếp tục | An toàn nhất là khởi động lại |

## 2. Lỗi đến từ đâu

| Nguồn | Cách bắt |
|---|---|
| Code đồng bộ | `try/catch` |
| Promise, `async` | `await` trong `try`, hoặc `.catch()` |
| Callback error-first | Kiểm tra `err` |
| EventEmitter, stream | `on('error')`, `pipeline` |
| Child process, worker | `error` **và** exit code |

```js
// scope.mjs
try {
  setTimeout(() => {
    try { throw new Error('trong callback'); }
    catch (e) { console.log('bắt bên trong:', e.message); } // bắt bên trong: trong callback
  }, 5);
} catch {
  console.log('không bao giờ vào đây');
}

async function fail() { throw new Error('async'); }
try { fail().catch((e) => console.log('catch:', e.message)); } catch { /* không tới */ }
try { await fail(); } catch (e) { console.log('await:', e.message); }
// catch: async
// await: async
// bắt bên trong: trong callback
```

`try/catch` bên ngoài không bắt được lỗi của callback vì lúc callback chạy, khối `try` đã rời call stack.

## 3. Lớp lỗi của ứng dụng

```ts
// errors.ts
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 500, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
  }
}

function parseUser(raw: string) {
  try {
    return JSON.parse(raw);
  } catch (cause) {
    throw new AppError('BAD_PAYLOAD', 'Payload không hợp lệ', 400, { cause }); // giữ lỗi gốc
  }
}

try {
  parseUser('{');
} catch (e) {
  if (e instanceof AppError) {
    console.log(e.code, e.status, (e.cause as Error).name); // BAD_PAYLOAD 400 SyntaxError
  }
  console.log(Error.isError(e));                            // true
}
```

- Xử lý ở **một nơi** tại biên (error middleware, exception filter), các tầng trong chỉ ném.
- Phân nhánh theo `code`, không theo nội dung `message`.
- Log một lần, kèm request id và `cause`, không log secret.
- Response cho client không chứa stack trace hay câu SQL.

## 4. Chốt chặn cấp process

```js
// last-resort.mjs
process.on('uncaughtException', (err, origin) => {
  console.log(origin, err.message);
  process.exitCode = 1;          // thực tế: log, đóng tài nguyên có deadline, rồi exit
});

Promise.reject(new Error('quên catch'));
// unhandledRejection quên catch
```

| Sự kiện | Ý nghĩa |
|---|---|
| `uncaughtException` | Lỗi lọt tới đỉnh. State có thể đã hỏng: **log rồi thoát**, đừng chạy tiếp |
| `unhandledRejection` | Promise reject không ai bắt. Mặc định `--unhandled-rejections=throw` |
| `warning` | Cảnh báo deprecation, rò listener |

Muốn chỉ quan sát mà không đổi hành vi: `uncaughtExceptionMonitor`. Để process manager (Kubernetes, systemd, PM2) khởi động lại. `--report-uncaught-exception` sinh báo cáo chẩn đoán.

## 5. Graceful shutdown

Khi deploy hoặc scale down, nền tảng gửi `SIGTERM`, đợi một khoảng rồi `SIGKILL`.

```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant A as App
    participant D as DB, queue
    O->>A: SIGTERM
    A->>A: readiness = false
    A->>A: server.close (không nhận kết nối mới)
    A->>A: chờ request đang chạy
    A->>D: đóng pool, consumer
    A->>O: exit 0
    Note over O,A: quá grace period thì SIGKILL
```

```js
// shutdown.mjs
import { createServer } from 'node:http';
import { once } from 'node:events';

let shuttingDown = false;
const server = createServer((req, res) => {
  if (req.url === '/ready') { res.statusCode = shuttingDown ? 503 : 200; return res.end(); }
  setTimeout(() => res.end('xong việc'), 100);        // request đang xử lý dở
});

const db = { async close() { console.log('đóng DB'); } };

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('nhận', signal);

  const force = setTimeout(() => {                    // deadline
    server.closeAllConnections();
    process.exit(1);
  }, 10_000).unref();

  await new Promise((resolve) => server.close(resolve)); // đóng cả kết nối rảnh (Node 19+)
  console.log('server đã đóng');
  await db.close();
  clearTimeout(force);
}

for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => shutdown(sig));

server.listen(0);
await once(server, 'listening');
const inflight = fetch(`http://localhost:${server.address().port}/`).then((r) => r.text());
await once(server, 'request');                        // chắc chắn request đã tới server
process.emit('SIGTERM');                              // giả lập, chạy được cả trên Windows
console.log(await inflight);
// nhận SIGTERM
// xong việc
// server đã đóng
// đóng DB
```

Request đã tới server trước khi shutdown vẫn được phục vụ xong. Kết nối mới mở mà server chưa nhận request thì bị coi là rảnh và bị đóng, nên client vẫn cần retry cho lỗi `ECONNRESET`.

Việc hay bị quên:

- **WebSocket, SSE** không tự kết thúc: phải chủ động đóng.
- **Consumer** của queue: ngừng lấy job mới, ack hoặc trả lại job đang làm.
- **Flush** log, trace.
- Windows không gửi `SIGTERM`, dùng `SIGINT` (Ctrl+C) và `SIGBREAK`.
- Trong container, `node` nên là process nhận signal: `CMD ["node", "server.js"]`, không bọc qua `npm start`. PID 1 cần tự đăng ký handler (đoạn trên đã làm) hoặc chạy với `--init`. Kiến thức Docker (image, container, volume, network, Compose, Swarm) xem [Docker core](../../07-devops-cloud/docker/02-docker-core.md).

## 6. Health check và Kubernetes

| Probe | Trả lời câu hỏi | Nên kiểm tra |
|---|---|---|
| Liveness | Process còn sống không | Rất nhẹ, **không** gọi DB |
| Readiness | Nhận traffic được không | Kết nối cần thiết, cờ đang shutdown |
| Startup | Khởi động xong chưa | Migration, warm cache |

Ở Kubernetes, việc gỡ pod khỏi load balancer diễn ra **song song** với `SIGTERM`, nên thường thêm `preStop` chờ vài giây. Chi tiết thuộc phần DevOps.

## 7. Lỗi thường gặp

```js
// ❌ nuốt lỗi
try { await save(); } catch {}

// ❌ mất stack và nguyên nhân
catch (e) { throw new Error('lỗi'); }

// ✅
catch (e) { throw new Error('Lưu đơn hàng thất bại', { cause: e }); }
```

```js
// ❌ tiếp tục phục vụ sau uncaughtException
process.on('uncaughtException', (e) => console.log(e));
```

```js
// ❌ throw chuỗi: không có stack
throw 'sai rồi';
```

## 8. Câu hỏi phỏng vấn

> [!question]- Bạn xử lý lỗi trong Node thế nào?
> `try/catch` cho code sync và `await`, `error` listener / `pipeline` cho stream, một error handler tập trung ở biên, lớp lỗi có `code`, `cause`, và chốt chặn process chỉ để log rồi thoát.

> [!question]- Vì sao không nên tiếp tục sau `uncaughtException`?
> Code bị cắt giữa chừng, transaction, khoá, state có thể dở dang. Khởi động lại là cách đưa về trạng thái biết chắc.

> [!question]- Graceful shutdown gồm những bước nào?
> Nhận signal, báo not ready, ngừng nhận kết nối, chờ việc đang làm, đóng DB và consumer, flush log, thoát, kèm deadline.

## Tham khảo

- [Node.js: Errors](https://nodejs.org/api/errors.html)
- [Node.js: Process events](https://nodejs.org/api/process.html#process-events)
- [Node.js: Signal events](https://nodejs.org/api/process.html#signal-events)
- [Kubernetes: Pod termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination)

---

- Trước đó: [worker_threads và cluster](14-worker-threads-cluster.md)
- Tiếp theo: [Bộ nhớ và profiling](16-memory-profiling.md)
