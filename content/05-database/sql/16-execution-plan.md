---
title: "Execution plan và EXPLAIN ANALYZE"
status: done
---

# Execution plan và EXPLAIN ANALYZE

> [!summary] Tóm tắt 30 giây
> - `EXPLAIN` cho kế hoạch **dự kiến**. `EXPLAIN ANALYZE` **chạy thật** và kèm số đo.
> - Plan là một cây: đọc từ node thụt sâu nhất lên trên.
> - `cost` là đơn vị ước lượng, **không phải** mili giây.
> - Nhìn trước tiên: lệch giữa `rows` ước lượng và thực tế, `loops`, dòng bị loại, tràn đĩa.

## Mục lục

- [1. EXPLAIN và EXPLAIN ANALYZE](#1-explain-và-explain-analyze)
- [2. Dữ liệu](#2-dữ-liệu)
- [3. Đọc một node](#3-đọc-một-node)
- [4. Các kiểu quét](#4-các-kiểu-quét)
- [5. Ba thuật toán join](#5-ba-thuật-toán-join)
- [6. Sort và aggregate](#6-sort-và-aggregate)
- [7. Ước lượng sai](#7-ước-lượng-sai)
- [8. Checklist đọc plan](#8-checklist-đọc-plan)
- [9. MySQL](#9-mysql)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. EXPLAIN và EXPLAIN ANALYZE

| | `EXPLAIN` | `EXPLAIN ANALYZE` |
|---|---|---|
| Chạy query | Không | Có |
| Cho biết | cost, rows, width dự kiến | thêm thời gian, rows, loops thực |

```sql
EXPLAIN (ANALYZE, BUFFERS, VERBOSE, SETTINGS) SELECT ...;

BEGIN;                          -- câu ghi: chạy thật nên phải rollback
EXPLAIN ANALYZE DELETE FROM orders WHERE ...;
ROLLBACK;
```

`ROLLBACK` hủy dữ liệu nhưng câu lệnh vẫn đã giữ lock, sinh dead tuple và WAL: cẩn thận trên production. Từ PostgreSQL 18, `ANALYZE` tự kèm `BUFFERS`; bản cũ phải ghi. PostgreSQL 19 thêm tùy chọn `IO` (chưa chạy ở đây).

## 2. Dữ liệu

```sql
CREATE TABLE u (id int PRIMARY KEY, city text);
CREATE TABLE o (id int PRIMARY KEY, user_id int, status text, total int);
INSERT INTO u SELECT g, CASE WHEN g % 100 = 0 THEN 'Huế' ELSE 'HCM' END FROM generate_series(1, 10000) g;
INSERT INTO o SELECT g, 1 + (g * 7919) % 10000,
  CASE WHEN g % 50 = 0 THEN 'new' ELSE 'paid' END, g % 1000
FROM generate_series(1, 200000) g;
VACUUM ANALYZE u;
VACUUM ANALYZE o;
SET max_parallel_workers_per_gather = 0;
```

```sql
CREATE TABLE u (id int PRIMARY KEY, city text);
CREATE TABLE o (id int PRIMARY KEY, user_id int, status text, total int);
INSERT INTO u SELECT g, CASE WHEN g % 100 = 0 THEN 'Huế' ELSE 'HCM' END FROM generate_series(1, 10000) g;
INSERT INTO o SELECT g, 1 + (g * 7919) % 10000,
  CASE WHEN g % 50 = 0 THEN 'new' ELSE 'paid' END, g % 1000
FROM generate_series(1, 200000) g;
VACUUM ANALYZE u;
VACUUM ANALYZE o;
SET max_parallel_workers_per_gather = 0;   -- plan dễ đọc hơn
```

Thời gian trong các kết quả dưới phụ thuộc máy; hãy so **hình dạng plan** và số dòng.

## 3. Đọc một node

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM o WHERE total = 7;
```

Kết quả:

```text
                                             QUERY PLAN
----------------------------------------------------------------------------------------------------
 Seq Scan on o  (cost=0.00..3774.00 rows=199 width=16) (actual time=0.006..11.720 rows=200 loops=1)
   Filter: (total = 7)
   Rows Removed by Filter: 199800
   Buffers: shared hit=1274
 Planning:
   Buffers: shared hit=26
 Planning Time: 0.177 ms
 Execution Time: 11.743 ms
(8 rows)
```

| Thành phần | Ý nghĩa |
|---|---|
| `cost=0.00..X` | Chi phí ước lượng để trả dòng đầu .. trả hết |
| `rows`, `width` | Số dòng và độ rộng trung bình (byte) dự kiến |
| `actual time=a..b` | ms đến dòng đầu .. dòng cuối, **mỗi loop** |
| `actual rows`, `loops` | Dòng mỗi loop; tổng ≈ `rows × loops` |
| `Rows Removed by Filter` | Đọc lên rồi bỏ |
| `Buffers: shared hit / read` | Page lấy từ cache / phải đọc vào |

Planner chọn plan có **total cost** nhỏ nhất (với `LIMIT` thì tính phần cost cần thiết). Cost tính từ các tham số như `seq_page_cost = 1`, `random_page_cost = 4`, `cpu_tuple_cost = 0.01`. Trên SSD người ta thường hạ `random_page_cost`.

## 4. Các kiểu quét

```sql
CREATE INDEX o_user_idx ON o (user_id);
CREATE INDEX o_status_idx ON o (status);
ANALYZE o;
EXPLAIN SELECT * FROM o WHERE status = 'paid';
EXPLAIN SELECT * FROM o WHERE id = 100;
EXPLAIN SELECT * FROM o WHERE user_id = 42;
EXPLAIN SELECT * FROM o WHERE user_id = 42 OR id = 100;
EXPLAIN SELECT count(*) FROM o WHERE user_id = 42;
```

Kết quả:

```text
                        QUERY PLAN
----------------------------------------------------------
 Seq Scan on o  (cost=0.00..3774.00 rows=196167 width=16)
   Filter: (status = 'paid'::text)
(2 rows)

                           QUERY PLAN
-----------------------------------------------------------------
 Index Scan using o_pkey on o  (cost=0.42..8.44 rows=1 width=16)
   Index Cond: (id = 100)
(2 rows)

                                QUERY PLAN
--------------------------------------------------------------------------
 Bitmap Heap Scan on o  (cost=4.45..77.18 rows=20 width=16)
   Recheck Cond: (user_id = 42)
   ->  Bitmap Index Scan on o_user_idx  (cost=0.00..4.45 rows=20 width=0)
         Index Cond: (user_id = 42)
(4 rows)

                                   QUERY PLAN
--------------------------------------------------------------------------------
 Bitmap Heap Scan on o  (cost=8.88..85.11 rows=21 width=16)
   Recheck Cond: ((user_id = 42) OR (id = 100))
   ->  BitmapOr  (cost=8.88..8.88 rows=21 width=0)
         ->  Bitmap Index Scan on o_user_idx  (cost=0.00..4.45 rows=20 width=0)
               Index Cond: (user_id = 42)
         ->  Bitmap Index Scan on o_pkey  (cost=0.00..4.43 rows=1 width=0)
               Index Cond: (id = 100)
(7 rows)

                                   QUERY PLAN
--------------------------------------------------------------------------------
 Aggregate  (cost=4.70..4.71 rows=1 width=8)
   ->  Index Only Scan using o_user_idx on o  (cost=0.29..4.65 rows=20 width=0)
         Index Cond: (user_id = 42)
(3 rows)
```

| Node | Làm gì | Hợp khi |
|---|---|---|
| Seq Scan | Đọc toàn bộ bảng | Lấy nhiều dòng hoặc bảng nhỏ |
| Index Scan | Đi index, lấy từng dòng từ heap | Rất ít dòng, hoặc cần thứ tự |
| Index Only Scan | Chỉ đọc index | Đủ cột, visibility map tốt |
| Bitmap Index + Heap Scan | Gom vị trí thành bitmap, đọc heap theo thứ tự page | Số dòng trung bình, ghép nhiều index (`BitmapAnd/Or`) |

Seq Scan không tự nó là xấu, và không có ngưỡng phần trăm cố định: nó phụ thuộc kích thước dòng, độ tương quan vật lý, cấu hình.

## 5. Ba thuật toán join

```sql
EXPLAIN SELECT * FROM u JOIN o ON o.user_id = u.id;
EXPLAIN SELECT * FROM u JOIN o ON o.user_id = u.id WHERE u.id = 42;
EXPLAIN SELECT * FROM u JOIN o ON o.user_id = u.id ORDER BY u.id LIMIT 10;
```

Kết quả:

```text
                            QUERY PLAN
-------------------------------------------------------------------
 Hash Join  (cost=270.00..4069.22 rows=199780 width=24)
   Hash Cond: (o.user_id = u.id)
   ->  Seq Scan on o  (cost=0.00..3274.00 rows=200000 width=16)
   ->  Hash  (cost=145.00..145.00 rows=10000 width=8)
         ->  Seq Scan on u  (cost=0.00..145.00 rows=10000 width=8)
(5 rows)

                                   QUERY PLAN
--------------------------------------------------------------------------------
 Nested Loop  (cost=4.74..85.68 rows=20 width=24)
   ->  Index Scan using u_pkey on u  (cost=0.29..8.30 rows=1 width=8)
         Index Cond: (id = 42)
   ->  Bitmap Heap Scan on o  (cost=4.45..77.18 rows=20 width=16)
         Recheck Cond: (user_id = 42)
         ->  Bitmap Index Scan on o_user_idx  (cost=0.00..4.45 rows=20 width=0)
               Index Cond: (user_id = 42)
(7 rows)

                                       QUERY PLAN
-----------------------------------------------------------------------------------------
 Limit  (cost=0.58..1.17 rows=10 width=24)
   ->  Merge Join  (cost=0.58..11701.35 rows=199780 width=24)
         Merge Cond: (u.id = o.user_id)
         ->  Index Scan using u_pkey on u  (cost=0.29..318.29 rows=10000 width=8)
         ->  Index Scan using o_user_idx on o  (cost=0.29..8860.27 rows=200000 width=16)
(5 rows)
```

| Thuật toán | Cách làm | Chi phí | Cờ đỏ |
|---|---|---|---|
| Nested Loop | Mỗi dòng outer, tìm trong inner | N × tìm kiếm | `loops` khổng lồ, inner Seq Scan |
| Hash Join | Dựng hash từ tập nhỏ, dò bằng tập lớn | N + M | `Batches` > 1 |
| Merge Join | Duyệt hai tập đã sắp | N + M + sort | Sort lớn trên đĩa |

**Outer** là phía được duyệt trước (node con đầu tiên), **inner** là phía được tra cứu. Đây là khái niệm thực thi, không phải thứ tự bạn viết trong SQL. Chi tiết: [join strategies](../postgres-study-pack/02-query-planner-and-execution/04-join-strategies.md).

## 6. Sort và aggregate

`work_mem` là bộ nhớ cho **mỗi** phép sort hoặc hash trong mỗi process (hash được nhân thêm `hash_mem_multiplier`).

```sql
SET work_mem = '64kB';
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF, COSTS OFF) SELECT * FROM o ORDER BY total;
SET work_mem = '32MB';
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF, COSTS OFF) SELECT * FROM o ORDER BY total;
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF, COSTS OFF) SELECT * FROM o ORDER BY total LIMIT 5;
RESET work_mem;
```

Kết quả:

```text
                    QUERY PLAN
--------------------------------------------------
 Sort (actual rows=200000 loops=1)
   Sort Key: total
   Sort Method: external merge  Disk: 5928kB
   ->  Seq Scan on o (actual rows=200000 loops=1)
(4 rows)

                    QUERY PLAN
--------------------------------------------------
 Sort (actual rows=200000 loops=1)
   Sort Key: total
   Sort Method: quicksort  Memory: 15488kB
   ->  Seq Scan on o (actual rows=200000 loops=1)
(4 rows)

                       QUERY PLAN
--------------------------------------------------------
 Limit (actual rows=5 loops=1)
   ->  Sort (actual rows=5 loops=1)
         Sort Key: total
         Sort Method: top-N heapsort  Memory: 25kB
         ->  Seq Scan on o (actual rows=200000 loops=1)
(5 rows)
```

`external merge Disk` là tràn đĩa; `top-N heapsort` là `ORDER BY ... LIMIT` chỉ giữ N dòng. Đừng đặt `work_mem` rất lớn cho toàn server: tổng dùng = số kết nối × số node × `work_mem`. Đặt cho riêng transaction bằng `SET LOCAL`.

## 7. Ước lượng sai

Planner giả định các cột độc lập. Hai cột phụ thuộc nhau thì lệch:

```sql
CREATE TABLE addr (city text, country text);
INSERT INTO addr SELECT 'city' || (g % 100), 'country' || (g % 100) / 10 FROM generate_series(1, 100000) g;
ANALYZE addr;
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT * FROM addr WHERE city = 'city11' AND country = 'country1';
CREATE STATISTICS addr_dep (dependencies) ON city, country FROM addr;
ANALYZE addr;
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT * FROM addr WHERE city = 'city11' AND country = 'country1';
```

Kết quả:

```text
                                     QUERY PLAN
------------------------------------------------------------------------------------
 Seq Scan on addr  (cost=0.00..2041.00 rows=97 width=15) (actual rows=1000 loops=1)
   Filter: ((city = 'city11'::text) AND (country = 'country1'::text))
   Rows Removed by Filter: 99000
(3 rows)

                                     QUERY PLAN
-------------------------------------------------------------------------------------
 Seq Scan on addr  (cost=0.00..2041.00 rows=977 width=15) (actual rows=1000 loops=1)
   Filter: ((city = 'city11'::text) AND (country = 'country1'::text))
   Rows Removed by Filter: 99000
(3 rows)
```

Lệch hàng chục lần trở lên dễ làm planner chọn nhầm nested loop. Cách xử lý: `ANALYZE`, tăng statistics target, extended statistics. Xem [cardinality và statistics](../postgres-study-pack/02-query-planner-and-execution/03-cardinality-estimation-and-statistics.md).

## 8. Checklist đọc plan

1. Tổng `Execution Time` và `Planning Time`?
2. Node nào chiếm nhiều thời gian nhất (thời gian node cha gồm cả con, nhân với `loops`)?
3. `rows` ước lượng so với thực tế?
4. `Rows Removed by Filter`, `Heap Fetches` lớn?
5. Join loại gì, bên nào outer?
6. `Sort Method: external merge`, `Batches` > 1?
7. `Buffers read` nhiều bất thường?

Công cụ: `auto_explain` ghi plan của query chậm vào log, `pg_stat_statements` tìm query tốn tổng thời gian nhất. Xem [EXPLAIN trong study pack](../postgres-study-pack/02-query-planner-and-execution/02-explain-explain-analyze.md).

## 9. MySQL

`EXPLAIN` mặc định dạng bảng; `EXPLAIN FORMAT=TREE` và `EXPLAIN ANALYZE` (8.0.18+) cho dạng cây. Cột `type` từ tốt đến xấu thường là `const`, `eq_ref`, `ref`, `range`, `index`, `ALL` (quét cả bảng). `Extra` có `Using index` (covering), `Using filesort`, `Using temporary`.

## 10. Câu hỏi phỏng vấn

> [!question]- Khi nào Seq Scan nhanh hơn Index Scan?
> Khi phải lấy phần lớn bảng hoặc bảng nhỏ: đọc tuần tự rẻ hơn đọc ngẫu nhiên từng dòng.

> [!question]- Estimated rows sai gây hậu quả gì?
> Chọn nhầm thuật toán join, thứ tự join, cấp bộ nhớ hash không đủ.

> [!question]- Hash Join chậm thì xem gì?
> `Batches` > 1 nghĩa là tràn đĩa. Giảm dữ liệu đưa vào hash, hoặc tăng `work_mem` cho query đó.

## Tham khảo

- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [PostgreSQL: EXPLAIN](https://www.postgresql.org/docs/current/sql-explain.html)
- [MySQL: EXPLAIN](https://dev.mysql.com/doc/refman/9.7/en/explain.html)

---

- Trước đó: [Index](15-indexes.md)
- Tiếp theo: [Transaction và isolation](17-transactions-isolation.md)
