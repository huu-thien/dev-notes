---
title: "Consumer: đọc, xử lý, commit"
status: done
---

# Consumer: đọc, xử lý, commit

> [!summary] Tóm tắt 30 giây
> - Consumer **kéo** (pull) dữ liệu. Đọc không làm mất record.
> - **Fetch**, **process**, **commit** là 3 việc độc lập. Kafka không biết bạn xử lý thành công hay chưa.
> - Committed offset là offset của record **kế tiếp** cần đọc.
> - Commit **sau** khi xử lý → có thể xử lý trùng (at-least-once). Commit **trước** → có thể mất (at-most-once).

## Mục lục

- [1. Pull model](#1-pull-model)
- [2. Vòng lặp poll](#2-vòng-lặp-poll)
- [3. Ba bước độc lập](#3-ba-bước-độc-lập)
- [4. Crash ở đâu thì mất hay trùng](#4-crash-ở-đâu-thì-mất-hay-trùng)
- [5. Commit không có nghĩa là xử lý xong](#5-commit-không-có-nghĩa-là-xử-lý-xong)
- [6. Code TypeScript và NestJS](#6-code-typescript-và-nestjs)
- [7. Record xử lý lỗi](#7-record-xử-lý-lỗi)
- [8. Chẩn đoán](#8-chẩn-đoán)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Pull model

| | Push (broker đẩy) | Pull (Kafka) |
|---|---|---|
| Ai quyết định nhịp | Broker | Consumer |
| Consumer chậm | Cần cơ chế giới hạn (prefetch) | Tự kéo chậm lại, backpressure tự nhiên |
| Đọc theo lô | Khó tối ưu | Dễ: lấy nhiều record một lần |
| Không có dữ liệu | Không tốn gì | Long polling: broker giữ request tới `fetch.max.wait.ms` |

Nhờ vậy consumer thời gian thực và job chạy mỗi giờ cùng đọc một topic, không ảnh hưởng nhau.

## 2. Vòng lặp poll

Với Java client, bản chất consumer là:

```java
while (running) {
    ConsumerRecords<String, String> records = consumer.poll(Duration.ofMillis(500)); // fetch
    for (ConsumerRecord<String, String> record : records) {
        process(record);                                                             // process
    }
    consumer.commitSync();                                                           // commit
}
```

`poll()` làm nhiều hơn lấy dữ liệu: tham gia group, nhận partition khi rebalance, và với `enable.auto.commit=true` thì commit định kỳ cũng diễn ra trong đó.

Hai cơ chế phát hiện consumer hỏng:

- **Heartbeat** chạy ở luồng nền: phát hiện tiến trình chết hoặc mất mạng.
- **`max.poll.interval.ms`** (5 phút): phát hiện ứng dụng còn sống nhưng kẹt, không gọi `poll()` tiếp. Vượt ngưỡng thì consumer tự rời group, partition được giao cho người khác.

Thư viện Node.js ẩn vòng lặp sau `consumer.run({ eachMessage })`, nhưng cơ chế bên dưới vẫn vậy.

## 3. Ba bước độc lập

| Bước | Việc | Kafka biết không |
|---|---|---|
| **Fetch** | Lấy record từ leader, tăng *position* trong bộ nhớ | Có |
| **Process** | Ghi database, gọi API, tính toán | **Không** |
| **Commit** | Lưu *committed offset* của group vào `__consumer_offsets` | Có |

```text
offset:     0   1   2   3   4   5   6   7
                          ▲           ▲
                     committed=3   position=6
record 0..2 đã xử lý xong. record 3..5 đã fetch, chưa commit.
Crash lúc này: consumer mới đọc lại từ offset 3.
```

## 4. Crash ở đâu thì mất hay trùng

```mermaid
sequenceDiagram
    participant C as Consumer
    participant DB as Database
    participant K as Kafka
    C->>K: fetch offset 100
    Note over C: crash A - chưa làm gì, đọc lại, an toàn
    C->>DB: trừ kho
    Note over C: crash B - đã trừ kho, chưa commit, sẽ trừ LẦN NỮA
    C->>K: commit 101
    Note over C: crash C - mọi thứ đã xong, an toàn
```

Đảo thứ tự (commit 101 rồi mới trừ kho): crash ở giữa thì record 100 **không bao giờ được xử lý**. Mô phỏng chạy được bằng `node`:

```ts
// run
function simulate(order: 'process-first' | 'commit-first'): number {
  let committed = 0;
  let stock = 10;
  let crashed = false;
  while (committed < 1) {
    const process = () => { stock -= 1; };
    const commit = () => { committed += 1; };
    const [first, second] = order === 'process-first' ? [process, commit] : [commit, process];
    first();
    if (!crashed) { crashed = true; continue; } // crash giữa hai bước, khởi động lại
    second();
  }
  return stock;
}

console.log(simulate('process-first')); // 8  (một đơn bị trừ hai lần)
console.log(simulate('commit-first'));  // 10 (đơn không bao giờ bị trừ)
```

Trùng sửa được bằng **idempotency**, mất thì không. Vì thế mặc định chọn **xử lý xong rồi commit**.

## 5. Commit không có nghĩa là xử lý xong

`enable.auto.commit=true` (mặc định) commit theo chu kỳ `auto.commit.interval.ms` (5 giây). Rủi ro tùy client:

| Client | Auto commit commit cái gì | Khi nào mất dữ liệu |
|---|---|---|
| Java | Trong `poll()`/`close()`, commit record mà **các lần poll trước** đã trả về | Xử lý đẩy sang thread khác, hoặc nuốt exception rồi poll tiếp. Xử lý đồng bộ trong vòng lặp thì vẫn là at-least-once |
| `librdkafka` thuần | Luồng nền commit offset đã "store", mặc định store **ngay khi giao record cho ứng dụng** | Crash khi đang xử lý. Cần `enable.auto.offset.store=false` rồi tự `storeOffsets` |
| KafkaJS | Sau khi `eachMessage`/`eachBatch` hoàn thành | Handler trả về trước khi việc thật sự xong (fire-and-forget) |

Đừng giả định hành vi của Java cho thư viện khác. Với luồng quan trọng: tắt auto commit và commit tường minh.

## 6. Code TypeScript và NestJS

`@confluentinc/kafka-javascript`, API tương thích KafkaJS (chưa chạy trong lúc viết):

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });
const consumer = kafka.consumer({
  kafkaJS: { groupId: 'inventory', fromBeginning: true, autoCommit: false },
});

await consumer.connect();
await consumer.subscribe({ topics: ['order-events'] });
await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    await reserveStock(JSON.parse(message.value!.toString())); // idempotent
    await consumer.commitOffsets([
      { topic, partition, offset: (BigInt(message.offset) + 1n).toString() }, // KẾ TIẾP
    ]);
  },
});

process.on('SIGTERM', async () => {
  await consumer.disconnect(); // rời group ngay, không đợi session timeout
  process.exit(0);
});
```

NestJS (kafkajs, chưa chạy):

```ts
// main.ts
const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
  transport: Transport.KAFKA,
  options: {
    client: { brokers: ['localhost:9092'] },
    consumer: { groupId: 'inventory' },        // Nest thêm hậu tố: inventory-server
    subscribe: { fromBeginning: true },
    run: { autoCommit: false },
  },
});

// controller
@EventPattern('order-events')
async onOrder(@Payload() event: OrderEvent, @Ctx() ctx: KafkaContext) {
  await this.stock.reserve(event);             // ném lỗi → KafkaJS giao lại record
  const { offset } = ctx.getMessage();
  await ctx.getConsumer().commitOffsets([{
    topic: ctx.getTopic(),
    partition: ctx.getPartition(),
    offset: (BigInt(offset) + 1n).toString(),
  }]);
}
```

Commit từng record tốn một round-trip mỗi record. Throughput cao thì commit theo lô (`eachBatch`), chấp nhận vùng xử lý lại rộng hơn khi crash.

## 7. Record xử lý lỗi

Một record lỗi mãi sẽ **chặn cả partition**, vì commit là một con trỏ: không thể "bỏ qua riêng record này nhưng vẫn giữ nó".

| Cách | Giữ thứ tự | Ghi chú |
|---|---|---|
| Retry tại chỗ, có backoff | Có | Chỉ cho lỗi tạm thời, giữ dưới `max.poll.interval.ms` |
| Gửi sang DLQ rồi commit | Không | Cho lỗi vĩnh viễn (sai schema). Phải có người xử lý DLQ |
| Retry topic nhiều tầng | Không | Trễ tăng dần, không chặn luồng chính |
| Dừng partition (`pause`) và cảnh báo | Có | Khi thứ tự bắt buộc, ví dụ sổ cái |

Chi tiết ở [Retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md).

## 8. Chẩn đoán

| Nghi ngờ | Kiểm tra |
|---|---|
| Mất record nghiệp vụ | Auto commit, xử lý bất đồng bộ ngoài handler, `try/catch` nuốt lỗi |
| Xử lý trùng | Vị trí lệnh commit, log rebalance quanh thời điểm trùng |
| Bị đá khỏi group dù không crash | Thời gian xử lý một lô so với `max.poll.interval.ms` (hoặc `sessionTimeout` của KafkaJS) |
| Lag tăng | `kafka-consumer-groups --describe`, so tốc độ ghi với tốc độ xử lý |

## 9. Lỗi thường gặp

| ❌ Sai | Hậu quả | ✅ Cách đúng |
|---|---|---|
| Coi "commit" là lưu dữ liệu an toàn | Tưởng đã xong việc | Commit chỉ là con trỏ đọc tiếp |
| Commit `message.offset` thay vì `offset + 1` | Restart đọc lại một record | Commit offset **kế tiếp** |
| Fire-and-forget rồi commit | Mất vĩnh viễn khi việc nền lỗi | `await` xong mới commit |
| Một consumer object dùng chung nhiều thread (Java) | `ConcurrentModificationException` | Mỗi thread một consumer, hoặc chỉ thread poll được gọi API consumer |
| Xử lý chậm mà giữ nguyên `max.poll.records` | Rebalance lặp | Giảm số record mỗi lần hoặc tăng interval |

## 10. Tình huống thực tế

**Trừ kho hai lần.** Consumer xử lý `OrderCreated` offset 100, crash trước khi commit 101. Instance mới đọc lại 100. Sửa: bảng `processed_events(event_id primary key)` chèn cùng transaction với việc trừ kho.

**Commit sớm.** Nhận lô 50 record, commit ngay, rồi xử lý. Database timeout ở record 30. Restart đọc từ sau record 50: 21 record mất, dữ liệu vẫn nằm trên Kafka nhưng không ai quay lại đọc. Phải reset offset bằng tay.

**Xử lý chậm.** Mỗi record gọi API 800 ms, `max.poll.records=500`: 400 giây, vượt 300 giây. Consumer rời group, partition sang instance khác, instance đó cũng vượt. Lặp vô hạn, lag tăng.

## 11. Câu hỏi phỏng vấn

> [!question]- Committed offset khác position thế nào?
> Position là chỗ consumer sẽ fetch tiếp, chỉ ở trong bộ nhớ. Committed offset là chỗ group đã ghi nhận, sống sót qua restart. Phần giữa hai giá trị là phần sẽ xử lý lại nếu crash.

> [!question]- `enable.auto.commit=true` có chắc chắn gây mất dữ liệu không?
> Không. Java client với xử lý đồng bộ trong vòng poll vẫn là at-least-once. Nó mất khi xử lý bất đồng bộ, khi nuốt lỗi, hoặc ở client mà offset được đánh dấu trước khi xử lý.

> [!question]- Làm sao xử lý song song mà không mất dữ liệu?
> Song song **giữa các partition**, hoặc giữa các key trong một lô. Chỉ commit tới offset liên tục lớn nhất đã xong. Cần song song vượt số partition thì cân nhắc share group.

## Tham khảo

- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [KafkaConsumer javadoc](https://kafka.apache.org/44/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html)
- [NestJS: Kafka](https://docs.nestjs.com/microservices/kafka)
- Trước đó: [Producer](04-producers.md)
- Tiếp theo: [Consumer group](06-consumer-groups.md)
- Đào sâu: [Read path](../02-core-internals/02-read-path.md)
