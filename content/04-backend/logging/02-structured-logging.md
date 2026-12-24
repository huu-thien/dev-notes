---
title: "Structured logging: Nest Logger, Pino, Winston"
status: done
---

# Structured logging: Nest Logger, Pino, Winston

> [!summary] Tóm tắt
> - **Structured log** = mỗi event là một object JSON, filter và aggregate được theo field.
> - NestJS 12 `ConsoleLogger` có `json: true` và `redact`, đủ cho nhiều dự án.
> - **Pino** (10.x): JSON mặc định, destination mặc định là async, việc nặng đẩy sang worker thread.
> - **Winston** (3.x): pipeline format + nhiều transport, chạy trên main thread.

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

Version áp dụng (tra ngày 2026-12-22): `@nestjs/common` 12.7.4, `pino` 10.4.0, `pino-http` 11.0.0, `nestjs-pino` 5.3.2, `pino-pretty` 13.2.0, `winston` 3.19.0, `nest-winston` 2.0.0. Các đoạn dùng những package này chưa chạy trong repo.

## 1. Text so với JSON

```txt
2026-12-22 10:00:01 ERROR Payment failed for order o-9 after 3200ms
```

```json
{"level":"error","time":"2026-12-22T10:00:01.000Z","msg":"payment failed","orderId":"o-9","durationMs":3200,"requestId":"r-1"}
```

Câu hỏi "các lần payment lỗi chậm hơn 3 giây" với log text cần một regex phụ thuộc đúng cách viết câu; ai sửa câu chữ là query hỏng. Với JSON, nó là `level="error" and durationMs > 3000`. Để filter đó chạy được, field phải **cùng tên và cùng type** ở mọi service: `durationMs` là number, không phải chuỗi `"3200ms"`. Nên theo [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/) khi có thể.

## 2. Logger của NestJS

```ts
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name); // context

  async create(order: Order) {
    this.logger.log('order created', { orderId: order.id }); // v12: object thành structured params
    this.logger.warn('stock is low', { sku: order.sku });
    try {
      await this.payment.charge(order);
    } catch (err) {
      this.logger.error('payment failed', (err as Error).stack);
      throw err;
    }
  }
}
```

```ts
// main.ts
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({
    json: process.env.NODE_ENV === 'production',
    logLevels: ['log', 'warn', 'error', 'fatal'],
    redact: ['password', 'authorization'],
  }),
});
```

| Option `ConsoleLogger` | Ý nghĩa |
|---|---|
| `json` | In JSON, mỗi record một dòng (tự tắt màu) |
| `logLevels` | Level được bật; không đặt thì đọc `NEST_LOG_LEVEL` |
| `redact` | Mảng path hoặc `{ paths, censor }` |
| `structuredParams` | Mặc định `true`: plain object sau message gộp vào field `params` |
| `flattenParams` | Trải `params` ra gốc object (chỉ JSON mode); field của framework thắng khi trùng key |

Theo source của bản hiện hành, `redact` khớp key **ở mọi độ sâu**, không phân biệt hoa thường, áp dụng cho structured params và message dạng object, nhưng **không** đụng vào message dạng chuỗi, error message và stack. Nghĩa là `` `login ${password}` `` vẫn lọt ra nguyên văn.

Logger ghi bằng `process.stdout.write` (`error`, `fatal` ra `stderr`), nên tính sync/async giống [bảng ở bài trước](01-logging.md#3-console-và-stream).

Có sáu level: `verbose`, `debug`, `log`, `warn`, `error`, `fatal`. Muốn thay logger, truyền object implement `LoggerService`, kèm `bufferLogs: true` để log lúc bootstrap được giữ lại tới khi logger của bạn gắn vào, không in ra bằng logger mặc định.

> [!note] Nâng từ v11
> `structuredParams` mặc định bật nên hình dạng log có thể đổi, kéo theo query và alert cũ. Đặt `structuredParams: false` để giữ hành vi cũ.

## 3. Pino

```ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'orders', env: process.env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
});

logger.info({ orderId: 'o-9' }, 'order created'); // object TRƯỚC, message sau
logger.error({ err }, 'payment failed'); // key `err` được serialize: type, message, stack

const child = logger.child({ requestId: 'r-1' }); // mọi log của child có requestId
```

Mặc định Pino ghi `level` dạng **số** (30 = `info`) và `time` là epoch ms. Đổi bằng `formatters.level` nếu backend cần chữ.

### Một lời gọi log đi qua đâu

Với `logger.info(obj, msg)` và destination mặc định:

1. Level bị tắt thì method đã được thay bằng hàm rỗng (`noop`), không có phép so sánh hay serialize nào chạy. Argument bạn truyền vẫn được tính.
2. `mixin` (nếu có) trả về field bổ sung.
3. Pino ghép chuỗi JSON: phần đầu (level, time), rồi binding của child, rồi từng field (qua serializer và redact), cuối cùng là `msg`. Binding của child đã được serialize **một lần lúc tạo child** và lưu dạng chuỗi, nên không tốn lại ở mỗi dòng.
4. Chuỗi được đưa cho `SonicBoom`, ghi vào file descriptor 1.

Bước 1 tới 3 chạy sync trên main thread. Bước 4: trong 10.4.0, destination mặc định được tạo không kèm `sync`, mà `SonicBoom` mặc định `sync: false`, nên `pino()` ghi **async**: khi một lần `fs.write` đang chạy, các dòng mới nối vào buffer và được ghi gộp ở lần sau. Pino đăng ký handler lúc process thoát để `flushSync` phần còn lại; handler này không chạy được khi bị `SIGKILL`.

```ts
// ghi theo lô lớn hơn: ít syscall hơn, mất nhiều hơn nếu bị kill đột ngột
const dest = pino.destination({ dest: 1, sync: false, minLength: 4096 });
const logger = pino(dest);

// ghi sync: dùng cho CLI, script, hoặc môi trường có thể đóng băng process (ví dụ AWS Lambda)
const syncLogger = pino(pino.destination({ dest: 1, sync: true }));
```

Với `minLength: 4096`, service ít traffic có thể giữ log trong buffer rất lâu trước khi đủ 4 KB; đặt thêm `periodicFlush` (ms) của `SonicBoom` hoặc đừng dùng `minLength`. Buffer mặc định không có giới hạn trên (`maxLength: 0`): đầu đọc kẹt thì memory tăng.

### Transport

Đổi format hay gửi log đi xa nên chạy ngoài main thread bằng **transport**: Pino khởi động một worker thread, main thread chép chuỗi log vào shared memory, worker đọc ra và xử lý.

```ts
const logger = pino({
  transport:
    process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined, // prod: JSON thô
});
```

Transport chuyển **I/O và format** đi chỗ khác, không chuyển bước serialize ở trên. Với nhiều target cùng lúc, record phải giữ `level` dạng số để định tuyến, nên không đổi level thành chữ bằng `formatters.level` được.

### Tránh tính toán khi level tắt

```ts
// ❌ JSON.stringify vẫn chạy dù debug đang tắt
logger.debug(`state: ${JSON.stringify(hugeState)}`);
// ✅ hỏi trước, chỉ dựng dữ liệu khi cần
if (logger.isLevelEnabled('debug')) logger.debug({ state: summarize(hugeState) }, 'state');
```

Nếu chỉ truyền object có sẵn (`logger.debug({ state }, 'state')`) thì không cần `if`: object chưa bị serialize khi level tắt.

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

Cơ chế: `pino-http` tạo một child logger cho mỗi request (mang `req.id`), `nestjs-pino` đặt nó vào [`AsyncLocalStorage`](03-request-context.md). `PinoLogger` là instance dùng chung, nhưng mỗi lần log nó lấy child của request hiện tại từ store, nên không cần provider request-scoped.

Khi response kết thúc, `pino-http` ghi dòng "request completed". Field thêm bằng `assign()` **không** xuất hiện ở dòng đó, trừ khi bật `assignResponse: true`. Chỉ import `LoggerModule.forRoot()` **một lần** ở root, import thêm sẽ log trùng.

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

Mỗi lời gọi tạo một object `info`, object này đi lần lượt qua các format trong `combine` (thứ tự có ý nghĩa: format redact phải đứng trước `json()`), rồi được đẩy vào từng transport. Transport là Node stream, format chạy trên main thread. Muốn đẩy việc ra ngoài, cách đơn giản là chỉ giữ `Console` và để agent lo phần còn lại.

Level npm của Winston: `error`, `warn`, `info`, `http`, `verbose`, `debug`, `silly` (số **nhỏ** là nghiêm trọng hơn, ngược với Pino). Gắn vào Nest bằng `nest-winston`:

```ts
const app = await NestFactory.create(AppModule, {
  logger: WinstonModule.createLogger({ transports: [new transports.Console()] }),
});
```

## 6. So sánh

| | Nest `ConsoleLogger` | Pino | Winston |
|---|---|---|---|
| Dependency thêm | Không | Có | Có |
| JSON | `json: true` | Mặc định | `format.json()` |
| Ghi mặc định | `process.stdout.write` | `SonicBoom` async | Stream theo transport |
| Format nặng ngoài main thread | Không | Transport (worker) | Không sẵn |
| Log request tự động | Không | `pino-http` | Tự viết |

Pino có lợi khi log nhiều trên đường xử lý request, vì làm ít việc hơn mỗi dòng. Ở service vài chục request/s, chênh lệch không đo được; chọn theo thứ team đã quen và đã có dashboard. Muốn con số, benchmark bằng chính hình dạng log của bạn.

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
    res.once('close', () =>
      this.logger.log('request completed', {
        method: req.method,
        route: req.route?.path, // route pattern, không phải URL thô
        status: res.statusCode,
        aborted: !res.writableFinished, // client bỏ ngang
        durationMs: Math.round(performance.now() - start),
      }),
    );
    return next.handle();
  }
}
```

Nghe `close` thay vì `finish` vì `finish` không phát ra khi client đóng kết nối trước khi response ghi xong, đúng lúc request chậm bạn muốn thấy nhất.

Interceptor chạy sau guard, nên request bị guard từ chối không được ghi; middleware bao được cả trường hợp đó.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `logger.info('order', order)` trong Pino | `logger.info({ order }, 'order')` |
| `pino-pretty` trên production | JSON thô |
| Mỗi file tự tạo instance logger | Một config, dùng `child` |
| Field `userId`, `user_id`, `uid` lẫn lộn | Quy ước chung |
| Cùng field lúc là number lúc là string | Cố định type, nếu không storage từ chối record |

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao Pino nhanh?
> Level tắt là `noop`, binding của child serialize sẵn, ghép chuỗi trực tiếp, ghi async theo lô, format nặng chạy ở worker thread.

> [!question]- `sync: false` đánh đổi gì?
> Request không phải chờ I/O, nhưng dòng log còn trong buffer mất nếu process bị `SIGKILL`/OOM, và buffer phình nếu đầu đọc chậm.

> [!question]- Child logger dùng để làm gì?
> Gắn sẵn field chung (`requestId`, module) mà không lặp lại ở mỗi lời gọi.

## Tham khảo

- [NestJS: Logger](https://docs.nestjs.com/techniques/logger)
- [Pino](https://getpino.io), [nestjs-pino](https://github.com/iamolegga/nestjs-pino)
- [Winston](https://github.com/winstonjs/winston)

---

← [Logging: nền tảng, log level và nội dung cần ghi](01-logging.md) · [Request context: correlation ID và AsyncLocalStorage](03-request-context.md) →
