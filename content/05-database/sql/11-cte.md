---
title: "CTE và truy vấn đệ quy"
status: done
---

# CTE và truy vấn đệ quy

> [!summary] Tóm tắt 30 giây
> - `WITH ten AS (...)` đặt tên cho một kết quả trung gian, dùng trong **một câu lệnh**.
> - PostgreSQL 12+ có thể **gộp** CTE vào query chính; ép bằng `MATERIALIZED` / `NOT MATERIALIZED`.
> - `WITH RECURSIVE` = phần **neo** + phần **đệ quy**, lặp đến khi không sinh thêm dòng.
> - Dữ liệu có chu trình phải chặn, nếu không query chạy mãi.

## Mục lục

- [1. CTE cơ bản](#1-cte-cơ-bản)
- [2. Materialized hay inline](#2-materialized-hay-inline)
- [3. CTE ghi dữ liệu](#3-cte-ghi-dữ-liệu)
- [4. Đệ quy hoạt động thế nào](#4-đệ-quy-hoạt-động-thế-nào)
- [5. Duyệt cây](#5-duyệt-cây)
- [6. Chu trình, độ sâu, SEARCH và CYCLE](#6-chu-trình-độ-sâu-search-và-cycle)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. CTE cơ bản

```sql
WITH order_total AS (
  SELECT order_id, sum(qty * unit_price) AS total
  FROM order_items
  GROUP BY order_id
),
customer_spend AS (
  SELECT o.customer_id, sum(t.total) AS spend
  FROM orders o
  JOIN order_total t ON t.order_id = o.id
  WHERE o.status = 'paid'
  GROUP BY o.customer_id
)
SELECT coalesce(c.name, '(vãng lai)') AS name, s.spend
FROM customer_spend s
LEFT JOIN customers c ON c.id = s.customer_id
ORDER BY s.spend DESC;
```

Kết quả:

```text
    name    |  spend
------------+----------
 An         | 31500000
 (vãng lai) |   900000
(2 rows)
```

CTE sau dùng được CTE trước. Đọc từ trên xuống dễ hơn subquery lồng nhiều tầng.

## 2. Materialized hay inline

| CTE | Mặc định của PostgreSQL 12+ |
|---|---|
| Không đệ quy, không side effect, dùng **một** lần | Gộp vào query cha (inline), điều kiện lọc được đẩy xuống |
| Dùng **nhiều** lần | Tính một lần, lưu tạm (materialize) |
| Đệ quy hoặc có ghi dữ liệu | Luôn chạy riêng |

```sql
WITH x AS MATERIALIZED (SELECT ...)      -- tính một lần, làm "hàng rào" tối ưu
WITH x AS NOT MATERIALIZED (SELECT ...)  -- cho phép đẩy điều kiện vào
```

```sql
SET enable_seqscan = off;   -- chỉ để thấy rõ trên bảng tí hon
EXPLAIN (COSTS OFF) WITH x AS (SELECT * FROM orders) SELECT * FROM x WHERE id = 101;
EXPLAIN (COSTS OFF) WITH x AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM x WHERE id = 101;
```

Kết quả:

```text
               QUERY PLAN
----------------------------------------
 Index Scan using orders_pkey on orders
   Index Cond: (id = 101)
(2 rows)

         QUERY PLAN
----------------------------
 CTE Scan on x
   Filter: (id = 101)
   CTE x
     ->  Seq Scan on orders
(4 rows)
```

Bản inline dùng được index trên `id`; bản materialized đọc hết `orders` rồi mới lọc.

## 3. CTE ghi dữ liệu

PostgreSQL cho `INSERT` / `UPDATE` / `DELETE ... RETURNING` trong CTE (MySQL không). Ví dụ chuyển đơn hủy sang bảng lưu trữ trong **một câu lệnh**:

```sql
CREATE TABLE orders_archive (LIKE orders);
WITH moved AS (
  DELETE FROM orders WHERE status = 'cancelled' RETURNING *
)
INSERT INTO orders_archive SELECT * FROM moved;
SELECT id, status FROM orders_archive;
```

Kết quả:

```text
 id  |  status
-----+-----------
 105 | cancelled
(1 row)
```

Các CTE ghi và query chính chạy trên **cùng một snapshot**: phần này không thấy thay đổi của phần kia qua bảng, chỉ truyền nhau qua `RETURNING`.

## 4. Đệ quy hoạt động thế nào

```sql
WITH RECURSIVE t(n) AS (
  SELECT 1                       -- neo
  UNION ALL
  SELECT n + 1 FROM t WHERE n < 5   -- đệ quy
)
SELECT * FROM t;
```

Kết quả:

```text
 n
---
 1
 2
 3
 4
 5
(5 rows)
```

```mermaid
flowchart TD
    A["Chạy phần neo, đưa vào kết quả và working table"] --> B["Chạy phần đệ quy trên working table"]
    B --> C{"Có dòng mới?"}
    C -- "có" --> D["Thêm vào kết quả, thay working table bằng dòng mới"] --> B
    C -- "không" --> E["Kết thúc"]
```

Mỗi vòng, tên CTE trong phần đệ quy chỉ chứa các dòng **của vòng trước**, không phải toàn bộ kết quả. Thực chất đây là phép lặp.

`UNION` (không `ALL`) loại dòng trùng với những dòng đã có, cũng là một cách chặn lặp.

## 5. Duyệt cây

Từ gốc xuống lá:

```sql
WITH RECURSIVE tree AS (
  SELECT id, name, 1 AS depth, name AS path
  FROM categories WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.name, t.depth + 1, t.path || ' > ' || c.name
  FROM categories c
  JOIN tree t ON c.parent_id = t.id
)
SELECT repeat('  ', depth - 1) || name AS cay, depth, path
FROM tree
ORDER BY path;
```

Kết quả:

```text
    cay     | depth |            path
------------+-------+-----------------------------
 Sách       |     1 | Sách
 Điện tử    |     1 | Điện tử
   Máy tính |     2 | Điện tử > Máy tính
     Laptop |     3 | Điện tử > Máy tính > Laptop
   Phụ kiện |     2 | Điện tử > Phụ kiện
(5 rows)
```

Từ một nút lên gốc (breadcrumb):

```sql
WITH RECURSIVE up AS (
  SELECT id, name, parent_id, 0 AS level FROM categories WHERE id = 3
  UNION ALL
  SELECT c.id, c.name, c.parent_id, up.level + 1
  FROM categories c JOIN up ON c.id = up.parent_id
)
SELECT string_agg(name, ' > ' ORDER BY level DESC) FROM up;
```

Kết quả:

```text
         string_agg
-----------------------------
 Điện tử > Máy tính > Laptop
(1 row)
```

Tổng theo cả cây con: mọi sản phẩm thuộc "Điện tử" và con cháu.

```sql
WITH RECURSIVE sub AS (
  SELECT id FROM categories WHERE id = 1
  UNION ALL
  SELECT c.id FROM categories c JOIN sub ON c.parent_id = sub.id
)
SELECT count(*) AS so_san_pham, sum(p.price * p.stock) AS gia_tri_ton
FROM products p JOIN sub ON p.category_id = sub.id;
```

Kết quả:

```text
 so_san_pham | gia_tri_ton
-------------+-------------
           3 |   216000000
(1 row)
```

Index trên `categories (parent_id)` để mỗi vòng không phải quét cả bảng.

## 6. Chu trình, độ sâu, SEARCH và CYCLE

```sql
CREATE TABLE edges (src int, dst int);
INSERT INTO edges VALUES (1, 2), (2, 3), (3, 1);

WITH RECURSIVE walk AS (
  SELECT src, dst FROM edges WHERE src = 1
  UNION ALL
  SELECT e.src, e.dst FROM edges e JOIN walk w ON e.src = w.dst
) CYCLE src SET is_cycle USING path
SELECT * FROM walk;
```

Kết quả:

```text
 src | dst | is_cycle |       path
-----+-----+----------+-------------------
   1 |   2 | f        | {(1)}
   2 |   3 | f        | {(1),(2)}
   3 |   1 | f        | {(1),(2),(3)}
   1 |   2 | t        | {(1),(2),(3),(1)}
(4 rows)
```

`CYCLE` và `SEARCH` có từ PostgreSQL 14:

```sql
... ) SEARCH DEPTH FIRST BY id SET ordercol
SELECT * FROM tree ORDER BY ordercol;
```

Cách viết tay (chạy ở mọi database): giữ mảng hoặc chuỗi đường đi và loại nút đã thăm; thêm `WHERE depth < 20` làm chốt an toàn. MySQL giới hạn bằng `cte_max_recursion_depth` (mặc định 1000).

## 7. Lỗi thường gặp

- ❌ Thiếu điều kiện dừng trên dữ liệu có chu trình. ✅ `CYCLE` hoặc giới hạn độ sâu, kèm `statement_timeout`.
- ❌ Kiểu cột ở phần neo và phần đệ quy lệch nhau (`varchar(10)` rồi nối dài). ✅ Ép kiểu ở phần neo (`name::text`).
- ❌ Tin rằng CTE luôn cache kết quả. ✅ Từ PostgreSQL 12 nó có thể được inline.
- ❌ Dùng lại CTE ở câu lệnh sau. ✅ CTE chỉ sống trong một câu; cần lâu hơn thì temp table hoặc view.

## 8. Câu hỏi phỏng vấn

> [!question]- CTE khác subquery thế nào?
> Về kết quả thường như nhau. CTE có tên, tham chiếu được nhiều lần và hỗ trợ đệ quy.

> [!question]- CTE có nhanh hơn không?
> Không tự động. Tùy planner inline hay materialize.

> [!question]- Lấy toàn bộ cấp dưới của một quản lý?
> `WITH RECURSIVE` bắt đầu từ người đó, join `employees.manager_id` với dòng của vòng trước.

## Tham khảo

- [PostgreSQL: WITH Queries](https://www.postgresql.org/docs/current/queries-with.html)
- [MySQL: WITH (CTE)](https://dev.mysql.com/doc/refman/9.7/en/with.html)

---

- Trước đó: [Subquery](10-subqueries.md)
- Tiếp theo: [Window function](12-window-functions.md)
