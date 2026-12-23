---
title: "Statistics freshness và sức khoẻ của planner"
status: done
---

# Statistics freshness và sức khoẻ của planner

> [!summary] Tóm tắt 30 giây
> - Planner không nhìn dữ liệu thật, nó nhìn **bản chụp thống kê** do `ANALYZE` ghi.
> - Phân bố đổi mà thống kê cũ thì ước lượng sai, chọn sai scan và join.
> - Dấu hiệu: `rows=` ước lượng lệch xa `actual rows` trong `EXPLAIN ANALYZE`.
> - Cột phụ thuộc nhau cần `CREATE STATISTICS`. Thêm index hay `REINDEX` không sửa được ước lượng.

## Mục lục

- [1. Planner phụ thuộc statistics](#1-planner-phụ-thuộc-statistics)
- [2. Chạy thử: phân bố đảo ngược](#2-chạy-thử-phân-bố-đảo-ngược)
- [3. Khi nào autoanalyze không kịp](#3-khi-nào-autoanalyze-không-kịp)
- [4. Statistics target](#4-statistics-target)
- [5. Extended statistics cho cột phụ thuộc](#5-extended-statistics-cho-cột-phụ-thuộc)
- [6. Triệu chứng và cách kiểm tra](#6-triệu-chứng-và-cách-kiểm-tra)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Planner phụ thuộc statistics

```mermaid
flowchart LR
    T["Dữ liệu thật"] -->|"ANALYZE lấy mẫu"| S["pg_statistic"]
    S --> E["Ước lượng số dòng"]
    E --> P["Chọn scan, join, thứ tự join"]
```

Xem dạng dễ đọc qua view `pg_stats`. `reltuples` và `relpages` trong `pg_class` cũng là ước lượng. Nền tảng: [cardinality estimation](../02-query-planner-and-execution/03-cardinality-estimation-and-statistics.md).

## 2. Chạy thử: phân bố đảo ngược

```sql
CREATE TABLE t_stats (id int GENERATED ALWAYS AS IDENTITY, status text)
  WITH (autovacuum_enabled = off);
INSERT INTO t_stats (status)
SELECT CASE WHEN g % 100 = 0 THEN 'done' ELSE 'todo' END FROM generate_series(1, 100000) g;
CREATE INDEX ON t_stats (status);
ANALYZE t_stats;                         -- chụp lúc 'done' chỉ chiếm 1%

UPDATE t_stats SET status = 'done' WHERE id % 10 <> 0;   -- giờ 'done' chiếm 91%
EXPLAIN ANALYZE SELECT * FROM t_stats WHERE status = 'done';
```

```text
Index Scan using t_stats_status_idx on t_stats  (cost=0.29..226.73 rows=1945 width=9) (actual time=0.040..19.311 rows=91000 loops=1)
  Index Cond: (status = 'done'::text)
Execution Time: 23.345 ms
```

Ước lượng 1.945 dòng, thực tế 91.000. Sau `ANALYZE t_stats`:

```text
Seq Scan on t_stats  (cost=0.00..2278.00 rows=91060 width=9) (actual time=0.010..12.512 rows=91000 loops=1)
  Filter: (status = 'done'::text)
  Rows Removed by Filter: 9000
Execution Time: 16.116 ms
```

Ở cỡ nhỏ và dữ liệu nằm hết trong cache thì chênh lệch chỉ vài ms. Sai cùng kiểu đó trên một **join** (chọn Nested Loop vì tưởng ít dòng) có thể chênh hàng trăm lần.

> [!note]
> `rows=1945` chứ không phải 1.000 (1% của 100.000) vì planner nhân tỷ lệ với số page **hiện tại** của bảng, bảng đã phình sau `UPDATE`.

```sql
SELECT n_distinct, most_common_vals, most_common_freqs
FROM pg_stats WHERE tablename = 't_stats' AND attname = 'status';
-- 2 | {done,todo} | {0.9106,0.0894}
```

## 3. Khi nào autoanalyze không kịp

Autoanalyze kích hoạt khi số dòng thay đổi (`n_mod_since_analyze`) vượt `50 + 0.1 × reltuples`.

| Tình huống | Vì sao lệch | Cách làm |
|---|---|---|
| Vừa bulk load hoặc migrate | Worker chưa tới lượt | `ANALYZE` ở cuối job |
| Cột thời gian luôn tăng (`created_at`, `scheduled_at`) | Giá trị mới nằm **ngoài histogram** cũ | Hạ `autovacuum_analyze_scale_factor` |
| Bảng rất lớn | 10% của 500 triệu là 50 triệu thay đổi | Đặt scale factor riêng |
| Partitioned table (bảng cha) | Autovacuum không analyze bảng cha | `ANALYZE` theo lịch |
| Temporary table | Autovacuum không thấy | `ANALYZE` sau khi nạp |
| Ngay sau `pg_upgrade` lên bản 17 trở về trước | Statistics mất | `vacuumdb --analyze-in-stages` |
| Sau PITR, crash | Bộ đếm thay đổi bị reset | `ANALYZE` |

```sql
ALTER TABLE processing_jobs SET (autovacuum_analyze_scale_factor = 0.01);

SELECT relname, n_mod_since_analyze, last_analyze, last_autoanalyze
FROM pg_stat_user_tables ORDER BY n_mod_since_analyze DESC LIMIT 10;
```

## 4. Statistics target

`default_statistics_target = 100` quyết định số phần tử MCV, số bucket histogram và cỡ mẫu. Cột lệch mạnh (vài tenant chiếm đa số, hàng nghìn tenant nhỏ) có thể cần cao hơn:

```sql
ALTER TABLE activity_logs ALTER COLUMN tenant_id SET STATISTICS 500;
ANALYZE activity_logs;
```

Target cao làm `ANALYZE` và planning tốn hơn, nên chỉ đặt cho cột thật sự ước lượng sai.

`n_distinct` là con số khó ước lượng nhất từ mẫu. Nếu sai rõ rệt, có thể ép:

```sql
ALTER TABLE activity_logs ALTER COLUMN actor_id SET (n_distinct = -0.05); -- âm = tỷ lệ theo số dòng
ANALYZE activity_logs;
```

## 5. Extended statistics cho cột phụ thuộc

Mặc định planner coi các điều kiện **độc lập** và nhân selectivity. Với `city` quyết định `country`, phép nhân cho kết quả thấp hơn thật.

```sql
CREATE TABLE addr (city text, country text);
INSERT INTO addr SELECT 'city' || (g % 100), 'country' || ((g % 100) / 10)
FROM generate_series(1, 100000) g;
ANALYZE addr;
EXPLAIN SELECT * FROM addr WHERE city = 'city5' AND country = 'country0';
-- rows=93      (thực tế 1000)

CREATE STATISTICS addr_dep (dependencies, mcv) ON city, country FROM addr;
ANALYZE addr;      -- bắt buộc, CREATE STATISTICS chưa thu thập gì
EXPLAIN SELECT * FROM addr WHERE city = 'city5' AND country = 'country0';
-- rows=993
```

| Loại | Dùng khi |
|---|---|
| `dependencies` | Cột này quyết định cột kia, điều kiện `=` |
| `ndistinct` | `GROUP BY` nhiều cột bị ước lượng sai số nhóm |
| `mcv` | Tổ hợp giá trị phổ biến lệch |
| Trên biểu thức (PG14+) | `WHERE lower(email) = ...` mà không muốn tạo expression index |

## 6. Triệu chứng và cách kiểm tra

| Triệu chứng | Nghi ngờ | Kiểm tra |
|---|---|---|
| Plan đổi đột ngột sau đợt nạp/xoá | Chưa kịp analyze | `last_autoanalyze`, `n_mod_since_analyze` |
| Query "mới nhất" chậm dần | Giá trị mới ngoài histogram | `pg_stats.histogram_bounds` |
| Ước lượng quá thấp với nhiều `AND` | Cột tương quan | So từng điều kiện riêng với khi gộp |
| Join chọn Nested Loop nghìn vòng | Ước lượng phía ngoài quá thấp | `loops=` và `actual rows` |
| `ANALYZE` rồi vẫn sai | Target thấp, `n_distinct` sai, hàm che cột | `pg_stats`, viết lại điều kiện |

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;   -- so rows= với actual rows= ở TỪNG node, từ trong ra ngoài
```

`EXPLAIN ANALYZE` **chạy thật** câu lệnh. Với `UPDATE`/`DELETE` hãy bọc trong `BEGIN; ... ROLLBACK;`.

## 7. Lỗi thường gặp

- ❌ Query chậm thì thêm index ngay. ✅ So ước lượng với thực tế trước, index mới không sửa được ước lượng sai.
- ❌ "Autovacuum khoẻ nên statistics tươi". ✅ Vacuum và analyze có ngưỡng riêng.
- ❌ `SET enable_seqscan = off` trên production để ép plan. ✅ Chỉ dùng để chẩn đoán, sửa gốc ở statistics.
- ❌ Tăng `default_statistics_target` toàn server lên 10000. ✅ Đặt theo cột.
- ❌ Tạo `CREATE STATISTICS` rồi quên `ANALYZE`.

## 8. Câu hỏi phỏng vấn

> [!question]- Query chậm dần dù code và index không đổi, nghi gì?
> Phân bố dữ liệu đổi nên plan đổi hoặc plan cũ hết phù hợp, cùng với bloat. Chạy `EXPLAIN (ANALYZE, BUFFERS)`, so ước lượng với thực tế và xem số buffer.

> [!question]- Vì sao hai điều kiện `AND` hay bị ước lượng thấp?
> Planner nhân selectivity như thể độc lập. Cột tương quan thì dùng extended statistics.

> [!question]- `ANALYZE` có chặn ghi không?
> Không. Nó lấy `SHARE UPDATE EXCLUSIVE`, chỉ xung đột với DDL, `VACUUM` và `ANALYZE` khác trên bảng đó.

## Tham khảo

- [Statistics used by the planner](https://www.postgresql.org/docs/current/planner-stats.html)
- [CREATE STATISTICS](https://www.postgresql.org/docs/current/sql-createstatistics.html)
- [ANALYZE](https://www.postgresql.org/docs/current/sql-analyze.html)

---

⬅️ Trước: [Table bloat và index bloat](02-table-bloat-and-index-bloat.md) · ➡️ Sau: [Fillfactor và HOT](04-fillfactor-hot-updates-and-write-patterns.md)
