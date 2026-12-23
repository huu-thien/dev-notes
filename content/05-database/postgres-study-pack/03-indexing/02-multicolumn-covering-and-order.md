---
title: "Composite index, covering index và thứ tự"
status: done
---

# Composite index, covering index và thứ tự

> [!summary] Tóm tắt 30 giây
> - Index `(a, b, c)` sắp theo `a`, trong cùng `a` theo `b`, rồi `c`.
> - Quy tắc: cột lọc **`=`** trước, rồi cột **sort hoặc range**.
> - Thiếu cột đầu thì index gần như vô dụng (bản 18 có skip scan giúp một phần).
> - `INCLUDE` thêm cột chỉ để đọc, phục vụ Index Only Scan.
> - Keyset pagination thay `OFFSET` lớn.

## Mục lục

- [1. Index nhiều cột được sắp thế nào](#1-index-nhiều-cột-được-sắp-thế-nào)
- [2. Thí nghiệm thứ tự cột](#2-thí-nghiệm-thứ-tự-cột)
- [3. ORDER BY và LIMIT](#3-order-by-và-limit)
- [4. Covering index với INCLUDE](#4-covering-index-với-include)
- [5. Keyset pagination](#5-keyset-pagination)
- [6. Cách thiết kế](#6-cách-thiết-kế)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Index nhiều cột được sắp thế nào

```text
(tenant_id, project_id, status)
 (7, 107, done)
 (7, 107, in_progress)
 (7, 107, todo)
 (7, 207, done)
 (8, 108, done)          <- như danh bạ: họ, rồi tên đệm, rồi tên
```

Biết họ thì tra nhanh. Chỉ biết tên thì phải lật cả cuốn.

## 2. Thí nghiệm thứ tự cột

```sql
CREATE INDEX idx_tasks_tps ON tasks(tenant_id, project_id, status);  -- 100 000 task
ANALYZE tasks;
```

| Điều kiện | Index Cond dùng | Buffer của index | Nhận xét |
|---|---|---|---|
| `tenant_id=7` | `tenant_id` | 6 | Tiền tố trái |
| `tenant_id=7 AND project_id=107 AND status='in_progress'` | cả ba | 18 (tổng) | Lý tưởng, 16 row |
| `tenant_id=7 AND status='in_progress'` | `tenant_id`, `status` | 3 | Được, `status` lọc bên trong phạm vi tenant |
| `tenant_id=7 AND status='in_progress' AND project_id>500` | cả ba | 2 | |
| **`project_id=107`** | `project_id` | **98** | Phải quét gần như **toàn bộ** index |

```text
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM tasks WHERE project_id=107;
 Bitmap Heap Scan on tasks  (cost=1146.32..1451.49 rows=99) (actual rows=97)
   ->  Bitmap Index Scan on idx_tasks_tps  (cost=0.00..1146.29 rows=99)
         Index Cond: (project_id = 107)
         Buffers: shared hit=3 read=95
```

Thấy `Index Cond` chưa đủ: hãy nhìn **cost và buffer** của node index. 98 page và cost 1146 cho 97 row là dấu hiệu quét cả index. Query theo `project_id` thường xuyên thì cần index riêng bắt đầu bằng `project_id`.

**Skip scan** (bản 18, chưa chạy thử): khi cột đầu có ít giá trị khác nhau, PostgreSQL nhảy qua từng giá trị của cột đầu thay vì đọc hết. Nó mở rộng khả năng dùng index, nhưng cột đầu nhiều giá trị (ví dụ hàng chục nghìn tenant) thì vẫn kém index đúng thứ tự.

Quy tắc chính xác cho B-tree: các điều kiện `=` trên những cột đầu, cộng điều kiện range trên cột kế tiếp, **thu hẹp đoạn index phải quét**. Điều kiện trên cột sau đó vẫn được kiểm tra trong index (tránh đọc heap) nhưng không thu hẹp thêm.

## 3. ORDER BY và LIMIT

```sql
CREATE INDEX idx_tasks_tpsd ON tasks(tenant_id, project_id, status, due_at);

SELECT id, title, status, due_at FROM tasks
WHERE tenant_id=7 AND project_id=107 AND status='done'
ORDER BY due_at LIMIT 10;
```

Chỉ với `idx_tasks_tps` (không có `due_at`):

```text
 Limit
   ->  Sort (top-N heapsort)
         ->  Index Scan using idx_tasks_tps  (actual rows=79)     <- đọc cả 79 rồi sort
               Buffers: shared hit=78
```

Với `idx_tasks_tpsd`:

```text
 Limit  (actual rows=10)
   ->  Index Scan using idx_tasks_tpsd on tasks  (actual rows=10)  <- đọc đúng 10, dừng
         Buffers: shared hit=13 read=3
```

Chiều sắp:

| `ORDER BY` | Kết quả với index `(..., due_at)` |
|---|---|
| `due_at` (mặc định `ASC NULLS LAST`) | `Index Scan` |
| `due_at DESC` (mặc định `NULLS FIRST`) | `Index Scan Backward` |
| `due_at DESC NULLS LAST` | **Phải Sort**: không khớp chiều xuôi lẫn ngược |

Cần `DESC NULLS LAST` thì khai báo đúng như vậy trong index. Khai báo `DESC` chỉ thật sự cần khi trộn chiều, ví dụ `ORDER BY a ASC, b DESC`.

## 4. Covering index với INCLUDE

```sql
CREATE INDEX idx_orders_user_cov ON orders(user_id, created_at DESC)
  INCLUDE (status, total_cents);
VACUUM (ANALYZE) orders;

SELECT created_at, status, total_cents FROM orders
WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20;
```

```text
 Index Only Scan using idx_orders_user_cov on orders  (actual rows=13)
   Index Cond: (user_id = 42)
   Heap Fetches: 0
   Buffers: shared hit=1 read=3
```

4 buffer. Sau khi các row đó vừa bị update (chưa vacuum):

```text
   Heap Fetches: 26
   Buffers: shared hit=30
```

Vẫn là "Index Only Scan" nhưng phải vào heap kiểm tra cả phiên bản cũ lẫn mới.

| | Cột khoá | Cột `INCLUDE` |
|---|---|---|
| Dùng để tìm, sort | Có | Không |
| Lưu ở | Mọi tầng | Chỉ lá |
| Ảnh hưởng unique | Có | Không |

`CREATE UNIQUE INDEX ... (email) INCLUDE (full_name)` vẫn chỉ đảm bảo unique theo `email`.

❌ Nhét cả cột lớn (`title`, JSONB) vào `INCLUDE`: index phình, mọi update cột đó đều mất HOT.

## 5. Keyset pagination

```sql
CREATE INDEX idx_orders_created_id ON orders(created_at DESC, id DESC);

SELECT id, created_at FROM orders
ORDER BY created_at DESC, id DESC OFFSET 100000 LIMIT 20;
```

```text
 Limit
   ->  Index Only Scan using idx_orders_created_id  (actual rows=100020)
         Buffers: shared hit=5 read=386
 Execution Time: 21.689 ms
```

Keyset: nhớ giá trị cuối của trang trước.

```sql
SELECT id, created_at FROM orders
WHERE (created_at, id) < ('2025-05-19 21:20:00+00', 100001)
ORDER BY created_at DESC, id DESC LIMIT 20;
```

```text
 Limit
   ->  Index Only Scan using idx_orders_created_id  (actual rows=20)
         Index Cond: (ROW(created_at, id) < ROW(...))
         Buffers: shared hit=3 read=1
 Execution Time: 0.099 ms
```

| | `OFFSET` | Keyset |
|---|---|---|
| Chi phí trang sâu | Tăng tuyến tính | Không đổi |
| Nhảy tới trang N | Được | Không |
| Dữ liệu chèn giữa hai lần gọi | Lặp hoặc sót row | Ổn định |

Cần cột phụ unique (`id`) làm tie-breaker, và so sánh theo bộ `(a, b) < (x, y)` thay vì `a < x AND b < y`.

## 6. Cách thiết kế

1. Liệt kê query quan trọng và tần suất.
2. Cột lọc `=` đặt trước. Trong multi-tenant thường `tenant_id` đầu tiên.
3. Tiếp theo cột `ORDER BY` hoặc cột range.
4. Cân nhắc `INCLUDE` cho query đọc nóng.
5. Gộp: `(a, b)` phục vụ luôn query chỉ lọc `a`, nên index `(a)` riêng thường thừa.

"Cột selective nhất đặt đầu" **không** phải quy tắc đúng tổng quát. Với các điều kiện đều là `=`, thứ tự nào cũng thu hẹp như nhau. Hãy chọn theo việc query nào dùng được tiền tố.

## 7. Lỗi thường gặp

❌ `(created_at, user_id)` cho `WHERE user_id=? AND created_at > ?`.
✅ `(user_id, created_at)`: `=` trước, range sau.

❌ Một index riêng cho mỗi cột rồi mong planner ghép.
✅ Bitmap AND được, nhưng kém composite và mất thứ tự.

❌ Kỳ vọng index giúp `ORDER BY a, b` khi index là `(b, a)`.
✅ Thứ tự phải khớp.

## 8. Câu hỏi phỏng vấn

> [!question]- Thiết kế index cho `WHERE tenant_id=? AND status=? ORDER BY created_at DESC LIMIT 50`.
> `(tenant_id, status, created_at DESC)`. Nếu `status` chỉ quan tâm một giá trị thì partial index.

> [!question]- Index `(a, b)` có dùng được cho `WHERE b = 1` không?
> Trước bản 18 chỉ bằng cách quét toàn index, thường không đáng. Bản 18 có skip scan, hiệu quả khi `a` ít giá trị.

> [!question]- Vì sao OFFSET lớn chậm dù có index?
> Vẫn phải đi qua và bỏ đủ số row đó.

## Tham khảo

- [Multicolumn Indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
- [Indexes and ORDER BY](https://www.postgresql.org/docs/current/indexes-ordering.html)
- [Index-Only Scans and Covering Indexes](https://www.postgresql.org/docs/current/indexes-index-only-scans.html)
- [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html)

---

Trước: [B-tree](01-btree-basics.md) · Sau: [Partial, expression, operator class](03-partial-expression-and-specialized-indexes.md)
