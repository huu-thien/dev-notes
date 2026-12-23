---
title: "02. Core internals"
status: done
---

# 02. Core internals

> [!summary] Tóm tắt 30 giây
> Write path, read path, replication, rebalancing, storage và exactly-once: cơ chế bên trong Kafka.

Chương này mở hộp đen: record đi vào log thế nào, được sao chép ra sao, consumer đọc lại bằng cơ chế gì, partition được chia lại khi nào, dữ liệu nằm trên đĩa thế nào, và "exactly-once" đúng tới đâu. Nội dung theo Apache Kafka 4.4 (KRaft). Lệnh kiểm chứng chạy trên cp-kafka 7.8.7 (nền 3.8). Phần nào chưa chạy được ghi rõ trong bài.

## Thứ tự đọc

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 1 | [Write path](01-write-path.md) | Record đi từ `send()` tới leader log thế nào, `acks` thay đổi gì |
| 2 | [Read path](02-read-path.md) | Fetch, xử lý, commit khác nhau ra sao, lag sinh ra ở đâu |
| 3 | [Replication, ISR, leader election](03-replication-isr-leader-election.md) | ISR là gì, ELR, KRaft chọn leader thế nào |
| 4 | [Rebalancing](04-rebalancing.md) | Classic, KIP-848, static membership, share groups |
| 5 | [Storage](05-storage-segments-indexes.md) | Segment, index, retention, compaction, tiered storage |
| 6 | [Idempotence, transaction, EOS](06-exactly-once-idempotence-transactions.md) | Ba cơ chế khác nhau ở đâu và giới hạn |

Đọc đúng thứ tự: bài 3 dùng khái niệm high watermark của bài 1, bài 4 cần hiểu `poll()` ở bài 2, bài 6 ghép cả write path, read path và replication.

## Đọc gì trước khi

| Tình huống | Bài |
|---|---|
| Điều tra mất dữ liệu | 3, rồi 1 |
| Lag tăng, rebalance liên tục | 2, rồi 4 |
| Đầy đĩa, chỉnh retention | 5 |
| Bị duplicate | 6, rồi 2 |
| Chuẩn bị phỏng vấn | 3 và 6 |

## Điều hướng

- Chương trước: [01. Foundation](../01-foundation/README.md)
- Chương sau: [03. Design and architecture](../03-design-and-architecture/README.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
