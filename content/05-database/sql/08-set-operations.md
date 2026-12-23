---
title: "Set operation: UNION, INTERSECT, EXCEPT"
status: done
---

# Set operation: UNION, INTERSECT, EXCEPT

> [!summary] Tóm tắt 30 giây
> - JOIN ghép bảng theo **chiều ngang** (thêm cột). Set operation ghép kết quả theo **chiều dọc** (thêm dòng).
> - Các vế phải có **cùng số cột**, kiểu tương thích. Tên cột lấy theo vế đầu.
> - Không có `ALL` thì loại dòng trùng. Dùng `UNION ALL` khi không cần khử trùng: rẻ hơn.

## Mục lục

- [1. Ba phép toán](#1-ba-phép-toán)
- [2. UNION và UNION ALL](#2-union-và-union-all)
- [3. INTERSECT và EXCEPT](#3-intersect-và-except)
- [4. Quy tắc cột, ORDER BY, LIMIT](#4-quy-tắc-cột-order-by-limit)
- [5. Thứ tự ưu tiên](#5-thứ-tự-ưu-tiên)
- [6. Ứng dụng](#6-ứng-dụng)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ba phép toán

| Phép | Giữ lại | Bản giữ trùng |
|---|---|---|
| `UNION` | Dòng có ở A **hoặc** B | `UNION ALL`: m + n bản |
| `INTERSECT` | Dòng có ở **cả hai** | `INTERSECT ALL`: min(m, n) bản |
| `EXCEPT` | Dòng có ở A mà **không** có ở B | `EXCEPT ALL`: max(m − n, 0) bản |

MySQL có `UNION` từ lâu, còn `INTERSECT` và `EXCEPT` từ 8.0.31. Oracle dùng `MINUS` cho `EXCEPT`.

## 2. UNION và UNION ALL

```sql
CREATE TABLE suppliers (id int PRIMARY KEY, name text, city text);
INSERT INTO suppliers VALUES (1, 'David', 'Hà Nội'), (2, 'An', 'Huế'), (3, 'Eve', NULL);
```

Thêm bảng nhà cung cấp:

```sql
CREATE TABLE suppliers (id int PRIMARY KEY, name text, city text);
INSERT INTO suppliers VALUES (1, 'David', 'Hà Nội'), (2, 'An', 'Huế'), (3, 'Eve', NULL);
```

```sql
SELECT name FROM customers
UNION
SELECT name FROM suppliers
ORDER BY name;
```

Kết quả:

```text
 name
-------
 An
 Bình
 Chi
 David
 Dũng
 Eve
(6 rows)
```

```sql
SELECT name FROM customers
UNION ALL
SELECT name FROM suppliers
ORDER BY name;
```

Kết quả:

```text
 name
-------
 An
 An
 Bình
 Chi
 David
 Dũng
 Eve
(7 rows)
```

`An` xuất hiện hai lần với `UNION ALL`. `UNION` phải sort hoặc hash toàn bộ để khử trùng.

Mỗi vế có `WHERE` riêng:

```sql
SELECT name FROM customers WHERE city = 'Hà Nội'
UNION
SELECT name FROM suppliers WHERE city = 'Hà Nội'
ORDER BY name;
```

Kết quả:

```text
 name
-------
 An
 David
 Dũng
(3 rows)
```

## 3. INTERSECT và EXCEPT

```sql
SELECT city FROM customers
INTERSECT
SELECT city FROM suppliers
ORDER BY city;
```

Kết quả:

```text
  city
--------
 Hà Nội
 NULL
(2 rows)
```

`NULL` được coi là **bằng nhau** trong set operation (khác với `=`), nên `NULL` cũng nằm trong phần giao.

```sql
SELECT city FROM customers
EXCEPT
SELECT city FROM suppliers;
```

Kết quả:

```text
  city
---------
 Đà Nẵng
(1 row)
```

```sql
SELECT x FROM (VALUES (1), (1), (1), (2)) a(x)
EXCEPT ALL
SELECT x FROM (VALUES (1)) b(x)
ORDER BY x;
```

Kết quả:

```text
 x
---
 1
 1
 2
(3 rows)
```

## 4. Quy tắc cột, ORDER BY, LIMIT

Ghép theo **vị trí**, không theo tên. Đảo cột mà cùng kiểu thì ra dữ liệu sai mà không báo lỗi.

```sql
SELECT id, name FROM customers
UNION
SELECT name FROM suppliers;
```

Kết quả:

```text
ERROR:  each UNION query must have the same number of columns
LINE 3: SELECT name FROM suppliers;
               ^
```

Hai nguồn lệch cột thì bù bằng `NULL` hoặc hằng số, thêm cột đánh dấu nguồn:

```sql
SELECT 'customer' AS kind, name, email FROM customers WHERE id <= 2
UNION ALL
SELECT 'supplier', name, NULL FROM suppliers
ORDER BY kind, name;
```

Kết quả:

```text
   kind   | name  |      email
----------+-------+------------------
 customer | An    | an@example.com
 customer | Bình  | binh@example.com
 supplier | An    | NULL
 supplier | David | NULL
 supplier | Eve   | NULL
(5 rows)
```

`ORDER BY` và `LIMIT` cuối cùng áp cho **cả** kết quả. Muốn áp riêng từng vế thì bọc ngoặc:

```sql
(SELECT name, price FROM products ORDER BY price DESC, id LIMIT 1)
UNION ALL
(SELECT name, price FROM products ORDER BY price, id LIMIT 1);
```

Kết quả:

```text
    name    |  price
------------+----------
 Laptop Pro | 30000000
 Sách SQL   |   200000
(2 rows)
```

## 5. Thứ tự ưu tiên

`INTERSECT` được tính **trước** `UNION` và `EXCEPT`. Dùng ngoặc để khỏi nhầm.

```sql
SELECT 1 AS x UNION SELECT 2 INTERSECT SELECT 3;
(SELECT 1 AS x UNION SELECT 2) INTERSECT SELECT 3;
```

Kết quả:

```text
 x
---
 1
(1 row)

 x
---
(0 rows)
```

## 6. Ứng dụng

**So sánh hai tập dữ liệu** (sau migration, sau khi viết lại query): kết quả rỗng nghĩa là giống nhau, kể cả số bản trùng.

```sql
(SELECT * FROM old_result EXCEPT ALL SELECT * FROM new_result)
UNION ALL
(SELECT * FROM new_result EXCEPT ALL SELECT * FROM old_result);
```

**Thay cho `OR` trên hai cột khác nhau** khi planner không dùng index tốt:

```sql
SELECT * FROM messages WHERE sender_id = 1
UNION
SELECT * FROM messages WHERE receiver_id = 1;
```

Dùng `UNION` (không `ALL`) vì một dòng có thể khớp cả hai vế. PostgreSQL thường tự làm được bằng `BitmapOr`, nên đo trước khi viết lại.

## 7. Lỗi thường gặp

- ❌ Dùng `UNION` theo thói quen khi hai vế không thể trùng. ✅ `UNION ALL`.
- ❌ Cho rằng `UNION ALL` giữ thứ tự vế trên trước vế dưới. ✅ Thêm cột thứ tự rồi `ORDER BY`.
- ❌ Ghép lệch vị trí cột. ✅ Liệt kê cột tường minh, không `SELECT *`.
- ❌ Dùng `EXCEPT` để lấy "dòng của A không có trong B theo id" khi cần cả cột khác. ✅ `NOT EXISTS`.

## 8. Câu hỏi phỏng vấn

> [!question]- UNION khác UNION ALL thế nào?
> `UNION` loại dòng trùng nên tốn thêm sort hoặc hash. `UNION ALL` nối thẳng.

> [!question]- UNION khác JOIN thế nào?
> `UNION` thêm dòng từ các tập cùng cấu trúc. `JOIN` thêm cột dựa trên điều kiện ghép.

> [!question]- Mô phỏng INTERSECT trên MySQL cũ?
> `SELECT DISTINCT` kèm `EXISTS`, dùng `<=>` nếu cần coi `NULL` bằng nhau.

## Tham khảo

- [PostgreSQL: Combining Queries](https://www.postgresql.org/docs/current/queries-union.html)
- [MySQL: Set Operations](https://dev.mysql.com/doc/refman/9.7/en/set-operations.html)

---

- Trước đó: [JOIN](07-joins.md)
- Tiếp theo: [Aggregate, GROUP BY, HAVING](09-aggregate-group-by-having.md)
