---
title: "Thao tác maintenance an toàn và anti-pattern"
status: done
---

# Thao tác maintenance an toàn và anti-pattern

> [!summary] Tóm tắt 30 giây
> - Tìm **cơ chế** (bloat, statistics, lock, transaction dài) trước, chọn thao tác sau.
> - Thứ tự ít xâm lấn: `ANALYZE` → `VACUUM` → `REINDEX CONCURRENTLY` / `REPACK CONCURRENTLY` → `VACUUM FULL`.
> - DDL nào cũng nên có `lock_timeout`: lệnh đang **chờ** lock mạnh sẽ chặn cả query đến sau.
> - Nhiều vấn đề "maintenance" thật ra là vấn đề thiết kế: retention, transaction boundary, index thừa.

## Mục lục

- [1. Bảng tác động](#1-bảng-tác-động)
- [2. Hàng đợi lock và lock_timeout](#2-hàng-đợi-lock-và-lock_timeout)
- [3. Cây quyết định](#3-cây-quyết-định)
- [4. Runbook từng thao tác](#4-runbook-từng-thao-tác)
- [5. Xoá dữ liệu cũ theo lô](#5-xoá-dữ-liệu-cũ-theo-lô)
- [6. Theo dõi tiến độ](#6-theo-dõi-tiến-độ)
- [7. Anti-pattern](#7-anti-pattern)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bảng tác động

| Thao tác | Lock trên bảng | Chặn đọc / ghi | Trong transaction? | WAL và replica |
|---|---|---|---|---|
| `ANALYZE` | `SHARE UPDATE EXCLUSIVE` | Không / Không | Được | Không đáng kể |
| `VACUUM` | `SHARE UPDATE EXCLUSIVE` (truncate cuối: `ACCESS EXCLUSIVE` ngắn) | Không / Không | Không | Vừa |
| `VACUUM FULL`, `CLUSTER`, `REPACK` | `ACCESS EXCLUSIVE` | Có / Có | `VACUUM FULL` không | Rất nhiều |
| `REPACK (CONCURRENTLY)` (**PG19**) | `SHARE UPDATE EXCLUSIVE`, cuối cùng `ACCESS EXCLUSIVE` ngắn | Chỉ lúc tráo | Không | Nhiều, trải dài |
| `REINDEX` | `SHARE` trên bảng, `ACCESS EXCLUSIVE` trên index | Đọc qua index đó bị chặn / Có | Được | Cỡ index |
| `REINDEX CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE` | Không / Không | Không | Cỡ index, trải dài |
| `CREATE INDEX CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE` | Không / Không | Không | Cỡ index |

Lock mode và bảng tương thích: [row, table và advisory lock](../04-concurrency-and-locking/02-row-table-and-advisory-locks.md).

## 2. Hàng đợi lock và lock_timeout

```mermaid
sequenceDiagram
    participant L as Query dài (SELECT)
    participant D as VACUUM FULL / ALTER TABLE
    participant N as SELECT mới
    L->>L: giữ ACCESS SHARE
    D->>D: xin ACCESS EXCLUSIVE, phải chờ L
    N->>N: xin ACCESS SHARE, xếp sau D
    Note over N: mọi query mới đứng yên dù D chưa chạy
```

```sql
SET lock_timeout = '2s';   -- không lấy được lock thì bỏ cuộc, thử lại sau
VACUUM FULL jobs_demo;
```

PostgreSQL 19 bật `log_lock_waits` mặc định. Ở bản cũ hơn nên tự bật.

## 3. Cây quyết định

```mermaid
flowchart TD
    A["Database chậm dần"] --> B{"Query đang chờ lock?"}
    B -->|"có"| B1["Tìm blocker, không phải maintenance"]
    B -->|"không"| C{"Ước lượng lệch xa thực tế?"}
    C -->|"có"| C1["ANALYZE, statistics target, extended statistics"]
    C -->|"không"| D{"Dead tuple cao và không giảm?"}
    D -->|"có"| E{"Có thứ giữ xmin horizon?"}
    E -->|"có"| E1["Gỡ nó trước"]
    E -->|"không"| E2["Chỉnh ngưỡng và cost của autovacuum"]
    D -->|"không"| F{"pgstattuple xác nhận bloat?"}
    F -->|"index"| F1["REINDEX CONCURRENTLY"]
    F -->|"heap"| F2["REPACK CONCURRENTLY, pg_repack, hoặc VACUUM FULL trong cửa sổ bảo trì"]
    F -->|"không"| G["Xem lại query, index, schema"]
```

| Triệu chứng | Đừng làm ngay | Làm trước |
|---|---|---|
| Bảng "trông to" | `VACUUM FULL` | `pgstattuple_approx` |
| Query dùng index nhưng chậm dần | `REINDEX` | So ước lượng với thực tế, xem `Buffers` |
| "Database chậm" chung chung | Vacuum toàn bộ | `pg_stat_activity` (wait event) |
| Autovacuum chạy mãi | Tắt autovacuum | Tìm xmin horizon |
| Cảnh báo wraparound | Để sau | Xử lý ngay, không `VACUUM FULL` |

## 4. Runbook từng thao tác

**`VACUUM` tay** (sau đợt xoá lớn):

```sql
VACUUM (VERBOSE, ANALYZE) processing_jobs;
VACUUM (PARALLEL 4, VERBOSE) processing_jobs;                 -- index vacuum song song, PG13+
VACUUM (BUFFER_USAGE_LIMIT '2GB') processing_jobs;           -- PG16+, nhanh hơn, tốn cache hơn
```

`VACUUM` tay mặc định **không bị hãm** (`vacuum_cost_delay = 0`), nhanh hơn autovacuum nhưng ăn I/O.

**`REINDEX CONCURRENTLY`**:

```sql
SET lock_timeout = '5s';
REINDEX INDEX CONCURRENTLY idx_orders_user_created;

-- sau khi lỗi hoặc bị huỷ, tìm index hỏng còn sót
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```

**`REPACK` (PostgreSQL 19)**, thay cho `VACUUM FULL` và `CLUSTER` (hai lệnh cũ vẫn còn):

```sql
REPACK (CONCURRENTLY, ANALYZE, VERBOSE) orders;
```

Điều kiện của `CONCURRENTLY`: bảng heap thường (không partitioned, không unlogged, không catalog), có primary key hoặc replica identity theo index, không nằm trong transaction block, còn slot trong `max_repack_replication_slots`. Cần đĩa trống ít nhất bằng bảng cộng index. Tài liệu lưu ý thao tác này **không MVCC-safe**: transaction giữ snapshot từ trước có thể thấy bảng rỗng sau khi tráo.

Trước mọi thao tác nặng trên production:

1. Có số liệu xác nhận cơ chế.
2. Còn đủ đĩa cho bản sao mới và WAL.
3. Không có transaction dài đang mở.
4. Xem replication lag và slot.
5. Đã thử trên bản sao để biết thời gian chạy.
6. Biết cách huỷ: `SELECT pg_cancel_backend(pid);`.

## 5. Xoá dữ liệu cũ theo lô

```sql
WITH doomed AS (
  SELECT id FROM processing_jobs
  WHERE status = 'completed' AND completed_at < now() - interval '90 days'
  ORDER BY id LIMIT 5000
  FOR UPDATE SKIP LOCKED
)
DELETE FROM processing_jobs p USING doomed d WHERE p.id = d.id;
```

Lặp đến khi `DELETE 0`, mỗi vòng là một transaction, nghỉ ngắn giữa các vòng và theo dõi replica lag. Nếu retention là yêu cầu thường xuyên trên bảng lớn, partition theo thời gian để thay `DELETE` bằng `DROP`: [retention và drop partition](../06-partitioning-and-large-tables/04-retention-archival-and-drop-partition-patterns.md).

## 6. Theo dõi tiến độ

| Thao tác | View |
|---|---|
| `VACUUM` | `pg_stat_progress_vacuum` |
| `ANALYZE` | `pg_stat_progress_analyze` |
| `CREATE INDEX`, `REINDEX` | `pg_stat_progress_create_index` |
| `VACUUM FULL`, `CLUSTER` | `pg_stat_progress_cluster` |
| `REPACK` | `pg_stat_progress_repack` (PG19) |

## 7. Anti-pattern

- ❌ `VACUUM FULL` theo phản xạ, hoặc đặt cron hằng đêm. ✅ Autovacuum lo việc định kỳ.
- ❌ Reindex toàn database hằng tuần "cho chắc".
- ❌ Đổ cho autovacuum yếu khi thủ phạm là session `idle in transaction`.
- ❌ Chạy DDL giờ cao điểm không `lock_timeout`.
- ❌ Dùng maintenance thay cho retention: giữ mọi job cũ mãi mãi rồi vacuum nhiều hơn.
- ❌ Chỉ nhìn heap, quên index, TOAST và slot giữ WAL.

## 8. Câu hỏi phỏng vấn

> [!question]- Production chậm dần theo tuần, vacuum hay reindex trước?
> Chưa cái nào. Xem wait event, so ước lượng với thực tế, xem dead tuple và thứ giữ horizon, đo bloat. Rồi chọn thao tác ít xâm lấn nhất khớp với cơ chế.

> [!question]- Vì sao một `ALTER TABLE` chỉ mất 1 ms vẫn có thể gây sự cố?
> Nó cần `ACCESS EXCLUSIVE`. Nếu phải chờ sau một query dài, mọi query mới xếp hàng sau nó. Dùng `lock_timeout` và thử lại.

> [!question]- `VACUUM FULL` và `REPACK CONCURRENTLY` khác gì?
> Cùng viết lại bảng. `VACUUM FULL` khoá suốt. `REPACK CONCURRENTLY` (PG19) chép song song, áp lại thay đổi qua logical decoding, chỉ khoá lúc tráo.

## Tham khảo

- [Explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Progress reporting](https://www.postgresql.org/docs/current/progress-reporting.html)
- [REPACK](https://www.postgresql.org/docs/19/sql-repack.html)

---

⬅️ Trước: [Fillfactor và HOT](04-fillfactor-hot-updates-and-write-patterns.md) · ➡️ Sau: [Khi nào partitioning giúp ích](../06-partitioning-and-large-tables/01-when-partitioning-helps-and-when-it-does-not.md)
