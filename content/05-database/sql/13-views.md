---
title: "View và materialized view"
status: done
---

# View và materialized view

> [!summary] Tóm tắt 30 giây
> - **View** là câu query được đặt tên. Không lưu dữ liệu, mỗi lần đọc chạy lại.
> - **Materialized view** lưu kết quả ra đĩa, đọc nhanh nhưng **cũ** cho đến khi `REFRESH`.
> - View đơn giản ghi được. View dùng để giới hạn cột, dòng người dùng được thấy.

## Mục lục

- [1. View](#1-view)
- [2. View ghi được và CHECK OPTION](#2-view-ghi-được-và-check-option)
- [3. View và phân quyền](#3-view-và-phân-quyền)
- [4. Materialized view](#4-materialized-view)
- [5. So sánh](#5-so-sánh)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. View

```sql
CREATE VIEW order_totals AS
SELECT o.id, o.customer_id, o.status, sum(i.qty * i.unit_price) AS total
FROM orders o
JOIN order_items i ON i.order_id = o.id
GROUP BY o.id;

SELECT * FROM order_totals WHERE total > 1000000 ORDER BY id;
```

Kết quả:

```text
 id  | customer_id |  status   |  total
-----+-------------+-----------+----------
 101 |           1 | paid      | 30600000
 103 |           2 | new       |  1200000
 105 |           4 | cancelled | 30000000
(3 rows)
```

Planner "mở" view ra thành query gốc rồi tối ưu chung, nên view **không tự làm query nhanh hơn hay chậm hơn**. Điều kiện ngoài thường được đẩy được vào trong.

```sql
CREATE OR REPLACE VIEW order_totals AS ...;   -- chỉ được thêm cột ở cuối, không đổi tên/kiểu cột cũ
DROP VIEW order_totals;
```

`SELECT *` trong định nghĩa view được mở rộng thành danh sách cột **lúc tạo**: cột thêm sau vào bảng không tự xuất hiện.

## 2. View ghi được và CHECK OPTION

View chọn từ **một** bảng, không `DISTINCT`, `GROUP BY`, aggregate, window, `LIMIT`, set operation thì `INSERT` / `UPDATE` / `DELETE` được trực tiếp.

```sql
CREATE VIEW hanoi_customers AS
SELECT * FROM customers WHERE city = 'Hà Nội'
WITH CHECK OPTION;

UPDATE hanoi_customers SET name = 'An N.' WHERE id = 1 RETURNING id, name;
UPDATE hanoi_customers SET city = 'Huế' WHERE id = 1;
```

Kết quả:

```text
 id | name
----+-------
  1 | An N.
(1 row)

ERROR:  new row violates check option for view "hanoi_customers"
DETAIL:  Failing row contains (1, An N., an@example.com, Huế, null, 2026-01-05 09:00:00+07).
```

`WITH CHECK OPTION` chặn ghi ra dòng mà view không còn thấy. View phức tạp muốn ghi phải dùng `INSTEAD OF` trigger.

## 3. View và phân quyền

```sql
DROP ROLE IF EXISTS support;
CREATE ROLE support;
CREATE VIEW customer_public AS SELECT id, name, city FROM customers;
GRANT SELECT ON customer_public TO support;
SET ROLE support;
SELECT * FROM customer_public WHERE id = 1;
SELECT email FROM customers;
RESET ROLE;
REVOKE ALL ON customer_public FROM support;
DROP ROLE support;
```

Kết quả:

```text
NOTICE:  role "support" does not exist, skipping
 id | name  |  city
----+-------+--------
  1 | An N. | Hà Nội
(1 row)

ERROR:  permission denied for table customers
```

Mặc định view kiểm tra quyền trên bảng gốc theo **chủ view**. Nếu dựa vào Row Level Security, khai báo `WITH (security_invoker = true)` (PostgreSQL 15+) để kiểm tra theo người gọi. View dùng để lọc dữ liệu nhạy cảm nên thêm `security_barrier`, tránh hàm của người dùng nhìn thấy dòng bị lọc.

## 4. Materialized view

```sql
CREATE MATERIALIZED VIEW daily_revenue AS
SELECT date_trunc('day', o.created_at)::date AS day, sum(i.qty * i.unit_price) AS revenue
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'paid'
GROUP BY 1;

SELECT * FROM daily_revenue ORDER BY day;
UPDATE orders SET status = 'paid' WHERE id = 103;
SELECT count(*) AS truoc_refresh FROM daily_revenue;
SELECT * FROM daily_revenue WHERE day = '2026-05-03';
REFRESH MATERIALIZED VIEW daily_revenue;
SELECT * FROM daily_revenue WHERE day = '2026-05-03';
```

Kết quả:

```text
    day     | revenue
------------+----------
 2026-05-01 | 30600000
 2026-05-03 |   900000
 2026-05-04 |   900000
(3 rows)

 truoc_refresh
---------------
             3
(1 row)

    day     | revenue
------------+---------
 2026-05-03 |  900000
(1 row)

    day     | revenue
------------+---------
 2026-05-03 | 2100000
(1 row)
```

`REFRESH` tính lại **toàn bộ** và khóa `ACCESS EXCLUSIVE`, chặn người đọc. Bản `CONCURRENTLY` cho đọc trong lúc refresh, cần một unique index:

```sql
CREATE MATERIALIZED VIEW stock_by_category AS
SELECT category_id, sum(stock) AS stock FROM products GROUP BY category_id;
REFRESH MATERIALIZED VIEW CONCURRENTLY stock_by_category;
CREATE UNIQUE INDEX ON stock_by_category (category_id);
REFRESH MATERIALIZED VIEW CONCURRENTLY stock_by_category;
SELECT count(*) FROM stock_by_category;
```

Kết quả:

```text
ERROR:  cannot refresh materialized view "public.stock_by_category" concurrently
HINT:  Create a unique index with no WHERE clause on one or more columns of the materialized view.
 count
-------
     3
(1 row)
```

PostgreSQL không tự refresh: dùng cron, `pg_cron` hoặc job của ứng dụng. MySQL (bản Community) không có materialized view, phải tự làm bằng bảng tổng hợp.

## 5. So sánh

| | View | Materialized view | Bảng tổng hợp tự duy trì |
|---|---|---|---|
| Lưu dữ liệu | Không | Có | Có |
| Độ mới | Luôn mới | Đến lần refresh cuối | Tùy cơ chế cập nhật |
| Index | Dùng index bảng gốc | Tự đánh index | Tự đánh index |
| Cập nhật tăng dần | — | Không có sẵn | Tự viết (trigger, job) |

## 6. Lỗi thường gặp

- ❌ Lồng view trên view nhiều tầng: kéo theo join thừa, khó đọc plan. ✅ Giữ nông.
- ❌ Đổi cột bảng gốc bị view chặn. ✅ Đưa view vào migration, drop và tạo lại trong một transaction.
- ❌ `REFRESH` thường vào giờ cao điểm. ✅ `CONCURRENTLY`.
- ❌ Hiển thị số dư, tồn kho từ materialized view để ra quyết định ghi. ✅ Đọc bảng gốc.

## 7. Câu hỏi phỏng vấn

> [!question]- View có tăng tốc query không?
> View thường thì không, nó chỉ đóng gói query. Materialized view thì có vì đọc kết quả tính sẵn, đổi lại dữ liệu cũ và tốn refresh.

> [!question]- Khi nào dùng view?
> Che cột nhạy cảm, giữ giao diện ổn định khi đổi schema, dùng lại logic join.

## Tham khảo

- [PostgreSQL: CREATE VIEW](https://www.postgresql.org/docs/current/sql-createview.html)
- [PostgreSQL: Materialized Views](https://www.postgresql.org/docs/current/rules-materializedviews.html)

---

- Trước đó: [Window function](12-window-functions.md)
- Tiếp theo: [Function, procedure, trigger](14-functions-procedures-triggers.md)
