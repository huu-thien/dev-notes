---
title: "Kafka Study Pack"
status: done
---

# Kafka Study Pack

> [!summary] Tóm tắt 30 giây
> - Bộ tài liệu Kafka bằng tiếng Việt để **thiết kế, vận hành và gỡ lỗi**, không phải để ôn chứng chỉ.
> - Viết theo **Apache Kafka 4.4** (KRaft, không còn ZooKeeper), tra cứu ngày 23/12/2026.
> - Lệnh CLI được thử chủ yếu trên Kafka 3.8. Tính năng mới hơn được ghi "từ bản N".

![Kafka nằm giữa ứng dụng và các hệ dữ liệu](attachments/kafka-ecosystem.png)

Hình minh hoạ vai trò của Kafka: phía trên là các ứng dụng ghi và đọc, phía dưới là các hệ thống được nối vào qua [Kafka Connect](04-ecosystem/01-kafka-connect.md).

## Kafka trong một phút

```mermaid
flowchart LR
    P1["Order service"] --> T
    P2["CDC từ database"] --> T
    subgraph C["Kafka cluster"]
        T["Topic chia partition, mỗi partition có nhiều replica"]
    end
    T --> G1["Group billing"]
    T --> G2["Group search"]
    T --> G3["Stream processing"]
```

Producer ghi vào **topic**. Topic chia thành **partition** (append-only log, có thứ tự bên trong). Mỗi **consumer group** đọc độc lập và tự giữ **offset**. Dữ liệu được giữ theo retention, không mất khi đã đọc.

Kafka được xây tại LinkedIn, sau đó trở thành dự án của Apache Software Foundation. Các nhóm việc hay gặp: gom log tập trung, xử lý luồng (stream processing), phân tích gần thời gian thực, đồng bộ dữ liệu (CDC), giao tiếp giữa service và event sourcing (có giới hạn, xem [khi nào dùng](00-overview/02-when-to-use-kafka.md)).

## Đối tượng

- Backend hoặc platform engineer đã biết messaging cơ bản.
- Người thiết kế hệ thống dùng Kafka, hoặc phải vận hành và xử lý sự cố.

Ví dụ ứng dụng dùng TypeScript và NestJS. Phần chỉ có trên JVM (Kafka Streams) dùng Java.

## Lộ trình

Đọc theo số. Đừng nhảy vào thiết kế khi chưa nắm foundation và internals.

| # | Chương | Nội dung |
|---|---|---|
| 00 | [Overview](00-overview/00-how-to-use-this-pack.md) | Kafka là gì, khi nào dùng, mental model |
| 01 | [Foundation](01-foundation/README.md) | Topic, partition, producer, consumer, delivery, retention |
| 02 | [Core internals](02-core-internals/README.md) | Write path, read path, replication, rebalance, storage, transaction |
| 03 | [Design và architecture](03-design-and-architecture/README.md) | Topic, partition, key, schema, retry, microservices, so sánh |
| 04 | [Ecosystem](04-ecosystem/README.md) | Connect, Schema Registry, Streams, ksqlDB, Debezium |
| 05 | [Operations](05-operations/README.md) | Capacity, scaling, monitoring, recovery, security, upgrade |
| 06 | [Troubleshooting](06-troubleshooting/README.md) | Lag, hot partition, mất và trùng, rebalance, schema |
| 07 | [Patterns và anti-patterns](07-patterns-and-anti-patterns/README.md) | Pattern tốt, sai lầm kiến trúc, kịch bản |
| 08 | [Learning aids](08-learning-aids/README.md) | Cheatsheet, decision guide, phỏng vấn |
| 99 | [Glossary](99-glossary.md) | Thuật ngữ |

| Mục tiêu | Đường đi |
|---|---|
| Mới bắt đầu | 00 → 01 → 02 |
| Sắp thiết kế | 03 → 07 → [decision guide](08-learning-aids/02-decision-guide.md) |
| Đang có sự cố | [06](06-troubleshooting/README.md) |
| Ôn phỏng vấn | [Cheatsheet](08-learning-aids/01-cheatsheet.md) → [câu hỏi](08-learning-aids/04-interview-style-questions.md) |

## Tài liệu dành cho người viết

[STYLE-GUIDE](STYLE-GUIDE.md) · [GENERATION-PLAN](GENERATION-PLAN.md) · [QUALITY-CHECKLIST](QUALITY-CHECKLIST.md). Ba file này ghi lại quá trình viết bản trước, chưa được cập nhật theo lần viết lại.

## Tham khảo

- [Apache Kafka documentation](https://kafka.apache.org/44/)
- [Downloads và release notes](https://kafka.apache.org/community/downloads/)
- [Upgrade guide](https://kafka.apache.org/44/getting-started/upgrade/)
