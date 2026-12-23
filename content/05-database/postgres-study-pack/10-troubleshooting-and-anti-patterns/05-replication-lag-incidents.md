---
title: "Sự cố replication lag"
status: done
---

# Sự cố replication lag

> [!summary] Tóm tắt 30 giây
> - Lag có bốn chặng: gửi, ghi, flush, **replay**. Chặng nào tăng quyết định nguyên nhân.
> - `replay` tụt khi query trên replica gây conflict, hoặc một tiến trình replay không theo kịp tốc độ ghi.
> - Triệu chứng người dùng: ghi xong đọc lại không thấy. Sửa bằng routing, không chỉ bằng tuning.

## Mục lục

- [1. Đo](#1-đo)
- [2. Khoanh vùng](#2-khoanh-vùng)
- [3. Xử lý](#3-xử-lý)
- [4. Đọc dữ liệu vừa ghi](#4-đọc-dữ-liệu-vừa-ghi)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)

Nền tảng: [lag, slot và backpressure](../07-replication-and-ha/02-replication-lag-slots-and-backpressure.md).

## 1. Đo

Trên primary:

```sql
SELECT application_name, state, sync_state,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), sent_lsn))   AS not_sent,
       pg_size_pretty(pg_wal_lsn_diff(sent_lsn, flush_lsn))              AS in_flight,
       pg_size_pretty(pg_wal_lsn_diff(flush_lsn, replay_lsn))            AS not_replayed,
       write_lag, flush_lag, replay_lag
FROM pg_stat_replication;
```

Trên standby:

```sql
SELECT pg_is_in_recovery(), pg_last_wal_receive_lsn(), pg_last_wal_replay_lsn(),
       now() - pg_last_xact_replay_timestamp() AS since_last_replayed_commit;
```

Giá trị cuối tăng cả khi primary **không có gì để ghi**, đừng alert chỉ dựa vào nó.

## 2. Khoanh vùng

| Chênh ở đâu | Nguyên nhân hay gặp |
|---|---|
| `not_sent` | Primary CPU/đĩa bận, walsender chậm |
| `in_flight` | Network |
| Giữa write và flush | Đĩa standby |
| `not_replayed` | Replay bị query chặn, hoặc replay đơn tiến trình quá tải |
| Không có dòng nào | Standby đã mất kết nối: kiểm tra slot, WAL còn không |

```mermaid
flowchart LR
    P["Primary WAL"] -->|"send"| N["Network"]
    N --> W["write"]
    W --> F["flush"]
    F --> R["replay"]
    Q["Query dài trên standby"] -.->|"conflict"| R
```

Trên standby:

```sql
SELECT * FROM pg_stat_database_conflicts WHERE datname = current_database();
```

## 3. Xử lý

| Nguyên nhân | Cách làm | Đánh đổi |
|---|---|---|
| Query dài chặn replay | Giới hạn `statement_timeout` trên replica, tách replica riêng cho báo cáo | Báo cáo bị huỷ |
| | `max_standby_streaming_delay` thấp | Query bị huỷ sớm |
| | `hot_standby_feedback = on` | Primary có thể bloat |
| Bulk write | Chia lô, giãn nhịp theo lag | Job lâu hơn |
| Đĩa/CPU standby yếu | Cấu hình ngang primary | Chi phí |
| Standby đứng hẳn, slot giữ WAL | `max_slot_wal_keep_size`, dựng lại standby | Mất standby đó |
| Đồng bộ (`synchronous_commit`) và standby chậm | Commit trên primary treo: cần ít nhất 2 ứng viên (`ANY 1 (...)`) | |

## 4. Đọc dữ liệu vừa ghi

- Đọc từ primary trong vài giây sau khi user ghi.
- Ghi lại LSN lúc commit (`pg_current_wal_lsn()`), chỉ đọc replica khi `pg_last_wal_replay_lsn()` đã vượt.
- **PostgreSQL 19**: lệnh `WAIT FOR LSN` trên standby làm việc đó trong SQL.
- Loại replica lag quá ngưỡng khỏi load balancer.

Chi tiết: [read replica và routing](../07-replication-and-ha/03-read-replicas-consistency-and-routing.md).

## 5. Câu hỏi phỏng vấn

> [!question]- Replica lag tăng mỗi đêm, điều tra thế nào?
> Đối chiếu giờ với batch job và báo cáo. Xem chênh nằm ở send, flush hay replay, rồi xem conflict.

> [!question]- Sync replication có loại bỏ stale read không?
> Chỉ khi `synchronous_commit = remote_apply` và đọc đúng standby đồng bộ đó.

## Tham khảo

- [Monitoring replication](https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-REPLICATION-VIEW)
- [Hot standby conflicts](https://www.postgresql.org/docs/current/hot-standby.html#HOT-STANDBY-CONFLICT)

---

⬅️ Trước: [Sự cố vacuum và bloat](04-vacuum-bloat-incidents.md) · ➡️ Sau: [Sự cố connection và PgBouncer](06-pgbouncer-and-connection-issues.md)
