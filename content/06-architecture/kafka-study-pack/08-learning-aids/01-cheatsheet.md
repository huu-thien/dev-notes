---
title: "Cheatsheet Kafka"
status: done
---

# Cheatsheet Kafka

> [!summary] Tóm tắt 30 giây
> Trang tra cứu, không phải bài học. Số liệu là mặc định của **Apache Kafka 4.4**. Muốn hiểu vì sao thì theo link.

## Mục lục

- [1. Khái niệm lõi](#1-khái-niệm-lõi)
- [2. Producer](#2-producer)
- [3. Consumer](#3-consumer)
- [4. Delivery và ordering](#4-delivery-và-ordering)
- [5. Replication và retention](#5-replication-và-retention)
- [6. Lệnh CLI](#6-lệnh-cli)
- [7. Tín hiệu vận hành](#7-tín-hiệu-vận-hành)
- [8. Ecosystem và schema](#8-ecosystem-và-schema)

## 1. Khái niệm lõi

| Khái niệm | Một câu | Nhớ kỹ |
|---|---|---|
| Topic | Tên logic của một luồng, chia thành partition | Topic không đảm bảo thứ tự |
| Partition | Append-only log, đơn vị song song và thứ tự | Tăng được, không giảm được |
| Offset | Vị trí trong một partition | Chỉ duy nhất trong partition |
| Consumer group | Consumer chia nhau partition | Mỗi partition một consumer trong group |
| Share group | Nhiều consumer cùng lấy record, ack từng cái | Kafka 4.2+, không giữ thứ tự xử lý |
| Leader, follower | Leader nhận ghi, follower chép | Consumer có thể đọc follower gần nếu cấu hình |
| Controller | Quản lý metadata bằng KRaft | ZooKeeper đã bị xoá từ 4.0 |

```mermaid
flowchart LR
    P["Producer"] -->|"hash(key)"| T["Topic: 3 partition"]
    T --> A["Group A: 3 consumer"]
    T --> B["Group B: 1 consumer"]
```

[Topics, partitions, offsets](../01-foundation/02-topics-partitions-offsets.md) · [Consumer groups](../01-foundation/06-consumer-groups.md)

## 2. Producer

| Config | Mặc định | Ghi chú |
|---|---|---|
| `acks` | `all` | `1` hoặc `0` nhanh hơn, có thể mất |
| `enable.idempotence` | `true` | Cần `acks=all`, in-flight ≤ 5 |
| `linger.ms` | `5` (trước 4.0 là `0`) | Tăng để batch lớn hơn |
| `batch.size` | `16384` | Theo từng partition |
| `compression.type` | `none` | `lz4`, `zstd` thường đáng thử |
| `delivery.timeout.ms` | `120000` | Trần tổng cho một lần gửi kể cả retry |
| `buffer.memory`, `max.block.ms` | 32 MB, 60 s | Buffer đầy thì `send` chặn |
| `max.request.size` | `1048576` | So với giới hạn của broker và topic |

Mặc định trên là của Java client. KafkaJS và librdkafka khác ở nhiều giá trị, đặc biệt idempotence.

## 3. Consumer

| Config | Mặc định | Ghi chú |
|---|---|---|
| `group.protocol` | `classic` | `consumer` là giao thức mới (KIP-848, GA từ 4.0) |
| `enable.auto.commit` | `true` | Tắt khi cần kiểm soát thời điểm commit |
| `auto.offset.reset` | `latest` | `earliest`, `none`, hoặc `by_duration:<d>` (4.0+) |
| `max.poll.records` | `500` | Giảm khi mỗi record xử lý lâu |
| `max.poll.interval.ms` | `300000` | Vượt thì bị loại khỏi group |
| `session.timeout.ms` | `45000` | Với `group.protocol=consumer` do broker quyết định |
| `heartbeat.interval.ms` | `3000` | Như trên |
| `partition.assignment.strategy` | Range, CooperativeSticky | Chỉ cho `classic` |
| `isolation.level` | `read_uncommitted` | `read_committed` khi đọc dữ liệu transaction |

## 4. Delivery và ordering

| Semantics | Cách đạt | Rủi ro |
|---|---|---|
| At-most-once | Commit trước khi xử lý | Mất |
| At-least-once | Xử lý xong rồi commit | Trùng |
| Exactly-once | Idempotent producer, transaction, `read_committed` | Chỉ trong Kafka |

- Thứ tự chỉ có **trong một partition**. Cùng key vào cùng partition khi số partition và partitioner không đổi.
- Side effect ra ngoài cần [idempotent consumer](../07-patterns-and-anti-patterns/01-good-patterns.md#2-idempotent-consumer).

## 5. Replication và retention

| Cấu hình production thường dùng | Giá trị |
|---|---|
| Replication factor | 3 (mặc định 1) |
| `min.insync.replicas` | 2 (mặc định 1) |
| `unclean.leader.election.enable` | `false` (mặc định) |

| `cleanup.policy` | Giữ gì | Dùng cho |
|---|---|---|
| `delete` | Theo `retention.ms` (7 ngày), `retention.bytes` | Lịch sử sự kiện |
| `compact` | Ít nhất bản mới nhất mỗi key | Trạng thái, changelog |
| `compact,delete` | Cả hai | Trạng thái có hạn |

Xoá theo cả segment nên dữ liệu có thể sống lâu hơn retention. Replication **không phải backup**.

## 6. Lệnh CLI

Tên trong bản Apache là `bin/kafka-*.sh`. Image Confluent bỏ đuôi `.sh`. Các lệnh dưới đã chạy trên Kafka 3.8.

```bash
B="--bootstrap-server localhost:9092"
kafka-topics $B --create --topic orders --partitions 3 --replication-factor 1
kafka-topics $B --describe --topic orders
kafka-topics $B --describe --under-replicated-partitions
kafka-configs $B --alter --entity-type topics --entity-name orders --add-config retention.ms=86400000
kafka-consumer-groups $B --describe --group billing
kafka-consumer-groups $B --group billing --topic orders --reset-offsets --to-earliest --dry-run
kafka-get-offsets $B --topic orders
kafka-metadata-quorum $B describe --status
```

Thay `--dry-run` bằng `--execute` để reset thật, khi group không còn member.

```bash
kafka-console-producer $B --topic orders --property parse.key=true --property key.separator=:
kafka-console-consumer $B --topic orders --from-beginning \
  --property print.key=true --property print.partition=true --property print.offset=true
```

Từ Kafka 4.2, `--property` của hai lệnh này được thay bằng `--reader-property` (producer) và `--formatter-property` (consumer), `--consumer.config`/`--producer.config` được thay bằng `--command-config` (chưa chạy).

## 7. Tín hiệu vận hành

| Tín hiệu | Gợi ý |
|---|---|
| `UnderReplicatedPartitions` > 0 kéo dài | Broker, đĩa hoặc mạng có vấn đề |
| `UnderMinIsrPartitionCount` > 0 | `acks=all` đang bị từ chối |
| `OfflinePartitionsCount` > 0 | Partition không có leader |
| `ActiveControllerCount` tổng khác 1 | Controller quorum có vấn đề |
| Lag tăng đều mọi partition | Xử lý hoặc downstream chậm, hay traffic tăng |
| Lag tăng ở một, hai partition | Hot partition hoặc một message kẹt |
| Rebalance lặp lại | Poll quá lâu, member vào ra liên tục |
| Trùng sau restart | Thời điểm commit |

Lag là **triệu chứng**. 1000 record có thể là 1 giây hoặc 1 giờ, nên đo thêm độ trễ theo thời gian. [Monitoring](../05-operations/03-monitoring-and-alerting.md) · [Troubleshooting](../06-troubleshooting/README.md)

## 8. Ecosystem và schema

| Công cụ | Dùng cho | Không dùng cho |
|---|---|---|
| [Connect](../04-ecosystem/01-kafka-connect.md) | Chép dữ liệu vào, ra | Business logic |
| [Schema Registry](../04-ecosystem/02-schema-registry.md) | Chặn schema không tương thích | Bắt lỗi ngữ nghĩa |
| [Streams](../04-ecosystem/03-kafka-streams.md) | Join, aggregate (JVM) | Filter đơn giản |
| [ksqlDB](../04-ecosystem/04-ksqldb.md) | Như trên bằng SQL | Logic phức tạp |
| [Debezium](../04-ecosystem/05-debezium-cdc.md) | CDC, outbox | Thay cho event nghiệp vụ |

| Compatibility | Nâng trước |
|---|---|
| `BACKWARD` (mặc định) | Consumer |
| `FORWARD` | Producer |
| `FULL` | Bất kỳ |

Kafka hợp khi: nhiều consumer độc lập, cần replay, throughput cao, luồng bất đồng bộ. Thừa khi: task queue nhỏ, cần phản hồi ngay, một producer một consumer ít tải. Xem [khi nào dùng](../00-overview/02-when-to-use-kafka.md) và [khi nào không](../00-overview/03-when-not-to-use-kafka.md).

## Tham khảo

- [Apache Kafka 4.4 configuration](https://kafka.apache.org/44/configuration/producer-configs/)
- [Basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/)

---

← [Kịch bản kiến trúc](../07-patterns-and-anti-patterns/03-common-architecture-scenarios.md) · [Decision guide](02-decision-guide.md) →
