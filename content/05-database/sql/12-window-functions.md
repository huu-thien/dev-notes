---
title: "Window function"
status: done
---

# Window function

> [!summary] Tóm tắt 30 giây
> - Window function tính trên một **cửa sổ** các dòng liên quan nhưng **không gộp dòng**.
> - `OVER (PARTITION BY ... ORDER BY ... <frame>)`: chia nhóm, sắp xếp, chọn khung.
> - Có `ORDER BY` mà không ghi frame thì mặc định là từ đầu partition đến **các dòng ngang hàng** với dòng hiện tại.
> - Chạy sau `WHERE` / `GROUP BY`, nên muốn lọc theo kết quả window phải bọc subquery hoặc CTE.

## Mục lục

- [1. So với GROUP BY](#1-so-với-group-by)
- [2. Xếp hạng](#2-xếp-hạng)
- [3. Top N mỗi nhóm](#3-top-n-mỗi-nhóm)
- [4. LAG, LEAD](#4-lag-lead)
- [5. Frame và tổng lũy kế](#5-frame-và-tổng-lũy-kế)
- [6. first_value, last_value](#6-first_value-last_value)
- [7. Bài toán gaps and islands](#7-bài-toán-gaps-and-islands)
- [8. Hiệu năng](#8-hiệu-năng)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. So với GROUP BY

```sql
CREATE TABLE sales (day date, shop text, amount int);
INSERT INTO sales VALUES
 ('2026-05-01','A',100), ('2026-05-02','A',150), ('2026-05-03','A',150), ('2026-05-05','A',90),
 ('2026-05-01','B',200), ('2026-05-02','B',120);
```

```sql
CREATE TABLE sales (day date, shop text, amount int);
INSERT INTO sales VALUES
 ('2026-05-01','A',100), ('2026-05-02','A',150), ('2026-05-03','A',150), ('2026-05-05','A',90),
 ('2026-05-01','B',200), ('2026-05-02','B',120);
```

```sql
SELECT shop, day, amount,
       sum(amount) OVER (PARTITION BY shop) AS tong_shop,
       round(100.0 * amount / sum(amount) OVER (PARTITION BY shop), 1) AS phan_tram
FROM sales
ORDER BY shop, day;
```

Kết quả:

```text
 shop |    day     | amount | tong_shop | phan_tram
------+------------+--------+-----------+-----------
 A    | 2026-05-01 |    100 |       490 |      20.4
 A    | 2026-05-02 |    150 |       490 |      30.6
 A    | 2026-05-03 |    150 |       490 |      30.6
 A    | 2026-05-05 |     90 |       490 |      18.4
 B    | 2026-05-01 |    200 |       320 |      62.5
 B    | 2026-05-02 |    120 |       320 |      37.5
(6 rows)
```

`GROUP BY shop` sẽ cho 2 dòng; window giữ đủ 6 dòng và gắn thêm tổng.

## 2. Xếp hạng

```sql
SELECT day, amount,
       row_number() OVER w AS row_number,
       rank()       OVER w AS rank,
       dense_rank() OVER w AS dense_rank,
       ntile(2)     OVER w AS ntile
FROM sales WHERE shop = 'A'
WINDOW w AS (ORDER BY amount DESC)
ORDER BY amount DESC, day;
```

Kết quả:

```text
    day     | amount | row_number | rank | dense_rank | ntile
------------+--------+------------+------+------------+-------
 2026-05-02 |    150 |          1 |    1 |          1 |     1
 2026-05-03 |    150 |          2 |    1 |          1 |     1
 2026-05-01 |    100 |          3 |    3 |          2 |     2
 2026-05-05 |     90 |          4 |    4 |          3 |     2
(4 rows)
```

| Hàm | Khi bằng điểm |
|---|---|
| `row_number` | Vẫn đánh số khác nhau (thứ tự giữa chúng không xác định) |
| `rank` | Cùng hạng, sau đó **nhảy** số |
| `dense_rank` | Cùng hạng, không nhảy |

`WINDOW w AS (...)` đặt tên cửa sổ để dùng lại.

## 3. Top N mỗi nhóm

```sql
SELECT shop, day, amount
FROM (
  SELECT *, row_number() OVER (PARTITION BY shop ORDER BY amount DESC, day) AS rn
  FROM sales
) t
WHERE rn <= 2
ORDER BY shop, rn;
```

Kết quả:

```text
 shop |    day     | amount
------+------------+--------
 A    | 2026-05-02 |    150
 A    | 2026-05-03 |    150
 B    | 2026-05-01 |    200
 B    | 2026-05-02 |    120
(4 rows)
```

`ORDER BY` trong `OVER` nên có cột phá hòa (`day`) để kết quả ổn định. Cũng mẫu này dùng để **xóa dòng trùng**, giữ lại dòng `rn = 1`.

## 4. LAG, LEAD

So với dòng trước, dòng sau trong cùng partition:

```sql
SELECT shop, day, amount,
       lag(amount)  OVER w AS hom_truoc,
       amount - lag(amount, 1, amount) OVER w AS thay_doi,
       lead(day)    OVER w - day AS cach_ngay_sau
FROM sales
WINDOW w AS (PARTITION BY shop ORDER BY day)
ORDER BY shop, day;
```

Kết quả:

```text
 shop |    day     | amount | hom_truoc | thay_doi | cach_ngay_sau
------+------------+--------+-----------+----------+---------------
 A    | 2026-05-01 |    100 |      NULL |        0 |             1
 A    | 2026-05-02 |    150 |       100 |       50 |             1
 A    | 2026-05-03 |    150 |       150 |        0 |             2
 A    | 2026-05-05 |     90 |       150 |      -60 |          NULL
 B    | 2026-05-01 |    200 |      NULL |        0 |             1
 B    | 2026-05-02 |    120 |       200 |      -80 |          NULL
(6 rows)
```

Từ PostgreSQL 19 có `IGNORE NULLS` cho `lag`, `lead`, `first_value`, `last_value`, `nth_value` (chưa chạy ở đây).

## 5. Frame và tổng lũy kế

```sql
SELECT day, amount,
       sum(amount) OVER (ORDER BY amount) AS range_mac_dinh,
       sum(amount) OVER (ORDER BY amount ROWS UNBOUNDED PRECEDING) AS rows_
FROM sales WHERE shop = 'A'
ORDER BY amount, day;
```

Kết quả:

```text
    day     | amount | range_mac_dinh | rows_
------------+--------+----------------+-------
 2026-05-05 |     90 |             90 |    90
 2026-05-01 |    100 |            190 |   190
 2026-05-02 |    150 |            490 |   340
 2026-05-03 |    150 |            490 |   490
(4 rows)
```

Hai dòng cùng `amount = 150` là **peer**: frame mặc định `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` tính cả hai, nên chúng ra cùng một số. `ROWS` đếm theo từng dòng.

| Chế độ | `CURRENT ROW` nghĩa là |
|---|---|
| `ROWS` | Đúng dòng hiện tại |
| `RANGE` | Mọi peer; hỗ trợ khoảng giá trị như `INTERVAL '2 days'` |
| `GROUPS` | Đếm theo nhóm peer |

Trung bình trượt theo **số dòng** và theo **khoảng ngày** khác nhau khi dữ liệu thiếu ngày:

```sql
SELECT day, amount,
       round(avg(amount) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 1) AS ba_dong,
       round(avg(amount) OVER (ORDER BY day RANGE BETWEEN INTERVAL '2 days' PRECEDING AND CURRENT ROW), 1) AS ba_ngay
FROM sales WHERE shop = 'A'
ORDER BY day;
```

Kết quả:

```text
    day     | amount | ba_dong | ba_ngay
------------+--------+---------+---------
 2026-05-01 |    100 |   100.0 |   100.0
 2026-05-02 |    150 |   125.0 |   125.0
 2026-05-03 |    150 |   133.3 |   133.3
 2026-05-05 |     90 |   130.0 |   120.0
(4 rows)
```

## 6. first_value, last_value

```sql
SELECT day, amount,
       first_value(amount) OVER (ORDER BY day) AS dau,
       last_value(amount)  OVER (ORDER BY day) AS cuoi_sai,
       last_value(amount)  OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS cuoi_dung
FROM sales WHERE shop = 'A'
ORDER BY day;
```

Kết quả:

```text
    day     | amount | dau | cuoi_sai | cuoi_dung
------------+--------+-----+----------+-----------
 2026-05-01 |    100 | 100 |      100 |        90
 2026-05-02 |    150 | 100 |      150 |        90
 2026-05-03 |    150 | 100 |      150 |        90
 2026-05-05 |     90 | 100 |       90 |        90
(4 rows)
```

`cuoi_sai` chỉ là dòng hiện tại vì frame mặc định dừng ở đó.

## 7. Bài toán gaps and islands

Tìm các chuỗi ngày **liên tiếp** có bán hàng. Mẹo: `ngày − số thứ tự` không đổi trong một chuỗi liên tiếp.

```sql
WITH x AS (
  SELECT shop, day, day - (row_number() OVER (PARTITION BY shop ORDER BY day))::int AS grp
  FROM sales
)
SELECT shop, min(day) AS tu, max(day) AS den, count(*) AS so_ngay
FROM x
GROUP BY shop, grp
ORDER BY shop, tu;
```

Kết quả:

```text
 shop |     tu     |    den     | so_ngay
------+------------+------------+---------
 A    | 2026-05-01 | 2026-05-03 |       3
 A    | 2026-05-05 | 2026-05-05 |       1
 B    | 2026-05-01 | 2026-05-02 |       2
(3 rows)
```

## 8. Hiệu năng

Window thường cần dữ liệu đã sắp theo `(partition, order)`. Index đúng thứ tự đó tránh được bước `Sort`. Nhiều cửa sổ khác nhau thì phải sort nhiều lần.

```sql
CREATE INDEX ON sales (shop, day);
```

MySQL hỗ trợ window function từ 8.0 (không có `FILTER`, không có `GROUPS` frame).

## 9. Câu hỏi phỏng vấn

> [!question]- rank và dense_rank khác nhau thế nào?
> Với điểm 90, 90, 80: `rank` cho 1, 1, 3; `dense_rank` cho 1, 1, 2.

> [!question]- Vì sao không viết WHERE row_number() OVER (...) = 1?
> Window được tính sau `WHERE`. Phải bọc trong subquery hoặc CTE.

> [!question]- Window khác aggregate thế nào?
> Aggregate gộp nhóm thành một dòng. Window giữ nguyên số dòng.

## Tham khảo

- [PostgreSQL: Window Functions tutorial](https://www.postgresql.org/docs/current/tutorial-window.html)
- [PostgreSQL: Window Function Calls](https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS)
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)

---

- Trước đó: [CTE](11-cte.md)
- Tiếp theo: [View và materialized view](13-views.md)
