---
title: "Bài thực hành: shop với JSONB"
status: done
---

# Bài thực hành: shop với JSONB

> [!summary] Tóm tắt 30 giây
> - Một schema shop nhỏ (`users`, `orders`, `products`, `order_items`) để luyện join, aggregate, CTE và JSONB.
> - Tự viết trước, rồi mở lời giải. Mọi kết quả dưới đây là kết quả chạy thật.
> - Hai câu cuối là bài "soi dữ liệu": đề bài đẹp chưa chắc dữ liệu đúng.

## Mục lục

- [1. Chuẩn bị](#1-chuẩn-bị)
- [2. Đơn hàng của từng user dạng JSON](#2-đơn-hàng-của-từng-user-dạng-json)
- [3. Doanh thu theo brand](#3-doanh-thu-theo-brand)
- [4. Đơn có sản phẩm theo thuộc tính](#4-đơn-có-sản-phẩm-theo-thuộc-tính)
- [5. CTE cho đơn giá trị lớn](#5-cte-cho-đơn-giá-trị-lớn)
- [6. Thêm thuộc tính lồng nhau](#6-thêm-thuộc-tính-lồng-nhau)
- [7. Chi tiêu theo màu yêu thích](#7-chi-tiêu-theo-màu-yêu-thích)
- [8. Lọc theo field lồng nhau](#8-lọc-theo-field-lồng-nhau)
- [9. User quan tâm một category](#9-user-quan-tâm-một-category)
- [10. Số đơn theo tuổi](#10-số-đơn-theo-tuổi)
- [11. Một đơn thành một document](#11-một-đơn-thành-một-document)
- [12. Bài soi dữ liệu](#12-bài-soi-dữ-liệu)

## 1. Chuẩn bị

Dùng schema riêng để không đụng bảng khác:

```sql
DROP SCHEMA IF EXISTS shop CASCADE; CREATE SCHEMA shop; SET search_path=shop;
CREATE TABLE users (id int PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, metadata jsonb NOT NULL);
CREATE TABLE orders (id int PRIMARY KEY, user_id int NOT NULL REFERENCES users, total_amount numeric(10,2) NOT NULL, status text NOT NULL, created_at timestamp NOT NULL);
CREATE TABLE products (id int PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL, attributes jsonb NOT NULL);
CREATE TABLE order_items (id int PRIMARY KEY, order_id int NOT NULL REFERENCES orders, product_id int NOT NULL REFERENCES products, quantity int NOT NULL, total_price numeric(10,2) NOT NULL);
INSERT INTO users VALUES
(1,'Alice','alice@example.com','{"age":30,"preferences":{"color":"blue","category":["electronics","books"]}}'),
(2,'Bob','bob@example.com','{"age":40,"preferences":{"color":"red","category":["home","garden"]}}'),
(3,'Charlie','charlie@example.com','{"age":25,"preferences":{"color":"green","category":["sports","fashion"]}}'),
(4,'Diana','diana@example.com','{"age":35,"preferences":{"color":"yellow","category":["food","beauty"]}}'),
(5,'Edward','edward@example.com','{"age":45,"preferences":{"color":"purple","category":["books","movies"]}}');
INSERT INTO orders VALUES (1,1,1500,'completed','2024-12-01 10:00'),(2,2,500,'pending','2024-12-02 11:30'),(3,3,300,'completed','2024-12-02 14:00'),(4,4,200,'canceled','2024-12-03 09:15'),(5,5,1200,'pending','2024-12-03 12:30');
INSERT INTO products VALUES
(1,'Laptop',1000,'{"brand":"Dell","features":{"RAM":"16GB","SSD":"512GB"}}'),
(2,'Phone',500,'{"brand":"Apple","features":{"RAM":"8GB","SSD":"128GB"}}'),
(3,'Headphones',150,'{"brand":"Sony","features":{"type":"wireless","battery_life":"30 hours"}}'),
(4,'Coffee Maker',80,'{"brand":"Keurig","features":{"capacity":"10 cups","type":"single serve"}}'),
(5,'Smart Watch',250,'{"brand":"Samsung","features":{"OS":"Tizen","battery_life":"48 hours","color":"black"}}'),
(6,'TV',1200,'{"brand":"LG","features":{"screen_size":"55 inches","resolution":"4K","type":"LED"}}');
INSERT INTO order_items VALUES (1,1,1,1,1000),(2,1,2,1,500),(3,2,2,1,500),(4,3,3,2,300),(5,4,4,1,80),(6,5,5,1,250),(7,5,6,1,1200);
```

Xong thì dọn: `DROP SCHEMA shop CASCADE;`

## 2. Đơn hàng của từng user dạng JSON

**Đề:** mỗi user một dòng, kèm mảng đơn hàng. User không có đơn nhận mảng rỗng.

> [!question]- Lời giải
> ```sql
> SELECT u.id, u.name,
>        coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'total', o.total_amount) ORDER BY o.id)
>                 FILTER (WHERE o.id IS NOT NULL), '[]') AS orders
> FROM users u LEFT JOIN orders o ON o.user_id = u.id
> GROUP BY u.id ORDER BY u.id;
> ```
> ```text
>  1 | Alice | [{"id": 1, "total": 1500.00}]
>  2 | Bob   | [{"id": 2, "total": 500.00}]
>  ...
> ```
> Không có `FILTER`, user không có đơn sẽ nhận `[{"id": null, "total": null}]`. `GROUP BY u.id` đủ cho mọi cột của `users` vì `id` là primary key.

## 3. Doanh thu theo brand

**Đề:** tổng `total_price` theo `attributes->>'brand'`.

> [!question]- Lời giải
> ```sql
> SELECT p.attributes->>'brand' AS brand, sum(oi.total_price) AS total_sales
> FROM products p JOIN order_items oi ON p.id = oi.product_id
> GROUP BY 1 ORDER BY 2 DESC;
> ```
> ```text
>  LG 1200.00 · Dell 1000.00 · Apple 1000.00 · Sony 300.00 · Samsung 250.00 · Keurig 80.00
> ```
> Câu hỏi thêm: đơn `canceled` có nên tính không? Nếu không, join thêm `orders` và lọc `status`.

## 4. Đơn có sản phẩm theo thuộc tính

**Đề:** đơn nào chứa sản phẩm brand Dell?

> [!question]- Lời giải
> ```sql
> SELECT o.id AS order_id, p.name, p.attributes
> FROM orders o
> JOIN order_items oi ON o.id = oi.order_id
> JOIN products p     ON p.id = oi.product_id
> WHERE p.attributes @> '{"brand": "Dell"}';
> ```
> Kết quả: đơn 1, `Laptop`. `@>` dùng được GIN index.

## 5. CTE cho đơn giá trị lớn

**Đề:** đơn trên 1000 kèm tên khách.

> [!question]- Lời giải
> ```sql
> WITH high_value_orders AS (
>   SELECT id, user_id, total_amount FROM orders WHERE total_amount > 1000
> )
> SELECT h.id, h.total_amount, u.name AS user_name
> FROM high_value_orders h JOIN users u ON u.id = h.user_id
> ORDER BY h.id;
> ```
> ```text
>  1 | 1500.00 | Alice
>  5 | 1200.00 | Edward
> ```

## 6. Thêm thuộc tính lồng nhau

**Đề:** thêm `features.Storage = "1TB"` cho `Laptop`.

> [!question]- Lời giải
> ```sql
> UPDATE products
> SET attributes = jsonb_set(attributes, '{features,Storage}', '"1TB"', true)
> WHERE name = 'Laptop'
> RETURNING attributes;
> ```
> ```text
> {"brand": "Dell", "features": {"RAM": "16GB", "SSD": "512GB", "Storage": "1TB"}}
> ```
> Nếu `features` chưa tồn tại, `jsonb_set` không tự tạo và trả document như cũ.

## 7. Chi tiêu theo màu yêu thích

> [!question]- Lời giải
> ```sql
> SELECT u.metadata#>>'{preferences,color}' AS favorite_color, sum(o.total_amount) AS total_spent
> FROM users u JOIN orders o ON u.id = o.user_id
> GROUP BY 1 ORDER BY 2 DESC;
> ```
> ```text
>  blue 1500.00 · purple 1200.00 · red 500.00 · green 300.00 · yellow 200.00
> ```

## 8. Lọc theo field lồng nhau

**Đề:** order item của sản phẩm có RAM 16GB.

> [!question]- Lời giải
> ```sql
> SELECT oi.id, p.name, p.attributes->'features'->>'RAM' AS ram
> FROM order_items oi JOIN products p ON p.id = oi.product_id
> WHERE p.attributes->'features'->>'RAM' = '16GB';
> ```
> Kết quả: `1 | Laptop | 16GB`. `->>` đã là `text`, không cần ép `::text`. Muốn dùng GIN: `p.attributes @> '{"features":{"RAM":"16GB"}}'`.

## 9. User quan tâm một category

> [!question]- Lời giải
> ```sql
> SELECT id, name FROM users
> WHERE metadata#>'{preferences,category}' ? 'electronics';
> ```
> Kết quả: `1 | Alice`. Viết `?`, không phải `\?`.

## 10. Số đơn theo tuổi

> [!question]- Lời giải
> ```sql
> SELECT (u.metadata->>'age')::int AS age, count(o.id) AS order_count
> FROM users u LEFT JOIN orders o ON u.id = o.user_id
> GROUP BY 1 ORDER BY 1;
> ```
> Tuổi 25, 30, 35, 40, 45, mỗi nhóm 1 đơn. Ép `int` để sắp xếp đúng số, và dùng `count(o.id)` để user không có đơn được 0.

## 11. Một đơn thành một document

> [!question]- Lời giải
> ```sql
> SELECT jsonb_build_object(
>          'order_id', o.id,
>          'user', jsonb_build_object('name', u.name, 'email', u.email),
>          'products', jsonb_agg(jsonb_build_object('product', p.name, 'quantity', oi.quantity) ORDER BY oi.id)
>        ) AS detailed_order
> FROM orders o
> JOIN users u        ON o.user_id = u.id
> JOIN order_items oi ON o.id = oi.order_id
> JOIN products p     ON oi.product_id = p.id
> WHERE o.id = 1
> GROUP BY o.id, u.id;
> ```
> ```text
> {"user": {"name": "Alice", "email": "alice@example.com"}, "order_id": 1,
>  "products": [{"product": "Laptop", "quantity": 1}, {"product": "Phone", "quantity": 1}]}
> ```

## 12. Bài soi dữ liệu

**Đề A:** đơn nào có `total_amount` khác tổng các item?

> [!question]- Lời giải
> ```sql
> SELECT o.id, o.total_amount, sum(i.total_price) AS items_sum
> FROM orders o JOIN order_items i ON i.order_id = o.id
> GROUP BY o.id
> HAVING o.total_amount <> sum(i.total_price)
> ORDER BY o.id;
> ```
> ```text
>  4 |  200.00 |   80.00
>  5 | 1200.00 | 1450.00
> ```
> Dữ liệu phi chuẩn hoá (`total_amount`) lệch nguồn. Phải quyết định nguồn nào đúng, và ghi cả hai trong cùng transaction.

**Đề B:** sản phẩm nào chưa từng được bán?

> [!question]- Lời giải
> ```sql
> SELECT p.name FROM products p
> WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.product_id = p.id);
> ```
> Với dữ liệu này: không có (0 dòng).

## Tham khảo

- [JSON functions and operators](https://www.postgresql.org/docs/current/functions-json.html)
- [WITH queries](https://www.postgresql.org/docs/current/queries-with.html)

---

⬅️ Trước: [Kiểu dữ liệu, mảng, aggregate](07-types-arrays-and-aggregates.md) · ➡️ Sau: [Điều tra slow query](../10-troubleshooting-and-anti-patterns/01-slow-query-investigation.md)
