---
title: "Queue và xử lý bất đồng bộ"
status: done
---

# Queue và xử lý bất đồng bộ

> [!summary] Tóm tắt 30 giây
> - Việc chậm, dễ lỗi hoặc không cần kết quả ngay thì **đẩy vào queue**, worker xử lý sau.
> - Đa số hệ thống là **at-least-once**: consumer phải **idempotent**.
> - Retry có backoff, hết lượt vào **dead-letter queue**.
> - Ghi DB và gửi message phải đi cùng nhau: **outbox pattern**.

## Mục lục

- [1. Vì sao dùng queue](#1-vì-sao-dùng-queue)
- [2. Queue, pub/sub, log](#2-queue-pubsub-log)
- [3. Đảm bảo giao hàng](#3-đảm-bảo-giao-hàng)
- [4. Worker chạy được](#4-worker-chạy-được)
- [5. BullMQ với NestJS](#5-bullmq-với-nestjs)
- [6. Outbox pattern](#6-outbox-pattern)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao dùng queue

- Trả response nhanh (đăng ký xong ngay, email gửi sau).
- Làm phẳng đỉnh tải.
- Tách lỗi: dịch vụ email sập không làm hỏng đăng ký.
- Retry tự động, chạy theo lịch.

Đổi lại: kết quả đến trễ (**eventual consistency**), thêm hạ tầng, khó debug hơn.

```mermaid
flowchart LR
    API["API (producer)"] --> Q["Queue"]
    Q --> W1["Worker 1"]
    Q --> W2["Worker 2"]
    Q -. "quá số lần thử" .-> DLQ["Dead-letter queue"]
```

## 2. Queue, pub/sub, log

| Kiểu | Một message đến | Sau khi xử lý | Ví dụ |
|---|---|---|---|
| Work queue | **Một** consumer trong nhóm | Xoá | BullMQ, RabbitMQ queue, SQS |
| Pub/sub | **Mọi** subscriber đang nghe | Không lưu | Redis Pub/Sub |
| Log / stream | Mọi consumer group, đọc theo offset | Giữ lại, đọc lại được | Kafka, Redis Streams |

Chi tiết broker (Kafka, MQTT) thuộc phần kiến trúc.

## 3. Đảm bảo giao hàng

| Mức | Nghĩa |
|---|---|
| At-most-once | Ack trước khi xử lý: có thể mất |
| **At-least-once** | Ack sau khi xử lý: có thể trùng |
| Exactly-once | Chỉ đạt được trong phạm vi hẹp của một hệ thống; với side effect bên ngoài hãy dùng at-least-once + idempotent |

Worker lấy job có **lock/visibility timeout**. Worker chết hoặc chạy quá lâu không gia hạn thì job được giao lại.

**Thứ tự**: nhiều worker và retry làm mất thứ tự. Cần thứ tự theo một thực thể thì chia partition theo key (`orderId`) và xử lý tuần tự trong partition.

## 4. Worker chạy được

```ts
// run: worker.ts
type Job = { id: string; email: string; attempts: number };

const queue: Job[] = [];
const dead: Job[] = [];
const processed = new Set<string>(); // thực tế: unique constraint trong DB
const sent: string[] = [];
let flaky = 0;

async function send(job: Job) {
  if (job.email === 'bad@example.com') throw new Error('invalid');
  if (job.email === 'flaky@example.com' && flaky++ < 2) throw new Error('smtp timeout');
  sent.push(job.email);
}

async function work(maxAttempts = 3) {
  while (queue.length) {
    const job = queue.shift()!;
    if (processed.has(job.id)) continue; // chống trùng
    try {
      await send(job);
      processed.add(job.id);
    } catch {
      job.attempts++;
      (job.attempts >= maxAttempts ? dead : queue).push(job); // thực tế: hoãn theo backoff
    }
  }
}

queue.push(
  { id: '1', email: 'a@example.com', attempts: 0 },
  { id: '2', email: 'flaky@example.com', attempts: 0 },
  { id: '3', email: 'bad@example.com', attempts: 0 },
  { id: '1', email: 'a@example.com', attempts: 0 }, // giao trùng
);
await work();
console.log(sent.join()); // a@example.com,flaky@example.com
console.log(dead.map((j) => `${j.id}:${j.attempts}`).join()); // 3:3
```

## 5. BullMQ với NestJS

Phiên bản áp dụng: `bullmq` 6, `@nestjs/bullmq` 12. Cần Redis.

```ts
import { BullModule } from '@nestjs/bullmq';

@Module({
  imports: [
    BullModule.forRoot({ connection: { host: 'localhost', port: 6379 } }),
    BullModule.registerQueue({ name: 'email' }),
  ],
  providers: [UsersService, EmailProcessor],
})
export class AppModule {}
```

```ts
// producer
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';

@Injectable()
export class UsersService {
  constructor(@InjectQueue('email') private readonly queue: Queue) {}

  async register(userId: string) {
    await this.queue.add('welcome', { userId }, {
      jobId: `welcome-${userId}`, // bỏ qua nếu job cùng id còn trong queue
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }
}
```

```ts
// consumer
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, UnrecoverableError } from 'bullmq';

@Processor('email', { concurrency: 10 })
export class EmailProcessor extends WorkerHost {
  async process(job: Job<{ userId: string }>) {
    switch (job.name) {
      case 'welcome':
        return this.sendWelcome(job.data.userId);
      default:
        throw new UnrecoverableError(`Unknown job ${job.name}`); // không retry
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error) {
    console.error(job.id, job.attemptsMade, error.message);
  }
}
```

- `jobId` chỉ chống trùng khi job cũ chưa bị xoá: vẫn cần idempotent ở consumer.
- Job hết lượt nằm ở trạng thái **failed**. BullMQ không tự có DLQ riêng: giữ lại để xem, hoặc tự chuyển sang queue khác.
- Nên chạy worker thành process riêng để scale độc lập.
- Payload nhỏ: gửi ID, worker đọc dữ liệu mới nhất.

## 6. Outbox pattern

Vấn đề **dual write**: commit DB xong rồi crash trước khi publish thì mất sự kiện. Publish trước mà DB rollback thì phát sự kiện ma.

```mermaid
flowchart LR
    T["Một transaction: INSERT order + INSERT outbox"] --> DB[("Database")]
    DB --> R["Relay đọc outbox"]
    R --> B["Broker"]
    R --> M["Đánh dấu đã gửi"]
```

```ts
// run: outbox.ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE orders (id TEXT PRIMARY KEY);
CREATE TABLE outbox (id INTEGER PRIMARY KEY, type TEXT, payload TEXT, sent INTEGER DEFAULT 0)`);

function placeOrder(id: string) {
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO orders VALUES (?)').run(id);
    db.prepare('INSERT INTO outbox (type, payload) VALUES (?, ?)').run('OrderPlaced', id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function relay(publish: (msg: string) => void) {
  const rows = db.prepare('SELECT * FROM outbox WHERE sent = 0 ORDER BY id').all();
  for (const row of rows) {
    publish(`${row.type}:${row.payload}`); // lỗi ở đây thì lần sau gửi lại (at-least-once)
    db.prepare('UPDATE outbox SET sent = 1 WHERE id = ?').run(row.id!);
  }
}

placeOrder('o1');
try { placeOrder('o1'); } catch { console.log('rolled back'); } // rolled back
try { relay(() => { throw new Error('broker down'); }); } catch { console.log('retry later'); } // retry later
const out: string[] = [];
relay((m) => out.push(m));
console.log(out.join()); // OrderPlaced:o1
```

Nhiều relay chạy song song cần `SELECT ... FOR UPDATE SKIP LOCKED` (PostgreSQL) hoặc dùng CDC. Phía nhận có **inbox** (bảng ID đã xử lý) để chống trùng.

## 7. Lỗi thường gặp

❌ `sendEmail().then()` không await rồi trả response: process tắt là mất, lỗi không ai biết. ✅ Queue bền.

❌ Retry vô hạn lỗi vĩnh viễn (poison message). ✅ Giới hạn lượt, DLQ, cảnh báo.

❌ Consumer không idempotent: trừ tiền hai lần.

❌ Không theo dõi độ dài queue và tuổi job cũ nhất: kẹt cả ngày mới biết.

❌ Việc CPU nặng trong worker Node làm mất nhịp gia hạn lock, job bị giao lại. ✅ Sandboxed processor hoặc worker thread.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào đưa vào queue
> Việc chậm, gọi dịch vụ ngoài, chịu được trễ, cần retry, hoặc cần giảm đỉnh tải. Không đưa vào queue khi client cần kết quả ngay để đi tiếp.

> [!question]- Message bị xử lý hai lần thì sao
> Thiết kế idempotent: unique theo message id trong cùng transaction với thay đổi nghiệp vụ.

> [!question]- Đảm bảo lưu đơn và phát sự kiện cùng thành công
> Outbox trong cùng transaction, relay publish sau, consumer chống trùng.

> [!question]- Queue tăng mãi không giảm
> So tốc độ vào và ra. Thêm worker nếu downstream chịu được, tìm job chậm/lỗi lặp, tạm chặn nguồn không quan trọng, tách queue theo độ ưu tiên.

## Tham khảo

- [BullMQ docs](https://docs.bullmq.io/)
- [NestJS Queues](https://docs.nestjs.com/techniques/queues)
- [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [Node.js Events](https://nodejs.org/api/events.html), [bài viết tiếng Việt về module events](https://viblo.asia/p/dao-sau-mot-chut-ve-module-events-trong-nodejs-924lJAWmZPM)

---

Bài trước: [Caching](./04-caching.md) · Bài sau: [Concurrency và transaction](./06-concurrency-transactions.md)
