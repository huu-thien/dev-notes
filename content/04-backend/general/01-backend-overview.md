---
title: "Backend là gì"
status: done
---

# Backend là gì

> [!summary] Tóm tắt
> - **Backend** là phần chạy trên server: nhận request, xác thực, thực hiện **business logic**, đọc ghi dữ liệu, tích hợp dịch vụ khác.
> - Server là nơi **duy nhất đáng tin**: mọi kiểm tra quyền và dữ liệu phải làm ở đây, dù client đã làm.
> - Một request đi qua: DNS → TCP/TLS → CDN → load balancer → app → cache/database → queue. Mỗi chặng tốn thời gian và có kiểu lỗi riêng.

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

Vì sao không để client làm hết? Client chạy trên máy của người dùng: họ sửa được JavaScript, gọi thẳng API bằng `curl`, gửi giá tiền bằng 0. Database cũng không thể mở cho client vì ai cầm connection string là đọc được dữ liệu của mọi người. Backend tồn tại để đứng giữa: nhận ý định ("tôi muốn mua sản phẩm 42, số lượng 2"), tự tra giá, tự kiểm tra quyền và tồn kho, rồi mới ghi dữ liệu. Client gửi `price` thì server bỏ qua.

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
- **Database**: SQL (PostgreSQL, MySQL) hoặc NoSQL (MongoDB, DynamoDB). Đây là nơi giữ sự thật lâu dài.
- **Cache**: bản sao đọc nhanh, mất đi thì dựng lại được.
- **Queue và worker**: việc không cần kết quả ngay được ghi lại rồi xử lý sau.
- **API**: hợp đồng giữa client và server.
- **Authentication và authorization**: bạn là ai, bạn được làm gì.

Mỗi thành phần thêm vào là thêm một thứ có thể hỏng. Một app nhỏ chỉ cần một process và một database; CDN, cache, queue được thêm khi có vấn đề cụ thể (trang tĩnh tải chậm, một query đọc lặp lại, gửi email làm request lâu).

## 3. Hành trình của một request

Giả sử trình duyệt gọi `GET https://api.shop.example/orders/42`, lần đầu trong phiên.

```mermaid
sequenceDiagram
    participant C as Client
    participant DNS
    participant E as CDN / LB
    participant A as App
    participant D as Database
    C->>DNS: api.shop.example là IP nào?
    DNS-->>C: 203.0.113.10 (TTL 60s)
    C->>E: TCP handshake
    C->>E: TLS handshake
    C->>E: GET /orders/42
    E->>A: chuyển tiếp (connection đã mở sẵn)
    A->>A: middleware, auth, validate
    A->>D: lấy connection từ pool, SELECT
    D-->>A: row
    A-->>E: 200 + JSON
    E-->>C: 200
```

1. **DNS.** Client hỏi resolver (hệ điều hành, trình duyệt đều có cache). Kết quả sống theo TTL của record, vì vậy đổi IP không có hiệu lực tức thì: client còn giữ IP cũ cho tới khi hết TTL.
2. **TCP và TLS.** TCP cần một round trip để bắt tay, TLS 1.3 cần thêm một round trip nữa. Nếu client và server cách nhau 100 ms mỗi round trip thì đã mất khoảng 200 ms trước khi byte request đầu tiên được gửi. HTTP/3 chạy trên QUIC gộp hai bước này. Vì thế connection được giữ lại và dùng lại (**keep-alive**).
3. **CDN.** Edge gần người dùng tra cache theo cache key (thường là method, host, path, query). Hit thì trả ngay, origin không biết có request đó. Response theo từng người dùng như `/orders/42` phải đánh dấu `Cache-Control: private` hoặc `no-store` (xem [HTTP caching](../api-design/05-caching-etag.md)).
4. **Load balancer.** Thường kết thúc TLS tại đây, chọn một instance đang khoẻ, thêm `X-Forwarded-For` để app biết IP gốc. App chỉ tin header này khi request đến từ proxy của mình, vì client tự ghi được nó.
5. **App nhận byte.** Kernel xếp connection mới vào `accept` queue; Node (qua libuv) đọc byte, parser HTTP tách request line và header rồi phát sự kiện `request`. **Body chưa chắc đã đến đủ**: nó là một stream.
6. **Pipeline.** Middleware (request id, CORS, parse body) → xác thực → validate → controller → service → repository.
7. **Database.** App mượn một connection trong **connection pool**. Hết connection rỗi thì request đứng chờ ở đây, dù database đang rảnh CPU.
8. **Trả về.** Serialize sang JSON (tốn CPU với payload lớn), ghi header, gửi. Log và metric ghi lại status và thời gian. Việc phụ (email) đã được đưa vào queue ở bước 6, không nằm trên đường trả response.

Một ngân sách latency **minh hoạ** (số giả định, không phải số đo) cho request trên khi connection đã mở sẵn:

| Chặng | Thời gian |
|---|---|
| Mạng client → edge → app và ngược lại | 40 ms |
| Load balancer | 1 ms |
| Auth, validate | 2 ms |
| Chờ connection trong pool | 0 ms lúc rảnh, hàng trăm ms lúc nghẽn |
| Query có index | 3 ms |
| Serialize | 1 ms |

Bảng này cho thấy vì sao tối ưu code JavaScript từ 2 ms xuống 1 ms gần như vô nghĩa, còn một query thiếu index (3 ms thành 800 ms) hoặc pool cạn thì người dùng thấy ngay.

Lỗi ở mỗi chặng biểu hiện khác nhau:

| Triệu chứng | Chỗ nên xem |
|---|---|
| Không phân giải được tên | DNS |
| `ECONNREFUSED` | Không có process lắng nghe cổng đó |
| Lỗi certificate | TLS |
| `502 Bad Gateway` | Proxy nhận response hỏng hoặc connection tới app bị đóng |
| `503` | Không có instance khoẻ, hoặc app chủ động từ chối |
| `504 Gateway Timeout` | App quá chậm so với timeout của proxy |

Một nguyên nhân `502` ngắt quãng rất hay gặp: load balancer giữ connection idle lâu hơn app. AWS ALB mặc định idle timeout 60 giây, còn `server.keepAliveTimeout` của Node mặc định 5 giây. App đóng connection đúng lúc proxy vừa gửi request mới lên đó, proxy nhận reset và trả `502`. Cách sửa: đặt `keepAliveTimeout` của app **lớn hơn** idle timeout của proxy.

## 4. Server tối thiểu

Đoạn sau đủ cả routing, đọc body dạng stream và giới hạn kích thước, là những việc framework làm thay bạn.

```ts
// run: minimal-server.ts
import { createServer, type IncomingMessage } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

const todos = [{ id: 1, title: 'Học backend' }];

async function readJson(req: IncomingMessage, limit = 1024) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { // body đến theo từng chunk
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Request-Id', randomUUID());
  const send = (status: number, body: unknown) =>
    void res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');

  try {
    if (req.method === 'GET' && pathname === '/todos') return send(200, todos);
    if (req.method === 'POST' && pathname === '/todos') {
      const { title } = await readJson(req);
      if (typeof title !== 'string' || !title) return send(422, { title: 'title is required' });
      const todo = { id: todos.length + 1, title };
      todos.push(todo);
      return send(201, todo);
    }
    send(404, { title: 'Not Found' });
  } catch (e) {
    const status = (e as { status?: number }).status ?? (e instanceof SyntaxError ? 400 : 500);
    send(status, { title: (e as Error).message });
  }
});

server.listen(0);
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const post = (body: string) => fetch(`${base}/todos`, { method: 'POST', body });

console.log(await (await fetch(`${base}/todos`)).text()); // [{"id":1,"title":"Học backend"}]
console.log((await post('{"title":"Đọc HTTP"}')).status); // 201
console.log((await post('{}')).status); // 422
console.log((await post('{oops')).status); // 400
console.log((await fetch(`${base}/x`)).status); // 404
server.close();
```

Chú ý `try/catch` bao toàn bộ handler: trong callback `async`, một lỗi không bắt sẽ thành unhandled rejection, mặc định làm sập process, và mọi request khác đang chạy cùng mất theo.

Framework thêm routing khai báo, validation, DI, cấu trúc module lên trên phần này.

## 5. Middleware, routing, pipeline

**Middleware** là hàm nằm giữa request và handler. Nó sửa `req`/`res`, kết thúc response, hoặc gọi `next()` để đi tiếp. Lý do tồn tại: request id, log, CORS, xác thực cần cho hàng trăm route, chép vào từng handler thì sớm muộn có route quên.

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

Cơ chế là recursion: `next()` chính là lời gọi middleware thứ `i + 1`, nên code trước `await next()` chạy trên đường vào, code sau chạy trên đường ra. Hai hệ quả:

- **Thứ tự đăng ký là hành vi.** Đặt `auth` sau `handler` thì auth không bao giờ chạy.
- **Quên `await next()`** thì `logger` ghi `out` trước khi handler xong, thời gian đo được sai và lỗi của handler không đi qua `try/catch` của nó.

Demo trên là kiểu "onion" (Koa). Express dùng `(req, res, next)` theo thứ tự đăng ký; `next()` không trả về promise nên không "bọc" handler bất đồng bộ theo cách trên, và lỗi đi tới middleware 4 tham số. Chi tiết ở [Express và Fastify](../nodejs/12-express-fastify.md).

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

Sở dĩ tách ra vì mỗi loại có thông tin khác nhau: guard biết handler nào sắp chạy (đọc được metadata như role yêu cầu), middleware thì chưa. Guard chạy trước pipe, nên người không có quyền bị từ chối trước khi tốn công validate. Chi tiết ở [Request lifecycle](../nestjs/05-request-lifecycle.md).

**Routing** ánh xạ method + path tới handler, và nên nhóm theo tài nguyên (Express `Router`, NestJS controller + module). Route tĩnh và route có tham số có thể chồng nhau: trong Express, `/users/:id` đăng ký trước `/users/me` sẽ nuốt mất `me`.

## 6. Mô hình xử lý đồng thời

Phần lớn thời gian của một request là **chờ I/O** (database, mạng). Các mô hình khác nhau ở cách chờ.

| Mô hình | Ví dụ | Khi chờ I/O | Giới hạn |
|---|---|---|---|
| Thread/process mỗi request | PHP-FPM, servlet truyền thống | Thread đứng chờ | Số worker: 50 worker đều chờ thì request thứ 51 phải xếp hàng |
| Event loop | Node.js, Nginx | Đăng ký callback rồi làm việc khác | Việc CPU nặng chặn cả loop |
| Green thread | Go goroutine, Java virtual thread | Runtime tạm dừng goroutine, thread OS chạy cái khác | Code vẫn viết tuần tự; vẫn có race condition |
| async/await trên thread pool | ASP.NET Core | Trả thread về pool | Gọi blocking trong code async làm cạn pool |

Điểm yếu của event loop thấy rõ khi chạy thử: một request tính toán 200 ms làm một request "nhẹ" đến cùng lúc cũng phải đợi 200 ms.

```ts
// run: blocking.ts
const start = Date.now();
const elapsed = () => Math.round((Date.now() - start) / 100) * 100;

const light = () => new Promise<void>((done) => setTimeout(() => { console.log('nhẹ xong lúc', elapsed()); done(); }, 0));
const heavy = () => { while (Date.now() - start < 200); console.log('nặng xong lúc', elapsed()); };

const pending = light(); // đã tới hạn ngay, nhưng phải đợi call stack rỗng
heavy();
await pending;
// nặng xong lúc 200
// nhẹ xong lúc 200
```

Xem [Event loop](../../02-languages/javascript/20-event-loop.md); cách đưa việc CPU ra ngoài ở [Stateless và scaling](./03-stateless-scaling.md#7-việc-nặng-cpu-và-nhiều-core).

**Event-driven**: thành phần phát sự kiện, thành phần khác phản ứng. Trong một process là `EventEmitter` (gọi listener đồng bộ, process tắt là mất sự kiện chưa xử lý), giữa các service là message broker, xem [Queue](./05-queue-async.md).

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

> [!question]- Chuyện gì xảy ra khi gõ một URL rồi Enter
> DNS → TCP (hoặc QUIC) và TLS → CDN → load balancer → app (middleware, auth, validate, service) → cache/database → serialize → response. Nêu thêm chỗ nào cache được và lỗi ở mỗi chặng trông ra sao.

> [!question]- Vì sao validate ở frontend rồi vẫn phải validate ở backend
> Client nằm ngoài tầm kiểm soát: người dùng có thể gọi API bằng công cụ bất kỳ. Validate frontend chỉ để trải nghiệm tốt.

> [!question]- Middleware là gì
> Hàm trung gian trong chuỗi xử lý request. Trong Express có loại application-level, router-level, error-handling, built-in (`express.json()`) và third-party.

> [!question]- `502` khác `504` thế nào
> Cả hai do proxy trả về. `502`: nhận được thứ không hợp lệ từ upstream (connection bị reset, app sập giữa chừng). `504`: upstream không trả lời kịp timeout của proxy.

## 9. Cấu hình và ngữ cảnh request

**Cấu hình** nằm ngoài code (biến môi trường, secret manager) để cùng một bản build chạy được ở nhiều môi trường. Kiểm tra lúc khởi động để lỗi lộ ra ngay khi deploy, thay vì ba giờ sau khi có request đầu tiên chạm tới biến bị thiếu:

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

**Request context** (request id, user) cần ở tận tầng repository để ghi log. Không dùng biến toàn cục được: hai request xen kẽ nhau tại mỗi `await`, request sau ghi đè giá trị của request trước. `AsyncLocalStorage` gắn một store vào **chuỗi async** bắt đầu từ `run()`; mọi promise, timer tạo ra trong chuỗi đó đọc đúng store của mình:

```ts
// run: context.ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const context = new AsyncLocalStorage<{ requestId: string }>();
const log = (msg: string) => console.log(`[${context.getStore()?.requestId}] ${msg}`);

let globalId = '';
const handle = (requestId: string, ms: number) =>
  context.run({ requestId }, async () => {
    globalId = requestId;
    await sleep(ms);
    log(`done, biến toàn cục đang là ${globalId}`);
  });

await Promise.all([handle('a', 20), handle('b', 5)]);
// [b] done, biến toàn cục đang là b
// [a] done, biến toàn cục đang là b
```

Request `a` đọc biến toàn cục thì thấy `b`, còn `context.getStore()` vẫn đúng. Xem thêm [Request context](../logging/03-request-context.md).

## Tham khảo

- [Node.js http](https://nodejs.org/api/http.html)
- [NestJS Request lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Express: using middleware](https://expressjs.com/en/guide/using-middleware.html)

---

Bài sau: [MVC và layered architecture](./02-mvc-layered-architecture.md)
