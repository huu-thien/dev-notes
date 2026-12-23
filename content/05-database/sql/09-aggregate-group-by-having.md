---
title: "Aggregate, GROUP BY và HAVING"
status: done
---

# Aggregate, GROUP BY và HAVING

> [!summary] Tóm tắt 30 giây
> - Aggregate gộp **nhiều dòng thành một giá trị**: `count`, `sum`, `avg`, `min`, `max`...
> - `GROUP BY` chia dòng thành nhóm, mỗi nhóm ra một dòng kết quả.
> - `WHERE` lọc **dòng** trước khi gom. `HAVING` lọc **nhóm** sau khi gom.
> - Aggregate bỏ qua `NULL`, riêng `count(*)` đếm mọi dòng.

## Mục lục

- [1. Dữ liệu](#1-dữ-liệu)
- [2. Các aggregate cơ bản](#2-các-aggregate-cơ-bản)
- [3. GROUP BY](#3-group-by)
- [4. HAVING và WHERE](#4-having-và-where)
- [5. FILTER và đếm có điều kiện](#5-filter-và-đếm-có-điều-kiện)
- [6. Gộp chuỗi, mảng, JSON](#6-gộp-chuỗi-mảng-json)
- [7. Thống kê: median, percentile, mode](#7-thống-kê-median-percentile-mode)
- [8. GROUPING SETS, ROLLUP, CUBE](#8-grouping-sets-rollup-cube)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Dữ liệu

```sql
CREATE TABLE employees (id int PRIMARY KEY, name text, salary int, department text);
INSERT INTO employees VALUES
  (1, 'John', 50000, 'Sales'), (2, 'Jane', 60000, 'IT'), (3, 'Michael', 40000, 'Sales'),
  (4, 'Emily', 45000, 'Marketing'), (5, 'William', 55000, 'IT'),
  (6, 'Sarah', 47000, 'Marketing'), (7, 'David', 48000, 'Sales');
```

## 2. Các aggregate cơ bản

```sql
SELECT count(*) AS n, min(salary), max(salary), sum(salary),
       round(avg(salary), 2) AS avg
FROM employees;
SELECT count(*) AS sales, sum(salary) AS tong FROM employees WHERE department = 'Sales';
```

Kết quả:

```text
 n |  min  |  max  |  sum   |   avg
---+-------+-------+--------+----------
 7 | 40000 | 60000 | 345000 | 49285.71
(1 row)

 sales |  tong
-------+--------
     3 | 138000
(1 row)
```

| Hàm | Đếm / tính |
|---|---|
| `count(*)` | Số dòng |
| `count(col)` | Số dòng có `col` khác `NULL` |
| `count(DISTINCT col)` | Số giá trị khác nhau |
| `bool_and`, `bool_or` | Mọi / có ít nhất một dòng đúng (PostgreSQL) |

Không có `GROUP BY` thì cả bảng là một nhóm, kết quả luôn một dòng, kể cả bảng rỗng.

## 3. GROUP BY

```sql
SELECT department, count(*) AS n, sum(salary) AS tong, max(salary) AS cao_nhat
FROM employees
GROUP BY department
ORDER BY tong DESC;
```

Kết quả:

```text
 department | n |  tong  | cao_nhat
------------+---+--------+----------
 Sales      | 3 | 138000 |    50000
 IT         | 2 | 115000 |    60000
 Marketing  | 2 |  92000 |    47000
(3 rows)
```

```mermaid
flowchart LR
    R["7 dòng"] --> G{"GROUP BY department"}
    G --> S["Sales: 3 dòng"] --> S1["1 dòng"]
    G --> I["IT: 2 dòng"] --> I1["1 dòng"]
    G --> M["Marketing: 2 dòng"] --> M1["1 dòng"]
```

Cột trong `SELECT` phải nằm trong `GROUP BY` hoặc nằm trong aggregate:

```sql
SELECT department, name, max(salary) FROM employees GROUP BY department;
```

Kết quả:

```text
ERROR:  column "employees.name" must appear in the GROUP BY clause or be used in an aggregate function
LINE 1: SELECT department, name, max(salary) FROM employees GROUP BY...
                           ^
```

PostgreSQL cho ngoại lệ: group theo **primary key** thì chọn được mọi cột của bảng đó. MySQL bật `ONLY_FULL_GROUP_BY` mặc định nên cũng từ chối câu trên; nếu tắt, `name` lấy tùy ý.

Muốn "người lương cao nhất mỗi phòng" thì dùng [window function](12-window-functions.md) hoặc `DISTINCT ON`:

```sql
SELECT DISTINCT ON (department) department, name, salary
FROM employees
ORDER BY department, salary DESC, id;
```

Kết quả:

```text
 department | name  | salary
------------+-------+--------
 IT         | Jane  |  60000
 Marketing  | Sarah |  47000
 Sales      | John  |  50000
(3 rows)
```

Group theo biểu thức và nhiều cột:

```sql
SELECT status, date_trunc('day', created_at)::date AS ngay, count(*)
FROM orders
GROUP BY status, ngay
ORDER BY ngay, status;
```

Kết quả:

```text
  status   |    ngay    | count
-----------+------------+-------
 paid      | 2026-05-01 |     1
 new       | 2026-05-03 |     1
 paid      | 2026-05-03 |     1
 paid      | 2026-05-04 |     1
 cancelled | 2026-05-06 |     1
(5 rows)
```

## 4. HAVING và WHERE

```sql
SELECT department, sum(salary) AS tong
FROM employees
GROUP BY department
HAVING sum(salary) > 100000
ORDER BY tong DESC;
```

Kết quả:

```text
 department |  tong
------------+--------
 Sales      | 138000
 IT         | 115000
(2 rows)
```

```sql
SELECT department, sum(salary) AS tong
FROM employees
WHERE salary > 45000          -- bỏ dòng trước khi gom
GROUP BY department
HAVING count(*) >= 2          -- bỏ nhóm sau khi gom
ORDER BY department;
```

Kết quả:

```text
 department |  tong
------------+--------
 IT         | 115000
 Sales      |  98000
(2 rows)
```

| | `WHERE` | `HAVING` |
|---|---|---|
| Lọc | Dòng | Nhóm |
| Chạy | Trước `GROUP BY` | Sau `GROUP BY` |
| Dùng aggregate | Không | Được |
| Dùng index | Được | Không trực tiếp |

Điều kiện không chứa aggregate thì đặt ở `WHERE`: rõ ý và giảm dữ liệu sớm.

## 5. FILTER và đếm có điều kiện

```sql
SELECT count(*)                                    AS tat_ca,
       count(*) FILTER (WHERE status = 'paid')     AS paid,
       sum(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_
FROM orders;
```

Kết quả:

```text
 tat_ca | paid | new_
--------+------+------
      5 |    3 |    1
(1 row)
```

`FILTER` là chuẩn SQL, PostgreSQL hỗ trợ; MySQL thì dùng `CASE` (hoặc `SUM(status = 'paid')`).

Pivot đơn giản:

```sql
SELECT department,
       count(*) FILTER (WHERE salary <  50000) AS duoi_50k,
       count(*) FILTER (WHERE salary >= 50000) AS tu_50k
FROM employees
GROUP BY department
ORDER BY department;
```

Kết quả:

```text
 department | duoi_50k | tu_50k
------------+----------+--------
 IT         |        0 |      2
 Marketing  |        2 |      0
 Sales      |        2 |      1
(3 rows)
```

## 6. Gộp chuỗi, mảng, JSON

```sql
SELECT department,
       string_agg(name, ', ' ORDER BY name)              AS ten,
       array_agg(salary ORDER BY salary DESC)            AS luong,
       jsonb_object_agg(name, salary)                    AS map
FROM employees
WHERE department = 'IT'
GROUP BY department;
```

Kết quả:

```text
 department |      ten      |     luong     |                map
------------+---------------+---------------+-----------------------------------
 IT         | Jane, William | {60000,55000} | {"Jane": 60000, "William": 55000}
(1 row)
```

Luôn ghi `ORDER BY` **bên trong** aggregate nếu thứ tự quan trọng. MySQL dùng `GROUP_CONCAT(name ORDER BY name SEPARATOR ', ')`, bị cắt theo `group_concat_max_len` (mặc định 1024 byte).

## 7. Thống kê: median, percentile, mode

```sql
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY salary) AS median,
       percentile_disc(0.9) WITHIN GROUP (ORDER BY salary) AS p90,
       mode() WITHIN GROUP (ORDER BY department)           AS phong_dong_nhat
FROM employees;
```

Kết quả:

```text
 median |  p90  | phong_dong_nhat
--------+-------+-----------------
  48000 | 60000 | Sales
(1 row)
```

`percentile_cont` nội suy giữa hai giá trị, `percentile_disc` trả về một giá trị có thật.

## 8. GROUPING SETS, ROLLUP, CUBE

Nhiều mức tổng trong một query:

```sql
SELECT coalesce(department, '== Tổng ==') AS department, sum(salary), grouping(department) AS la_tong
FROM employees
GROUP BY ROLLUP (department)
ORDER BY la_tong, department;
```

Kết quả:

```text
 department |  sum   | la_tong
------------+--------+---------
 IT         | 115000 |       0
 Marketing  |  92000 |       0
 Sales      | 138000 |       0
 == Tổng == | 345000 |       1
(4 rows)
```

| Cú pháp | Tương đương |
|---|---|
| `ROLLUP (a, b)` | `(a, b)`, `(a)`, `()` |
| `CUBE (a, b)` | `(a, b)`, `(a)`, `(b)`, `()` |
| `GROUPING SETS ((a), (b))` | đúng những nhóm liệt kê |

`grouping(col)` phân biệt `NULL` của dòng tổng với `NULL` thật trong dữ liệu. MySQL chỉ có `WITH ROLLUP`.

## 9. Lỗi thường gặp

- ❌ Join với bảng con rồi `sum` cột của bảng cha: bị nhân lên. ✅ Gom bảng con trước khi join ([bẫy 3](07-joins.md#bẫy-3-nhân-dòng-làm-sai-phép-tổng)).
- ❌ `WHERE sum(x) > 10`. ✅ `HAVING`.
- ❌ `sum` trên tập rỗng rồi cộng tiếp ra `NULL`. ✅ `coalesce(sum(x), 0)`.
- ❌ Lấy trung bình của các trung bình. ✅ Tính `sum / count` trên dữ liệu gốc.
- ❌ `count(a) / count(*)` với số nguyên ra 0. ✅ Nhân `1.0` hoặc ép `numeric`.

## 10. Câu hỏi phỏng vấn

> [!question]- count(*), count(1), count(col) khác nhau thế nào?
> `count(*)` và `count(1)` đều đếm dòng. `count(col)` bỏ dòng `col IS NULL`.

> [!question]- Tìm giá trị bị trùng trong một cột?
> `GROUP BY col HAVING count(*) > 1`.

> [!question]- HAVING dùng khi không có GROUP BY được không?
> Được: cả bảng là một nhóm, `HAVING` quyết định trả về một dòng hay không dòng nào.

## Tham khảo

- [PostgreSQL: Aggregate Functions](https://www.postgresql.org/docs/current/functions-aggregate.html)
- [PostgreSQL: Grouping Sets](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUPING-SETS)
- [MySQL: GROUP BY Handling](https://dev.mysql.com/doc/refman/9.7/en/group-by-handling.html)

---

- Trước đó: [Set operation](08-set-operations.md)
- Tiếp theo: [Subquery](10-subqueries.md)
