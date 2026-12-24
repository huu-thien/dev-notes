---
title: "NestJS: dynamic module, lifecycle hook và lazy loading"
status: done
---

# Dynamic module, lifecycle hook và lazy loading

> [!summary] Tóm tắt
> - **Dynamic module** là module nhận tham số: một static method trả về object `{ module, providers, exports }`.
> - Quy ước tên: `forRoot` (cấu hình một lần cho cả app), `register` (mỗi nơi import một cấu hình), `forFeature` (bổ sung dựa trên `forRoot`).
> - Hook khởi động: `onModuleInit` → `onApplicationBootstrap`. Hook tắt chỉ chạy theo signal khi gọi `app.enableShutdownHooks()`.

## Mục lục

- [1. Vấn đề](#1-vấn-đề)
- [2. Viết dynamic module bằng tay](#2-viết-dynamic-module-bằng-tay)
- [3. ConfigurableModuleBuilder](#3-configurablemodulebuilder)
- [4. forRoot, register, forFeature](#4-forroot-register-forfeature)
- [5. Lifecycle hook](#5-lifecycle-hook)
- [6. Graceful shutdown](#6-graceful-shutdown)
- [7. Lazy loading module](#7-lazy-loading-module)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vấn đề

`imports: [MailModule]` không truyền được API key. Mỗi app, mỗi môi trường cần cấu hình khác nhau, nên module phải **được sinh ra từ tham số**.

```ts
imports: [MailModule.forRoot({ apiKey: 'test-key', from: 'no-reply@example.com' })]
```

## 2. Viết dynamic module bằng tay

```ts
export interface MailOptions {
  apiKey: string;
  from: string;
}
export const MAIL_OPTIONS = Symbol('MAIL_OPTIONS');

@Injectable()
export class MailService {
  constructor(@Inject(MAIL_OPTIONS) private readonly options: MailOptions) {}
  send(to: string, subject: string) {
    return { from: this.options.from, to, subject };
  }
}

@Module({})
export class MailModule {
  static forRoot(options: MailOptions): DynamicModule {
    return {
      module: MailModule,
      global: true,
      providers: [{ provide: MAIL_OPTIONS, useValue: options }, MailService],
      exports: [MailService],
    };
  }

  static forRootAsync(opts: {
    imports?: ModuleMetadata['imports'];
    inject?: InjectionToken[];
    useFactory: (...args: any[]) => MailOptions | Promise<MailOptions>;
  }): DynamicModule {
    return {
      module: MailModule,
      global: true,
      imports: opts.imports,
      providers: [
        { provide: MAIL_OPTIONS, inject: opts.inject, useFactory: opts.useFactory },
        MailService,
      ],
      exports: [MailService],
    };
  }
}
```

Bản `Async` cần thiết khi cấu hình lấy từ provider khác:

```ts
MailModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    apiKey: config.getOrThrow<string>('MAIL_API_KEY'),
    from: config.getOrThrow<string>('MAIL_FROM'),
  }),
})
```

`DynamicModule` không phải loại module mới: Nest gộp các field trong object trả về với metadata của `@Module()` trên class `module`. `options` trở thành một provider bình thường dưới token `MAIL_OPTIONS`, nên `MailService` nhận nó qua DI. Với bản async, provider đó là factory: container resolve `inject`, gọi `useFactory`, `await` kết quả, rồi mới tạo `MailService`. Vì factory chạy trong ngữ cảnh của `MailModule`, `inject: [ConfigService]` chỉ được khi `ConfigService` nhìn thấy được từ đó (global, hoặc khai trong `imports` của `forRootAsync`).

## 3. ConfigurableModuleBuilder

Nest sinh sẵn token, `register` và `registerAsync` (gồm `useFactory`, `useClass`, `useExisting`):

```ts
// mail.module-definition.ts
import { ConfigurableModuleBuilder } from '@nestjs/common';

export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } =
  new ConfigurableModuleBuilder<MailOptions>()
    .setClassMethodName('forRoot')                // → forRoot / forRootAsync
    .setExtras({ isGlobal: false }, (definition, extras) => ({
      ...definition,
      global: extras.isGlobal,
    }))
    .build();
```

```ts
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule extends ConfigurableModuleClass {}

// trong MailService
constructor(@Inject(MODULE_OPTIONS_TOKEN) private readonly options: MailOptions) {}
```

"Extras" như `isGlobal` ảnh hưởng tới định nghĩa module nhưng không nằm trong object options mà service nhận.

## 4. forRoot, register, forFeature

| Method | Ý nghĩa quy ước | Ví dụ |
|---|---|---|
| `forRoot` / `forRootAsync` | Cấu hình một lần, dùng lại nhiều nơi | `TypeOrmModule.forRoot`, `BullModule.forRoot` |
| `register` / `registerAsync` | Cấu hình riêng cho module gọi nó | `JwtModule.register`, `HttpModule.register` |
| `forFeature` / `forFeatureAsync` | Dùng cấu hình `forRoot`, thêm phần của tính năng | `TypeOrmModule.forFeature([User])` |

Đây là quy ước đặt tên, Nest không ép hành vi.

### Gọi hai lần thì có mấy instance

Mặc định Nest nhận diện dynamic module theo **object reference**. Mỗi lần gọi `register()` tạo một object mới:

```ts
// hai module JwtModule khác nhau, mỗi module có instance provider riêng, dù options giống hệt
@Module({ imports: [CacheModule.register({ ttl: 5 })] }) class A {}
@Module({ imports: [CacheModule.register({ ttl: 5 })] }) class B {}
// A ghi vào in-memory cache, B không đọc thấy
```

Muốn dùng chung: gán kết quả vào một biến rồi import biến đó, hoặc import một lần trong một module và re-export. Option `moduleIdGeneratorAlgorithm: 'deep-hash'` khi tạo app gộp các định nghĩa giống nhau, đổi lại boot chậm hơn vì phải serialize và hash. Đây cũng là lý do `forRoot` chỉ nên gọi **một lần**: gọi hai lần với DB là hai connection pool.

## 5. Lifecycle hook

| Hook (implement interface) | Thời điểm |
|---|---|
| `OnModuleInit.onModuleInit()` | Dependency của module đã resolve |
| `OnApplicationBootstrap.onApplicationBootstrap()` | Mọi module đã init, trước khi nhận connection |
| `OnModuleDestroy.onModuleDestroy()` | Bắt đầu tắt |
| `BeforeApplicationShutdown.beforeApplicationShutdown(signal)` | Sau destroy, trước khi đóng connection |
| `OnApplicationShutdown.onApplicationShutdown(signal)` | Sau khi đóng connection |

```mermaid
flowchart TD
    A["new các instance"] --> B["onModuleInit"]
    B --> C["onApplicationBootstrap"]
    C --> D["app phục vụ request"]
    D -- "SIGTERM hoặc app.close()" --> E["onModuleDestroy"]
    E --> F["beforeApplicationShutdown"]
    F --> G["đóng server và connection"]
    G --> H["onApplicationShutdown"]
```

Thứ tự init: module được import **sâu nhất** (và global module) chạy trước, root module chạy sau cùng; khi tắt thì ngược lại. **NestJS 12** còn sắp xếp hook giữa các provider theo **tầng phụ thuộc**, nên thứ tự có thể khác bản 11.

Ví dụ `AppModule → OrdersModule → DatabaseModule`:

| Giai đoạn | Thứ tự | Vì sao cần |
|---|---|---|
| `onModuleInit` | `DatabaseModule` → `OrdersModule` → `AppModule` | `OrdersModule` dùng được DB khi init |
| `onApplicationBootstrap` | Cùng thứ tự, sau khi **mọi** `onModuleInit` xong | Việc cần toàn app sẵn sàng (bắt đầu consume queue) |
| Ba hook tắt | Ngược lại: `AppModule` → `OrdersModule` → `DatabaseModule` | Người dùng DB dọn trước DB |

Trong `close()`, Nest chạy lần lượt `onModuleDestroy` → `beforeApplicationShutdown` → đóng server → `onApplicationShutdown`. Điểm dễ sai: lúc `onModuleDestroy` chạy, server **vẫn chưa đóng** và request đang xử lý vẫn cần DB. Đóng pool ở `onModuleDestroy` làm các request đó lỗi; đóng ở `onApplicationShutdown` thì an toàn.

Nếu một hook khởi động reject, `app.init()` ném lỗi và cổng không mở. Hook chậm làm boot chậm đúng bằng thời gian chờ.

Hook có thể `async`. Hook **không chạy** cho class request-scoped và module được lazy load.

```ts
@Injectable()
export class SearchIndex implements OnModuleInit, OnApplicationShutdown {
  private client!: SearchClient;
  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    this.client = await SearchClient.connect(this.config.getOrThrow('SEARCH_URL'));
  }

  async onApplicationShutdown(signal?: string) {
    await this.client.close();
  }
}
```

❌ Connect trong constructor: constructor không `await` được, lỗi thành unhandled rejection. ✅ Dùng `onModuleInit` hoặc async provider.

## 6. Graceful shutdown

```ts
const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();   // mặc định TẮT vì tốn listener
await app.listen(3000);
```

- Container orchestrator gửi `SIGTERM`, chờ một khoảng rồi `SIGKILL`. Việc dọn dẹp phải xong trong khoảng đó.
- Trên Windows, `SIGTERM` không hoạt động (kill process là vô điều kiện); `SIGINT`, `SIGBREAK` dùng được.
- Với `npm run start` trong Docker, signal có thể không tới process Node. Chạy thẳng `node dist/main.js`.
- Adapter Express của NestJS 12 chờ các request đang xử lý hoàn tất khi tắt.

Khi nhận signal, Nest chạy chuỗi hook tắt, gỡ listener rồi gửi lại chính signal đó cho process để Node kết thúc theo mặc định. Signal thứ hai đến trong lúc đang tắt không chạy chuỗi lần nữa. `app.close()` chỉ chạy hook, không tự kết thúc process: còn `setInterval` hay socket mở thì process vẫn sống.

Cơ chế bên dưới, minh hoạ bằng `node:http` (chạy được): ngừng nhận connection mới, request dở vẫn hoàn thành.

```ts
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

const server = createServer(async (_req, res) => {
  await sleep(100); // request đang xử lý dở
  res.end('xong');
});
server.listen(0);
await once(server, 'listening');
const { port } = server.address() as { port: number };

const inFlight = fetch(`http://localhost:${port}`, { headers: { connection: 'close' } }).then((r) => r.text());
await once(server, 'request'); // chắc chắn request đã tới server
const closed = new Promise<void>((resolve) => server.close(() => resolve()));

console.log(await inFlight); // xong
await closed;
console.log('đã đóng'); // đã đóng
```

## 7. Lazy loading module

Giảm cold start (serverless, worker chỉ dùng một phần app):

```ts
@Injectable()
export class ReportsFacade {
  constructor(private readonly lazy: LazyModuleLoader) {}

  async export() {
    const { PdfModule } = await import('./pdf/pdf.module.js');
    const ref = await this.lazy.load(() => PdfModule);   // lần sau lấy từ cache
    const { PdfService } = await import('./pdf/pdf.service.js');
    return ref.get(PdfService).render();
  }
}
```

Giới hạn: không lazy load được controller, gateway, resolver, middleware; lifecycle hook không chạy; không đăng ký được global module và global enhancer.

## 8. Câu hỏi phỏng vấn

> [!question]- Dynamic module là gì?
> Module được tạo bởi static method nhận tham số và trả `DynamicModule` (`module`, `providers`, `exports`, `imports`, `global`). Dùng để cấu hình module dùng lại.

> [!question]- forRoot khác forFeature?
> `forRoot` cấu hình hạ tầng một lần (connection tới DB). `forFeature` đăng ký phần riêng của từng tính năng (repository cho entity) trên cấu hình đó.

> [!question]- onModuleInit khác onApplicationBootstrap?
> `onModuleInit` chạy khi module đó sẵn sàng; `onApplicationBootstrap` chạy sau khi **mọi** module đã init.

> [!question]- Vì sao onApplicationShutdown không chạy khi deploy?
> Quên `enableShutdownHooks()`, hoặc signal không tới process Node (chạy qua npm/shell), hoặc bị `SIGKILL` trước khi xong.

## Tham khảo

- [Dynamic modules](https://docs.nestjs.com/fundamentals/dynamic-modules)
- [Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events)
- [Lazy-loading modules](https://docs.nestjs.com/fundamentals/lazy-loading-modules)

---

Bài trước: [Dependency Injection](./03-dependency-injection.md) · Bài tiếp: [Request lifecycle](./05-request-lifecycle.md)
