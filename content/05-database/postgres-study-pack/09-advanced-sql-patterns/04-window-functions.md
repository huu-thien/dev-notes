---
title: "Window function: xếp hạng, luỹ kế, top N và gaps-and-islands"
status: done
---

# Window function: xếp hạng, luỹ kế, top N và gaps-and-islands

> [!summary] Tóm tắt 30 giây
> - `GROUP BY` gộp nhiều dòng thành một. Window function tính trên một nhóm nhưng **giữ nguyên từng dòng**.
> - Frame mặc định khi có `ORDER BY` là `RANGE ... CURRENT ROW`: các dòng **bằng nhau** được tính cùng lúc.
> - Muốn lọc theo kết quả window phải bọc subquery hoặc CTE.
> - Nền tảng: [window function trong phần SQL](../../sql/12-window-functions.md).

## Mục lục

- [1. Cú pháp](#1-cú-pháp)
- [2. row_number, rank, dense_rank](#2-row_number-rank-dense_rank)
- [3. Frame](#3-frame)
- [4. lag, lead, first_value, last_value](#4-lag-lead-first_value-last_value)
- [5. Top N và DISTINCT ON](#5-top-n-và-distinct-on)
- [6. Gaps and islands](#6-gaps-and-islands)
- [7. Hiệu năng](#7-hiệu-năng)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Cú pháp

```sql
hàm(...) OVER (PARTITION BY cột ORDER BY cột frame)
```

Window chạy **sau** `WHERE`, `GROUP BY`, `HAVING` và trước `ORDER BY`, `LIMIT` cuối cùng. Vì thế không viết được `WHERE row_number() OVER (...) = 1`.

## 2. row_number, rank, dense_rank

```sql
CREATE TEMP TABLE s (dep text, name text, salary int);
INSERT INTO s VALUES ('Eng','An',300),('Eng','Binh',300),('Eng','Chi',200),('Sales','Dung',250),('Sales','Em',100);

SELECT *, row_number() OVER w AS rn, rank() OVER w AS rk, dense_rank() OVER w AS dr,
       sum(salary) OVER (PARTITION BY dep) AS dep_sum
FROM s
WINDOW w AS (PARTITION BY dep ORDER BY salary DESC)
ORDER BY dep, salary DESC, name;
```

```text
  dep  | name | salary | rn | rk | dr | dep_sum
 Eng   | An   |    300 |  1 |  1 |  1 |     800
 Eng   | Binh |    300 |  2 |  1 |  1 |     800
 Eng   | Chi  |    200 |  3 |  3 |  2 |     800
 Sales | Dung |    250 |  1 |  1 |  1 |     350
 Sales | Em   |    100 |  2 |  2 |  2 |     350
```

| Hàm | Đồng hạng |
|---|---|
| `row_number` | Vẫn đánh số khác nhau, thứ tự giữa hai dòng bằng nhau **không xác định** |
| `rank` | Cùng số, sau đó nhảy cóc (1, 1, 3) |
| `dense_rank` | Cùng số, không nhảy (1, 1, 2) |

Thêm cột duy nhất vào `ORDER BY` để `row_number` ổn định.

## 3. Frame

```sql
CREATE TEMP TABLE p (d date, amt int);
INSERT INTO p VALUES ('2026-01-01',10),('2026-01-02',20),('2026-01-02',5),('2026-01-03',30);

SELECT d, amt,
       sum(amt) OVER (ORDER BY d)                          AS range_default,
       sum(amt) OVER (ORDER BY d ROWS UNBOUNDED PRECEDING) AS rows_frame
FROM p ORDER BY d;
```

```text
     d      | amt | range_default | rows_frame
 2026-01-01 |  10 |            10 |         10
 2026-01-02 |  20 |            35 |         30
 2026-01-02 |   5 |            35 |         35
 2026-01-03 |  30 |            65 |         65
```

| Frame | Đơn vị |
|---|---|
| `ROWS` | Đếm dòng vật lý |
| `RANGE` | Theo **giá trị** của `ORDER BY`, ví dụ `RANGE BETWEEN interval '7 days' PRECEDING AND CURRENT ROW` |
| `GROUPS` | Đếm nhóm các giá trị bằng nhau |

Trung bình trượt 7 ngày đúng nghĩa dùng `RANGE ... interval`, vì `ROWS 6 PRECEDING` sai khi thiếu ngày.

## 4. lag, lead, first_value, last_value

```sql
SELECT d, last_value(amt) OVER (ORDER BY d) AS l1,
       last_value(amt) OVER (ORDER BY d ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS l2
FROM p;
--  d          | l1 | l2
--  2026-01-01 | 10 | 30
--  2026-01-02 |  5 | 30    ← l1 chỉ thấy đến dòng cuối cùng cùng ngày
--  2026-01-03 | 30 | 30
```

`lag(amt)` lấy dòng trước, `lead(amt)` dòng sau. Từ **PostgreSQL 19** các hàm `lag`, `lead`, `first_value`, `last_value`, `nth_value` hỗ trợ `IGNORE NULLS`:

```sql
SELECT d, last_value(amt) IGNORE NULLS OVER (ORDER BY d) FROM p;   -- PG19+, chưa chạy thử
```

## 5. Top N và DISTINCT ON

```sql
-- top 3 đơn mỗi user
SELECT * FROM (
  SELECT o.*, row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC, id DESC) AS rn
  FROM orders o
) x WHERE rn <= 3;

-- top 1: cú pháp riêng của PostgreSQL
SELECT DISTINCT ON (user_id) user_id, id, created_at
FROM orders
WHERE user_id <= 3
ORDER BY user_id, created_at DESC;
--  1 | 200000 | 2026-12-14 05:20:00+00
--  2 | 197679 | 2026-12-10 04:37:30+00
--  3 | 195358 | 2026-12-06 03:55:00+00
```

`ORDER BY` phải bắt đầu bằng biểu thức trong `DISTINCT ON`. Khi nào dùng `LATERAL` thay thế: [top N mỗi nhóm](02-lateral-and-set-returning-patterns.md#2-top-n-mỗi-nhóm). Từ PG15, planner có thể dừng sớm với `rn <= N` (run condition).

## 6. Gaps and islands

Tìm các chuỗi ngày đăng nhập liên tiếp. Ý tưởng: trong một chuỗi liên tiếp, `ngày - số thứ tự` là **hằng số**.

```sql
CREATE TEMP TABLE login (uid int, d date);
INSERT INTO login VALUES (1,'2026-01-01'),(1,'2026-01-02'),(1,'2026-01-03'),
                         (1,'2026-01-07'),(1,'2026-01-08'),(2,'2026-01-05');

SELECT uid, min(d) AS start_d, max(d) AS end_d, count(*) AS days
FROM (
  SELECT uid, d, d - (row_number() OVER (PARTITION BY uid ORDER BY d))::int AS grp
  FROM login
) x
GROUP BY uid, grp ORDER BY 1, 2;
```

```text
 uid |  start_d   |   end_d    | days
   1 | 2026-01-01 | 2026-01-03 |    3
   1 | 2026-01-07 | 2026-01-08 |    2
   2 | 2026-01-05 | 2026-01-05 |    1
```

Nếu một ngày có nhiều bản ghi, `DISTINCT` trước khi đánh số.

## 7. Hiệu năng

- `WindowAgg` cần dữ liệu đã sắp theo `PARTITION BY` + `ORDER BY`. Index khớp thứ tự đó bỏ được bước `Sort`.
- Nhiều định nghĩa window khác nhau thì nhiều lần sort. Gom lại bằng mệnh đề `WINDOW`.
- Lọc trên cột `PARTITION BY` được đẩy xuống dưới, lọc cột khác thì không.

## 8. Câu hỏi phỏng vấn

> [!question]- Lương cao thứ hai mỗi phòng?
> `dense_rank() OVER (PARTITION BY dep ORDER BY salary DESC) = 2`. Dùng `row_number` sẽ sai khi hai người cùng cao nhất.

> [!question]- Vì sao `last_value` trả về chính dòng hiện tại?
> Frame mặc định kết thúc ở dòng hiện tại (và các dòng ngang hàng).

## Tham khảo

- [Window functions tutorial](https://www.postgresql.org/docs/current/tutorial-window.html)
- [Window function calls](https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS)

---

⬅️ Trước: [JSONB](03-jsonb-practical-usage.md) · ➡️ Sau: [Upsert, MERGE, dedup và hàng đợi](05-upsert-merge-dedup-patterns.md)
