---
title: "Join pattern: semi-join, anti-join, self-join và bẫy nhân dòng"
status: done
---

# Join pattern: semi-join, anti-join, self-join và bẫy nhân dòng

> [!summary] Tóm tắt 30 giây
> - "Có tồn tại dòng liên quan không" thì dùng `EXISTS`, không dùng `JOIN` rồi `DISTINCT`.
> - "Không tồn tại" thì dùng `NOT EXISTS`. `NOT IN` với subquery có `NULL` trả về **rỗng**.
> - Join 1-nhiều làm dòng phía 1 bị **lặp**, `sum()` cộng trùng. Gom trước rồi mới join.
> - Cú pháp các loại join: [JOIN trong phần SQL](../../sql/07-joins.md).

## Mục lục

- [1. Dữ liệu ví dụ](#1-dữ-liệu-ví-dụ)
- [2. FULL, CROSS và self-join](#2-full-cross-và-self-join)
- [3. Semi-join và anti-join](#3-semi-join-và-anti-join)
- [4. Bẫy NOT IN](#4-bẫy-not-in)
- [5. Bẫy nhân dòng](#5-bẫy-nhân-dòng)
- [6. Điều kiện ở ON hay WHERE](#6-điều-kiện-ở-on-hay-where)
- [7. Planner chạy join thế nào](#7-planner-chạy-join-thế-nào)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Dữ liệu ví dụ

```sql
CREATE TEMP TABLE dept (id int, name text);
CREATE TEMP TABLE emp  (id int, name text, dept_id int, manager_id int);
INSERT INTO dept VALUES (1,'Eng'), (2,'Sales'), (3,'HR');
INSERT INTO emp  VALUES (1,'An',1,NULL), (2,'Binh',1,1), (3,'Chi',2,1), (4,'Dung',NULL,2);
```

## 2. FULL, CROSS và self-join

`FULL JOIN` giữ cả hai phía, bên thiếu là `NULL`: nhân viên chưa có phòng **và** phòng chưa có ai. Hữu ích khi đối soát hai nguồn dữ liệu.

```sql
SELECT e.name, d.name AS dept FROM emp e FULL JOIN dept d ON d.id = e.dept_id ORDER BY e.id, d.id;
```

```text
 name | dept
 An   | Eng
 Binh | Eng
 Chi  | Sales
 Dung |
      | HR
```

`CROSS JOIN` tạo tích Descartes (4 × 3 = 12 dòng). Dùng có chủ đích để sinh đủ tổ hợp (mọi ngày × mọi sản phẩm) trước khi `LEFT JOIN` dữ liệu thật.

**Self-join** nối bảng với chính nó:

```sql
SELECT e.name, m.name AS manager FROM emp e LEFT JOIN emp m ON m.id = e.manager_id ORDER BY e.id;
-- An | NULL, Binh | An, Chi | An, Dung | Binh
```

Cây nhiều tầng thì dùng [recursive CTE](02-lateral-and-set-returning-patterns.md#5-recursive-cte).

## 3. Semi-join và anti-join

**Semi-join**: lấy dòng bên trái **nếu** có ít nhất một dòng khớp, mỗi dòng chỉ một lần.

```sql
SELECT name FROM dept d WHERE EXISTS (SELECT 1 FROM emp e WHERE e.dept_id = d.id);  -- Eng, Sales
```

**Anti-join**: lấy dòng **không** có dòng khớp.

```sql
SELECT name FROM dept d WHERE NOT EXISTS (SELECT 1 FROM emp e WHERE e.dept_id = d.id); -- HR
```

`EXPLAIN` hiển thị đúng tên thuật toán:

```text
Hash Right Anti Join
  Hash Cond: (o.user_id = u.id)
  ->  Seq Scan on orders o
  ->  Hash
        ->  Seq Scan on users u
```

(cho `users` không có đơn nào). `LEFT JOIN ... WHERE o.id IS NULL` cũng ra anti-join, nhưng `NOT EXISTS` nói rõ ý định hơn.

## 4. Bẫy NOT IN

```sql
SELECT name FROM dept WHERE id NOT IN (SELECT dept_id FROM emp);
-- (0 dòng), dù HR không có ai
```

`Dung` có `dept_id = NULL`. `3 NOT IN (1, 2, NULL)` cho ra `NULL` (không biết), và `WHERE` loại mọi thứ không phải `TRUE`. Ngoài ra `NOT IN (subquery)` thường không được biến thành anti-join nên chậm trên tập lớn.

❌ `NOT IN (SELECT cột_có_thể_null ...)` · ✅ `NOT EXISTS`

## 5. Bẫy nhân dòng

```sql
SELECT o.id, o.total_cents, sum(o.total_cents) AS wrong_total
FROM orders o JOIN order_items i ON i.order_id = o.id
WHERE o.id = 2 GROUP BY o.id;
--  id | total_cents | wrong_total
--   2 |         200 |         400     ← đơn có 2 item nên bị cộng 2 lần
```

✅ Gom phía "nhiều" trước:

```sql
SELECT o.id, o.total_cents, i.item_count, i.items_total
FROM orders o
LEFT JOIN (
  SELECT order_id, count(*) AS item_count, sum(quantity * unit_price_cents) AS items_total
  FROM order_items GROUP BY order_id
) i ON i.order_id = o.id;
```

Nếu chỉ cần vài đơn, `LEFT JOIN LATERAL` gom đúng những đơn đó thay vì gom cả bảng ([bài sau](02-lateral-and-set-returning-patterns.md)). Join **hai** bảng con cùng lúc (items và payments) còn nhân chéo lên nhau: mỗi nhánh gom riêng.

## 6. Điều kiện ở ON hay WHERE

```sql
-- giữ mọi user, chỉ ghép đơn đã paid
SELECT u.id, o.id FROM users u LEFT JOIN orders o ON o.user_id = u.id AND o.status = 'paid';

-- user không có đơn paid bị loại: LEFT JOIN đã thành INNER JOIN
SELECT u.id, o.id FROM users u LEFT JOIN orders o ON o.user_id = u.id WHERE o.status = 'paid';
```

## 7. Planner chạy join thế nào

Cách viết SQL (join logic) tách khỏi thuật toán (Nested Loop, Hash Join, Merge Join). Planner chọn theo ước lượng và index. Index trên cột foreign key phía "nhiều" **không** được tạo tự động. Chi tiết: [join strategies](../02-query-planner-and-execution/04-join-strategies.md).

## 8. Câu hỏi phỏng vấn

> [!question]- `JOIN` + `DISTINCT` và `EXISTS` khác gì?
> `JOIN` tạo mọi cặp khớp rồi mới khử trùng. `EXISTS` dừng ở dòng khớp đầu tiên và không nhân dòng.

> [!question]- Vì sao `NOT IN` trả về rỗng?
> Subquery có `NULL` làm kết quả so sánh thành unknown với mọi dòng.

> [!question]- Báo cáo doanh thu bị gấp đôi sau khi join thêm bảng?
> Fan-out. Gom từng bảng con theo khoá trước khi join.

## Tham khảo

- [Table expressions](https://www.postgresql.org/docs/current/queries-table-expressions.html)
- [Subquery expressions](https://www.postgresql.org/docs/current/functions-subquery.html)

---

⬅️ Trước: [Failover, timeout và anti-pattern](../08-connection-management/05-failover-timeouts-and-connection-management-anti-patterns.md) · ➡️ Sau: [LATERAL, set-returning function và CTE](02-lateral-and-set-returning-patterns.md)
