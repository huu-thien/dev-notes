---
title: "Kiểu dữ liệu, mảng và aggregate function"
status: done
---

# Kiểu dữ liệu, mảng và aggregate function

> [!summary] Tóm tắt 30 giây
> - Tiền dùng `numeric` hoặc số nguyên theo đơn vị nhỏ nhất. Thời điểm dùng `timestamptz`. Chuỗi dùng `text`.
> - Khoá tự tăng dùng `GENERATED ... AS IDENTITY` thay `serial`.
> - Aggregate bỏ qua `NULL`. Trên tập rỗng, `sum` trả `NULL` còn `count` trả 0.
> - Mảng tiện cho danh sách nhỏ không cần foreign key. Truy vấn mảng cần GIN và toán tử `@>`, `&&`.

## Mục lục

- [1. Database, schema, bảng](#1-database-schema-bảng)
- [2. Kiểu dữ liệu](#2-kiểu-dữ-liệu)
- [3. Lệnh DDL và DML cơ bản](#3-lệnh-ddl-và-dml-cơ-bản)
- [4. Aggregate function](#4-aggregate-function)
- [5. FILTER, ordered-set, ROLLUP](#5-filter-ordered-set-rollup)
- [6. Mảng](#6-mảng)
- [7. Function, procedure, trigger](#7-function-procedure-trigger)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Database, schema, bảng

| Cấp | Ý nghĩa |
|---|---|
| Cluster | Một server, một thư mục dữ liệu, nhiều database |
| Database | Cách ly: một connection chỉ thấy một database, muốn truy vấn chéo phải dùng `postgres_fdw` hoặc `dblink` |
| Schema | Không gian tên trong database: bảng, view, index, function |
| Bảng | Cột (kiểu) và hàng (bản ghi) |

PostgreSQL là mã nguồn mở, bám sát chuẩn SQL, có MVCC, partitioning, nhiều loại index, kiểu tự định nghĩa và extension. Xem [khác biệt của PostgreSQL](../00-overview/01-what-makes-postgres-different.md).

## 2. Kiểu dữ liệu

| Kiểu | Kích thước | Ghi chú |
|---|---|---|
| `smallint`, `integer`, `bigint` | 2, 4, 8 byte | Khoá chính nên `bigint` |
| `numeric(p,s)` (= `decimal`) | Biến đổi | Chính xác |
| `real`, `double precision` (`float`) | 4, 8 byte | Gần đúng |
| `text`, `varchar(n)`, `char(n)` | Biến đổi | `text` và `varchar` cùng hiệu năng, `char(n)` chèn thêm khoảng trắng |
| `boolean` | 1 byte | `true`, `false`, `NULL` |
| `date`, `time`, `timestamp`, `timestamptz`, `interval` | | `timestamptz` lưu một thời điểm (UTC), hiển thị theo `timezone` |
| `uuid` | 16 byte | `gen_random_uuid()`, `uuidv7()` từ PG18 |
| `json`, `jsonb` | | [bài JSONB](03-jsonb-practical-usage.md) |
| `int[]`, `text[]` | | Mảng |
| `int4range`, `tstzrange` | | Khoảng, dùng với exclusion constraint hoặc `WITHOUT OVERLAPS` (PG18) |

```sql
SELECT 0.1::float8 + 0.2::float8, 0.1::numeric + 0.2;   -- 0.30000000000000004 | 0.3
SELECT 7/2, 7/2.0;                                      -- 3 | 3.5000000000000000
SELECT length('héllo'), octet_length('héllo');          -- 5 | 6
SELECT date '2026-01-31' + interval '1 month';          -- 2026-02-28 00:00:00
SET timezone = 'Asia/Ho_Chi_Minh';
SELECT timestamptz '2026-01-01 00:00+00';               -- 2026-01-01 07:00:00+07
```

## 3. Lệnh DDL và DML cơ bản

```sql
CREATE TABLE employees (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          text NOT NULL,
    age           int CHECK (age >= 0),
    department_id int
);
INSERT INTO employees (name, age, department_id) VALUES ('An', 30, 1), ('Binh', 28, 2);
SELECT id, name FROM employees WHERE age > 25;

ALTER TABLE employees ADD COLUMN email text;
ALTER TABLE employees ALTER COLUMN age SET DATA TYPE bigint;   -- viết lại bảng, lock mạnh
ALTER TABLE employees DROP COLUMN age;

UPDATE employees SET name = 'An Nguyen' WHERE id = 1;
DELETE FROM employees WHERE id = 2;
DROP TABLE employees;
```

PostgreSQL 18: cột generated mặc định là **virtual** (tính khi đọc), muốn lưu phải ghi `STORED`.

## 4. Aggregate function

```sql
CREATE TEMP TABLE e (name text, department text, salary int, is_active bool);
INSERT INTO e VALUES ('An','Eng',100,true), ('Binh','Eng',200,false),
                     ('Chi','Eng',NULL,true), ('Dung','Sales',150,true);

SELECT department, count(*) AS rows, count(salary) AS with_salary, count(DISTINCT salary) AS d,
       sum(salary), round(avg(salary), 2) AS avg, min(salary), max(salary),
       bool_and(is_active) AS all_a, bool_or(is_active) AS any_a,
       array_agg(name ORDER BY salary DESC NULLS LAST) AS arr,
       string_agg(name, ', ' ORDER BY name) AS str
FROM e GROUP BY department ORDER BY 1;
```

```text
 department | rows | with_salary | d | sum |  avg   | min | max | all_a | any_a |      arr      |      str
 Eng        |    3 |           2 | 2 | 300 | 150.00 | 100 | 200 | f     | t     | {Binh,An,Chi} | An, Binh, Chi
 Sales      |    1 |           1 | 1 | 150 | 150.00 | 150 | 150 | t     | t     | {Dung}        | Dung
```

- `avg` của Eng là 150, không phải 100: `NULL` bị bỏ qua.
- Thứ tự trong `array_agg`/`string_agg` chỉ đảm bảo khi có `ORDER BY` **bên trong** lời gọi.
- Trên tập rỗng: `sum` → `NULL`, `count` → `0`. Cần 0 thì `coalesce(sum(x), 0)`.

Khác: `jsonb_agg`, `jsonb_object_agg`, `any_value` (PG16+). `GROUP BY` và `HAVING`: [bài SQL](../../sql/09-aggregate-group-by-having.md).

## 5. FILTER, ordered-set, ROLLUP

```sql
SELECT count(*) FILTER (WHERE is_active)                AS active,
       sum(salary) FILTER (WHERE department = 'Eng')    AS eng,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY salary) AS median,
       mode() WITHIN GROUP (ORDER BY department)        AS mode
FROM e;
-- 3 | 300 | 150 | Eng

SELECT department, name, count(*), GROUPING(department, name) AS g
FROM e GROUP BY ROLLUP (department, name) ORDER BY department, name;
```

`ROLLUP` thêm dòng tổng phụ theo `department` (`g = 1`) và tổng chung (`g = 3`). Còn có `CUBE` và `GROUPING SETS`.

## 6. Mảng

```sql
SELECT array_length(ARRAY[1,2,3,4], 1);                -- 4
SELECT array_length('{}'::int[], 1), cardinality('{}'::int[]);   -- NULL | 0
SELECT (ARRAY[10,20,30])[1], (ARRAY[10,20,30])[0], (ARRAY[10,20,30])[2:3];  -- 10 | NULL | {20,30}
```

Chỉ số bắt đầu từ **1**.

| Hàm | Ví dụ | Kết quả |
|---|---|---|
| `array_cat` | `array_cat(ARRAY[1,2], ARRAY[3,4])` | `{1,2,3,4}` |
| `array_remove` | `array_remove(ARRAY[1,2,3,2,4], 2)` | `{1,3,4}` |
| `array_replace` | `array_replace(ARRAY[1,2,3,2,4], 2, 5)` | `{1,5,3,5,4}` |
| `array_position` / `_positions` | `array_position(ARRAY[1,2,3,4], 3)` | `3` |
| `array_to_string` | `array_to_string(ARRAY['Alice','Bob','Charlie'], ', ')` | `Alice, Bob, Charlie` |
| `string_to_array` | `string_to_array('Alice,Bob,Charlie', ',')` | `{Alice,Bob,Charlie}` |
| `unnest` | `SELECT unnest(ARRAY[1,2,3])` | 3 dòng |

```sql
SELECT * FROM unnest(ARRAY[1,2,3], ARRAY['one','two']) AS t(num, word);
-- 1 | one ; 2 | two ; 3 | NULL     (mảng ngắn được bù NULL, chỉ dùng được trong FROM)

SELECT 2 = ANY(ARRAY[1,2]), ARRAY[1,2] @> ARRAY[2], ARRAY[1,2] && ARRAY[2,9];  -- t | t | t
```

Index:

```sql
CREATE TABLE posts (id int GENERATED ALWAYS AS IDENTITY, tags text[]);
CREATE INDEX ON posts USING gin (tags);

EXPLAIN SELECT * FROM posts WHERE tags @> ARRAY['t5'];   -- Bitmap Index Scan on posts_tags_idx
EXPLAIN SELECT * FROM posts WHERE 't5' = ANY(tags);      -- Seq Scan
```

`= ANY(cột_mảng)` không dùng GIN. Truyền danh sách id từ ứng dụng thì `WHERE id = ANY($1)` lại rất tốt (một tham số, plan ổn định).

Cần foreign key, thuộc tính đi kèm, hoặc danh sách lớn hay đổi thì dùng bảng nối.

## 7. Function, procedure, trigger

```sql
CREATE FUNCTION order_total(p_order bigint) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT coalesce(sum(quantity * unit_price_cents), 0) FROM order_items WHERE order_id = p_order
$$;
SELECT order_total(1), order_total(-1);   -- 5000 | 0
```

| Volatility | Nghĩa | Ảnh hưởng |
|---|---|---|
| `IMMUTABLE` | Cùng input luôn cùng output | Dùng được trong index |
| `STABLE` | Không đổi trong một câu lệnh, chỉ đọc | Dùng được trong điều kiện index |
| `VOLATILE` (mặc định) | Có thể khác mỗi lần gọi | Gọi cho từng dòng |

```sql
CREATE OR REPLACE FUNCTION touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $$;

CREATE TRIGGER t_touch BEFORE UPDATE ON users
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION touch();
```

**Procedure** (`CALL`) được `COMMIT` giữa chừng, function thì không:

```sql
CREATE PROCEDURE purge(batch int) LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  LOOP
    DELETE FROM posts WHERE id IN (SELECT id FROM posts WHERE id <= 25000 LIMIT batch);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE 'deleted %', n;
    EXIT WHEN n = 0;
    COMMIT;
  END LOOP;
END $$;
CALL purge(10000);   -- deleted 10000, 10000, 5000, 0
```

Đọc thêm: [function, procedure, trigger](../../sql/14-functions-procedures-triggers.md).

## 8. Câu hỏi phỏng vấn

> [!question]- `timestamp` và `timestamptz` khác gì?
> `timestamptz` là một thời điểm tuyệt đối (lưu UTC, **không** lưu tên múi giờ). `timestamp` là số trên đồng hồ treo tường, không biết ở đâu.

> [!question]- `count(*)`, `count(col)`, `count(DISTINCT col)`?
> Mọi dòng, dòng có `col` khác `NULL`, số giá trị khác nhau.

> [!question]- Vì sao không đặt `char(n)` cho mã cố định độ dài?
> Nó đệm khoảng trắng và không nhanh hơn. `text` kèm `CHECK (length(x) = n)` rõ hơn.

## Tham khảo

- [Data types](https://www.postgresql.org/docs/current/datatype.html)
- [Aggregate functions](https://www.postgresql.org/docs/current/functions-aggregate.html)
- [Array functions](https://www.postgresql.org/docs/current/functions-array.html)

---

⬅️ Trước: [Pagination và đếm](06-pagination-and-counting.md) · ➡️ Sau: [Bài thực hành: shop với JSONB](08-practice-jsonb-shop.md)
