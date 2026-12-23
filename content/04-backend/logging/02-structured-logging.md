---
title: "Structured logging: Nest Logger, Pino, Winston"
status: done
---

# Structured logging: Nest Logger, Pino, Winston

> [!summary] Tóm tắt 30 giây
> - **Structured log** = mỗi sự kiện là một object JSON, lọc và tổng hợp được theo field.
> - NestJS 12 `ConsoleLogger` có `json: true`, đủ cho nhiều dự án.
> - **Pino** (10.x): nhanh, JSON mặc định, `nestjs-pino` tự log request.
> - **Winston** (3.x): nhiều transport và format, hay gặp ở codebase có sẵn.

## Mục lục

- [1. Text so với JSON](#1-text-so-với-json)
- [2. Logger của NestJS](#2-logger-của-nestjs)
- [3. Pino](#3-pino)
- [4. Pino trong NestJS với nestjs-pino](#4-pino-trong-nestjs-với-nestjs-pino)
- [5. Winston](#5-winston)
- [6. So sánh](#6-so-sánh)
- [7. Log request bằng interceptor](#7-log-request-bằng-interceptor)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

Phiên bản áp dụng (tra ngày 2026-12-22): `@nestjs/common` 12.7.4, `pino` 10.4.0, `pino-http` 11.0.0, `nestjs-pino` 5.3.2, `pino-pretty` 13.2.0, `winston` 3.19.0, `nest-winston` 2.0.0. Các đoạn dùng những gói này chưa chạy trong repo.

## 1. Text so với JSON

```txt
2026-12-22 10:00:01 ERROR Payment failed for order o-9 after 3200ms
```

```json
{"level":"error","time":"2026-12-22T10:00:01.000Z","msg":"payment failed","orderId":"o-9","durationMs":3200,"requestId":"r-1"}
```

Câu hỏi "các lần thanh toán lỗi chậm hơn 3 giây của khách X" với text phải viết regex; với JSON chỉ là filter. Giữ **tên field nhất quán** giữa các service, nên theo [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/) khi có thể.

## 2. Logger của NestJS

```ts
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name); // context

  create(order: Order) {
    this.logger.log('order created', { orderId: order.id }); // v12: object thành structured params
    this.logger.warn('stock is low', { sku: order.sku });
    this.logger.error('payment failed', err.stack);
  }
}
```

```ts
// main.ts
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({
    json: process.env.NODE_ENV === 'production',
    logLevels: ['log', 'warn', 'error', 'fatal'],
  }),
});
```

| Tuỳ chọn `ConsoleLogger` | Ý nghĩa |
|---|---|
| `json` | Xuất JSON (tự tắt màu) |
| `logLevels` | Level bật; không đặt thì đọc `NEST_LOG_LEVEL` |
| `redact` | Che dữ liệu |
| `structuredParams` | Mặc định `true` từ v12: object sau message gộp vào field `params` |
| `flattenParams` | Trải `params` ra gốc object (chỉ ở JSON mode) |

Có sáu level: `verbose`, `debug`, `log`, `warn`, `error`, `fatal`. Muốn thay toàn bộ, truyền object hiện thực `LoggerService`, dùng `bufferLogs: true` để không mất log lúc khởi động.

> [!note] Nâng từ v11
> Vì `structuredParams` mặc định bật, hình dạng log có thể đổi. Đặt `structuredParams: false` để giữ hành vi cũ.

## 3. Pino

```ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'orders', env: process.env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
});

logger.info({ orderId: 'o-9' }, 'order created'); // object TRƯỚC, message sau
logger.error({ err }, 'payment failed'); // key `err` được serialize đầy đủ

const child = logger.child({ requestId: 'r-1' }); // mọi log của child có requestId
```

Mặc định Pino ghi `level` dạng **số** (30 = info) và `time` là epoch ms. Đổi bằng `formatters.level` nếu backend cần chữ.

Việc nặng (đổi định dạng, gửi đi xa) nên chạy ngoài luồng chính bằng **transport** (worker thread):

```ts
const logger = pino({
  transport:
    process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined, // prod: JSON thô
});
```

```ts
// ❌ vẫn tốn công tạo chuỗi dù debug đang tắt
logger.debug(`state: ${JSON.stringify(hugeState)}`);
// ✅
if (logger.isLevelEnabled('debug')) logger.debug({ state: hugeState }, 'state');
```

## 4. Pino trong NestJS với nestjs-pino

```bash
npm i nestjs-pino pino-http
```

```ts
@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
  ],
})
export class AppModule {}

// main.ts
const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(Logger)); // Logger từ 'nestjs-pino'
```

```ts
@Injectable()
export class OrdersService {
  constructor(private readonly logger: PinoLogger) {
    logger.setContext(OrdersService.name);
  }

  create() {
    this.logger.assign({ tenantId: 't1' }); // gắn vào mọi log sau đó của request này
    this.logger.info({ orderId: 'o-9' }, 'order created');
  }
}
```

`nestjs-pino` tự ghi một dòng khi mỗi request hoàn tất và gắn ngữ cảnh request cho log bên trong. Chỉ import `LoggerModule.forRoot()` **một lần** ở root, import thêm sẽ log trùng. Cần Node 22.12+.

## 5. Winston

```ts
import { createLogger, format, transports } from 'winston';

export const logger = createLogger({
  level: 'info',
  format: format.combine(format.timestamp(), format.errors({ stack: true }), format.json()),
  defaultMeta: { service: 'orders' },
  transports: [
    new transports.Console(),
    new transports.File({ filename: 'error.log', level: 'error' }), // khi thực sự cần file
  ],
});

logger.info('order created', { orderId: 'o-9' }); // message TRƯỚC, khác Pino
```

Level npm của Winston: `error`, `warn`, `info`, `http`, `verbose`, `debug`, `silly` (số **nhỏ** là nghiêm trọng hơn). Gắn vào Nest bằng `nest-winston`:

```ts
const app = await NestFactory.create(AppModule, {
  logger: WinstonModule.createLogger({ transports: [new transports.Console()] }),
});
```

## 6. So sánh

| | Nest `ConsoleLogger` | Pino | Winston |
|---|---|---|---|
| Phụ thuộc thêm | Không | Có | Có |
| JSON | `json: true` | Mặc định | `format.json()` |
| Hiệu năng | Đủ dùng | Tốt nhất | Thấp hơn |
| Log request tự động | Không | `pino-http` | Tự viết |
| Nhiều đích | Không | Transport | Transport phong phú |

## 7. Log request bằng interceptor

Khi không dùng `pino-http`:

```ts
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const start = performance.now();
    res.once('finish', () =>
      this.logger.log('request completed', {
        method: req.method,
        route: req.route?.path, // route mẫu, không phải URL thô
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
      }),
    );
    return next.handle();
  }
}
```

Interceptor không chạy khi guard từ chối request; middleware bao được cả trường hợp đó.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `logger.info('order', order)` trong Pino | `logger.info({ order }, 'order')` |
| `pino-pretty` trên production | JSON thô |
| Mỗi file tự tạo instance logger | Một cấu hình, dùng `child` |
| Field `userId`, `user_id`, `uid` lẫn lộn | Quy ước chung |

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao Pino nhanh?
> Ít xử lý trên đường nóng, serialize tối ưu, đẩy việc định dạng và vận chuyển sang worker thread.

> [!question]- Child logger dùng để làm gì?
> Gắn sẵn field chung (requestId, module) mà không lặp lại ở mỗi lời gọi.

## Tham khảo

- [NestJS: Logger](https://docs.nestjs.com/techniques/logger)
- [Pino](https://getpino.io), [nestjs-pino](https://github.com/iamolegga/nestjs-pino)
- [Winston](https://github.com/winstonjs/winston)

---

← [Logging: nền tảng, log level và nội dung cần ghi](01-logging.md) · [Request context: correlation ID và AsyncLocalStorage](03-request-context.md) →
