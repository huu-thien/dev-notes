---
title: "Message loss và duplicates"
status: done
---

# Message loss và duplicates

> [!summary] Tóm tắt 30 giây
> - Trước tiên trả lời: record **có nằm trong log không**? Có → lỗi phía consumer. Không → producer, broker,
>   retention.
> - Trùng: **hai offset** (producer gửi hai lần) hay **một offset xử lý hai lần** (consumer)?
> - Idempotent producer chỉ chống trùng do retry nội bộ. Exactly-once chỉ trong phạm vi Kafka.
> - At-least-once + **consumer idempotent** là thiết kế thực tế nhất.

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Các đường gây mất và trùng](#các-đường-gây-mất-và-trùng)
- [Nguyên nhân](#nguyên-nhân)
- [Workflow điều tra](#workflow-điều-tra)
- [Producer cấu hình đúng](#producer-cấu-hình-đúng)
- [Consumer idempotent trong NestJS](#consumer-idempotent-trong-nestjs)
- [Giả định sai](#giả-định-sai)
- [Phòng ngừa](#phòng-ngừa)
- [Bốn tình huống](#bốn-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- Một đơn hàng có ở nguồn nhưng không thấy ở downstream.
- Email gửi hai lần, tiền bị trừ hai lần.

## Các đường gây mất và trùng

```mermaid
flowchart TB
    S["Ghi DB nguồn"] -->|"crash trước khi send"| L0["Mất: dual write"]
    S --> P["Producer send"]
    P -->|"lỗi bị nuốt, acks=0 hoặc 1"| L1["Mất"]
    P -->|"ứng dụng gửi lại"| D1["Trùng trong log"]
    P --> B["Broker"]
    B -->|"unclean election, hết retention"| L2["Mất"]
    B --> C["Consumer"]
    C -->|"commit trước, xử lý sau, crash"| L3["Bỏ qua record"]
    C -->|"xử lý xong, crash trước commit"| D2["Xử lý lại"]
```

## Nguyên nhân

**Mất**

| Nguyên nhân | Chi tiết |
|---|---|
| Không xử lý lỗi send | Fire-and-forget. Sau `delivery.timeout.ms` record bị bỏ |
| `acks=0/1` | Leader chết trước khi follower copy |
| `min.insync.replicas=1` | `acks=all` khi ISR còn 1 chỉ có một bản |
| Unclean leader election | Replica thiếu dữ liệu lên làm leader |
| Retention hết hạn | Consumer chậm hoặc dừng quá lâu |
| `auto.offset.reset=latest` | Group mới, partition mới, hoặc offset đã hết hạn (`offsets.retention.minutes`, 7 ngày sau khi group rỗng) nhảy tới cuối |
| Commit sớm | Offload xử lý sang hàng đợi/thread khác rồi để offset được commit |
| Nuốt lỗi trong handler | `catch` rồi log, offset vẫn tiến |
| Compaction | Topic compacted chỉ giữ bản mới nhất mỗi key: không dùng cho event cần lịch sử |
| Dual write | Commit DB rồi crash trước khi produce, cần [outbox](../03-design-and-architecture/08-kafka-for-microservices.md) |

**Trùng**

| Nguyên nhân | Idempotent producer có chặn? |
|---|---|
| Client tự retry một batch (mất ack) | ✅ |
| Ứng dụng gọi `send()` lại sau lỗi | ❌ |
| Producer restart rồi gửi lại (không transaction) | ❌ |
| Outbox relay gửi lại | ❌ |
| Consumer xử lý lại sau crash, rebalance | ❌ (không liên quan producer) |
| Reset offset, replay | ❌ |

> [!note] Auto-commit không tự động gây mất
> Java client commit ở lần `poll()` sau, tức offset của batch **trước đó**. Nếu xử lý đồng bộ hết batch rồi mới
> poll tiếp thì kết quả là at-least-once. KafkaJS cũng chỉ commit offset đã *resolve*. Mất dữ liệu xảy ra khi bạn
> **tách xử lý khỏi vòng poll** (fire-and-forget, thread pool riêng), hoặc với librdkafka khi offset được store
> ngay lúc giao record (`enable.auto.offset.store=true`) trong khi bạn xử lý bất đồng bộ.

## Workflow điều tra

**1. Record có trong log không?** Đọc trực tiếp, không đụng tới group đang chạy:

```bash
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --partition 3 --offset 700 \
  --max-messages 100 --property print.offset=true --property print.key=true --property print.timestamp=true
```

Nhớ rằng topic có thể đã bị retention hoặc compaction dọn. So offset sớm nhất:
`kafka-get-offsets.sh --topic orders --time earliest`.

**2. Không có trong log:** log producer có lỗi/timeout không? `acks` là gì? Broker có
`UncleanLeaderElectionsPerSec` > 0, ISR co, disk hỏng quanh thời điểm đó? Có ai xoá topic hay đổi retention?

**3. Có trong log:** group đã commit qua offset đó chưa? Log consumer có lỗi bị nuốt? Có ai reset offset?

**4. Trùng:** so hai record. Khác offset → phía producer. Xem chi tiết batch, `producerId` và `sequence`:

```bash
kafka-dump-log.sh --files /var/lib/kafka/data/orders-3/00000000000000000000.log --print-data-log
```

```text
baseOffset: 0 lastOffset: 588 count: 589 ... producerId: 9 producerEpoch: 0 ...
| offset: 0 ... sequence: 0 headerKeys: [] key: merchant-42 payload: {"n":1}
```

Hai record giống nhau mang `producerId` khác nhau, hoặc sequence khác nhau → ứng dụng đã gửi hai lần.

**5. Một offset nhưng hai side effect:** đối chiếu thời điểm crash, deploy, rebalance.

## Producer cấu hình đúng

Java client mặc định `acks=all` và `enable.idempotence=true`. **KafkaJS thì `idempotent: false`** (librdkafka
cũng mặc định tắt idempotence).

```ts
const producer = kafka.producer({ idempotent: true, maxInFlightRequests: 5 })
await producer.connect()

try {
  await producer.send({
    topic: 'orders.created',
    acks: -1, // all
    messages: [{ key: order.id, value: JSON.stringify(order), headers: { 'event-id': order.eventId } }],
  })
} catch (error) {
  // Không biết chắc broker đã ghi hay chưa: gửi lại phải dùng CÙNG event-id
  await outbox.markForRetry(order.eventId, error)
}
```

(`acks` đặt ở `send()` là API KafkaJS. confluent-kafka-javascript đặt `acks` khi tạo producer. Chưa chạy.)

Phía topic: `RF=3`, `min.insync.replicas=2`, `unclean.leader.election.enable=false`.

> [!note] RF thấp hơn min ISR
> Broker dùng `min(min.insync.replicas, RF)`. Topic RF=1 đặt min ISR=2 **vẫn nhận** `acks=all` (đã thử trên 3.8),
> nên đừng tưởng cấu hình đó bảo vệ được gì.

## Consumer idempotent trong NestJS

Ghi dấu "đã xử lý" và thay đổi nghiệp vụ trong **cùng một transaction** (TypeORM, chưa chạy):

```ts
@Injectable()
export class PaymentHandler {
  constructor(private readonly dataSource: DataSource) {}

  async handle(eventId: string, event: PaymentCaptured): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO processed_events (consumer, event_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING 1`,
        ['ledger', eventId],
      )
      if (inserted.length === 0) return        // đã xử lý: bỏ qua
      await tx.query('UPDATE accounts SET balance = balance + $1 WHERE id = $2',
        [event.amount, event.accountId])
    })
  }                                            // lỗi: ném ra ngoài để record được đọc lại
}
```

- Cần unique constraint trên `(consumer, event_id)` và job dọn bảng theo thời gian (dài hơn cửa sổ replay).
- `eventId` sinh ở **nguồn**. ❌ Dùng offset làm khoá: record trùng do producer có offset khác.
- Side effect ngoài DB (API thanh toán): truyền `eventId` làm **idempotency key** cho API đó. Nếu API không hỗ
  trợ, không có cách nào đạt "đúng một lần", chỉ giảm xác suất và đối soát.

Commit offset thủ công với NestJS: đặt `run: { autoCommit: false }` rồi
`ctx.getConsumer().commitOffsets([{ topic, partition, offset: (Number(offset) + 1).toString() }])` sau khi xử lý
xong. Offset commit là offset **kế tiếp**. Trong handler `@EventPattern`/`@MessagePattern`, muốn record được retry
thì ném `KafkaRetriableException`.

Thiết kế retry/DLQ: [bài thiết kế](../03-design-and-architecture/07-retry-dlq-idempotency.md). Transaction và
`read_committed`: [exactly-once](../02-core-internals/06-exactly-once-idempotence-transactions.md).

## Giả định sai

- ❌ "Kafka làm mất message." Kiểm tra log trước: nhiều khi là commit/xử lý.
- ❌ "Bật idempotence là hết trùng."
- ❌ "Exactly-once nghĩa là email chỉ gửi một lần." EOS bảo vệ read-process-write **trong Kafka** (gồm cả commit
  offset), không bao gồm API hay DB ngoài.
- ❌ "`acks=all` là không bao giờ mất."
- ❌ "Đã commit offset tức đã xử lý."

## Phòng ngừa

- Outbox cho ghi DB + phát event.
- Mọi event có `eventId`, mọi consumer có side effect đều idempotent.
- Audit mọi lần reset offset và replay.
- Đối soát định kỳ (đếm theo ngày giữa nguồn và đích) cho dữ liệu tiền bạc.
- Alert unclean election, under-min-ISR, lag gần retention.

## Bốn tình huống

1. **Mất do xử lý tách khỏi poll:** handler đẩy record vào hàng đợi trong bộ nhớ rồi return. Pod bị kill, offset
   đã commit, record trong hàng đợi biến mất. Record vẫn còn trong Kafka: reset offset để xử lý lại (sau khi
   consumer đã idempotent).
2. **Trùng do producer:** send timeout, code bắt lỗi rồi gửi lại → hai offset. Gắn `eventId`, dedup ở consumer.
3. **Mất thật:** `min.insync.replicas=1`, unclean election bật, replica tụt hậu lên leader. Sửa cấu hình, đối
   soát từ nguồn.
4. **Trừ tiền hai lần:** gọi API thanh toán xong, crash trước commit. Không phải lỗi cấu hình Kafka. Thêm
   idempotency key theo `paymentId`.

## Câu hỏi phỏng vấn

> [!question]- Làm sao không mất message?
> Outbox ở nguồn, `acks=all`, `min.insync.replicas=2`, RF=3, tắt unclean election, xử lý lỗi send, commit sau xử
> lý, retention đủ dài, alert lag. Đánh đổi latency và availability.

> [!question]- Exactly-once có nghĩa không bao giờ trùng?
> Không. Chỉ trong phạm vi Kafka-to-Kafka với transaction và consumer `read_committed`. Ra ngoài cần idempotency.

> [!question]- Commit offset trước hay sau xử lý?
> Trước: at-most-once. Sau: at-least-once. Thường chọn sau và làm idempotent.

## Tham khảo

- [Kafka — Design: message delivery semantics](https://kafka.apache.org/44/design/design/)
- [NestJS — Kafka](https://docs.nestjs.com/microservices/kafka)
- [KafkaJS — Producing](https://kafka.js.org/docs/producing)

---

[← Hot partitions](02-hot-partitions.md) · [Slow producer / consumer →](04-slow-producer-slow-consumer.md)
