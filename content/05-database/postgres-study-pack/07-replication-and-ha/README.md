---
title: "07 — Replication và HA"
status: done
---

# 07 — Replication và HA

> [!summary] Tóm tắt 30 giây
> - Replication là **gửi WAL rồi replay**, không phải đồng bộ tức thời.
> - Bốn mục tiêu khác nhau: **High Availability**, **read scaling**, **disaster recovery**, **backup/PITR**.
> - Câu hỏi backend gặp nhiều nhất: "query này có được đọc từ replica không?"

## Vì sao chủ đề này hay bị hiểu sai

- "Primary gửi WAL cho standby" nhưng không biết độ trễ nằm ở chặng nào (send, write, flush, replay).
- "Có replica là có backup", trong khi `DELETE` nhầm được replay sang mọi node.
- "Đọc replica lúc nào cũng được", trong khi claim job, check-then-act, đọc lại sau ghi sẽ sinh bug.
- "Failover là việc của hạ tầng", trong khi app phải lo retry và idempotency.

## Thứ tự đọc

1. [Streaming replication, WAL shipping và logical replication](01-streaming-replication-and-wal-shipping.md)
2. [Replication lag, slot và backpressure](02-replication-lag-slots-and-backpressure.md)
3. [Read replica: consistency và routing](03-read-replicas-consistency-and-routing.md)
4. [Failover, promotion và đánh đổi của HA](04-failover-promotion-and-ha-trade-offs.md)
5. [Backup, base backup và PITR](05-backup-base-backup-and-point-in-time-recovery.md)

Bài 02 là nền cho bài 03 và 04: lag là gốc của mọi caveat consistency, slot là công cụ và cũng là rủi ro.

Ít thời gian thì đọc bài 03 và 05 trước: routing sai gây bug nghiệp vụ, nhầm replica với backup gây mất dữ liệu vĩnh viễn.

```mermaid
flowchart LR
    W["WAL"] --> Ph["Physical standby"]
    W --> Lo["Logical subscriber"]
    W --> Ar[("WAL archive")]
    Ph --> HA["Failover"]
    Ph --> RR["Read replica"]
    Ar --> PITR["PITR"]
```

## Vấn đề nào dùng gì

| Vấn đề | Replication/HA/PITR có giúp? | Caveat lớn nhất |
|---|---|---|
| Primary chết, cần phục vụ tiếp | ✅ Failover | Async có thể mất giao dịch cuối, app phải retry idempotent |
| Giảm tải đọc | ⚠️ Read replica, một phần | Chỉ cho đọc chấp nhận dữ liệu cũ, không giảm tải ghi |
| Xoá nhầm, migration hỏng | ❌ Replication, ✅ PITR | Phải có WAL archive và đã test restore |
| Đọc lại ngay sau khi ghi | ⚠️ Replica không tự đảm bảo | Đọc primary hoặc chờ LSN |
| Report không cần mới nhất | ✅ Replica | Biết lag để đặt kỳ vọng |
| Worker claim `processing_jobs` | ❌ Không đọc replica | Đọc và claim cùng một statement trên primary |
| Upgrade major ít downtime | ✅ Logical replication | DDL, sequence, large object phải tự lo |

## Phiên bản

Ví dụ được chạy trên PostgreSQL 16.15. Tính năng mới hơn được ghi "PG17+", "PG18+", "PG19" và dựa trên tài liệu chính thức. Tại thời điểm viết (12/2026), major mới nhất là 19, các nhánh còn được hỗ trợ là 15 tới 19 (14 đã EOL).

## Điều hướng

⬅️ Chương trước: [06 — Partitioning và large tables](../06-partitioning-and-large-tables/README.md) · ➡️ Chương sau: [08 — Connection Management](../08-connection-management/README.md)
