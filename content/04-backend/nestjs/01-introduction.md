---
title: "NestJS: giới thiệu và bắt đầu (NestJS 12)"
status: done
---

# NestJS: giới thiệu và bắt đầu

> [!summary] Tóm tắt
> - NestJS là framework backend cho Node.js, viết bằng TypeScript, tổ chức code theo **module → controller → provider** và nối chúng bằng **Dependency Injection (DI)**.
> - Nest không tự làm HTTP server: nó chạy trên **Express 5** (mặc định) hoặc **Fastify 5** qua một lớp adapter.
> - Loạt bài này áp dụng cho **NestJS 12** (`@nestjs/core` 12.7.6, phát hành 2026-12-22). Thay đổi lớn nhất so với 11: package core chuyển sang **ESM**, validate bằng **Standard Schema** (Zod, Valibot…), project ESM mới dùng **Vitest**.

## Mục lục

- [1. NestJS giải quyết vấn đề gì](#1-nestjs-giải-quyết-vấn-đề-gì)
- [2. Lộ trình học](#2-lộ-trình-học)
- [3. Tạo project](#3-tạo-project)
- [4. Ba khối cơ bản](#4-ba-khối-cơ-bản)
- [5. Bootstrap trong main.ts](#5-bootstrap-trong-maints)
- [6. Có gì mới trong NestJS 12](#6-có-gì-mới-trong-nestjs-12)
- [7. Nâng cấp từ 11 lên 12](#7-nâng-cấp-từ-11-lên-12)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. NestJS giải quyết vấn đề gì

Với Express thuần, mỗi team tự nghĩ ra cách chia thư mục, cách truyền dependency, chỗ đặt validation và xử lý lỗi. Project lớn lên thì mỗi nơi một kiểu. Nest đưa ra **một kiến trúc có sẵn**: mỗi loại việc có một chỗ.

| Việc | Express thuần | NestJS |
|---|---|---|
| Chia tính năng | Tự quy ước | `@Module()` |
| Nhận request | `router.get(...)` | `@Controller()` + `@Get()` |
| Nghiệp vụ | Hàm hoặc class tự `new` | Provider do DI container tạo |
| Xác thực, phân quyền | Middleware | Guard |
| Validate input | Middleware tự viết | Pipe |
| Bọc trước và sau handler | Middleware + hook `res` | Interceptor |
| Xử lý lỗi | Error middleware | Exception filter |
| Test thay dependency | Mock module | `overrideProvider()` |

Nest lấy ý tưởng từ Angular (module, decorator, DI) và kết hợp OOP, FP (hàm thuần trong pipe, operator), FRP (RxJS trong interceptor và microservices).

**Khi nào không cần Nest:** script nhỏ, một vài endpoint, Lambda cần cold start thật ngắn. Lúc đó [Node.js thuần](../nodejs/01-nodejs-overview.md), Fastify hay Hono gọn hơn.

Cái giá của cấu trúc này nằm ở hai chỗ. Lúc khởi động, Nest phải quét module, đọc metadata và tạo toàn bộ instance trước khi nhận request đầu tiên, nên app càng nhiều provider thì boot càng lâu. Lúc đọc code, lời gọi "ai tạo object này" không còn nằm trong source mà nằm trong khai báo `providers`/`imports`, nên phải hiểu DI container thì mới debug được lỗi khởi động.

## 2. Lộ trình học

| # | Bài | Trọng tâm |
|---|---|---|
| 01 | Giới thiệu (bài này) | Cài đặt, bootstrap, NestJS 12 |
| 02 | [Module, controller, provider](./02-modules-controllers-providers.md) | Ba khối cơ bản |
| 03 | [Dependency Injection](./03-dependency-injection.md) | Custom provider, scope, circular |
| 04 | [Dynamic module và lifecycle](./04-dynamic-modules-and-lifecycle.md) | `forRoot`, hook khởi động và tắt |
| 05 | [Request lifecycle](./05-request-lifecycle.md) | Middleware, guard, interceptor, pipe, filter |
| 06 | [Validation và serialization](./06-validation-and-serialization.md) | `ValidationPipe`, Zod |
| 07 | [Configuration và logging](./07-configuration-and-logging.md) | `@nestjs/config` |
| 08 | [TypeORM](./08-typeorm.md) | Entity, repository, quan hệ |
| 09 | [Prisma, Drizzle, Mongoose](./09-prisma-drizzle-mongoose.md) | Các lựa chọn truy cập dữ liệu |
| 10 | [Transaction, migration, N+1](./10-transactions-migrations-n-plus-one.md) | Đúng đắn và hiệu năng DB |
| 11 | [Caching](./11-caching.md) | cache-manager, Redis |
| 12 | [Queue, scheduling, event](./12-queues-scheduling-events.md) | BullMQ, cron |
| 13 | [File upload và streaming](./13-file-upload-and-streaming.md) | Multer, `StreamableFile`, SSE |
| 14 | [Auth và security](./14-auth-and-security.md) | Guard, JWT, rate limit |
| 15 | [WebSocket, microservices, CQRS](./15-websockets-microservices-cqrs.md) | Giao tiếp ngoài HTTP |
| 16 | [OpenAPI](./16-openapi.md) | Swagger |
| 17 | [Testing](./17-testing.md) | Unit, e2e |
| 18 | [Hiệu năng và deploy](./18-performance-and-deployment.md) | Fastify, Docker, health check |
| 19 | [Câu hỏi phỏng vấn](./19-interview-questions.md) | Ôn tập |

Nên nắm trước: [decorator trong TypeScript](../../02-languages/typescript/11-decorators.md), [async/await](../../02-languages/javascript/21-async-await-concurrency.md), [ES module](../../02-languages/javascript/22-modules.md) và [HTTP](../api-design/01-http.md).

## 3. Tạo project

Yêu cầu Node.js:

| Việc | Phiên bản Node tối thiểu |
|---|---|
| **Chạy** app NestJS 12 | 20.19+ hoặc 22.12+ (không hỗ trợ 21.x) |
| Dùng CLI (`nest new`, `generate`, `upgrade`) | 22.22.3+, 24.15+ hoặc 26+ |

```bash
npm i -g @nestjs/cli
nest new shop-api     # CLI hỏi: CommonJS hay ESM, package manager
cd shop-api
npm run start:dev     # watch mode, http://localhost:3000
```

| Chọn lúc `nest new` | Test runner | Linter |
|---|---|---|
| **ESM** | Vitest | oxlint |
| **CommonJS** | Jest | ESLint |

Cấu trúc sinh ra:

```text
shop-api/
├── src/
│   ├── main.ts             # điểm vào: tạo app và listen
│   ├── app.module.ts       # root module
│   ├── app.controller.ts
│   └── app.service.ts
├── test/                   # e2e test
├── nest-cli.json
└── tsconfig.json
```

Sinh code bằng CLI (tự khai báo vào module tương ứng):

```bash
nest g resource users      # module + controller + service + DTO (hỏi REST/GraphQL/microservice/WebSocket)
nest g module orders
nest g controller orders
nest g service orders
nest g guard auth
```

### Hai tuỳ chọn tsconfig bắt buộc

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

Nest dùng decorator kiểu **legacy** của TypeScript, không phải decorator chuẩn TC39. `emitDecoratorMetadata` làm compiler ghi kiểu của tham số constructor vào metadata (`design:paramtypes`), nhờ đó DI biết cần tiêm class nào.

Hệ quả: công cụ chỉ **xoá kiểu** (type stripping có sẵn của Node, esbuild) không chạy được app Nest, vì không sinh metadata. Hãy build bằng `tsc` hoặc SWC (`nest start -b swc --type-check`).

Metadata chỉ ghi lại thứ **còn tồn tại ở runtime**: class thì ghi đúng class, `interface` thành `Object`, `number` thành `Number`. Output thật của compiler và cách DI dùng nó nằm ở [bài 03](./03-dependency-injection.md#1-cơ-chế).

## 4. Ba khối cơ bản

```ts
// cats.service.ts — nghiệp vụ
import { Injectable, NotFoundException } from '@nestjs/common';

export interface Cat {
  id: number;
  name: string;
}

@Injectable()
export class CatsService {
  private readonly cats: Cat[] = [{ id: 1, name: 'Milo' }];

  findOne(id: number): Cat {
    const cat = this.cats.find((c) => c.id === id);
    if (!cat) throw new NotFoundException(`Cat ${id} không tồn tại`);
    return cat;
  }
}
```

```ts
// cats.controller.ts — HTTP
import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { CatsService } from './cats.service.js';

@Controller('cats')
export class CatsController {
  constructor(private readonly catsService: CatsService) {}

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.catsService.findOne(id);
  }
}
```

```ts
// cats.module.ts — lắp ráp
import { Module } from '@nestjs/common';
import { CatsController } from './cats.controller.js';
import { CatsService } from './cats.service.js';

@Module({
  controllers: [CatsController],
  providers: [CatsService],
})
export class CatsModule {}
```

| Request | Response |
|---|---|
| `GET /cats/1` | `200 {"id":1,"name":"Milo"}` |
| `GET /cats/9` | `404` kèm message `Cat 9 không tồn tại` |
| `GET /cats/abc` | `400` do `ParseIntPipe` |

> [!note] Đuôi `.js` trong import
> Project ESM (`module: nodenext`) bắt buộc import tương đối có đuôi `.js`, kể cả khi file nguồn là `.ts`. Project CommonJS không cần. Các ví dụ trong loạt bài viết theo kiểu ESM.

```mermaid
flowchart LR
    C["Client"] --> Ctl["CatsController"]
    Ctl --> S["CatsService"]
    S --> DB[("Database")]
    DI["Nest DI container"] -. "tạo và tiêm" .-> Ctl
    DI -. "tạo" .-> S
```

## 5. Bootstrap trong main.ts

```ts
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
```

Khởi động diễn ra theo hai giai đoạn:

1. `NestFactory.create`: duyệt cây module từ `AppModule` (`imports`), đọc metadata, dựng đồ thị dependency và tạo instance (provider async được `await`).
2. `app.listen()` (gọi `app.init()` nếu chưa gọi): đăng ký route vào Express hoặc Fastify, gọi `onModuleInit`, rồi `onApplicationBootstrap`, sau đó mở cổng.

Tách hai giai đoạn này giải thích vài hành vi hay gặp:

| Tình huống | Xảy ra ở đâu | Kết quả |
|---|---|---|
| Thiếu provider, sai `exports` | `NestFactory.create` | Process dừng khi boot, chưa mở cổng |
| Async factory connect DB bị treo | `NestFactory.create` | App "đứng im", không có route, không có lỗi cho tới khi driver timeout |
| `onModuleInit` chậm (nạp cache lớn) | `app.listen()` | Cổng chưa mở nên readiness probe fail |
| `app.useGlobalPipes(...)` | Giữa hai giai đoạn | Áp được vì route chưa đăng ký |

Khi khởi động chậm hoặc treo, bật log mức `debug`/`verbose` để xem module nào được nạp cuối cùng trước khi dừng.

Các biến thể:

| Hàm | Dùng khi |
|---|---|
| `NestFactory.create()` | HTTP app (và WebSocket) |
| `NestFactory.createMicroservice()` | Chỉ nghe message broker hoặc TCP |
| `NestFactory.createApplicationContext()` | Script, CLI, worker không cần HTTP |

```ts
// Script seed dữ liệu dùng lại toàn bộ DI
const ctx = await NestFactory.createApplicationContext(AppModule);
await ctx.get(SeedService).run();
await ctx.close();
```

## 6. Có gì mới trong NestJS 12

| Thay đổi | Ý nghĩa thực tế |
|---|---|
| Package core phát hành dạng **ESM** | App CommonJS vẫn chạy nhờ `require(esm)`. Chuyển app sang ESM là tuỳ chọn |
| **Standard Schema** ở route decorator | `@Body({ schema })` + `StandardSchemaValidationPipe` dùng Zod/Valibot/ArkType |
| `StandardSchemaSerializerInterceptor` | Lọc response bằng schema |
| `@nestjs/config` `validationSchema` nhận Standard Schema | Joi phải từ v18 |
| Project ESM mới dùng **Vitest** và **oxlint** | CommonJS giữ Jest |
| **Rspack** là bundler mặc định cho monorepo | Cờ `--webpack` bị deprecate |
| `ConsoleLogger` hiểu **structured params** | `logger.log('msg', { userId })` |
| `errorCode` trong `HttpException` | Client rẽ nhánh theo mã ổn định |
| Phát hiện route trùng hoặc bị che | `routeConflictPolicy`, `routeResolutionStrategy` (opt-in) |
| Lifecycle hook chạy theo **tầng phụ thuộc** | Code dựa vào thứ tự cũ có thể đổi hành vi |
| NATS dùng `@nats-io/transport-node` | Đổi package và cách deserialize |
| GraphQL bỏ `subscriptions-transport-ws`, mặc định GraphiQL | Client phải dùng `graphql-ws` |
| Terminus bỏ `HealthIndicator`/`HealthCheckError` | Dùng `HealthIndicatorService` |
| `@nestjs/observe` | SDK observability tuỳ chọn |

Hệ sinh thái cũng có thêm các package chính thức cho độ tin cậy, bản 1.0: `@nestjs/authentication` và `@nestjs/authorization`, `@nestjs/locks` (distributed lock), `@nestjs/outbox` (transactional outbox), `@nestjs/idempotency`, `@nestjs/resilience`, `@nestjs/workflows`.

Trong chính dòng 12.x, hành vi cũng thay đổi giữa các bản minor. Ví dụ theo release note, **12.7.0** đổi một số default (upload giới hạn độ lồng field 5 cấp, `FileTypeValidator` từ chối mọi file nếu không khai `fileType`) và chạy mỗi request trong một async scope riêng. Ghim version bằng lockfile và đọc release note trước khi nâng.

## 7. Nâng cấp từ 11 lên 12

```bash
npm i -g @nestjs/cli@latest @nestjs/schematics@latest
nest upgrade --dry-run   # xem trước
nest upgrade             # nâng @nestjs/*, TypeScript 6, áp migration tự động
```

Checklist sau khi chạy:

- [ ] Node đúng phiên bản (CI, Dockerfile, Lambda). Lambda CommonJS cần `NODE_OPTIONS=--experimental-require-module`.
- [ ] Jest chỉ nạp được package ESM của v12 trên **Node 24.9+**.
- [ ] Code dựa vào thứ tự `onModuleInit`/shutdown.
- [ ] Subclass **có constructor riêng** phải khai lại `@Optional()`.
- [ ] Fastify: `@fastify/static@10`, `@fastify/multipart@10`.
- [ ] CommonJS + `@nestjs/axios`: dùng `axios.isAxiosError()` thay cho `instanceof AxiosError`.
- [ ] Log format: tắt `structuredParams` nếu cần giữ output cũ.

## 8. Lỗi thường gặp

❌ Đặt nghiệp vụ trong controller.

```ts
@Post()
async create(@Body() dto: CreateOrderDto) {
  const total = dto.items.reduce((s, i) => s + i.price * i.qty, 0); // không tái dùng, khó test
  return this.repo.save({ ...dto, total });
}
```

✅ Controller chỉ nhận input và gọi service.

```ts
@Post()
create(@Body() dto: CreateOrderDto) {
  return this.ordersService.create(dto);
}
```

❌ Tự `new CatsService()` trong controller: mất DI, không mock được. ✅ Nhận qua constructor.

❌ Chạy file `.ts` của Nest bằng `node src/main.ts`: decorator không được type stripping hỗ trợ. ✅ `nest start`.

## 9. Câu hỏi phỏng vấn

> [!question]- NestJS là gì và vì sao dùng?
> Framework Node.js viết bằng TypeScript, có kiến trúc sẵn (module, controller, provider), DI container, pipeline xử lý request và tích hợp chính thức cho DB, queue, WebSocket, GraphQL, microservices. Dùng khi team cần cấu trúc thống nhất, dễ test, dễ mở rộng.

> [!question]- NestJS khác Express thế nào?
> Express là HTTP library tối giản. Nest là tầng kiến trúc chạy **trên** Express hoặc Fastify, vẫn truy cập được `req`/`res` gốc khi cần.

> [!question]- Vì sao Nest cần emitDecoratorMetadata?
> DI đọc `design:paramtypes` để biết constructor cần class nào. Thiếu metadata thì Nest không resolve được dependency theo kiểu, phải dùng `@Inject(token)` từng tham số.

> [!question]- NestJS 12 chuyển ESM, app CommonJS có hỏng không?
> Thường không, vì Node 20.19+/22.12+ cho `require()` một ES module. Cần kiểm tra cấu hình bootstrap tuỳ biến, bundler và test runner.

## Tham khảo

- [NestJS documentation](https://docs.nestjs.com/)
- [Migration guide v11 → v12](https://docs.nestjs.com/migration-guide)
- [Release v12.0.0](https://github.com/nestjs/nest/releases/tag/v12.0.0)

---

Bài tiếp: [Module, controller, provider](./02-modules-controllers-providers.md)
