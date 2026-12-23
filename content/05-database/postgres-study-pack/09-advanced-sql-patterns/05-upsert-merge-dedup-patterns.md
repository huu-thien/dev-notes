---
title: "Upsert, MERGE, RETURNING, dedup và hàng đợi"
status: done
---

# Upsert, MERGE, RETURNING, dedup và hàng đợi

> [!summary] Tóm tắt 30 giây
> - "Kiểm tra rồi mới ghi" ở ứng dụng là race condition. Dùng unique constraint + `ON CONFLICT`.
> - `ON CONFLICT` cho upsert đồng thời. `MERGE` cho đồng bộ dữ liệu theo tập, **không** tự chống race khi insert.
> - Trừ kho: một câu `UPDATE ... WHERE stock >= n`.
> - Hàng đợi nhiều worker: `FOR UPDATE SKIP LOCKED`.
> - Phần concurrency sâu hơn: [upsert và race condition](../04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md).

## Mục lục

- [1. ON CONFLICT](#1-on-conflict)
- [2. RETURNING](#2-returning)
- [3. MERGE](#3-merge)
- [4. Cập nhật có điều kiện](#4-cập-nhật-có-điều-kiện)
- [5. Idempotency key](#5-idempotency-key)
- [6. Xoá trùng lặp](#6-xoá-trùng-lặp)
- [7. Hàng đợi với SKIP LOCKED](#7-hàng-đợi-với-skip-locked)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. ON CONFLICT

```sql
INSERT INTO products (sku, name, price_cents, stock)
VALUES ('SKU-1','x',100,5), ('SKU-NEW','New',500,5)
ON CONFLICT (sku) DO UPDATE
  SET stock = products.stock + EXCLUDED.stock, updated_at = now()
RETURNING sku, stock, (xmax = 0) AS inserted;
```

```text
   sku   | stock | inserted
 SKU-1   |  1005 | f
 SKU-NEW |     5 | t
```

- `products.` là dòng đang có, `EXCLUDED.` là dòng định chèn.
- Cần **unique index hoặc constraint** khớp cột trong `ON CONFLICT`.
- `xmax = 0` là mẹo phân biệt insert/update dựa trên chi tiết nội bộ, không phải API được cam kết. PostgreSQL 18 có cách chính thức (mục 2).

Hai điều hay gây bất ngờ:

```sql
INSERT INTO products (sku,name,price_cents) VALUES ('SKU-1','x',100)
ON CONFLICT (sku) DO NOTHING RETURNING id;          -- 0 dòng: không trả về dòng đã tồn tại

INSERT INTO products (sku,name,price_cents) VALUES ('D','a',1), ('D','b',1)
ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name;
-- ERROR: ON CONFLICT DO UPDATE command cannot affect row a second time
```

Khử trùng trong lô trước khi gửi. `DO NOTHING` và `DO UPDATE` đều vẫn tiêu thụ giá trị sequence.

**PostgreSQL 19** thêm `ON CONFLICT DO SELECT`, trả về dòng đã tồn tại (có thể kèm `FOR UPDATE`), thay cho mẹo "update giả" (chưa chạy thử ở đây):

```sql
INSERT INTO users (email, full_name) VALUES ('a@x.com', 'A')
ON CONFLICT (email) DO SELECT
RETURNING id;
```

## 2. RETURNING

`INSERT`, `UPDATE`, `DELETE` trả dữ liệu ngay, khỏi phải `SELECT` lại. `MERGE ... RETURNING` và `merge_action()` có từ PG17. **PostgreSQL 18** thêm `old` và `new`:

```sql
UPDATE products SET price_cents = price_cents + 100
WHERE sku = 'SKU-1'
RETURNING old.price_cents AS before, new.price_cents AS after;   -- PG18+, chưa chạy thử
```

## 3. MERGE

Có từ PostgreSQL 15. Phù hợp khi đồng bộ một bảng staging vào bảng chính.

```sql
CREATE TEMP TABLE staging (sku text, price_cents bigint);
INSERT INTO staging VALUES ('SKU-1', 999), ('SKU-MERGE', 111);

MERGE INTO products p
USING staging s ON p.sku = s.sku
WHEN MATCHED AND p.price_cents IS DISTINCT FROM s.price_cents THEN
  UPDATE SET price_cents = s.price_cents
WHEN NOT MATCHED THEN
  INSERT (sku, name, price_cents) VALUES (s.sku, s.sku, s.price_cents);
-- MERGE 2
```

PG17 thêm `WHEN NOT MATCHED BY SOURCE` (xử lý dòng ở đích không còn trong nguồn).

| | `ON CONFLICT` | `MERGE` |
|---|---|---|
| Hai session cùng chèn một key | An toàn: một bên thành update | Một bên có thể nhận `unique_violation` |
| Điều kiện khớp | Unique constraint | Join bất kỳ |
| `DELETE` | Không | Có |
| Dùng cho | Request đồng thời | ETL, đồng bộ theo lô |

## 4. Cập nhật có điều kiện

```sql
UPDATE products SET stock = stock - 3 WHERE sku = 'SKU-NEW' AND stock >= 3 RETURNING stock;  -- 2
UPDATE products SET stock = stock - 3 WHERE sku = 'SKU-NEW' AND stock >= 3 RETURNING stock;  -- 0 dòng: hết hàng
```

Ở `READ COMMITTED`, câu thứ hai nếu chạy đồng thời sẽ chờ row lock, **đánh giá lại** `WHERE` trên phiên bản mới rồi mới quyết định. Không cần `SELECT FOR UPDATE` trước.

## 5. Idempotency key

```sql
CREATE TABLE idem (key text PRIMARY KEY, result jsonb, created_at timestamptz DEFAULT now());

INSERT INTO idem (key) VALUES ('req-1') ON CONFLICT DO NOTHING RETURNING key;  -- req-1: làm việc
INSERT INTO idem (key) VALUES ('req-1') ON CONFLICT DO NOTHING RETURNING key;  -- rỗng: đã xử lý
```

Chiếm key và thực hiện nghiệp vụ trong **cùng transaction**: rollback thì key cũng biến mất, request thử lại được.

## 6. Xoá trùng lặp

```sql
CREATE TEMP TABLE c (id serial, email text);
INSERT INTO c (email) VALUES ('a@x'), ('A@x'), ('b@x'), ('a@x');

WITH r AS (
  SELECT id, row_number() OVER (PARTITION BY lower(email) ORDER BY id) AS rn FROM c
)
DELETE FROM c USING r WHERE c.id = r.id AND r.rn > 1
RETURNING c.*;          -- xoá id 2 và 4
```

Sau đó chặn tái phát:

```sql
CREATE UNIQUE INDEX CONCURRENTLY users_email_lower_uq ON users (lower(email));
```

Bảng lớn thì xoá theo lô và chuyển foreign key sang dòng được giữ trước.

## 7. Hàng đợi với SKIP LOCKED

```sql
BEGIN;
UPDATE processing_jobs SET status = 'running', attempts = attempts + 1
WHERE id IN (
  SELECT id FROM processing_jobs
  WHERE status = 'queued' AND scheduled_at <= now()
  ORDER BY scheduled_at, id
  LIMIT 3
  FOR UPDATE SKIP LOCKED
)
RETURNING id, status, attempts;
```

Chạy thật hai session, session đầu chưa commit: session 1 nhận job 1, 2, 3, session 2 nhận **4, 5, 6** ngay, không chờ.

```mermaid
sequenceDiagram
    participant A as Worker A
    participant Q as processing_jobs
    participant B as Worker B
    A->>Q: khoá job 1, 2, 3
    B->>Q: job 1, 2, 3 đang khoá thì bỏ qua
    B->>Q: khoá job 4, 5, 6
```

```sql
CREATE INDEX idx_jobs_queued ON processing_jobs (scheduled_at, id) WHERE status = 'queued';
```

Quyết định thiết kế:

- **Commit ngay** sau khi claim rồi mới xử lý, không giữ transaction suốt công việc. Cần thêm cơ chế thu hồi job `running` quá hạn (cột `locked_until`).
- Worker chết sau khi làm xong nhưng trước khi đánh dấu thì job chạy lại: xử lý phải **idempotent**.
- Bảng hàng đợi sinh nhiều dead tuple: partial index, autovacuum hạ ngưỡng, dọn job cũ.
- `LISTEN`/`NOTIFY` để đánh thức worker (không bền, không chạy qua PgBouncer transaction mode).

Cần "mỗi tài nguyên một người chạy" mà không có dòng để khoá thì dùng advisory lock: `pg_try_advisory_xact_lock(hashtext('report:42'))`.

## 8. Lỗi thường gặp

- ❌ `SELECT` thấy chưa có thì `INSERT`. ✅ Unique constraint + `ON CONFLICT`.
- ❌ Đọc `stock`, trừ ở ứng dụng, ghi giá trị tuyệt đối. ✅ `SET stock = stock - 1`.
- ❌ `DO UPDATE` không có `WHERE`, ghi lại y nguyên gây dead tuple. ✅ `DO UPDATE SET ... WHERE t.col IS DISTINCT FROM EXCLUDED.col`.
- ❌ Hàng đợi dùng `FOR UPDATE` không `SKIP LOCKED`: worker xếp hàng nhau.

## 9. Câu hỏi phỏng vấn

> [!question]- Hai request cùng tạo user một email, chặn thế nào?
> Unique index trên `lower(email)` là chốt chặn thật, ứng dụng bắt `23505` hoặc dùng `ON CONFLICT`.

> [!question]- `SKIP LOCKED` đánh đổi gì?
> Bỏ tính nhất quán của tập đọc (dòng bị khoá biến mất khỏi kết quả) để lấy song song. Chỉ hợp cho hàng đợi.

## Tham khảo

- [INSERT](https://www.postgresql.org/docs/current/sql-insert.html)
- [MERGE](https://www.postgresql.org/docs/current/sql-merge.html)
- [SELECT, locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)

---

⬅️ Trước: [Window function](04-window-functions.md) · ➡️ Sau: [Pagination và đếm](06-pagination-and-counting.md)
