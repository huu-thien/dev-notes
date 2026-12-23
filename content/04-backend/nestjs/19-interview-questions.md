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
> Module đóng gói và khai báo phụ thuộc; controller xử lý request; provider (service, repository…) chứa nghiệp vụ và được DI tiêm. [Bài 02](./02-modules-controllers-providers.md)

> [!question]- Service dùng làm gì?
> Chứa logic nghiệp vụ, thao tác dữ liệu, được controller (hoặc consumer, gateway) gọi.

> [!question]- NestJS 12 thay đổi gì đáng chú ý?
> Core sang ESM, Standard Schema cho validate/serialize/config, Vitest cho project ESM, hook chạy theo tầng phụ thuộc, NATS v3, bỏ `subscriptions-transport-ws` và `HealthIndicator` cũ. [Bài 01](./01-introduction.md#6-có-gì-mới-trong-nestjs-12)

## 2. DI và module

> [!question]- DI container của Nest hoạt động ra sao?
> Quét module, đăng ký provider theo token, đọc `design:paramtypes`/`@Inject`, resolve dependency trước rồi `new`, cache singleton. [Bài 03](./03-dependency-injection.md)

> [!question]- Kể các loại custom provider.
> `useClass`, `useValue`, `useFactory` (có `inject`, có thể async), `useExisting`.

> [!question]- Ba scope và hệ quả?
> Singleton, request, transient. Request scope lan ngược lên controller và tăng chi phí mỗi request.

> [!question]- "Nest can't resolve dependencies" debug thế nào?
> Đọc tên provider và vị trí tham số; kiểm tra `providers`, `exports`, `imports`, `@Injectable`, `import type`, token cho interface, vòng phụ thuộc.

> [!question]- @Global() có nên dùng nhiều?
> Không. Chỉ cho hạ tầng dùng khắp nơi, vì làm mờ quan hệ phụ thuộc.

> [!question]- Dynamic module, forRoot và forFeature?
> Module sinh từ tham số. `forRoot` cấu hình một lần; `forFeature` đăng ký phần theo tính năng. [Bài 04](./04-dynamic-modules-and-lifecycle.md)

> [!question]- Kể lifecycle hook.
> `onModuleInit`, `onApplicationBootstrap`, `onModuleDestroy`, `beforeApplicationShutdown`, `onApplicationShutdown`. Hook tắt theo signal cần `enableShutdownHooks()`.

## 3. Request lifecycle

> [!question]- Thứ tự thực thi?
> Middleware → guard → interceptor → pipe → handler → interceptor → filter (khi lỗi). [Bài 05](./05-request-lifecycle.md)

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
> Cache-aside trên Redis, TTL tính bằng ms, xoá key sau commit, chống stampede. [Bài 11](./11-caching.md)

## 5. Xử lý nền và giao tiếp

> [!question]- Khi nào dùng BullMQ thay vì EventEmitter?
> Khi cần bền, retry, chạy ở process khác. [Bài 12](./12-queues-scheduling-events.md)

> [!question]- Job chạy hai lần thì sao?
> Thiết kế idempotent: khoá duy nhất, idempotency key.

> [!question]- Cron trên nhiều instance?
> Distributed lock hoặc job scheduler của queue.

> [!question]- Upload file lớn?
> Stream hoặc presigned URL, giới hạn kích thước, kiểm tra magic number. [Bài 13](./13-file-upload-and-streaming.md)

> [!question]- Bảo vệ route bằng JWT?
> Guard global verify token, `@Public()` cho route mở. [Bài 14](./14-auth-and-security.md)

> [!question]- GraphQL là gì, tích hợp vào Nest thế nào?
> Ngôn ngữ truy vấn và runtime cho API, client chọn đúng dữ liệu cần. Cài `@nestjs/graphql` cùng driver, cấu hình module, viết resolver theo code-first hoặc schema-first. [Bài 15](./15-websockets-microservices-cqrs.md#5-graphql)

> [!question]- Microservices là gì, Nest hỗ trợ ra sao?
> Kiến trúc tách thành dịch vụ nhỏ deploy độc lập. Nest cung cấp transport TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC với `@MessagePattern` và `@EventPattern`. [Bài 15](./15-websockets-microservices-cqrs.md#3-microservices)

> [!question]- Làm tài liệu API?
> `@nestjs/swagger` và CLI plugin. [Bài 16](./16-openapi.md)

## 6. Testing và production

> [!question]- Viết test trong Nest thế nào?
> `Test.createTestingModule`, override provider, Vitest/Jest cho unit, Supertest cho e2e, database thật cho integration. [Bài 17](./17-testing.md)

> [!question]- Deploy cần chú ý gì?
> Build trước, image nhiều stage, chạy `node` trực tiếp, health check, graceful shutdown, migration riêng. [Bài 18](./18-performance-and-deployment.md)

> [!question]- API chậm, bạn làm gì đầu tiên?
> Đo: trace và log query để biết thời gian nằm ở đâu.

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
> Không, vì hybrid app không kế thừa cấu hình global nếu thiếu `inheritAppConfig: true`.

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

## Tham khảo

- [NestJS documentation](https://docs.nestjs.com/)

---

Bài trước: [Hiệu năng và deploy](./18-performance-and-deployment.md) · Về đầu: [Giới thiệu](./01-introduction.md)
