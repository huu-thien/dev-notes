---
title: "Kafka 01: Nền tảng"
status: done
---

# 01 — Foundation

> [!summary] Tóm tắt 30 giây
> Topic, partition, offset, producer, consumer, consumer group, delivery semantics và retention: nền để hiểu internals và thiết kế.

Khái niệm bắt buộc trước khi học [internals](../02-core-internals/README.md) hay [thiết kế](../03-design-and-architecture/README.md). Phần lớn sự cố Kafka bắt nguồn từ hiểu sai ở đây: tưởng thứ tự đúng toàn topic, tưởng replication là backup, tưởng exactly-once là mặc định, tưởng commit nghĩa là đã xử lý xong.

Các bài đối chiếu tài liệu Apache Kafka **4.4**. Lệnh được thử trên broker nền Kafka 3.8 (Confluent Platform 7.8), tính năng mới hơn được ghi rõ "từ bản N".

## Thứ tự đọc

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 1 | [Event và Event Streaming](01-events-and-event-streaming.md) | Event khác command ở đâu? |
| 2 | [Topic, Partition, Offset](02-topics-partitions-offsets.md) | Dữ liệu được tổ chức thế nào? |
| 3 | [Broker, Cluster, Replication](03-brokers-clusters-replication.md) | Chịu lỗi bằng cách nào? |
| 4 | [Producer](04-producers.md) | Ghi và chọn partition ra sao? |
| 5 | [Consumer](05-consumers.md) | Vì sao đọc, xử lý, commit là ba việc? |
| 6 | [Consumer group](06-consumer-groups.md) | Scale việc đọc thế nào, giới hạn ở đâu? |
| 7 | [Cấu hình producer](07-producer-configs-and-delivery-behavior.md) | Config nào quyết định mất, trùng, thứ tự? |
| 8 | [Cấu hình consumer và offset](08-consumer-configs-and-offset-management.md) | Commit và đọc từ đâu? |
| 9 | [Rebalancing cơ bản](09-rebalancing-and-group-behavior-basics.md) | Vì sao group bị chia lại? |
| 10 | [Thứ tự và delivery semantics](10-ordering-delivery-semantics.md) | Đảm bảo được gì? |
| 11 | [Retention và Compaction](11-retention-compaction.md) | Dữ liệu sống bao lâu? |

```mermaid
flowchart LR
    A["1-2: event, partition"] --> B["3: replication"]
    A --> C["4-6: producer, consumer, group"]
    C --> D["7-9: cấu hình, rebalance"]
    B --> E["10-11: semantics, lưu trữ"]
    D --> E
```

## Nếu ít thời gian

1. [Topic, Partition, Offset](02-topics-partitions-offsets.md): mọi khái niệm khác dựa trên partition.
2. [Cấu hình producer](07-producer-configs-and-delivery-behavior.md) và [consumer](08-consumer-configs-and-offset-management.md): nơi lý thuyết thành sự cố thật.
3. [Thứ tự và delivery semantics](10-ordering-delivery-semantics.md): tổng hợp lại.

## Bộ cấu hình cần nhớ cho dữ liệu quan trọng

```properties
# Topic
replication.factor=3
min.insync.replicas=2
# Producer
acks=all
enable.idempotence=true
# Consumer
enable.auto.commit=false      # commit sau khi xử lý xong, xử lý idempotent
auto.offset.reset=earliest
```

## Điều hướng

- Trước: [00 — Overview](../00-overview/README.md)
- Sau: [02 — Core internals](../02-core-internals/README.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
