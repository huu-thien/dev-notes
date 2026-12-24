---
title: "NestJS: configuration và logging"
status: done
---

# Configuration và logging

> [!summary] Tóm tắt
> - Cấu hình lấy từ **biến môi trường**, validate **ngay lúc khởi động**: thiếu thì app không chạy.
> - `@nestjs/config` 12.x: `validationSchema` nhận Standard Schema (Zod). Biến môi trường thật **thắng** file `.env`.
> - Logger mặc định là `ConsoleLogger`, có JSON mode và structured params (NestJS 12).

## Mục lục

- [1. ConfigModule](#1-configmodule)
- [2. Validate bằng Zod](#2-validate-bằng-zod)
- [3. Namespace và kiểu](#3-namespace-và-kiểu)
- [4. Thứ tự ưu tiên](#4-thứ-tự-ưu-tiên)
- [5. Logger](#5-logger)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. ConfigModule

```bash
npm i @nestjs/config
```

```ts
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,          // không phải import lại ở từng module
      cache: true,             // cache việc đọc process.env
      expandVariables: true,   // hỗ trợ ${VAR} trong .env
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
    }),
  ],
})
export class AppModule {}
```

```ts
@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}
  get host() {
    return this.config.getOrThrow<string>('SMTP_HOST');   // không có thì ném lỗi
  }
}
```

### `.env` được nạp lúc nào

`ConfigModule.forRoot(...)` không chờ app khởi động. Nó là lời gọi hàm nằm trong `imports`, được thực thi khi file `app.module.ts` được nạp: đọc `.env`, validate, rồi ghi các biến **chưa có** vào `process.env`.

Do đó code đọc `process.env` ở lúc import có thể chạy sớm hơn:

```ts
// auth.module.ts được import TRƯỚC khi decorator của AppModule gọi ConfigModule.forRoot
@Module({ imports: [JwtModule.register({ secret: process.env.JWT_SECRET })] })  // undefined
export class AuthModule {}
```

`registerAsync` hoãn việc đọc tới lúc container gọi factory, khi mọi file đã nạp xong. Lỗi này khó thấy vì ở production biến thường có sẵn trong môi trường, chỉ máy dev dùng `.env` mới hỏng.

`config.get(key)` tra theo thứ tự: giá trị nội bộ (từ `load`/`set`) → giá trị đã validate → `process.env` → default truyền vào. `cache: true` chỉ cache bước `process.env`, nên test sửa `process.env` giữa chừng có thể vẫn thấy giá trị cũ.

## 2. Validate bằng Zod

```ts
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  LOG_JSON: z.stringbool().default(false),   // "false" → false (z.coerce.boolean sẽ cho true)
});
export type Env = z.infer<typeof envSchema>;

ConfigModule.forRoot({ validationSchema: envSchema });
```

Thiếu `DATABASE_URL` thì khởi động thất bại với lỗi dạng `PATH: message`. Joi vẫn dùng được nhưng phải từ **v18** và option riêng đặt trong `validationOptions.libraryOptions`. Cách khác là hàm `validate`:

```ts
ConfigModule.forRoot({ validate: (raw) => envSchema.parse(raw) });
```

Đọc có kiểu:

```ts
constructor(private readonly config: ConfigService<Env, true>) {}
const port = this.config.get('PORT', { infer: true });  // number, không có undefined
```

## 3. Namespace và kiểu

```ts
export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL!,
  poolSize: Number(process.env.DB_POOL_SIZE ?? 10),
}));

ConfigModule.forRoot({ load: [databaseConfig] });

@Injectable()
export class Repo {
  constructor(
    @Inject(databaseConfig.KEY) private readonly db: ConfigType<typeof databaseConfig>,
  ) {}
}

// Cắm vào module khác
TypeOrmModule.forRootAsync(databaseConfig.asProvider());  // khi factory trả đúng options của module đó
```

Bật/tắt cả module theo biến môi trường:

```ts
ConditionalModule.registerWhen(MetricsModule, 'USE_METRICS'),  // tắt khi USE_METRICS=false
```

`main.ts` lấy config sau khi tạo app:

```ts
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
await app.listen(config.getOrThrow<number>('PORT'));
```

## 4. Thứ tự ưu tiên

1. Biến môi trường của process (mặc định thắng).
2. File đầu tiên trong `envFilePath` có chứa biến đó.
3. File tiếp theo.

`override: true` đảo lại để `.env` thắng. Cờ `--env-file` của Node thì ngược với `envFilePath`: file **sau** thắng.

> [!warning] Secret
> Không commit `.env`. Commit `.env.example` với giá trị giả. Ở production dùng secret manager của nền tảng. Không log toàn bộ config.

## 5. Logger

`new Logger(OrdersService.name)` chỉ giữ context; mỗi lời gọi được chuyển cho logger đang cấu hình ở mức app. Vì vậy `app.useLogger()` đổi được output của mọi `Logger` đã tạo trước đó. Log sinh ra trước khi `useLogger` chạy sẽ dùng logger mặc định, trừ khi bật `bufferLogs`.

```ts
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  create(userId: number) {
    this.logger.log('Order created', { userId });   // NestJS 12: structured params
    this.logger.warn('Sắp hết hàng');
    this.logger.error('Charge failed', new Error('timeout').stack);
  }
}
```

```ts
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({
    json: true,                                  // một dòng JSON mỗi log
    logLevels: ['log', 'warn', 'error', 'fatal'],
    // flattenParams: true,                      // đưa params ra cấp gốc thay vì dưới "params"
    // structuredParams: false,                  // hành vi cũ trước v12
  }),
});
```

Thay logger (ví dụ `nestjs-pino`):

```ts
const app = await NestFactory.create(AppModule, { bufferLogs: true }); // giữ log khởi động
app.useLogger(app.get(Logger));   // Logger của nestjs-pino
```

Level, correlation id, che dữ liệu nhạy cảm, gom log: xem [Logging](../logging/01-logging.md). NestJS 12 còn có SDK `@nestjs/observe` (tuỳ chọn, là dịch vụ riêng của Nest) gắn qua option `instrument`.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `process.env.X` rải khắp code | Qua `ConfigService` hoặc namespace |
| `JwtModule.register({ secret: process.env.JWT_SECRET })` được đánh giá trước khi `.env` nạp | `registerAsync` + `inject: [ConfigService]` |
| `if (process.env.FEATURE)` với `"false"` | Chuỗi khác rỗng luôn truthy: parse tường minh |
| `get()` rồi dùng như chắc chắn có | `getOrThrow()` hoặc schema |
| `console.log` object chứa token | Logger có redaction |

## 7. Câu hỏi phỏng vấn

> [!question]- Quản lý config theo môi trường trong Nest?
> `ConfigModule` đọc biến môi trường và `.env`, validate bằng schema lúc khởi động, chia namespace bằng `registerAs`, tiêm qua `ConfigService`.

> [!question]- Vì sao nên dùng registerAsync/forRootAsync?
> Để factory chạy sau khi config sẵn sàng và nhận dependency qua DI, thay vì đọc `process.env` lúc import file.

## Tham khảo

- [Configuration](https://docs.nestjs.com/application/configuration)
- [Logging](https://docs.nestjs.com/application/logger)

---

Bài trước: [Validation và serialization](./06-validation-and-serialization.md) · Bài tiếp: [TypeORM](./08-typeorm.md)
