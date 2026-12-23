---
title: "03. Design and Architecture"
status: done
---

# 03. Design and Architecture

> [!summary] Tóm tắt 30 giây
> Biến kiến thức cơ chế (chương 01, 02) thành **quyết định thiết kế**: topic nào, bao nhiêu partition, key gì, schema nào, xử lý lỗi ra sao, và khi nào Kafka là lựa chọn sai.

## Thứ tự đọc

| # | Bài | Câu hỏi nó trả lời |
|---|---|---|
| 1 | [Topic design](01-topic-design.md) | Gộp hay tách topic, đặt tên, ai sở hữu |
| 2 | [Partition strategy](02-partition-strategy.md) | Bao nhiêu partition, tăng sau này thế nào |
| 3 | [Key design](03-key-design.md) | Key gì để có thứ tự mà không lệch tải |
| 4 | [Schema design](04-schema-design-avro-protobuf-json.md) | Avro, Protobuf, JSON và tương thích |
| 5 | [Message size, throughput, latency](05-message-size-throughput-latency.md) | Batch, nén, giới hạn kích thước |
| 6 | [Ordering và scalability](06-ordering-vs-scalability-tradeoffs.md) | Thứ tự cần ở phạm vi nào |
| 7 | [Retry, DLQ, idempotency](07-retry-dlq-idempotency.md) | Lỗi và xử lý trùng |
| 8 | [Kafka cho microservices](08-kafka-for-microservices.md) | Event, command, outbox, saga |
| 9 | [Kafka vs RabbitMQ, SQS, Pulsar](09-kafka-vs-rabbitmq-vs-sqs-pulsar.md) | Chọn công cụ nào |

## Ít thời gian thì đọc gì

1. [Ordering và scalability](06-ordering-vs-scalability-tradeoffs.md): nền cho mọi quyết định partition và key.
2. [Partition strategy](02-partition-strategy.md): hay bị hỏi nhất và khó sửa nhất.
3. [Retry, DLQ, idempotency](07-retry-dlq-idempotency.md): nguồn sự cố dữ liệu phổ biến.

## Checklist trước khi tạo một topic

- [ ] Owner và ý nghĩa event đã ghi lại
- [ ] Phạm vi thứ tự cần giữ, và key tương ứng
- [ ] Số partition có cơ sở (đo throughput và tốc độ consumer)
- [ ] `replication.factor=3`, `min.insync.replicas=2`
- [ ] `cleanup.policy` và retention
- [ ] Schema và chế độ tương thích
- [ ] Đường xử lý lỗi: retry, DLQ, ai theo dõi
- [ ] Consumer idempotent

## Điều hướng

- ← Trước: [02. Core internals](../02-core-internals/README.md)
- → Sau: [04. Ecosystem](../04-ecosystem/README.md)
