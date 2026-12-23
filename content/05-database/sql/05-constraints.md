---
title: "Constraint: để database giữ dữ liệu đúng"
status: done
---

# Constraint: để database giữ dữ liệu đúng

> [!summary] Tóm tắt 30 giây
> - Constraint được kiểm tra với **mọi** đường ghi: API, script, người sửa tay.
> - Sáu loại: `NOT NULL`, `CHECK`, `UNIQUE`, `PRIMARY KEY`, `FOREIGN KEY`, `EXCLUDE`.
> - `CHECK` cho qua khi biểu thức là `UNKNOWN`, nên thường đi cùng `NOT NULL`.
> - PostgreSQL **không** tự tạo index cho cột foreign key.

## Mục lục

- [1. NOT NULL, DEFAULT, CHECK](#1-not-null-default-check)
- [2. UNIQUE](#2-unique)
- [3. PRIMARY KEY](#3-primary-key)
- [4. FOREIGN KEY](#4-foreign-key)
- [5. EXCLUDE: chống chồng lấn](#5-exclude-chống-chồng-lấn)
- [6. Deferrable và NOT VALID](#6-deferrable-và-not-valid)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. NOT NULL, DEFAULT, CHECK

```sql
INSERT INTO products (id, name, category_id, price, stock) VALUES (9, NULL, 4, 1000, 1);
INSERT INTO products (id, name, category_id, price, stock) VALUES (9, 'X', 4, -1, 1);
```

Kết quả:

```text
ERROR:  null value in column "name" of relation "products" violates not-null constraint
DETAIL:  Failing row contains (9, null, 4, 1000, 1).
ERROR:  new row for relation "products" violates check constraint "products_price_check"
DETAIL:  Failing row contains (9, X, 4, -1, 1).
```

`CHECK` chỉ từ chối khi biểu thức là `FALSE`:

```sql
CREATE TABLE t (price int CHECK (price > 0));
INSERT INTO t VALUES (NULL);
SELECT count(*) FROM t;
```

Kết quả:

```text
 count
-------
     1
(1 row)
```

`CHECK` chỉ được nhìn **dòng hiện tại**. Luật liên quan nhiều dòng hoặc nhiều bảng cần `UNIQUE`, `FOREIGN KEY`, `EXCLUDE` hoặc trigger. MySQL thực thi `CHECK` từ 8.0.16 (trước đó nhận cú pháp nhưng bỏ qua).

`DEFAULT` không phải constraint: nó điền giá trị khi câu `INSERT` không nhắc tới cột.

## 2. UNIQUE

```sql
INSERT INTO customers (id, name, email, created_at) VALUES (9, 'X', 'an@example.com', now());
```

Kết quả:

```text
ERROR:  duplicate key value violates unique constraint "customers_email_key"
DETAIL:  Key (email)=(an@example.com) already exists.
```

Mặc định `NULL` không trùng với `NULL`, nên cột unique chứa được nhiều `NULL`. PostgreSQL 15 thêm `NULLS NOT DISTINCT`:

```sql
CREATE TABLE a (phone text UNIQUE);
CREATE TABLE b (phone text UNIQUE NULLS NOT DISTINCT);
INSERT INTO a VALUES (NULL), (NULL);
INSERT INTO b VALUES (NULL), (NULL);
```

Kết quả:

```text
ERROR:  duplicate key value violates unique constraint "b_phone_key"
DETAIL:  Key (phone)=(null) already exists.
```

Unique có điều kiện dùng **partial unique index**:

```sql
CREATE UNIQUE INDEX one_new_order_per_customer ON orders (customer_id) WHERE status = 'new';
INSERT INTO orders VALUES (106, 2, 'new', now());
```

Kết quả:

```text
ERROR:  duplicate key value violates unique constraint "one_new_order_per_customer"
DETAIL:  Key (customer_id)=(2) already exists.
```

## 3. PRIMARY KEY

`PRIMARY KEY` = `UNIQUE` + `NOT NULL`, mỗi bảng một cái, được tự tạo unique index.

| Kiểu khóa | Ưu | Nhược |
|---|---|---|
| Surrogate `bigint identity` | Nhỏ, tăng dần, không đổi | Đoán được, cần database sinh |
| Surrogate UUID | Sinh ở client, không lộ số lượng | 16 byte; v4 rải rác trong index |
| Natural key (mã quốc gia) | Có nghĩa, bớt join | Nghiệp vụ đổi thì khóa phải đổi |
| Composite `(order_id, product_id)` | Tự nhiên cho bảng liên kết | Bảng con phải mang cả bộ |

Thực hành phổ biến: surrogate key làm primary key, **thêm** `UNIQUE` trên natural key để dữ liệu không trùng.

## 4. FOREIGN KEY

```sql
INSERT INTO orders VALUES (107, 999, 'new', now());
DELETE FROM products WHERE id = 1;
```

Kết quả:

```text
ERROR:  insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"
DETAIL:  Key (customer_id)=(999) is not present in table "customers".
ERROR:  update or delete on table "products" violates foreign key constraint "order_items_product_id_fkey" on table "order_items"
DETAIL:  Key (id)=(1) is still referenced from table "order_items".
```

Hành động khi xóa hoặc sửa khóa ở bảng cha:

| `ON DELETE` | Kết quả |
|---|---|
| `NO ACTION` (mặc định) | Báo lỗi, kiểm tra ở cuối câu lệnh (hoãn được) |
| `RESTRICT` | Báo lỗi ngay, không hoãn được |
| `CASCADE` | Xóa luôn dòng con |
| `SET NULL` / `SET DEFAULT` | Sửa cột khóa ngoại của dòng con |

```sql
ALTER TABLE orders DROP CONSTRAINT orders_customer_id_fkey;
ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL;
ALTER TABLE customers DROP CONSTRAINT customers_referrer_id_fkey;
DELETE FROM customers WHERE id = 1;
SELECT id, customer_id, status FROM orders ORDER BY id;
```

Kết quả:

```text
 id  | customer_id |  status
-----+-------------+-----------
 101 |        NULL | paid
 102 |        NULL | paid
 103 |           2 | new
 104 |        NULL | paid
 105 |           4 | cancelled
(5 rows)
```

> [!warning] Index cho foreign key
> Không có index trên `order_items.product_id`, mỗi lần xóa hoặc đổi khóa một product phải quét cả bảng con. Primary key `(order_id, product_id)` không giúp vì `product_id` đứng sau.
> ```sql
> CREATE INDEX ON order_items (product_id);
> ```
> MySQL InnoDB thì tự tạo index cho foreign key.

## 5. EXCLUDE: chống chồng lấn

Đặt phòng: cùng một phòng không được có hai khoảng thời gian giao nhau. `UNIQUE` không diễn đạt được "giao nhau".

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE bookings (
  room   int NOT NULL,
  during tstzrange NOT NULL,
  EXCLUDE USING gist (room WITH =, during WITH &&)
);
INSERT INTO bookings VALUES (1, '[2026-05-01 09:00, 2026-05-01 10:00)');
INSERT INTO bookings VALUES (1, '[2026-05-01 10:00, 2026-05-01 11:00)');
INSERT INTO bookings VALUES (1, '[2026-05-01 09:30, 2026-05-01 10:30)');
```

Kết quả:

```text
ERROR:  conflicting key value violates exclusion constraint "bookings_room_during_excl"
DETAIL:  Key (room, during)=(1, ["2026-05-01 09:30:00+07","2026-05-01 10:30:00+07")) conflicts with existing key (room, during)=(1, ["2026-05-01 09:00:00+07","2026-05-01 10:00:00+07")).
```

Khoảng `[)` chứa đầu, không chứa cuối nên hai lịch nối tiếp nhau không đụng. PostgreSQL 18 thêm cú pháp `PRIMARY KEY (room, during WITHOUT OVERLAPS)` và foreign key `PERIOD` (chưa chạy ở đây).

## 6. Deferrable và NOT VALID

Constraint `DEFERRABLE INITIALLY DEFERRED` được kiểm tra lúc `COMMIT`, cần cho dữ liệu phụ thuộc vòng hoặc hoán đổi giá trị unique.

```sql
CREATE TABLE seats (seat int UNIQUE DEFERRABLE INITIALLY DEFERRED, who text);
INSERT INTO seats VALUES (1, 'An'), (2, 'Bình');
BEGIN;
UPDATE seats SET seat = 2 WHERE who = 'An';
UPDATE seats SET seat = 1 WHERE who = 'Bình';
COMMIT;
SELECT * FROM seats ORDER BY seat;
```

Kết quả:

```text
 seat | who
------+------
    1 | Bình
    2 | An
(2 rows)
```

Thêm constraint vào bảng lớn đang có dữ liệu:

```sql
ALTER TABLE products ADD CONSTRAINT price_positive CHECK (price > 0) NOT VALID;
ALTER TABLE products VALIDATE CONSTRAINT price_positive;
```

`NOT VALID` bỏ qua dữ liệu cũ (chỉ giữ lock ngắn) nhưng kiểm tra ghi mới. `VALIDATE` quét dữ liệu cũ với lock nhẹ, không chặn đọc ghi. Từ PostgreSQL 18 có thêm trạng thái `NOT ENFORCED` cho `CHECK` và foreign key (khai báo nhưng không kiểm tra).

## 7. Lỗi thường gặp

- ❌ Chỉ validate ở ứng dụng. ✅ Validate ở cả hai: ứng dụng để báo lỗi đẹp, database để bảo đảm.
- ❌ `CASCADE` tùy tiện trên dữ liệu quan trọng: xóa một khách mất hết hóa đơn. ✅ `RESTRICT` hoặc soft delete.
- ❌ Không đặt tên constraint rồi phải dò. ✅ `CONSTRAINT orders_total_positive CHECK (...)`.
- ❌ Bỏ foreign key "cho nhanh". ✅ Đo chi phí thật trước; dữ liệu mồ côi đắt hơn nhiều.

Trong ứng dụng, bắt lỗi theo **SQLSTATE**, không theo nội dung thông báo:

| SQLSTATE | Tên |
|---|---|
| `23502` | not_null_violation |
| `23503` | foreign_key_violation |
| `23505` | unique_violation |
| `23514` | check_violation |
| `23P01` | exclusion_violation |

## 8. Câu hỏi phỏng vấn

> [!question]- Đã validate ở code thì cần constraint làm gì?
> Code có nhiều đường ghi và có race condition giữa kiểm tra và ghi. Constraint là chốt cuối, được database đảm bảo khi chạy đồng thời.

> [!question]- Foreign key có tự tạo index không?
> PostgreSQL: không. MySQL InnoDB: có.

> [!question]- Unique constraint có cho nhiều NULL không?
> Mặc định có, trong cả PostgreSQL và MySQL. PostgreSQL 15+ tắt được bằng `NULLS NOT DISTINCT`.

## Tham khảo

- [PostgreSQL: Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- [PostgreSQL: Error Codes](https://www.postgresql.org/docs/current/errcodes-appendix.html)
- [MySQL: CHECK Constraints](https://dev.mysql.com/doc/refman/9.7/en/create-table-check-constraints.html)

---

- Trước đó: [Kiểu dữ liệu và NULL](04-data-types-null.md)
- Tiếp theo: [Mô hình hóa và chuẩn hóa](06-data-modeling-normalization.md)
