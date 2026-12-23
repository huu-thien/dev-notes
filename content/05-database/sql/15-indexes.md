---
title: "Index"
status: done
---

# Index

> [!summary] Tóm tắt 30 giây
> - Index là cấu trúc phụ giúp tìm dòng mà không quét cả bảng. Đổi lại: tốn đĩa và làm **ghi chậm hơn**.
> - Mặc định là **B-tree**: `=`, `<`, `>`, `BETWEEN`, `IN`, `ORDER BY`, `LIKE 'abc%'` (với collation/opclass phù hợp).
> - Index nhiều cột: cột so sánh **bằng** đứng trước, cột khoảng hoặc sắp xếp đứng sau.
> - Planner chỉ dùng index khi rẻ hơn. Luôn kiểm chứng bằng `EXPLAIN`.

## Mục lục

- [1. B-tree](#1-b-tree)
- [2. Trước và sau khi có index](#2-trước-và-sau-khi-có-index)
- [3. Index nhiều cột](#3-index-nhiều-cột)
- [4. Unique, partial, expression, covering](#4-unique-partial-expression-covering)
- [5. Các loại index khác](#5-các-loại-index-khác)
- [6. Vì sao có index mà không dùng](#6-vì-sao-có-index-mà-không-dùng)
- [7. Chi phí ghi](#7-chi-phí-ghi)
- [8. Quản lý index](#8-quản-lý-index)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. B-tree

```mermaid
flowchart TD
    R["root: 50000 | 100000"] --> A["internal: 25000"]
    R --> B["internal: 75000"]
    R --> C["internal: 125000"]
    B --> L1["leaf: 50001..75000 → TID"]
    B --> L2["leaf: 75001..99999 → TID"]
    L1 <--> L2
```

Cây cân bằng: từ root đến leaf chỉ vài trang dù bảng hàng triệu dòng. Lá được sắp xếp và nối hai chiều nên quét khoảng và đọc ngược đều được. Mỗi entry trỏ tới vị trí dòng trong heap (TID).

InnoDB (MySQL) tổ chức khác: bảng **chính là** B-tree theo primary key (clustered index), secondary index chứa giá trị primary key.

## 2. Trước và sau khi có index

```sql
CREATE TABLE users (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username   text NOT NULL,
  email      text NOT NULL,
  status     text NOT NULL,
  created_at timestamptz NOT NULL
);
INSERT INTO users (username, email, status, created_at)
SELECT 'user' || (g % 50000),
       'user' || g || '@example.com',
       CASE WHEN g % 100 = 0 THEN 'locked' ELSE 'active' END,
       timestamptz '2026-01-01' + g * interval '1 minute'
FROM generate_series(1, 200000) g;
VACUUM ANALYZE users;
SET max_parallel_workers_per_gather = 0;
```

```sql
CREATE TABLE users (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username   text NOT NULL,
  email      text NOT NULL,
  status     text NOT NULL,
  created_at timestamptz NOT NULL
);
INSERT INTO users (username, email, status, created_at)
SELECT 'user' || (g % 50000),
       'user' || g || '@example.com',
       CASE WHEN g % 100 = 0 THEN 'locked' ELSE 'active' END,
       timestamptz '2026-01-01' + g * interval '1 minute'
FROM generate_series(1, 200000) g;
VACUUM ANALYZE users;
SET max_parallel_workers_per_gather = 0;   -- tắt parallel cho plan dễ đọc
```

```sql
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT * FROM users WHERE email = 'user12345@example.com';
CREATE UNIQUE INDEX users_email_key ON users (email);
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT * FROM users WHERE email = 'user12345@example.com';
```

Kết quả:

```text
                                   QUERY PLAN
---------------------------------------------------------------------------------
 Seq Scan on users  (cost=0.00..4562.00 rows=1 width=54) (actual rows=1 loops=1)
   Filter: (email = 'user12345@example.com'::text)
   Rows Removed by Filter: 199999
(3 rows)

                                              QUERY PLAN
------------------------------------------------------------------------------------------------------
 Index Scan using users_email_key on users  (cost=0.42..8.44 rows=1 width=54) (actual rows=1 loops=1)
   Index Cond: (email = 'user12345@example.com'::text)
(2 rows)
```

## 3. Index nhiều cột

```sql
CREATE INDEX users_name_created ON users (username, created_at);
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE username = 'user7';
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE username = 'user7' AND created_at >= '2026-03-01';
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE username = 'user7' ORDER BY created_at DESC LIMIT 1;
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE created_at = '2026-03-01';
```

Kết quả:

```text
                   QUERY PLAN
------------------------------------------------
 Bitmap Heap Scan on users
   Recheck Cond: (username = 'user7'::text)
   ->  Bitmap Index Scan on users_name_created
         Index Cond: (username = 'user7'::text)
(4 rows)

                                                       QUERY PLAN
-------------------------------------------------------------------------------------------------------------------------
 Bitmap Heap Scan on users
   Recheck Cond: ((username = 'user7'::text) AND (created_at >= '2026-03-01 00:00:00+07'::timestamp with time zone))
   ->  Bitmap Index Scan on users_name_created
         Index Cond: ((username = 'user7'::text) AND (created_at >= '2026-03-01 00:00:00+07'::timestamp with time zone))
(4 rows)

                         QUERY PLAN
-------------------------------------------------------------
 Limit
   ->  Index Scan Backward using users_name_created on users
         Index Cond: (username = 'user7'::text)
(3 rows)

                                 QUERY PLAN
-----------------------------------------------------------------------------
 Seq Scan on users
   Filter: (created_at = '2026-03-01 00:00:00+07'::timestamp with time zone)
(2 rows)
```

Index `(a, b)` sắp theo `a`, trong mỗi `a` sắp theo `b`, giống danh bạ theo họ rồi tên.

| Điều kiện | Dùng index `(a, b)` hiệu quả |
|---|---|
| `a = ?` | Có |
| `a = ? AND b = ?` | Có |
| `a = ? AND b > ?` | Có |
| `a = ? ORDER BY b` | Có, khỏi sort |
| `a > ? AND b = ?` | Chỉ `a` thu hẹp được phạm vi |
| chỉ `b` | Thường không |

Quy tắc **leftmost prefix** là quy tắc về hiệu quả, không phải cấm tuyệt đối. PostgreSQL 18 thêm **skip scan**: dùng được index `(a, b)` khi chỉ lọc `b` nếu `a` có ít giá trị khác nhau (chưa chạy ở đây). MySQL cũng có skip scan từ 8.0.13.

Chọn thứ tự cột:

1. Cột lọc bằng `=` trước.
2. Rồi cột dùng cho khoảng hoặc `ORDER BY`.
3. Giữa các cột đều lọc bằng `=`, ưu tiên thứ tự để **nhiều query khác** cũng dùng được prefix.

"Cột ít trùng lặp đứng trước" là mẹo cũ hay bị hiểu sai: khi cả hai cột đều lọc `=`, thứ tự gần như không đổi số entry phải đọc. Độ chọn lọc vẫn đáng xem:

```sql
SELECT count(DISTINCT username)::numeric / count(*) AS ti_le_username,
       count(DISTINCT email)::numeric / count(*)    AS ti_le_email
FROM users;
```

Kết quả:

```text
     ti_le_username     |      ti_le_email
------------------------+------------------------
 0.25000000000000000000 | 1.00000000000000000000
(1 row)
```

Phải ép `numeric`, vì chia hai số nguyên sẽ ra 0.

## 4. Unique, partial, expression, covering

| Loại | Ví dụ | Dùng khi |
|---|---|---|
| Unique | `CREATE UNIQUE INDEX ON users (email)` | Vừa tìm vừa cấm trùng. Primary key tự có |
| Partial | `... WHERE status = 'locked'` | Chỉ hay hỏi một phần nhỏ của bảng |
| Expression | `... (lower(email))` | Query lọc theo biểu thức |
| Covering | `... (username) INCLUDE (email)` | Muốn Index Only Scan |

```sql
CREATE INDEX users_locked ON users (created_at) WHERE status = 'locked';
CREATE INDEX users_lower_email ON users (lower(email));
CREATE INDEX users_name_inc ON users (username) INCLUDE (email);
ANALYZE users;
EXPLAIN (COSTS OFF) SELECT id FROM users WHERE status = 'locked' ORDER BY created_at LIMIT 10;
EXPLAIN (COSTS OFF) SELECT id FROM users WHERE lower(email) = 'user1@example.com';
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF, COSTS OFF) SELECT username, email FROM users WHERE username = 'user7';
SELECT pg_size_pretty(pg_relation_size('users_locked'))      AS partial_locked,
       pg_size_pretty(pg_relation_size('users_lower_email')) AS lower_email;
```

Kết quả:

```text
                  QUERY PLAN
----------------------------------------------
 Limit
   ->  Index Scan using users_locked on users
(2 rows)

                        QUERY PLAN
----------------------------------------------------------
 Index Scan using users_lower_email on users
   Index Cond: (lower(email) = 'user1@example.com'::text)
(2 rows)

                              QUERY PLAN
-----------------------------------------------------------------------
 Index Only Scan using users_name_inc on users (actual rows=4 loops=1)
   Index Cond: (username = 'user7'::text)
   Heap Fetches: 0
(3 rows)

 partial_locked | lower_email
----------------+-------------
 64 kB          | 7960 kB
(1 row)
```

`Heap Fetches: 0`: Index Only Scan không phải đọc bảng vì **visibility map** đánh dấu các page đã all-visible (nhờ `VACUUM`). Bảng vừa bị sửa nhiều thì vẫn phải kiểm tra heap. Partial index chỉ được dùng khi điều kiện của query **kéo theo** điều kiện của index.

## 5. Các loại index khác

| Loại | Hợp cho |
|---|---|
| B-tree | So sánh và sắp xếp (mặc định) |
| Hash | Chỉ `=` |
| GIN | `jsonb @>`, mảng, full-text, trigram (`LIKE '%abc%'` qua `pg_trgm`) |
| GiST | Khoảng giao nhau, hình học, lân cận, exclusion constraint |
| SP-GiST | Dữ liệu phân hoạch không cân (tiền tố, IP) |
| BRIN | Bảng rất lớn có giá trị tăng theo vị trí vật lý (log theo thời gian) |

Full-text trong PostgreSQL:

```sql
CREATE INDEX posts_fts ON posts USING gin (to_tsvector('simple', title || ' ' || body));
SELECT * FROM posts
WHERE to_tsvector('simple', title || ' ' || body) @@ plainto_tsquery('simple', 'index database');
```

MySQL dùng cú pháp khác: `CREATE FULLTEXT INDEX idx ON posts (title, body)` và `MATCH (title, body) AGAINST ('database')`.

Chi tiết: [B-tree](../postgres-study-pack/03-indexing/01-btree-basics.md), [index nhiều cột](../postgres-study-pack/03-indexing/02-multicolumn-covering-and-order.md), [GIN, GiST, BRIN, hash](../postgres-study-pack/03-indexing/04-gin-gist-brin-hash-when-to-use.md).

## 6. Vì sao có index mà không dùng

| Nguyên nhân | Ví dụ | Sửa |
|---|---|---|
| Lấy phần lớn bảng | `status = 'active'` (99%) | Seq Scan là đúng |
| Bảng quá nhỏ | vài trăm dòng | Không cần sửa |
| Hàm hoặc phép tính trên cột | `date(created_at) = ?` | Khoảng nửa mở hoặc expression index |
| `%` ở đầu | `LIKE '%abc'` | GIN trigram |
| Lệch kiểu | `bigint_col = 1.5::numeric`, MySQL so cột chuỗi với số | Đúng kiểu |
| Thống kê cũ | sau khi nạp lớn | `ANALYZE` |
| Sai cột đầu | index `(a, b)`, lọc `b` | Index khác |

```sql
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE status = 'active';
EXPLAIN (COSTS OFF) SELECT * FROM users WHERE email LIKE '%345@example.com';
```

Kết quả:

```text
             QUERY PLAN
-------------------------------------
 Seq Scan on users
   Filter: (status = 'active'::text)
(2 rows)

                  QUERY PLAN
-----------------------------------------------
 Seq Scan on users
   Filter: (email ~~ '%345@example.com'::text)
(2 rows)
```

Đừng ép bằng `SET enable_seqscan = off` trên production; đó chỉ là công cụ thử nghiệm. Xem thêm [index anti-patterns](../postgres-study-pack/03-indexing/05-index-anti-patterns.md).

## 7. Chi phí ghi

- `INSERT`: thêm một entry vào **mỗi** index.
- `UPDATE`: PostgreSQL tạo phiên bản dòng mới, thường phải thêm entry vào mọi index. Ngoại lệ **HOT update**: không đổi cột được index (trừ index kiểu BRIN từ bản 16) và page còn chỗ thì khỏi sửa index.
- `DELETE`: dòng chỉ bị đánh dấu chết; `VACUUM` dọn entry sau.
- Mọi thay đổi index đều sinh WAL và tốn bộ nhớ cache.

`VACUUM` dọn dead tuple để chỗ trống được tái sử dụng, cập nhật visibility map; nó **không** cập nhật thống kê (đó là `ANALYZE`). `VACUUM` thường không chặn đọc ghi; `VACUUM FULL` viết lại bảng với lock `ACCESS EXCLUSIVE`. Đọc tiếp: [autovacuum](../postgres-study-pack/05-maintenance-and-bloat/01-autovacuum-vacuum-analyze-freeze.md).

## 8. Quản lý index

```sql
CREATE INDEX CONCURRENTLY idx ON orders (customer_id);  -- không chặn ghi, không chạy trong transaction
DROP INDEX CONCURRENTLY idx;
REINDEX INDEX CONCURRENTLY idx;                          -- xây lại index bị bloat
```

`CONCURRENTLY` thất bại để lại index `INVALID`: phải drop rồi tạo lại.

```sql
-- index chưa từng được dùng kể từ lần reset thống kê (kiểm tra cả replica)
SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes
WHERE idx_scan = 0
ORDER BY pg_relation_size(indexrelid) DESC;
```

Index trùng lặp (`(a)` khi đã có `(a, b)`) thường bỏ được, trừ khi nó unique hoặc nhỏ hơn hẳn và rất nóng.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao không đánh index mọi cột?
> Mỗi index làm ghi chậm, tốn đĩa, cache, và vacuum lâu hơn. Index phải phục vụ query cụ thể.

> [!question]- Composite index (a, b) dùng cho WHERE b = ? được không?
> Thường không hiệu quả. PostgreSQL 18 có skip scan khi `a` ít giá trị.

> [!question]- Index Only Scan là gì?
> Trả kết quả chỉ từ index khi mọi cột cần có trong index và visibility map cho phép bỏ qua heap.

> [!question]- Clustered và non-clustered index khác nhau thế nào?
> Clustered: dữ liệu bảng nằm trong chính index (InnoDB theo primary key, mỗi bảng một). PostgreSQL dùng heap, mọi index đều là secondary; lệnh `CLUSTER` chỉ sắp lại một lần.

## Tham khảo

- [PostgreSQL: Indexes](https://www.postgresql.org/docs/current/indexes.html)
- [PostgreSQL 18 release notes](https://www.postgresql.org/docs/release/18.0/)
- [MySQL: Optimization and Indexes](https://dev.mysql.com/doc/refman/9.7/en/optimization-indexes.html)

---

- Trước đó: [Function, procedure, trigger](14-functions-procedures-triggers.md)
- Tiếp theo: [Execution plan](16-execution-plan.md)
