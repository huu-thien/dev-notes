---
title: "NestJS: queue (BullMQ), scheduling và event"
status: done
---

# Queue, scheduling và event

> [!summary] Tóm tắt
> - **Event** (`EventEmitter2`): trong một process, mất khi process chết.
> - **Queue** (BullMQ): job được lưu trong Redis, retry, chạy ở worker khác. Giao hàng **at-least-once** → handler phải idempotent.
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

Câu hỏi quyết định là: **process chết ngay lúc này thì việc đó có được làm lại không?** Event emitter chỉ là lời gọi hàm trong bộ nhớ nên không. Queue ghi việc ra Redis trước, nên việc còn đó.

## 2. BullMQ

```bash
npm i @nestjs/bullmq bullmq ioredis      # cần Redis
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
  onFailed(job: Job | undefined, error: Error) {
    console.error(job?.id, job?.attemptsMade, error.message);
  }

  private async sendWelcome(userId: number) {}
}
```

### Job nằm ở đâu trong Redis

Mỗi job là một hash (`bull:email:welcome-7` chứa data, option, số lần thử, kết quả). "Trạng thái" không phải một field: nó là việc **id job đang nằm trong tập nào**.

| Trạng thái | Key | Ý nghĩa |
|---|---|---|
| waiting | list `bull:email:wait` | Chờ worker rảnh |
| delayed | sorted set `:delayed` | Chờ tới thời điểm (delay, backoff) |
| prioritized | sorted set `:prioritized` | Có `priority`; chỉ lấy sau job không priority |
| active | list `:active` | Một worker đang giữ, kèm key lock `:welcome-7:lock` |
| completed / failed | sorted set | Giữ lại theo `removeOnComplete`/`removeOnFail` |

Chuyển trạng thái là nguyên tử (Lua script), nên hai worker không lấy được cùng một id từ `wait`.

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

### Lock và stalled job

Khi lấy job, worker đặt lock có TTL `lockDuration` (mặc định 30 giây) và gia hạn mỗi `lockDuration / 2`. Định kỳ (`stalledInterval`, 30 giây) các worker tìm job trong `active` không còn lock: đó là job **stalled**, được đưa về `waiting`; stalled quá `maxStalledCount` lần (mặc định 1) thì vào `failed`.

Cơ chế này cứu job của worker bị kill. Nhưng nó cũng kích hoạt khi worker còn sống mà **không kịp gia hạn**: một đoạn code đồng bộ tốn CPU 40 giây chặn event loop, timer gia hạn không chạy, lock hết hạn, worker khác nhận lại job trong khi worker đầu vẫn đang làm. Cách xử lý:

- Chia việc thành nhiều đoạn có `await` để trả quyền cho event loop.
- Dùng sandboxed processor (`processors: [join(import.meta.dirname, 'processor.js')]` trong `registerQueue`): chạy ở process con nên process cha vẫn gia hạn lock được, nhưng **không có DI**.
- Tăng `lockDuration` chỉ che triệu chứng, và làm job của worker chết thật được phục hồi chậm hơn.

### Vận hành

- Data của job phải nhỏ và serialize được: truyền **id**, không truyền cả object hay file. Data là ảnh chụp lúc `add`; worker nên đọc lại DB để lấy trạng thái hiện tại.
- Production nên chạy worker thành process/deployment riêng với API (tạo bằng `createApplicationContext`) để scale độc lập.
- `concurrency: 5` là số job đồng thời **trên một worker**; 4 replica là tối đa 20. Con số này phải khớp với connection pool DB và rate limit của dịch vụ gọi ra.
- Redis cho queue cần `maxmemory-policy noeviction` (eviction xoá bừa key làm hỏng cấu trúc queue) và nên bật AOF, nếu không Redis restart là mất job.
- Redis mất kết nối thì `queue.add()` mặc định **chờ** tới khi kết nối lại, làm request HTTP treo. Với producer, đặt `enableOfflineQueue: false` trong `connection` để lỗi ngay; giữ mặc định cho worker.

BullMQ còn hỗ trợ backend PostgreSQL (`backendFactory: createPostgresBackend`) bên cạnh Redis.

## 3. Retry và idempotency

Lỗi trong `process` làm job được thử lại cho tới khi đủ `attempts` (tổng số lần, gồm lần đầu). Với `exponential`, thời gian chờ sau lần thứ `n` là `delay * 2^(n-1)`: với `attempts: 5`, `delay: 1000` là 1, 2, 4, 8 giây rồi vào `failed`. Thêm `jitter` để hàng nghìn job lỗi cùng lúc không retry cùng lúc. Lỗi không nên retry (input sai) thì ném `UnrecoverableError`.

Worker có thể chết **sau** khi làm xong nhưng **trước** khi đánh dấu hoàn tất, nên job chạy lại. Không queue nào gộp được "gửi email" và "ghi completed" thành một bước nguyên tử, nên chống trùng phải nằm ở handler. Mô phỏng (chạy được):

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

Điểm quyết định: dấu "đã xử lý" và tác dụng nghiệp vụ cùng nằm trong **một** transaction. Tách làm hai thì crash ở giữa sẽ mất việc hoặc làm hai lần. Với tác dụng phụ ngoài DB (gọi payment), transaction không bao được, nên gửi **idempotency key** cho dịch vụ đó.

`jobId` chỉ chặn việc **thêm** job khi job cũ còn tồn tại, không thay cho idempotency:

- Job đã bị `removeOnComplete` xoá thì thêm lại cùng id được.
- Job `failed` còn giữ lại thì vẫn chiếm id: `add` lần nữa **bị bỏ qua** và việc không chạy. Gọi `job.retry()` hoặc xoá job cũ.
- Custom id không được chứa `:` và không được toàn chữ số.

## 4. Job định kỳ, flow, event của queue

BullMQ 6 đã **bỏ** `add(..., { repeat })`, `getRepeatableJobs`, `removeRepeatable`; dùng **Job Scheduler**:

```ts
await this.queue.upsertJobScheduler(
  'daily-report',                                 // id: gọi lại thì cập nhật, không nhân đôi
  { pattern: '0 0 7 * * *', tz: 'Asia/Ho_Chi_Minh' },
  { name: 'report', data: {}, opts: { attempts: 3 } },
);
```

Scheduler nằm trong Redis: mỗi lúc nó giữ một job `delayed` cho lượt kế tiếp, và chỉ sinh job tiếp theo khi job trước bắt đầu chạy. Nhờ vậy 3 instance cùng `upsert` vẫn chỉ có một lịch. Ngược lại, nếu worker không kịp xử lý thì tần suất thực tế thấp hơn lịch.

Nâng từ v5: tạo scheduler và xoá metadata repeatable cũ **trước** khi lên v6. Option `debounce` đổi thành `deduplication`.

Flow (job cha chờ job con):

```ts
BullModule.registerFlowProducer({ name: 'video-flow' });

// @InjectFlowProducer('video-flow') private readonly flow: FlowProducer
await this.flow.add({
  name: 'publish', queueName: 'video',
  children: [{ name: 'transcode', queueName: 'transcode', data: { videoId } }],
});
```

Job cha ở trạng thái `waiting-children` tới khi mọi job con xong. `defaultJobOptions` của `forRoot` không áp cho job thêm qua FlowProducer, nên khai `opts` trên từng node.

| Muốn nghe | Cách | Phạm vi |
|---|---|---|
| Sự kiện của worker này | `@OnWorkerEvent('completed')` trong consumer | Instance hiện tại |
| Sự kiện toàn queue | class `@QueueEventsListener('email') extends QueueEventsHost` + `@OnQueueEvent` | Mọi worker |

Theo dõi production: số job `waiting` và tuổi của job cũ nhất (thiếu worker), số `failed`, số lần `stalled` (event loop bị chặn hoặc worker bị kill).

## 5. Scheduling

```bash
npm i @nestjs/schedule
```

```ts
// Gọi forRoot() ở MỘT module duy nhất, gọi thêm là mọi job bị đăng ký lại
ScheduleModule.forRoot()

@Injectable()
export class TasksService {
  @Cron('0 30 2 * * *', { name: 'cleanup', timeZone: 'Asia/Ho_Chi_Minh', waitForCompletion: true })
  async cleanup() {}

  @Interval(10_000)
  heartbeat() {}

  @Timeout(5_000)
  warmUp() {}
}
```

Cron có 6 trường, trường đầu là **giây** (cũng nhận 5 trường). Đây là timer trong process: app đang tắt đúng 02:30 thì lượt đó **không được chạy bù**. Job quan trọng nên viết theo kiểu "xử lý mọi thứ còn tồn" thay vì "xử lý dữ liệu hôm qua". `waitForCompletion: true` bỏ lượt mới khi lượt trước chưa xong, chỉ trong một instance.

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

Tự viết `SET NX` kèm TTL có lỗ hổng: instance giữ lock bị dừng (GC pause, mất mạng) lâu hơn TTL, instance khác lấy lock, rồi instance cũ tỉnh lại vẫn tưởng mình giữ. `@nestjs/locks` xử lý bằng lease được gia hạn, `AbortSignal` khi mất lease và **fencing token** tăng dần để nơi ghi dữ liệu từ chối người giữ cũ.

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

- `emit` gọi listener đồng bộ **ngay trong call stack của người phát**: listener chậm làm chậm người phát. `async: true` hoãn listener ra sau.
- `emit` **không chờ** listener async. Cần chờ thì `await this.events.emitAsync(...)`.
- `suppressErrors` mặc định `true`: lỗi trong listener chỉ được **log**, người phát không biết. Listener kiểm tra quyền kiểu "ném lỗi để chặn" sẽ không chặn được gì.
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
| Code đồng bộ tốn CPU trong `process` | Chia nhỏ hoặc sandboxed processor |
| Dùng event emitter cho việc tiền bạc | Queue bền |

Khi app tắt, `@nestjs/bullmq` gọi `worker.close()` ở `onModuleDestroy`: ngừng nhận job mới và **chờ job đang chạy, không có timeout** (cần `enableShutdownHooks()`). Job dài hơn thời hạn kill của orchestrator sẽ bị cắt ngang rồi chạy lại dưới dạng stalled, thêm một lý do để job ngắn và idempotent.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng queue?
> Việc chậm, có thể lỗi tạm thời, không cần kết quả ngay, cần retry hoặc điều tiết tải.

> [!question]- BullMQ đảm bảo exactly-once không?
> Không. Thực tế là at-least-once (job stalled chạy lại), nên handler phải idempotent.

> [!question]- Stalled job là gì?
> Job ở `active` mà lock không được gia hạn: worker chết hoặc event loop bị chặn. Nó được đưa về `waiting`, quá `maxStalledCount` thì `failed`.

> [!question]- Cron chạy trùng trên nhiều instance xử lý sao?
> Distributed lock, job scheduler của queue hoặc scheduler ngoài app.

> [!question]- Event emitter khác message queue?
> Emitter gọi hàm trong cùng process, không lưu, không retry. Queue lưu job ngoài process và phân phối cho worker.

## Tham khảo

- [NestJS: Queues](https://docs.nestjs.com/application/queues) · [Task scheduling](https://docs.nestjs.com/application/task-scheduling) · [Events](https://docs.nestjs.com/application/events) · [Distributed locks](https://docs.nestjs.com/reliability/locks)
- [BullMQ](https://docs.bullmq.io/) · [Migrate v5 → v6](https://docs.bullmq.io/guide/migrations/migrate-from-v5-to-v6)

---

Bài trước: [Caching](./11-caching.md) · Bài tiếp: [File upload và streaming](./13-file-upload-and-streaming.md)
