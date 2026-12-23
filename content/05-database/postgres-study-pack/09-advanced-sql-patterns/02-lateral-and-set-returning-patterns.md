---
title: "LATERAL, set-returning function và CTE"
status: done
---

# LATERAL, set-returning function và CTE

> [!summary] Tóm tắt 30 giây
> - `LATERAL` cho phép subquery trong `FROM` **tham chiếu cột của bảng đứng trước**, như vòng lặp theo từng dòng.
> - Bài toán "N dòng mới nhất mỗi nhóm": `LATERAL` + index `(nhóm, thời gian DESC)`.
> - `generate_series` sinh trục thời gian để báo cáo không mất ngày trống.
> - CTE giúp đọc, làm writable pipeline và đệ quy. Không phải mặc định là nhanh hơn.

## Mục lục

- [1. LATERAL](#1-lateral)
- [2. Top N mỗi nhóm](#2-top-n-mỗi-nhóm)
- [3. Set-returning function](#3-set-returning-function)
- [4. CTE](#4-cte)
- [5. Recursive CTE](#5-recursive-cte)
- [6. Writable CTE](#6-writable-cte)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. LATERAL

Subquery bình thường trong `FROM` không thấy cột của bảng bên cạnh. `LATERAL` thì thấy.

| Cú pháp | Dòng bên trái không có kết quả |
|---|---|
| `CROSS JOIN LATERAL (...)` | Bị loại |
| `LEFT JOIN LATERAL (...) ON true` | Được giữ, cột bên phải `NULL` |

Khác với `CROSS JOIN` thường (ghép mọi cặp), `CROSS JOIN LATERAL` chạy vế phải **theo từng dòng** vế trái.

```sql
SELECT u.email, o.id
FROM users u
LEFT JOIN LATERAL (
  SELECT id FROM orders WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1
) o ON true
WHERE u.email IN ('noorder@example.com', 'user1@example.com')
ORDER BY 1;
```

```text
        email        |   id
 noorder@example.com |
 user1@example.com   | 200000
```

## 2. Top N mỗi nhóm

```sql
CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);

SELECT u.id AS user_id, o.id AS order_id, o.created_at
FROM users u
CROSS JOIN LATERAL (
  SELECT id, created_at FROM orders
  WHERE user_id = u.id
  ORDER BY created_at DESC
  LIMIT 3
) o
WHERE u.id <= 3;
```

```text
Nested Loop (actual rows=9 loops=1)
  ->  Index Only Scan using users_pkey on users u (actual rows=3 loops=1)
  ->  Limit (actual rows=3 loops=3)
        ->  Index Scan using idx_orders_user_created on orders (actual rows=3 loops=3)
              Index Cond: (user_id = u.id)
```

Mỗi user chỉ đọc đúng 3 entry. So sánh:

| Cách | Hợp khi | Chi phí |
|---|---|---|
| `LATERAL` + `LIMIT` | Ít nhóm được chọn, mỗi nhóm nhiều dòng | `số nhóm × N` lần đọc index |
| `row_number()` rồi lọc | Lấy top N của **gần hết** nhóm | Đọc và đánh số mọi dòng |
| `DISTINCT ON` | Chỉ top 1 | Một lượt theo thứ tự |

Hai cách sau ở [window function](04-window-functions.md).

## 3. Set-returning function

Hàm trả về nhiều dòng (`unnest`, `generate_series`, `jsonb_array_elements`) đặt trong `FROM` được coi là `LATERAL` ngầm.

Báo cáo theo ngày **giữ cả ngày không có đơn**:

```sql
SELECT g.d::date AS day, count(o.id) AS orders
FROM generate_series(date '2025-12-31', date '2026-01-02', interval '1 day') AS g(d)
LEFT JOIN orders o ON o.created_at >= g.d AND o.created_at < g.d + interval '1 day'
GROUP BY 1 ORDER BY 1;
--  2025-12-31 |   0
--  2026-01-01 | 575
--  2026-01-02 | 576
```

Với `timestamptz`, ranh giới "ngày" phụ thuộc `timezone` của session. Điều kiện viết dạng nửa mở trên cột gốc để dùng được index, không viết `created_at::date = ...`.

Đánh số thứ tự phần tử: `unnest(...) WITH ORDINALITY`.

## 4. CTE

`WITH` đặt tên cho một kết quả tạm trong **một** câu lệnh (dùng được với `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `MERGE`).

| | CTE | Subquery |
|---|---|---|
| Đọc hiểu | Tách từng bước, đặt tên | Lồng nhau |
| Dùng lại trong cùng câu | Được | Phải lặp lại |
| Phạm vi | Chỉ câu lệnh đó | Chỉ tại chỗ viết |
| Tối ưu | CTE không đệ quy, không side effect, dùng **một** lần thì được inline (từ PG12) | Inline khi được |

```sql
WITH high_value AS (
  SELECT id, user_id, total_cents FROM orders WHERE total_cents > 90000
)
SELECT h.*, u.full_name FROM high_value h JOIN users u ON u.id = h.user_id;
```

CTE được tham chiếu nhiều lần thì mặc định materialize (tính một lần). Ép bằng `AS MATERIALIZED` hoặc `AS NOT MATERIALIZED`. Chi tiết plan: [CTE, subquery, LATERAL](../02-query-planner-and-execution/06-cte-subquery-lateral.md).

## 5. Recursive CTE

```sql
WITH RECURSIVE t AS (
  SELECT id, name, manager_id, 1 AS depth, name::text AS path     -- phần gốc, chạy một lần
  FROM emp WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, e.manager_id, t.depth + 1, t.path || ' > ' || e.name
  FROM emp e JOIN t ON e.manager_id = t.id                        -- lặp đến khi không ra dòng mới
)
SELECT depth, path FROM t ORDER BY path;
```

(bảng `emp` ở [bài join](01-join-patterns.md#1-dữ-liệu-ví-dụ))

```text
 depth |       path
     1 | An
     2 | An > Binh
     3 | An > Binh > Dung
     2 | An > Chi
```

Dữ liệu có vòng thì đệ quy không dừng. Dùng `CYCLE id SET is_cycle USING visited` (PG14+) hoặc giới hạn `depth`.

## 6. Writable CTE

```sql
WITH moved AS (
  DELETE FROM processing_jobs WHERE status = 'completed' RETURNING *
)
INSERT INTO processing_jobs_archive SELECT * FROM moved;
```

Chuyển dòng trong một câu lệnh, atomic. Hai điều phải nhớ:

- Mọi phần của câu lệnh dùng **cùng một snapshot**: phần khác không thấy thay đổi của CTE qua bảng, chỉ qua `RETURNING`.
- CTE ghi dữ liệu luôn chạy trọn vẹn một lần, kể cả khi phần sau không đọc nó. Đừng sửa cùng một dòng ở hai CTE.

## 7. Lỗi thường gặp

- ❌ `LATERAL` mà không có index khớp `WHERE` + `ORDER BY`: mỗi vòng là một Seq Scan.
- ❌ `LEFT JOIN LATERAL ... ON o.user_id = u.id`. ✅ Điều kiện nằm trong subquery, ngoài viết `ON true`.
- ❌ Dùng CTE nhiều tầng rồi lọc ở ngoài, mong index được dùng trong CTE đã materialize.
- ❌ Set-returning function trong `SELECT` list nhiều cái một lúc, khó đoán số dòng. ✅ Đưa vào `FROM`.

## 8. Câu hỏi phỏng vấn

> [!question]- Lấy 3 đơn mới nhất của mỗi user?
> `LATERAL` + `LIMIT 3` với index `(user_id, created_at DESC)` khi số user được chọn nhỏ. Top N cho toàn bộ thì `row_number()`.

> [!question]- CTE có phải "optimization fence"?
> Từ PostgreSQL 12 không còn mặc định: CTE đơn giản dùng một lần được inline.

## Tham khảo

- [LATERAL](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-LATERAL)
- [WITH queries](https://www.postgresql.org/docs/current/queries-with.html)
- [generate_series](https://www.postgresql.org/docs/current/functions-srf.html)

---

⬅️ Trước: [Join pattern](01-join-patterns.md) · ➡️ Sau: [JSONB](03-jsonb-practical-usage.md)
