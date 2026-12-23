---
title: "Subquery"
status: done
---

# Subquery

> [!summary] Tóm tắt 30 giây
> - Subquery là query lồng trong query khác, đặt trong ngoặc.
> - Phân loại theo kết quả: **scalar** (một giá trị), một cột nhiều dòng, một dòng, cả bảng.
> - **Correlated** subquery dùng cột của query ngoài.
> - Kiểm tra tồn tại dùng `EXISTS`; phủ định dùng `NOT EXISTS`, tránh `NOT IN` khi có thể gặp `NULL`.

## Mục lục

- [1. Scalar subquery](#1-scalar-subquery)
- [2. IN, ANY, ALL](#2-in-any-all)
- [3. EXISTS và NOT EXISTS](#3-exists-và-not-exists)
- [4. Bẫy NOT IN với NULL](#4-bẫy-not-in-với-null)
- [5. Correlated subquery](#5-correlated-subquery)
- [6. Subquery trong FROM và LATERAL](#6-subquery-trong-from-và-lateral)
- [7. Subquery, JOIN hay CTE](#7-subquery-join-hay-cte)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Scalar subquery

Trả đúng một cột, tối đa một dòng. Không dòng nào thì là `NULL`, hai dòng trở lên thì lỗi.

```sql
SELECT name, price
FROM products
WHERE price > (SELECT avg(price) FROM products);
```

Kết quả:

```text
    name    |  price
------------+----------
 Laptop Pro | 30000000
(1 row)
```

```sql
SELECT order_id, sum(qty * unit_price) AS tong
FROM order_items
GROUP BY order_id
HAVING sum(qty * unit_price) > (
  SELECT avg(t) FROM (SELECT sum(qty * unit_price) AS t FROM order_items GROUP BY order_id) x
);
```

Kết quả:

```text
 order_id |   tong
----------+----------
      101 | 30600000
      105 | 30000000
(2 rows)
```

```sql
SELECT (SELECT id FROM orders WHERE customer_id = 1) AS oops;
```

Kết quả:

```text
ERROR:  more than one row returned by a subquery used as an expression
```

## 2. IN, ANY, ALL

```sql
SELECT name FROM customers
WHERE id IN (SELECT customer_id FROM orders WHERE status = 'paid');
SELECT name, price FROM products
WHERE price >= ALL (SELECT price FROM products);
SELECT name FROM products
WHERE price > ANY (SELECT price FROM products WHERE category_id = 4)
ORDER BY id;
```

Kết quả:

```text
 name
------
 An
(1 row)

    name    |  price
------------+----------
 Laptop Pro | 30000000
(1 row)

    name
------------
 Laptop Pro
 Bàn phím
(2 rows)
```

- `x IN (...)` là `x = ANY (...)`.
- `> ALL` trên tập rỗng là `TRUE`; `> ANY` trên tập rỗng là `FALSE`.

So sánh cả bộ cột:

```sql
SELECT id, customer_id FROM orders
WHERE (customer_id, created_at) IN (
  SELECT customer_id, max(created_at) FROM orders GROUP BY customer_id
)
ORDER BY id;
```

Kết quả:

```text
 id  | customer_id
-----+-------------
 102 |           1
 103 |           2
 105 |           4
(3 rows)
```

## 3. EXISTS và NOT EXISTS

`EXISTS` chỉ quan tâm **có dòng hay không**, dừng ngay khi thấy dòng đầu. Nội dung `SELECT` bên trong không quan trọng.

```sql
SELECT name FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
SELECT name FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

Kết quả:

```text
 name
------
 An
 Bình
 Dũng
(3 rows)

 name
------
 Chi
(1 row)
```

"Khách đã mua **tất cả** phụ kiện" (phép chia quan hệ): không tồn tại phụ kiện nào mà khách chưa mua.

```sql
SELECT c.name
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM products p
  WHERE p.category_id = 4
    AND NOT EXISTS (
      SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.customer_id = c.id AND i.product_id = p.id
    )
);
```

Kết quả:

```text
 name
------
 An
 Bình
(2 rows)
```

## 4. Bẫy NOT IN với NULL

`orders.customer_id` có một `NULL` (khách vãng lai).

```sql
SELECT name FROM customers
WHERE id NOT IN (SELECT customer_id FROM orders);
```

Kết quả:

```text
 name
------
(0 rows)
```

Rỗng, dù Chi chưa có đơn. `3 NOT IN (1, 2, NULL)` là `3<>1 AND 3<>2 AND 3<>NULL`, vế cuối `UNKNOWN` nên cả biểu thức không bao giờ `TRUE`.

```sql
SELECT name FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

Kết quả:

```text
 name
------
 Chi
(1 row)
```

Ngoài đúng đắn, PostgreSQL biến `NOT EXISTS` thành **anti join**, còn `NOT IN (subquery)` trên cột có thể `NULL` không được biến đổi như vậy và dễ chậm trên tập lớn.

## 5. Correlated subquery

Subquery tham chiếu dòng ngoài, về logic chạy lại cho từng dòng.

```sql
SELECT p.name, p.category_id, p.price
FROM products p
WHERE p.price = (SELECT max(price) FROM products x WHERE x.category_id = p.category_id)
ORDER BY p.id;
```

Kết quả:

```text
    name    | category_id |  price
------------+-------------+----------
 Laptop Pro |           3 | 30000000
 Bàn phím   |           4 |   900000
 Sách SQL   |           5 |   200000
(3 rows)
```

```sql
SELECT c.name,
       (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS so_don,
       (SELECT max(created_at)::date FROM orders o WHERE o.customer_id = c.id) AS don_cuoi
FROM customers c
ORDER BY c.id;
```

Kết quả:

```text
 name | so_don |  don_cuoi
------+--------+------------
 An   |      2 | 2026-05-03
 Bình |      1 | 2026-05-03
 Chi  |      0 | NULL
 Dũng |      1 | 2026-05-06
(4 rows)
```

Gọn khi cần một, hai giá trị. Cần nhiều cột từ cùng tập con thì dùng `LATERAL` hoặc join với bảng đã gom sẵn. Trên tập lớn, hãy kiểm tra plan: node `SubPlan` với `loops` lớn là dấu hiệu chạy lặp.

## 6. Subquery trong FROM và LATERAL

Subquery trong `FROM` là một bảng tạm trong câu query (derived table). PostgreSQL trước bản 16 bắt buộc đặt alias; MySQL luôn bắt buộc.

```sql
SELECT c.name, t.so_don
FROM customers c
JOIN (SELECT customer_id, count(*) AS so_don FROM orders GROUP BY customer_id) t
  ON t.customer_id = c.id
ORDER BY c.id;
```

Kết quả:

```text
 name | so_don
------+--------
 An   |      2
 Bình |      1
 Dũng |      1
(3 rows)
```

`LATERAL` cho subquery dùng cột của bảng đứng trước, hợp cho top N mỗi nhóm:

```sql
SELECT c.name, t.id, t.created_at::date
FROM customers c
CROSS JOIN LATERAL (
  SELECT id, created_at FROM orders o
  WHERE o.customer_id = c.id
  ORDER BY created_at DESC
  LIMIT 1
) t
ORDER BY c.id;
```

Kết quả:

```text
 name | id  | created_at
------+-----+------------
 An   | 102 | 2026-05-03
 Bình | 103 | 2026-05-03
 Dũng | 105 | 2026-05-06
(3 rows)
```

MySQL hỗ trợ `LATERAL` từ 8.0.14.

## 7. Subquery, JOIN hay CTE

| Cần gì | Chọn |
|---|---|
| Cột từ cả hai bảng | `JOIN` |
| Chỉ kiểm tra có / không | `EXISTS` / `NOT EXISTS` |
| Một giá trị tổng hợp so sánh | Scalar subquery |
| Chia query dài thành bước đọc được | [CTE](11-cte.md) |
| Top N mỗi nhóm | `LATERAL` hoặc [window function](12-window-functions.md) |

Planner thường **flatten** subquery thành join, nên viết theo ý nghĩa rồi đo. Đọc thêm: [CTE, subquery, LATERAL trong PostgreSQL](../postgres-study-pack/02-query-planner-and-execution/06-cte-subquery-lateral.md).

## 8. Câu hỏi phỏng vấn

> [!question]- Correlated subquery khác gì subquery thường?
> Nó tham chiếu cột của query ngoài nên phụ thuộc từng dòng. Subquery thường tính được độc lập một lần.

> [!question]- IN hay EXISTS nhanh hơn?
> Trong PostgreSQL thường ra cùng plan semi join. Khác biệt thật nằm ở `NOT IN` và `NOT EXISTS` khi có `NULL`.

> [!question]- Tìm lương cao thứ hai?
> `SELECT max(salary) FROM employees WHERE salary < (SELECT max(salary) FROM employees);` hoặc `dense_rank()`.

## Tham khảo

- [PostgreSQL: Subquery Expressions](https://www.postgresql.org/docs/current/functions-subquery.html)
- [PostgreSQL: LATERAL Subqueries](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-LATERAL)

---

- Trước đó: [Aggregate](09-aggregate-group-by-having.md)
- Tiếp theo: [CTE và đệ quy](11-cte.md)
