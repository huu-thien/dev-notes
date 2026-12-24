---
title: "NestJS: testing với Vitest, Jest và Supertest"
status: done
---

# Testing

> [!summary] Tóm tắt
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

`as unknown as` tắt type check của mock: đổi tên method trên repository thật thì test vẫn xanh nếu mock giữ tên cũ. Chạy `tsc` cả trên file test, và để integration test bắt phần lắp ghép.

| Loại | Phát hiện được | Không phát hiện được |
|---|---|---|
| Unit | Nhánh logic, lỗi nghiệp vụ | DI sai, pipe/guard, SQL |
| Integration | SQL, constraint, transaction | Routing, serialization HTTP |
| E2E | Lắp ghép toàn pipeline | Khó chỉ ra chính xác chỗ hỏng |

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

`createTestingModule` nhận cùng cấu trúc như `@Module`; `compile()` chạy **DI container thật**: đọc kiểu tham số constructor, tìm provider theo token, khởi tạo theo thứ tự dependency. Vì thế nó bắt được lỗi "Nest can't resolve dependencies" mà `new` thủ công bỏ qua. `compile()` không tạo HTTP server; lifecycle hook `onModuleInit` chỉ chạy khi gọi `moduleRef.init()` hoặc `app.init()`.

Token theo thư viện:

| Thư viện | Hàm lấy token |
|---|---|
| TypeORM | `getRepositoryToken(User)` |
| Mongoose | `getModelToken(Cat.name)` |
| BullMQ | `getQueueToken('email')` |
| Cache | `CACHE_MANAGER` |

Tự mock mọi dependency còn lại (`useMocker` chỉ được hỏi khi container không tìm thấy token):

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

  it('GET /cats/abc trả 400', async () => {      // route dùng ParseIntPipe
    await request(app.getHttpServer()).get('/cats/abc').expect(400);
  });

  it('GET /cats/1', async () => {
    const res = await request(app.getHttpServer()).get('/cats/1').expect(200);
    expect(res.body).toEqual({ id: 1, name: 'Milo' });
  });
});
```

`app.init()` dựng route và chạy lifecycle hook nhưng không mở cổng; Supertest nhận `http.Server` và tự listen trên cổng tạm. Request đi qua đúng middleware → guard → interceptor → pipe → handler → filter như thật.

Vì `main.ts` không chạy, mọi `useGlobalPipes`, global prefix, versioning, body limit đặt ở đó đều thiếu. Tách thành `setupApp(app)` dùng chung cho `main.ts` và test, nếu không test xanh trong khi production hành xử khác.

### Override

Có `overrideProvider`, `overrideGuard`, `overridePipe`, `overrideInterceptor`, `overrideFilter`, `overrideModule`. Ba điểm hay làm override "không có tác dụng":

- Guard đăng ký bằng `{ provide: APP_GUARD, useClass: AuthGuard }` không override được theo class. Khai `{ provide: APP_GUARD, useExisting: AuthGuard }` kèm `AuthGuard` trong providers, rồi `overrideProvider(AuthGuard)`.
- `overrideGuard` thay guard gắn bằng `@UseGuards()`.
- `overrideModule` so khớp theo **reference**: dynamic module phải truyền đúng object đã import, gọi lại `register()` tạo object khác.

Với Fastify: `await app.getHttpAdapter().getInstance().ready()` trước khi gọi, hoặc dùng `app.inject()`.

Gateway và message handler cũng test được qua transport thật: `moduleRef.createNestMicroservice({ transport: Transport.TCP, options: { port: 0 } })`, đọc cổng từ `app.unwrap<Server>().address()`, rồi gửi bằng client. Gọi thẳng method của controller không kiểm tra được pattern.

## 4. Integration với database

Mock repository không phát hiện SQL sai, constraint, transaction. Chạy database **cùng loại** với production (Testcontainers):

```ts
let container: StartedPostgreSqlContainer;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18-alpine').start();
  process.env.DATABASE_URL = container.getConnectionUri(); // TRƯỚC khi compile module
  // áp migration, rồi tạo testing module
}, 60_000);

afterEach(async () => {
  await dataSource.query('TRUNCATE "book", "author" RESTART IDENTITY CASCADE'); // cô lập giữa các test
});

afterAll(async () => { await container.stop(); });
```

- Áp **migration** thật thay vì `synchronize`, để migration cũng được test.
- Rollback một transaction sau mỗi test nhanh hơn truncate, nhưng không dùng được khi code tự mở transaction trên connection khác hoặc cần thấy hành vi commit.
- Vitest chạy các file song song: mỗi file cần database/schema riêng hoặc tắt song song, nếu không chúng xoá dữ liệu của nhau.

❌ Test trên SQLite cho app chạy PostgreSQL: khác kiểu dữ liệu, lock, cú pháp.

## 5. Guard, pipe, request-scoped

Guard chỉ là class có `canActivate`, test bằng một `ExecutionContext` giả:

```ts
const reflector = { getAllAndOverride: () => ['admin'] } as unknown as Reflector;
const context = {
  getHandler: () => undefined,
  getClass: () => undefined,
  switchToHttp: () => ({ getRequest: () => ({ user: { roles: ['user'] } }) }),
} as unknown as ExecutionContext;

expect(new RolesGuard(reflector).canActivate(context)).toBe(false);
```

Test này không chứng minh guard được **gắn** vào route; cần thêm một e2e gọi route bằng user thường và chờ `403`.

Provider request/transient không lấy được bằng `get()`, phải `resolve()`. Mỗi `resolve()` không kèm context id tạo một sub-tree mới, nên để test nhìn thấy đúng instance mà request dùng:

```ts
const contextId = ContextIdFactory.create();
vi.spyOn(ContextIdFactory, 'getByRequest').mockImplementation(() => contextId);
const service = await moduleRef.resolve(TenantService, contextId);
```

## 6. Cấu hình Vitest

```ts
// vitest.config.ts
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
```

> [!warning] Decorator metadata
> DI đọc `design:paramtypes`, do bước transform sinh ra khi bật `emitDecoratorMetadata`. esbuild không sinh metadata này nên docs Nest cấu hình `unplugin-swc`. Dấu hiệu: dependency inject bằng kiểu class là `undefined` hoặc Nest không resolve được trong test, trong khi app build vẫn chạy.

E2E thường có file config riêng (`include: ['**/*.e2e-spec.ts']`). Chạy: `npm test`, `npm run test:e2e`, `npm run test:cov`. Jest chỉ nạp được package ESM của NestJS 12 trên Node 24.9+.

## 7. Lỗi thường gặp và câu hỏi phỏng vấn

| ❌ | ✅ |
|---|---|
| Test chỉ kiểm tra mock được gọi | Kiểm tra kết quả và hành vi |
| Quên `app.close()` | Test treo vì kết nối DB, Redis, timer còn mở |
| E2E thiếu pipe/prefix của `main.ts` | Hàm `setupApp` dùng chung |
| Test phụ thuộc thứ tự | Dọn dữ liệu sau mỗi test, reset mock (`vi.clearAllMocks()`) |
| Gọi dịch vụ ngoài thật | Override provider, hoặc fake server |

> [!question]- Nest hỗ trợ testing thế nào?
> `Test.createTestingModule` dựng DI container thu nhỏ, cho override provider/guard/pipe; kết hợp Vitest hoặc Jest và Supertest.

> [!question]- Unit khác e2e?
> Unit cô lập một class, nhanh, chỉ ra lỗi chính xác. E2E đi qua toàn pipeline HTTP, chậm hơn nhưng bắt lỗi lắp ghép.

> [!question]- Mock repository TypeORM thế nào?
> Đăng ký `{ provide: getRepositoryToken(User), useValue: mock }`.

## Tham khảo

- [NestJS: Testing](https://docs.nestjs.com/fundamentals/unit-testing) · [SWC và Vitest](https://docs.nestjs.com/recipes/swc#vitest)
- [Vitest](https://vitest.dev/) · [Jest](https://jestjs.io/) · [Supertest](https://github.com/forwardemail/supertest) · [Testcontainers](https://node.testcontainers.org/)

---

Bài trước: [OpenAPI](./16-openapi.md) · Bài tiếp: [Hiệu năng và deploy](./18-performance-and-deployment.md)
