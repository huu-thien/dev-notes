---
title: "Pagination và đếm trên bảng lớn"
status: done
---

# Pagination và đếm trên bảng lớn

> [!summary] Tóm tắt 30 giây
> - `OFFSET n` vẫn đọc và bỏ đi `n` dòng: trang càng sâu càng chậm, và lệch khi dữ liệu thay đổi.
> - **Keyset pagination** nhớ dòng cuối và đi tiếp bằng index: chi phí không đổi theo độ sâu.
> - `count(*)` chính xác phải đếm thật. Thường ước lượng hoặc đếm có giới hạn là đủ.
> - Thêm về API: [pagination trong phần SQL](../../sql/19-pagination.md).

## Mục lục

- [1. OFFSET](#1-offset)
- [2. Keyset](#2-keyset)
- [3. Lưu ý khi làm keyset](#3-lưu-ý-khi-làm-keyset)
- [4. Đếm](#4-đếm)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)

## 1. OFFSET

```sql
CREATE INDEX orders_created_id ON orders (created_at DESC, id DESC);
VACUUM ANALYZE orders;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, created_at FROM orders ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 100000;
```

```text
Limit (actual rows=20 loops=1)
  Buffers: shared hit=1 read=386
  ->  Index Only Scan using orders_created_id on orders (actual rows=100020 loops=1)
```

Đọc 100.020 entry để trả 20.

## 2. Keyset

```sql
-- dòng cuối của trang trước: ('2026-06-23 14:42:30+00', 100001)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, created_at FROM orders
WHERE (created_at, id) < ('2026-06-23 14:42:30+00', 100001)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

```text
Limit (actual rows=20 loops=1)
  Buffers: shared hit=4
  ->  Index Only Scan using orders_created_id on orders (actual rows=20 loops=1)
        Index Cond: (ROW(created_at, id) < ROW('2026-06-23 14:42:30+00'::timestamptz, 100001))
```

| | `OFFSET` | Keyset |
|---|---|---|
| Buffer ở độ sâu 100.000 | 387 | 4 |
| Nhảy tới trang 57 | Được | Không |
| Chèn/xoá giữa hai lần gọi | Lặp hoặc sót dòng | Ổn định |
| Cần | Không gì | Thứ tự duy nhất và index khớp |

## 3. Lưu ý khi làm keyset

- **Thêm cột duy nhất** (`id`) làm tie-breaker. Chỉ `created_at` sẽ mất dòng trùng thời điểm.
- So sánh **row value** `(a, b) < (x, y)` chỉ đúng khi hai cột **cùng chiều** sắp xếp. `ORDER BY a DESC, b ASC` phải viết `a < x OR (a = x AND b > y)`, index cũng khó dùng hết.
- Cột cho phép `NULL` làm so sánh hỏng: dùng cột `NOT NULL`.
- Cursor trả cho client nên là chuỗi mờ (base64 của `created_at, id`), và được validate khi nhận lại.
- Lọc theo tenant: index `(tenant_id, created_at DESC, id DESC)`.

```sql
-- quay lại trang trước: đảo chiều rồi sắp lại
SELECT * FROM (
  SELECT id, created_at FROM orders
  WHERE (created_at, id) > ($1, $2)
  ORDER BY created_at ASC, id ASC LIMIT 20
) x ORDER BY created_at DESC, id DESC;
```

## 4. Đếm

`count(*)` phải xét từng dòng nhìn thấy được, vì MVCC cho mỗi transaction một đáp số riêng.

```text
SELECT count(*) FROM orders;      -- Seq Scan, Buffers: shared hit=1942
```

| Nhu cầu | Cách | Ghi chú |
|---|---|---|
| Ước lượng cả bảng | `SELECT reltuples::bigint FROM pg_class WHERE oid = 'orders'::regclass;` | Tức thì, lệch theo lần analyze gần nhất, `-1` nếu chưa analyze (PG14+) |
| Ước lượng có điều kiện | Đọc `rows` từ `EXPLAIN (FORMAT JSON)` | Sai số như planner |
| "Hơn 1000 kết quả" | `SELECT count(*) FROM (SELECT 1 FROM orders WHERE ... LIMIT 1001) x;` | 10 buffer thay vì 1942 |
| Chính xác, đọc nhiều | Bảng đếm cập nhật bằng trigger hoặc job | Một dòng đếm thành điểm nóng, chia nhiều shard |
| Chỉ cần biết có hay không | `EXISTS` | Dừng ở dòng đầu |

`count(*)` và `count(1)` như nhau. `count(cot)` bỏ qua `NULL`.

❌ `SELECT count(*) OVER () ... LIMIT 20` cho mọi trang: phải đọc toàn bộ tập lọc.
✅ Trả `hasNextPage` bằng cách lấy `LIMIT n + 1`.

## 5. Câu hỏi phỏng vấn

> [!question]- Trang 10.000 rất chậm, sửa thế nào?
> Keyset với index theo đúng thứ tự. Nếu UI bắt buộc nhảy trang thì giới hạn độ sâu, hoặc dùng deferred join: lấy id bằng index-only scan rồi mới join lấy cột.

> [!question]- Vì sao `count(*)` chậm trong PostgreSQL?
> Không có bộ đếm dùng chung vì tính nhìn thấy phụ thuộc snapshot. Index-only scan giúp được khi visibility map tốt.

## Tham khảo

- [LIMIT and OFFSET](https://www.postgresql.org/docs/current/queries-limit.html)
- [Row comparison](https://www.postgresql.org/docs/current/functions-comparisons.html#ROW-WISE-COMPARISON)

---

⬅️ Trước: [Upsert, MERGE, hàng đợi](05-upsert-merge-dedup-patterns.md) · ➡️ Sau: [Kiểu dữ liệu, mảng và aggregate](07-types-arrays-and-aggregates.md)
