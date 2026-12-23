---
title: "NestJS: testing với Vitest, Jest và Supertest"
status: done
---

# Testing

> [!summary] Tóm tắt 30 giây
> - **Unit**: test một class, thay dependency bằng giả.
> - **Integration**: nhiều class thật + database thật (container).
> - **E2E**: dựng app, gọi HTTP bằng Supertest.
> - `@nestjs/testing` cho `Test.createTestingModule()` và `override*()`. Project ESM mới dùng **Vitest** (5.x là bản mới nhất; starter có thể ghim 4.x), CommonJS dùng **Jest**.

## Mục lục

- [1. Unit test](#1-unit-test)
- [2. Testing module](#2-testing-module)
- [3. E2E](#3-e2e)
- [4. Integration với database](#4-integration-với-database)
- [5. Guard, pipe, request-scoped](#5-guard-pipe-request-scoped)
- [6. Cấu hình Vitest](#6-cấu-hình-vitest)
- [7. Lỗi thường gặp và câu hỏi phỏng vấn](#7-lỗi-thường-gặp-và-câu-hỏi-phỏng-vấn)

## 1. Unit test

Constructor injection cho phép test không cần Nest:

```ts
import { describe, expect, it, vi } from 'vitest';

describe('UsersService', () => {
  it('ném ConflictException khi email trùng', async () => {
    const repo = { existsByEmail: vi.fn().mockResolvedValue(true), insert: vi.fn() };
    const service = new UsersService(repo as unknown as UsersRepository, {} as MailerService);

    await expect(service.create({ email: 'a@example.com', password: 'x'.repeat(8) }))
      .rejects.toThrow(ConflictException);
    expect(repo.insert).not.toHaveBeenCalled();
  });
});
```

Jest: thay `vi` bằng `jest`, còn lại gần như giống.

## 2. Testing module

```ts
const moduleRef = await Test.createTestingModule({
  providers: [
    UsersService,
    { provide: getRepositoryToken(User), useValue: { findOneBy: vi.fn() } },
    { provide: MailerService, useValue: { sendWelcome: vi.fn() } },
  ],
}).compile();

const service = moduleRef.get(UsersService);
```

Token theo thư viện:

| Thư viện | Hàm lấy token |
|---|---|
| TypeORM | `getRepositoryToken(User)` |
| Mongoose | `getModelToken(Cat.name)` |
| BullMQ | `getQueueToken('email')` |
| Cache | `CACHE_MANAGER` |

Tự mock mọi dependency còn lại:

```ts
const moduleRef = await Test.createTestingModule({ controllers: [CatsController] })
  .useMocker((token) => (token === CatsService ? { findAll: vi.fn().mockResolvedValue([]) } : {}))
  .compile();
```

## 3. E2E

```ts
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

describe('Cats (e2e)', () => {
  let app: INestApplication;
  const mailer = { sendWelcome: vi.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailerService).useValue(mailer)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));  // main.ts KHÔNG chạy trong test
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /cats/abc trả 400', async () => {
    await request(app.getHttpServer()).get('/cats/abc').expect(400);
  });

  it('GET /cats/1', async () => {
    const res = await request(app.getHttpServer()).get('/cats/1').expect(200);
    expect(res.body).toEqual({ id: 1, name: 'Milo' });
  });
});
```

Nên tách cấu hình của `main.ts` thành `setupApp(app)` dùng chung cho cả test.

Có `overrideGuard`, `overridePipe`, `overrideInterceptor`, `overrideFilter`, `overrideModule`. Guard đăng ký bằng `APP_GUARD` muốn override được thì khai `{ provide: APP_GUARD, useExisting: AuthGuard }` kèm `AuthGuard` trong providers, rồi `overrideProvider(AuthGuard)`.

Với Fastify: `await app.getHttpAdapter().getInstance().ready()` trước khi gọi, hoặc dùng `app.inject()`.

## 4. Integration với database

Mock repository không phát hiện SQL sai, constraint, transaction. Chạy database **cùng loại** với production (Testcontainers):

```ts
let container: StartedPostgreSqlContainer;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18-alpine').start();
  process.env.DATABASE_URL = container.getConnectionUri();
  // áp migration, rồi tạo testing module
}, 60_000);

afterEach(async () => {
  await dataSource.query('TRUNCATE "book", "author" RESTART IDENTITY CASCADE'); // cô lập giữa các test
});

afterAll(async () => { await container.stop(); });
```

❌ Test trên SQLite cho app chạy PostgreSQL: khác kiểu dữ liệu, lock, cú pháp.

## 5. Guard, pipe, request-scoped

```ts
const reflector = { getAllAndOverride: () => ['admin'] } as unknown as Reflector;
const context = {
  getHandler: () => undefined,
  getClass: () => undefined,
  switchToHttp: () => ({ getRequest: () => ({ user: { roles: ['user'] } }) }),
} as unknown as ExecutionContext;

expect(new RolesGuard(reflector).canActivate(context)).toBe(false);
```

Provider request/transient lấy bằng `resolve()`:

```ts
const contextId = ContextIdFactory.create();
vi.spyOn(ContextIdFactory, 'getByRequest').mockImplementation(() => contextId);
const service = await moduleRef.resolve(TenantService, contextId);
```

## 6. Cấu hình Vitest

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
});
```

> [!warning] Decorator metadata
> DI cần `emitDecoratorMetadata`. Transformer của Vite bản cũ (esbuild) không sinh metadata nên phải dùng `unplugin-swc`. Khi `inject` trong test trả `undefined`, hãy kiểm tra bước transform trước tiên.

Chạy: `npm test`, `npm run test:e2e`, `npm run test:cov`. Jest chỉ nạp được package ESM của NestJS 12 trên Node 24.9+.

## 7. Lỗi thường gặp và câu hỏi phỏng vấn

| ❌ | ✅ |
|---|---|
| Test chỉ kiểm tra mock được gọi | Kiểm tra kết quả và hành vi |
| Quên `app.close()` | Test treo vì kết nối còn mở |
| E2E thiếu pipe/prefix của `main.ts` | Hàm `setupApp` dùng chung |
| Test phụ thuộc thứ tự | Dọn dữ liệu sau mỗi test |
| Gọi dịch vụ ngoài thật | Override provider, hoặc fake server |

> [!question]- Nest hỗ trợ testing thế nào?
> `Test.createTestingModule` dựng DI container thu nhỏ, cho override provider/guard/pipe; kết hợp Vitest hoặc Jest và Supertest.

> [!question]- Unit khác e2e?
> Unit cô lập một class, nhanh, chỉ ra lỗi chính xác. E2E đi qua toàn pipeline HTTP, chậm hơn nhưng bắt lỗi lắp ghép.

> [!question]- Mock repository TypeORM thế nào?
> Đăng ký `{ provide: getRepositoryToken(User), useValue: mock }`.

## Tham khảo

- [NestJS: Testing](https://docs.nestjs.com/fundamentals/testing)
- [Vitest](https://vitest.dev/) · [Jest](https://jestjs.io/) · [Supertest](https://github.com/forwardemail/supertest) · [Testcontainers](https://node.testcontainers.org/)

---

Bài trước: [OpenAPI](./16-openapi.md) · Bài tiếp: [Hiệu năng và deploy](./18-performance-and-deployment.md)
