---
title: "Topic Design: ranh giới, đặt tên và vòng đời"
status: done
---

# Topic Design: ranh giới, đặt tên và vòng đời

> [!summary] Tóm tắt 30 giây
> - Topic là ranh giới của **ordering, schema, retention, quyền truy cập và scaling**, không chỉ là "cái tên chứa message".
> - Thiết kế theo **sự kiện nghiệp vụ của domain**, không theo consumer. Một topic, một team owner, nhiều consumer group.
> - Event cần giữ thứ tự với nhau (vòng đời một order) thì ở **chung một topic, cùng key**.
> - Topic **không đổi tên được** và partition **không giảm được**: quyết định tên và cấu trúc trước khi tạo.

## Mục lục

- [1. Topic là ranh giới của điều gì](#1-topic-là-ranh-giới-của-điều-gì)
- [2. Theo domain hay theo consumer](#2-theo-domain-hay-theo-consumer)
- [3. Gộp hay tách event type](#3-gộp-hay-tách-event-type)
- [4. Đặt tên](#4-đặt-tên)
- [5. Retention và compaction](#5-retention-và-compaction)
- [6. Tạo topic như code](#6-tạo-topic-như-code)
- [7. Ownership và vòng đời](#7-ownership-và-vòng-đời)
- [8. Trade-off và failure mode](#8-trade-off-và-failure-mode)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Topic là ranh giới của điều gì

Mỗi quyết định "gộp hay tách topic" là quyết định cùng lúc về năm ranh giới:

| Ranh giới | Nội dung | Hệ quả khi gộp nhiều loại dữ liệu |
|---|---|---|
| **Ordering** | Thứ tự chỉ có trong một partition của một topic | Muốn hai event có thứ tự với nhau thì chúng phải cùng topic, cùng partition |
| **Schema** | Consumer phải đọc được mọi schema từng xuất hiện trong topic | Consumer phải rẽ nhánh theo loại event |
| **Retention** | Mỗi topic một bộ `cleanup.policy`, `retention.*` | Không thể giữ audit 1 năm và ping 1 giờ trong cùng topic |
| **Access control** | ACL nhỏ nhất là topic, không có ACL theo field hay theo loại event | PII và dữ liệu thường chung topic thì ai đọc được cái này đọc được cái kia |
| **Scaling** | Số partition, throughput, quota đo theo topic và client | Loại event volume lớn quyết định cấu hình cho cả loại volume nhỏ |

```mermaid
flowchart TD
    Q["Hai loại event X và Y"] --> A{"Cần đúng thứ tự giữa X và Y của cùng entity?"}
    A -- "Có" --> S["Chung topic, key = id của entity"]
    A -- "Không" --> B{"Khác retention, ACL, volume hoặc owner?"}
    B -- "Có" --> T["Tách topic"]
    B -- "Không" --> C{"Consumer thường cần cả hai?"}
    C -- "Có" --> S2["Có thể chung topic"]
    C -- "Không" --> T
```

## 2. Theo domain hay theo consumer

**Theo domain (mặc định nên dùng):** topic mô tả một sự thật đã xảy ra, ví dụ `orders.order.lifecycle`. Service sở hữu domain publish **một lần**, mọi bên quan tâm tự đọc bằng consumer group (hoặc share group) riêng. Producer không cần biết ai đang đọc.

**Theo consumer (chỉ là ngoại lệ):** `orders-for-billing`, `orders-for-analytics` chứa cùng nội dung. Producer phải biết từng người nhận, ghi nhiều lần, và hai bản có thể lệch nhau khi một lần ghi thành công, một lần thất bại.

Nếu một consumer thật sự cần dữ liệu khác đi (lọc bớt PII, đổi format, gộp field), hãy để một tiến trình stream processing **dẫn xuất** topic mới từ topic gốc (xem [Kafka Streams](../04-ecosystem/03-kafka-streams.md)). Producer gốc không đổi.

```mermaid
flowchart LR
    O["Order Service"] --> T["orders.order.lifecycle"]
    T --> B["group billing"]
    T --> F["group fulfillment"]
    T --> S["Stream job lọc PII"]
    S --> T2["analytics.orders.anonymized"]
    T2 --> A["group analytics"]
```

## 3. Gộp hay tách event type

**Gộp** khi các event thuộc cùng một entity và thứ tự giữa chúng có ý nghĩa: `OrderCreated`, `OrderPaid`, `OrderCancelled` cùng `orderId`. Nếu tách ba topic, consumer có thể đọc `OrderCancelled` trước `OrderCreated` vì không có thứ tự giữa các topic.

**Tách** khi:

- Không có quan hệ thứ tự (`UserRegistered` và `PaymentFailed`).
- Retention hoặc compaction khác nhau.
- Volume chênh quá lớn: consumer chỉ cần loại hiếm vẫn phải đọc và bỏ qua toàn bộ loại dày. Broker không lọc theo nội dung giúp bạn.
- Mức nhạy cảm khác nhau (PII).

Khi gộp, mỗi message phải tự nói nó là loại gì, thường bằng header và một trường `type`:

```ts
// envelope chung, phần data đổi theo type
type OrderEvent =
  | { type: 'order.created'; orderId: string; total: string }
  | { type: 'order.paid'; orderId: string; paymentId: string }
  | { type: 'order.cancelled'; orderId: string; reason: string };
```

Consumer nên **bỏ qua type không biết** thay vì crash, để producer thêm event mới được mà không phải nâng cấp mọi consumer cùng lúc.

> [!note] Schema Registry và nhiều type trong một topic
> Mặc định Schema Registry của Confluent đặt subject theo topic (`TopicNameStrategy`), tức một topic một dòng tiến hoá schema. Nhiều event type trong một topic cần `TopicRecordNameStrategy` hoặc một schema dạng union/`oneof`. Xem [Schema Registry](../04-ecosystem/02-schema-registry.md).

## 4. Đặt tên

Một quy ước phổ biến:

```text
<domain>.<entity>.<sự kiện hoặc mục đích>[.v<N>]

orders.order.lifecycle
payments.payment.captured.v2
inventory.stock.reserved
```

Tên tốt trả lời được: ai sở hữu, bên trong là gì, phiên bản nào. `.v2` chỉ dùng cho thay đổi **không tương thích**, còn thay đổi tương thích thì evolve schema trên cùng topic.

Ràng buộc kỹ thuật (kiểm chứng trên broker 3.8):

- Chỉ chữ cái ASCII, chữ số, `.`, `_`, `-`; tối đa 249 ký tự. Tên có khoảng trắng bị từ chối với `InvalidTopicException`.
- `.` và `_` **đụng nhau** trong tên metric. Đã có `f3.orders.lifecycle` thì không tạo được `f3_orders_lifecycle`:

```text
InvalidTopicException: Topic 'f3_orders_lifecycle' collides with existing topic: f3.orders.lifecycle
```

❌ Tránh: tên chứa consumer (`orders-for-billing`), chứa chi tiết tạm (`orders-temp-migration`), hoặc chung chung (`events`, `data`).

## 5. Retention và compaction

| Loại topic | `cleanup.policy` | Dùng cho | Lưu ý |
|---|---|---|---|
| Event log | `delete` | Lịch sử sự kiện, replay | Độ dài theo nhu cầu replay: `retention.ms`, mặc định 7 ngày |
| Latest state / changelog | `compact` | Giá trị mới nhất theo key (profile, cấu hình, CDC) | Message **bắt buộc có key** |
| State có hạn | `compact,delete` | Giá trị mới nhất, nhưng bỏ luôn key cũ quá hạn | Cả hai cơ chế cùng áp dụng |

Ghi message không key vào topic compact bị broker từ chối (đã thử):

```text
InvalidRecordException: Compacted topic cannot accept message without key ...
```

`cleanup.policy` đổi được trên topic đang chạy bằng `kafka-configs --alter`, nhưng **dữ liệu đã bị xoá hoặc compact thì không lấy lại được**. Nếu vừa cần audit đầy đủ vừa cần "trạng thái mới nhất", hãy dùng hai topic.

Cần giữ rất lâu thì xem **tiered storage**: segment cũ chuyển sang object storage, broker chỉ giữ phần mới (`remote.storage.enable=true`, `local.retention.ms`). Kafka không kèm sẵn plugin lưu trữ từ xa, và tính năng **không hỗ trợ topic compact**. Cơ chế: [Retention và compaction](../01-foundation/11-retention-compaction.md), [Storage](../02-core-internals/05-storage-segments-indexes.md).

## 6. Tạo topic như code

`auto.create.topics.enable` mặc định là `true`: gõ sai tên topic là có một topic mới với cấu hình mặc định (replication factor mặc định là 1). Production nên tắt và tạo topic tường minh, qua IaC hoặc một script được review.

```ts
// Ví dụ với @confluentinc/kafka-javascript (API kiểu KafkaJS), chưa chạy
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });
const admin = kafka.admin();
await admin.connect();
await admin.createTopics({
  topics: [{
    topic: 'orders.order.lifecycle',
    numPartitions: 12,
    replicationFactor: 3,
    configEntries: [
      { name: 'min.insync.replicas', value: '2' },
      { name: 'retention.ms', value: String(14 * 24 * 3600 * 1000) },
    ],
  }],
});
await admin.disconnect();
```

## 7. Ownership và vòng đời

- **Một owner** cho mỗi topic: team đó chịu trách nhiệm schema, SLA, thay đổi breaking và việc khai tử.
- **Chỉ owner được ghi.** ACL `WRITE` cho đúng service sở hữu, ACL `READ` cấp theo nhu cầu.
- **Ghi lại contract** ở nơi tra được: ý nghĩa event, key, schema, retention, có đảm bảo gì về thứ tự.
- **Khai tử có quy trình:** đánh dấu deprecated → xem consumer group nào còn đọc (`kafka-consumer-groups --describe --all-groups`) → thông báo → ngừng ghi → chờ hết thời gian ân hạn → xoá. Lưu ý group đã offline lâu có thể không còn hiện vì offset hết hạn (`offsets.retention.minutes`, mặc định 7 ngày).

## 8. Trade-off và failure mode

| Lựa chọn | Được | Mất |
|---|---|---|
| Một topic domain, nhiều group | Producer không biết consumer, thêm consumer miễn phí | Consumer tự lọc phần mình cần |
| Gộp nhiều type theo entity | Giữ thứ tự vòng đời | Schema phức tạp hơn, consumer rẽ nhánh |
| Tách PII ra topic riêng | ACL, retention riêng, dễ audit | Consumer cần dữ liệu đầy đủ phải join |
| Nhiều topic nhỏ | Ranh giới rõ | Tổng số partition tăng, nhiều thứ phải quản |

| Failure mode | Nguyên nhân thiết kế | Hệ quả |
|---|---|---|
| Không ai dám sửa schema | Không rõ owner, không rõ ai đọc | Mọc topic "v2 ngầm", bảo trì gấp đôi |
| Lag cao dù việc ít | Gộp event không liên quan, volume lệch | Consumer tốn CPU đọc rồi bỏ |
| Mất lịch sử audit | Bật `compact` trên topic cần giữ đủ | Không phục hồi được |
| Lộ dữ liệu nhạy cảm | PII chung topic, ACL rộng | Vi phạm compliance |
| Topic "ma" có 1 partition, RF 1 | Auto-create khi gõ sai tên | Dữ liệu đi lạc, mất khi broker hỏng |

## 9. Lỗi thường gặp

❌ **Topic theo từng consumer.** Hấp dẫn vì mỗi team tự chủ retention và format. Nhưng thêm consumer là phải sửa producer, và dữ liệu nhân bản. ✅ Một topic domain, nhiều group; cần biến thể thì dẫn xuất bằng stream processing.

❌ **Một topic `events` cho cả hệ thống.** Nhanh lúc khởi đầu, sau đó không đặt được ACL, retention, partition riêng, và ai cũng phải parse mọi thứ. ✅ Tách theo domain/entity từ đầu.

❌ **Topic explosion**, ví dụ một topic cho mỗi khách hàng. Metadata phình, ACL khó kiểm. ✅ Đưa `tenantId` vào key hoặc value; chỉ tách topic cho số ít tenant cần cách ly thật.

❌ **Tận dụng topic có sẵn để khỏi xin topic mới.** ✅ Làm cho việc tạo topic rẻ (tự động hoá, template) thay vì trộn dữ liệu.

## 10. Tình huống thực tế

**Vòng đời order.** `orders.order.lifecycle`, 12 partition, key `orderId`, chứa `OrderCreated`, `OrderPaid`, `OrderShipped`, `OrderCancelled`. Billing, fulfillment, analytics là ba consumer group. Team notification vào sau chỉ cần một group mới.

**Trộn audit với snapshot.** Team CDC đẩy cả lịch sử thay đổi và trạng thái mới nhất vào `customers.profile.changes` rồi bật `compact` để tiết kiệm disk. Ba tháng sau compliance cần lịch sử của một khách hàng: phần lớn đã bị compaction xoá. Đúng ra là hai topic: `...changes` (`delete`, giữ lâu) và `...latest` (`compact`).

**Topic theo consumer.** `stock-for-web`, `stock-for-mobile`, `stock-for-warehouse`. Thêm kênh marketplace phải sửa producer để ghi lần thứ tư. Gộp về `inventory.stock.updated`.

## 11. Câu hỏi phỏng vấn

> [!question]- Bạn quyết định có bao nhiêu topic cho một hệ thống mới thế nào?
> Đi từ domain event: ai sở hữu, entity nào cần giữ thứ tự (gộp các event của entity đó), nhóm dữ liệu nào khác retention, ACL, volume (tách). Số topic là kết quả, không phải con số chọn trước.

> [!question]- Vì sao không tạo topic riêng cho mỗi consumer?
> Producer phải biết người nhận (mất decoupling), ghi trùng, các bản có thể lệch, số topic tăng theo số consumer. Consumer cần biến thể thì dẫn xuất topic bằng stream processing.

> [!question]- Ba loại event của cùng một order nên ở một hay ba topic?
> Một, key là `orderId`. Kafka không đảm bảo thứ tự giữa các topic, kể cả cùng key.

> [!question]- Đã lỡ đặt tên topic sai thì sao?
> Không đổi tên được. Tạo topic mới, ghi vào topic mới, cho consumer đọc hết topic cũ rồi chuyển, sau đó xoá topic cũ.

## Tham khảo

- [Apache Kafka: Topic configs](https://kafka.apache.org/44/configuration/topic-configs/)
- [Apache Kafka: Design (log compaction)](https://kafka.apache.org/44/design/design/)
- [Apache Kafka: Tiered storage](https://kafka.apache.org/44/operations/tiered-storage/)
- [Confluent: Schema evolution and compatibility](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)

---

- ← Trước: [Exactly-once, idempotence và transactions](../02-core-internals/06-exactly-once-idempotence-transactions.md)
- → Sau: [Partition strategy](02-partition-strategy.md)
