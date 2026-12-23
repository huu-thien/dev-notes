---
title: "NestJS: hiệu năng và deploy"
status: done
---

# Hiệu năng và deploy

> [!summary] Tóm tắt 30 giây
> - Nút cổ chai thường là **database và gọi mạng**, không phải framework. Đo trước khi tối ưu.
> - Giữ singleton, không chặn event loop, cân nhắc Fastify.
> - Production: build ra `dist`, image nhiều stage, `node dist/main.js`, health check, graceful shutdown.

## Mục lục

- [1. Đo trước](#1-đo-trước)
- [2. Các đòn bẩy](#2-các-đòn-bẩy)
- [3. Fastify](#3-fastify)
- [4. Không chặn event loop](#4-không-chặn-event-loop)
- [5. Docker](#5-docker)
- [6. Health check](#6-health-check)
- [7. Checklist production](#7-checklist-production)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Đo trước

| Công cụ | Cho biết |
|---|---|
| `autocannon`, `k6` | Throughput, latency p95/p99 |
| Log query, `EXPLAIN` | Query chậm, N+1 |
| `node --cpu-prof` | Hàm tốn CPU |
| `monitorEventLoopDelay` | Event loop có bị chặn |
| OpenTelemetry, APM, `@nestjs/observe` | Thời gian ở từng chặng |

## 2. Các đòn bẩy

| Vấn đề | Cách làm |
|---|---|
| Query chậm, N+1 | Index, chọn cột, phân trang ([bài 10](./10-transactions-migrations-n-plus-one.md#6-n1)) |
| Đọc lặp lại | Cache ([bài 11](./11-caching.md)) |
| Việc chậm trong request | Queue ([bài 12](./12-queues-scheduling-events.md)) |
| Gọi nhiều API tuần tự | `Promise.all` có giới hạn, timeout |
| Request scope lan rộng | Singleton + `AsyncLocalStorage` |
| Response lớn | Phân trang, stream, nén (thường để reverse proxy làm) |
| Cold start | Lazy module, bundle, SWC |
| Cạn kết nối DB | Pool theo công thức: số instance × pool < giới hạn của DB |

## 3. Fastify

```bash
npm i @nestjs/platform-fastify
```

```ts
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
await app.listen(3000, '0.0.0.0');   // Fastify mặc định chỉ nghe localhost: trong container phải 0.0.0.0
```

| | Express 5 (mặc định) | Fastify 5 |
|---|---|---|
| Throughput thô | Thấp hơn | Cao hơn đáng kể ở route nhẹ |
| Middleware Express | Dùng trực tiếp | Một số không tương thích, dùng plugin Fastify |
| `req`/`res` | Express | `FastifyRequest`/`FastifyReply` |

Nếu 95% thời gian là chờ DB thì đổi adapter gần như không thấy khác biệt.

## 4. Không chặn event loop

```ts
// ❌ mọi request khác đứng chờ
const hash = pbkdf2Sync(password, salt, 600_000, 64, 'sha512');
const data = JSON.parse(hugeString);

// ✅ API async (chạy trên thread pool), worker thread, hoặc đẩy ra queue
const key = await promisify(pbkdf2)(password, salt, 600_000, 64, 'sha512');
```

Cơ chế: [Event loop](../../02-languages/javascript/20-event-loop.md).

Dùng nhiều CPU: chạy nhiều **replica** (một process mỗi container) để orchestrator quản lý; `node:cluster` hoặc PM2 khi chạy trực tiếp trên VM.

## 5. Docker

```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

```text
# .dockerignore
node_modules
dist
.git
.env*
*.log
```

- Chạy `node` trực tiếp, không qua `npm start`, để nhận được `SIGTERM`.
- Migration là job riêng trước khi rollout.
- Prisma: chạy `prisma generate` trong stage build.

## 6. Health check

```bash
npm i @nestjs/terminus
```

```ts
@Module({
  imports: [TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 1000 })],
  controllers: [HealthController],
})
export class HealthModule {}

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
  ) {}

  @Get('live')                    // process còn sống? KHÔNG kiểm tra DB
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get('ready')                   // nhận traffic được chưa?
  @HealthCheck()
  ready() {
    return this.health.check([() => this.db.pingCheck('database')]);
  }
}
```

Liveness gọi DB là bẫy: DB chập chờn làm mọi pod bị restart cùng lúc.

Indicator tự viết (NestJS 12 đã bỏ `HealthIndicator`/`HealthCheckError`):

```ts
@Injectable()
export class QueueIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectQueue('email') private readonly queue: Queue,
  ) {}

  check(key: string) {
    return this.indicators
      .check(key)
      .attempt(() => this.queue.getWaitingCount())
      .withSuccessData((waiting) => ({ waiting }))
      .withTimeout('1s');
  }
}
```

## 7. Checklist production

- [ ] `NODE_ENV=production`, config validate lúc khởi động ([bài 07](./07-configuration-and-logging.md)).
- [ ] `app.enableShutdownHooks()`.
- [ ] Log JSON có request id; không log secret.
- [ ] Exception filter không lộ chi tiết nội bộ.
- [ ] helmet, CORS, rate limit, giới hạn body ([bài 14](./14-auth-and-security.md#5-hardening)).
- [ ] `trust proxy` đúng khi sau load balancer.
- [ ] Keep-alive timeout của Node lớn hơn idle timeout của load balancer (tránh `502` ngẫu nhiên).
- [ ] Timeout cho mọi lời gọi ra ngoài.
- [ ] Alert theo error rate và p99.
- [ ] Serverless: cache instance app giữa các lần gọi; Lambda CommonJS cần `NODE_OPTIONS=--experimental-require-module` với NestJS 12.

`nest deploy` (NestJS 12) triển khai lên Mau, dịch vụ hosting của Nest; không bắt buộc.

## 8. Câu hỏi phỏng vấn

> [!question]- Tối ưu API Nest chậm thế nào?
> Đo để biết chậm ở đâu; thường sửa query/index, N+1, cache, đẩy việc nặng ra queue, rồi mới tới adapter và scale ngang.

> [!question]- Khi nào chuyển sang Fastify?
> Khi overhead HTTP chiếm phần đáng kể (route nhẹ, RPS cao) và không phụ thuộc middleware Express.

> [!question]- Liveness khác readiness?
> Liveness hỏng thì restart; readiness hỏng thì ngừng đưa traffic.

> [!question]- Graceful shutdown cần gì?
> Nhận `SIGTERM`, ngừng nhận request mới, xử lý nốt, đóng DB/queue, thoát trước thời hạn kill.

## Tham khảo

- [Deployment](https://docs.nestjs.com/deployment) · [Health checks](https://docs.nestjs.com/reliability/terminus)
- [HTTP adapters và performance](https://docs.nestjs.com/http/performance)

---

Bài trước: [Testing](./17-testing.md) · Bài tiếp: [Câu hỏi phỏng vấn](./19-interview-questions.md)
