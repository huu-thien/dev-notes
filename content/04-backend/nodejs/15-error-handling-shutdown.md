---
title: "Xử lý lỗi và graceful shutdown"
status: done
---

# Xử lý lỗi và graceful shutdown

> [!summary] Tóm tắt
> - Phân biệt **operational error** (dự kiến được, xử lý và đi tiếp) với **programmer error** (bug, nên để process chết và khởi động lại).
> - `try/catch` chỉ bắt lỗi đồng bộ và lỗi của promise được `await`. Callback, EventEmitter, stream có kênh lỗi riêng.
> - `unhandledRejection` làm process thoát theo mặc định (từ Node 15).
> - Khi nhận `SIGTERM`: ngừng nhận việc mới, chờ việc đang làm, đóng connection, có **deadline** cưỡng chế. `server.close()` một mình chưa đủ với keep-alive.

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

| | Operational error | Programmer error |
|---|---|---|
| Ví dụ | Input sai, timeout, 404, DB tạm mất | `x is not a function`, sai logic |
| Xử lý | Trả mã lỗi, retry, fallback | Sửa code |
| Process | Tiếp tục | An toàn nhất là khởi động lại |

Ranh giới nằm ở câu hỏi: **sau lỗi này, state trong bộ nhớ còn đáng tin không?** Một request timeout được code dự kiến: nhánh lỗi trả connection, rollback transaction, mọi thứ sạch. Một `TypeError` giữa hàm chuyển tiền thì không ai viết đường dọn dẹp cho nó: lock có thể chưa nhả, biến đếm lệch, cache ghi một nửa.

## 2. Lỗi đến từ đâu

| Nguồn | Cách bắt | Bỏ qua thì |
|---|---|---|
| Code đồng bộ | `try/catch` | Lan lên tới `uncaughtException` |
| Promise, `async` | `await` trong `try`, hoặc `.catch()` | `unhandledRejection` |
| Callback error-first | Kiểm tra `err` | Lỗi bị nuốt, chạy tiếp với dữ liệu rỗng |
| EventEmitter, stream | `on('error')`, `pipeline` | `error` không có listener thì **throw**, làm sập process |
| Child process, worker | `error` **và** exit code | Tưởng thành công |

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

`try/catch` bên ngoài không bắt được lỗi của callback vì lúc callback chạy, khối `try` đã rời call stack: callback được event loop gọi trên một stack mới.

Hai cái bẫy cùng nguyên nhân: `return somePromise` (không `await`) bên trong `try` làm `catch` không chạy; `array.forEach(async ...)` tạo các promise không ai giữ. Dùng `return await` và `await Promise.all(array.map(...))`.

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
- `instanceof` hỏng khi có hai bản của cùng package hoặc khi lỗi đi qua worker (structured clone trả về `Error` thường, mất class). Trường `code` ổn định hơn.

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

| Event | Ý nghĩa |
|---|---|
| `uncaughtException` | Lỗi lọt tới đỉnh. State có thể đã hỏng: **log rồi thoát**, đừng chạy tiếp |
| `unhandledRejection` | Promise reject không ai bắt. Mặc định `--unhandled-rejections=throw`: không có listener thì thành `uncaughtException` |
| `warning` | Cảnh báo deprecation, nghi rò listener |

Đăng ký handler `uncaughtException` là **tắt hành vi thoát mặc định**. Nếu handler chỉ log mà không thoát, process sống tiếp ở trạng thái không xác định. Trong ví dụ trên, `exitCode` chỉ đặt mã thoát cho lúc event loop rỗng; một server đang `listen` không bao giờ rỗng, nên phải đóng server hoặc gọi `process.exit(1)` sau deadline. Việc ghi log trong handler nên đồng bộ (hoặc được flush), vì `process.exit` cắt ngay các ghi bất đồng bộ đang dở.

Muốn chỉ quan sát mà không đổi hành vi: `uncaughtExceptionMonitor`. Để process manager (Kubernetes, systemd, PM2) khởi động lại. `--report-uncaught-exception` sinh diagnostic report.

## 5. Graceful shutdown

Khi deploy hoặc scale down, nền tảng gửi `SIGTERM`, đợi một khoảng (grace period) rồi `SIGKILL`. Không đăng ký handler thì `SIGTERM` kết thúc process ngay, request đang chạy bị cắt. Mục tiêu: không nhận việc mới, làm nốt việc cũ, thoát trước khi bị `SIGKILL`.

```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant A as App
    participant D as DB, queue
    O->>A: SIGTERM
    A->>A: readiness = false
    A->>A: server.close (không nhận connection mới)
    A->>A: chờ request đang chạy
    A->>D: đóng pool, consumer
    A->>O: exit 0
    Note over O,A: quá grace period thì SIGKILL
```

### 5.1 `server.close()` làm gì và không làm gì

Từ Node 19, `server.close()` ngừng accept và đóng ngay các connection đang rảnh. Connection đang có request dở được giữ. Vấn đề là sau khi request đó xong, response mang `Connection: keep-alive`, socket trở thành rảnh và **ở lại** cho tới khi hết `keepAliveTimeout`. Đo trên Node 26.15 với request 300 ms, cấu hình mặc định:

| Thời điểm | Chuyện xảy ra |
|---|---|
| 0 ms | Client gửi request A trên keep-alive connection |
| 100 ms | `server.close()`: connection mới bị `ECONNREFUSED` |
| 300 ms | A nhận response, `Connection: keep-alive` |
| khoảng 6300 ms | `keepAliveTimeout` 5 s + buffer 1 s hết, socket đóng, callback của `close` mới chạy |

Với `keepAliveTimeout` 65 s (đứng sau load balancer), callback trễ hơn 60 s, dài hơn grace period mặc định 30 s của Kubernetes: process bị `SIGKILL` và phần đóng DB, flush log không bao giờ chạy. Nếu client còn tiếp tục gửi request trên connection cũ, chúng vẫn được phục vụ (response lúc này có `Connection: close`).

Cách sửa: khi đang shutdown, đặt `Connection: close` cho cả response đang dở, và gọi `closeIdleConnections()` định kỳ để vét socket vừa rảnh.

```js
// shutdown.mjs
import { createServer } from 'node:http';
import { once } from 'node:events';

let shuttingDown = false;
const inFlight = new Set();
const server = createServer((req, res) => {
  inFlight.add(res);
  res.on('close', () => inFlight.delete(res));
  if (req.url === '/ready') { res.statusCode = shuttingDown ? 503 : 200; return res.end(); }
  setTimeout(() => res.end('xong việc'), 100);        // request đang xử lý dở
});

const db = { async close() { console.log('đóng DB'); } };

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('nhận', signal);

  const force = setTimeout(() => {                    // deadline, ngắn hơn grace period
    server.closeAllConnections();
    process.exit(1);
  }, 10_000).unref();

  for (const res of inFlight) if (!res.headersSent) res.setHeader('Connection', 'close');
  const sweep = setInterval(() => server.closeIdleConnections(), 500).unref();
  await new Promise((resolve) => server.close(resolve));
  clearInterval(sweep);
  console.log('server đã đóng');
  await db.close();                                   // chỉ đóng sau khi request đã xong
  clearTimeout(force);
}

for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => shutdown(sig));

server.listen(0);
await once(server, 'listening');
const pending = fetch(`http://localhost:${server.address().port}/`).then((r) => r.text());
await once(server, 'request');                        // chắc chắn request đã tới server
process.emit('SIGTERM');                              // giả lập, chạy được cả trên Windows
console.log(await pending);
// nhận SIGTERM
// server đã đóng     (response đã gửi xong, connection đóng theo "Connection: close")
// đóng DB
// xong việc          (client trong cùng process đọc được body sau cùng)
```

Thứ tự đóng đi **từ ngoài vào trong**: nguồn việc trước (HTTP, consumer), phụ thuộc sau (DB, Redis), log cuối cùng. Đóng DB trước thì request đang dở lỗi hết. Không gọi `process.exit()` ở đường thành công: để event loop rỗng rồi tự thoát, nếu treo thì đó là dấu hiệu còn timer hay connection chưa đóng (xem bằng `process.getActiveResourcesInfo()`), và `force` sẽ chốt.

Request đã tới server trước khi shutdown vẫn được phục vụ xong. Vẫn còn race không tránh được: client gửi request đúng lúc socket rảnh bị đóng sẽ nhận `ECONNRESET`, nên phía gọi cần retry request idempotent ([keep-alive race](11-http-fetch.md#5-timeout-và-keep-alive)).

Việc hay bị quên:

- **WebSocket, SSE** không tự kết thúc: phải chủ động đóng (`closeAllConnections` không đụng tới socket đã upgrade).
- **Consumer** của queue: ngừng lấy job mới, ack hoặc trả lại job đang làm.
- **Flush** log, trace.
- Windows không gửi `SIGTERM`, dùng `SIGINT` (Ctrl+C) và `SIGBREAK`.
- Trong container, `node` nên là process nhận signal: `CMD ["node", "server.js"]`, không bọc qua `npm start` hay `sh -c`. PID 1 không có hành vi mặc định cho signal, cần tự đăng ký handler (đoạn trên đã làm) hoặc chạy với `--init`. Kiến thức Docker (image, container, volume, network, Compose, Swarm) xem [Docker core](../../07-devops-cloud/docker/02-docker-core.md).

## 6. Health check và Kubernetes

| Probe | Trả lời câu hỏi | Fail thì | Nên kiểm tra |
|---|---|---|---|
| Liveness | Process còn sống không | Restart container | Rất nhẹ, **không** gọi DB |
| Readiness | Nhận traffic được không | Gỡ khỏi endpoint | Connection cần thiết, cờ đang shutdown |
| Startup | Khởi động xong chưa | Restart sau hạn | Migration, warm cache |

Liveness gọi DB là cách biến một sự cố DB thành vòng restart của toàn bộ pod.

Ở Kubernetes, việc gỡ pod khỏi load balancer diễn ra **song song** với việc gửi `SIGTERM`, không phải trước đó:

| Thời điểm | Control plane | Pod |
|---|---|---|
| 0 s | Đánh dấu Terminating, bắt đầu gỡ endpoint | Chạy `preStop` (nếu có) |
| 0 đến vài giây | Proxy, ingress dần cập nhật, **vẫn còn** request mới tới | |
| sau `preStop` | | Nhận `SIGTERM`, chạy `shutdown()` |
| 30 s (`terminationGracePeriodSeconds`) | | `SIGKILL` |

Đóng listen socket ngay khi nhận `SIGTERM` thì những request đến muộn bị `ECONNREFUSED`. Vì vậy thường thêm `preStop` chờ vài giây (hoặc trì hoãn `server.close()` trong app). Thời gian `preStop` **tính vào** grace period, nên: `preStop` + deadline của app < `terminationGracePeriodSeconds`. Chi tiết thuộc phần DevOps.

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
> Code bị cắt giữa chừng, transaction, lock, state có thể dở dang. Khởi động lại là cách đưa về trạng thái biết chắc.

> [!question]- Graceful shutdown gồm những bước nào?
> Nhận signal, báo not ready, ngừng nhận connection, chờ việc đang làm, đóng DB và consumer, flush log, thoát, kèm deadline.

> [!question]- Đã gọi `server.close()` mà pod vẫn bị `SIGKILL` sau 30 s?
> Connection keep-alive trở thành rảnh sau khi `close()` được gọi vẫn mở tới hết `keepAliveTimeout`; hoặc còn SSE, WebSocket, timer, pool chưa đóng.

## Tham khảo

- [Node.js: Errors](https://nodejs.org/api/errors.html)
- [Node.js: Process events](https://nodejs.org/api/process.html#process-events)
- [Node.js: Signal events](https://nodejs.org/api/process.html#signal-events)
- [Kubernetes: Pod termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination)

---

- Trước đó: [worker_threads và cluster](14-worker-threads-cluster.md)
- Tiếp theo: [Bộ nhớ và profiling](16-memory-profiling.md)
