---
title: "Sort, hash và materialize"
status: done
---

# Sort, hash và materialize

> [!summary] Tóm tắt 30 giây
> - `ORDER BY`, `GROUP BY`, `DISTINCT`, `UNION`, window function đều có thể phải giữ dữ liệu trung gian.
> - Giới hạn bộ nhớ là `work_mem` **cho mỗi node**, không phải cho cả query.
> - Vượt giới hạn thì ghi file tạm: `external merge`, `Batches > 1`.
> - Index đúng thứ tự xoá được node Sort, nhất là khi có `LIMIT`.

## Mục lục

- [1. work_mem](#1-work_mem)
- [2. Ba kiểu sort](#2-ba-kiểu-sort)
- [3. Incremental Sort](#3-incremental-sort)
- [4. Group và distinct](#4-group-và-distinct)
- [5. UNION và UNION ALL](#5-union-và-union-all)
- [6. Materialize](#6-materialize)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. work_mem

| Tham số | Mặc định | Áp cho |
|---|---|---|
| `work_mem` | 4MB | Mỗi sort, hash, materialize |
| `hash_mem_multiplier` | 2.0 | Node hash được `work_mem × 2` |
| `maintenance_work_mem` | 64MB | `VACUUM`, `CREATE INDEX` |
| `temp_file_limit` | -1 | Trần file tạm mỗi process |

Một query có 3 sort chạy trên 100 connection với 2 worker có thể dùng gấp hàng trăm lần `work_mem`.

## 2. Ba kiểu sort

```sql
EXPLAIN ANALYZE SELECT id FROM orders ORDER BY total_cents;          -- work_mem 4MB
```

```text
 Sort  (actual time=219.777..267.570 rows=200000 loops=1)
   Sort Key: total_cents
   Sort Method: external merge  Disk: 5104kB
   Buffers: shared hit=1886, temp read=638 written=641
```

```sql
SET work_mem = '32MB';
```

```text
   Sort Method: quicksort  Memory: 13957kB
```

Để ý: trên đĩa 5 MB nhưng trong RAM cần gần 14 MB, vì biểu diễn trong bộ nhớ tốn hơn.

```sql
EXPLAIN ANALYZE SELECT id FROM orders ORDER BY total_cents LIMIT 20;  -- work_mem 4MB
```

```text
 Limit
   ->  Sort
         Sort Method: top-N heapsort  Memory: 26kB
         ->  Seq Scan on orders  (actual ... rows=200000 loops=1)
```

| Sort Method | Khi nào |
|---|---|
| `quicksort` | Vừa `work_mem` |
| `top-N heapsort` | Có `LIMIT N`, chỉ giữ N row tốt nhất |
| `external merge` | Không vừa, ghi đĩa |

`top-N` tiết kiệm bộ nhớ nhưng **vẫn đọc cả 200 000 row**. Muốn đọc 20 row phải có index theo thứ tự đó.

## 3. Incremental Sort

```sql
EXPLAIN ANALYZE SELECT * FROM orders ORDER BY created_at, id LIMIT 20;
```

Không có index: `Seq Scan` + `top-N heapsort`, khoảng 95 ms. Thêm index **chỉ trên `created_at`**:

```sql
CREATE INDEX idx_orders_created ON orders(created_at);
```

```text
 Limit  (actual time=0.129..0.136 rows=20 loops=1)
   ->  Incremental Sort
         Sort Key: created_at, id
         Presorted Key: created_at
         Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 26kB
         ->  Index Scan using idx_orders_created on orders  (actual ... rows=21 loops=1)
 Execution Time: 0.187 ms
```

**Incremental Sort** (bản 13+): input đã sắp theo tiền tố khoá thì chỉ sắp từng nhóm nhỏ, và dừng sớm được. Đọc 21 row thay vì 200 000.

## 4. Group và distinct

| Node | Cách làm | Bộ nhớ theo |
|---|---|---|
| `HashAggregate` | Hash theo khoá nhóm | Số **nhóm** |
| `GroupAggregate` | Đọc input đã sắp, gom liên tiếp | Rất ít (chi phí ở sort) |
| `Aggregate` | Không `GROUP BY` | Hằng số |

```text
EXPLAIN ANALYZE SELECT DISTINCT tenant_id FROM tasks;
 HashAggregate  (actual ... rows=100 loops=1)
   Batches: 1  Memory Usage: 24kB
```

100 nhóm từ 100 000 row: hash rất nhỏ. Nhiều nhóm mà bộ nhớ thiếu:

```sql
SET work_mem = '64kB';
EXPLAIN ANALYZE SELECT entity_id, count(*) FROM activity_logs GROUP BY entity_id;
```

```text
 GroupAggregate  (actual ... rows=80200 loops=1)
   ->  Sort
         Sort Method: external merge  Disk: 5944kB
```

Planner đổi sang sort vì dự đoán hash sẽ tràn. Từ bản 13, `HashAggregate` cũng **tự ghi đĩa** được, khi đó plan có `Batches` và `Disk Usage`.

`DISTINCT` thường là dấu hiệu join nhân bản row. Thay bằng `EXISTS`:

```sql
-- ❌ join rồi khử trùng
SELECT DISTINCT u.id FROM users u JOIN orders o ON o.user_id = u.id;
-- ✅ semi join
SELECT u.id FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id);
```

## 5. UNION và UNION ALL

```text
SELECT id FROM users UNION SELECT user_id FROM orders;
 HashAggregate  (actual rows=10000)
   ->  Append  (actual rows=210000)            ~107 ms

SELECT id FROM users UNION ALL SELECT user_id FROM orders;
 Append  (actual rows=210000)                  ~28 ms
```

`UNION` phải khử trùng. Biết chắc không trùng hoặc chấp nhận trùng thì dùng `UNION ALL`.

## 6. Materialize

Node `Materialize` cache output của con để đọc lại nhiều lần, thường ở phía trong Nested Loop không có index:

```text
->  Materialize  (actual ... loops=5000)
      ->  Seq Scan on small_table  (actual ... loops=1)
```

`loops=1` ở con cho thấy nó chỉ được tính một lần. Đây là tối ưu, không phải lỗi. `CTE Scan` là chuyện khác, xem [CTE](06-cte-subquery-lateral.md).

Window function cần input sắp theo `PARTITION BY, ORDER BY`. Index `(partition_col, order_col)` bỏ được Sort.

| Lớn theo số row | Lớn theo độ rộng row |
|---|---|
| Thời gian sort, số batch | Bộ nhớ mỗi row, kích thước file tạm |

Vì vậy đừng `SELECT *` trong query có sort hoặc hash lớn.

## 7. Lỗi thường gặp

❌ Tăng `work_mem` toàn cục theo một query báo cáo.
✅
```sql
BEGIN;
SET LOCAL work_mem = '256MB';
SELECT ...;
COMMIT;
```

❌ `ORDER BY random() LIMIT 1` trên bảng lớn.
✅ Sort cả bảng. Dùng `TABLESAMPLE` hoặc chọn theo khoá ngẫu nhiên.

❌ Phân trang `OFFSET 100000`.
✅ Vẫn phải tạo ra 100 000 row rồi bỏ. Dùng [keyset pagination](../03-indexing/02-multicolumn-covering-and-order.md#5-keyset-pagination).

Theo dõi file tạm:

```sql
SELECT datname, temp_files, pg_size_pretty(temp_bytes) FROM pg_stat_database;
SET log_temp_files = 0;  -- ghi log mọi file tạm (cần quyền)
```

## 8. Câu hỏi phỏng vấn

> [!question]- `work_mem = 4MB` nghĩa là query dùng tối đa 4 MB?
> Không. Mỗi node sort/hash, mỗi worker, đều được ngần đó, hash còn nhân `hash_mem_multiplier`.

> [!question]- Làm sao bỏ Sort khỏi `WHERE user_id=? ORDER BY created_at DESC LIMIT 20`?
> Index `(user_id, created_at DESC)`.

## Tham khảo

- [Resource Consumption](https://www.postgresql.org/docs/current/runtime-config-resource.html)
- [Indexes and ORDER BY](https://www.postgresql.org/docs/current/indexes-ordering.html)
- [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)

---

Trước: [Join strategies](04-join-strategies.md) · Sau: [CTE, subquery, LATERAL](06-cte-subquery-lateral.md)
