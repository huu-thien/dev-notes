---
title: "Function, procedure và trigger"
status: done
---

# Function, procedure và trigger

> [!summary] Tóm tắt 30 giây
> - **Function** trả giá trị, gọi trong query. **Procedure** gọi bằng `CALL`, được `COMMIT` bên trong.
> - **Trigger** chạy tự động khi có `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`. Trong PostgreSQL, trigger gọi một **trigger function**.
> - Khai báo đúng `IMMUTABLE` / `STABLE` / `VOLATILE`.
> - Trigger là logic ẩn: hợp cho audit và bất biến đơn giản, không hợp cho quy trình nghiệp vụ dài.

## Mục lục

- [1. SQL function](#1-sql-function)
- [2. PL/pgSQL](#2-plpgsql)
- [3. Volatility](#3-volatility)
- [4. Procedure](#4-procedure)
- [5. Trigger](#5-trigger)
- [6. Trigger cấp statement và audit](#6-trigger-cấp-statement-và-audit)
- [7. SECURITY DEFINER](#7-security-definer)
- [8. Có nên đặt logic trong database](#8-có-nên-đặt-logic-trong-database)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. SQL function

```sql
CREATE FUNCTION order_total(p_order int) RETURNS numeric
LANGUAGE sql STABLE
RETURN (SELECT coalesce(sum(qty * unit_price), 0) FROM order_items WHERE order_id = p_order);

SELECT id, order_total(id) FROM orders ORDER BY id;
```

Kết quả:

```text
 id  | order_total
-----+-------------
 101 |    30600000
 102 |      900000
 103 |     1200000
 104 |      900000
 105 |    30000000
(5 rows)
```

Cú pháp `RETURN` / `BEGIN ATOMIC` (PostgreSQL 14+) được phân tích lúc tạo, database biết function phụ thuộc bảng nào.

Trả về nhiều dòng:

```sql
CREATE FUNCTION orders_of(p_customer int)
RETURNS TABLE (order_id int, status text)
LANGUAGE sql STABLE
AS $$
  SELECT id, status FROM orders WHERE customer_id = p_customer ORDER BY id
$$;

SELECT * FROM orders_of(1);
```

Kết quả:

```text
 order_id | status
----------+--------
      101 | paid
      102 | paid
(2 rows)
```

## 2. PL/pgSQL

Khi cần biến, rẽ nhánh, vòng lặp, xử lý lỗi:

```sql
CREATE FUNCTION place_item(p_order int, p_product int, p_qty int) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_price numeric;
BEGIN
  UPDATE products SET stock = stock - p_qty
  WHERE id = p_product AND stock >= p_qty
  RETURNING price INTO v_price;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'hết hàng cho product %', p_product USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO order_items VALUES (p_order, p_product, p_qty, v_price);
  RETURN 'ok';
END
$$;

SELECT place_item(103, 1, 1);
SELECT place_item(103, 4, 1);
SELECT stock FROM products WHERE id IN (1, 4) ORDER BY id;
```

Kết quả:

```text
 place_item
------------
 ok
(1 row)

ERROR:  hết hàng cho product 4
CONTEXT:  PL/pgSQL function place_item(integer,integer,integer) line 10 at RAISE
 stock
-------
     4
     0
(2 rows)
```

Cả thân function chạy trong transaction của câu gọi: lỗi giữa chừng thì mọi thay đổi của câu đó bị hủy. Khối `BEGIN ... EXCEPTION WHEN unique_violation THEN ... END` tạo một subtransaction, dùng nhiều trong vòng lặp thì tốn kém.

## 3. Volatility

| Loại | Cam kết | Ví dụ | Hệ quả |
|---|---|---|---|
| `IMMUTABLE` | Cùng tham số luôn cùng kết quả | `lower(text)`, phép toán | Dùng được trong expression index |
| `STABLE` | Không đổi trong một câu lệnh | đọc bảng, `now()` | Dùng được làm điều kiện index scan |
| `VOLATILE` (mặc định) | Có thể khác mỗi lần gọi, có side effect | `random()`, `nextval()` | Gọi lại cho từng dòng |

Khai `IMMUTABLE` cho function đọc bảng là **sai** và làm index cho ra kết quả cũ. Các thuộc tính khác: `STRICT` (tham số `NULL` thì trả `NULL`), `PARALLEL SAFE`.

## 4. Procedure

Có từ PostgreSQL 11. Khác function ở chỗ **điều khiển transaction** được, hợp cho job xử lý theo lô:

```sql
CREATE TABLE logs (id int, old boolean);
INSERT INTO logs SELECT g, g <= 2500 FROM generate_series(1, 3000) g;

CREATE PROCEDURE purge_logs(batch int)
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  LOOP
    DELETE FROM logs WHERE ctid IN (SELECT ctid FROM logs WHERE old LIMIT batch);
    GET DIAGNOSTICS n = ROW_COUNT;
    EXIT WHEN n = 0;
    RAISE NOTICE 'xóa % dòng', n;
    COMMIT;
  END LOOP;
END
$$;

CALL purge_logs(1000);
SELECT count(*) FROM logs;
```

Kết quả:

```text
NOTICE:  xóa 1000 dòng
NOTICE:  xóa 1000 dòng
NOTICE:  xóa 500 dòng
 count
-------
   500
(1 row)
```

| | Function | Procedure |
|---|---|---|
| Gọi | `SELECT f()` | `CALL p()` |
| Trả về | Giá trị hoặc tập dòng | Qua tham số `OUT` / `INOUT` |
| `COMMIT` bên trong | Không | Có (khi `CALL` không nằm trong transaction khối ngoài) |

## 5. Trigger

```sql
ALTER TABLE products ADD COLUMN updated_at timestamptz;

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

CREATE TRIGGER products_updated_at
BEFORE UPDATE ON products
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();

UPDATE products SET price = 310000 WHERE id = 2;
UPDATE products SET price = price WHERE id = 3;
SELECT id, updated_at IS NOT NULL AS da_cap_nhat FROM products WHERE id IN (2, 3) ORDER BY id;
```

Kết quả:

```text
 id | da_cap_nhat
----+-------------
  2 | t
  3 | f
(2 rows)
```

Cú pháp MySQL khác: viết thân ngay trong trigger (`FOR EACH ROW SET NEW.updated_at = NOW()`), và cho riêng cột thời gian thì `ON UPDATE CURRENT_TIMESTAMP` là đủ.

| Thời điểm | Dùng cho | Giá trị trả về (row trigger) |
|---|---|---|
| `BEFORE` | Sửa hoặc từ chối dòng trước khi ghi | `NEW` đã sửa; `NULL` = bỏ qua dòng |
| `AFTER` | Ghi audit, cập nhật bảng khác | Bị bỏ qua |
| `INSTEAD OF` | Ghi vào view | Cho view |

`INSERT` chỉ có `NEW`, `DELETE` chỉ có `OLD`. Nhiều trigger cùng loại chạy theo **thứ tự tên**.

## 6. Trigger cấp statement và audit

Một `UPDATE` 100.000 dòng gọi row trigger 100.000 lần. Trigger cấp statement với **transition table** xử lý cả lô một lần:

```sql
CREATE TABLE price_audit (product_id int, old_price numeric, new_price numeric, at timestamptz DEFAULT now());

CREATE FUNCTION audit_price() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO price_audit (product_id, old_price, new_price)
  SELECT o.id, o.price, n.price
  FROM old_rows o JOIN new_rows n USING (id)
  WHERE o.price IS DISTINCT FROM n.price;
  RETURN NULL;
END
$$;

CREATE TRIGGER products_price_audit
AFTER UPDATE ON products
REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION audit_price();

UPDATE products SET price = price + 1000 WHERE category_id = 4;
SELECT product_id, old_price, new_price FROM price_audit ORDER BY product_id;
```

Kết quả:

```text
 product_id | old_price | new_price
------------+-----------+-----------
          2 |    310000 |    311000
          3 |    900000 |    901000
(2 rows)
```

## 7. SECURITY DEFINER

Mặc định function chạy với quyền **người gọi** (`SECURITY INVOKER`). `SECURITY DEFINER` chạy với quyền chủ function, giống `setuid`. Bắt buộc kèm:

```sql
ALTER FUNCTION admin_reset(int) SET search_path = pg_catalog, public, pg_temp;
REVOKE ALL ON FUNCTION admin_reset(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_reset(int) TO support;
```

Không cố định `search_path` thì người gọi có thể đặt object trùng tên để chiếm quyền.

## 8. Có nên đặt logic trong database

| Nên | Không nên |
|---|---|
| Bất biến mà mọi client phải tuân theo | Quy trình nghiệp vụ nhiều bước |
| Audit, `updated_at` | Gọi HTTP, gửi email từ trigger |
| Thao tác tập lớn gần dữ liệu | Logic mà đội không test và version được |

Muốn phát sự kiện ra ngoài: ghi vào bảng **outbox** trong cùng transaction, worker đọc rồi gửi.

## 9. Câu hỏi phỏng vấn

> [!question]- Function khác procedure thế nào?
> Function trả giá trị và dùng trong query, không commit được. Procedure gọi bằng `CALL` và điều khiển transaction được.

> [!question]- Nhược điểm của trigger?
> Chạy ngầm nên khó debug, làm ghi chậm và giữ lock lâu hơn, dễ tạo chuỗi trigger gọi nhau.

> [!question]- BEFORE và AFTER trigger chọn thế nào?
> Cần sửa dữ liệu sắp ghi thì `BEFORE`. Cần dữ liệu đã chốt để ghi nơi khác thì `AFTER`.

## Tham khảo

- [PostgreSQL: CREATE FUNCTION](https://www.postgresql.org/docs/current/sql-createfunction.html)
- [PostgreSQL: CREATE PROCEDURE](https://www.postgresql.org/docs/current/sql-createprocedure.html)
- [PostgreSQL: Trigger Behavior](https://www.postgresql.org/docs/current/trigger-definition.html)
- [PostgreSQL: Function Volatility](https://www.postgresql.org/docs/current/xfunc-volatility.html)

---

- Trước đó: [View](13-views.md)
- Tiếp theo: [Index](15-indexes.md)
