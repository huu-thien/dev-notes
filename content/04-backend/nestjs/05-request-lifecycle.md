---
title: "NestJS: request lifecycle — middleware, guard, interceptor, pipe, filter"
status: done
---

# Request lifecycle: middleware, guard, interceptor, pipe, filter

> [!summary] Tóm tắt
> - Thứ tự: **Middleware → Guard → Interceptor (trước) → Pipe → Handler → Interceptor (sau) → Response**. Lỗi ở bất kỳ đâu đi tới **Exception filter**.
> - Guard, interceptor, pipe chạy theo **global → controller → route**. Interceptor chiều về chạy ngược. Filter đi từ **route → controller → global**.
> - Middleware không biết handler nào sẽ chạy; guard và interceptor biết nhờ `ExecutionContext`.

## Mục lục

- [1. Bức tranh tổng](#1-bức-tranh-tổng)
- [2. Middleware](#2-middleware)
- [3. Guard](#3-guard)
- [4. Interceptor](#4-interceptor)
- [5. Pipe](#5-pipe)
- [6. Exception filter](#6-exception-filter)
- [7. ExecutionContext và custom decorator](#7-executioncontext-và-custom-decorator)
- [8. Đăng ký global đúng cách](#8-đăng-ký-global-đúng-cách)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bức tranh tổng

```mermaid
flowchart TB
    Req["Request"] --> MW["Middleware"]
    MW --> G["Guard"]
    G --> I1["Interceptor trước"]
    I1 --> P["Pipe"]
    P --> H["Handler và service"]
    H --> I2["Interceptor sau"]
    I2 --> Res["Response"]
    G -. "throw" .-> F["Exception filter"]
    P -. "throw" .-> F
    H -. "throw" .-> I2
    I2 -. "lỗi" .-> F
    F --> Res
```

| Thành phần | Dùng cho | Biết handler? | Đổi được input/output? |
|---|---|---|---|
| Middleware | Request id, cookie, log thô, CORS | Không | Sửa `req`/`res` |
| Guard | Xác thực, phân quyền (cho đi hay không) | Có | Không nên |
| Interceptor | Đo thời gian, bọc response, cache, timeout | Có | Response |
| Pipe | Validate và ép kiểu tham số | Biết metadata của tham số | Input |
| Filter | Chuyển lỗi thành response | Có | Response lỗi |

Mô phỏng lớp "củ hành" bằng TypeScript thuần (chạy được, không phải code Nest):

```ts
type Ctx = { body: any; log: string[] };
type Handler = (ctx: Ctx) => Promise<unknown>;
type Interceptor = (ctx: Ctx, next: () => Promise<unknown>) => Promise<unknown>;

const interceptor = (name: string): Interceptor => async (ctx, next) => {
  ctx.log.push(`${name} before`);
  try {
    return await next();
  } finally {
    ctx.log.push(`${name} after`);
  }
};

async function handle(body: unknown, handler: Handler) {
  const ctx: Ctx = { body, log: [] };
  try {
    ctx.log.push('middleware');
    ctx.log.push('guard');
    const chain = [interceptor('global'), interceptor('controller'), interceptor('route')]
      .reduceRight<() => Promise<unknown>>(
        (next, i) => () => i(ctx, next),
        async () => {
          ctx.log.push('pipe');
          if (!ctx.body) throw new Error('body rỗng');
          ctx.log.push('handler');
          return handler(ctx);
        },
      );
    await chain();
  } catch (e) {
    ctx.log.push(`filter: ${(e as Error).message}`);
  }
  return ctx.log.join(' | ');
}

console.log(await handle({ a: 1 }, async () => 'ok'));
// middleware | guard | global before | controller before | route before | pipe | handler | route after | controller after | global after
console.log(await handle(null, async () => 'ok'));
// middleware | guard | global before | controller before | route before | pipe | route after | controller after | global after | filter: body rỗng
```

Mô phỏng trên rút gọn hai điểm: Nest nối interceptor bằng Observable, và pipe của nhiều tham số không chạy lần lượt (xem dưới).

### Trace một request thật

Đăng ký: `RequestIdMiddleware` cho mọi route, `APP_GUARD` là `AuthGuard`, `APP_INTERCEPTOR` là `TimingInterceptor`, global `ValidationPipe({ transform: true })`.

```ts
@Controller('orders')
@UseGuards(RolesGuard)
export class OrdersController {
  @Post(':id/items')
  @UseInterceptors(EnvelopeInterceptor)
  addItem(@Param('id', ParseIntPipe) id: number, @Body() dto: AddItemDto) {
    return this.orders.addItem(id, dto);
  }
}
```

`POST /orders/7/items` với body `{"qty": 2}`:

| Bước | Chạy gì | Trạng thái sau bước |
|---|---|---|
| 1 | `RequestIdMiddleware` | Có `x-request-id`; chưa biết handler |
| 2 | `AuthGuard` (global) | `request.user` được gán |
| 3 | `RolesGuard` (controller) | Đọc metadata của `addItem`, cho qua |
| 4 | `TimingInterceptor` trước | Bấm giờ, gọi `next.handle()` |
| 5 | `EnvelopeInterceptor` trước | Gọi `next.handle()` |
| 6 | Pipe của `dto` và `id` | `dto` là instance `AddItemDto`, `id` là số `7` |
| 7 | `addItem(7, dto)` | Trả `{ itemId: 3 }` |
| 8 | `EnvelopeInterceptor` sau | `{ data: { itemId: 3 } }` |
| 9 | `TimingInterceptor` sau | Log thời gian |
| 10 | Adapter ghi response | `201`, sự kiện `finish` cho middleware log |

Đổi một điều kiện thì đường đi đổi:

| Điều kiện | Dừng ở | Không chạy | Ai thấy lỗi |
|---|---|---|---|
| Không có token | Bước 2 (`401`) | Interceptor, pipe, handler | Filter; `TimingInterceptor` **không** thấy |
| Sai role | Bước 3 (`403`) | Từ bước 4 | Filter |
| `qty: -1` | Bước 6 (`400`) | Handler | `finalize` của interceptor, rồi filter |
| Service ném `ConflictException` | Bước 7 (`409`) | `map` của envelope | `finalize`/`catchError`, rồi filter |

Hai hệ quả suy ra từ thứ tự này. Guard chạy **trước** pipe nên chỉ thấy input thô: `request.params.id` còn là chuỗi `'7'` và body chưa được validate, đừng tin kiểu của chúng trong guard. Log những request bị guard chặn thì phải đặt ở middleware hoặc filter, không đặt ở interceptor.

Thứ tự được cố định lúc boot: khi đăng ký route, Nest gom sẵn guard, interceptor, pipe của từng method thành một closure. Class truyền vào `@UseGuards(RolesGuard)` được container của **module chứa controller** khởi tạo, nên dependency của guard phải nhìn thấy được từ module đó.

## 2. Middleware

```ts
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const id = req.header('x-request-id') ?? randomUUID();
    res.setHeader('x-request-id', id);
    const start = performance.now();
    res.on('finish', () => {
      console.log(`${id} ${req.method} ${req.originalUrl} ${res.statusCode} ${(performance.now() - start).toFixed(1)}ms`);
    });
    next();          // quên gọi next() → request treo
  }
}

@Module({ imports: [CatsModule] })
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestIdMiddleware)
      .exclude({ path: 'health', method: RequestMethod.GET })
      .forRoutes('{*splat}');     // mọi route, gồm cả '/'
  }
}
```

Middleware đăng ký trong `configure()`, không phải trong `@Module()`. `forRoutes` nhận path, `{ path, method }` hoặc class controller.

Dạng hàm, không cần DI:

```ts
export function logger(req: Request, _res: Response, next: NextFunction) {
  console.log(req.method, req.url);
  next();
}
app.use(logger);   // global trong main.ts, không dùng được DI container
```

## 3. Guard

Guard trả `true` để đi tiếp, `false` → `403 Forbidden`. Muốn `401` thì ném `UnauthorizedException`.

```ts
export const Roles = Reflector.createDecorator<string[]>();

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const { user } = context.switchToHttp().getRequest<{ user?: { roles: string[] } }>();
    return required.some((role) => user?.roles.includes(role));
  }
}

@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)   // chạy đúng thứ tự khai báo
export class AdminController {
  @Get('stats')
  @Roles(['admin'])
  stats() { return { users: 1 }; }
}
```

`canActivate` có thể trả `Promise` hoặc `Observable`; Nest chạy guard **tuần tự** và dừng ở guard đầu tiên từ chối, nên guard sau được phép giả định guard trước đã thành công. `getAllAndOverride` lấy giá trị đầu tiên tìm thấy (handler đè class). `getAllAndMerge` gộp cả hai. Xác thực JWT chi tiết: [bài 14](./14-auth-and-security.md).

## 4. Interceptor

Bọc quanh handler, làm việc với **RxJS Observable**. `next.handle()` chưa chạy handler cho tới khi được subscribe.

```ts
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = performance.now();
    const name = `${context.getClass().name}.${context.getHandler().name}`;
    return next.handle().pipe(
      finalize(() => console.log(`${name} ${(performance.now() - start).toFixed(1)}ms`)),
    );   // finalize chạy cả khi lỗi, tap() thì không
  }
}

@Injectable()
export class EnvelopeInterceptor<T> implements NestInterceptor<T, { data: T }> {
  intercept(_ctx: ExecutionContext, next: CallHandler<T>) {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      timeout(5000),
      catchError((err) =>
        throwError(() => (err instanceof TimeoutError ? new RequestTimeoutException() : err)),
      ),
    );
  }
}
```

> [!warning] Timeout không huỷ công việc
> Client nhận `408` nhưng Promise bên trong vẫn chạy tiếp và có thể vẫn ghi DB. Muốn dừng thật phải truyền `AbortSignal` xuống tầng dưới.

`intercept()` chạy phần "trước" khi được gọi và trả về một Observable mô tả phần "sau". `next.handle()` của interceptor ngoài dẫn vào `intercept()` của interceptor trong; lớp trong cùng mới chạy pipe và handler. Vì handler nằm sau `next.handle()`, operator như `retry()` subscribe lại sẽ **chạy lại cả pipe và handler**: chỉ dùng cho thao tác idempotent.

Interceptor có thể **không gọi** `next.handle()` (ví dụ cache):

```ts
intercept(ctx: ExecutionContext, next: CallHandler) {
  const cached = this.lookup(ctx);
  return cached ? of(cached) : next.handle();   // handler không chạy
}
```

Khi cache hit, **pipe cũng không chạy** vì pipe nằm bên trong `next.handle()`. Key cache do đó dựng từ input thô chưa validate, và đừng đặt logic bắt buộc (audit, kiểm tra quyền) trong pipe hay handler rồi kỳ vọng nó luôn chạy.

Map response không hoạt động khi handler dùng `@Res()` không có `passthrough`.

## 5. Pipe

Hai nhiệm vụ: **transform** (chuỗi → số) và **validate** (sai thì ném lỗi). Chạy ngay trước handler, trên từng tham số.

Pipe có sẵn: `ValidationPipe`, `StandardSchemaValidationPipe`, `ParseIntPipe`, `ParseFloatPipe`, `ParseBoolPipe`, `ParseArrayPipe`, `ParseUUIDPipe`, `ParseEnumPipe`, `ParseDatePipe`, `ParseFilePipe`, `DefaultValuePipe`.

```ts
@Get()
list(
  @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  @Query('active', new DefaultValuePipe(true), ParseBoolPipe) active: boolean,
  @Query('ids', new ParseArrayPipe({ items: Number, separator: ',', optional: true })) ids?: number[],
) {}

@Get(':id')
findOne(@Param('id', new ParseIntPipe({ errorHttpStatusCode: HttpStatus.NOT_ACCEPTABLE })) id: number) {}
```

Custom pipe:

```ts
@Injectable()
export class SlugPipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    if (typeof value !== 'string' || !/^[a-z0-9-]+$/.test(value)) {
      throw new BadRequestException(`${metadata.data} phải là slug`);
    }
    return value;
  }
}
```

Trên **một tham số**, các pipe chạy nối tiếp: global → controller → route → pipe gắn ở tham số, đầu ra của pipe trước là đầu vào của pipe sau. Giữa **nhiều tham số**, docs mô tả thứ tự từ tham số cuối về đầu. Trong source 12.7.6 đó là thứ tự **khởi động**: các chuỗi pipe chạy đồng thời và được gom bằng `Promise.all`. Vì vậy đừng để pipe của tham số này phụ thuộc vào kết quả pipe của tham số khác, và khi nhiều tham số cùng sai thì client chỉ nhận một lỗi.

Global `ValidationPipe({ transform: true })` chạy trước pipe ở tham số và có thể đổi giá trị trước khi `ParseBoolPipe` thấy, xem [bài 06](./06-validation-and-serialization.md#2-validationpipe-và-class-validator).

## 6. Exception filter

Nest có sẵn filter global: `HttpException` → đúng status; lỗi khác → `500` với message `Internal server error` (không lộ chi tiết).

```ts
throw new NotFoundException('Không tìm thấy đơn hàng');
throw new BadRequestException('Payload không hợp lệ', {
  cause: originalError,        // để log, KHÔNG gửi về client
  errorCode: 'ORDER-0001',     // NestJS 12: có trong body response
});
throw new HttpException({ error: 'quota', retryAfter: 60 }, HttpStatus.TOO_MANY_REQUESTS);
```

Catch-all dùng chung cho Express và Fastify:

```ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.adapterHost;
    const ctx = host.switchToHttp();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) this.logger.error(exception instanceof Error ? exception.stack : exception);

    httpAdapter.reply(
      ctx.getResponse(),
      {
        statusCode: status,
        message: exception instanceof HttpException ? exception.message : 'Internal server error',
        path: httpAdapter.getRequestUrl(ctx.getRequest()),
        timestamp: new Date().toISOString(),
      },
      status,
    );
  }
}
```

Muốn giữ hành vi mặc định và chỉ thêm việc (ví dụ gửi Sentry), extend `BaseExceptionFilter` rồi gọi `super.catch()`.

Nest chọn filter bằng cách xếp danh sách `[global, controller, route]`, đảo ngược lại rồi lấy filter **đầu tiên** có `@Catch()` khớp kiểu exception (`instanceof`; `@Catch()` rỗng khớp mọi thứ). Đó là lý do route thắng global, và trong cùng một `@UseFilters(A, B)` thì `B` được xét trước `A`.

Lỗi ném **trong chính filter** không được filter khác đỡ, nên filter phải viết phòng thủ. Nếu response đã bắt đầu gửi (stream), filter không đổi được status nữa.

Quy tắc:

- Exception chỉ được **một** filter xử lý, không chuyển tiếp sang filter cấp khác.
- Lỗi đã `try/catch` thì filter không thấy.
- Lỗi từ middleware chỉ tới được filter global.
- Khi có cả catch-all và filter theo kiểu, khai báo **catch-all trước** để filter cụ thể vẫn nhận đúng loại của nó.
- Lỗi ném trong `setTimeout` hay promise không được `await` **không** tới filter.

## 7. ExecutionContext và custom decorator

`ExecutionContext` mở rộng `ArgumentsHost`, dùng được cho HTTP, RPC, WebSocket:

```ts
if (context.getType() === 'http') context.switchToHttp().getRequest();
else if (context.getType() === 'rpc') context.switchToRpc().getData();
else context.switchToWs().getClient();
```

Custom param decorator:

```ts
export const CurrentUser = createParamDecorator(
  (field: keyof User | undefined, ctx: ExecutionContext) => {
    const user = ctx.switchToHttp().getRequest().user as User;
    return field ? user?.[field] : user;
  },
);

@Get('me')
me(@CurrentUser() user: User, @CurrentUser('id') id: number) {}
```

Gộp nhiều decorator:

```ts
export const AdminOnly = () =>
  applyDecorators(Roles(['admin']), UseGuards(AuthGuard, RolesGuard));
```

## 8. Đăng ký global đúng cách

```ts
// ❌ cách 1 trong main.ts: không inject được dependency
app.useGlobalGuards(new AuthGuard(/* tự truyền mọi thứ */));

// ✅ cách 2: provider đặc biệt, có DI
@Module({
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },   // nhiều APP_GUARD chạy theo thứ tự khai báo
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: TimingInterceptor },
    { provide: APP_PIPE, useClass: ValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
```

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Phân quyền trong middleware | Guard: đọc được metadata của handler |
| Validate thủ công trong controller | Pipe |
| Guard đọc `request.user` nhưng chạy trước guard xác thực | Xếp `AuthGuard` trước `RolesGuard` |
| `catchError` trong interceptor rồi nuốt lỗi | Ném lại để filter xử lý |
| Gọi `next.handle()` rồi không `return` | Luôn trả Observable |
| Trả message lỗi DB cho client | Log chi tiết, trả message chung |

## 10. Câu hỏi phỏng vấn

> [!question]- Thứ tự xử lý một request trong Nest?
> Middleware → guard → interceptor (trước) → pipe → handler → interceptor (sau) → response; lỗi → exception filter. Cấp độ: global → controller → route, chiều về và filter đi ngược.

> [!question]- Guard khác middleware?
> Middleware chạy trước, không biết handler nào sẽ được gọi. Guard có `ExecutionContext` nên đọc được metadata (role, public) và quyết định cho phép hay không.

> [!question]- Interceptor làm được gì?
> Thêm logic trước và sau handler, biến đổi response hoặc exception, thay hẳn handler (cache), đặt timeout.

> [!question]- Pipe dùng để làm gì?
> Biến đổi và validate input trước khi vào handler; fail thì ném exception và handler không chạy.

> [!question]- Exception filter bắt được lỗi nào?
> Lỗi ném ra trong pipeline request (guard, interceptor, pipe, handler, service). Không bắt lỗi nằm ngoài chuỗi Promise của request.

## Tham khảo

- [Request lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Middleware](https://docs.nestjs.com/middleware) · [Guards](https://docs.nestjs.com/guards) · [Interceptors](https://docs.nestjs.com/interceptors) · [Pipes](https://docs.nestjs.com/pipes) · [Exception filters](https://docs.nestjs.com/exception-filters)

---

Bài trước: [Dynamic module và lifecycle](./04-dynamic-modules-and-lifecycle.md) · Bài tiếp: [Validation và serialization](./06-validation-and-serialization.md)
