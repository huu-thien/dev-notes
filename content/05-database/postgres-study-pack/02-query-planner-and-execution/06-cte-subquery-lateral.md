---
title: "CTE, subquery và LATERAL"
status: done
---

# CTE, subquery và LATERAL

> [!summary] Tóm tắt 30 giây
> - Từ bản 12, CTE không đệ quy, không side effect, dùng **một lần** thì được **inline**.
> - `MATERIALIZED` chặn inline, `NOT MATERIALIZED` ép inline.
> - `NOT IN` với NULL trả rỗng. Dùng `NOT EXISTS`.
> - `LATERAL` cho subquery trong `FROM` thấy cột của bảng đứng trước: "N row mới nhất mỗi nhóm".

## Mục lục

- [1. CTE: inline hay materialize](#1-cte-inline-hay-materialize)
- [2. Correlated và uncorrelated subquery](#2-correlated-và-uncorrelated-subquery)
- [3. IN, EXISTS, NOT IN](#3-in-exists-not-in)
- [4. LATERAL](#4-lateral)
- [5. CTE ghi dữ liệu](#5-cte-ghi-dữ-liệu)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. CTE: inline hay materialize

```sql
EXPLAIN ANALYZE WITH r AS (SELECT * FROM orders) SELECT * FROM r WHERE id = 10;
```

```text
 Index Scan using orders_pkey on orders  (actual rows=1 loops=1)
   Index Cond: (id = 10)
 Execution Time: 0.086 ms
```

CTE biến mất, điều kiện được đẩy xuống. Ép materialize:

```sql
WITH r AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM r WHERE id = 10;
```

```text
 CTE Scan on r  (actual rows=1 loops=1)
   Filter: (id = 10)
   Rows Removed by Filter: 199999
   CTE r
     ->  Seq Scan on orders  (actual rows=200000 loops=1)
 Execution Time: 173.671 ms
```

| CTE | Mặc định (bản 12+) |
|---|---|
| Dùng một lần, chỉ `SELECT`, không volatile | Inline |
| Dùng từ hai lần | Materialize |
| `WITH RECURSIVE`, có DML | Luôn chạy riêng |

Materialize **đúng chỗ** khi CTE đắt và dùng nhiều lần:

```sql
WITH s AS (SELECT tenant_id, count(*) c FROM tasks GROUP BY 1)
SELECT * FROM s WHERE c > (SELECT avg(c) FROM s);
```

```text
 CTE Scan on s
   CTE s
     ->  HashAggregate               ← tính MỘT lần
   InitPlan 2
     ->  Aggregate -> CTE Scan on s
```

## 2. Correlated và uncorrelated subquery

```sql
SELECT u.id,
       (SELECT count(*) FROM orders o
        WHERE o.user_id = u.id AND o.status = 'cancelled') AS cancelled
FROM users u WHERE u.id <= 100;
```

```text
 Index Only Scan using users_pkey on users u  (actual rows=100 loops=1)
   SubPlan 1
     ->  Aggregate  (actual rows=1 loops=100)
           ->  Bitmap Heap Scan on orders o ... (loops=100)
 Execution Time: 16.090 ms
```

`SubPlan` với `loops=100`: chạy lại cho mỗi row ngoài. Viết lại bằng join:

```sql
SELECT u.id, count(o.id)
FROM users u
LEFT JOIN orders o ON o.user_id = u.id AND o.status = 'cancelled'
WHERE u.id <= 100
GROUP BY u.id;
```

```text
 GroupAggregate
   ->  Sort
         ->  Hash Right Join
               ->  Seq Scan on orders o  (actual rows=15853)
 Execution Time: 53.596 ms
```

Ở đây bản **correlated nhanh hơn**: chỉ 100 user ngoài, mỗi lần tra index. Join phải quét cả `orders`. Không có quy tắc "subquery luôn chậm": xem số row và index.

Subquery không tham chiếu bên ngoài thì chạy một lần (`InitPlan` hoặc `hashed SubPlan`).

N+1 thật sự nằm ở **ứng dụng**: 1 query lấy danh sách rồi N query lấy chi tiết. Một câu SQL có subquery thì không tốn N lượt mạng.

## 3. IN, EXISTS, NOT IN

`IN (subquery)` và `EXISTS` thường cho cùng loại plan (semi join):

```text
SELECT * FROM users u
WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id AND o.status = 'pending');
 Hash Join  (actual rows=3251)
   ->  Seq Scan on users u
   ->  Hash -> HashAggregate (Group Key: o.user_id) -> Seq Scan on orders o
```

Phủ định thì khác hẳn:

```text
NOT EXISTS:  Nested Loop Anti Join
NOT IN:      Seq Scan on users u
               Filter: (NOT (hashed SubPlan 1))
```

Quan trọng hơn là **ngữ nghĩa với NULL**:

```sql
CREATE TABLE ni(x int);
INSERT INTO ni VALUES (1), (NULL);

SELECT count(*) FROM users WHERE id NOT IN (SELECT x FROM ni);
-- 0

SELECT count(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM ni WHERE ni.x = u.id);
-- 9999
```

`id NOT IN (1, NULL)` là `id <> 1 AND id <> NULL`, mà so với NULL cho `unknown`, nên không row nào qua.

Bản 19 chuyển `NOT IN` thành anti join khi chứng minh được không có NULL. Ngữ nghĩa NULL vẫn như cũ.

## 4. LATERAL

```sql
-- Payment mới nhất của mỗi đơn của user 42
SELECT o.id, lp.status
FROM orders o
JOIN LATERAL (
  SELECT p.status FROM payments p
  WHERE p.order_id = o.id
  ORDER BY p.created_at DESC
  LIMIT 1
) lp ON true
WHERE o.user_id = 42;
```

```text
 Nested Loop  (actual ... rows=13 loops=1)
   ->  Bitmap Heap Scan on orders o  (rows=13)
   ->  Limit  (actual ... rows=1 loops=13)
         ->  Sort (Sort Key: p.created_at DESC)
               ->  Index Scan using idx_payments_order on payments p
```

`LEFT JOIN LATERAL ... ON true` nếu muốn giữ cả đơn chưa có payment.

Top 3 hoạt động mỗi project, với index `(entity_type, entity_id, created_at DESC)`:

```sql
SELECT pr.id, al.action, al.created_at
FROM projects pr
CROSS JOIN LATERAL (
  SELECT action, created_at FROM activity_logs
  WHERE entity_type = 'project' AND entity_id = pr.id
  ORDER BY created_at DESC LIMIT 3
) al
WHERE pr.tenant_id = 7;
```

```text
 Nested Loop  (actual ... rows=30 loops=1)
   ->  Seq Scan on projects pr  (rows=10)
   ->  Limit  (rows=3 loops=10)
         ->  Index Scan using idx_al_entity on activity_logs
               Index Cond: ((entity_type = 'project') AND (entity_id = pr.id))
 Execution Time: 1.740 ms
```

Không còn Sort: index đã đúng thứ tự, `LIMIT 3` dừng sau 3 entry.

| Cách lấy "mới nhất mỗi nhóm" | Hợp khi |
|---|---|
| `LATERAL ... LIMIT` | Ít nhóm, mỗi nhóm nhiều row, có index |
| `DISTINCT ON (grp) ... ORDER BY grp, ts DESC` | Phần lớn row đều cần đọc, chỉ lấy 1 |
| `row_number() OVER (PARTITION BY ...)` | Cần top N và giữ cú pháp chuẩn SQL |

```sql
SELECT DISTINCT ON (p.order_id) p.order_id, p.status
FROM payments p JOIN orders o ON o.id = p.order_id
WHERE o.user_id = 42
ORDER BY p.order_id, p.created_at DESC;
```

## 5. CTE ghi dữ liệu

```sql
WITH moved AS (
  DELETE FROM processing_jobs
  WHERE status = 'succeeded' AND completed_at < now() - interval '30 days'
  RETURNING *
)
INSERT INTO audit_logs (event_id, action, target_table, target_id)
SELECT event_id, 'job_archived', 'processing_jobs', id FROM moved;
```

Các phần của `WITH` dùng **cùng một snapshot** và không thấy thay đổi của nhau qua bảng, chỉ qua `RETURNING`. Đừng update cùng một row hai lần trong một câu.

## 6. Lỗi thường gặp

❌ Dùng CTE để "tối ưu rào chắn" theo thói quen từ trước bản 12.
✅ Muốn rào thì ghi rõ `MATERIALIZED`.

❌ `NOT IN` trên cột nullable.
✅ `NOT EXISTS`.

❌ `JOIN payments` rồi ngạc nhiên đơn bị lặp.
✅ Đơn có nhiều payment. Dùng `LATERAL`, `DISTINCT ON`, hoặc aggregate trước khi join.

❌ Aggregate sau khi join hai quan hệ 1-nhiều (items và payments): tổng bị nhân lên.
✅ Aggregate từng nhánh trong subquery rồi join.

Dễ đọc và nhanh đôi khi xung đột: viết bản dễ đọc trước, chỉ viết lại khi `EXPLAIN` chỉ ra vấn đề, và ghi comment lý do.

## 7. Câu hỏi phỏng vấn

> [!question]- CTE có làm query chậm không?
> Từ bản 12 CTE dùng một lần được inline nên tương đương subquery. Chậm khi materialize làm mất khả năng đẩy điều kiện xuống.

> [!question]- Khi nào cần LATERAL?
> Khi subquery trong `FROM` phải tham chiếu row bên trái, ví dụ top-N mỗi nhóm hoặc gọi set-returning function theo từng row.

## Tham khảo

- [WITH Queries](https://www.postgresql.org/docs/current/queries-with.html)
- [LATERAL Subqueries](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-LATERAL)
- [Subquery Expressions](https://www.postgresql.org/docs/current/functions-subquery.html)

---

Trước: [Sort, hash, materialize](05-sorting-hashing-materialization.md) · Sau: [03: Indexing](../03-indexing/README.md)
