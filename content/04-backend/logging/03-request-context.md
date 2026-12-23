---
title: "Request context: correlation ID và AsyncLocalStorage"
status: done
---

# Request context: correlation ID và AsyncLocalStorage

> [!summary] Tóm tắt 30 giây
> - Server xử lý xen kẽ nhiều request, log trộn vào nhau. **Request ID** gom chúng lại.
> - **`AsyncLocalStorage`** (`node:async_hooks`) giữ ngữ cảnh theo chuỗi bất đồng bộ, không phải truyền tham số qua mọi hàm.
> - ID phải **truyền tiếp** qua HTTP header và message queue. Chuẩn liên service là `traceparent` (W3C Trace Context).

## Mục lục

- [1. Vấn đề](#1-vấn-đề)
- [2. Vì sao không dùng biến toàn cục](#2-vì-sao-không-dùng-biến-toàn-cục)
- [3. AsyncLocalStorage](#3-asynclocalstorage)
- [4. Server hoàn chỉnh](#4-server-hoàn-chỉnh)
- [5. Trong NestJS](#5-trong-nestjs)
- [6. Truyền ngữ cảnh ra ngoài](#6-truyền-ngữ-cảnh-ra-ngoài)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vấn đề

```txt
INFO loading cart
INFO loading cart
ERROR payment failed      ← của request nào?
```

| ID | Phạm vi |
|---|---|
| `requestId` | Một request vào một service |
| `correlationId` | Một luồng nghiệp vụ qua nhiều service và message |
| `traceId` / `spanId` | Chuẩn của [tracing](07-tracing-opentelemetry.md) |

Đã có OpenTelemetry thì dùng `trace_id` làm correlation ID.

## 2. Vì sao không dùng biến toàn cục

```ts
// chạy: node global-bug.ts
let currentRequestId = '';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seen: string[] = [];

async function handle(id: string, ms: number) {
  currentRequestId = id;
  await sleep(ms); // nhường event loop, request khác ghi đè biến
  seen.push(`${id} sees ${currentRequestId}`);
}

await Promise.all([handle('A', 20), handle('B', 10)]);
console.log(seen); // [ 'B sees B', 'A sees B' ]
```

## 3. AsyncLocalStorage

```ts
// chạy: node als.ts
import { AsyncLocalStorage } from 'node:async_hooks';

const context = new AsyncLocalStorage<{ requestId: string }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seen: string[] = [];

const log = (msg: string) => seen.push(`${context.getStore()?.requestId ?? '-'} ${msg}`);

async function handle(ms: number) {
  await sleep(ms);
  log('done'); // không nhận requestId qua tham số
}

await Promise.all([
  context.run({ requestId: 'A' }, () => handle(20)),
  context.run({ requestId: 'B' }, () => handle(10)),
]);
log('outside');
console.log(seen); // [ 'B done', 'A done', '- outside' ]
```

Mỗi `run` tạo một "ngăn" riêng đi theo mọi promise, timer, callback sinh ra bên trong. Cơ chế liên quan tới [event loop](../../02-languages/javascript/20-event-loop.md).

| Phương thức | Ghi chú |
|---|---|
| `run(store, fn)` | Nên dùng: phạm vi rõ ràng |
| `getStore()` | `undefined` nếu ở ngoài `run` |
| `enterWith(store)` | Dễ rò ngữ cảnh sang việc khác, tránh |
| `AsyncLocalStorage.bind(fn)` | Giữ ngữ cảnh cho callback được gọi từ nơi khác (pool, queue tự viết) |

## 4. Server hoàn chỉnh

```ts
// chạy: node request-id.ts
import { createServer } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

const context = new AsyncLocalStorage<{ requestId: string }>();
const lines: string[] = [];
const log = (msg: string) => lines.push(JSON.stringify({ ...context.getStore(), msg }));

const VALID_ID = /^[\w-]{8,64}$/;

const server = createServer((req, res) => {
  const incoming = req.headers['x-request-id'];
  // chỉ nhận ID đúng định dạng, không thì tự sinh
  const requestId = typeof incoming === 'string' && VALID_ID.test(incoming) ? incoming : randomUUID();

  context.run({ requestId }, async () => {
    log('received');
    await new Promise((r) => setTimeout(r, 5));
    log('handled');
    res.setHeader('x-request-id', requestId);
    res.end();
  });
});

server.listen(0, async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const a = await fetch(url, { headers: { 'x-request-id': 'client-id-123' } });
  const b = await fetch(url, { headers: { 'x-request-id': '<script>' } });

  console.log(a.headers.get('x-request-id')); // client-id-123
  console.log(b.headers.get('x-request-id')!.length); // 36
  console.log(lines.filter((l) => l.includes('client-id-123')).length); // 2
  server.close();
});
```

Trả `x-request-id` cho client để người dùng báo lỗi kèm ID.

## 5. Trong NestJS

```ts
export const requestContext = new AsyncLocalStorage<{ requestId: string; userId?: string }>();

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const requestId = req.header('x-request-id') ?? randomUUID(); // nên validate như mục 4
    res.setHeader('x-request-id', requestId);
    requestContext.run({ requestId }, next);
  }
}

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('{*path}');
  }
}
```

Sau khi guard xác thực xong, bổ sung `userId`: `requestContext.getStore()!.userId = user.id`.

| Lựa chọn | Ghi chú |
|---|---|
| Tự viết như trên | Ít phụ thuộc |
| `nestjs-pino` | Đã tự gắn ngữ cảnh, dùng `assign()` |
| `nestjs-cls` | Thư viện quản lý ngữ cảnh đầy đủ |
| `@nestjs/observe` 0.3.31 | Gắn trace ID vào `ConsoleLogger` |
| Provider `Scope.REQUEST` | Tạo lại instance mỗi request, lan lên cả chuỗi phụ thuộc, tốn hơn |

## 6. Truyền ngữ cảnh ra ngoài

```ts
// HTTP
await fetch(url, { headers: { 'x-request-id': requestContext.getStore()?.requestId ?? randomUUID() } });

// Message queue: đặt trong metadata, consumer khôi phục
await queue.add('send-email', { orderId, meta: { requestId } });

async process(job: Job) {
  await requestContext.run({ requestId: job.data.meta.requestId }, () => this.handle(job));
}
```

Cron job không có request: tự sinh ID cho mỗi lần chạy.

`traceparent` có dạng `00-<trace-id 32 hex>-<span-id 16 hex>-<flags>`; OpenTelemetry tự truyền, không cần tự ghép.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Biến toàn cục cho request hiện tại | `AsyncLocalStorage` |
| Tin mọi `x-request-id` từ client | Validate độ dài và ký tự |
| Dùng request ID để phân quyền | Chỉ để tra cứu |
| Mất ngữ cảnh qua queue | Gửi kèm và khôi phục |
| Nhét cả object request vào store | Chỉ vài ID |

## 8. Câu hỏi phỏng vấn

> [!question]- AsyncLocalStorage giải quyết gì?
> Lưu dữ liệu theo chuỗi thực thi bất đồng bộ, tương tự thread-local ở ngôn ngữ đa luồng, để log ở tầng sâu vẫn biết request nào.

> [!question]- Theo dõi một request qua 5 service thế nào?
> Truyền `traceparent`/correlation ID qua mọi HTTP header và message, ghi vào log, gửi span về backend tracing.

## Tham khảo

- [Node.js: AsyncLocalStorage](https://nodejs.org/api/async_context.html)
- [NestJS: AsyncLocalStorage recipe](https://docs.nestjs.com/recipes/async-local-storage)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)

---

← [Structured logging: Nest Logger, Pino, Winston](02-structured-logging.md) · [Che dữ liệu nhạy cảm trong log](04-sensitive-data.md) →
