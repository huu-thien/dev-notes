---
title: "Upsert, race condition và pattern an toàn"
status: done
---

# Upsert, race condition và pattern an toàn

> [!summary] Tóm tắt 30 giây
> - `SELECT` rồi mới `INSERT` là race condition. **Unique constraint** mới là bảo vệ thật.
> - `INSERT ... ON CONFLICT` xử lý xung đột nguyên tử.
> - `MERGE` **không** tự chống được hai insert đồng thời.
> - Trừ kho: `UPDATE ... WHERE stock >= n`. Job queue: `FOR UPDATE SKIP LOCKED`.
> - Mọi thao tác retry được phải có **idempotency key**.

## Mục lục

- [1. Chọn pattern](#1-chọn-pattern)
- [2. ON CONFLICT](#2-on-conflict)
- [3. MERGE](#3-merge)
- [4. Không cho tồn kho âm](#4-không-cho-tồn-kho-âm)
- [5. Job queue](#5-job-queue)
- [6. Idempotency](#6-idempotency)
- [7. Giới hạn số lượng](#7-giới-hạn-số-lượng)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Chọn pattern

```mermaid
flowchart TB
    Q1{"Chỉ cần duy nhất?"} -- Có --> U["Unique constraint + ON CONFLICT"]
    Q1 -- Không --> Q2{"Điều kiện trên một row?"}
    Q2 -- Có --> R["UPDATE có điều kiện"]
    Q2 -- Không --> Q3{"Nhiều worker lấy việc?"}
    Q3 -- Có --> S["FOR UPDATE SKIP LOCKED"]
    Q3 -- Không --> T["Khoá row đại diện hoặc Serializable + retry"]
```

## 2. ON CONFLICT

```sql
-- UNIQUE (tenant_id, email)
INSERT INTO accounts (tenant_id, email) VALUES (7, 'a@example.com')
ON CONFLICT (tenant_id, email) DO NOTHING
RETURNING id;
```

Hai session cùng chèn, A chưa commit:

```text
-- B
INSERT ... ON CONFLICT (tenant_id,email) DO NOTHING RETURNING id;
 (0 rows)
 Time: 2045.006 ms      <- B đã CHỜ A kết thúc mới biết có xung đột
```

A rollback thì B sẽ chèn thành công.

Cạm bẫy: `DO NOTHING` **không trả row đã có**. Phải `SELECT` thêm, hoặc dùng `DO UPDATE`:

```sql
INSERT INTO accounts (tenant_id, email) VALUES (7, 'a@example.com')
ON CONFLICT (tenant_id, email) DO UPDATE SET email = EXCLUDED.email
RETURNING id, (xmax = 0) AS inserted;
```

`EXCLUDED` là row định chèn. `xmax = 0` là mẹo phổ biến để biết vừa insert hay update, dựa trên chi tiết nội bộ, không được tài liệu bảo đảm. Từ bản 18 có `RETURNING old.*, new.*`.

| Điều cần biết | Chi tiết |
|---|---|
| `DO UPDATE` luôn ghi row mới | Tốn WAL, tạo dead tuple kể cả khi giá trị không đổi. Thêm `WHERE ... IS DISTINCT FROM ...` |
| Trùng khoá trong cùng một lệnh | `ERROR: ON CONFLICT DO UPDATE command cannot affect row a second time` |
| Sequence | Bị tiêu cả khi xung đột: id có lỗ |
| Chỉ bắt xung đột của constraint chỉ định | Vi phạm khác vẫn lỗi |
| Partial unique index | `ON CONFLICT (col) WHERE <predicate>` |

Bản 19 thêm `ON CONFLICT ... DO SELECT ... RETURNING`: trả row đã có mà không update, có thể kèm `FOR UPDATE` hoặc `FOR SHARE` (chưa chạy thử).

## 3. MERGE

```sql
MERGE INTO inv t
USING (VALUES (501, 5), (503, 7)) s(id, qty) ON t.id = s.id
WHEN MATCHED THEN UPDATE SET stock = t.stock + s.qty
WHEN NOT MATCHED THEN INSERT VALUES (s.id, s.qty);
-- MERGE 2
```

Hai session cùng `MERGE` một `id` chưa tồn tại:

```text
ERROR:  duplicate key value violates unique constraint "inv_pkey"
DETAIL:  Key (id)=(900) already exists.
```

| | `ON CONFLICT` | `MERGE` |
|---|---|---|
| Chống insert đồng thời | Có | **Không** |
| Cần unique index | Có | Không |
| Nhiều nhánh, `DELETE`, điều kiện | Hạn chế | Có |
| Hợp | Upsert OLTP | Đồng bộ lô dữ liệu |

`MERGE` có từ bản 15. Bản 17 thêm `RETURNING`, `merge_action()` và `WHEN NOT MATCHED BY SOURCE`.

## 4. Không cho tồn kho âm

```sql
UPDATE products SET stock = stock - 1
WHERE id = 501 AND stock >= 1
RETURNING stock;       -- 0 row nghĩa là hết hàng
```

Kèm lưới cuối cùng:

```sql
CHECK (stock >= 0)
```

```text
UPDATE inv SET stock = stock - 100 WHERE id = 501;
ERROR:  new row for relation "inv" violates check constraint "inv_stock_check"
DETAIL:  Failing row contains (501, -85).
```

Một row quá nóng (flash sale) khiến mọi transaction xếp hàng. Giảm bằng: update ở **cuối** transaction, chia kho thành nhiều "xô" row, hoặc hàng đợi phía trước.

## 5. Job queue

```sql
WITH c AS (
  SELECT id FROM processing_jobs
  WHERE status = 'queued' AND scheduled_at <= now()
  ORDER BY scheduled_at
  LIMIT 10
  FOR UPDATE SKIP LOCKED
)
UPDATE processing_jobs j
SET status = 'running', attempts = attempts + 1
FROM c WHERE j.id = c.id
RETURNING j.id, j.job_type;
```

Hai worker không nhận trùng việc và không chờ nhau. Index phù hợp:

```sql
CREATE INDEX ON processing_jobs (scheduled_at) WHERE status = 'queued';
```

Phải thiết kế thêm:

- Worker chết sau khi commit `running`: cần cột thời điểm nhận việc hoặc heartbeat và một job thu hồi. `processing_jobs` trong pack chưa có cột đó.
- Retry với backoff (`scheduled_at = now() + ...`), trần `attempts`, trạng thái `dead`.
- Xử lý ít nhất một lần, nên handler phải idempotent.
- Bảng queue update liên tục sinh nhiều dead tuple: chỉnh autovacuum riêng cho bảng.

## 6. Idempotency

Client hoặc provider cung cấp khoá ổn định, **không sinh lại mỗi lần retry**:

```sql
CREATE TABLE pay(id serial PRIMARY KEY, idem text UNIQUE, amount int);

INSERT INTO pay (idem, amount) VALUES ('order-9001-attempt', 500)
ON CONFLICT (idem) DO NOTHING RETURNING id;   -- lần 1: trả id
                                              -- lần 2: 0 rows
```

Lần 2 trả 0 row thì đọc kết quả cũ và trả lại cho client. Nên lưu thêm hash của request để phát hiện cùng key mà nội dung khác.

Đọc thêm về gửi sự kiện đáng tin cậy: [outbox](../00-overview/04-when-postgres-needs-help.md).

## 7. Giới hạn số lượng

"Tối đa 5 job `send_email` đang chạy": đếm rồi insert bị [write skew](01-isolation-levels-and-anomalies.md#5-write-skew-và-serializable) ở cả Read Committed và Repeatable Read.

| Cách | Ghi chú |
|---|---|
| Khoá row đại diện `SELECT ... FROM job_limits WHERE job_type=$1 FOR UPDATE` rồi đếm | Đơn giản, tuần tự hoá theo loại job |
| `pg_advisory_xact_lock` theo loại | Không cần bảng |
| Bộ đếm `UPDATE job_limits SET running = running+1 WHERE ... AND running < max` | Phải giảm đúng khi xong hoặc lỗi |
| Serializable + retry | Tổng quát nhất |

## 8. Lỗi thường gặp

❌ Kiểm tra tồn tại rồi insert, không có constraint.
✅ Constraint trước, rồi `ON CONFLICT` hoặc bắt `23505`.

❌ Bắt lỗi unique giữa transaction rồi chạy tiếp.
✅ Transaction đã ở trạng thái aborted. Dùng `ON CONFLICT` hoặc `SAVEPOINT`.

❌ Lock ở Redis thay cho constraint ở database.
✅ Lock phân tán có thể hết hạn khi vẫn đang làm. Database là nơi chốt.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao check rồi insert không an toàn dù nằm trong transaction?
> Ở Read Committed hai transaction đều không thấy row chưa commit của nhau.

> [!question]- Thiết kế job queue trên PostgreSQL?
> `SKIP LOCKED` gộp claim và update trong một câu, partial index, heartbeat và thu hồi, handler idempotent, giám sát bloat.

> [!question]- `MERGE` thay `ON CONFLICT` được không?
> Không cho upsert đồng thời: vẫn có thể gặp unique violation.

## Tham khảo

- [INSERT ON CONFLICT](https://www.postgresql.org/docs/current/sql-insert.html#SQL-ON-CONFLICT)
- [MERGE](https://www.postgresql.org/docs/current/sql-merge.html)
- [The Locking Clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)

---

Trước: [Long transaction](04-long-transactions-and-idle-in-transaction.md) · Sau: [05: Maintenance và bloat](../05-maintenance-and-bloat/README.md)
