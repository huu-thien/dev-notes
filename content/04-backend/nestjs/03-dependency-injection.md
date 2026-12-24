---
title: "NestJS: Dependency Injection, custom provider và scope"
status: done
---

# Dependency Injection, custom provider và scope

> [!summary] Tóm tắt
> - **DI**: class khai báo thứ nó cần, container tạo và đưa vào. Class không tự `new`.
> - Provider = **token** + **cách tạo** (`useClass`, `useValue`, `useFactory`, `useExisting`).
> - Scope: `DEFAULT` (singleton), `REQUEST` (mỗi request), `TRANSIENT` (mỗi nơi tiêm). Request scope **lan ngược lên** chuỗi phụ thuộc.

## Mục lục

- [1. Cơ chế](#1-cơ-chế)
- [2. Tự viết container 40 dòng](#2-tự-viết-container-40-dòng)
- [3. Custom provider](#3-custom-provider)
- [4. Token cho interface](#4-token-cho-interface)
- [5. Async provider](#5-async-provider)
- [6. Scope](#6-scope)
- [7. AsyncLocalStorage thay cho request scope](#7-asynclocalstorage-thay-cho-request-scope)
- [8. Circular dependency](#8-circular-dependency)
- [9. ModuleRef](#9-moduleref)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cơ chế

```ts
// ❌ tự tạo: gắn cứng vào implementation, test phải gọi SMTP thật
class OrdersService {
  private mailer = new SmtpMailer({ host: 'smtp.example.com' });
}

// ✅ nhận từ ngoài
@Injectable()
class OrdersService {
  constructor(private readonly mailer: Mailer) {}
}
```

Đó là **Inversion of Control**: quyền tạo và lắp ráp object chuyển cho framework. Lợi ích: giảm phụ thuộc cứng, thay được khi test, tái sử dụng, quản lý vòng đời tập trung.

### Container biết constructor cần gì nhờ đâu

JavaScript lúc runtime chỉ thấy `constructor(a, b)`, không có kiểu. Với `emitDecoratorMetadata`, compiler ghi lại kiểu từng tham số của class **có decorator**. Đoạn sau:

```ts
import { Repo } from './repo.js';
import type { Clock } from './clock.js';
interface Mailer { send(): void }

@Injectable()
export class OrdersService {
  constructor(repo: Repo, mailer: Mailer, @Inject('TTL') ttl: number, clock: Clock) {}
}
```

được `tsc` 7.1 sinh ra (rút gọn):

```js
OrdersService = __decorate([
  Injectable(),
  __param(2, Inject('TTL')),
  __metadata('design:paramtypes', [Repo, Object, Number, Function]),
], OrdersService);
```

| Tham số | Metadata | Nest dùng gì làm token |
|---|---|---|
| `repo: Repo` | `Repo` | Chính class `Repo` |
| `mailer: Mailer` (interface) | `Object` | Không resolve được: cần `@Inject(token)` |
| `ttl: number` + `@Inject('TTL')` | `Number`, bị `@Inject` ghi đè | `'TTL'` |
| `clock: Clock` (`import type`) | `Function` | Không còn là class: lỗi |

Token là **giá trị**, so bằng identity, không so theo tên. Hai class cùng tên `Logger` ở hai file là hai token. Hệ quả hay gặp trong monorepo: package bị cài hai bản thì có hai object class khác nhau, provider đăng ký bằng bản này, constructor đòi bản kia, và Nest báo không resolve được dù tên trong message trông đúng.

### Các bước khi khởi động

```mermaid
flowchart TD
    A["Quét module từ AppModule"] --> B["Ghi lại mọi provider theo token"]
    B --> C["Đọc design:paramtypes và @Inject của từng constructor"]
    C --> D["Resolve dependency trước, rồi mới new class"]
    D --> E["Cache instance (singleton)"]
```

Nest dựng instance theo hai lượt. Lượt một tạo **prototype rỗng** (object đúng class nhưng chưa chạy constructor) cho mọi provider, injectable và controller của mọi module. Lượt hai mới gọi constructor hoặc factory: các module chạy song song, trong một module thì provider trước, rồi guard/pipe/interceptor, rồi controller; các phần tử cùng nhóm cũng song song. Provider nào cần dependency chưa xong thì chờ promise của dependency đó.

Ví dụ `OrdersController → OrdersService → UsersService` (của `UsersModule`):

| Bước | Trạng thái |
|---|---|
| 1. Quét module | Hai module, mỗi module một bảng `token → cách tạo` |
| 2. Tạo prototype | Ba object rỗng, chưa constructor nào chạy |
| 3. `OrdersService` cần `UsersService` | Không có trong `OrdersModule`, tìm thấy trong export của `UsersModule` |
| 4. Chạy constructor | `UsersService`, rồi `OrdersService`, rồi `OrdersController` |

Thứ tự constructor do **đồ thị dependency** quyết định, không do thứ tự khai báo trong `providers`. Đừng viết code giả định hai provider không phụ thuộc nhau sẽ được tạo theo thứ tự nào.

## 2. Tự viết container 40 dòng

Đây không phải code của Nest, chỉ để thấy bản chất: map `token → cách tạo`, resolve bằng recursion, cache, phát hiện vòng. Chạy được bằng `node di.ts` (Node 24+).

```ts
type Token<T = unknown> = string | (new (...args: any[]) => T);
type Scope = 'singleton' | 'transient';
interface Provider {
  provide: Token;
  useFactory: (...deps: any[]) => unknown;
  inject?: Token[];
  scope?: Scope;
}

class Container {
  private providers = new Map<Token, Provider>();
  private cache = new Map<Token, unknown>();

  register(p: Provider) {
    this.providers.set(p.provide, p);
  }

  resolve<T>(token: Token<T>, path: Token[] = []): T {
    const name = (t: Token) => (typeof t === 'string' ? t : t.name);
    if (path.includes(token)) {
      throw new Error(`Circular: ${[...path, token].map(name).join(' -> ')}`);
    }
    const p = this.providers.get(token);
    if (!p) throw new Error(`Không tìm thấy provider ${name(token)}`);
    if (this.cache.has(token)) return this.cache.get(token) as T;

    const deps = (p.inject ?? []).map((d) => this.resolve(d, [...path, token]));
    const instance = p.useFactory(...deps) as T;
    if (p.scope !== 'transient') this.cache.set(token, instance);
    return instance;
  }
}

class Repo {
  findAll() { return ['Milo', 'Luna']; }
}
class Service {
  readonly repo: Repo;
  constructor(repo: Repo) { this.repo = repo; }
}

const c = new Container();
c.register({ provide: Repo, useFactory: () => new Repo() });
c.register({ provide: Service, useFactory: (r: Repo) => new Service(r), inject: [Repo] });
c.register({ provide: 'ID', useFactory: () => ({}), scope: 'transient' });

console.log(c.resolve(Service).repo.findAll()); // [ 'Milo', 'Luna' ]
console.log(c.resolve(Service) === c.resolve(Service)); // true
console.log(c.resolve('ID') === c.resolve('ID')); // false

c.register({ provide: 'A', useFactory: () => 1, inject: ['B'] });
c.register({ provide: 'B', useFactory: () => 2, inject: ['A'] });
try { c.resolve('A'); } catch (e) { console.log((e as Error).message); } // Circular: A -> B -> A
```

Khác biệt chính của Nest: có ranh giới module, đọc dependency từ metadata thay vì mảng `inject`, hỗ trợ async factory và scope theo request.

## 3. Custom provider

`providers: [CatsService]` là viết tắt của `{ provide: CatsService, useClass: CatsService }`.

| Dạng | Dùng khi | Ví dụ |
|---|---|---|
| `useClass` | Chọn implementation | Mailer thật ở prod, giả ở dev |
| `useValue` | Hằng số, object có sẵn, mock | Config, SDK đã khởi tạo |
| `useFactory` | Cần logic hoặc dependency để tạo | Kết nối DB theo config |
| `useExisting` | Đặt bí danh cho provider đã có | Một instance, hai token |

```ts
export const CLOCK = Symbol('CLOCK');
export const REDIS = Symbol('REDIS');

@Module({
  imports: [ConfigModule],
  providers: [
    SmtpMailer,
    { provide: Mailer, useClass: process.env.NODE_ENV === 'test' ? FakeMailer : SmtpMailer },
    { provide: CLOCK, useValue: { now: () => new Date() } },
    {
      provide: REDIS,
      inject: [ConfigService, { token: 'REDIS_OPTIONS', optional: true }],
      useFactory: (config: ConfigService, options?: object) =>
        new Redis(config.getOrThrow<string>('REDIS_URL'), options ?? {}),
    },
    { provide: 'AppMailer', useExisting: SmtpMailer },
  ],
  exports: [Mailer, REDIS],
})
export class InfraModule {}
```

Lưu ý `useClass: SmtpMailer` tạo instance **mới** cho token đó, còn `useExisting: SmtpMailer` trỏ tới **cùng** instance.

Custom provider cũng theo quy tắc module: muốn dùng ngoài phải `exports` (theo token hoặc cả object provider).

## 4. Token cho interface

`interface` không tồn tại lúc runtime nên không làm token được. Hai cách:

```ts
// Cách 1: abstract class — vừa là kiểu, vừa là token
export abstract class PaymentGateway {
  abstract charge(amount: number): Promise<string>;
}

@Injectable()
export class StripeGateway extends PaymentGateway {
  async charge(amount: number) { return `ch_${amount}`; }
}

// module:  { provide: PaymentGateway, useClass: StripeGateway }
// dùng:    constructor(private readonly gateway: PaymentGateway) {}
```

```ts
// Cách 2: symbol + @Inject
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

constructor(@Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway) {}
```

Symbol tránh đụng tên giữa các thư viện, khác với token chuỗi.

## 5. Async provider

```ts
{
  provide: 'DB',
  inject: [ConfigService],
  useFactory: async (config: ConfigService) => {
    const client = new DbClient(config.getOrThrow('DATABASE_URL'));
    await client.connect();   // app chưa nhận request cho tới khi xong
    return client;
  },
}
```

Mọi provider phụ thuộc vào nó sẽ chờ promise resolve. Factory reject thì app không khởi động (đúng ý: fail fast).

Factory không reject mà **treo** (DB không phản hồi, driver không đặt timeout) thì app cũng treo ở `NestFactory.create`. Luôn đặt connect timeout cho client.

## 6. Scope

| Scope | Số instance | Dùng khi | Giá phải trả |
|---|---|---|---|
| `DEFAULT` | 1 cho cả app | Hầu hết mọi thứ | Không được giữ state theo request |
| `REQUEST` | 1 mỗi request | Thật sự cần dựng lại theo request | Tạo object mỗi request, lan lên trên |
| `TRANSIENT` | 1 cho mỗi nơi tiêm | Logger gắn tên class | Nhiều instance hơn |

```ts
@Injectable({ scope: Scope.REQUEST })
export class TenantContext {
  readonly tenantId: string;
  constructor(@Inject(REQUEST) req: Request) {
    this.tenantId = String(req.headers['x-tenant-id']);
  }
}
```

**Request scope lan ngược lên**: ai phụ thuộc vào provider request-scoped thì cũng thành request-scoped.

Lý do: singleton chỉ được tạo một lần lúc boot, khi đó chưa có request nào, nên nó không thể giữ một instance "của request hiện tại". Nest buộc phải tạo lại cả người phụ thuộc. Mỗi request nhận một context id; Nest dựng instance của các class request-scoped trong chuỗi đó theo id ấy, còn singleton thì lấy từ cache như cũ. Chi phí vì thế tỉ lệ với **số class bị lan**, không phải một class bạn đánh dấu. Một logger request-scoped được inject khắp nơi có thể biến gần cả app thành request-scoped.

```mermaid
flowchart BT
    R["TenantContext (REQUEST)"] --> S["OrdersService (thành REQUEST)"]
    S --> C["OrdersController (thành REQUEST)"]
    L["LoggerService (vẫn singleton)"] --> S
```

`TRANSIENT` không lan như vậy: singleton tiêm một transient thì nhận instance riêng, bản thân nó vẫn singleton.

Provider transient biết ai đang tạo mình qua `INQUIRER`:

```ts
@Injectable({ scope: Scope.TRANSIENT })
export class HelloLogger {
  constructor(@Inject(INQUIRER) private readonly parent: object) {}
  log(msg: string) { console.log(`${this.parent?.constructor?.name}: ${msg}`); }
}
```

**Durable provider** cho multi-tenant: dùng lại cây DI theo tenant thay vì theo request. Cần đăng ký `ContextIdStrategy` qua `ContextIdFactory.apply()` và khai `{ scope: Scope.REQUEST, durable: true }`. Không hợp khi số tenant rất lớn.

❌ Giữ dữ liệu người dùng trong singleton:

```ts
@Injectable()
class CartService {
  private currentUserId?: string;           // mọi request dùng chung!
  async add(userId: string, item: Item) {
    this.currentUserId = userId;
    await this.repo.check(item);            // request khác chen vào đây
    return this.repo.add(this.currentUserId!, item); // có thể là user khác
  }
}
```

✅ Truyền qua tham số, hoặc dùng `AsyncLocalStorage`.

## 7. AsyncLocalStorage thay cho request scope

Docs Nest khuyên dùng `AsyncLocalStorage` cho dữ liệu theo request (user, tenant, request id) để provider vẫn là singleton. Chạy được bằng `node als.ts`:

```ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const als = new AsyncLocalStorage<{ requestId: string }>();

// Service là singleton, không nhận request qua tham số
class OrdersService {
  async create(delay: number) {
    await sleep(delay);
    return `order tạo bởi ${als.getStore()?.requestId}`;
  }
}

const service = new OrdersService();
const results = await Promise.all([
  als.run({ requestId: 'req-A' }, () => service.create(20)),
  als.run({ requestId: 'req-B' }, () => service.create(5)),
]);
console.log(results); // [ 'order tạo bởi req-A', 'order tạo bởi req-B' ]
```

Trong Nest, mở context bằng middleware:

```ts
@Injectable()
export class ContextMiddleware implements NestMiddleware {
  constructor(private readonly als: AsyncLocalStorage<{ requestId: string }>) {}
  use(req: Request, _res: Response, next: NextFunction) {
    this.als.run({ requestId: req.header('x-request-id') ?? randomUUID() }, () => next());
  }
}
```

Có thư viện `nestjs-cls` gói sẵn cách làm này.

## 8. Circular dependency

`A` cần `B`, `B` cần `A`.

```ts
@Injectable()
export class UsersService {
  constructor(
    @Inject(forwardRef(() => AuthService)) private readonly auth: AuthService,
  ) {}
}
// AuthService cũng phải forwardRef(() => UsersService)
// Giữa hai module: imports: [forwardRef(() => AuthModule)] ở cả hai phía
```

Cần phân biệt hai loại vòng, vì lỗi trông khác nhau:

| Loại vòng | Triệu chứng | `forwardRef` giải quyết vì |
|---|---|---|
| Giữa hai **provider** | `CircularDependencyException` hoặc lỗi không resolve được lúc boot | Cho một phía nhận object chưa dựng xong |
| Giữa hai **file import** nhau | Metadata nhận `undefined`, lỗi resolve ghi `?` hoặc `undefined` | `() => AuthService` đọc class muộn, sau khi cả hai file nạp xong |

`forwardRef` chỉ là băng dán:

- Thứ tự khởi tạo không xác định.
- Trong constructor chưa được dùng dependency đó. Nest đưa vào prototype rỗng tạo ở lượt một; sau khi chạy constructor thật, nó chép property sang object ấy bằng `Object.assign`. Field `#private` không được chép, nên gọi method đụng tới `#field` sẽ ném `TypeError`.
- Với request-scoped hoặc durable provider, giá trị có thể `undefined`.

Cách sửa tận gốc:

| Cách | Ý tưởng |
|---|---|
| Tách phần dùng chung | `UserLookupService` mà cả hai cùng phụ thuộc |
| Đảo chiều bằng event | `UsersService` phát `user.deleted`, `AuthService` lắng nghe |
| Thêm lớp điều phối | Use case gọi cả hai, hai service không biết nhau |

Với project ESM, vòng import giữa hai file còn có thể gây `ReferenceError: Cannot access 'X' before initialization` do decorator metadata đọc class ngay lúc nạp module.

## 9. ModuleRef

Lấy provider một cách chủ động (factory, plugin, chiến lược chọn lúc runtime):

```ts
@Injectable()
export class PaymentFactory implements OnModuleInit {
  private stripe!: StripeGateway;
  constructor(private readonly moduleRef: ModuleRef) {}

  async onModuleInit() {
    this.stripe = this.moduleRef.get(StripeGateway);            // singleton trong module này
    const mail = this.moduleRef.get(Mailer, { strict: false }); // tìm toàn app
    const ctx = await this.moduleRef.resolve(HelloLogger);      // transient/request: dùng resolve
    const tmp = await this.moduleRef.create(ReportBuilder);     // class chưa đăng ký provider
  }
}
```

Lạm dụng `ModuleRef` là **service locator**: dependency bị giấu trong thân hàm. Ưu tiên constructor.

## 10. Câu hỏi phỏng vấn

> [!question]- Dependency Injection là gì, lợi ích?
> Object nhận dependency từ bên ngoài thay vì tự tạo. Giảm coupling, dễ test (thay bằng mock), tái sử dụng, quản lý vòng đời tập trung.

> [!question]- useClass khác useExisting?
> `useClass` tạo instance cho token. `useExisting` là bí danh trỏ tới instance của provider đã đăng ký.

> [!question]- Vì sao nên tránh REQUEST scope?
> Phải dựng lại instance cho mỗi request và lan lên cả controller, tăng latency và GC. Dữ liệu theo request dùng `AsyncLocalStorage`.

> [!question]- Làm sao inject theo interface?
> Interface không có lúc runtime. Dùng abstract class làm token, hoặc symbol kèm `@Inject()`.

> [!question]- Circular dependency xử lý thế nào?
> Tạm thời bằng `forwardRef` hai phía. Đúng hơn là tách phần chung, dùng event hoặc lớp điều phối.

## Tham khảo

- [Custom providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes)
- [Circular dependency](https://docs.nestjs.com/fundamentals/circular-dependency)
- [Async local storage](https://docs.nestjs.com/recipes/async-local-storage)

---

Bài trước: [Module, controller, provider](./02-modules-controllers-providers.md) · Bài tiếp: [Dynamic module và lifecycle](./04-dynamic-modules-and-lifecycle.md)
