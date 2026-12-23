---
title: "SQL JOIN: các loại, bẫy thường gặp và thuật toán"
status: done
---

# SQL JOIN: các loại, bẫy thường gặp và thuật toán

> [!summary] Tóm tắt 30 giây
> - JOIN ghép **từng cặp dòng** thỏa điều kiện `ON`.
> - `INNER` chỉ giữ cặp khớp. `LEFT` / `RIGHT` / `FULL` giữ thêm dòng **không khớp**, điền `NULL`.
> - Một dòng khớp N dòng thì xuất hiện **N lần**.
> - Với `LEFT JOIN`, lọc bảng phải ở `WHERE` sẽ vô tình biến nó thành `INNER JOIN`.

## 1. Dữ liệu dùng trong bài

```sql
CREATE TABLE customers (id int PRIMARY KEY, name text NOT NULL);
CREATE TABLE orders (
  id          int PRIMARY KEY,
  customer_id int,            -- NULL = khách vãng lai
  total       int NOT NULL
);

INSERT INTO customers VALUES (1, 'An'), (2, 'Bình'), (3, 'Chi');
INSERT INTO orders VALUES (101, 1, 500), (102, 1, 300), (103, 2, 200), (104, NULL, 900);
```

## 2. Thử từng loại JOIN

```demo
sql-join
```

| Loại | Giữ lại | Số dòng với dữ liệu trên |
|---|---|---|
| `INNER JOIN` | Chỉ cặp khớp | 3 |
| `LEFT JOIN` | Cặp khớp + mọi dòng bảng trái | 4 (thêm Chi) |
| `RIGHT JOIN` | Cặp khớp + mọi dòng bảng phải | 4 (thêm đơn 104) |
| `FULL JOIN` | Cặp khớp + dòng lẻ của cả hai | 5 |
| `CROSS JOIN` | Mọi tổ hợp, không có `ON` | 3 × 4 = 12 |

> [!note]
> `OUTER` là từ tùy chọn: `LEFT JOIN` = `LEFT OUTER JOIN`. PostgreSQL hỗ trợ đủ cả 5 loại. MySQL **không có** `FULL JOIN`, phải `UNION` kết quả của `LEFT JOIN` và `RIGHT JOIN`.

```mermaid
flowchart LR
    Q{"Cần giữ dòng<br/>không khớp?"} -- "không" --> I["INNER JOIN"]
    Q -- "của một bảng" --> L["LEFT JOIN<br/>đặt bảng đó bên trái"]
    Q -- "của cả hai" --> F["FULL JOIN"]
```

## 3. Bốn cái bẫy hay gặp

### Bẫy 1: lọc bảng phải ở `WHERE`

```sql
-- ❌ Chỉ còn An: Bình bị lọc vì 200, Chi bị lọc vì NULL > 250 không phải TRUE
SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.total > 250;
```

```sql
-- ✅ Điều kiện của bảng phải đặt trong ON: vẫn đủ 3 khách
SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.total > 250;
```

> [!tip] Quy tắc nhớ
> `ON` quyết định **cặp nào khớp**. `WHERE` chạy **sau** khi join xong và lọc bỏ dòng.

### Bẫy 2: nhân dòng làm sai phép tổng

Khi join một khách với cả `orders` (2 dòng) và `payments` (3 dòng), bạn nhận 2 × 3 = 6 dòng, `SUM` bị đội lên. Hãy **tổng hợp trước rồi mới join**:

```sql
SELECT c.name, COALESCE(o.order_total, 0) AS order_total
FROM customers c
LEFT JOIN (
  SELECT customer_id, SUM(total) AS order_total
  FROM orders
  GROUP BY customer_id
) o ON o.customer_id = c.id;
```

### Bẫy 3: `NULL` không bằng `NULL`

`NULL = NULL` cho kết quả `UNKNOWN`, nên đơn 104 không khớp với ai. Nếu thật sự cần coi hai `NULL` là bằng nhau, dùng `IS NOT DISTINCT FROM` (PostgreSQL) hoặc `<=>` (MySQL).

### Bẫy 4: `NOT IN` với cột có `NULL`

Tìm khách **chưa có đơn** (anti-join):

```sql
-- ❌ Trả về 0 dòng, vì orders.customer_id có chứa NULL
SELECT name FROM customers
WHERE id NOT IN (SELECT customer_id FROM orders);
```

```sql
-- ✅ Trả về Chi
SELECT c.name FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

## 4. Database thực hiện JOIN ra sao

| Thuật toán | Cách làm | Hợp khi | Cần |
|---|---|---|---|
| **Nested Loop** | Mỗi dòng bảng ngoài, tìm trong bảng trong | Bảng ngoài ít dòng | Index trên cột join của bảng trong |
| **Hash Join** | Dựng hash table từ bảng nhỏ, quét bảng lớn để dò | Hai bảng lớn, điều kiện `=` | Đủ `work_mem` |
| **Merge Join** | Duyệt song song hai tập đã sắp xếp | Dữ liệu lớn đã có thứ tự | Sort hoặc index theo cột join |

Xem planner chọn gì:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.name, o.total
FROM customers c
JOIN orders o ON o.customer_id = c.id;
```

> [!warning] PostgreSQL không tự tạo index cho foreign key
> Chỉ `PRIMARY KEY` và `UNIQUE` được tạo index tự động. Với cột hay dùng để join, tự tạo: `CREATE INDEX ON orders (customer_id);`

## 5. Câu hỏi phỏng vấn

> [!question]- `ON` và `WHERE` khác nhau thế nào?
> Với `INNER JOIN`, kết quả như nhau. Với outer join thì khác: `ON` chỉ quyết định việc khớp (dòng không khớp vẫn được giữ và điền `NULL`), còn `WHERE` loại hẳn dòng khỏi kết quả.

> [!question]- Join chậm thì kiểm tra gì?
> Chạy `EXPLAIN ANALYZE`: (1) số dòng ước lượng có lệch xa thực tế không (nếu lệch, chạy `ANALYZE`); (2) có thiếu index trên cột join không; (3) hash hoặc sort có tràn ra đĩa không; (4) có đang lấy thừa dòng rồi mới lọc không.

## Tham khảo

- [PostgreSQL: Joined Tables](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-JOIN)
- [PostgreSQL: Planner and Optimizer](https://www.postgresql.org/docs/current/planner-optimizer.html)
