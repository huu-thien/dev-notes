---
title: "High consumer lag"
status: done
---

# High consumer lag

> [!summary] Tóm tắt 30 giây
> - Lag là **triệu chứng**, không phải nguyên nhân.
> - Câu hỏi rẻ nhất trước: lag **đều** hay **lệch** giữa các partition? Offset có **nhích** không?
> - Rồi mới xét rebalance, thời gian xử lý, broker, traffic producer.
> - Thêm consumer chỉ giúp khi còn partition để chia **và** downstream còn chịu được.

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Các nhóm nguyên nhân](#các-nhóm-nguyên-nhân)
- [Cây chẩn đoán](#cây-chẩn-đoán)
- [Workflow từng bước](#workflow-từng-bước)
- [Đo thời gian xử lý trong NestJS](#đo-thời-gian-xử-lý-trong-nestjs)
- [Giả định sai](#giả-định-sai)
- [Hướng sửa](#hướng-sửa)
- [Phòng ngừa](#phòng-ngừa)
- [Bốn tình huống](#bốn-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- `log-end-offset − committed-offset` tăng liên tục, hoặc tăng vọt mà không tự giảm.
- Alert lag kêu. Downstream trễ: search index, cache, báo cáo "cũ" hơn dữ liệu gốc.

Lag theo **record** không nói lên mức nghiêm trọng: 100.000 record trên topic 1 triệu message/giây là 0,1 giây,
trên topic 10 message/giây là gần 3 giờ. Nên alert theo **lag thời gian** so với SLO
(cách đo ở [monitoring](../05-operations/03-monitoring-and-alerting.md)).

## Các nhóm nguyên nhân

| # | Nhóm | Cơ chế |
|---|---|---|
| 1 | Consumer chậm | Xử lý mỗi record tốn CPU hoặc I/O, vòng poll kế bị trễ |
| 2 | Downstream chậm | DB, API, cache nghẽn làm consumer đứng chờ |
| 3 | Hot partition | Vài partition nhận phần lớn traffic |
| 4 | Poison message | Một record lỗi được retry mãi, partition đứng yên |
| 5 | Rebalance | Partition tạm ngừng được tiêu thụ, xử lý lại từ offset đã commit |
| 6 | Burst hoặc replay | Ghi tăng đột biến: batch job, backfill, retry storm ở producer |
| 7 | Cấu hình fetch/poll | Batch quá nhỏ, concurrency giới hạn nhân tạo, quota |
| 8 | Message lớn | Mỗi fetch được ít record, deserialize lâu |
| 9 | Group không chạy | Deploy lỗi, crash loop, mất quyền ACL |

## Cây chẩn đoán

```mermaid
flowchart TB
    A["Lag tăng"] --> B{"Group có member không?"}
    B -->|Không| B1["App chết, crash loop, auth lỗi"]
    B -->|Có| C{"Committed offset có nhích không?"}
    C -->|"Đứng yên ở vài partition"| C1["Poison message hoặc handler treo"]
    C -->|Nhích| D{"Lag lệch giữa partition?"}
    D -->|Lệch| D1["Hot partition hoặc instance yếu"]
    D -->|Đều| E{"Records-in tăng so baseline?"}
    E -->|Có| E1["Burst hoặc replay"]
    E -->|Không| F["Xử lý, downstream, rebalance, broker"]
```

## Workflow từng bước

**1. Chụp trạng thái group**

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --state
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --members --verbose
```

Kết quả thật (3.8), lag dồn đúng một partition:

```text
TOPIC       PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
ops-orders  2          53              53              0
ops-orders  3          50              749             699
```

Chạy lại sau 30–60 giây để thấy xu hướng và tốc độ commit.

**2. Đều hay lệch?** Lệch thì xem partition đó có nằm chung một `CONSUMER-ID`/`HOST` không. Cùng một instance →
instance đó yếu (CPU throttle, GC). Khác instance → nghi [hot partition](02-hot-partitions.md).

**3. Offset đứng yên?** Đọc đúng record đang kẹt:

```bash
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders \
  --partition 3 --offset 50 --max-messages 1 \
  --property print.key=true --property print.timestamp=true
```

Đọc bằng `--partition --offset` không làm thay đổi offset của group `billing`.

**4. Rebalance?** `--state` thấy `PreparingRebalance` hoặc `CompletingRebalance` lặp lại, log client có rejoin →
[rebalance storms](05-rebalance-storms.md).

**5. Thời gian xử lý** tăng? Tách phần logic và phần gọi downstream.

**6. Broker** có chậm hay quota không: `fetch-latency-avg`, `fetch-throttle-time-avg`, request queue
([slow producer/consumer](04-slow-producer-slow-consumer.md)).

**7. Traffic:** so records-in với baseline.

## Đo thời gian xử lý trong NestJS

```ts
import { Controller, Logger } from '@nestjs/common'
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices'

@Controller()
export class OrderConsumer {
  private readonly logger = new Logger(OrderConsumer.name)
  constructor(private readonly orders: OrderService) {}

  @EventPattern('orders.created')
  async handle(@Payload() event: OrderCreated, @Ctx() ctx: KafkaContext): Promise<void> {
    const { offset, timestamp } = ctx.getMessage()
    const waitedMs = Date.now() - Number(timestamp)     // lag theo thời gian
    const startedAt = performance.now()
    await this.orders.apply(event)                       // downstream
    const processMs = Math.round(performance.now() - startedAt)
    if (processMs > 500 || waitedMs > 60_000) {
      this.logger.warn(JSON.stringify({ partition: ctx.getPartition(), offset, waitedMs, processMs }))
    }
  }
}
```

(`OrderService`, `OrderCreated` là của ứng dụng. Đoạn này chưa chạy.) Trong thực tế đẩy `processMs` và
`waitedMs` vào histogram để xem p99.

## Giả định sai

- ❌ "Lag cao thì thêm consumer." Vô ích với hot partition hoặc khi đã đủ 1 consumer/partition, có hại khi
  downstream đang quá tải.
- ❌ "Nhìn tổng lag là đủ."
- ❌ "Chắc consumer có bug." Có thể là burst, replay, hoặc DB.
- ❌ "Lag về 0 là xong." Gốc rễ chưa sửa thì lần sau lại bị.
- ❌ "Reset offset to-latest cho hết lag." Đó là **bỏ dữ liệu**. Chỉ làm khi chủ dữ liệu chấp nhận.

## Hướng sửa

| Nhóm | Ngắn hạn | Dài hạn |
|---|---|---|
| Consumer chậm | Thêm instance nếu còn partition | Batch, concurrency theo partition, tối ưu code |
| Downstream chậm | Sửa downstream, `pause()` khi lỗi, giảm tải | Circuit breaker, bulk write, cache |
| Hot partition | Tăng tài nguyên instance đó | Sửa key |
| Poison message | Đẩy record sang DLQ, đi tiếp | Retry có giới hạn + DLQ |
| Rebalance | Dừng nguồn churn | Static membership, cooperative/KIP-848 |
| Burst | Theo dõi tới khi xả hết, kiểm tra retention đủ | Capacity theo peak, quota cho job backfill |
| Cấu hình | Tune `max.poll.records`, fetch | Đo lại khi workload đổi |
| Message lớn | Bật compression | Claim-check, giảm payload |

Ước lượng khi nào hết lag: `lag / (tốc độ xử lý − tốc độ ghi)`. Nếu lâu hơn retention còn lại thì **sắp mất dữ
liệu**: tăng `retention.ms` của topic ngay.

Poison message và DLQ: [retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md).

## Phòng ngừa

- Key phân bố đều, partition đủ dư ([partition strategy](../03-design-and-architecture/02-partition-strategy.md)).
- Alert lag theo thời gian và theo partition, cộng alert "group không có member".
- Histogram thời gian xử lý và latency downstream.
- Load test ở peak và thử kịch bản xả backlog.

## Bốn tình huống

1. **Chậm dần:** lag tăng đều vài giờ, không rebalance, traffic ổn. Thời gian xử lý tăng vì cache trong process
   phình ra. Giới hạn kích thước, thêm eviction.
2. **DB nghẽn:** lag tăng mọi partition, latency ghi DB gấp 5 do job batch khác chiếm I/O. Chờ job xong, sau đó
   tách tài nguyên. Tạo thêm queue giữa consumer và DB thường không cần: Kafka đã là queue.
3. **Replay:** records-in gấp 20 lần do team khác nạp lại lịch sử. Không phải bug, theo dõi tới khi xả xong.
4. **Fetch quá bảo thủ:** CPU thấp nhưng lag vẫn nhích lên, `max.poll.records=50` kèm commit đồng bộ sau mỗi
   batch khiến thời gian phần lớn là round-trip. Tăng batch, sau khi kiểm tra còn nằm trong
   `max.poll.interval.ms`.

## Câu hỏi phỏng vấn

> [!question]- Consumer lag tăng, bạn làm gì đầu tiên?
> Xem lag theo partition và offset có nhích không, rồi rebalance, traffic producer, thời gian xử lý so với
> downstream. Chỉ scale sau khi biết nguyên nhân.

> [!question]- Phân biệt consumer chậm và downstream chậm thế nào?
> Đo riêng thời gian gọi downstream trong tổng thời gian xử lý (metric hoặc tracing).

> [!question]- Lag của một partition đứng nguyên một số, không giảm?
> Poison message đang retry, handler treo, hoặc partition bị `pause()` mà không `resume()`.

## Tham khảo

- [Kafka — Managing consumer groups](https://kafka.apache.org/44/operations/basic-kafka-operations/)
- [NestJS — Kafka](https://docs.nestjs.com/microservices/kafka)

---

[← Upgrades và compatibility](../05-operations/07-upgrades-and-compatibility.md) ·
[Hot partitions →](02-hot-partitions.md)
