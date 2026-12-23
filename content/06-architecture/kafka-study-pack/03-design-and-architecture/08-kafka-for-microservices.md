---
title: "Kafka cho microservices"
status: done
---

# Kafka cho microservices

> [!summary] Tóm tắt 30 giây
> - Kafka là **event backbone**: service công bố sự thật đã xảy ra, ai quan tâm tự đọc. Lợi ích là decoupling theo **thời gian** và **topology**.
> - **Event** (đã xảy ra) hợp với Kafka. **Command** cần trả lời ngay thì dùng HTTP/gRPC.
> - Ghi DB rồi publish là **dual write**: dùng transactional outbox hoặc CDC.
> - Cái giá: eventual consistency, debug khó hơn, thêm một hệ thống phải vận hành.

## Mục lục

- [1. Kafka đứng ở đâu](#1-kafka-đứng-ở-đâu)
- [2. Được gì, mất gì](#2-được-gì-mất-gì)
- [3. Event và command](#3-event-và-command)
- [4. Dual write và outbox](#4-dual-write-và-outbox)
- [5. Eventual consistency](#5-eventual-consistency)
- [6. Choreography và orchestration](#6-choreography-và-orchestration)
- [7. Audit và replay](#7-audit-và-replay)
- [8. NestJS](#8-nestjs)
- [9. Failure mode](#9-failure-mode)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Tình huống thực tế](#11-tình-huống-thực-tế)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Kafka đứng ở đâu

```mermaid
flowchart LR
    O["Order Service"] -- "OrderPlaced" --> T["orders.order.lifecycle"]
    T --> B["Billing"]
    T --> F["Fulfillment"]
    T --> A["Analytics"]
    T --> N["Notification"]
```

Order Service không biết có bao nhiêu người nghe. Thêm Fraud Detection sau này là thêm một consumer group, producer không đổi. Nhưng nếu Order Service **phải biết** kết quả thanh toán mới đi tiếp được, đó không còn là fan-out mà là request-response.

## 2. Được gì, mất gì

| Được | Mất |
|---|---|
| Thêm consumer không sửa producer | Không còn call stack để lần theo, cần correlation ID và distributed tracing |
| Consumer sập không làm producer sập, bù lại sau | Không có transaction xuyên service |
| Đệm được đỉnh tải | Phải theo dõi lag, độ trễ không cố định |
| Replay trong khoảng retention | Phải quản schema và idempotency |
| | Thêm cluster phải vận hành hoặc trả tiền thuê |

"Consumer sập không sao" chỉ đúng khi nó quay lại **trước khi retention xoá dữ liệu**.

## 3. Event và command

| | Event | Command |
|---|---|---|
| Nghĩa | "Đã xảy ra": `OrderPlaced` | "Hãy làm": `ChargeCustomer` |
| Thì | Quá khứ, không từ chối được | Có thể thất bại, bị từ chối |
| Người nhận | Không biết trước, nhiều | Đúng một bên chịu trách nhiệm |
| Qua Kafka | Tự nhiên | Được nếu chấp nhận bất đồng bộ, có reply topic, correlation ID, timeout |

Command qua Kafka vẫn hợp lý khi việc lâu và không cần kết quả ngay (gửi email hàng loạt, render video). Với hàng đợi công việc không cần thứ tự, [share group](07-retry-dlq-idempotency.md#6-share-group-và-dlq-có-sẵn) (4.2+) khớp hơn consumer group.

❌ Đặt tên command dưới dạng event (`SendEmailRequested`) không biến nó thành event: nếu chỉ một service được phép xử lý và producer chờ nó làm, đó là command.

## 4. Dual write và outbox

```ts
// ❌ hai hệ thống, không có transaction chung
await db.orders.insert(order);
await producer.send({ topic: 'orders.order.lifecycle', messages: [msg] }); // crash ở đây thì mất event
```

Đảo thứ tự thì lại có event cho order không tồn tại. Cách làm đúng:

```mermaid
flowchart LR
    S["Order Service"] -- "1 transaction" --> DB[("orders + outbox")]
    DB --> R["Relay hoặc Debezium"]
    R --> K["Kafka"]
    K --> C["Consumer idempotent"]
```

```ts
// chưa chạy
await db.transaction(async tx => {
  await tx.orders.insert(order);
  await tx.outbox.insert({
    id: randomUUID(),                 // eventId để consumer dedup
    topic: 'orders.order.lifecycle',
    key: order.id,
    payload: JSON.stringify({ type: 'order.placed', orderId: order.id }),
  });
});
```

Relay phải gửi đúng thứ tự theo key, và **có thể gửi trùng** (crash sau khi publish, trước khi đánh dấu), nên consumer vẫn phải idempotent. Xem [Debezium CDC](../04-ecosystem/05-debezium-cdc.md).

## 5. Eventual consistency

Order đã `Placed` nhưng Inventory chưa trừ kho. Trong khoảng đó, API tồn kho trả số cũ.

Bán quá số lượng xảy ra khi service **quyết định dựa trên bản sao dữ liệu** của service khác. Cách xử lý:

- Quyết định ở **một nơi sở hữu** dữ liệu: Inventory giữ hàng bằng update có điều kiện (`WHERE stock >= 1`), rồi phát `StockReserved` hoặc `StockRejected`. Key theo `productId` để xử lý tuần tự từng sản phẩm.
- **Compensating action** khi bước sau thất bại: huỷ order, hoàn tiền.
- UI nói thật: "đang xử lý", không phải "thành công".

Không phải nghiệp vụ nào cũng chịu được độ trễ này. Đánh giá từng luồng.

## 6. Choreography và orchestration

```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant P as Payment
    participant I as Inventory
    O->>P: ChargeCustomer
    P-->>O: PaymentCaptured
    O->>I: ReserveStock
    I-->>O: StockRejected
    O->>P: RefundPayment
```

| | Choreography | Orchestration |
|---|---|---|
| Ai điều khiển | Không ai, mỗi service phản ứng | Một saga orchestrator |
| Hợp khi | 1-2 bước phản ứng độc lập | Nhiều bước, có rollback, cần biết đang ở đâu |
| Rủi ro | Không ai thấy toàn cảnh, event nối event | Orchestrator thành trung tâm phụ thuộc |

Orchestrator cần lưu state của saga, xử lý reply trùng và đặt timeout cho từng bước.

## 7. Audit và replay

Log giữ lại cho phép dựng lại state, thêm consumer đọc lịch sử, điều tra sự cố. Điều kiện:

- Retention đủ dài (mặc định chỉ 7 ngày) hoặc compaction, hoặc tiered storage.
- Schema đọc được dữ liệu cũ.
- Replay **không lặp side effect**: consumer dựng lại state không được gửi lại email.
- Log của Kafka không tự là audit log đạt compliance: cần ACL, giữ dữ liệu, và cách xoá dữ liệu cá nhân.

## 8. NestJS

Hybrid app vừa phục vụ HTTP vừa consume (chưa chạy):

```ts
// main.ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>({
  transport: Transport.KAFKA,
  options: {
    client: { clientId: 'billing', brokers: ['localhost:9092'] },
    consumer: { groupId: 'billing' }, // Nest thêm hậu tố: billing-server
  },
});
await app.startAllMicroservices();
await app.listen(3000);
```

```ts
@EventPattern('orders.order.lifecycle')
async onOrder(@Payload() event: OrderEvent, @Ctx() ctx: KafkaContext) {
  if (event.type !== 'order.placed') return; // bỏ qua type không quan tâm
  const correlationId = ctx.getMessage().headers?.['x-correlation-id']?.toString();
  await this.invoices.createOnce(event, correlationId);
}
```

Lưu ý hậu tố `-server` / `-client` mà Nest thêm vào `groupId` và `clientId`: nó xuất hiện trong ACL và khi bạn tra `kafka-consumer-groups`. Xử lý lỗi: [Retry và DLQ](07-retry-dlq-idempotency.md#5-nestjs).

## 9. Failure mode

| Sự kiện | Nguyên nhân | Hệ quả |
|---|---|---|
| Luồng treo không rõ lý do | Command qua Kafka không có timeout, reply lỗi | Không biết đang chờ gì |
| Bán quá tồn kho | Quyết định trên bản sao cũ | Phải bù trừ |
| Order có trong DB nhưng không ai xử lý | Dual write | Dữ liệu lệch âm thầm |
| Không ai hiểu luồng | Choreography dài không tài liệu | Debug rất lâu |
| Lỗi dây chuyền sau deploy | Đổi contract không kiểm tra | Nhiều service hỏng |
| Vòng lặp event | A nghe B, B nghe A | Traffic tự nhân lên |

## 10. Lỗi thường gặp

❌ **Kafka làm RPC đồng bộ**: HTTP request publish rồi chờ reply topic. Thêm nhiều chặng trễ, phải tự lo timeout và correlation. ✅ Gọi HTTP/gRPC, hoặc trả `202 Accepted` kèm cách tra trạng thái.

❌ **Contract không owner**: ai cũng sửa event. ✅ Một owner mỗi topic, schema có kiểm tra tương thích.

❌ **Publish mọi thay đổi "để sau này cần"**. Tốn lưu trữ, thêm contract phải giữ. ✅ Publish event có ý nghĩa nghiệp vụ và nhu cầu đã xác định.

❌ **Publish nguyên row database** làm API công khai: consumer dính vào schema nội bộ. ✅ Event theo domain, map từ outbox.

❌ **Nhiều service ghi chung topic, mỗi bên hiểu field `status` một kiểu.** ✅ Một producer sở hữu ngữ nghĩa.

❌ **Hai service khác nhau dùng chung `group.id`**: chúng chia nhau partition, mỗi bên chỉ thấy một phần event. ✅ Một group cho mỗi service logic.

## 11. Tình huống thực tế

**Fan-out đúng.** `OrderPlaced` → billing, fulfillment, analytics đọc độc lập; analytics lag vài phút không ảnh hưởng hai bên kia. Sáu tháng sau thêm fraud detection, Order Service không đổi dòng nào.

**Notification.** Order phát `OrderShipped`; Notification tự chọn email, SMS hay push theo preference. Order không biết kênh.

**Lạm dụng choreography.** `UserRegistered` → Email phát `WelcomeEmailSent` → Loyalty nghe rồi phát `PointsGranted` → Analytics nghe. Loyalty có bug, luồng đứt mà không ai biết đến khi khách khiếu nại. Loyalty lẽ ra nghe thẳng `UserRegistered` (việc tặng điểm không phụ thuộc email), hoặc nếu các bước phụ thuộc thật thì dùng orchestrator.

## 12. Câu hỏi phỏng vấn

> [!question]- Khi nào Kafka thay vì REST giữa các service?
> Khi nhiều bên độc lập cần cùng sự kiện, cần chịu được downtime của nhau, đệm tải hoặc replay. Không dùng khi cần câu trả lời ngay để đi tiếp.

> [!question]- Ghi DB và publish event sao cho không lệch?
> Outbox trong cùng transaction rồi relay/CDC publish; consumer idempotent vì có thể trùng. Kafka transaction không bao được database.

> [!question]- Nhược điểm của event-driven?
> Eventual consistency và bù trừ, khó trace, quản trị schema, idempotency, vận hành cluster.

> [!question]- Saga: choreography hay orchestration?
> Ít bước, phản ứng độc lập: choreography. Nhiều bước phụ thuộc có rollback: orchestration.

## Tham khảo

- [Apache Kafka: Design](https://kafka.apache.org/44/design/design/)
- [NestJS: Kafka](https://docs.nestjs.com/microservices/kafka)
- [NestJS: Hybrid application](https://docs.nestjs.com/faq/hybrid-application)
- [Debezium: Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)

---

- ← Trước: [Retry, DLQ, idempotency](07-retry-dlq-idempotency.md)
- → Sau: [Kafka vs RabbitMQ, SQS, Pulsar](09-kafka-vs-rabbitmq-vs-sqs-pulsar.md)
