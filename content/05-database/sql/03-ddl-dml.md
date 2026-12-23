---
title: "DDL, DML và DCL"
status: done
---

# DDL, DML và DCL

> [!summary] Tóm tắt 30 giây
> - **DDL** đổi cấu trúc, **DML** đổi dữ liệu, **DCL** đổi quyền.
> - PostgreSQL chạy được hầu hết DDL trong transaction và `ROLLBACK` được. MySQL thì DDL tự commit.
> - `RETURNING` trả ngay dòng vừa ghi. `ON CONFLICT` là upsert an toàn khi chạy đồng thời.
> - Đổi schema trên bảng lớn đang chạy phải để ý **lock**.

## Mục lục

- [1. CREATE, ALTER, DROP](#1-create-alter-drop)
- [2. INSERT](#2-insert)
- [3. UPDATE](#3-update)
- [4. DELETE và TRUNCATE](#4-delete-và-truncate)
- [5. Upsert với ON CONFLICT](#5-upsert-với-on-conflict)
- [6. MERGE](#6-merge)
- [7. DCL: GRANT và REVOKE](#7-dcl-grant-và-revoke)
- [8. Đổi schema an toàn](#8-đổi-schema-an-toàn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. CREATE, ALTER, DROP

```sql
CREATE TABLE coupons (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code       text NOT NULL UNIQUE,
  percent    int  NOT NULL CHECK (percent BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE coupons ADD COLUMN expires_at timestamptz;
ALTER TABLE coupons RENAME COLUMN percent TO discount_percent;
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'coupons'
ORDER BY ordinal_position;
```

Kết quả:

```text
   column_name    |        data_type         | is_nullable
------------------+--------------------------+-------------
 id               | bigint                   | NO
 code             | text                     | NO
 discount_percent | integer                  | NO
 created_at       | timestamp with time zone | NO
 expires_at       | timestamp with time zone | YES
(5 rows)
```

DDL trong PostgreSQL nằm được trong transaction:

```sql
BEGIN;
DROP TABLE order_items;
ROLLBACK;
SELECT count(*) FROM order_items;
```

Kết quả:

```text
 count
-------
     7
(1 row)
```

| Lệnh | Xóa cái gì |
|---|---|
| `DELETE FROM t` | Các dòng (lọc được bằng `WHERE`) |
| `TRUNCATE t` | Mọi dòng, không quét từng dòng |
| `DROP TABLE t` | Cả dữ liệu và định nghĩa bảng |

## 2. INSERT

```sql
INSERT INTO products (id, name, category_id, price, stock)
VALUES (5, 'Tai nghe', 4, 1500000, 20),
       (6, 'Màn hình', 2, 5000000, 8)
RETURNING id, name, price;
```

Kết quả:

```text
 id |   name   |  price
----+----------+---------
  5 | Tai nghe | 1500000
  6 | Màn hình | 5000000
(2 rows)
```

Luôn **liệt kê tên cột**. `INSERT INTO t VALUES (...)` vỡ ngay khi bảng thêm cột hoặc đổi thứ tự.

Chèn từ kết quả query:

```sql
CREATE TABLE cheap_products (id int, name text);
INSERT INTO cheap_products
SELECT id, name FROM products WHERE price < 1000000
RETURNING *;
```

Kết quả:

```text
 id |   name
----+----------
  2 | Chuột
  3 | Bàn phím
  4 | Sách SQL
(3 rows)
```

Nạp khối lớn: dùng `COPY` (hoặc `\copy` trong psql), nhanh hơn nhiều `INSERT` từng dòng.

## 3. UPDATE

```sql
UPDATE products
SET price = price * 1.1, stock = stock + 10
WHERE category_id = 4
RETURNING id, name, price, stock;
```

Kết quả:

```text
 id |   name   |  price  | stock
----+----------+---------+-------
  2 | Chuột    |  330000 |   110
  3 | Bàn phím |  990000 |    50
  5 | Tai nghe | 1650000 |    30
(3 rows)
```

Cập nhật dựa trên bảng khác (`UPDATE ... FROM` là cú pháp PostgreSQL, MySQL dùng `UPDATE a JOIN b ... SET`):

```sql
UPDATE orders o
SET status = 'cancelled'
FROM customers c
WHERE c.id = o.customer_id AND c.city = 'Đà Nẵng'
RETURNING o.id, c.name, o.status;
```

Kết quả:

```text
 id  | name |  status
-----+------+-----------
 103 | Bình | cancelled
(1 row)
```

> [!warning]
> Trong `UPDATE ... FROM`, nếu một dòng đích khớp **nhiều** dòng nguồn thì chỉ một dòng được dùng, không đoán trước được dòng nào.

Mọi biểu thức bên phải `SET` dùng giá trị **cũ** của dòng, nên `SET a = b, b = a` hoán đổi được hai cột trong PostgreSQL (MySQL gán tuần tự từ trái sang nên không hoán đổi được).

Từ PostgreSQL 18, `RETURNING old.price, new.price` lấy được cả giá trị trước và sau (chưa chạy ở đây).

## 4. DELETE và TRUNCATE

```sql
DELETE FROM orders WHERE status = 'cancelled' RETURNING id;
SELECT count(*) AS dong_con_lai FROM order_items;
```

Kết quả:

```text
 id
-----
 105
 103
(2 rows)

 dong_con_lai
--------------
            4
(1 row)
```

`order_items` khai báo `ON DELETE CASCADE` nên các dòng của đơn 105 và đơn 103 (đã bị hủy ở mục 3) bị xóa theo.

| | `DELETE` | `TRUNCATE` |
|---|---|---|
| Lọc bằng `WHERE` | Có | Không |
| Cách làm | Đánh dấu từng dòng, sinh dead tuple | Thay file dữ liệu mới |
| Trigger | Row và statement trigger | Chỉ statement trigger `TRUNCATE` |
| Lock | `ROW EXCLUSIVE` | `ACCESS EXCLUSIVE` (chặn cả đọc) |
| Reset identity | Không | Chỉ khi ghi `RESTART IDENTITY` |
| Rollback trong PostgreSQL | Được | Được |

**Soft delete** (cột `deleted_at`) giữ lại lịch sử, đổi lại mọi query phải lọc và `UNIQUE` phải dùng partial index (`WHERE deleted_at IS NULL`).

## 5. Upsert với ON CONFLICT

"Chưa có thì thêm, có rồi thì cập nhật". `excluded` là dòng định chèn nhưng bị đụng.

```sql
INSERT INTO products (id, name, category_id, price, stock)
VALUES (2, 'Chuột', 4, 320000, 50)
ON CONFLICT (id) DO UPDATE
  SET price = excluded.price,
      stock = products.stock + excluded.stock
RETURNING id, price, stock, (xmax = 0) AS vua_chen;
```

Kết quả:

```text
 id | price  | stock | vua_chen
----+--------+-------+----------
  2 | 320000 |   160 | f
(1 row)
```

`ON CONFLICT (cột)` cần một unique index hoặc constraint trên đúng các cột đó. `xmax = 0` là mẹo dựa vào nội bộ PostgreSQL, không phải API chính thức.

```sql
INSERT INTO customers (id, name, email, created_at)
VALUES (9, 'An giả', 'an@example.com', now())
ON CONFLICT (email) DO NOTHING
RETURNING id;
```

Kết quả:

```text
 id
----
(0 rows)
```

Không dòng nào trả về vì không có gì được chèn. Từ PostgreSQL 19 có `ON CONFLICT DO SELECT ... RETURNING` để lấy luôn dòng đã tồn tại (chưa chạy ở đây).

```sql
-- ❌ check rồi mới insert: hai request cùng thấy "chưa có"
SELECT 1 FROM customers WHERE email = $1;
INSERT INTO customers ...;

-- ✅ một câu lệnh, unique constraint phân xử
INSERT INTO customers ... ON CONFLICT (email) DO NOTHING;
```

MySQL: `INSERT ... VALUES (...) AS new ON DUPLICATE KEY UPDATE stock = stock + new.stock`. Cách cũ dùng hàm `VALUES(col)` đã bị deprecate từ 8.0.20.

## 6. MERGE

`MERGE` (PostgreSQL 15+) đồng bộ bảng đích theo bảng nguồn với nhiều nhánh:

```sql
CREATE TEMP TABLE stock_feed (id int, qty int);
INSERT INTO stock_feed VALUES (1, 0), (2, 7);

MERGE INTO products p
USING stock_feed f ON p.id = f.id
WHEN MATCHED AND f.qty = 0 THEN DO NOTHING
WHEN MATCHED THEN UPDATE SET stock = p.stock + f.qty;

SELECT id, stock FROM products WHERE id IN (1, 2) ORDER BY id;
```

Kết quả:

```text
 id | stock
----+-------
  1 |     5
  2 |   167
(2 rows)
```

PostgreSQL 17 thêm `RETURNING` cho `MERGE` và nhánh `WHEN NOT MATCHED BY SOURCE`. `MERGE` **không** thay được `ON CONFLICT` khi có tranh chấp: hai `MERGE` đồng thời vẫn có thể cùng vào nhánh insert và một bên lỗi unique. MySQL không có `MERGE`.

## 7. DCL: GRANT và REVOKE

```sql
DROP ROLE IF EXISTS report_reader;
CREATE ROLE report_reader NOLOGIN;
GRANT SELECT ON orders, order_items TO report_reader;
SET ROLE report_reader;
SELECT count(*) FROM orders;
SELECT count(*) FROM customers;
RESET ROLE;
REVOKE ALL ON orders, order_items FROM report_reader;
DROP ROLE report_reader;
```

Kết quả:

```text
NOTICE:  role "report_reader" does not exist, skipping
 count
-------
     3
(1 row)

ERROR:  permission denied for table customers
```

Nguyên tắc **least privilege**: tài khoản của ứng dụng không phải superuser, không sở hữu schema; migration chạy bằng tài khoản khác. Từ PostgreSQL 15, người dùng thường không còn quyền `CREATE` mặc định trên schema `public`.

## 8. Đổi schema an toàn

Phần lớn `ALTER TABLE` cần lock `ACCESS EXCLUSIVE`. Dù lệnh chạy nhanh, nó phải **chờ** mọi transaction đang đọc bảng, và trong lúc chờ lại chặn các query đến sau.

| Việc | Cách ít gây gián đoạn |
|---|---|
| Thêm cột có default hằng | PostgreSQL 11+ không rewrite bảng |
| Thêm cột default volatile (`gen_random_uuid()`) | Rewrite cả bảng: thêm cột trống, backfill theo lô |
| Thêm `FOREIGN KEY`, `CHECK` | `NOT VALID` rồi `VALIDATE CONSTRAINT` |
| Thêm index | `CREATE INDEX CONCURRENTLY` (không chạy trong transaction) |
| Đổi tên hoặc đổi kiểu cột | Expand and contract: thêm cột mới, ghi cả hai, backfill, chuyển đọc, xóa cũ |

```sql
SET lock_timeout = '3s';   -- thà thất bại và thử lại còn hơn chặn cả hệ thống
ALTER TABLE orders ADD COLUMN note text;
```

Schema phải đi qua **migration** có phiên bản (Flyway, Liquibase, Prisma Migrate, EF Core...), không sửa tay trên production.

## 9. Lỗi thường gặp

- ❌ `UPDATE` / `DELETE` thiếu `WHERE`. ✅ Chạy trong transaction, đọc số dòng bị ảnh hưởng trước khi `COMMIT`.
- ❌ Xóa một lần hàng triệu dòng. ✅ Xóa theo lô, hoặc partition rồi `DROP` partition.
- ❌ Ghi từng dòng trong vòng lặp ở ứng dụng. ✅ Insert nhiều dòng một câu hoặc `COPY`.
- ❌ Tưởng DDL trong MySQL rollback được. ✅ MySQL commit ngầm trước và sau DDL.

## 10. Câu hỏi phỏng vấn

> [!question]- DELETE, TRUNCATE, DROP khác nhau thế nào?
> `DELETE` xóa dòng theo điều kiện và ghi nhận từng dòng. `TRUNCATE` bỏ toàn bộ dữ liệu rất nhanh, cần lock mạnh. `DROP` xóa cả bảng.

> [!question]- Upsert an toàn khi nhiều request chạy song song bằng cách nào?
> Đặt unique constraint và dùng `INSERT ... ON CONFLICT`. Kiểm tra trước bằng `SELECT` không an toàn.

> [!question]- Thêm cột NOT NULL vào bảng rất lớn thế nào?
> Cột có default hằng thì `ADD COLUMN ... NOT NULL DEFAULT ...` không rewrite từ PostgreSQL 11. Nếu giá trị phải tính: thêm cột nullable, backfill theo lô, thêm `CHECK (col IS NOT NULL) NOT VALID`, `VALIDATE`, rồi `SET NOT NULL` (PostgreSQL 12+ dùng constraint đã validate để khỏi quét lại).

## Tham khảo

- [PostgreSQL: Data Manipulation](https://www.postgresql.org/docs/current/dml.html)
- [PostgreSQL: INSERT](https://www.postgresql.org/docs/current/sql-insert.html)
- [PostgreSQL: MERGE](https://www.postgresql.org/docs/current/sql-merge.html)
- [PostgreSQL: ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)

---

- Trước đó: [Chọn database](02-choosing-a-database.md)
- Tiếp theo: [Kiểu dữ liệu và NULL](04-data-types-null.md)
