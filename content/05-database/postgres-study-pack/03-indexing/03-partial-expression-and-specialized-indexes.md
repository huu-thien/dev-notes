---
title: "Partial index, expression index và operator class"
status: done
---

# Partial index, expression index và operator class

> [!summary] Tóm tắt 30 giây
> - **Partial index** chỉ chứa row thoả `WHERE`. Nhỏ, rẻ, nhưng query phải **suy ra được** predicate đó.
> - Với tham số hoá và generic plan, partial index có thể không được dùng.
> - **Expression index** phải khớp đúng biểu thức trong query.
> - `LIKE 'abc%'` cần `text_pattern_ops` nếu collation không phải `C`. `LIKE '%abc%'` cần trigram.

## Mục lục

- [1. Partial index](#1-partial-index)
- [2. Partial unique index](#2-partial-unique-index)
- [3. Expression index](#3-expression-index)
- [4. Operator class và LIKE](#4-operator-class-và-like)
- [5. Kiểu dữ liệu và hàm làm mất index](#5-kiểu-dữ-liệu-và-hàm-làm-mất-index)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Partial index

Đơn `pending` chỉ 2% nhưng được query liên tục.

```sql
CREATE INDEX idx_orders_pending ON orders(created_at) WHERE status = 'pending';
```

| Index | Kích thước |
|---|---|
| `idx_orders_pending` (partial) | **104 kB** |
| `idx_orders_status` | 1368 kB |
| `idx_orders_created_id` | 6176 kB |

```text
SELECT id FROM orders WHERE status='pending' ORDER BY created_at LIMIT 10;
 Limit
   ->  Index Scan using idx_orders_pending on orders  (actual rows=10)
         Buffers: shared hit=6 read=2
```

Không có `Filter` hay `Index Cond` cho `status`: mọi entry đều thoả sẵn. Row chuyển từ `pending` sang `paid` thì rời khỏi index.

Planner chỉ dùng khi **chứng minh được** `WHERE` của query kéo theo predicate của index:

```text
status='paid':
 Limit
   ->  Index Scan Backward using idx_orders_created_id on orders
         Filter: (status = 'paid'::text)

PREPARE q(text) AS SELECT id FROM orders WHERE status=$1 ORDER BY created_at LIMIT 10;
SET plan_cache_mode = force_generic_plan;
EXPLAIN EXECUTE q('pending');
 Limit
   ->  Index Scan Backward using idx_orders_created_id on orders
         Filter: (status = $1)            <- generic plan không biết $1 = 'pending'
```

Cách xử lý: viết hằng `status = 'pending'` trực tiếp trong câu SQL của query đó, tham số hoá phần còn lại.

`WHERE deleted_at IS NULL` là ví dụ rất phổ biến cho bảng soft delete.

## 2. Partial unique index

Ràng buộc "mỗi đơn tối đa một payment thành công", nhiều lần thất bại thì được:

```sql
CREATE UNIQUE INDEX uq_payments_one_success ON payments(order_id)
WHERE status = 'succeeded';

INSERT INTO payments (order_id, amount_cents, provider, status)
VALUES (1, 1, 'stripe', 'succeeded');
```

```text
ERROR:  duplicate key value violates unique constraint "uq_payments_one_success"
DETAIL:  Key (order_id)=(1) already exists.
```

Ràng buộc này không thể viết bằng `UNIQUE` constraint thường. Nó chống race condition tốt hơn mọi kiểm tra trong code.

Với `NULL`: mặc định nhiều `NULL` không coi là trùng. Bản 15+ có `UNIQUE NULLS NOT DISTINCT`.

## 3. Expression index

```sql
EXPLAIN SELECT * FROM users WHERE lower(email) = 'user42@example.com';
```

```text
 Seq Scan on users  (cost=0.00..264.00 rows=50 width=60)
   Filter: (lower(email) = 'user42@example.com'::text)
```

```sql
CREATE INDEX idx_users_lower_email ON users (lower(email));
ANALYZE users;
```

```text
 Index Scan using idx_users_lower_email on users  (cost=0.29..8.30 rows=1 width=60)
   Index Cond: (lower(email) = 'user42@example.com'::text)
```

`ANALYZE` sau khi tạo cũng cho planner statistics của biểu thức: `rows=50` (đoán mặc định) thành `rows=1`.

- Hàm phải `IMMUTABLE`. `date(timestamptz)` không immutable vì phụ thuộc `TimeZone`, phải viết `((created_at AT TIME ZONE 'UTC')::date)`.
- Ràng buộc unique không phân biệt hoa thường: `CREATE UNIQUE INDEX ON users (lower(email))`.
- JSONB: `CREATE INDEX ON event_payloads ((payload->>'user_id'))`. Số thì ép kiểu trong cả index lẫn query: `(((payload->>'amount')::bigint))`.

Bản 18 thêm generated column dạng virtual (mặc định). Index theo tài liệu áp cho generated column `STORED`. Muốn index trên giá trị tính toán thì dùng expression index.

## 4. Operator class và LIKE

Database dùng collation `en_US.utf8`:

```text
EXPLAIN SELECT * FROM users WHERE email LIKE 'user42%';
 Seq Scan on users
   Filter: (email ~~ 'user42%'::text)         <- dù đã có UNIQUE index trên email
```

```sql
CREATE INDEX idx_users_email_pat ON users (email text_pattern_ops);
```

```text
 Bitmap Heap Scan on users
   Filter: (email ~~ 'user42%'::text)
   ->  Bitmap Index Scan on idx_users_email_pat
         Index Cond: ((email ~>=~ 'user42'::text) AND (email ~<~ 'user43'::text))
```

`text_pattern_ops` so sánh theo byte nên đổi `LIKE 'prefix%'` thành range. Nó không phục vụ `<`, `>` theo collation thường, có thể vẫn cần cả hai index.

Tìm ở giữa chuỗi cần **trigram**:

```sql
CREATE EXTENSION pg_trgm;
CREATE INDEX idx_users_email_trgm ON users USING gin (email gin_trgm_ops);
EXPLAIN SELECT * FROM users WHERE email LIKE '%4242@ex%';
```

```text
 Bitmap Heap Scan on users
   Recheck Cond: (email ~~ '%4242@ex%'::text)
   ->  Bitmap Index Scan on idx_users_email_trgm
```

Trigram cũng phục vụ `ILIKE`, regex và tìm gần đúng (`%`). Mẫu dưới 3 ký tự gần như không lọc được gì.

## 5. Kiểu dữ liệu và hàm làm mất index

```text
WHERE id::text = '10'          -> Seq Scan, Filter: ((id)::text = '10')
WHERE id = 10::numeric         -> Seq Scan, Filter: ((id)::numeric = '10')
WHERE date(created_at AT TIME ZONE 'UTC') = '2025-03-01'   -> Seq Scan
WHERE created_at >= '2025-03-01' AND created_at < '2025-03-02'
                               -> Index Scan using idx_orders_created_id
```

`bigint = numeric` ép **cột** sang `numeric` nên mất index. Lỗi này hay xảy ra khi driver gửi tham số sai kiểu (decimal, string). Ngược lại `bigint = int` dùng index bình thường.

Viết điều kiện theo dạng **cột trần so với giá trị** (sargable).

## 6. Lỗi thường gặp

❌ Partial index `WHERE status IN ('a','b')` rồi query `status = 'c' OR ...`.
✅ Predicate của query phải nằm trong predicate index.

❌ Index `lower(email)` nhưng query `WHERE email ILIKE 'x@y.com'`.
✅ Hai biểu thức khác nhau. Query đúng `lower(email) = lower($1)`.

❌ Predicate dùng `now()`: `WHERE created_at > now() - interval '7 days'`.
✅ Không được (không immutable). Dùng mốc cố định và tạo lại định kỳ, hoặc partition.

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng partial index?
> Query luôn kèm một điều kiện cố định lọc ra tập nhỏ: job `queued`, row chưa xoá, đơn `pending`. Lợi: nhỏ, ít chi phí ghi, ràng buộc unique có điều kiện.

> [!question]- Có index trên email mà `LIKE 'a%'` vẫn Seq Scan, vì sao?
> Collation không phải `C`. Cần `text_pattern_ops` (hoặc khai báo collation `C`).

## Tham khảo

- [Partial Indexes](https://www.postgresql.org/docs/current/indexes-partial.html)
- [Indexes on Expressions](https://www.postgresql.org/docs/current/indexes-expressional.html)
- [Operator Classes](https://www.postgresql.org/docs/current/indexes-opclass.html)
- [pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html)

---

Trước: [Composite, covering](02-multicolumn-covering-and-order.md) · Sau: [GIN, GiST, BRIN, Hash](04-gin-gist-brin-hash-when-to-use.md)
