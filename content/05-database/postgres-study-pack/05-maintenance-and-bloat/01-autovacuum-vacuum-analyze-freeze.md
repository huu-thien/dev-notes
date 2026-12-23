---
title: "Autovacuum, VACUUM, ANALYZE và FREEZE"
status: done
---

# Autovacuum, VACUUM, ANALYZE và FREEZE

> [!summary] Tóm tắt 30 giây
> - `UPDATE` và `DELETE` không ghi đè tại chỗ, chúng để lại **dead tuple** (phiên bản dòng cũ).
> - `VACUUM` dọn dead tuple để **tái sử dụng** chỗ trống. `ANALYZE` cập nhật **statistics** cho planner. **Freeze** tránh **XID wraparound**.
> - **Autovacuum** tự chạy các việc trên theo ngưỡng. Bảng lớn thường phải hạ ngưỡng riêng.
> - `VACUUM` thường hầu như **không làm file nhỏ lại**.

## Mục lục

- [1. Ba việc khác nhau](#1-ba-việc-khác-nhau)
- [2. VACUUM làm gì](#2-vacuum-làm-gì)
- [3. Chạy thử: dead tuple và kích thước file](#3-chạy-thử-dead-tuple-và-kích-thước-file)
- [4. ANALYZE](#4-analyze)
- [5. FREEZE và wraparound](#5-freeze-và-wraparound)
- [6. Autovacuum quyết định khi nào chạy](#6-autovacuum-quyết-định-khi-nào-chạy)
- [7. Tốc độ: cost limit và worker](#7-tốc-độ-cost-limit-và-worker)
- [8. Điều gì chặn việc dọn](#8-điều-gì-chặn-việc-dọn)
- [9. Theo dõi](#9-theo-dõi)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Ba việc khác nhau

| Việc | Giải quyết | Không giải quyết |
|---|---|---|
| `VACUUM` | Chỗ của dead tuple dùng lại được, cập nhật **free space map** và **visibility map** | Không cập nhật statistics (trừ khi kèm `ANALYZE`) |
| `ANALYZE` | Planner ước lượng số dòng đúng | Không dọn gì |
| **Freeze** (một phần của `VACUUM`) | Tuple cũ không bị "lạc" khi XID quay vòng | Không liên quan tới dung lượng |
| `VACUUM FULL` / `REPACK` | Viết lại bảng, trả đĩa cho hệ điều hành | Không phải việc định kỳ |

```mermaid
flowchart LR
    U["UPDATE / DELETE"] --> D["Dead tuple"]
    D -->|"VACUUM"| R["Chỗ trống tái sử dụng"]
    I["Thay đổi dữ liệu"] -->|"ANALYZE"| S["pg_statistic"]
    O["Tuple rất cũ"] -->|"freeze"| F["An toàn trước wraparound"]
```

Cơ chế MVCC sinh ra dead tuple: [MVCC và phiên bản dòng](../01-storage-and-mvcc/02-mvcc-row-versions.md).

## 2. VACUUM làm gì

Một lượt `VACUUM` thường gồm các pha (xem được trong `pg_stat_progress_vacuum`):

1. **Scan heap**: bỏ qua page đã all-visible theo visibility map, gom địa chỉ dead tuple vào bộ nhớ (`maintenance_work_mem` hoặc `autovacuum_work_mem`). PostgreSQL 17 thay cấu trúc lưu danh sách này bằng TID store, tốn ít bộ nhớ hơn nhiều và không còn trần 1 GB.
2. **Vacuum index**: xoá entry trỏ tới dead tuple trong **từng** index. Bảng càng nhiều index thì pha này càng tốn.
3. **Vacuum heap**: đánh dấu chỗ trống dùng lại được.
4. **Cleanup**, và có thể **truncate** phần page rỗng ở cuối file (cần lấy lock `ACCESS EXCLUSIVE` trong chốc lát, tắt bằng `vacuum_truncate`).

`VACUUM` thường lấy lock `SHARE UPDATE EXCLUSIVE`: `SELECT`, `INSERT`, `UPDATE`, `DELETE` vẫn chạy, còn DDL như `ALTER TABLE` phải chờ.

## 3. Chạy thử: dead tuple và kích thước file

```sql
CREATE EXTENSION IF NOT EXISTS pgstattuple;

CREATE TABLE jobs_demo (id int PRIMARY KEY, status text NOT NULL, payload text)
  WITH (autovacuum_enabled = off);   -- tắt để tự quan sát, KHÔNG làm vậy trên production
INSERT INTO jobs_demo SELECT g, 'queued', repeat('x', 100) FROM generate_series(1, 100000) g;
VACUUM ANALYZE jobs_demo;

UPDATE jobs_demo SET status = 'done';
SELECT pg_size_pretty(pg_relation_size('jobs_demo'))      AS heap,
       pg_size_pretty(pg_relation_size('jobs_demo_pkey')) AS pkey;
SELECT tuple_count, dead_tuple_count, dead_tuple_percent, free_percent
FROM pgstattuple('jobs_demo');
```

Kết quả trên PostgreSQL 16.15 (heap ban đầu 13 MB, index 2208 kB):

```text
 heap  |  pkey
 27 MB | 4408 kB
 tuple_count | dead_tuple_count | dead_tuple_percent | free_percent
      100000 |           100000 |              48.13 |         0.56
```

Update toàn bảng làm heap và index **gấp đôi**. Giờ vacuum:

```sql
VACUUM (VERBOSE) jobs_demo;
```

```text
tuples: 100000 removed, 100000 remain, 0 are dead but not yet removable
index scan needed: 1725 pages from table (50.01% of total) had 100000 dead item identifiers removed
```

```text
 heap vẫn 27 MB
 tuple_count | dead_tuple_count | dead_tuple_percent | free_percent
      100000 |                0 |                  0 |        50.08
```

Dead tuple đã biến thành **free space** (50%), nhưng file vẫn 27 MB. Update thêm 50.000 dòng nữa thì heap **vẫn 27 MB**: chỗ trống được dùng lại. Chỉ khi viết lại bảng thì file mới co:

```sql
VACUUM FULL jobs_demo;   -- heap trở lại 13 MB, index 2208 kB
```

> [!warning]
> `VACUUM FULL` giữ lock `ACCESS EXCLUSIVE` suốt thời gian chạy, chặn cả `SELECT`. Xem [thao tác maintenance an toàn](05-safe-maintenance-operations-and-anti-patterns.md).

## 4. ANALYZE

`ANALYZE` lấy **mẫu** ngẫu nhiên (khoảng `300 × default_statistics_target` dòng, mặc định target là 100) rồi ghi vào `pg_statistic`: tỷ lệ NULL, `n_distinct`, giá trị phổ biến (MCV), histogram, correlation. Planner chỉ biết những con số này. Chi tiết: [statistics freshness](03-statistics-freshness-and-planner-health.md).

Lưu ý: autovacuum **không** tự `ANALYZE` bảng cha của partitioned table và không thấy temporary table. Phải chạy tay.

PostgreSQL 18 giữ lại statistics của planner qua `pg_upgrade` (trừ extended statistics), đỡ cửa sổ "plan xấu" ngay sau nâng cấp.

## 5. FREEZE và wraparound

XID là số 32 bit, được so sánh theo vòng tròn: khoảng 2 tỷ XID ở "quá khứ", 2 tỷ ở "tương lai". Một dòng đủ cũ phải được đánh dấu **frozen** (từ PostgreSQL 9.4 là một bit trong header tuple, `xmin` gốc vẫn giữ) để luôn được coi là quá khứ.

| Tham số | Mặc định | Ý nghĩa |
|---|---|---|
| `vacuum_freeze_min_age` | 50 triệu | Tuple cũ hơn mức này được freeze khi vacuum đụng tới |
| `vacuum_freeze_table_age` | 150 triệu | Bảng cũ hơn mức này thì vacuum quét **aggressive** |
| `autovacuum_freeze_max_age` | 200 triệu | Ép chạy **anti-wraparound vacuum**, kể cả khi autovacuum đã tắt |
| `vacuum_failsafe_age` | 1,6 tỷ | **Failsafe**: bỏ cost delay và bỏ vacuum index để freeze nhanh nhất |

MultiXact ID (dùng cho row lock chung, ví dụ từ `FOR SHARE` hay foreign key) có bộ tham số riêng.

```sql
SELECT relname, age(relfrozenxid) AS xid_age
FROM pg_class WHERE relkind IN ('r','m','t')
ORDER BY 2 DESC LIMIT 5;

SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY 2 DESC;
```

Khi còn rất ít XID, server ghi cảnh báo (từ PostgreSQL 19 bắt đầu khi còn dưới 100 triệu, trước đó là 40 triệu). Khi còn khoảng 3 triệu, server **từ chối cấp XID mới**: mọi lệnh ghi lỗi, chỉ đọc được. Cách xử lý hiện hành là xử lý thứ đang chặn (transaction cũ, prepared transaction, replication slot) rồi chạy `VACUUM` bình thường trên bảng cũ nhất. Không cần vào single-user mode như lời khuyên cũ, và **không** dùng `VACUUM FULL` (tốn thêm XID).

> [!tip] PostgreSQL 18: eager freezing
> Vacuum thường có thể freeze sớm một phần page đã all-visible (`vacuum_max_eager_freeze_failure_rate`, mặc định 0.03), giảm khối lượng dồn lại cho lượt aggressive.

## 6. Autovacuum quyết định khi nào chạy

Với mỗi bảng, cứ mỗi `autovacuum_naptime` (1 phút) launcher kiểm tra:

```text
ngưỡng vacuum  = min( autovacuum_vacuum_max_threshold,                -- từ PG18, mặc định 100 triệu
                      autovacuum_vacuum_threshold (50)
                    + autovacuum_vacuum_scale_factor (0.2) × reltuples )
ngưỡng insert  = autovacuum_vacuum_insert_threshold (1000)
               + autovacuum_vacuum_insert_scale_factor (0.2) × reltuples   -- PG18 chỉ tính phần chưa frozen
ngưỡng analyze = autovacuum_analyze_threshold (50)
               + autovacuum_analyze_scale_factor (0.1) × reltuples
```

| Số dòng | Dead tuple cần để vacuum (mặc định) |
|---:|---:|
| 1.000 | 250 |
| 1 triệu | 200.050 |
| 1 tỷ | 100 triệu từ PG18 (PG17 trở về trước: 200 triệu) |

**Ngưỡng theo insert** tồn tại từ PostgreSQL 13, để bảng chỉ `INSERT` vẫn được vacuum (cập nhật visibility map cho index-only scan, freeze dần).

Chỉnh riêng cho bảng nóng:

```sql
ALTER TABLE processing_jobs SET (
  autovacuum_vacuum_scale_factor  = 0.02,
  autovacuum_analyze_scale_factor = 0.01
);
```

## 7. Tốc độ: cost limit và worker

Autovacuum tự **hãm** để không chiếm hết I/O: cộng điểm cho mỗi page đọc hoặc làm bẩn, đủ `vacuum_cost_limit` (200) thì ngủ `autovacuum_vacuum_cost_delay` (2 ms).

- Limit được **chia chung** cho các worker đang chạy. Tăng `autovacuum_max_workers` (mặc định 3) mà không tăng limit thì mỗi worker chậm đi.
- Muốn vacuum theo kịp: tăng `autovacuum_vacuum_cost_limit` (ví dụ 1000-3000 trên SSD, đo rồi chỉnh).
- PostgreSQL 18: `autovacuum_worker_slots` (đặt lúc khởi động) cho phép đổi `autovacuum_max_workers` không cần restart.
- PostgreSQL 19: autovacuum có thể vacuum index song song (`autovacuum_max_parallel_workers`, mặc định 0 là tắt), ưu tiên bảng theo điểm số (xem `pg_stat_autovacuum_scores`).

## 8. Điều gì chặn việc dọn

`VACUUM` chỉ xoá tuple đã chết đối với **mọi** snapshot. Mốc này gọi là **removable cutoff** (xmin horizon). Bốn thứ kéo lùi nó:

| Thủ phạm | Tìm ở đâu | Cách gỡ |
|---|---|---|
| Transaction chạy lâu hoặc `idle in transaction` | `pg_stat_activity.backend_xmin`, `xact_start` | Kết thúc, đặt `idle_in_transaction_session_timeout`, `transaction_timeout` (PG17+) |
| Replication slot không được tiêu thụ | `pg_replication_slots.xmin`, `catalog_xmin` | Sửa consumer hoặc xoá slot |
| Standby bật `hot_standby_feedback` chạy query dài | `pg_stat_replication.backend_xmin` | Giới hạn query trên standby |
| Prepared transaction bị bỏ quên | `pg_prepared_xacts` | `COMMIT PREPARED` / `ROLLBACK PREPARED` |

Dấu hiệu trong `VACUUM VERBOSE`: `... are dead but not yet removable` lớn hơn 0.

## 9. Theo dõi

```sql
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze,
       autovacuum_count, n_mod_since_analyze, n_ins_since_vacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;

SELECT * FROM pg_stat_progress_vacuum;
```

PostgreSQL 18 thêm `total_vacuum_time`, `total_autovacuum_time`, `total_analyze_time` vào view này. Bật `log_autovacuum_min_duration` (mặc định 10 phút từ PG15) thấp hơn để thấy mỗi lượt làm gì.

## 10. Lỗi thường gặp

- ❌ Tắt autovacuum để "giảm I/O". ✅ Giữ bật, chỉnh ngưỡng và cost limit. Tắt thì bloat tăng và anti-wraparound vẫn sẽ chạy vào lúc không mong muốn.
- ❌ Kill worker anti-wraparound vì thấy nó tranh I/O. ✅ Nó sẽ chạy lại. Hãy để nó xong, tăng cost limit.
- ❌ "Vacuum xong sao đĩa không giảm, chạy `VACUUM FULL` đi". ✅ Free space được dùng lại là trạng thái bình thường.
- ❌ Load hàng triệu dòng xong không `ANALYZE`. ✅ Chạy `ANALYZE` ngay cuối job.
- ❌ `autovacuum_vacuum_scale_factor` mặc định cho bảng hàng trăm triệu dòng. ✅ Đặt riêng theo bảng.

## 11. Câu hỏi phỏng vấn

> [!question]- VACUUM có trả dung lượng cho hệ điều hành không?
> Hầu như không. Nó đánh dấu chỗ trống để chính bảng đó dùng lại, chỉ truncate được page rỗng ở cuối file. Muốn co file: `VACUUM FULL` (lock toàn bảng), `REPACK (CONCURRENTLY)` từ PG19, hoặc `pg_repack`.

> [!question]- Vì sao phải freeze?
> XID là 32 bit so sánh theo vòng. Không freeze thì dòng rất cũ sẽ bị coi là "ở tương lai" và biến mất khỏi truy vấn. Server dừng nhận ghi trước khi điều đó xảy ra.

> [!question]- Autovacuum chạy liên tục mà `n_dead_tup` không giảm, vì sao?
> Có thứ giữ xmin horizon: transaction dài, slot bỏ hoang, `hot_standby_feedback`, prepared transaction. Xem dòng "dead but not yet removable".

> [!question]- Bảng 500 triệu dòng, mặc định thì khi nào được vacuum?
> Khi dead tuple đạt khoảng 100 triệu trên PG18+ (nhờ `autovacuum_vacuum_max_threshold`), 100 triệu cũng là giá trị của công thức 0.2. Thường vẫn quá muộn, nên hạ `scale_factor` cho bảng đó.

## Tham khảo

- [Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- [VACUUM](https://www.postgresql.org/docs/current/sql-vacuum.html)
- [Vacuuming configuration](https://www.postgresql.org/docs/current/runtime-config-vacuum.html)

---

⬅️ Trước: [Upsert và race condition](../04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md) · ➡️ Sau: [Table bloat và index bloat](02-table-bloat-and-index-bloat.md)
