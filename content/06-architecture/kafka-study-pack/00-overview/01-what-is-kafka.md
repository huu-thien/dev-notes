---
title: "Kafka là gì thật sự?"
status: done
---

# Kafka là gì thật sự?

> [!summary] Tóm tắt 30 giây
> - Kafka là một **distributed, partitioned, append-only commit log**: nhiều producer ghi, nhiều consumer đọc độc lập.
> - Đọc xong **không xoá** dữ liệu. Dữ liệu còn đó theo retention, nên **replay** được.
> - Thứ tự chỉ được đảm bảo **trong một partition**.
> - Từ 4.2, Kafka có thêm **share group** để dùng như queue, nhưng bên dưới vẫn là log.

## Mục lục

- [1. Định nghĩa](#1-định-nghĩa)
- [2. Bức tranh tổng quát](#2-bức-tranh-tổng-quát)
- [3. Log abstraction](#3-log-abstraction)
- [4. Ví dụ chạy được](#4-ví-dụ-chạy-được)
- [5. Ba lối tư duy: queue, log, streaming](#5-ba-lối-tư-duy-queue-log-streaming)
- [6. Kafka giải quyết bài toán gì](#6-kafka-giải-quyết-bài-toán-gì)
- [7. Trade-off](#7-trade-off)
- [8. Ngộ nhận thường gặp](#8-ngộ-nhận-thường-gặp)
- [9. Mini scenario](#9-mini-scenario)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Định nghĩa

> **Kafka là một distributed commit log, chỉ ghi thêm, chia thành partition, cho nhiều producer ghi và nhiều consumer đọc độc lập theo thứ tự, lưu dữ liệu trong một khoảng được cấu hình để có thể đọc lại.**

| Cụm từ | Ý nghĩa | Hệ quả thiết kế |
|---|---|---|
| **distributed** | Dữ liệu và tải chia trên nhiều broker | Chịu được hỏng máy, scale ngang |
| **append-only** | Chỉ thêm vào cuối, không sửa bản ghi cũ | Ghi tuần tự nên nhanh, dữ liệu bất biến |
| **commit log** | Cấu trúc gốc là log, không phải hàng đợi | Nhiều bên đọc mà không giành nhau |
| **partitioned** | Một topic chia thành nhiều log nhỏ | Song song hoá được, chỉ có thứ tự trong từng partition |
| **publish/subscribe** | API trông giống pub/sub | Dễ tiếp cận, nhưng ngữ nghĩa khác queue |
| **replay** | Đọc lại được dữ liệu cũ | Consumer mới bắt kịp lịch sử, sửa bug rồi xử lý lại |

Dự án Kafka tự gọi mình là **event streaming platform**: ngoài broker còn có Kafka Connect (đưa dữ liệu vào ra) và Kafka Streams (xử lý dòng dữ liệu).

## 2. Bức tranh tổng quát

```mermaid
flowchart LR
    P["Producers"] --> T["Topic orders"]
    T --> CG1["Group billing-service"]
    T --> CG2["Group analytics-service"]
```

Producer chỉ biết topic, không biết ai đọc. Hai consumer group đọc **cùng** dữ liệu, mỗi group theo tốc độ riêng.

Bên trong topic:

```mermaid
flowchart LR
  subgraph T["Topic orders"]
    P0["Partition 0<br/>offset 0 đến 4"]
    P1["Partition 1<br/>offset 0 đến 3"]
    P2["Partition 2<br/>offset 0 đến 5"]
  end
  subgraph G1["Group billing: 3 instance"]
    C1["billing consumer 1"]
    C2["billing consumer 2"]
    C3["billing consumer 3"]
  end
  subgraph G2["Group analytics-service: 1 instance"]
    A1["đọc cả 3 partition"]
  end
  P0 --> C1
  P1 --> C2
  P2 --> C3
  P0 -.-> A1
  P1 -.-> A1
  P2 -.-> A1
```

1. **Producer chỉ append.** Đây là khác biệt lớn với RPC: hai đầu không biết nhau.
2. **Topic là tên logic**, dữ liệu thật nằm ở partition. Mỗi partition có dãy offset riêng.
3. **Trong một consumer group**, mỗi partition thuộc về đúng một consumer tại một thời điểm.
4. **Giữa các group** không có tranh chấp.
5. **Dữ liệu không mất khi được đọc.** Nó bị xoá hoặc nén theo [retention và compaction](../01-foundation/11-retention-compaction.md).

## 3. Log abstraction

Nếu rút Kafka về một ý: **một chuỗi bản ghi bất biến, có thứ tự, đánh số bằng offset, chỉ ghi thêm vào cuối.**

```mermaid
flowchart LR
  P["offset 0, 1<br/>đã đọc xong"] --- A["offset 2<br/>group A đang ở đây<br/>(đang đuổi theo)"] --- M["offset 3, 4, 5"] --- B["offset 6<br/>group B đang ở đây<br/>(gần real-time)"] --> W["ghi mới<br/>nối vào đây"]
```

Vì sao ý này quan trọng:

- **Tách tốc độ đọc khỏi tốc độ ghi.** Batch job chạy mỗi ngày và service real-time cùng đọc một nguồn.
- **Vị trí đọc là của group, không phải của message.** Broker chỉ cần lưu một con số cho mỗi cặp (group, partition), không cần trạng thái ack cho từng message. Con số đó nằm trong topic nội bộ `__consumer_offsets`.
- **Replay có sẵn.** Đọc lại chỉ là đặt lại offset.

## 4. Ví dụ chạy được

Tạo topic 3 partition, ghi 5 event có key, rồi cho hai group đọc. Lệnh theo kiểu Confluent (bản Apache thêm `.sh`).

```bash
B="--bootstrap-server localhost:9092"
kafka-topics $B --create --topic o0.orders --partitions 3 --replication-factor 1

printf 'order-1:OrderCreated\norder-2:OrderCreated\norder-1:OrderPaid\norder-3:OrderCreated\norder-1:OrderShipped\n' \
  | kafka-console-producer $B --topic o0.orders \
      --property parse.key=true --property key.separator=:

kafka-console-consumer $B --topic o0.orders --group o0.billing --from-beginning \
  --timeout-ms 6000 --property print.partition=true \
  --property print.offset=true --property print.key=true
```

Output thật (Kafka 3.8):

```text
Partition:1	Offset:0	order-1	OrderCreated
Partition:1	Offset:1	order-1	OrderPaid
Partition:1	Offset:2	order-1	OrderShipped
Partition:0	Offset:0	order-2	OrderCreated
Partition:0	Offset:1	order-3	OrderCreated
```

Đọc được ba điều:

- Ba event của `order-1` cùng nằm ở partition 1 và **đúng thứ tự**.
- `order-2`, `order-3` ở partition 0. Partition 2 không có gì: với ít key, phân bố hiếm khi đều.
- Thứ tự in ra **không phải** thứ tự ghi toàn cục (`order-2` được ghi trước `OrderPaid`).

Chạy lại lệnh đọc với `--group o0.analytics` sẽ nhận **đủ 5 event**. Muốn group `o0.billing` đọc lại từ đầu (consumer của group phải đang tắt):

```bash
kafka-consumer-groups $B --group o0.billing --topic o0.orders \
  --reset-offsets --to-earliest --execute
```

Cùng ý đó trong NestJS (chưa chạy, dùng transporter Kafka dựa trên KafkaJS):

```ts
// main.ts
const app = await NestFactory.createMicroservice<MicroserviceOptions>(BillingModule, {
  transport: Transport.KAFKA,
  options: {
    client: { brokers: ['localhost:9092'] },
    consumer: { groupId: 'billing' }, // Nest thêm hậu tố: billing-server
  },
});
await app.listen();

// billing.controller.ts
@Controller()
export class BillingController {
  @EventPattern('orders')
  async onOrderEvent(@Payload() event: unknown, @Ctx() ctx: KafkaContext) {
    console.log(ctx.getPartition(), ctx.getMessage().offset, event);
  }
}
```

> [!warning]
> Gói `kafkajs` mà NestJS dùng đã lâu không phát hành (bản 2.2.4 từ đầu 2023) và không hỗ trợ rebalance protocol mới hay share group. Với service không dùng NestJS transporter, cân nhắc `@confluentinc/kafka-javascript`, có API tương thích kiểu KafkaJS.

## 5. Ba lối tư duy: queue, log, streaming

| Khía cạnh | Queue (RabbitMQ classic/quorum, SQS) | Log (Kafka consumer group) | Streaming (Kafka Streams) |
|---|---|---|---|
| Sau khi xử lý | Ack rồi xoá | Vẫn còn theo retention | Là đầu vào liên tục để biến đổi, tổng hợp |
| Ai giữ tiến độ | Broker, theo từng message | Offset theo group và partition | Offset cộng state store có changelog topic |
| Nhiều bên cùng nhận | Cần fan-out (exchange, SNS → SQS) | Mỗi bên một group | Sinh stream mới từ stream cũ |
| Trọng tâm | "Hãy làm việc này" (command) | "Việc này đã xảy ra" (event) | "Dữ liệu là dòng chảy vô hạn" |
| Ví dụ | Gửi email cho user X | Order #123 đã được tạo | Doanh thu 5 phút gần nhất |

**Share group** (KIP-932, dùng được cho production từ 4.2) đưa lối tư duy queue vào Kafka: nhiều consumer cùng đọc một partition, ack **từng record**, số consumer được phép lớn hơn số partition. Đổi lại không đảm bảo thứ tự xử lý như consumer group. Xem [Rebalancing](../02-core-internals/04-rebalancing.md).

Kafka làm được cả ba. Nhưng nếu hệ thống của bạn **chỉ** cần "giao task cho worker", không cần replay, không cần bên đọc thứ hai, thì bạn đang trả chi phí vận hành Kafka mà không dùng thế mạnh của nó. Xem [Khi nào không nên dùng](03-when-not-to-use-kafka.md).

## 6. Kafka giải quyết bài toán gì

1. **Decoupling theo thời gian và số bên nhận.** Producer không cần biết ai nghe, bao nhiêu người, nhanh hay chậm. Consumer tắt một giờ rồi bật lại vẫn đọc tiếp được.
2. **Một nguồn sự thật cho "điều gì đã xảy ra".** Các service dựa trên cùng một chuỗi event thay vì gọi nhau để suy ra trạng thái.
3. **Xử lý lại.** Logic đổi hoặc có bug thì đọc lại, producer không phải gửi lại.

## 7. Trade-off

| Được | Mất |
|---|---|
| Decoupling, replay | Vận hành phức tạp hơn gọi HTTP hay dùng queue managed |
| Nhiều group đọc độc lập | Producer chỉ biết broker đã nhận, **không** biết consumer đã xử lý xong chưa |
| Thứ tự trong partition | Không có thứ tự toàn topic khi có nhiều partition |
| Throughput cao nhờ batch | Không phù hợp để làm request-response độ trễ cực thấp |
| Lưu lịch sử lâu | Tốn storage. Tiered storage giảm chi phí nhưng thêm thành phần phải vận hành |

## 8. Ngộ nhận thường gặp

| ❌ Ngộ nhận | ✅ Thực tế |
|---|---|
| Kafka là message queue nhanh hơn | Là distributed log. Queue chỉ là một cách dùng (share group) |
| Đọc xong thì message biến mất | Chỉ offset của group tăng, dữ liệu vẫn còn |
| Cả topic có thứ tự | Chỉ trong một partition |
| Dùng Kafka là có exactly-once | Idempotent producer bật mặc định, nhưng exactly-once đầu cuối cần transaction và `read_committed`, và chỉ trong phạm vi Kafka |
| Kafka cần ZooKeeper | Đã gỡ ở 4.0, thay bằng KRaft |
| Consumer group là chi tiết phụ | Nó quyết định cả song song hoá lẫn độc lập giữa các bên |

## 9. Mini scenario

**Đúng chỗ.** `orders` publish `OrderCreated` vào `order-events`. `billing`, `inventory`, `notification` là ba group độc lập. Sáu tháng sau thêm `fraud-detection`: tạo group mới, đọc lại lịch sử trong phạm vi retention để dựng mô hình. Không sửa `orders`.

**Đặt nhầm mindset.** Một team dùng Kafka gửi "lệnh gửi email": một group, xử lý xong là bỏ, không replay. Chạy được, nhưng phải nuôi một cluster cho việc mà SQS hay RabbitMQ làm đơn giản hơn.

**Nhiều tốc độ.** `clickstream-events` nhận hàng triệu event mỗi giờ. `realtime-dashboard` đọc ngay, `daily-etl` chạy một lần mỗi ngày. Không bên nào chờ bên nào, miễn retention dài hơn khoảng trễ lớn nhất của `daily-etl`.

## 10. Câu hỏi phỏng vấn

> [!question]- Kafka là gì?
> Trả lời theo ba lớp. (1) Định vị: nền tảng event streaming phân tán, thường làm xương sống cho kiến trúc event-driven và data pipeline. (2) Bản chất: commit log phân vùng, ghi nối đuôi, đọc theo offset, lưu theo retention. (3) Khác queue ở chỗ nào: đọc không xoá, nhiều group độc lập, replay được. Chỉ nói "message queue để gửi message giữa các service" là thiếu phần cốt lõi.

> [!question]- Vậy Kafka có phải message queue không?
> Dùng như queue được: một consumer group chia partition cho nhau, hoặc từ 4.2 dùng share group để ack từng record. Nhưng gọi nó là queue thì bỏ sót replay và fan-out qua nhiều group, là lý do chính người ta chọn nó.

> [!question]- Kafka có đảm bảo thứ tự không?
> Trong một partition. Muốn các event của cùng một entity có thứ tự thì dùng cùng key. Còn phải xét phía consumer: xử lý song song trong một partition hoặc đẩy sang retry topic cũng làm vỡ thứ tự.

> [!question]- Vì sao Kafka ghi ra đĩa mà vẫn nhanh?
> Ghi tuần tự vào cuối log, tận dụng page cache của OS, gom record thành batch (và nén theo batch), gửi dữ liệu từ page cache ra network bằng zero-copy khi không dùng TLS. Chi tiết ở [Write path](../02-core-internals/01-write-path.md) và [Read path](../02-core-internals/02-read-path.md).

## Tham khảo

- [Kafka Documentation: Introduction](https://kafka.apache.org/documentation/#introduction)
- [Kafka Design](https://kafka.apache.org/documentation/#design)
- [NestJS: Kafka microservices](https://docs.nestjs.com/microservices/kafka)
- [confluent-kafka-javascript](https://github.com/confluentinc/confluent-kafka-javascript)

---

← [Cách dùng pack](00-how-to-use-this-pack.md) | Bài sau: [Khi nào nên dùng](02-when-to-use-kafka.md) →
