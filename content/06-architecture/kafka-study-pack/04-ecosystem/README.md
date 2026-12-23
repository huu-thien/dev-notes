---
title: "04 — Ecosystem"
status: done
---

# 04 — Ecosystem

> [!summary] Tóm tắt 30 giây
> Các thành phần quanh Kafka: chuyển dữ liệu (Connect, Debezium), giữ hợp đồng dữ liệu (Schema Registry), xử lý luồng (Streams, ksqlDB). Mỗi thành phần là thêm một thứ phải vận hành, chỉ thêm khi nó thay được code bạn thật sự phải viết.

```mermaid
flowchart LR
    DB[("Database")] -->|"Debezium trên Connect"| K["Kafka"]
    K -->|"Sink connector"| OUT[("Search, object storage")]
    K <--> SP["Kafka Streams hoặc ksqlDB"]
    SR["Schema Registry"] -.-> K
```

## Thứ tự đọc

| Bài | Trả lời câu hỏi | Thuộc Apache Kafka |
|---|---|---|
| [01 Kafka Connect](01-kafka-connect.md) | Đưa dữ liệu vào và ra không tự viết code | Có |
| [02 Schema Registry](02-schema-registry.md) | Đổi schema mà không làm vỡ consumer | Không |
| [03 Kafka Streams](03-kafka-streams.md) | Aggregate, join, window có state | Có |
| [04 ksqlDB](04-ksqldb.md) | Xử lý luồng bằng SQL | Không |
| [05 Debezium và CDC](05-debezium-cdc.md) | Bắt thay đổi của database, outbox | Không |

## Chọn nhanh

| Bạn cần | Dùng |
|---|---|
| Chép bảng database sang Kafka, kể cả delete | Debezium |
| Đẩy topic vào Elasticsearch, S3 | Sink connector |
| Chặn thay đổi schema phá vỡ consumer | Schema Registry |
| Tổng theo key, join hai luồng | Streams (JVM), ksqlDB hoặc Flink SQL |
| Gọi API, gửi email theo event | Consumer của bạn, không phải công cụ ở chương này |

Đọc trước: [02 Core internals](../02-core-internals/README.md), [03 Design](../03-design-and-architecture/README.md).

---

← [03 — Design and architecture](../03-design-and-architecture/README.md) · [05 — Operations](../05-operations/README.md) →
