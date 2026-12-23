---
title: "Visibility, vacuum và freeze"
status: done
---

# Visibility, vacuum và freeze

> [!summary] Tóm tắt 30 giây
> - Vacuum dọn dead tuple, cập nhật visibility map và **freeze** tuple cũ.
> - `VACUUM` thường **không trả đĩa** cho OS, chỉ để dùng lại.
> - Dead tuple chỉ dọn được khi **không snapshot nào** trong database còn có thể cần nó.
> - Bỏ quên freeze thì database **ngừng nhận lệnh ghi** để chống wraparound.

## Mục lục

- [1. Dead và "dead nhưng chưa dọn được"](#1-dead-và-dead-nhưng-chưa-dọn-được)
- [2. VACUUM làm gì, không làm gì](#2-vacuum-làm-gì-không-làm-gì)
- [3. Ai giữ horizon](#3-ai-giữ-horizon)
- [4. Autovacuum khi nào chạy](#4-autovacuum-khi-nào-chạy)
- [5. Thay đổi ở bản 17, 18, 19](#5-thay-đổi-ở-bản-17-18-19)
- [6. Freeze và XID wraparound](#6-freeze-và-xid-wraparound)
- [7. Bảng chẩn đoán](#7-bảng-chẩn-đoán)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Dead và "dead nhưng chưa dọn được"

```mermaid
flowchart LR
    L["Sống"] -- "UPDATE/DELETE commit" --> R["Recently dead: còn snapshot có thể cần"]
    R -- "horizon vượt qua" --> D["Dead: dọn được"]
    D -- "VACUUM hoặc prune" --> F["Chỗ trống dùng lại"]
```

**Horizon** là XID cũ nhất mà còn ai đó có thể quan tâm. Tuple bị xoá bởi transaction mới hơn horizon thì vacuum phải để lại.

## 2. VACUUM làm gì, không làm gì

```sql
CREATE TABLE bl(id int PRIMARY KEY, s text, pad text) WITH (autovacuum_enabled = false);
INSERT INTO bl SELECT g, 'queued', repeat('p',100) FROM generate_series(1,100000) g;
SELECT pg_size_pretty(pg_relation_size('bl'));   -- 13 MB

UPDATE bl SET s = 'running';
SELECT pg_size_pretty(pg_relation_size('bl'));   -- 28 MB

CREATE EXTENSION pgstattuple;
SELECT table_len, tuple_count, dead_tuple_count, dead_tuple_percent, free_percent
FROM pgstattuple('bl');
```

```text
 table_len | tuple_count | dead_tuple_count | dead_tuple_percent | free_percent
-----------+-------------+------------------+--------------------+--------------
  29024256 |      100000 |           100000 |              46.86 |         0.43
```

```sql
VACUUM bl;
-- chạy lại pgstattuple:
```

```text
 table_len | tuple_count | dead_tuple_count | dead_tuple_percent | free_percent
-----------+-------------+------------------+--------------------+--------------
  29024256 |      100000 |                0 |                  0 |        48.64
```

File **vẫn 28 MB**, nhưng gần một nửa là chỗ trống. Update lần nữa thì bản mới lấp vào chỗ đó, kích thước giữ nguyên 28 MB. `VACUUM (VERBOSE)` sau lần update này:

```text
pages: 0 removed, 3543 remain, 3543 scanned (100.00% of total)
tuples: 100000 removed, 100000 remain, 0 are dead but not yet removable
removable cutoff: 858, which was 0 XIDs old when operation ended
index scan needed: 1818 pages from table (51.31% of total) had 99974 dead item identifiers removed
```

Chỉ viết lại bảng mới thu nhỏ:

```sql
VACUUM FULL bl;
SELECT pg_size_pretty(pg_relation_size('bl'));   -- 13 MB
```

| Lệnh | Trả đĩa | Khoá | Ghi chú |
|---|---|---|---|
| `VACUUM` | Chỉ page trống **ở cuối** file (truncate) | `SHARE UPDATE EXCLUSIVE`, đọc ghi bình thường. Truncate cần `ACCESS EXCLUSIVE` ngắn | Dùng hằng ngày |
| `VACUUM FULL` | Có | `ACCESS EXCLUSIVE` suốt quá trình | Cần thêm đĩa bằng bảng mới |
| `REPACK` (bản 19) | Có | Như `VACUUM FULL` | Thay `VACUUM FULL` và `CLUSTER` |
| `REPACK ... CONCURRENTLY` (bản 19) | Có | Chỉ khoá mạnh ngắn lúc hoán đổi | Chưa chạy thử trong bài này |

Trước bản 19, muốn thu nhỏ online phải dùng công cụ ngoài như `pg_repack`.

> [!warning] Đừng `VACUUM FULL` theo phản xạ
> Nó chặn cả `SELECT`. Với bảng bận, không gian trống thường được dùng lại, thu nhỏ rồi vài giờ sau lại phình.

## 3. Ai giữ horizon

| Nguồn | Xem ở đâu |
|---|---|
| Transaction đang giữ snapshot hoặc đã có XID | `pg_stat_activity.backend_xmin`, `backend_xid` |
| Prepared transaction bị bỏ quên | `pg_prepared_xacts` |
| Replication slot | `pg_replication_slots.xmin`, `catalog_xmin` |
| Standby bật `hot_standby_feedback` | `pg_stat_replication.backend_xmin` |

Thử nghiệm: một session `REPEATABLE READ` đang mở, session khác update 10 000 row rồi vacuum:

```sql
-- session 2
UPDATE vb SET v = v + 1;
VACUUM (VERBOSE) vb;
```

```text
tuples: 0 removed, 20000 remain, 10000 are dead but not yet removable
removable cutoff: 902, which was 5 XIDs old when operation ended
```

Sau khi session 1 `COMMIT`:

```text
tuples: 10000 removed, 10000 remain, 0 are dead but not yet removable
```

Không phải transaction mở nào cũng cản. Kết quả đo từng trường hợp (session 1 đang `idle in transaction`, session 2 update 1000 row rồi vacuum bảng khác):

| Session 1 | `backend_xid` | `backend_xmin` | Cản vacuum? |
|---|---|---|---|
| `READ COMMITTED`, chỉ `SELECT` | trống | trống | **Không** |
| `READ COMMITTED`, đã `UPDATE` một bảng khác | có | trống | **Có** |
| `REPEATABLE READ`, chỉ `SELECT` | trống | có | **Có** |
| `REPEATABLE READ` ở **database khác** | trống | có | Không |
| Transaction có XID ở database khác | có | trống | Không |

Kết luận:

- Phạm vi ảnh hưởng là **các bảng trong cùng database**, không chỉ bảng transaction đó chạm. Riêng catalog dùng chung và replication slot có phạm vi rộng hơn.
- `READ COMMITTED` idle mà chưa ghi gì thì không giữ snapshot. Nhưng một **câu lệnh** chạy lâu (hoặc cursor đang mở) vẫn giữ snapshot của nó.

```sql
SELECT pid, datname, state, now() - xact_start AS xact_age,
       age(backend_xmin) AS xmin_age, age(backend_xid) AS xid_age,
       left(query, 60) AS query
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL OR backend_xid IS NOT NULL
ORDER BY greatest(age(backend_xmin), age(backend_xid)) DESC NULLS LAST;
```

Xem thêm [long transaction](../04-concurrency-and-locking/04-long-transactions-and-idle-in-transaction.md).

## 4. Autovacuum khi nào chạy

```text
ngưỡng vacuum = autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × reltuples
              = 50 + 0.2 × số row
ngưỡng insert = autovacuum_vacuum_insert_threshold + insert_scale_factor × số row   (bản 13+)
              = 1000 + 0.2 × số row
ngưỡng analyze = 50 + 0.1 × số row
```

| Tham số | Mặc định |
|---|---|
| `autovacuum_naptime` | 60s |
| `autovacuum_max_workers` | 3 |
| `autovacuum_vacuum_cost_delay` | 2ms |
| `vacuum_cost_limit` | 200 (chia cho các worker) |
| `autovacuum_freeze_max_age` | 200 000 000 |

Bảng 10 triệu row phải tích khoảng 2 triệu dead tuple mới được vacuum. Chỉnh theo bảng:

```sql
ALTER TABLE tasks SET (autovacuum_vacuum_scale_factor = 0.02,
                       autovacuum_vacuum_threshold = 1000);
```

Chi tiết tuning ở [chương 05](../05-maintenance-and-bloat/01-autovacuum-vacuum-analyze-freeze.md).

## 5. Thay đổi ở bản 17, 18, 19

Phần này theo release notes, **chưa chạy thử** (môi trường kiểm chứng là 16).

| Bản | Thay đổi |
|---|---|
| 17 | Cấu trúc lưu dead tuple mới, tốn ít bộ nhớ hơn hẳn, bỏ trần ngầm 1 GB của `maintenance_work_mem`. `pg_stat_progress_vacuum` đổi tên vài cột |
| 18 | Vacuum thường **freeze sớm** một phần page all-visible (`vacuum_max_eager_freeze_failure_rate`). Thêm `autovacuum_vacuum_max_threshold` (mặc định 100 triệu) chặn trên ngưỡng với bảng khổng lồ. `autovacuum_max_workers` đổi được không cần restart (trong giới hạn `autovacuum_worker_slots`). Vacuum dùng được asynchronous I/O |
| 19 | Autovacuum dùng được parallel worker (`autovacuum_max_parallel_workers`). Chọn thứ tự bảng theo **điểm ưu tiên**, xem `pg_stat_autovacuum_scores`. Query quét bảng cũng đánh dấu được page all-visible. Cảnh báo wraparound sớm hơn |

## 6. Freeze và XID wraparound

XID chỉ 32 bit. Tuple quá cũ phải được đánh dấu **frozen** (luôn thấy được) trước khi XID của nó bị hiểu nhầm là "tương lai". Từ bản 9.4, freeze là đặt cờ trong header, `xmin` gốc được giữ lại:

```sql
VACUUM (FREEZE) demo_acc;
SELECT lp, t_xmin, (heap_tuple_infomask_flags(t_infomask, t_infomask2)).combined_flags
FROM heap_page_items(get_raw_page('demo_acc', 0)) WHERE lp_flags = 1;
```

```text
 lp | t_xmin |   combined_flags
----+--------+--------------------
  3 |    825 | {HEAP_XMIN_FROZEN}
  4 |    826 | {HEAP_XMIN_FROZEN}
```

| Tuổi XID (`age(datfrozenxid)`) | Chuyện xảy ra |
|---|---|
| > `autovacuum_freeze_max_age` (200 triệu) | Autovacuum chống wraparound chạy, **kể cả khi autovacuum bị tắt** |
| > `vacuum_failsafe_age` (1,6 tỷ) | Failsafe: bỏ qua cost delay và dọn index để freeze nhanh |
| Còn 40 triệu (bản 19: 100 triệu) | Cảnh báo `database "x" must be vacuumed within N transactions` |
| Còn khoảng 3 triệu | Từ chối cấp XID mới: **lệnh ghi lỗi**, lệnh đọc vẫn chạy |

Khắc phục: kết thúc transaction cũ, commit/rollback prepared transaction, xoá slot bỏ rơi, rồi chạy `VACUUM` trên bảng có `relfrozenxid` già nhất. Bản hiện đại không cần vào single-user mode.

```sql
SELECT datname, age(datfrozenxid) AS xid_age, mxid_age(datminmxid) AS mxid_age
FROM pg_database ORDER BY xid_age DESC;

SELECT c.oid::regclass AS table, age(c.relfrozenxid) AS xid_age
FROM pg_class c WHERE c.relkind IN ('r','m','t')
ORDER BY age(c.relfrozenxid) DESC LIMIT 10;
```

## 7. Bảng chẩn đoán

| Triệu chứng | Khả năng | Kiểm tra |
|---|---|---|
| Bảng phình, số row không đổi | Dọn không kịp hoặc bị chặn | `n_dead_tup`, `last_autovacuum`, mục 3 |
| `VACUUM VERBOSE` báo nhiều "not yet removable" | Horizon bị giữ | Bốn nguồn ở mục 3 |
| Index Only Scan có `Heap Fetches` lớn | Visibility map cũ | Vacuum bảng |
| Autovacuum bị huỷ liên tục | Bị DDL hoặc `LOCK TABLE` tranh khoá | Log `canceling autovacuum task` |
| Cảnh báo wraparound | Freeze không theo kịp | `age(relfrozenxid)` |

```sql
SELECT relname, n_live_tup, n_dead_tup, last_vacuum, last_autovacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;
```

## 8. Lỗi thường gặp

❌ Tắt autovacuum "cho nhẹ máy giờ cao điểm".
✅ Cho nó chạy **thường xuyên hơn với khối lượng nhỏ**. Nếu nó chậm, tăng `autovacuum_vacuum_cost_limit`.

❌ Thấy `VACUUM` chạy xong mà file không nhỏ, kết luận vacuum không hoạt động.
✅ Xem `free_percent` hoặc `n_dead_tup`.

❌ Chỉ giám sát dead tuple.
✅ Giám sát cả `age(relfrozenxid)`, multixact age và transaction cũ nhất. Bảng chỉ insert vẫn cần freeze.

❌ Gọi payment gateway giữa `BEGIN` và `COMMIT` sau khi đã ghi.
✅ Gọi ngoài transaction. Đặt `idle_in_transaction_session_timeout`.

## 9. Câu hỏi phỏng vấn

> [!question]- Vacuum dùng để làm gì?
> Tái sử dụng chỗ của dead tuple, cập nhật visibility map và FSM, freeze để chống wraparound. `ANALYZE` là việc khác (statistics), autovacuum làm cả hai.

> [!question]- Autovacuum chạy liên tục mà dead tuple không giảm?
> Có gì đó giữ horizon: transaction cũ, `idle in transaction` đã ghi, prepared transaction, replication slot, standby feedback. Kiểm tra `backend_xmin` và `pg_replication_slots`.

> [!question]- XID wraparound là gì?
> Bộ đếm 32 bit quay vòng. Không freeze thì row cũ sẽ bị coi là tương lai và biến mất. PostgreSQL chặn bằng cách ngừng cấp XID trước khi tới điểm đó.

## Tham khảo

- [Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- [VACUUM](https://www.postgresql.org/docs/current/sql-vacuum.html)
- [Vacuum settings](https://www.postgresql.org/docs/current/runtime-config-vacuum.html)
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)

---

Trước: [MVCC và phiên bản row](02-mvcc-row-versions.md) · Sau: [WAL, checkpoint, crash recovery](04-wal-checkpoints-crash-recovery.md)
