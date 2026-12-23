---
title: "Sai lầm phổ biến khi hiểu Kafka"
status: done
---

# Sai lầm phổ biến khi hiểu Kafka

> [!summary] Tóm tắt 30 giây
> Đây là các **hiểu sai** (mental model). Sai lầm ở mức kiến trúc nằm ở [Anti-patterns](../07-patterns-and-anti-patterns/02-anti-patterns.md).

## Mục lục

- [1. Kafka chỉ là queue](#1-kafka-chỉ-là-queue)
- [2. Thứ tự là toàn cục](#2-thứ-tự-là-toàn-cục)
- [3. Partition càng nhiều càng tốt](#3-partition-càng-nhiều-càng-tốt)
- [4. Lag nghĩa là consumer yếu](#4-lag-nghĩa-là-consumer-yếu)
- [5. Idempotent producer hết trùng](#5-idempotent-producer-hết-trùng)
- [6. acks=all là đủ an toàn](#6-acksall-là-đủ-an-toàn)
- [7. Compaction là retention dài hơn](#7-compaction-là-retention-dài-hơn)
- [8. Replication là backup](#8-replication-là-backup)
- [9. Schema Registry cứu mọi breaking change](#9-schema-registry-cứu-mọi-breaking-change)
- [10. Connect thay được mọi tích hợp](#10-connect-thay-được-mọi-tích-hợp)
- [11. Event-driven luôn tốt hơn](#11-event-driven-luôn-tốt-hơn)
- [12. Có DLQ là xong](#12-có-dlq-là-xong)
- [13. Row change là business event](#13-row-change-là-business-event)
- [14. Kiến thức cũ vẫn đúng](#14-kiến-thức-cũ-vẫn-đúng)

## 1. Kafka chỉ là queue

❌ Đọc xong thì message biến mất.
✅ Kafka là **log**: đọc không xoá, mỗi consumer group có offset riêng, dữ liệu mất theo retention. Share group cho ngữ nghĩa giống queue nhưng vẫn trên log.
📎 [Kafka là gì](../00-overview/01-what-is-kafka.md)

## 2. Thứ tự là toàn cục

❌ Message trong topic được xử lý đúng thứ tự gửi.
✅ Thứ tự chỉ trong một partition. `Created` và `Updated` của một entity phải cùng key. Ngay trong một partition, xử lý song song ở consumer hoặc retry topic cũng phá được thứ tự.
📎 [Ordering](../01-foundation/10-ordering-delivery-semantics.md)

## 3. Partition càng nhiều càng tốt

❌ Tạo thật nhiều cho chắc.
✅ Partition tốn file, bộ nhớ, thời gian phục hồi, và không giảm được. Tính từ nhu cầu.
📎 [Partition strategy](../03-design-and-architecture/02-partition-strategy.md)

## 4. Lag nghĩa là consumer yếu

❌ Lag tăng thì thêm consumer.
✅ Phân loại trước: xử lý chậm, downstream chậm, hot partition, message kẹt, rebalance, burst. Consumer nhiều hơn partition thì ngồi không, thêm member còn gây rebalance.
📎 [High consumer lag](../06-troubleshooting/01-high-consumer-lag.md)

## 5. Idempotent producer hết trùng

❌ Bật `enable.idempotence` là hết lo.
✅ Nó chỉ khử trùng do producer retry trong cùng phiên producer. Ứng dụng gửi lại, producer restart, consumer xử lý lại, side effect ngoài vẫn trùng.
📎 [Exactly-once](../02-core-internals/06-exactly-once-idempotence-transactions.md)

## 6. acks=all là đủ an toàn

❌ Đặt `acks=all` là không mất.
✅ Chỉ chờ các replica **đang trong ISR**. ISR còn một mình leader và `min.insync.replicas=1` thì ack vẫn trả. Cần RF 3 và `min.insync.replicas=2`.
📎 [Replication và ISR](../02-core-internals/03-replication-isr-leader-election.md)

## 7. Compaction là retention dài hơn

❌ Bật compaction cho audit log để giữ lâu.
✅ Compaction có thể xoá bản cũ cùng key: mất lịch sử. Audit dùng `delete` với retention dài.
📎 [Retention và compaction](../01-foundation/11-retention-compaction.md)

## 8. Replication là backup

❌ Ba bản sao thì không mất được.
✅ Replication chống hỏng node. Xoá nhầm topic hay ghi sai dữ liệu được chép trung thành ra mọi replica.
📎 [Failures và recovery](../05-operations/05-failures-and-recovery.md)

## 9. Schema Registry cứu mọi breaking change

❌ Compatible nghĩa là an toàn.
✅ Chỉ kiểm tra cấu trúc theo mode đã chọn. Đổi đơn vị, đổi ý nghĩa giá trị vẫn lọt, deploy sai thứ tự vẫn vỡ.
📎 [Schema Registry](../04-ecosystem/02-schema-registry.md)

## 10. Connect thay được mọi tích hợp

❌ Nhét logic vào chuỗi SMT.
✅ Connect cho chép và biến đổi đơn giản. Logic nghiệp vụ cần code có test.
📎 [Kafka Connect](../04-ecosystem/01-kafka-connect.md)

## 11. Event-driven luôn tốt hơn

❌ Mọi giao tiếp qua topic.
✅ Hợp cho decoupling và fan-out. Cần trả lời ngay thì gọi đồng bộ. Đổi lại của async là eventual consistency và khó trace.
📎 [Kafka cho microservices](../03-design-and-architecture/08-kafka-for-microservices.md)

## 12. Có DLQ là xong

❌ Message lỗi có chỗ đi là được.
✅ DLQ không có người xem và cách replay là mất dữ liệu chậm.
📎 [Retry, DLQ](../03-design-and-architecture/07-retry-dlq-idempotency.md)

## 13. Row change là business event

❌ Đưa topic CDC cho đội khác dùng làm hợp đồng.
✅ Đó là chi tiết lưu trữ. Dùng outbox cho event có chủ đích.
📎 [Debezium](../04-ecosystem/05-debezium-cdc.md)

## 14. Kiến thức cũ vẫn đúng

Sơ đồ dưới đây còn gặp trong nhiều tài liệu. Nó mô tả kiến trúc **đã bị bỏ**: cluster phụ thuộc ZooKeeper, consumer cũ còn lưu offset vào đó.

![Kiến trúc cũ với ZooKeeper, không còn đúng từ Kafka 4.0](../attachments/kafka-kien-truc-zookeeper-cu.png)

| Câu nghe cũ | Hiện tại (4.4) |
|---|---|
| "Kafka cần ZooKeeper" | KRaft, ZooKeeper bị xoá từ 4.0 |
| "`linger.ms` mặc định 0" | 5 từ 4.0 |
| "`acks` mặc định 1" | `all` từ 3.0 (Java client) |
| "Rebalance nào cũng dừng cả group" | Chỉ eager. Cooperative và giao thức mới (KIP-848) chỉ chuyển phần cần chuyển |
| "Kafka không làm queue được" | Share group, production-ready từ 4.2 |
| "Consumer chỉ đọc từ leader" | Đọc follower được từ 2.4 nếu cấu hình rack |
| "Đổi phiên bản bằng `inter.broker.protocol.version`" | KRaft dùng `metadata.version` qua `kafka-features` |

---

← [Decision guide](02-decision-guide.md) · [Câu hỏi phỏng vấn](04-interview-style-questions.md) →
