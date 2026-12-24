---
title: "NestJS: module, controller, provider"
status: done
---

# Module, controller, provider

> [!summary] Tóm tắt
> - **Module** là ranh giới đóng gói: provider chỉ thấy được bên trong module, trừ khi được `exports` và module kia `imports`.
> - **Controller** ánh xạ HTTP request vào method. Không chứa nghiệp vụ.
> - **Provider** (service, repository, factory, helper) là thứ DI container tạo và tiêm. Mặc định là **singleton**.

## Mục lục

- [1. Module](#1-module)
- [2. Controller](#2-controller)
- [3. Đọc dữ liệu từ request](#3-đọc-dữ-liệu-từ-request)
- [4. Điều khiển response](#4-điều-khiển-response)
- [5. Route, wildcard và versioning](#5-route-wildcard-và-versioning)
- [6. Provider và service](#6-provider-và-service)
- [7. Chia module theo tính năng](#7-chia-module-theo-tính-năng)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Module

```ts
@Module({
  imports: [DatabaseModule],        // module khác mà module này cần
  controllers: [UsersController],   // route
  providers: [UsersService],        // thứ module này tạo ra
  exports: [UsersService],          // phần công khai cho module khác
})
export class UsersModule {}
```

Quy tắc hiển thị:

```mermaid
flowchart LR
    subgraph UsersModule
        US["UsersService (exported)"]
        PH["PasswordHasher (private)"]
    end
    subgraph OrdersModule
        OS["OrdersService"]
    end
    OS -- "inject được" --> US
    OS -. "KHÔNG inject được" .-> PH
```

```ts
@Module({
  imports: [UsersModule],     // ✅ import module, không khai báo lại service
  providers: [OrdersService],
})
export class OrdersModule {}
```

### Container tìm một dependency ở đâu

Mỗi module giữ bảng provider riêng. Khi `OrdersService` (thuộc `OrdersModule`) cần `UsersService`, Nest không tìm khắp app mà tìm theo thứ tự:

1. Provider của chính `OrdersModule`.
2. `exports` của các module có trong `imports` (kể cả module được re-export nhiều tầng).
3. Export của global module, vì Nest tự gắn chúng vào `imports` của mọi module.

Không thấy thì dừng ngay lúc boot với `UnknownDependenciesException`.

| Cấu hình | `OrdersService` cần `UsersService` | Lý do |
|---|---|---|
| `UsersModule` export, `OrdersModule` import | Được, instance của `UsersModule` | Bước 2 |
| `UsersModule` export, `OrdersModule` **không** import | Lỗi boot | Export không tự lan ra toàn app |
| Import nhưng `UsersModule` không export | Lỗi boot | Provider private |
| `OrdersModule` tự khai `providers: [UsersService]` | Được, nhưng là instance **khác** | Bước 1 thắng, không cần import gì |

Dòng cuối là dạng lỗi khó thấy nhất vì app vẫn chạy. Nó còn đòi `OrdersModule` phải thấy được mọi dependency của `UsersService` (ví dụ `PasswordHasher` private), nếu không sẽ báo lỗi ở một class bạn không hề sửa.

`exports` là danh sách **token**, không phải cơ chế bảo mật: TypeScript vẫn cho `import { PasswordHasher }` từ file khác. Ranh giới chỉ được kiểm khi DI resolve. `ModuleRef.get(..., { strict: false })` cũng đi xuyên qua ranh giới này ([bài 03](./03-dependency-injection.md#9-moduleref)).

### Module được dùng chung thế nào

Static module (import bằng class) là **singleton**: nhiều nơi import `UsersModule` vẫn dùng chung một instance `UsersService`. Dynamic module thì khác, mặc định được nhận diện theo object reference ([bài 04](./04-dynamic-modules-and-lifecycle.md#4-forroot-register-forfeature)). Nếu thay vì import module, bạn viết `providers: [UsersService]` trong `OrdersModule`, Nest tạo **instance thứ hai** (state và cache bị tách đôi).

**Re-export** module để gom:

```ts
@Module({
  imports: [ConfigModule, LoggerModule],
  exports: [ConfigModule, LoggerModule],
})
export class CoreModule {}
```

**Global module**: export của nó dùng được ở mọi nơi mà không cần import.

```ts
@Global()
@Module({ providers: [ClockService], exports: [ClockService] })
export class ClockModule {}  // vẫn phải import một lần ở AppModule
```

Chỉ dùng `@Global()` cho hạ tầng thật sự dùng khắp nơi (config, logger, DB). Lạm dụng làm mất khả năng nhìn `imports` để biết module phụ thuộc gì.

## 2. Controller

```ts
import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { UsersService } from './users.service.js';
import { CreateUserDto, UpdateUserDto, ListUsersQuery } from './users.dto.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  findAll(@Query() query: ListUsersQuery) {
    return this.users.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.users.findOne(id);
  }

  @Post()                         // mặc định 201
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT) // 204
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.users.remove(id);
  }
}
```

Status mặc định: `200`, riêng `@Post()` là `201`. Handler có thể trả giá trị thường, `Promise` hoặc `Observable` (Nest subscribe và lấy giá trị **cuối cùng** trước khi stream hoàn tất). Object và array được serialize thành JSON.

### Decorator biến thành route bằng cách nào

`@Controller('users')` và `@Get(':id')` không đăng ký gì vào server. Chúng chỉ gắn metadata (path, HTTP method) lên class và method. Khi `app.init()` chạy, Nest đọc metadata của từng controller, ghép prefix, version và path, rồi đăng ký vào Express/Fastify **một closure** cho mỗi method. Closure đó đã gắn sẵn guard, interceptor, pipe và filter của route ([bài 05](./05-request-lifecycle.md)).

```text
GET /api/users/7
  → router của Express khớp '/api/users/:id'
  → closure của Nest: guard → interceptor → pipe ('7' → 7)
  → usersController.findOne(7)
  → giá trị trả về → adapter ghi status 200 + JSON
```

Controller cũng do DI container tạo (một instance dùng chung cho mọi request khi ở scope mặc định), nhưng không phải provider: class khác không inject được controller, và state theo request không được đặt vào field của nó.

DTO nên là **class**, không phải `interface`: interface biến mất sau khi compile nên pipe không biết kiểu.

## 3. Đọc dữ liệu từ request

| Decorator | Tương đương Express |
|---|---|
| `@Req()` | `req` |
| `@Body(key?)` | `req.body` / `req.body[key]` |
| `@Query(key?)` | `req.query` |
| `@Param(key?)` | `req.params` |
| `@Headers(name?)` | `req.headers` |
| `@Ip()` | `req.ip` |
| `@HostParam()` | tham số trong `@Controller({ host })` |
| `@RawBody()` | body chưa parse (cần `rawBody: true` khi tạo app, dùng cho webhook verify chữ ký) |

> [!warning] Query lồng nhau với Express 5
> Query parser mặc định của Express 5 là `simple`: `?filter[name]=a` **không** thành object lồng. Nếu cần:
> ```ts
> const app = await NestFactory.create<NestExpressApplication>(AppModule);
> app.set('query parser', 'extended');
> ```

Mọi giá trị từ `@Query()` và `@Param()` đến dưới dạng **chuỗi**. Dùng pipe để ép kiểu ([bài 05](./05-request-lifecycle.md#5-pipe)).

## 4. Điều khiển response

```ts
@Get('report')
@Header('Cache-Control', 'no-store')
report() { return { ok: true }; }

@Get('docs')
@Redirect('https://docs.nestjs.com', 302)
docs() {}
```

Hai chế độ response:

| Chế độ | Cách viết | Được | Mất |
|---|---|---|---|
| **Standard** (nên dùng) | `return value` | Interceptor, `@HttpCode`, serialization | |
| **Library-specific** | `@Res() res` rồi `res.send()` | Toàn quyền | Phải tự gửi response, interceptor map response không chạy, gắn chặt Express |
| **Passthrough** | `@Res({ passthrough: true }) res` | Set cookie/header **và** vẫn `return` | |

```ts
@Post('login')
async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
  const { sessionId, user } = await this.auth.login(dto);
  res.cookie('sid', sessionId, { httpOnly: true, secure: true, sameSite: 'lax' });
  return user;
}
```

❌ Dùng `@Res()` (không passthrough) rồi `return`: request **treo** vì Nest chờ bạn tự gửi.

## 5. Route, wildcard và versioning

**Thứ tự khai báo quan trọng** (với Express):

```ts
@Get(':id')   findOne() {}
@Get('me')    me() {}      // ❌ không bao giờ chạy: 'me' khớp ':id' trước
```

Đặt route tĩnh trước route có tham số. NestJS 12 có option `routeConflictPolicy` trong `NestApplicationOptions` để phát hiện route trùng hoặc bị che, và `routeResolutionStrategy` để chọn theo độ cụ thể; cả hai mặc định giữ hành vi cũ.

Lý do: router của Express thử các route theo đúng thứ tự đăng ký và dừng ở route khớp đầu tiên, mà Nest đăng ký theo thứ tự method trong class. Với code trên, `GET /users/me` chạy `findOne('me')`; nếu có `ParseIntPipe` thì client nhận `400`, một lỗi không hề gợi ý rằng vấn đề nằm ở routing. Thứ tự giữa **hai controller** khác nhau phụ thuộc thứ tự module được duyệt, nên đừng để hai controller có path chồng nhau.

**Wildcard** (cú pháp từ Nest 11 / Express 5): wildcard phải có tên.

```ts
@Get('files/*path')      // khớp files/a, files/a/b — không khớp 'files/'
@Get('files/{*path}')    // khớp cả 'files/'
```

**Versioning**:

```ts
app.enableVersioning({ type: VersioningType.URI });  // /v1/users

@Controller({ path: 'users', version: '2' })
export class UsersV2Controller {}
```

| Kiểu | Client gửi |
|---|---|
| `URI` (mặc định) | `/v1/users` |
| `HEADER` | header tự đặt, ví dụ `X-API-Version: 1` |
| `MEDIA_TYPE` | `Accept: application/json;v=1` |
| `CUSTOM` | `extractor` tự viết |

`VERSION_NEUTRAL` cho route khớp mọi version. Thiết kế version API: [HTTP và REST](../api-design/01-http.md).

## 6. Provider và service

Provider là bất cứ thứ gì đăng ký vào DI: service, repository, factory, client bên ngoài, hằng số.

```ts
@Injectable()
export class UsersService {
  constructor(
    private readonly repo: UsersRepository,
    private readonly mailer: MailerService,
  ) {}

  async create(dto: CreateUserDto) {
    if (await this.repo.existsByEmail(dto.email)) {
      throw new ConflictException('Email đã được dùng');
    }
    const user = await this.repo.insert(dto);
    await this.mailer.sendWelcome(user.email);
    return user;
  }
}
```

Trách nhiệm của service: nghiệp vụ, điều phối repository và client ngoài. Nếu service còn được gọi từ queue hay microservice, ném `HttpException` sẽ lạc ngữ cảnh. Khi đó ném **lỗi nghiệp vụ** rồi map sang HTTP ở filter:

```ts
export class EmailTakenError extends Error {}

@Catch(EmailTakenError)
export class EmailTakenFilter implements ExceptionFilter {
  catch(_e: EmailTakenError, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>()
      .status(409).json({ statusCode: 409, message: 'Email đã được dùng' });
  }
}
```

Dependency tuỳ chọn và property injection:

```ts
constructor(@Optional() @Inject('OPTIONS') private readonly options?: Options) {}

@Inject(Logger) private readonly logger!: Logger; // property injection
```

Ưu tiên **constructor injection**: dependency rõ ràng và test chỉ cần `new`. Property injection chủ yếu để tránh `super(...)` dài trong class con (inheritance).

## 7. Chia module theo tính năng

```text
src/
├── app.module.ts
├── core/                 # config, logger, database (global, import một lần)
├── common/               # guard, pipe, filter, decorator dùng chung
└── modules/
    ├── users/
    │   ├── dto/
    │   ├── users.controller.ts
    │   ├── users.service.ts
    │   ├── users.repository.ts
    │   └── users.module.ts
    └── orders/
```

| Chia theo | Ưu | Nhược |
|---|---|---|
| **Tính năng** (nên dùng) | Sửa một tính năng ở một chỗ, ranh giới rõ | Cần kỷ luật với `common/` |
| Loại file (`controllers/`, `services/`) | Quen với người mới | Module không còn là ranh giới, dễ phụ thuộc chéo |

Tránh **barrel file** (`index.ts` re-export) cho class module và provider: dễ tạo circular import.

## 8. Lỗi thường gặp

```text
Nest can't resolve dependencies of the OrdersService (?). Please make sure that the argument
UsersService at index [0] is available in the OrdersModule context.
```

Đọc từ dưới lên: `OrdersService` cần `UsersService` ở tham số số 0 nhưng `OrdersModule` không thấy. Kiểm tra theo thứ tự:

| Nguyên nhân | Cách sửa |
|---|---|
| Chưa `exports` ở `UsersModule` | Thêm vào `exports` |
| Chưa `imports: [UsersModule]` | Import module |
| Quên `@Injectable()` | Thêm decorator |
| Dùng `import type { UsersService }` | Import giá trị, vì DI cần class lúc runtime |
| Tham số kiểu `interface` | Dùng token + `@Inject()` ([bài 03](./03-dependency-injection.md)) |
| Hiện `?` là `Object`/`undefined` | Thường là circular import |

## 9. Câu hỏi phỏng vấn

> [!question]- Module trong NestJS dùng để làm gì?
> Gom controller và provider liên quan, làm ranh giới đóng gói và khai báo quan hệ phụ thuộc. Mỗi app có ít nhất root module.

> [!question]- Controller làm gì, service làm gì?
> Controller nhận request, lấy và validate input, gọi service, trả response. Service chứa nghiệp vụ và thao tác dữ liệu, không biết gì về HTTP.

> [!question]- Hai module cùng khai báo một service trong providers thì sao?
> Có hai instance riêng. Muốn dùng chung phải khai báo ở một module, `exports`, rồi module kia `imports`.

> [!question]- Khi nào dùng @Res()?
> Khi cần API riêng của Express/Fastify. Nên kèm `passthrough: true` để giữ interceptor và cách trả response chuẩn.

## Tham khảo

- [Controllers](https://docs.nestjs.com/controllers)
- [Providers](https://docs.nestjs.com/providers)
- [Modules](https://docs.nestjs.com/modules)
- [Versioning](https://docs.nestjs.com/http/versioning)

---

Bài trước: [Giới thiệu](./01-introduction.md) · Bài tiếp: [Dependency Injection](./03-dependency-injection.md)
