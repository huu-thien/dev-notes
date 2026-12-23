---
title: "Bài tập thực hành SQL"
status: done
---

# Bài tập thực hành SQL

> [!summary] Cách làm
> - Tạo bảng theo đề, **tự viết query trước**, rồi mở lời giải.
> - Mỗi lời giải kèm kết quả chạy thật trên PostgreSQL 16.
> - Phần A: quan hệ nhiều-nhiều sản phẩm / size. Phần B: [dữ liệu cửa hàng chung](01-overview.md#4-dữ-liệu-mẫu-dùng-chung).

## Mục lục

- [Phần A: sản phẩm và size](#phần-a-sản-phẩm-và-size)
- [Phần B: cửa hàng](#phần-b-cửa-hàng)

## Phần A: sản phẩm và size

Phần này dùng schema riêng để không đụng bảng `products` chung.

```sql
CREATE SCHEMA shop_size; SET search_path = shop_size;
CREATE TABLE product (id int PRIMARY KEY, name text NOT NULL, detail text);
CREATE TABLE size (id int PRIMARY KEY, name text NOT NULL, short_name text NOT NULL UNIQUE);
CREATE TABLE product_size (
  id int PRIMARY KEY,
  product_id int NOT NULL REFERENCES product (id),
  size_id int NOT NULL REFERENCES size (id),
  UNIQUE (product_id, size_id));
INSERT INTO product VALUES (1,'Phone','Smartphone'),(2,'Laptop','Gaming laptop'),(3,'Headphones','Noise-cancelling'),(4,'Keyboard','Mechanical keyboard'),(5,'Cable','USB-C');
INSERT INTO size VALUES (1,'Small','S'),(2,'Medium','M'),(3,'Large','L'),(4,'X-Large','XL'),(5,'XX-Large','XXL');
INSERT INTO product_size VALUES (1,1,1),(2,1,2),(3,2,2),(4,3,3),(5,3,1),(6,3,2),(7,4,4);
```

```sql
CREATE SCHEMA shop_size; SET search_path = shop_size;
CREATE TABLE product (id int PRIMARY KEY, name text NOT NULL, detail text);
CREATE TABLE size (id int PRIMARY KEY, name text NOT NULL, short_name text NOT NULL UNIQUE);
CREATE TABLE product_size (
  id int PRIMARY KEY,
  product_id int NOT NULL REFERENCES product (id),
  size_id int NOT NULL REFERENCES size (id),
  UNIQUE (product_id, size_id));
INSERT INTO product VALUES (1,'Phone','Smartphone'),(2,'Laptop','Gaming laptop'),(3,'Headphones','Noise-cancelling'),(4,'Keyboard','Mechanical keyboard'),(5,'Cable','USB-C');
INSERT INTO size VALUES (1,'Small','S'),(2,'Medium','M'),(3,'Large','L'),(4,'X-Large','XL'),(5,'XX-Large','XXL');
INSERT INTO product_size VALUES (1,1,1),(2,1,2),(3,2,2),(4,3,3),(5,3,1),(6,3,2),(7,4,4);
```

**A1. Liệt kê mọi sản phẩm và các size tương ứng (gộp một dòng mỗi sản phẩm, kể cả sản phẩm chưa có size).**

```sql
SELECT p.name, coalesce(string_agg(s.short_name, ',' ORDER BY s.id), '-') AS sizes
FROM product p
LEFT JOIN product_size ps ON ps.product_id = p.id
LEFT JOIN size s ON s.id = ps.size_id
GROUP BY p.id
ORDER BY p.id;
```

Kết quả:

```text
    name    | sizes
------------+-------
 Phone      | S,M
 Laptop     | M
 Headphones | S,M,L
 Keyboard   | XL
 Cable      | -
(5 rows)
```

MySQL: `GROUP_CONCAT(s.short_name ORDER BY s.id)`.

**A2. Đếm số size của mỗi sản phẩm, sắp giảm dần.**

```sql
SELECT p.name, count(ps.size_id) AS so_size
FROM product p
LEFT JOIN product_size ps ON ps.product_id = p.id
GROUP BY p.id
ORDER BY so_size DESC, p.id;
```

Kết quả:

```text
    name    | so_size
------------+---------
 Headphones |       3
 Phone      |       2
 Laptop     |       1
 Keyboard   |       1
 Cable      |       0
(5 rows)
```

**A3. Sản phẩm có nhiều size nhất (lấy cả khi đồng hạng).**

```sql
SELECT p.name, count(*) AS so_size
FROM product p
JOIN product_size ps ON ps.product_id = p.id
GROUP BY p.id
ORDER BY so_size DESC
FETCH FIRST 1 ROWS WITH TIES;
```

Kết quả:

```text
    name    | so_size
------------+---------
 Headphones |       3
(1 row)
```

`LIMIT 1` sẽ chọn tùy ý một sản phẩm khi đồng hạng.

**A4. Sản phẩm không có size nào.**

```sql
SELECT p.name FROM product p
WHERE NOT EXISTS (SELECT 1 FROM product_size ps WHERE ps.product_id = p.id);
```

Kết quả:

```text
 name
-------
 Cable
(1 row)
```

**A5. Size chưa gắn với sản phẩm nào.**

```sql
SELECT s.name FROM size s
LEFT JOIN product_size ps ON ps.size_id = s.id
WHERE ps.id IS NULL;
```

Kết quả:

```text
   name
----------
 XX-Large
(1 row)
```

**A6. Số sản phẩm trong mỗi size (size trống hiện 0).**

```sql
SELECT s.name, count(ps.product_id) AS so_san_pham
FROM size s
LEFT JOIN product_size ps ON ps.size_id = s.id
GROUP BY s.id
ORDER BY s.id;
```

Kết quả:

```text
   name   | so_san_pham
----------+-------------
 Small    |           2
 Medium   |           3
 Large    |           1
 X-Large  |           1
 XX-Large |           0
(5 rows)
```

**A7. Sản phẩm có size `M`.**

```sql
SELECT p.name
FROM product p
JOIN product_size ps ON ps.product_id = p.id
JOIN size s ON s.id = ps.size_id
WHERE s.short_name = 'M'
ORDER BY p.id;
```

Kết quả:

```text
    name
------------
 Phone
 Laptop
 Headphones
(3 rows)
```

**A8. Sản phẩm có size `S` hoặc `M` (không lặp).**

```sql
SELECT p.name FROM product p
WHERE EXISTS (
  SELECT 1 FROM product_size ps JOIN size s ON s.id = ps.size_id
  WHERE ps.product_id = p.id AND s.short_name IN ('S', 'M'))
ORDER BY p.id;
```

Kết quả:

```text
    name
------------
 Phone
 Laptop
 Headphones
(3 rows)
```

**A9. Sản phẩm có cả `L` và `M`.**

```sql
SELECT p.name
FROM product p
JOIN product_size ps ON ps.product_id = p.id
JOIN size s ON s.id = ps.size_id
WHERE s.short_name IN ('L', 'M')
GROUP BY p.id
HAVING count(DISTINCT s.short_name) = 2;
```

Kết quả:

```text
    name
------------
 Headphones
(1 row)
```

**A10. Sản phẩm không có size `L`.**

```sql
SELECT p.name FROM product p
WHERE NOT EXISTS (
  SELECT 1 FROM product_size ps JOIN size s ON s.id = ps.size_id
  WHERE ps.product_id = p.id AND s.short_name = 'L')
ORDER BY p.id;
```

Kết quả:

```text
   name
----------
 Phone
 Laptop
 Keyboard
 Cable
(4 rows)
```

**A11. Sản phẩm có đúng một size, và sản phẩm có từ hai size.**

```sql
SELECT p.name FROM product p JOIN product_size ps ON ps.product_id = p.id
GROUP BY p.id HAVING count(*) = 1 ORDER BY p.id;

SELECT p.name, count(*) FROM product p JOIN product_size ps ON ps.product_id = p.id
GROUP BY p.id HAVING count(*) >= 2 ORDER BY p.id;
```

Kết quả:

```text
   name
----------
 Laptop
 Keyboard
(2 rows)

    name    | count
------------+-------
 Phone      |     2
 Headphones |     3
(2 rows)
```

**A12. Các size của `Headphones`, tổng số sản phẩm và tổng số size.**

```sql
SELECT s.name
FROM product p
JOIN product_size ps ON ps.product_id = p.id
JOIN size s ON s.id = ps.size_id
WHERE p.name = 'Headphones'
ORDER BY s.id;

SELECT (SELECT count(*) FROM product) AS so_san_pham,
       (SELECT count(*) FROM size)    AS so_size;
```

Kết quả:

```text
  name
--------
 Small
 Medium
 Large
(3 rows)

 so_san_pham | so_size
-------------+---------
           5 |       5
(1 row)
```

**A13. Ma trận sản phẩm × size (có / không).**

```sql
SELECT p.name,
       count(*) FILTER (WHERE s.short_name = 'S') AS s,
       count(*) FILTER (WHERE s.short_name = 'M') AS m,
       count(*) FILTER (WHERE s.short_name = 'L') AS l
FROM product p
LEFT JOIN product_size ps ON ps.product_id = p.id
LEFT JOIN size s ON s.id = ps.size_id
GROUP BY p.id
ORDER BY p.id;
```

Kết quả:

```text
    name    | s | m | l
------------+---+---+---
 Phone      | 1 | 1 | 0
 Laptop     | 0 | 1 | 0
 Headphones | 1 | 1 | 1
 Keyboard   | 0 | 0 | 0
 Cable      | 0 | 0 | 0
(5 rows)
```

**A14. Những cặp sản phẩm có chung ít nhất một size.**

```sql
SELECT a.name AS sp1, b.name AS sp2, count(*) AS so_size_chung
FROM product_size x
JOIN product_size y ON y.size_id = x.size_id AND x.product_id < y.product_id
JOIN product a ON a.id = x.product_id
JOIN product b ON b.id = y.product_id
GROUP BY a.id, b.id
ORDER BY so_size_chung DESC, a.id, b.id;
```

Kết quả:

```text
  sp1   |    sp2     | so_size_chung
--------+------------+---------------
 Phone  | Headphones |             2
 Phone  | Laptop     |             1
 Laptop | Headphones |             1
(3 rows)
```

## Phần B: cửa hàng

```sql
SET search_path = public;
```

**B1. Tổng tiền từng đơn, sắp theo tổng giảm dần.**

```sql
SELECT order_id, sum(qty * unit_price) AS tong
FROM order_items GROUP BY order_id ORDER BY tong DESC, order_id;
```

Kết quả:

```text
 order_id |   tong
----------+----------
      101 | 30600000
      105 | 30000000
      103 |  1200000
      102 |   900000
      104 |   900000
(5 rows)
```

**B2. Mỗi khách: số đơn đã trả và tổng tiền, khách chưa mua hiện 0.**

```sql
SELECT c.name, count(DISTINCT o.id) AS so_don, coalesce(sum(i.qty * i.unit_price), 0) AS tong
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'
LEFT JOIN order_items i ON i.order_id = o.id
GROUP BY c.id
ORDER BY tong DESC, c.id;
```

Kết quả:

```text
 name | so_don |   tong
------+--------+----------
 An   |      2 | 31500000
 Bình |      0 |        0
 Chi  |      0 |        0
 Dũng |      0 |        0
(4 rows)
```

**B3. Sản phẩm chưa từng bán.**

```sql
SELECT name FROM products p
WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.product_id = p.id);
```

Kết quả:

```text
   name
----------
 Sách SQL
(1 row)
```

**B4. Đơn gần nhất của mỗi khách.**

```sql
SELECT DISTINCT ON (customer_id) customer_id, id, created_at::date
FROM orders
WHERE customer_id IS NOT NULL
ORDER BY customer_id, created_at DESC;
```

Kết quả:

```text
 customer_id | id  | created_at
-------------+-----+------------
           1 | 102 | 2026-05-03
           2 | 103 | 2026-05-03
           4 | 105 | 2026-05-06
(3 rows)
```

**B5. Doanh thu đã trả theo ngày từ 01/05 đến 05/05, ngày trống hiện 0, kèm lũy kế.**

```sql
WITH days AS (
  SELECT generate_series(date '2026-05-01', date '2026-05-05', interval '1 day')::date AS day
),
rev AS (
  SELECT o.created_at::date AS day, sum(i.qty * i.unit_price) AS revenue
  FROM orders o JOIN order_items i ON i.order_id = o.id
  WHERE o.status = 'paid'
  GROUP BY 1
)
SELECT day, coalesce(revenue, 0) AS revenue,
       sum(coalesce(revenue, 0)) OVER (ORDER BY day) AS luy_ke
FROM days LEFT JOIN rev USING (day)
ORDER BY day;
```

Kết quả:

```text
    day     | revenue  |  luy_ke
------------+----------+----------
 2026-05-01 | 30600000 | 30600000
 2026-05-02 |        0 | 30600000
 2026-05-03 |   900000 | 31500000
 2026-05-04 |   900000 | 32400000
 2026-05-05 |        0 | 32400000
(5 rows)
```

**B6. Sản phẩm bán nhiều nhất (theo số lượng, không tính đơn hủy) trong mỗi danh mục.**

```sql
SELECT danh_muc, san_pham, so_luong
FROM (
  SELECT c.name AS danh_muc, p.name AS san_pham, sum(i.qty) AS so_luong,
         rank() OVER (PARTITION BY c.id ORDER BY sum(i.qty) DESC) AS r
  FROM order_items i
  JOIN orders o ON o.id = i.order_id AND o.status <> 'cancelled'
  JOIN products p ON p.id = i.product_id
  JOIN categories c ON c.id = p.category_id
  GROUP BY c.id, p.id
) t
WHERE r = 1
ORDER BY danh_muc;
```

Kết quả:

```text
 danh_muc |  san_pham  | so_luong
----------+------------+----------
 Laptop   | Laptop Pro |        1
 Phụ kiện | Chuột      |        6
(2 rows)
```

**B7. Cây giới thiệu: mỗi khách thuộc cấp mấy.**

```sql
WITH RECURSIVE r AS (
  SELECT id, name, 0 AS cap, name AS chuoi FROM customers WHERE referrer_id IS NULL
  UNION ALL
  SELECT c.id, c.name, r.cap + 1, r.chuoi || ' → ' || c.name
  FROM customers c JOIN r ON c.referrer_id = r.id
)
SELECT name, cap, chuoi FROM r ORDER BY id;
```

Kết quả:

```text
 name | cap |      chuoi
------+-----+------------------
 An   |   0 | An
 Bình |   1 | An → Bình
 Chi  |   1 | An → Chi
 Dũng |   2 | An → Bình → Dũng
(4 rows)
```

**B8. Email bị trùng nếu không phân biệt hoa thường.**

```sql
INSERT INTO customers (id, name, email, created_at) VALUES (5, 'An 2', 'AN@example.com', now());
SELECT lower(email) AS email, count(*), array_agg(id ORDER BY id) AS ids
FROM customers GROUP BY lower(email) HAVING count(*) > 1;
```

Kết quả:

```text
     email      | count |  ids
----------------+-------+-------
 an@example.com |     2 | {1,5}
(1 row)
```

**B9. Xóa bản trùng, giữ id nhỏ nhất.**

```sql
DELETE FROM customers c
USING customers k
WHERE lower(c.email) = lower(k.email) AND c.id > k.id
RETURNING c.id, c.email;
CREATE UNIQUE INDEX ON customers (lower(email));
```

Kết quả:

```text
 id |     email
----+----------------
  5 | AN@example.com
(1 row)
```

**B10. Đặt hàng an toàn: trừ kho chỉ khi còn đủ.**

```sql
UPDATE products SET stock = stock - 2 WHERE id = 1 AND stock >= 2 RETURNING stock;
UPDATE products SET stock = stock - 10 WHERE id = 1 AND stock >= 10 RETURNING stock;
```

Kết quả:

```text
 stock
-------
     3
(1 row)

 stock
-------
(0 rows)
```

Câu thứ hai không cập nhật dòng nào: ứng dụng phải coi đó là "hết hàng".

---

- Trước đó: [PostgreSQL và MySQL](22-postgresql-vs-mysql.md)
- Tiếp theo: [Câu hỏi phỏng vấn](24-interview-questions.md)
