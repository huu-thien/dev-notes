---
title: "NestJS: hiệu năng và deploy"
status: done
---

# Hiệu năng và deploy

> [!summary] Tóm tắt
> - Nút cổ chai thường là **database và gọi mạng**, không phải framework. Đo trước khi tối ưu.
> - Giữ singleton, không chặn event loop; adapter HTTP chỉ quan trọng với route rất nhẹ.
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

Đọc kết quả theo dạng triệu chứng: latency cao nhưng CPU thấp là đang **chờ** (DB, API ngoài, queue của connection pool); CPU chạm 100% một core và event loop delay tăng là đang **tính**. Hai loại cần cách sửa khác nhau.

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
| Cạn kết nối DB | Số instance × pool < giới hạn kết nối của DB |

Ví dụ cho dòng cuối: DB cho 100 kết nối, API chạy 8 replica với pool 10 và worker chạy 3 replica với pool 10 là 110. Lỗi chỉ xuất hiện khi autoscaling tăng replica, đúng lúc tải cao. Chừa chỗ cho migration và công cụ vận hành, và tính cả lúc rolling update có cả pod cũ lẫn mới.

## 3. Fastify

```bash
npm i @nestjs/platform-fastify
```

```ts
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
await app.listen(3000, '0.0.0.0');   // Fastify mặc định chỉ nghe localhost: trong container phải 0.0.0.0
```

Nest nói chuyện với HTTP server qua **adapter**, nên controller, guard, pipe không đổi:

| | Express 5 (mặc định) | Fastify 5 | NodeAdapter |
|---|---|---|---|
| Gói | `@nestjs/platform-express` | `@nestjs/platform-fastify` | `@nestjs/platform-node` |
| `req`/`res` | Express | `FastifyRequest`/`FastifyReply` | Node, có helper kiểu Express |
| Middleware Express | Dùng trực tiếp | Một số không tương thích | Phần lớn dùng được |

Từ NestJS 12.3, docs khuyến nghị `NodeAdapter` (dựng trên `node:http`) và cho biết nó sẽ là mặc định ở v13; benchmark của Nest cho thấy nhanh hơn Express khoảng 50% và hơn Fastify khoảng 5% **trên route không làm gì**. Nếu 95% thời gian là chờ DB thì đổi adapter gần như không thấy khác biệt. Chọn Fastify khi cần plugin của nó.

## 4. Không chặn event loop

Một process Node chạy JavaScript trên một thread. 200 ms tính đồng bộ nghĩa là **mọi** request đang chờ, kể cả health check, trễ thêm tới 200 ms. Đo được (chạy được):

```ts
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();
await sleep(100);
h.reset();
await sleep(50);
const t = performance.now();
while (performance.now() - t < 200) {}   // việc đồng bộ 200 ms
await sleep(50);
h.disable();
console.log((h.max / 1e6).toFixed(0), 'ms'); // khoảng 200 ms (dao động theo máy)
```

```ts
// ❌ mọi request khác đứng chờ
const hash = pbkdf2Sync(password, salt, 600_000, 64, 'sha512');
const data = JSON.parse(hugeString);

// ✅ API async (chạy trên thread pool), worker thread, hoặc đẩy ra queue
const key = await promisify(pbkdf2)(password, salt, 600_000, 64, 'sha512');
```

`async` không biến code tính toán thành không chặn; chỉ API thật sự chạy ngoài thread chính mới vậy. `JSON.parse` không có bản async: giới hạn kích thước body. Cơ chế: [Event loop](../../02-languages/javascript/20-event-loop.md).

Dùng nhiều CPU: chạy nhiều **replica** (một process mỗi container) để orchestrator quản lý; `node:cluster` hoặc PM2 khi chạy trực tiếp trên VM. Nhiều process thì mọi state trong bộ nhớ (cache, rate limit, session, room WebSocket, cron) phải xem lại.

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

- `COPY package*.json` rồi `npm ci` trước khi copy source để Docker tái dùng layer dependency khi chỉ code đổi.
- Chạy `node` trực tiếp dạng exec (`["node", ...]`), không qua `npm start` hay shell, để process nhận được `SIGTERM`.
- Migration là job riêng trước khi rollout; chạy trong app thì nhiều replica cùng migrate.
- Prisma: chạy `prisma generate` trong stage build.

## 6. Health check

```bash
npm i @nestjs/terminus
```

```ts
@Module({
  imports: [TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 10_000 })],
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

**Liveness** fail thì orchestrator **restart** container; **readiness** fail thì chỉ **ngừng gửi traffic**. Liveness gọi DB là bẫy: DB chập chờn làm mọi pod bị restart cùng lúc, rồi cùng mở lại kết nối. Endpoint health phải được guard global cho qua (`@Public()`) và không bị rate limit.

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

### Graceful shutdown

Deploy, scale down và restart đều gửi `SIGTERM`, chờ một thời hạn (Kubernetes mặc định 30 giây) rồi `SIGKILL`. Mặc định Node thoát ngay, cắt request đang chạy. `app.enableShutdownHooks()` cho Nest bắt signal và chạy trình tự:

```mermaid
flowchart TD
    S["SIGTERM"] --> A["onModuleDestroy<br/>(BullMQ worker chờ job đang chạy)"]
    A --> B["beforeApplicationShutdown"]
    B --> C["HTTP server ngừng nhận kết nối,<br/>chờ request đang chạy"]
    C --> D["onApplicationShutdown<br/>(đóng queue, cache store, DB)"]
```

Những chỗ làm trình tự này hỏng:

- **Vẫn còn traffic tới sau `SIGTERM`** vì load balancer cần thời gian để biết. `gracefulShutdownTimeoutMs` của Terminus giữ app sống thêm, trong lúc đó readiness trả `503` với status `shutting_down`; đặt dài hơn chu kỳ readiness probe. Delay này chỉ áp cho `SIGTERM`.
- Response không bao giờ kết thúc (SSE, stream dài) khiến `close()` chờ mãi. `forceCloseConnections: true` cắt mọi kết nối, kể cả request đang chạy dở.
- Tổng delay + request dài nhất + job dài nhất phải nhỏ hơn thời hạn kill.
- `app.close()` không tự thoát process: timer hay kết nối bạn tự mở mà không đóng trong hook sẽ giữ process sống.
- Trên Windows không nhận được `SIGTERM`; thử shutdown bằng container Linux.

Cơ chế "ngừng nhận mới, chờ cái đang chạy" của `server.close()` (chạy được):

```ts
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const server = createServer(async (_req, res) => { await sleep(200); res.end('done'); });
await new Promise<void>((r) => server.listen(0, r));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

const inflight = fetch(url).then((r) => r.text());
await sleep(50);
const closed = new Promise((r) => server.close(r));
await sleep(10);
console.log(await fetch(url).then(() => 'nhận', (e) => e.cause.code)); // ECONNREFUSED
console.log(await inflight); // done
await closed;
console.log('đã đóng');      // đã đóng
```

### Danh sách

- [ ] `NODE_ENV=production`, config validate lúc khởi động ([bài 07](./07-configuration-and-logging.md)).
- [ ] `app.enableShutdownHooks()`.
- [ ] Log JSON có request id; không log secret.
- [ ] Exception filter không lộ chi tiết nội bộ.
- [ ] helmet, CORS, rate limit, giới hạn body ([bài 14](./14-auth-and-security.md#5-hardening)).
- [ ] `trust proxy` đúng khi sau load balancer.
- [ ] `server.keepAliveTimeout` (mặc định 5 giây) lớn hơn idle timeout của load balancer. Nếu Node đóng kết nối trước, balancer có thể gửi request vào kết nối vừa đóng và trả `502` ngẫu nhiên.
- [ ] Timeout cho mọi lời gọi ra ngoài.
- [ ] Giới hạn bộ nhớ container và giám sát heap/RSS; vượt giới hạn là bị OOM kill, không chạy hook nào.
- [ ] Alert theo error rate, p99 và event loop delay.
- [ ] Serverless: cache instance app giữa các lần gọi; Lambda CommonJS cần `NODE_OPTIONS=--experimental-require-module` với NestJS 12.

`nest deploy` (NestJS 12) triển khai lên Mau, dịch vụ hosting của Nest; không bắt buộc.

## 8. Câu hỏi phỏng vấn

> [!question]- Tối ưu API Nest chậm thế nào?
> Đo để biết chậm ở đâu; thường sửa query/index, N+1, cache, đẩy việc nặng ra queue, rồi mới tới adapter và scale ngang.

> [!question]- Khi nào đổi adapter?
> Khi overhead HTTP chiếm phần đáng kể (route nhẹ, RPS cao) và không phụ thuộc thứ chỉ Express có.

> [!question]- Liveness khác readiness?
> Liveness hỏng thì restart; readiness hỏng thì ngừng đưa traffic.

> [!question]- Graceful shutdown cần gì?
> Nhận `SIGTERM`, báo not-ready, ngừng nhận request mới, xử lý nốt, đóng DB/queue, thoát trước thời hạn kill.

## Tham khảo

- [Deployment](https://docs.nestjs.com/deployment) · [Health checks](https://docs.nestjs.com/reliability/terminus) · [Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events#application-shutdown)
- [HTTP adapters và performance](https://docs.nestjs.com/http/performance) · [Keep-alive connections](https://docs.nestjs.com/faq/keep-alive-connections)

---

Bài trước: [Testing](./17-testing.md) · Bài tiếp: [Câu hỏi phỏng vấn](./19-interview-questions.md)
