---
title: "Queue và xử lý bất đồng bộ"
status: done
---

# Queue và xử lý bất đồng bộ

> [!summary] Tóm tắt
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

Đăng ký tài khoản mà gửi email ngay trong request: nhà cung cấp email mất 3 giây thì người dùng chờ 3 giây, nhà cung cấp sập thì đăng ký thất bại dù tài khoản tạo được. Queue tách hai việc: API chỉ ghi một message "cần gửi email" rồi trả về, worker làm phần còn lại.

- Trả response nhanh.
- Làm phẳng đỉnh tải: 5000 việc đến trong một giây, worker xử lý 200 việc/giây thì sau 25 giây xong, thay vì đánh sập dịch vụ phía sau.
- Tách lỗi: dịch vụ email sập thì message nằm chờ.
- Retry tự động, chạy theo lịch.

Đổi lại: kết quả đến trễ (**eventual consistency**), client phải có cách biết trạng thái (thường là `202 Accepted` kèm URL để hỏi), thêm hạ tầng, khó debug hơn. Queue chỉ hoãn việc: tốc độ vào **luôn** lớn hơn tốc độ xử lý thì queue dài mãi.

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
| Pub/sub | **Mọi** subscriber đang nghe | Không lưu; ai offline thì mất | Redis Pub/Sub |
| Log / stream | Mọi consumer group, đọc theo offset | Giữ lại theo retention, đọc lại được | Kafka, Redis Streams |

Câu hỏi để chọn: "việc này cần **một** người làm" (gửi email) là work queue; "sự kiện này nhiều hệ thống quan tâm và có thể cần đọc lại" (đơn đã đặt) là log. Chi tiết broker thuộc phần kiến trúc.

## 3. Đảm bảo giao hàng

Broker không tự biết worker đã làm xong chưa. Worker phải **ack**, và thời điểm ack quyết định đảm bảo nào:

| Mức | Cách làm | Khi worker crash giữa chừng |
|---|---|---|
| At-most-once | Ack trước khi xử lý | Message mất |
| **At-least-once** | Ack sau khi xử lý xong | Message được giao lại, có thể làm trùng |
| Exactly-once | Chỉ đạt được trong phạm vi hẹp của một hệ thống (ví dụ transaction nội bộ của Kafka) | Với side effect bên ngoài: at-least-once + idempotent |

Để phát hiện worker chết, message đang xử lý được giữ bằng **lock** hoặc **visibility timeout** thay vì xoá:

```mermaid
stateDiagram-v2
    [*] --> Waiting: add
    Waiting --> Active: worker nhận, đặt lock
    Active --> Completed: ack
    Active --> Delayed: lỗi, còn lượt (backoff)
    Delayed --> Waiting: tới hạn
    Active --> Waiting: lock hết hạn (stalled)
    Active --> Failed: hết lượt
    Completed --> [*]
```

Mũi tên `Active --> Waiting` là nguồn gốc của hầu hết việc trùng, ngay cả khi không có gì chết:

| Thời điểm | Worker A | Broker | Worker B |
|---|---|---|---|
| 0 s | Nhận job, lock 30 s | | |
| 5 s | Gọi cổng thanh toán, treo | | |
| 30 s | (chưa gia hạn lock) | Lock hết hạn, trả job về waiting | |
| 31 s | | | Nhận job, trừ tiền |
| 40 s | Cổng trả lời, A cũng đã trừ tiền | | |

Thư viện thường tự gia hạn lock khi job còn chạy, nhưng việc gia hạn cần event loop rảnh và mạng tới broker còn thông. SQS dùng visibility timeout (mặc định 30 giây) và message không được `DeleteMessage` sẽ hiện lại; job dài phải gọi `ChangeMessageVisibility`.

**Idempotent consumer** nghĩa là xử lý lần hai không đổi kết quả. Ba cách, theo độ chắc:

1. Thao tác tự nhiên idempotent: `SET status = 'paid'` thay vì `balance = balance - 10`.
2. Ghi message id vào bảng có unique constraint **trong cùng transaction** với thay đổi nghiệp vụ. Kiểm tra `SELECT` trước rồi ghi sau thì hai worker cùng qua được.
3. Side effect ngoài (email, thanh toán): gửi idempotency key cho nhà cung cấp nếu họ hỗ trợ.

```sql
-- PostgreSQL: cả hai câu trong một transaction
BEGIN;
INSERT INTO processed_message (message_id) VALUES ($1)  -- message_id là PRIMARY KEY
  ON CONFLICT DO NOTHING;
-- app kiểm tra row count: 0 nghĩa là đã xử lý, COMMIT rồi ack luôn
UPDATE account SET balance = balance - $2 WHERE id = $3;
COMMIT;
-- ack sau khi COMMIT
```

Crash trước `COMMIT`: cả hai thay đổi bị huỷ, giao lại là làm từ đầu. Crash sau `COMMIT`, trước ack: giao lại, `INSERT` không thêm row nào, bỏ qua.

**Thứ tự**: nhiều worker chạy song song và retry làm mất thứ tự ("huỷ đơn" được xử lý trước "tạo đơn" vì message đầu đang chờ backoff). Cần thứ tự theo một thực thể thì chia partition theo key (`orderId`) và xử lý tuần tự trong partition, đổi lại một message lỗi chặn cả partition. Cách khác: consumer kiểm tra version và bỏ qua sự kiện cũ.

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

Job `flaky` thành công ở lần thứ ba: lỗi tạm thời được retry cứu. Job `bad` sai vĩnh viễn nên ba lần đều vô ích rồi vào `dead`; nếu không giới hạn lượt, nó quay vòng mãi (**poison message**). Demo này single thread nên `Set` là đủ; nhiều worker thì kiểm tra rồi mới đánh dấu có race, phải dùng constraint như mục 3.

## 5. BullMQ với NestJS

Phiên bản áp dụng: `bullmq` 6, `@nestjs/bullmq` 12. Cần Redis (cấu hình `maxmemory-policy noeviction`, vì evict key là mất job).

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

- `attempts: 5` với exponential `delay: 1000`: khoảng chờ trước các lần thử lại là 1, 2, 4, 8 giây. Nhà cung cấp sập một phút thì cả 5 lượt hết, nên chọn số lượt theo thời gian sự cố muốn chịu được.
- Mặc định của worker: `lockDuration` 30 giây, `stalledInterval` 30 giây, `maxStalledCount` 1. Job bị stalled quá số này chuyển sang **failed** thay vì giao mãi.
- `jobId` chỉ chống trùng khi job cũ chưa bị xoá: vẫn cần idempotent ở consumer.
- Job hết lượt nằm ở trạng thái **failed**. BullMQ không tự có DLQ riêng: giữ lại để xem, hoặc tự chuyển sang queue khác.
- Nên chạy worker thành process riêng để scale độc lập với API.
- Payload nhỏ: gửi ID, worker đọc dữ liệu mới nhất. Ngoại lệ: cần đúng dữ liệu tại thời điểm sự kiện (giá lúc đặt hàng) thì đưa vào payload.

Xem thêm [Queue trong NestJS](../nestjs/12-queues-scheduling-events.md).

## 6. Outbox pattern

Vấn đề **dual write**: lưu đơn vào DB và publish sự kiện lên broker là hai hệ thống, không có transaction chung.

| Thứ tự | Crash hoặc lỗi ở giữa | Hậu quả |
|---|---|---|
| Commit DB rồi publish | Process chết sau commit | Đơn có, sự kiện mất, kho không bao giờ được trừ |
| Publish rồi commit DB | Commit thất bại | Sự kiện cho một đơn không tồn tại |

Outbox biến hai lần ghi thành một: ghi sự kiện vào **bảng** `outbox` trong cùng transaction với dữ liệu, một **relay** đọc bảng đó rồi publish.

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

Relay chết **sau** `publish` và **trước** `UPDATE sent = 1` thì lần sau gửi lại: outbox đảm bảo không mất, không đảm bảo không trùng. Phía nhận có **inbox** (bảng ID đã xử lý, như mục 3) để chống trùng.

Nhiều relay chạy song song cần `SELECT ... FOR UPDATE SKIP LOCKED` (PostgreSQL) để mỗi relay lấy lô khác nhau, khi đó thứ tự giữa các lô không còn đảm bảo. CDC thay cho polling. Chi tiết ở [Outbox, inbox và idempotency](../../06-architecture/microservices/08-outbox-inbox-idempotency.md).

## 7. Lỗi thường gặp

❌ `sendEmail().then()` không await rồi trả response: process tắt là mất việc, không ai retry. ✅ Queue bền.

❌ Retry vô hạn lỗi vĩnh viễn (poison message). ✅ Giới hạn lượt, DLQ, cảnh báo.

❌ Consumer không idempotent: trừ tiền hai lần.

❌ Không theo dõi queue depth và **tuổi job cũ nhất**: kẹt cả ngày mới biết. Depth 10 nghìn mà tiêu thụ nhanh thì ổn; depth 5 mà job cũ nhất 2 giờ là đang kẹt.

❌ Việc CPU nặng trong worker Node chặn event loop, lock không được gia hạn, job bị giao lại. ✅ Sandboxed processor hoặc worker thread.

❌ Tăng số worker khi queue dài mà không xem downstream: database hoặc nhà cung cấp chậm hơn thì càng tệ.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào đưa vào queue
> Việc chậm, gọi dịch vụ ngoài, chịu được trễ, cần retry, hoặc cần giảm đỉnh tải. Không đưa vào queue khi client cần kết quả ngay để đi tiếp.

> [!question]- Message bị xử lý hai lần thì sao
> Thiết kế idempotent: unique theo message id trong cùng transaction với thay đổi nghiệp vụ.

> [!question]- Vì sao một job bị xử lý hai lần khi không có worker nào chết
> Lock/visibility timeout hết hạn khi job còn chạy (chậm, event loop bị chặn, mất mạng tới broker), broker giao cho worker khác.

> [!question]- Đảm bảo lưu đơn và phát sự kiện cùng thành công
> Outbox trong cùng transaction, relay publish sau, consumer chống trùng.

> [!question]- Queue tăng mãi không giảm
> So tốc độ vào và ra. Thêm worker nếu downstream chịu được, tìm job chậm/lỗi lặp, tạm chặn nguồn không quan trọng, tách queue theo độ ưu tiên.

## Tham khảo

- [BullMQ docs](https://docs.bullmq.io/), [Stalled jobs](https://docs.bullmq.io/guide/workers/stalled-jobs)
- [NestJS Queues](https://docs.nestjs.com/techniques/queues)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [Node.js Events](https://nodejs.org/api/events.html), [bài viết tiếng Việt về module events](https://viblo.asia/p/dao-sau-mot-chut-ve-module-events-trong-nodejs-924lJAWmZPM)

---

Bài trước: [Caching](./04-caching.md) · Bài sau: [Concurrency và transaction](./06-concurrency-transactions.md)
