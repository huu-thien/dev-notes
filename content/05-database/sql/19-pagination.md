---
title: "Phân trang"
status: done
---

# Phân trang

> [!summary] Tóm tắt 30 giây
> - `LIMIT n OFFSET m`: dễ làm, nhảy trang được, nhưng trang càng sâu càng chậm và có thể lặp / sót dòng.
> - **Keyset** (cursor): lọc "sau dòng cuối đã thấy", tốc độ ổn định, không nhảy tới trang bất kỳ.
> - `ORDER BY` phải **duy nhất** (thêm `id` phá hòa).

## Mục lục

- [1. OFFSET](#1-offset)
- [2. Keyset pagination](#2-keyset-pagination)
- [3. Thiết kế cursor cho API](#3-thiết-kế-cursor-cho-api)
- [4. Đếm tổng số](#4-đếm-tổng-số)
- [5. So sánh](#5-so-sánh)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. OFFSET

```sql
CREATE TABLE posts (id bigint PRIMARY KEY, title text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO posts
SELECT g, 'bài ' || g, timestamptz '2026-01-01' + (g / 3) * interval '1 minute'
FROM generate_series(1, 200000) g;
CREATE INDEX posts_created_id ON posts (created_at DESC, id DESC);
VACUUM ANALYZE posts;
SET max_parallel_workers_per_gather = 0;
```

```sql
CREATE TABLE posts (id bigint PRIMARY KEY, title text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO posts
SELECT g, 'bài ' || g, timestamptz '2026-01-01' + (g / 3) * interval '1 minute'
FROM generate_series(1, 200000) g;          -- cứ 3 bài trùng một thời điểm
CREATE INDEX posts_created_id ON posts (created_at DESC, id DESC);
VACUUM ANALYZE posts;
SET max_parallel_workers_per_gather = 0;
```

```sql
SELECT id, created_at FROM posts ORDER BY created_at DESC, id DESC LIMIT 3 OFFSET 0;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY OFF)
SELECT * FROM posts ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 150000;
```

Kết quả:

```text
   id   |       created_at
--------+------------------------
 200000 | 2026-02-16 07:06:00+07
 199999 | 2026-02-16 07:06:00+07
 199998 | 2026-02-16 07:06:00+07
(3 rows)

                                                        QUERY PLAN
--------------------------------------------------------------------------------------------------------------------------
 Limit  (cost=7118.95..7119.90 rows=20 width=27) (actual rows=20 loops=1)
   Buffers: shared hit=1107 read=574
   ->  Index Scan using posts_created_id on posts  (cost=0.42..9491.80 rows=200000 width=27) (actual rows=150020 loops=1)
         Buffers: shared hit=1107 read=574
 Planning:
   Buffers: shared hit=3
(6 rows)
```

Database vẫn phải đọc 150.020 dòng rồi bỏ 150.000 dòng đầu.

Ngoài chậm, dữ liệu thay đổi giữa hai lần gọi làm lệch trang: thêm một bài mới ở đầu thì dòng cuối trang 1 xuất hiện lại ở trang 2; xóa một bài thì có dòng bị bỏ qua.

## 2. Keyset pagination

Client gửi lại khóa sắp xếp của **dòng cuối**:

```sql
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY OFF)
SELECT * FROM posts
WHERE (created_at, id) < (timestamptz '2026-01-12 14:53+07', 50000)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

Kết quả:

```text
                                                     QUERY PLAN
---------------------------------------------------------------------------------------------------------------------
 Limit  (cost=0.42..2.18 rows=20 width=27) (actual rows=20 loops=1)
   Buffers: shared hit=5 read=1
   ->  Index Scan using posts_created_id on posts  (cost=0.42..4448.80 rows=50468 width=27) (actual rows=20 loops=1)
         Index Cond: (ROW(created_at, id) < ROW('2026-01-12 14:53:00+07'::timestamp with time zone, 50000))
         Buffers: shared hit=5 read=1
(5 rows)
```

Index nhảy thẳng tới vị trí cursor, chỉ đọc 20 dòng. So sánh bộ `(a, b) < (x, y)` nghĩa là `a < x OR (a = x AND b < y)`; viết dạng bộ để PostgreSQL dùng nó làm điều kiện index. Chỉ dùng được khi mọi cột cùng chiều sắp xếp; chiều trộn (`a DESC, b ASC`) phải viết tường minh và cần index đúng chiều.

Vì sao cần `id`: nhiều bài trùng `created_at`, lọc `created_at < x` sẽ bỏ sót các bài cùng thời điểm.

## 3. Thiết kế cursor cho API

```json
{ "items": [], "nextCursor": "eyJjIjoiMjAyNi0wMS0xMlQwNzo1MzowMFoiLCJpIjo1MDAwMH0" }
```

- Cursor là chuỗi **mờ** (base64 của `{created_at, id}`), client không tự dựng. Cần chống sửa thì ký HMAC.
- Lấy `LIMIT n + 1` để biết còn trang sau không.
- Trang trước: đảo dấu so sánh và chiều sort, rồi đảo lại danh sách.
- Giới hạn `limit` tối đa ở server.

## 4. Đếm tổng số

`SELECT count(*)` trên bảng lớn trong PostgreSQL phải đếm từng dòng visible. Lựa chọn:

```sql
SELECT reltuples::bigint AS uoc_luong FROM pg_class WHERE oid = 'posts'::regclass;
SELECT count(*) AS toi_da_1000_cong_1 FROM (SELECT 1 FROM posts LIMIT 1001) t;
```

Kết quả:

```text
 uoc_luong
-----------
    200000
(1 row)

 toi_da_1000_cong_1
--------------------
               1001
(1 row)
```

Giao diện thường chỉ cần "hơn 1000 kết quả" hoặc nút "tải thêm".

## 5. So sánh

| | OFFSET | Keyset |
|---|---|---|
| Nhảy tới trang 500 | Được | Không |
| Tốc độ trang sâu | Giảm tuyến tính | Ổn định (có index) |
| Ổn định khi dữ liệu đổi | Lặp / sót | Tốt (trừ khi khóa sort của dòng bị sửa) |
| Sort tùy chọn nhiều cột | Dễ | Mỗi kiểu sort cần cursor và index |
| Hợp cho | Trang quản trị, bảng nhỏ | Feed, API công khai, export |

Vẫn cần số trang trên bảng lớn thì dùng **deferred join**: phân trang trên index trước rồi mới lấy cả dòng.

```sql
SELECT p.* FROM posts p
JOIN (SELECT id FROM posts ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 150000) k USING (id)
ORDER BY p.created_at DESC, p.id DESC;
```

## 6. Lỗi thường gặp

- ❌ `LIMIT` không `ORDER BY`. ✅ Luôn sắp xếp.
- ❌ `ORDER BY created_at` khi có trùng. ✅ Thêm cột duy nhất.
- ❌ Export hàng triệu dòng bằng `OFFSET` tăng dần. ✅ Keyset theo primary key, hoặc server-side cursor / `COPY`.

MySQL dùng `LIMIT 20 OFFSET 40` hoặc `LIMIT 40, 20`. Chuẩn SQL là `OFFSET ... FETCH FIRST n ROWS ONLY`.

## 7. Câu hỏi phỏng vấn

> [!question]- Vì sao OFFSET lớn chậm?
> Các dòng bị bỏ qua vẫn phải được tạo ra và sắp thứ tự.

> [!question]- Keyset hoạt động thế nào?
> `WHERE (sort_key, id) < (last_sort_key, last_id) ORDER BY ... LIMIT n` với index trùng thứ tự.

## Tham khảo

- [PostgreSQL: LIMIT and OFFSET](https://www.postgresql.org/docs/current/queries-limit.html)
- [Use The Index, Luke: no offset](https://use-the-index-luke.com/no-offset)

---

- Trước đó: [Lock và deadlock](18-locks-deadlocks.md)
- Tiếp theo: [SQL injection](20-sql-injection.md)
