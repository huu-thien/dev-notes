---
title: "Decision guide: ra quyết định nhanh"
status: done
---

# Decision guide: ra quyết định nhanh

> [!summary] Tóm tắt 30 giây
> Mỗi mục là một câu hỏi thiết kế hay gặp, kèm bảng điều kiện và khuyến nghị. Lý do chi tiết nằm ở bài được link.

## Mục lục

- [1. Có nên dùng Kafka không](#1-có-nên-dùng-kafka-không)
- [2. Chia topic thế nào](#2-chia-topic-thế-nào)
- [3. Bao nhiêu partition](#3-bao-nhiêu-partition)
- [4. Chọn key](#4-chọn-key)
- [5. Delivery semantics](#5-delivery-semantics)
- [6. Retry và DLQ](#6-retry-và-dlq)
- [7. Schema Registry](#7-schema-registry)
- [8. Connect hay tự code](#8-connect-hay-tự-code)
- [9. Streams, ksqlDB hay consumer](#9-streams-ksqldb-hay-consumer)
- [10. Kafka hay broker khác](#10-kafka-hay-broker-khác)
- [11. Consumer group hay share group](#11-consumer-group-hay-share-group)
- [12. Chẩn đoán lag](#12-chẩn-đoán-lag)

## 1. Có nên dùng Kafka không

```mermaid
flowchart TB
    A{"Cần câu trả lời ngay cho request?"} -->|"Có"| RPC["HTTP hoặc gRPC"]
    A -->|"Không"| B{"Nhiều consumer độc lập, cần replay, hoặc throughput cao?"}
    B -->|"Không"| Q["Queue đơn giản hoặc job table"]
    B -->|"Có"| K["Kafka"]
```

| Tín hiệu | Khuyến nghị |
|---|---|
| Fan-out cho nhiều đội | Kafka |
| Task queue, làm xong là bỏ | RabbitMQ, SQS, hoặc hàng đợi trên Redis/database |
| Đồng bộ state, chấp nhận trễ vài giây | Kafka |
| Xác thực thanh toán trong request | Không phải việc của Kafka |

[Khi nào dùng](../00-overview/02-when-to-use-kafka.md) · [Khi nào không](../00-overview/03-when-not-to-use-kafka.md)

## 2. Chia topic thế nào

| Tình huống | Khuyến nghị |
|---|---|
| Nhiều loại event cùng entity, cần thứ tự với nhau | Một topic |
| Khác domain, khác owner, khác retention | Tách |
| Topic riêng cho mỗi consumer | Không |
| Một topic `events` cho mọi thứ | Không |

[Topic design](../03-design-and-architecture/01-topic-design.md)

## 3. Bao nhiêu partition

Tính hai số rồi lấy số lớn hơn, cộng biên:

1. `throughput đích / throughput đo được mỗi partition`
2. `tốc độ message đến × thời gian xử lý một message` (số consumer tuần tự tối thiểu)

Ví dụ: 500 msg/s, mỗi message 50 ms, cần ít nhất 25. Chọn 30 đến 36.

| Tình huống | Khuyến nghị |
|---|---|
| Chưa có số liệu | Vài partition đến 12, đo rồi tăng |
| Có key cần thứ tự | Chọn dư ngay từ đầu vì tăng sau làm đổi ánh xạ key |
| "Thêm cho chắc" | Không, tốn tài nguyên và không giảm được |

[Partition strategy](../03-design-and-architecture/02-partition-strategy.md)

## 4. Chọn key

| Nhu cầu | Key |
|---|---|
| Thứ tự theo entity | ID entity |
| Không cần thứ tự | Không đặt key (sticky partitioning) |
| Ít giá trị khác nhau, hoặc một tenant quá lớn | Composite key, chấp nhận thứ tự hẹp hơn |
| Compacted topic | Bắt buộc có key, key là định danh của trạng thái |

[Key design](../03-design-and-architecture/03-key-design.md)

## 5. Delivery semantics

| Yêu cầu | Chọn |
|---|---|
| Mất vài record không sao | At-most-once hoặc `acks=1` |
| Không được mất (thường gặp) | At-least-once + idempotent consumer |
| Đọc Kafka, xử lý, ghi Kafka, không được trùng | Transaction hoặc `exactly_once_v2` |
| Side effect ra ngoài | Idempotency key, không dựa vào EOS |

Giữ `enable.idempotence=true` cho producer: chi phí thấp. [Ordering và delivery](../01-foundation/10-ordering-delivery-semantics.md)

## 6. Retry và DLQ

| Lỗi | Cần thứ tự theo key | Làm gì |
|---|---|---|
| Tạm thời | Không | Retry topic có backoff, giới hạn |
| Tạm thời | Có | Pause partition, retry tại chỗ, vẫn poll |
| Vĩnh viễn | Không | DLQ ngay |
| Vĩnh viễn | Có | DLQ và giữ lại các event sau của key đó, hoặc dừng và alert |

Không ai theo dõi DLQ thì đừng gọi đó là xử lý lỗi. [Retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md)

## 7. Schema Registry

| Tình huống | Khuyến nghị |
|---|---|
| Nhiều đội consume, schema thay đổi | Cần |
| Một đội, producer và consumer deploy cùng nhau | Schema trong repo và test có thể đủ |
| JSON tự do không version | Rủi ro cao |

[Schema Registry](../04-ecosystem/02-schema-registry.md)

## 8. Connect hay tự code

| Tình huống | Khuyến nghị |
|---|---|
| Nguồn, đích phổ biến, biến đổi nhẹ | Connect |
| Bắt thay đổi database | Debezium |
| Logic nghiệp vụ, gọi API | Consumer riêng |

[Kafka Connect](../04-ecosystem/01-kafka-connect.md)

## 9. Streams, ksqlDB hay consumer

```mermaid
flowchart TB
    A{"Cần join, aggregate, window?"} -->|"Không"| C["Consumer thường"]
    A -->|"Có"| B{"Đội dùng JVM và cần test chặt?"}
    B -->|"Có"| S["Kafka Streams"]
    B -->|"Không"| Q["ksqlDB hoặc Flink SQL"]
```

[Kafka Streams](../04-ecosystem/03-kafka-streams.md) · [ksqlDB](../04-ecosystem/04-ksqldb.md)

## 10. Kafka hay broker khác

| Nhu cầu | Cân nhắc |
|---|---|
| Routing phong phú, priority, TTL từng message | RabbitMQ |
| Không muốn vận hành gì | SQS hoặc Kafka managed |
| Tách compute và storage, multi-tenancy | Pulsar |
| Log bền, replay, hệ sinh thái streaming | Kafka |

[So sánh chi tiết](../03-design-and-architecture/09-kafka-vs-rabbitmq-vs-sqs-pulsar.md)

## 11. Consumer group hay share group

| Tiêu chí | Consumer group | Share group (4.2+) |
|---|---|---|
| Thứ tự theo partition | Có | Không đảm bảo |
| Số consumer hữu ích | ≤ số partition | Có thể nhiều hơn |
| Ack | Theo offset | Từng record |
| Hợp với | Stream sự kiện, trạng thái | Job độc lập, thời gian xử lý chênh lệch |

Kiểm tra client của bạn đã hỗ trợ share group chưa trước khi chọn.

## 12. Chẩn đoán lag

| Quan sát | Nhiều khả năng | Hướng xử lý |
|---|---|---|
| Đều mọi partition, thời gian xử lý tăng | Consumer hoặc downstream chậm | Tối ưu, batch, scale |
| Đều, thời gian xử lý không đổi | Traffic tăng | Thêm consumer nếu còn partition |
| Một, hai partition | Hot partition hoặc message kẹt | Sửa key, DLQ |
| Đột biến rồi tự giảm | Burst | Chấp nhận nếu trong SLA |
| Kèm rebalance liên tục | Cấu hình hoặc deploy | [Rebalance storm](../06-troubleshooting/05-rebalance-storms.md) |

Thêm consumer mà lag ở một partition không giảm thì đó là hot partition hoặc partition kẹt, không phải thiếu consumer. [High consumer lag](../06-troubleshooting/01-high-consumer-lag.md) · [Hot partitions](../06-troubleshooting/02-hot-partitions.md)

---

← [Cheatsheet](01-cheatsheet.md) · [Sai lầm phổ biến](03-common-mistakes.md) →
