---
title: "NestJS: queue (BullMQ), scheduling và event"
status: done
---

# Queue, scheduling và event

> [!summary] Tóm tắt 30 giây
> - **Event** (`EventEmitter2`): trong một process, mất khi process chết.
> - **Queue** (BullMQ): job được lưu lại, retry, chạy ở worker khác. Giao hàng **at-least-once** → handler phải idempotent.
> - **Scheduling** (`@nestjs/schedule`): cron chạy trên **mọi** instance, cần lock nếu chỉ muốn chạy một lần.
> - Phiên bản: `@nestjs/bullmq` 12.x, `bullmq` 6.x, `@nestjs/schedule` 12.x.

## Mục lục

- [1. Chọn cơ chế](#1-chọn-cơ-chế)
- [2. BullMQ](#2-bullmq)
- [3. Retry và idempotency](#3-retry-và-idempotency)
- [4. Job định kỳ, flow, event của queue](#4-job-định-kỳ-flow-event-của-queue)
- [5. Scheduling](#5-scheduling)
- [6. Event trong process](#6-event-trong-process)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Chọn cơ chế

| Nhu cầu | Dùng |
|---|---|
| Tách module, việc phụ mất cũng được | Event emitter |
| Gửi email, xử lý ảnh, phải chạy bằng được | Queue |
| Chạy theo giờ | Cron, hoặc job scheduler của queue |
| Nhiều service khác nhau cùng tiêu thụ luồng sự kiện | Message broker (Kafka, RabbitMQ) |

## 2. BullMQ

```bash
npm i @nestjs/bullmq bullmq      # cần Redis
```

```ts
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        connection: { url: c.getOrThrow<string>('REDIS_URL') },
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 7 * 24 * 3600 },
        },
      }),
    }),
    BullModule.registerQueue({ name: 'email' }),
  ],
  providers: [EmailProducer, EmailConsumer],
})
export class EmailModule {}
```

```ts
// producer
@Injectable()
export class EmailProducer {
  constructor(@InjectQueue('email') private readonly queue: Queue) {}

  welcome(userId: number) {
    return this.queue.add('welcome', { userId }, { jobId: `welcome-${userId}` });
  }
}
```

```ts
// consumer — phải nằm trong providers
@Processor('email', { concurrency: 5 })
export class EmailConsumer extends WorkerHost {
  async process(job: Job<{ userId: number }>) {
    switch (job.name) {                 // BullMQ không có @Process('name') như Bull
      case 'welcome':
        await this.sendWelcome(job.data.userId);
        return { sent: true };          // lưu làm kết quả job
      default:
        throw new Error(`Job lạ: ${job.name}`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    console.error(job.id, job.attemptsMade, error.message);
  }

  private async sendWelcome(userId: number) {}
}
```

```mermaid
stateDiagram-v2
    [*] --> waiting
    [*] --> delayed
    delayed --> waiting
    waiting --> active
    active --> completed
    active --> delayed: lỗi còn lượt retry
    active --> failed: hết lượt
    active --> waiting: stalled
```

Ghi nhớ:

- Data của job phải nhỏ và serialize được: truyền **id**, không truyền cả object hay file.
- Việc nặng CPU làm chặn event loop, worker không gia hạn được lock → job bị coi là **stalled** và chạy lại. Dùng sandboxed processor (`processors: [...]` trong `registerQueue`, chạy process riêng và **không có DI**) hoặc worker thread.
- Production nên chạy worker thành process/deployment riêng với API (tạo bằng `createApplicationContext`).
- Redis cho queue cần `maxmemory-policy noeviction`.

BullMQ còn hỗ trợ backend PostgreSQL (`backendFactory: createPostgresBackend`) bên cạnh Redis.

## 3. Retry và idempotency

Worker có thể chết **sau** khi làm xong nhưng **trước** khi đánh dấu hoàn tất, nên job chạy lại. Mô phỏng chống xử lý trùng (chạy được):

```ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE processed (job_id TEXT PRIMARY KEY)');
db.exec('CREATE TABLE ledger (order_id TEXT, amount INTEGER)');

function handle(jobId: string, amount: number) {
  db.exec('BEGIN');
  try {
    const r = db.prepare('INSERT OR IGNORE INTO processed VALUES (?)').run(jobId);
    if (r.changes === 0) {
      db.exec('ROLLBACK');
      return 'bỏ qua';
    }
    db.prepare('INSERT INTO ledger VALUES (?, ?)').run(jobId, amount);
    db.exec('COMMIT');
    return 'đã xử lý';
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

console.log(handle('order-1', 100)); // đã xử lý
console.log(handle('order-1', 100)); // bỏ qua
console.log(db.prepare('SELECT SUM(amount) AS total FROM ledger').get()?.total); // 100
const delays = [1, 2, 3, 4].map((attempt) => 1000 * 2 ** (attempt - 1));
console.log(delays); // [ 1000, 2000, 4000, 8000 ]
```

Với tác dụng phụ ngoài DB (gọi payment), gửi **idempotency key** cho dịch vụ đó. `jobId` trùng chỉ chặn việc **thêm** job khi job cũ còn tồn tại, không thay cho idempotency. Lỗi không nên retry thì ném `UnrecoverableError`.

## 4. Job định kỳ, flow, event của queue

BullMQ 6 đã **bỏ** `add(..., { repeat })`, `getRepeatableJobs`, `removeRepeatable`; dùng **Job Scheduler**:

```ts
await this.queue.upsertJobScheduler(
  'daily-report',                                 // id: gọi lại thì cập nhật, không nhân đôi
  { pattern: '0 0 7 * * *', tz: 'Asia/Ho_Chi_Minh' },
  { name: 'report', data: {}, opts: { attempts: 3 } },
);
```

Nâng từ v5: tạo scheduler và xoá metadata repeatable cũ **trước** khi lên v6. Option `debounce` đổi thành `deduplication`.

Flow (job cha chờ job con):

```ts
BullModule.registerFlowProducer({ name: 'video-flow' });

await this.flow.add({
  name: 'publish', queueName: 'video',
  children: [{ name: 'transcode', queueName: 'transcode', data: { videoId } }],
});
// @InjectFlowProducer('video-flow') private readonly flow: FlowProducer
```

`defaultJobOptions` của `forRoot` không áp cho job thêm qua FlowProducer.

| Muốn nghe | Cách | Phạm vi |
|---|---|---|
| Sự kiện của worker này | `@OnWorkerEvent('completed')` trong consumer | Instance hiện tại |
| Sự kiện toàn queue | class `@QueueEventsListener('email') extends QueueEventsHost` + `@OnQueueEvent` | Mọi worker |

## 5. Scheduling

```bash
npm i @nestjs/schedule
```

```ts
// Gọi forRoot() ở MỘT module duy nhất
ScheduleModule.forRoot()

@Injectable()
export class TasksService {
  @Cron('0 30 2 * * *', { name: 'cleanup', timeZone: 'Asia/Ho_Chi_Minh', waitForCompletion: true })
  cleanup() {}

  @Interval(10_000)
  heartbeat() {}

  @Timeout(5_000)
  warmUp() {}
}
```

Cron có 6 trường, trường đầu là **giây** (cũng nhận 5 trường). `waitForCompletion: true` bỏ lượt mới khi lượt trước chưa xong.

Điều khiển lúc runtime:

```ts
constructor(private readonly registry: SchedulerRegistry) {}

stopCleanup() {
  void this.registry.getCronJob('cleanup').stop();
}
addJob(name: string) {
  const job = new CronJob('*/10 * * * * *', () => this.run());
  this.registry.addCronJob(name, job);
  job.start();
}
```

**3 instance = cron chạy 3 lần.** Cách xử lý:

| Cách | Ghi chú |
|---|---|
| `@OnOneInstance()` của `@nestjs/locks` | Cần lock store dùng chung; `@WithoutOverlapping()` chống chồng lượt |
| Job Scheduler của BullMQ | Một job mỗi lịch, worker nào rảnh thì nhận |
| CronJob của Kubernetes | Tách khỏi app |

## 6. Event trong process

```bash
npm i @nestjs/event-emitter
```

```ts
EventEmitterModule.forRoot({ wildcard: true })

export class OrderPlaced {
  constructor(readonly orderId: string) {}
}

@Injectable()
export class OrdersService {
  constructor(private readonly events: EventEmitter2) {}
  place(id: string) {
    this.events.emit('order.placed', new OrderPlaced(id));
  }
}

@Injectable()
export class LoyaltyListener {
  @OnEvent('order.placed', { async: true })
  async addPoints(event: OrderPlaced) {}

  @OnEvent('order.*')
  audit(event: unknown) {}
}
```

- `emit` **không chờ** listener async. Cần chờ thì `await this.events.emitAsync(...)`.
- `suppressErrors` mặc định `true`: lỗi trong listener chỉ được **log**, người phát không biết.
- Event phát quá sớm (trong `onModuleInit`) có thể mất vì listener chưa đăng ký: chờ `EventEmitterReadinessWatcher.waitUntilReady()` trong `onApplicationBootstrap`.
- Không bền: process chết là mất. Cần chắc chắn thì dùng queue hoặc outbox ([bài 10](./10-transactions-migrations-n-plus-one.md#4-không-gọi-ra-ngoài-trong-transaction)).

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Gửi email trực tiếp trong request | Đưa vào queue |
| Consumer không idempotent | Khoá duy nhất hoặc bảng processed |
| Thêm job bên trong transaction chưa commit | Worker không thấy dữ liệu: thêm sau commit hoặc dùng outbox |
| Giữ mãi job đã xong | `removeOnComplete`/`removeOnFail` |
| Quên khai consumer trong `providers` | Job nằm mãi ở `waiting` |
| Dùng event emitter cho việc tiền bạc | Queue bền |

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng queue?
> Việc chậm, có thể lỗi tạm thời, không cần kết quả ngay, cần retry hoặc điều tiết tải.

> [!question]- BullMQ đảm bảo exactly-once không?
> Không. Thực tế là at-least-once (job stalled chạy lại), nên handler phải idempotent.

> [!question]- Cron chạy trùng trên nhiều instance xử lý sao?
> Distributed lock, job scheduler của queue hoặc scheduler ngoài app.

> [!question]- Event emitter khác message queue?
> Emitter gọi hàm trong cùng process, không lưu, không retry. Queue lưu job ngoài process và phân phối cho worker.

## Tham khảo

- [NestJS: Queues](https://docs.nestjs.com/application/queues) · [Task scheduling](https://docs.nestjs.com/application/task-scheduling) · [Events](https://docs.nestjs.com/application/events)
- [BullMQ](https://docs.bullmq.io/) · [Migrate v5 → v6](https://docs.bullmq.io/guide/migrations/migrate-from-v5-to-v6)

---

Bài trước: [Caching](./11-caching.md) · Bài tiếp: [File upload và streaming](./13-file-upload-and-streaming.md)
