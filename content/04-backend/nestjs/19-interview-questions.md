---
title: "NestJS: câu hỏi phỏng vấn"
status: done
---

# Câu hỏi phỏng vấn NestJS

> [!summary] Cách dùng
> Tự trả lời trước khi mở đáp án. Mỗi mục có link về bài chi tiết. Trọng tâm hay bị hỏi: DI và scope, request lifecycle, transaction/N+1, testing.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. DI và module](#2-di-và-module)
- [3. Request lifecycle](#3-request-lifecycle)
- [4. Dữ liệu](#4-dữ-liệu)
- [5. Xử lý nền và giao tiếp](#5-xử-lý-nền-và-giao-tiếp)
- [6. Testing và production](#6-testing-và-production)
- [7. Đọc code đoán kết quả](#7-đọc-code-đoán-kết-quả)

## 1. Nền tảng

> [!question]- NestJS là gì, tại sao dùng?
> Framework Node.js trên TypeScript cho ứng dụng server-side có cấu trúc, kết hợp OOP, FP, FRP. Lợi ích: module hoá, DI, type checking, tích hợp nhiều hệ thống (REST, GraphQL, microservices), chạy trên Express hoặc Fastify. [Bài 01](./01-introduction.md)

> [!question]- Module, controller, provider khác nhau thế nào?
> Module đóng gói và khai báo dependency; controller xử lý request; provider (service, repository…) chứa nghiệp vụ và được DI tiêm. [Bài 02](./02-modules-controllers-providers.md)

> [!question]- Service dùng làm gì?
> Chứa logic nghiệp vụ, thao tác dữ liệu, được controller (hoặc consumer, gateway) gọi.

> [!question]- NestJS 12 thay đổi gì đáng chú ý?
> Core sang ESM, Standard Schema cho validate/serialize/config, Vitest cho project ESM, hook chạy theo tầng dependency, NATS v3, bỏ `subscriptions-transport-ws` và `HealthIndicator` cũ. [Bài 01](./01-introduction.md#6-có-gì-mới-trong-nestjs-12)

## 2. DI và module

> [!question]- DI container của Nest hoạt động ra sao?
> Quét module, đăng ký provider theo token, đọc `design:paramtypes`/`@Inject` để biết cần gì, resolve dependency trước rồi mới `new`, giữ instance singleton để dùng lại. Metadata kiểu do bước biên dịch sinh ra, nên interface (bị xoá) cần token riêng. [Bài 03](./03-dependency-injection.md)

> [!question]- Kể các loại custom provider.
> `useClass`, `useValue`, `useFactory` (có `inject`, có thể async), `useExisting`.

> [!question]- Ba scope và hệ quả?
> Singleton (một instance cho app), request (mới cho mỗi request), transient (mỗi nơi inject một instance). Request scope lan ngược lên provider và controller dùng nó, tăng chi phí mỗi request và các class đó không còn chạy lifecycle hook.

> [!question]- "Nest can't resolve dependencies" debug thế nào?
> Đọc tên provider và vị trí tham số; kiểm tra `providers`, `exports`, `imports`, `@Injectable`, `import type`, token cho interface, circular dependency.

> [!question]- @Global() có nên dùng nhiều?
> Không. Chỉ cho hạ tầng dùng khắp nơi, vì làm mờ quan hệ dependency.

> [!question]- Dynamic module, forRoot và forFeature?
> Module sinh từ tham số. `forRoot` cấu hình một lần; `forFeature` đăng ký phần theo tính năng. [Bài 04](./04-dynamic-modules-and-lifecycle.md)

> [!question]- Kể lifecycle hook.
> `onModuleInit`, `onApplicationBootstrap`, `onModuleDestroy`, `beforeApplicationShutdown`, `onApplicationShutdown`. Hook tắt theo signal cần `enableShutdownHooks()`.

## 3. Request lifecycle

> [!question]- Thứ tự thực thi?
> Middleware → guard → interceptor (trước) → pipe → handler → interceptor (sau) → filter (khi lỗi). Vì vậy guard thấy body chưa validate, và cache hit ở interceptor bỏ qua pipe lẫn handler. [Bài 05](./05-request-lifecycle.md)

> [!question]- Middleware là gì, đăng ký thế nào?
> Hàm hoặc class chạy trước route handler (logging, xác thực thô, request id). Đăng ký bằng `configure(consumer)` hoặc `app.use`.

> [!question]- Guard khác middleware và interceptor?
> Guard trả lời "được vào không" và biết handler; middleware không biết handler; interceptor bọc trước và sau.

> [!question]- Pipe dùng khi nào?
> Ép kiểu và validate tham số trước khi vào handler.

> [!question]- Exception filter là gì?
> Bắt lỗi chưa xử lý trong pipeline và chuyển thành response với status, message phù hợp; gắn theo route, controller hoặc global.

> [!question]- Đăng ký global bằng useGlobalX khác APP_X?
> `APP_X` nằm trong DI nên inject được dependency.

> [!question]- Validate request body thế nào?
> `ValidationPipe` + class-validator, hoặc `StandardSchemaValidationPipe` + Zod; bật loại field thừa để chống mass assignment. [Bài 06](./06-validation-and-serialization.md)

## 4. Dữ liệu

> [!question]- Tích hợp TypeORM thế nào?
> Cài `@nestjs/typeorm typeorm` và driver, `forRootAsync`, `forFeature`, `@InjectRepository`. [Bài 08](./08-typeorm.md)

> [!question]- TypeORM 1.0 phá vỡ gì?
> Bỏ `Connection` và hàm global, `where` chứa `undefined` ném lỗi, `select`/`relations` dạng object, bỏ `sqlite3`.

> [!question]- Prisma, Drizzle, TypeORM chọn cái nào?
> Theo nhu cầu: DX và kiểu (Prisma), sát SQL (Drizzle), repository/OOP (TypeORM). [Bài 09](./09-prisma-drizzle-mongoose.md)

> [!question]- Transaction đúng cách?
> Mọi lệnh qua cùng `manager`/`tx`/`session`; transaction ngắn, không gọi mạng bên trong. [Bài 10](./10-transactions-migrations-n-plus-one.md)

> [!question]- Chống bán quá tồn kho?
> Update có điều kiện, `FOR UPDATE`, hoặc optimistic lock.

> [!question]- N+1 là gì?
> Một query danh sách kèm N query quan hệ; sửa bằng join hoặc nạp theo lô.

> [!question]- Cache ở đâu, invalidate thế nào?
> Cache-aside trên Redis, TTL tính bằng ms, xoá key sau commit. Vẫn còn race giữa lần đọc chậm và lần xoá nên TTL là giới hạn trên của dữ liệu cũ; `wrap` gộp các lần miss trong một instance để chống stampede. [Bài 11](./11-caching.md)

## 5. Xử lý nền và giao tiếp

> [!question]- Khi nào dùng BullMQ thay vì EventEmitter?
> Khi việc phải sống qua restart, cần retry, hoặc chạy ở process khác. BullMQ ghi job vào Redis; EventEmitter chỉ là lời gọi hàm trong bộ nhớ. [Bài 12](./12-queues-scheduling-events.md)

> [!question]- Job chạy hai lần thì sao?
> Bình thường với at-least-once: worker giữ lock trên job, không gia hạn được (chết hoặc event loop bị chặn) thì job bị coi là stalled và chạy lại. Thiết kế idempotent: khoá duy nhất cùng transaction với tác dụng nghiệp vụ, idempotency key cho dịch vụ ngoài.

> [!question]- Cron trên nhiều instance?
> `@Cron` chạy trên mọi instance. Dùng distributed lock (`@nestjs/locks`), job scheduler của queue, hoặc scheduler ngoài app.

> [!question]- Upload file lớn?
> Stream bằng `pipeline()` để có backpressure, hoặc presigned URL lên object storage; giới hạn kích thước ngay lúc nhận, kiểm tra magic number, không dùng tên file của client. [Bài 13](./13-file-upload-and-streaming.md)

> [!question]- Bảo vệ route bằng JWT?
> Guard global verify chữ ký, thuật toán và `exp`, gán `req.user`; `@Public()` cho route mở. Payload chỉ được ký chứ không encrypt, và token còn hiệu lực tới khi hết hạn. [Bài 14](./14-auth-and-security.md)

> [!question]- GraphQL là gì, tích hợp vào Nest thế nào?
> Ngôn ngữ truy vấn và runtime cho API, client chọn đúng dữ liệu cần. Cài `@nestjs/graphql` cùng driver, cấu hình module, viết resolver theo code-first hoặc schema-first. [Bài 15](./15-websockets-microservices-cqrs.md#5-graphql)

> [!question]- Microservices là gì, Nest hỗ trợ ra sao?
> Kiến trúc tách thành dịch vụ nhỏ deploy độc lập. Nest cung cấp transport TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC với `@MessagePattern` và `@EventPattern`. Đảm bảo giao hàng do transport quyết định: RabbitMQ mặc định `noAck: true` nên consumer crash là mất message. [Bài 15](./15-websockets-microservices-cqrs.md#3-microservices)

> [!question]- Làm tài liệu API?
> `@nestjs/swagger` và CLI plugin. [Bài 16](./16-openapi.md)

## 6. Testing và production

> [!question]- Viết test trong Nest thế nào?
> `Test.createTestingModule` dựng DI container thật, override provider; Vitest/Jest cho unit, Supertest cho e2e (nhớ lặp lại cấu hình của `main.ts`), database thật cho integration. [Bài 17](./17-testing.md)

> [!question]- Deploy cần chú ý gì?
> Build trước, image nhiều stage, chạy `node` trực tiếp để nhận `SIGTERM`, `enableShutdownHooks()`, liveness không phụ thuộc DB, migration chạy riêng. [Bài 18](./18-performance-and-deployment.md)

> [!question]- API chậm, bạn làm gì đầu tiên?
> Đo: trace và log query để biết thời gian nằm ở đâu. CPU thấp mà chậm là đang chờ I/O hoặc connection pool; event loop delay cao là đang bị code đồng bộ chặn.

## 7. Đọc code đoán kết quả

**Câu 1**

```ts
@Get(':id') one() { return 'one'; }
@Get('search') search() { return 'search'; }
// GET /search
```

> [!question]- Đáp án
> `'one'`: route `:id` khai trước nên khớp trước (Express).

**Câu 2**

```ts
@Get()
find(@Res() res: Response) {
  return { ok: true };
}
```

> [!question]- Đáp án
> Request treo: dùng `@Res()` không `passthrough` thì phải tự gửi response.

**Câu 3**

```ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice({ transport: Transport.TCP });
app.useGlobalPipes(new ValidationPipe());
// message tới @MessagePattern có được validate không?
```

> [!question]- Đáp án
> Không, vì hybrid app không inherit cấu hình global nếu thiếu `inheritAppConfig: true`.

**Câu 4**

```ts
await this.dataSource.transaction(async (manager) => {
  await this.orders.save(order);      // this.orders là repository được inject
  throw new Error('fail');
});
```

> [!question]- Đáp án
> `order` **vẫn được lưu**: repository inject dùng kết nối khác, nằm ngoài transaction.

**Câu 5**

```ts
await cache.set('k', 1, 60);
await sleep(1000);
console.log(await cache.get('k'));
```

> [!question]- Đáp án
> `undefined`: TTL là 60 **mili giây**.

**Câu 6**

```ts
await queue.add('charge', { orderId: 7 }, { jobId: 'charge-7', attempts: 1 });
// job chạy lỗi, nằm ở failed; một phút sau gọi lại đúng dòng trên
```

> [!question]- Đáp án
> Không có gì chạy: job `failed` còn giữ lại vẫn chiếm `jobId`, lần `add` sau bị bỏ qua. Dùng `job.retry()` hoặc xoá job cũ.

**Câu 7**

```ts
@Get()
@UseInterceptors(CacheInterceptor)
myOrders(@Req() req) {
  return this.orders.findByUser(req.user.id);   // route GET /orders/mine
}
// user A gọi, sau đó user B gọi
```

> [!question]- Đáp án
> B nhận đơn của A (trong thời gian TTL): key mặc định là URL, không chứa user. Guard vẫn chạy nhưng chỉ chứng minh B đã đăng nhập.

## Tham khảo

- [NestJS documentation](https://docs.nestjs.com/)

---

Bài trước: [Hiệu năng và deploy](./18-performance-and-deployment.md) · Về đầu: [Giới thiệu](./01-introduction.md)
