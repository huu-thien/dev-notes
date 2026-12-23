---
title: "Backend là gì"
status: done
---

# Backend là gì

> [!summary] Tóm tắt 30 giây
> - **Backend** là phần chạy trên server: nhận request, xác thực, thực hiện **business logic**, đọc ghi dữ liệu, tích hợp dịch vụ khác.
> - Server là nơi **duy nhất đáng tin**: mọi kiểm tra quyền và dữ liệu phải làm ở đây, dù client đã làm.
> - Một request đi qua: DNS → CDN → load balancer → app → cache/database → queue.

## Mục lục

- [1. Backend làm gì](#1-backend-làm-gì)
- [2. Các thành phần](#2-các-thành-phần)
- [3. Hành trình của một request](#3-hành-trình-của-một-request)
- [4. Server tối thiểu](#4-server-tối-thiểu)
- [5. Middleware, routing, pipeline](#5-middleware-routing-pipeline)
- [6. Mô hình xử lý đồng thời](#6-mô-hình-xử-lý-đồng-thời)
- [7. Lộ trình đọc](#7-lộ-trình-đọc)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [9. Cấu hình và ngữ cảnh request](#9-cấu-hình-và-ngữ-cảnh-request)

## 1. Backend làm gì

| Việc | Ví dụ |
|---|---|
| Cung cấp API | [HTTP/REST](../api-design/01-http.md), GraphQL, gRPC |
| Business logic | Tính giá, kiểm tra tồn kho, duyệt đơn |
| Lưu trữ | Database, object storage |
| Xác thực, phân quyền | [Authentication](../auth/01-authentication.md) |
| Xử lý nền | Gửi email, xuất báo cáo, đồng bộ |
| Vận hành | [Logging](../logging/01-logging.md), metrics, tracing |

## 2. Các thành phần

```mermaid
flowchart LR
    C["Web / Mobile"] --> CDN
    CDN --> LB["Load balancer / API gateway"]
    LB --> A1["App instance 1"]
    LB --> A2["App instance 2"]
    A1 --> R[("Cache: Redis")]
    A2 --> R
    A1 --> D[("Database")]
    A2 --> D
    A1 --> Q["Queue"]
    Q --> W["Worker"]
    W --> D
    W --> E["Email, payment, dịch vụ ngoài"]
```

- **Server**: máy (hoặc container, function) chạy chương trình lắng nghe request. Công nghệ phổ biến: Node.js ([NestJS](../nestjs/01-introduction.md), Express, Fastify), Django, Ruby on Rails, Spring, ASP.NET Core, Go.
- **Database**: SQL (PostgreSQL, MySQL) hoặc NoSQL (MongoDB, DynamoDB).
- **API**: hợp đồng giữa client và server.
- **Business logic**: quy tắc, điều kiện, quy trình.
- **Authentication và authorization**: bạn là ai, bạn được làm gì.

## 3. Hành trình của một request

1. Client phân giải DNS, mở kết nối TCP/QUIC và TLS.
2. CDN trả luôn nếu có cache.
3. Load balancer chọn một instance khoẻ.
4. App: middleware (request id, CORS, parse body) → xác thực → validate → controller → service → repository.
5. Truy vấn cache và database.
6. Việc không cần trả ngay đẩy vào queue.
7. Serialize response, ghi log và metric.

## 4. Server tối thiểu

```ts
// run: minimal-server.ts
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

const todos = [{ id: 1, title: 'Học backend' }];

const server = createServer((req, res) => {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');

  if (req.method === 'GET' && pathname === '/todos') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(todos));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/problem+json' })
    .end(JSON.stringify({ title: 'Not Found', status: 404 }));
});

server.listen(0);
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

console.log(await (await fetch(`${base}/todos`)).text()); // [{"id":1,"title":"Học backend"}]
console.log((await fetch(`${base}/x`)).status); // 404
server.close();
```

Framework thêm routing, validation, DI, cấu trúc module lên trên phần này.

## 5. Middleware, routing, pipeline

**Middleware** là hàm nằm giữa request và handler. Nó sửa `req`/`res`, kết thúc response, hoặc gọi `next()` để đi tiếp.

```ts
// run: middleware.ts
type Ctx = { path: string; log: string[] };
type Middleware = (ctx: Ctx, next: () => Promise<void>) => Promise<void>;

function compose(stack: Middleware[]) {
  return async (ctx: Ctx) => {
    const dispatch = async (i: number): Promise<void> => {
      await stack[i]?.(ctx, () => dispatch(i + 1));
    };
    await dispatch(0);
  };
}

const logger: Middleware = async (ctx, next) => {
  ctx.log.push('in');
  await next();
  ctx.log.push('out');
};
const auth: Middleware = async (ctx, next) => {
  if (ctx.path.startsWith('/admin')) return void ctx.log.push('401'); // không gọi next: dừng
  await next();
};
const handler: Middleware = async (ctx) => void ctx.log.push('handler');

const run = compose([logger, auth, handler]);
for (const path of ['/home', '/admin']) {
  const ctx: Ctx = { path, log: [] };
  await run(ctx);
  console.log(ctx.log.join(' > '));
}
// in > handler > out
// in > 401 > out
```

Demo trên là kiểu "onion" (Koa). Express dùng `(req, res, next)` theo thứ tự đăng ký, xử lý lỗi bằng middleware 4 tham số. Chi tiết ở [Node.js](../nodejs/01-nodejs-overview.md).

NestJS chia pipeline thành nhiều loại:

```mermaid
flowchart LR
    M["Middleware"] --> G["Guard"] --> I1["Interceptor trước"] --> P["Pipe"] --> H["Handler"] --> I2["Interceptor sau"]
    H -. "throw" .-> F["Exception filter"]
```

| Thành phần | Dùng để |
|---|---|
| Middleware | Request id, raw logging |
| Guard | Cho đi tiếp hay không (auth, role) |
| Interceptor | Bọc quanh handler: log thời gian, cache, biến đổi response |
| Pipe | Validate, chuyển kiểu tham số |
| Exception filter | Đổi exception thành response |

**Routing** ánh xạ method + path tới handler, và nên nhóm theo tài nguyên (Express `Router`, NestJS controller + module).

## 6. Mô hình xử lý đồng thời

| Mô hình | Ví dụ | Đặc điểm |
|---|---|---|
| Thread/process mỗi request | PHP-FPM, servlet truyền thống | Code tuần tự, giới hạn bởi số thread |
| Event loop | Node.js, Nginx | Nhiều I/O đồng thời trên ít thread, việc CPU nặng chặn cả loop |
| Green thread | Go goroutine, Java virtual thread | Code tuần tự, runtime ghép vào thread OS |
| async/await trên thread pool | ASP.NET Core | Trả thread về pool khi chờ I/O |

Xem [Event loop](../../02-languages/javascript/20-event-loop.md).

**Event-driven**: thành phần phát sự kiện, thành phần khác phản ứng. Trong một process là `EventEmitter`, giữa các service là message broker, xem [Queue](./05-queue-async.md).

## 7. Lộ trình đọc

1. Bài này
2. [MVC và layered architecture](./02-mvc-layered-architecture.md)
3. [API design](../api-design/01-http.md)
4. [Authentication](../auth/01-authentication.md)
5. [Stateless và scaling](./03-stateless-scaling.md), [Caching](./04-caching.md), [Queue](./05-queue-async.md)
6. [Concurrency và transaction](./06-concurrency-transactions.md), [Resilience](./07-resilience.md)
7. [System design](./08-system-design.md), [Phỏng vấn](./09-interview-questions.md)

## 8. Câu hỏi phỏng vấn

> [!question]- Backend là gì, gồm những thành phần nào
> Phần phía server xử lý dữ liệu và logic, là cầu nối giữa client và database. Gồm server/runtime, API, business logic, database, auth, và thường có cache, queue, logging.

> [!question]- Vì sao validate ở frontend rồi vẫn phải validate ở backend
> Client nằm ngoài tầm kiểm soát: người dùng có thể gọi API bằng công cụ bất kỳ. Validate frontend chỉ để trải nghiệm tốt.

> [!question]- Middleware là gì
> Hàm trung gian trong chuỗi xử lý request. Trong Express có loại application-level, router-level, error-handling, built-in (`express.json()`) và third-party.

## 9. Cấu hình và ngữ cảnh request

**Cấu hình** nằm ngoài code (biến môi trường, secret manager) và được kiểm tra lúc khởi động để lỗi lộ ra ngay:

```ts
// run: config.ts
function loadConfig(env: Record<string, string | undefined>) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new Error('PORT must be a positive integer');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  return Object.freeze({ port, databaseUrl: env.DATABASE_URL });
}

console.log(loadConfig({ DATABASE_URL: 'postgres://localhost/app' }).port); // 3000
try {
  loadConfig({});
} catch (e) {
  console.log((e as Error).message); // DATABASE_URL is required
}
```

**Request context** (request id, user) truyền qua các tầng bằng `AsyncLocalStorage`, không dùng biến toàn cục:

```ts
// run: context.ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const context = new AsyncLocalStorage<{ requestId: string }>();
const log = (msg: string) => console.log(`[${context.getStore()?.requestId}] ${msg}`);

const handle = (requestId: string, ms: number) =>
  context.run({ requestId }, async () => {
    await sleep(ms);
    log('done');
  });

await Promise.all([handle('a', 20), handle('b', 5)]);
// [b] done
// [a] done
```

## Tham khảo

- [Node.js http](https://nodejs.org/api/http.html)
- [NestJS Request lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Express: using middleware](https://expressjs.com/en/guide/using-middleware.html)

---

Bài sau: [MVC và layered architecture](./02-mvc-layered-architecture.md)
