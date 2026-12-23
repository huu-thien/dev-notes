---
title: "Row lock, table lock và advisory lock"
status: done
---

# Row lock, table lock và advisory lock

> [!summary] Tóm tắt 30 giây
> - `SELECT` thường không khoá row. `UPDATE`, `DELETE`, `SELECT FOR ...` thì có.
> - Row lock nằm ngay trên tuple, **không có lock escalation**.
> - DDL thường cần `ACCESS EXCLUSIVE`, và **người xếp hàng sau nó cũng bị chặn**.
> - `NOWAIT` báo bận ngay, `SKIP LOCKED` bỏ qua row đang khoá.
> - Advisory lock: khoá theo số do ứng dụng quy ước.

## Mục lục

- [1. Row lock](#1-row-lock)
- [2. NOWAIT, SKIP LOCKED, lock_timeout](#2-nowait-skip-locked-lock_timeout)
- [3. Table lock](#3-table-lock)
- [4. Hàng đợi lock: DDL làm treo cả hệ thống](#4-hàng-đợi-lock-ddl-làm-treo-cả-hệ-thống)
- [5. Advisory lock](#5-advisory-lock)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Row lock

| Mode | Lấy bởi | Chặn |
|---|---|---|
| `FOR UPDATE` | `SELECT FOR UPDATE`, `DELETE`, `UPDATE` cột thuộc unique index dùng làm FK | Cả bốn mode |
| `FOR NO KEY UPDATE` | `UPDATE` thông thường | `FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE` |
| `FOR SHARE` | `SELECT FOR SHARE` | `FOR UPDATE`, `FOR NO KEY UPDATE` |
| `FOR KEY SHARE` | Kiểm tra foreign key | Chỉ `FOR UPDATE` |

Nhờ `FOR KEY SHARE` và `FOR NO KEY UPDATE` tách riêng, insert `order_items` không chặn update `status` của đơn hàng cha.

Row lock được ghi vào `xmax` của tuple, không nằm trong bảng lock trong bộ nhớ, nên khoá một triệu row không làm đầy `pg_locks`. Đổi lại, `SELECT FOR UPDATE` **ghi vào page** (tạo WAL, làm bẩn page).

Khi phải chờ row, transaction chờ trên **transaction id** của người giữ: `pg_locks` hiện `locktype = transactionid`.

## 2. NOWAIT, SKIP LOCKED, lock_timeout

`lk_jobs` có 6 job `queued`. Session A giữ lock job 1 và 2:

```sql
SELECT id FROM lk_jobs WHERE status='queued' ORDER BY id LIMIT 2 FOR UPDATE SKIP LOCKED;
-- A nhận 1, 2.  B chạy cùng câu đó nhận 3, 4 ngay lập tức
```

```text
-- B
SELECT id FROM lk_jobs WHERE id=1 FOR UPDATE NOWAIT;
ERROR:  55P03: could not obtain lock on row in relation "lk_jobs"

SET lock_timeout='500ms';
UPDATE lk_jobs SET status='x' WHERE id=1;
ERROR:  55P03: canceling statement due to lock timeout
CONTEXT:  while updating tuple (0,1) in relation "lk_jobs"

SELECT id FROM lk_jobs WHERE id=1;      -- SELECT thường vẫn đọc được
 id
  1
```

| Lựa chọn | Hành vi | Dùng cho |
|---|---|---|
| (mặc định) | Chờ vô hạn | |
| `NOWAIT` | Lỗi ngay | Trả HTTP 409 |
| `lock_timeout` | Chờ có giới hạn | Migration, API |
| `SKIP LOCKED` | Bỏ qua | Job queue. Kết quả không nhất quán, đừng dùng cho báo cáo |

Bản 18 có `log_lock_failures` để ghi log khi `NOWAIT` thất bại.

## 3. Table lock

| Mode | Lấy bởi | Xung đột với |
|---|---|---|
| `ACCESS SHARE` | `SELECT` | `ACCESS EXCLUSIVE` |
| `ROW SHARE` | `SELECT FOR ...` | `EXCLUSIVE`, `ACCESS EXCLUSIVE` |
| `ROW EXCLUSIVE` | `INSERT`, `UPDATE`, `DELETE`, `MERGE` | `SHARE` trở lên |
| `SHARE UPDATE EXCLUSIVE` | `VACUUM`, `ANALYZE`, `CREATE INDEX CONCURRENTLY` | chính nó và mạnh hơn |
| `SHARE` | `CREATE INDEX` | mọi ghi |
| `SHARE ROW EXCLUSIVE` | `CREATE TRIGGER`, thêm FK | ghi và chính nó |
| `EXCLUSIVE` | `REFRESH MATERIALIZED VIEW CONCURRENTLY` | mọi thứ trừ `ACCESS SHARE` |
| `ACCESS EXCLUSIVE` | `DROP`, `TRUNCATE`, `VACUUM FULL`, phần lớn `ALTER TABLE` | **mọi thứ, kể cả SELECT** |

Table lock giữ tới hết transaction.

## 4. Hàng đợi lock: DDL làm treo cả hệ thống

A đang đọc trong transaction dài, B chạy `ALTER TABLE`, C chỉ `SELECT`:

```sql
SELECT pid, wait_event_type, wait_event, state, pg_blocking_pids(pid) AS blocked_by, left(query,45)
FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid();
```

```text
 pid  | wait_event_type | wait_event | state  | blocked_by |                 query
 7581 | Timeout         | PgSleep    | active | {}         | SELECT pg_sleep(6);          (A)
 7588 | Lock            | relation   | active | {7581}     | ALTER TABLE inv ADD COLUMN.. (B)
 7595 | Lock            | relation   | active | {7588}     | SELECT count(*) FROM inv;    (C)
```

C không xung đột với A, nhưng phải **xếp sau B**. `SELECT count(*)` hai row mất `Time: 2813.550 ms`. Trên production, mọi request đọc bảng đó đứng lại tới khi A xong.

Cách phòng:

```sql
SET lock_timeout = '1s';
ALTER TABLE inv ADD COLUMN note2 text;
-- ERROR:  canceling statement due to lock timeout
```

DDL bỏ cuộc thay vì giữ hàng đợi. Lặp lại với backoff. Cũng nên kiểm tra transaction dài trước khi migrate.

## 5. Advisory lock

Khoá trên một số `bigint` (hoặc cặp `int`), ý nghĩa do ứng dụng quy ước.

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('report:tenant:7', 0));
-- ... chỉ một tiến trình tạo báo cáo cho tenant 7
COMMIT;   -- tự nhả
```

| Hàm | Phạm vi | Chờ |
|---|---|---|
| `pg_advisory_xact_lock` | Transaction | Có |
| `pg_try_advisory_xact_lock` | Transaction | Không, trả `false` |
| `pg_advisory_lock` | **Session** | Có |
| `pg_try_advisory_lock` | **Session** | Không |

Session lock **đếm số lần**: lấy 2 lần phải unlock 2 lần.

```text
pg_try_advisory_lock   -> t
pg_try_advisory_lock   -> t      (lần 2)
pg_advisory_unlock     -> t      (pg_locks vẫn còn lock)
pg_advisory_unlock     -> t      (nhả thật)
pg_advisory_unlock     -> f      WARNING:  you don't own a lock of type ExclusiveLock
```

> [!warning] Advisory lock và connection pooler
> Session lock gắn với connection server. Qua PgBouncer transaction mode, lệnh unlock có thể chạy trên connection khác. Dùng bản `_xact_`.

Bảng lock chung có kích thước `max_locks_per_transaction × max_connections` (mặc định 64, bản 19 là 128). Khoá hàng triệu advisory lock hoặc đụng quá nhiều partition sẽ gặp `out of shared memory`.

## 6. Lỗi thường gặp

❌ `FOR UPDATE` rộng "cho chắc".
✅ Khoá đúng row sẽ ghi. Chỉ cần chặn xoá thì `FOR KEY SHARE`, chặn sửa thì `FOR SHARE`.

❌ `FOR UPDATE` rồi gọi API bên ngoài.
✅ Gọi ngoài transaction, xem [bài 04](04-long-transactions-and-idle-in-transaction.md).

❌ Dùng advisory lock thay cho `UNIQUE`.
✅ Constraint bảo vệ dữ liệu kể cả khi có code quên khoá.

## 7. Câu hỏi phỏng vấn

> [!question]- PostgreSQL có lock escalation không?
> Không. Row lock lưu trên tuple. Predicate lock của Serializable thì có gộp từ tuple lên page, bảng.

> [!question]- Thêm cột vào bảng lớn đang chạy, rủi ro gì?
> `ADD COLUMN` với default hằng rất nhanh (bản 11+), nhưng vẫn cần `ACCESS EXCLUSIVE`. Chờ sau một query dài thì chặn mọi người. Đặt `lock_timeout`.

## Tham khảo

- [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [pg_locks](https://www.postgresql.org/docs/current/view-pg-locks.html)
- [Advisory lock functions](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS)

---

Trước: [Isolation level](01-isolation-levels-and-anomalies.md) · Sau: [Deadlock và lock wait](03-deadlocks-and-lock-waits.md)
