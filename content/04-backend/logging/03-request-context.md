---
title: "Request context: correlation ID và AsyncLocalStorage"
status: done
---

# Request context: correlation ID và AsyncLocalStorage

> [!summary] Tóm tắt
> - Server xử lý xen kẽ nhiều request, log trộn vào nhau. **Request ID** gom chúng lại.
> - **`AsyncLocalStorage`** (`node:async_hooks`) gắn một store vào chuỗi async: callback thấy store của **nơi nó được đăng ký**, không phải nơi nó được kích hoạt.
> - ID phải **truyền tiếp** qua HTTP header và message queue. Chuẩn liên service là `traceparent` (W3C Trace Context).

## Mục lục

- [1. Vấn đề](#1-vấn-đề)
- [2. Vì sao không dùng biến toàn cục](#2-vì-sao-không-dùng-biến-toàn-cục)
- [3. AsyncLocalStorage](#3-asynclocalstorage)
- [4. Server hoàn chỉnh](#4-server-hoàn-chỉnh)
- [5. Trong NestJS](#5-trong-nestjs)
- [6. Truyền context ra ngoài](#6-truyền-context-ra-ngoài)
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
| `correlationId` | Một business flow qua nhiều service và message |
| `traceId` / `spanId` | Chuẩn của [tracing](07-tracing-opentelemetry.md) |

Đã có OpenTelemetry thì dùng `trace_id` làm correlation ID.

## 2. Vì sao không dùng biến toàn cục

Node chạy JavaScript trên một thread, nên dễ nghĩ biến toàn cục là an toàn. Sai ở chỗ mỗi `await` là một điểm nhường: request khác chạy xen vào trước khi hàm của bạn được tiếp tục.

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

A ghi `'A'`, nhường; B ghi `'B'`, nhường; A quay lại đọc được `'B'`. Truyền `requestId` qua tham số thì đúng, nhưng mọi hàm ở mọi layer phải nhận thêm một tham số chỉ để log.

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

### Context đi theo bằng cách nào

Runtime giữ một "context hiện tại". `run(store, fn)` đặt context đó thành `store`, chạy `fn`, rồi khôi phục giá trị cũ. Phần còn lại là quy tắc chụp và khôi phục:

1. Khi code tạo ra một việc chạy sau (phần sau `await`, callback của `.then`, `setTimeout`, I/O callback), runtime **chụp** context hiện tại và gắn vào việc đó.
2. Khi event loop chạy việc đó, runtime đặt lại context đã chụp, chạy xong thì trả lại.

Trace ví dụ trên: `run('A')` gọi `handle`, `setTimeout` được tạo khi context là A nên timer và continuation sau `await` mang A. `run('A')` trả về ngay (một promise pending), context ngoài quay về rỗng; `run('B')` làm tương tự với B. 10 ms sau timer B chạy, context được đặt thành B, `log` đọc B. Store không nằm trong biến mà ai đó có thể ghi đè giữa chừng; mỗi continuation tự mang bản tham chiếu của mình.

Từ Node 24, `AsyncLocalStorage` mặc định được implement bằng `AsyncContextFrame` của V8 (context được lưu kèm continuation trong engine), hiệu quả hơn cách cũ dựa trên hook của `async_hooks`. API và kết quả như nhau.

### Nơi đăng ký, không phải nơi kích hoạt

Hệ quả của quy tắc 1: callback mang context của **lúc nó được tạo**. Một worker loop, connection pool hay event emitter được tạo lúc khởi động sẽ không thấy context của request đẩy việc vào.

```ts
// chạy: node als-bind.ts
import { AsyncLocalStorage } from 'node:async_hooks';

const context = new AsyncLocalStorage<string>();
const jobs: Array<() => void> = [];
const seen: string[] = [];

// "worker" được tạo ngoài mọi request
setTimeout(() => jobs.forEach((job) => job()), 10);

context.run('A', () => jobs.push(() => seen.push(context.getStore() ?? '-')));
context.run('B', () => jobs.push(AsyncLocalStorage.bind(() => seen.push(context.getStore() ?? '-'))));

await new Promise((r) => setTimeout(r, 30));
console.log(seen); // [ '-', 'B' ]
```

Job của A được **gọi** bởi timer không có context nên thấy rỗng. Job của B được `bind` nên mang context lúc bind. Đây là nguyên nhân thường gặp khi `getStore()` bỗng `undefined`: thư viện tự xếp hàng callback. Cách dò theo tài liệu Node: in `getStore()` sau từng call nghi ngờ; sửa bằng `bind`, `AsyncResource`, hoặc promisify API kiểu callback.

| Method | Ghi chú |
|---|---|
| `run(store, fn)` | Nên dùng: phạm vi rõ ràng |
| `getStore()` | `undefined` nếu không có context |
| `enterWith(store)` | Đổi context cho phần còn lại của lượt chạy sync hiện tại; dễ rò sang việc khác |
| `AsyncLocalStorage.bind(fn)` | Cố định context hiện tại cho `fn` |
| `AsyncLocalStorage.snapshot()` | Chụp context, trả về hàm để chạy việc bất kỳ trong context đó |

Store là **một object được chia sẻ bằng reference** trong toàn bộ chuỗi: gán `store.userId` ở guard thì service phía sau thấy ngay. Cũng vì thế đừng nhét object lớn vào store: nó sống tới khi continuation cuối cùng còn giữ context bị giải phóng, một timer dài trong request giữ luôn cả store.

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
  // chỉ nhận ID đúng format, không thì tự sinh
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

Validate ID vì header do client gửi: không giới hạn thì client chèn được chuỗi khổng lồ vào mọi dòng log, hoặc dùng lại ID của người khác để làm nhiễu điều tra. Trả `x-request-id` cho client để người dùng báo lỗi kèm ID.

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

`run(store, next)` bọc toàn bộ phần còn lại của request (guard, interceptor, handler, service), vì tất cả đều được gọi từ bên trong `next`. Sau khi guard xác thực xong, bổ sung `userId`: `requestContext.getStore()!.userId = user.id`.

| Lựa chọn | Ghi chú |
|---|---|
| Tự viết như trên | Ít dependency |
| `nestjs-pino` | Đã tự gắn context, dùng `assign()` |
| `nestjs-cls` | Library quản lý context đầy đủ |
| `@nestjs/observe` 0.3.31 | Gắn trace ID vào `ConsoleLogger` |
| Provider `Scope.REQUEST` | Tạo lại instance mỗi request, lan lên cả chuỗi dependency, tốn hơn |

## 6. Truyền context ra ngoài

`AsyncLocalStorage` chỉ sống trong một process. Qua network hay queue, bạn phải ghi ID vào message và dựng context mới ở đầu bên kia.

```ts
// HTTP
await fetch(url, { headers: { 'x-request-id': requestContext.getStore()?.requestId ?? randomUUID() } });

// Message queue: đặt trong payload/metadata, consumer khôi phục
await queue.add('send-email', { orderId, meta: { requestId } });

// trong class consumer
async process(job: Job) {
  await requestContext.run({ requestId: job.data.meta.requestId }, () => this.handle(job));
}
```

Cron job không có request: tự sinh ID cho mỗi lần chạy.

`traceparent` có dạng `00-<trace-id 32 hex>-<parent-id 16 hex>-<flags>`; OpenTelemetry tự truyền, không cần tự ghép. Cấu trúc từng field ở [bài tracing](07-tracing-opentelemetry.md#2-traceparent). OpenTelemetry trong Node cũng dùng `AsyncLocalStorage` để giữ span đang active, nên các quy tắc mất context ở trên áp dụng cho cả trace.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Biến toàn cục cho request hiện tại | `AsyncLocalStorage` |
| `enterWith` trong handler dùng chung | `run` |
| Tin mọi `x-request-id` từ client | Validate độ dài và ký tự |
| Dùng request ID để authorization | Chỉ để tra cứu |
| Mất context qua queue | Gửi kèm và khôi phục |
| Nhét cả object request vào store | Chỉ vài ID |

## 8. Câu hỏi phỏng vấn

> [!question]- AsyncLocalStorage giải quyết gì?
> Lưu dữ liệu theo chuỗi async, tương tự thread-local ở ngôn ngữ multithread, để log ở layer sâu vẫn biết request nào mà không truyền tham số.

> [!question]- Vì sao `getStore()` trả `undefined` trong một callback?
> Callback được tạo hoặc đăng ký ngoài `run` (listener, pool, queue khởi tạo lúc boot). Context gắn theo lúc tạo, không theo lúc gọi. Dùng `bind` hoặc `AsyncResource`.

> [!question]- Theo dõi một request qua 5 service thế nào?
> Truyền `traceparent`/correlation ID qua mọi HTTP header và message, ghi vào log, gửi span về backend tracing.

## Tham khảo

- [Node.js: AsyncLocalStorage](https://nodejs.org/api/async_context.html)
- [Node.js 24.0.0 release notes](https://nodejs.org/en/blog/release/v24.0.0)
- [NestJS: AsyncLocalStorage recipe](https://docs.nestjs.com/recipes/async-local-storage)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)

---

← [Structured logging: Nest Logger, Pino, Winston](02-structured-logging.md) · [Che dữ liệu nhạy cảm trong log](04-sensitive-data.md) →
