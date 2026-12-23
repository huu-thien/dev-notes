---
title: "Anti-pattern khi dùng Kafka"
status: done
---

# Anti-pattern khi dùng Kafka

> [!summary] Tóm tắt 30 giây
> - Anti-pattern thường là quyết định **hợp lý lúc đầu**, đau khi traffic hoặc số đội tăng.
> - Nhóm thiết kế: topic theo consumer, topic "events", Kafka làm database, ép global ordering.
> - Nhóm xử lý lỗi: retry vô hạn, DLQ bỏ hoang, side effect không idempotent.
> - Nhóm vận hành: over-partition, không có schema governance, để mặc định ở production.

## Mục lục

- [1. Topic per consumer](#1-topic-per-consumer)
- [2. Topic chung chung tên events](#2-topic-chung-chung-tên-events)
- [3. Kafka làm primary database](#3-kafka-làm-primary-database)
- [4. Retry vô hạn](#4-retry-vô-hạn)
- [5. DLQ không có kế hoạch replay](#5-dlq-không-có-kế-hoạch-replay)
- [6. Không có schema governance](#6-không-có-schema-governance)
- [7. Over-partitioning](#7-over-partitioning)
- [8. Ám ảnh global ordering](#8-ám-ảnh-global-ordering)
- [9. Event-driven mọi nơi](#9-event-driven-mọi-nơi)
- [10. Coi row change là business event](#10-coi-row-change-là-business-event)
- [11. Side effect không idempotent](#11-side-effect-không-idempotent)
- [12. Commit trước khi xử lý xong](#12-commit-trước-khi-xử-lý-xong)
- [13. Để mặc định ở production](#13-để-mặc-định-ở-production)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Topic per consumer

❌ Mỗi consumer mới lại có một topic riêng, producer ghi cùng dữ liệu nhiều nơi.

- **Vì sao hay làm:** không sợ ảnh hưởng ai.
- **Đau lúc nào:** có 10 topic gần giống nhau, đổi schema phải sửa mọi chỗ, ghi một phần thất bại làm các bản lệch nhau.
- ✅ **Sửa:** một topic theo sự kiện nghiệp vụ, mỗi consumer một group. Cần biến đổi khác thì derived topic. Xem [topic design](../03-design-and-architecture/01-topic-design.md).

## 2. Topic chung chung tên events

❌ Mọi loại event dồn vào `events`.

- **Vì sao hay làm:** đầu dự án chưa biết có loại gì.
- **Đau lúc nào:** consumer đọc rồi bỏ phần lớn dữ liệu, không đặt được retention hay ACL riêng, dữ liệu nhạy cảm trộn với dữ liệu công khai.
- ✅ **Sửa:** tách theo domain. Nhiều loại event trong một topic chỉ hợp lý khi chúng cùng entity và **cần giữ thứ tự với nhau**.

## 3. Kafka làm primary database

❌ Ứng dụng muốn "tra đơn hàng theo khách, theo ngày" trực tiếp trên topic.

- **Vì sao hay làm:** retention dài, compaction giữ bản mới nhất, có vẻ đủ.
- **Đau lúc nào:** không có index phụ, không query tuỳ ý, không constraint.
- ✅ **Sửa:** Kafka là log sự kiện, materialize sang database, search, warehouse theo từng kiểu truy vấn.

Event sourcing trên Kafka là trường hợp riêng cần cân nhắc kỹ: Kafka không cho đọc riêng stream của một aggregate, cũng không có ghi kèm kiểm tra version (optimistic concurrency).

## 4. Retry vô hạn

❌ Bắt lỗi rồi thử lại mãi.

- **Đau lúc nào:** message hỏng đầu tiên. Partition đứng, lag tăng. Nếu vòng retry dài hơn `max.poll.interval.ms` thì consumer bị loại khỏi group và [rebalance liên tục](../06-troubleshooting/05-rebalance-storms.md).
- ✅ **Sửa:** phân loại lỗi, giới hạn số lần, backoff, DLQ. Cần chờ lâu thì `pause()` partition và tiếp tục poll.

## 5. DLQ không có kế hoạch replay

❌ Có topic `.dlq`, không ai nhìn.

- **Đau lúc nào:** khách hỏi giao dịch đâu, message nằm trong DLQ, hoặc đã hết retention.
- ✅ **Sửa:** alert khi có message mới, chủ sở hữu, retention đủ dài, công cụ replay đã thử, header lưu topic, partition, offset, lỗi.

## 6. Không có schema governance

❌ JSON tự do, ai đổi gì cũng được.

- **Đau lúc nào:** đội thứ hai, thứ ba cùng consume, một lần đổi tên field làm lỗi dây chuyền. Xem [lỗi schema](../06-troubleshooting/06-schema-and-serialization-errors.md).
- ✅ **Sửa:** [Schema Registry](../04-ecosystem/02-schema-registry.md) hoặc tối thiểu schema trong git kèm contract test, mỗi topic có owner.

## 7. Over-partitioning

❌ Mọi topic 200 partition "cho sau này".

- **Đau lúc nào:** cộng dồn hàng chục nghìn partition: nhiều file, nhiều bộ nhớ, phục hồi và failover lâu hơn, producer tốn buffer, batch nhỏ.
- **Giảm lại:** không được, phải tạo topic mới.
- ✅ **Sửa:** tính từ throughput và độ song song cần, chừa biên hợp lý. KRaft nâng trần số partition lên nhiều nhưng không làm partition miễn phí. Xem [scaling](../05-operations/02-scaling.md).

## 8. Ám ảnh global ordering

❌ Một partition cho cả topic "cho chắc".

- **Đau lúc nào:** traffic tăng, chỉ một consumer làm được việc và không scale được.
- ✅ **Sửa:** xác định phạm vi thứ tự thật sự cần, thường là theo entity. Xem [ordering và scalability](../03-design-and-architecture/06-ordering-vs-scalability-tradeoffs.md).

## 9. Event-driven mọi nơi

❌ Kiểm tra tồn kho trước khi xác nhận đơn cũng làm bằng hai topic request và reply.

- **Đau lúc nào:** phải tự làm correlation id, timeout, xử lý trả lời muộn. Khó trace, latency người dùng tăng.
- ✅ **Sửa:** cần câu trả lời ngay thì HTTP hoặc gRPC. Kafka cho sự kiện đã xảy ra và fan-out. Xem [Kafka cho microservices](../03-design-and-architecture/08-kafka-for-microservices.md).

## 10. Coi row change là business event

❌ Service khác subscribe thẳng topic CDC của bảng `orders`.

- **Đau lúc nào:** chủ database đổi cột vì lý do nội bộ, consumer bên ngoài vỡ. `status` đổi có thể do sửa dữ liệu chứ không phải nghiệp vụ.
- ✅ **Sửa:** CDC thô cho đồng bộ nội bộ (cache, search, audit). Ra ngoài ranh giới service thì [outbox](../04-ecosystem/05-debezium-cdc.md).

## 11. Side effect không idempotent

❌ Nhận `PaymentRequested` là gọi cổng thanh toán, không khoá gì.

- **Vì sao hay làm:** tin vào "exactly-once".
- **Đau lúc nào:** crash đúng giữa lúc gọi xong và lúc commit. Hiếm nên test không thấy.
- ✅ **Sửa:** [idempotent consumer](01-good-patterns.md#2-idempotent-consumer), idempotency key cho API ngoài.

## 12. Commit trước khi xử lý xong

❌ Đẩy việc vào hàng đợi nội bộ hoặc không `await`, trong khi client vẫn tự commit.

```ts
eachMessage: async ({ message }) => {
  void this.process(message); // offset được coi là xong dù việc chưa làm
},
```

✅ Chờ xử lý xong:

```ts
eachMessage: async ({ message }) => {
  await this.process(message); // lỗi thì ném ra, offset không được coi là xong
},
```

- **Đau lúc nào:** restart là mất việc đang dở. Lag bằng 0 nên không ai biết.
- Xem [quản lý offset](../01-foundation/08-consumer-configs-and-offset-management.md).

## 13. Để mặc định ở production

| Mặc định | Rủi ro | Nên đặt |
|---|---|---|
| `default.replication.factor=1` | Hỏng một broker là mất dữ liệu | 3 |
| `min.insync.replicas=1` | `acks=all` vẫn ghi khi chỉ còn leader | 2 (với RF 3) |
| `auto.create.topics.enable=true` | Gõ sai tên topic là tạo ra topic mới 1 partition | `false`, quản lý topic bằng code |
| `num.partitions=1` | Topic tự tạo không scale được | Khai báo khi tạo |
| `auto.offset.reset=latest` | Group mới hoặc đã hết hạn offset bỏ qua dữ liệu | Chọn có chủ đích |

Đây là mặc định của Apache Kafka 4.4. Dịch vụ managed và bản phân phối khác có thể đặt khác.

## 14. Câu hỏi phỏng vấn

> [!question]- Kể một lần dùng Kafka sai cách.
> Chọn một hai trường hợp, nói vì sao lúc đó trông hợp lý, dấu hiệu lộ ra, và cách chuyển đổi mà không dừng hệ thống.

> [!question]- Kafka làm database chính được không?
> Được cho log sự kiện và trạng thái mới nhất theo key, không được cho truy vấn tuỳ ý và ràng buộc. Materialize sang kho phù hợp.

> [!question]- Đã có topic per consumer, sửa thế nào?
> Lập topic chuẩn, producer ghi vào đó, derived job nuôi các topic cũ, chuyển dần từng consumer, rồi bỏ topic cũ.

## Tham khảo

- [Apache Kafka: Broker configs](https://kafka.apache.org/44/configuration/broker-configs/)
- [Apache Kafka: Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)

---

← [Pattern tốt](01-good-patterns.md) · [Kịch bản kiến trúc](03-common-architecture-scenarios.md) →
