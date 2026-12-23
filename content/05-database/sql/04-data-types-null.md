---
title: "Kiểu dữ liệu và NULL"
status: done
---

# Kiểu dữ liệu và NULL

> [!summary] Tóm tắt 30 giây
> - Tiền dùng `numeric` (hoặc số nguyên đơn vị nhỏ nhất), **không** dùng `float`.
> - Thời điểm dùng `timestamptz`. Chuỗi trong PostgreSQL cứ dùng `text`, giới hạn độ dài bằng constraint.
> - `NULL` là "không biết". So sánh với `NULL` cho `UNKNOWN`, và `WHERE` chỉ giữ dòng `TRUE`.
> - Kiểm tra bằng `IS NULL`, thay giá trị bằng `COALESCE`.

## Mục lục

- [1. Số](#1-số)
- [2. Chuỗi](#2-chuỗi)
- [3. Thời gian](#3-thời-gian)
- [4. Các kiểu khác](#4-các-kiểu-khác)
- [5. Ép kiểu](#5-ép-kiểu)
- [6. NULL và logic ba giá trị](#6-null-và-logic-ba-giá-trị)
- [7. NULL trong aggregate, sort, unique](#7-null-trong-aggregate-sort-unique)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Số

| Kiểu | Kích thước | Dùng cho |
|---|---|---|
| `smallint` | 2 byte | -32 768 đến 32 767 |
| `int` | 4 byte | khoảng ±2,1 tỷ |
| `bigint` | 8 byte | khóa chính bảng lớn, số đếm |
| `numeric(p,s)` | thay đổi | tiền, số cần chính xác |
| `real`, `double precision` | 4, 8 byte | đo đạc, khoa học, chấp nhận sai số |

```sql
SELECT 0.1::float8 + 0.2::float8 AS float_sum,
       0.1::numeric + 0.2::numeric AS numeric_sum,
       7 / 2 AS int_div,
       7 / 2.0 AS num_div;
```

Kết quả:

```text
      float_sum      | numeric_sum | int_div |      num_div
---------------------+-------------+---------+--------------------
 0.30000000000000004 |         0.3 |       3 | 3.5000000000000000
(1 row)
```

Chia hai số nguyên cho ra số nguyên trong PostgreSQL (MySQL trả về số thập phân, dùng `DIV` cho chia nguyên).

```sql
SELECT 2147483647 + 1;
```

Kết quả:

```text
ERROR:  integer out of range
```

Tự tăng: chuẩn hiện nay là `GENERATED ALWAYS AS IDENTITY`; `serial` là cách cũ. Sequence **không liền mạch**: rollback không trả lại số đã lấy.

## 2. Chuỗi

| Kiểu | Ghi chú |
|---|---|
| `text` | Không giới hạn khai báo (tối đa khoảng 1 GB) |
| `varchar(n)` | Tối đa `n` **ký tự**, không nhanh hơn `text` |
| `char(n)` | Đệm khoảng trắng cho đủ `n`, hầu như không nên dùng |

```sql
SELECT length('Đà Nẵng') AS ky_tu, octet_length('Đà Nẵng') AS byte,
       'An' = 'an' AS phan_biet_hoa_thuong,
       lower('AN@Example.com') AS chuan_hoa;
```

Kết quả:

```text
 ky_tu | byte | phan_biet_hoa_thuong |   chuan_hoa
-------+------+----------------------+----------------
     7 |   11 | f                    | an@example.com
(1 row)
```

PostgreSQL mặc định **phân biệt hoa thường**. MySQL với collation mặc định `utf8mb4_0900_ai_ci` thì không phân biệt hoa thường và dấu. Email nên chuẩn hóa khi ghi, hoặc đặt unique index trên `lower(email)`.

Luôn dùng encoding UTF-8. Trong MySQL chọn `utf8mb4`; `utf8mb3` chỉ chứa được 3 byte mỗi ký tự nên không lưu được emoji.

## 3. Thời gian

| Kiểu | Lưu gì |
|---|---|
| `date` | Ngày lịch |
| `timestamp` | Ngày giờ "trên đồng hồ", không biết múi giờ |
| `timestamptz` | Một **thời điểm**. Lưu dạng UTC, hiển thị theo `TimeZone` của session |
| `interval` | Khoảng thời gian |

`timestamptz` **không lưu** múi giờ đã nhập. Cần giữ thì thêm cột `text` chứa tên IANA (`Asia/Ho_Chi_Minh`).

```sql
SET TimeZone = 'Asia/Ho_Chi_Minh';
SELECT '2026-05-01 08:00+07'::timestamptz AS vn;
SET TimeZone = 'UTC';
SELECT '2026-05-01 08:00+07'::timestamptz AS utc;
```

Kết quả:

```text
           vn
------------------------
 2026-05-01 08:00:00+07
(1 row)

          utc
------------------------
 2026-05-01 01:00:00+00
(1 row)
```

```sql
SELECT date '2026-01-31' + interval '1 month' AS cong_thang,
       date '2026-03-01' - date '2026-02-01'  AS so_ngay,
       date_trunc('month', timestamp '2026-05-17 10:20') AS dau_thang;
```

Kết quả:

```text
     cong_thang      | so_ngay |      dau_thang
---------------------+---------+---------------------
 2026-02-28 00:00:00 |      28 | 2026-05-01 00:00:00
(1 row)
```

Lọc theo ngày bằng **khoảng nửa mở**, giữ cột trần để index dùng được:

```sql
-- ❌ bọc cột trong hàm, BETWEEN còn làm sót cuối ngày
WHERE date(created_at) = '2026-05-03'
WHERE created_at BETWEEN '2026-05-03' AND '2026-05-03 23:59:59'

-- ✅
WHERE created_at >= '2026-05-03' AND created_at < '2026-05-04'
```

## 4. Các kiểu khác

| Kiểu | Dùng cho | Lưu ý |
|---|---|---|
| `boolean` | cờ | MySQL `BOOLEAN` chỉ là `TINYINT(1)` |
| `uuid` | khóa sinh ở client, không đoán được | UUIDv4 ngẫu nhiên làm B-tree chèn rải rác; PostgreSQL 18 có `uuidv7()` sắp theo thời gian |
| `jsonb` | dữ liệu schema thay đổi | Lọc được, index được bằng GIN. Cột hay lọc và join nên tách riêng |
| `text[]` | danh sách nhỏ | Không đặt foreign key cho phần tử được |
| `enum` | tập giá trị ổn định | Thêm giá trị dễ, bỏ giá trị khó; `CHECK` hoặc bảng tra linh hoạt hơn |
| `bytea` | nhị phân | File lớn nên để object storage |
| `daterange`, `tstzrange` | khoảng | Kết hợp exclusion constraint chống chồng lấn |

```sql
SELECT '{"color": "đen", "tags": ["a", "b"]}'::jsonb ->> 'color' AS color,
       '{"tags": ["a", "b"]}'::jsonb @> '{"tags": ["b"]}'        AS co_b,
       gen_random_uuid() IS NOT NULL                              AS uuid_v4;
```

Kết quả:

```text
 color | co_b | uuid_v4
-------+------+---------
 đen   | t    | t
(1 row)
```

## 5. Ép kiểu

`CAST(x AS type)` là chuẩn SQL, `x::type` là cú pháp PostgreSQL. PostgreSQL ít ép ngầm, MySQL ép ngầm nhiều nên dễ ra kết quả lạ.

```sql
SELECT '10'::int + 5 AS ok;
SELECT 'abc'::int;
```

Kết quả:

```text
 ok
----
 15
(1 row)

ERROR:  invalid input syntax for type integer: "abc"
LINE 1: SELECT 'abc'::int;
               ^
```

## 6. NULL và logic ba giá trị

Một biểu thức logic nhận `TRUE`, `FALSE` hoặc `UNKNOWN` (biểu diễn bằng `NULL`).

| A | B | A AND B | A OR B | NOT A |
|---|---|---|---|---|
| TRUE | UNKNOWN | UNKNOWN | TRUE | FALSE |
| FALSE | UNKNOWN | FALSE | UNKNOWN | TRUE |
| UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |

```sql
SELECT NULL = NULL          AS eq,
       NULL <> 1            AS ne,
       NULL IS NULL         AS is_null,
       NULL IS NOT DISTINCT FROM NULL AS not_distinct,
       1 + NULL             AS plus,
       'a' || NULL          AS concat_op,
       concat('a', NULL)    AS concat_fn;
```

Kết quả:

```text
  eq  |  ne  | is_null | not_distinct | plus | concat_op | concat_fn
------+------+---------+--------------+------+-----------+-----------
 NULL | NULL | t       | t            | NULL | NULL      | a
(1 row)
```

Điều kiện "city khác Hà Nội" **không** lấy khách chưa có city:

```sql
SELECT name, city FROM customers WHERE city <> 'Hà Nội';
SELECT name, city FROM customers WHERE city IS DISTINCT FROM 'Hà Nội' ORDER BY id;
```

Kết quả:

```text
 name |  city
------+---------
 Bình | Đà Nẵng
(1 row)

 name |  city
------+---------
 Bình | Đà Nẵng
 Chi  | NULL
(2 rows)
```

`COALESCE(a, b, ...)` trả giá trị đầu tiên khác `NULL`. `NULLIF(a, b)` trả `NULL` khi `a = b`, hay dùng để tránh chia cho 0.

```sql
SELECT name,
       coalesce(city, '(chưa rõ)') AS city,
       100 / nullif(id - 3, 0)     AS tranh_chia_0
FROM customers ORDER BY id;
```

Kết quả:

```text
 name |   city    | tranh_chia_0
------+-----------+--------------
 An   | Hà Nội    |          -50
 Bình | Đà Nẵng   |         -100
 Chi  | (chưa rõ) |         NULL
 Dũng | Hà Nội    |          100
(4 rows)
```

`ISNULL(a, b)` là hàm của SQL Server; MySQL dùng `IFNULL(a, b)`. `COALESCE` chạy ở mọi nơi.

Cái bẫy `NOT IN` với danh sách có `NULL` được giải thích ở [bài subquery](10-subqueries.md).

## 7. NULL trong aggregate, sort, unique

```sql
SELECT count(*) AS tat_ca, count(city) AS co_city, count(DISTINCT city) AS city_khac_nhau
FROM customers;
SELECT sum(x), avg(x), count(*) FROM (VALUES (10), (NULL), (20)) AS t(x);
SELECT sum(x) FROM (SELECT 1 AS x WHERE false) t;
```

Kết quả:

```text
 tat_ca | co_city | city_khac_nhau
--------+---------+----------------
      4 |       3 |              2
(1 row)

 sum |         avg         | count
-----+---------------------+-------
  30 | 15.0000000000000000 |     3
(1 row)

 sum
------
 NULL
(1 row)
```

- Aggregate bỏ qua `NULL`, riêng `count(*)` đếm dòng. `avg` chia cho số giá trị khác `NULL`.
- `sum` trên tập rỗng trả `NULL`, không phải 0.
- `GROUP BY` và `DISTINCT` coi các `NULL` là cùng một nhóm.

Sắp xếp: PostgreSQL coi `NULL` **lớn nhất** (cuối khi `ASC`, đầu khi `DESC`), đổi bằng `NULLS FIRST` / `NULLS LAST`. MySQL coi `NULL` **nhỏ nhất**.

```sql
SELECT name, city FROM customers ORDER BY city DESC NULLS LAST, id;
```

Kết quả:

```text
 name |  city
------+---------
 Bình | Đà Nẵng
 An   | Hà Nội
 Dũng | Hà Nội
 Chi  | NULL
(4 rows)
```

## 8. Lỗi thường gặp

- ❌ `WHERE deleted_at = NULL` (luôn rỗng). ✅ `IS NULL`.
- ❌ Lưu tiền bằng `float`, lưu ngày bằng `text`, lưu danh sách id bằng chuỗi `"1,2,3"`. ✅ `numeric`, `date`/`timestamptz`, bảng liên kết.
- ❌ `varchar(255)` khắp nơi theo thói quen. ✅ Giới hạn theo nghiệp vụ.
- ❌ Dùng `-1` hoặc `''` thay cho "không biết". ✅ `NULL`, và `NOT NULL` cho cột bắt buộc.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao NULL = NULL không phải TRUE?
> `NULL` là giá trị chưa biết; hai giá trị chưa biết không thể kết luận bằng nhau. Dùng `IS NULL` hoặc `IS NOT DISTINCT FROM`.

> [!question]- timestamp và timestamptz khác nhau thế nào?
> `timestamptz` biểu diễn một thời điểm, chuyển đổi theo múi giờ session. `timestamp` chỉ là con số trên đồng hồ. Cả hai đều dùng 8 byte.

> [!question]- Lưu tiền bằng kiểu gì?
> `numeric` với scale phù hợp, hoặc `bigint` theo đơn vị nhỏ nhất, kèm cột mã tiền tệ.

## Tham khảo

- [PostgreSQL: Data Types](https://www.postgresql.org/docs/current/datatype.html)
- [PostgreSQL: Comparison Functions and Operators](https://www.postgresql.org/docs/current/functions-comparison.html)
- [MySQL: Working with NULL Values](https://dev.mysql.com/doc/refman/9.7/en/working-with-null.html)

---

- Trước đó: [DDL và DML](03-ddl-dml.md)
- Tiếp theo: [Constraint](05-constraints.md)
