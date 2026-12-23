---
title: "Lock và deadlock"
status: done
---

# Lock và deadlock

> [!summary] Tóm tắt 30 giây
> - PostgreSQL kết hợp **MVCC** và lock: `SELECT` thường không khóa dòng, chỉ lấy lock bảng nhẹ nhất.
> - `UPDATE`, `DELETE`, `SELECT ... FOR UPDATE` khóa dòng đến khi transaction kết thúc.
> - **Deadlock**: các transaction chờ nhau thành vòng. Database phát hiện và hủy một bên.
> - Tránh bằng khóa theo **thứ tự cố định**, transaction ngắn, và luôn retry.

## Mục lục

- [1. Lock cấp bảng](#1-lock-cấp-bảng)
- [2. Lock cấp dòng](#2-lock-cấp-dòng)
- [3. NOWAIT, SKIP LOCKED, lock_timeout](#3-nowait-skip-locked-lock_timeout)
- [4. Hàng đợi lock và DDL](#4-hàng-đợi-lock-và-ddl)
- [5. Deadlock](#5-deadlock)
- [6. Ai đang chặn ai](#6-ai-đang-chặn-ai)
- [7. Advisory lock](#7-advisory-lock)
- [8. MySQL InnoDB](#8-mysql-innodb)
- [9. Cách tránh](#9-cách-tránh)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Lock cấp bảng

Tên có chữ "ROW" nhưng vẫn là lock trên cả bảng.

| Mode | Lấy bởi (ví dụ) |
|---|---|
| `ACCESS SHARE` | `SELECT` |
| `ROW SHARE` | `SELECT ... FOR UPDATE / SHARE` |
| `ROW EXCLUSIVE` | `INSERT`, `UPDATE`, `DELETE`, `MERGE` |
| `SHARE UPDATE EXCLUSIVE` | `VACUUM`, `ANALYZE`, `CREATE INDEX CONCURRENTLY`, `VALIDATE CONSTRAINT` |
| `SHARE` | `CREATE INDEX` (chặn ghi) |
| `SHARE ROW EXCLUSIVE` | `CREATE TRIGGER`, thêm foreign key |
| `EXCLUSIVE` | `REFRESH MATERIALIZED VIEW CONCURRENTLY` |
| `ACCESS EXCLUSIVE` | `DROP`, `TRUNCATE`, `VACUUM FULL`, phần lớn `ALTER TABLE`, `REFRESH MATERIALIZED VIEW` thường |

`ACCESS EXCLUSIVE` chặn cả `SELECT`. `ACCESS SHARE` chỉ xung đột với `ACCESS EXCLUSIVE`.

## 2. Lock cấp dòng

| Mode | Lấy bởi | Xung đột với |
|---|---|---|
| `FOR UPDATE` | `DELETE`, `UPDATE` **đổi cột khóa**, `SELECT FOR UPDATE` | Cả bốn mode |
| `FOR NO KEY UPDATE` | `UPDATE` thông thường | `FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE` |
| `FOR SHARE` | `SELECT FOR SHARE` | `FOR UPDATE`, `FOR NO KEY UPDATE` |
| `FOR KEY SHARE` | Kiểm tra foreign key | `FOR UPDATE` |

"Cột khóa" là cột thuộc unique index dùng được cho foreign key. Nhờ phân biệt này, sửa tên khách hàng không chặn việc thêm đơn trỏ tới khách đó.

```sql
SELECT * FROM orders WHERE id = 10 FOR UPDATE;          -- sắp sửa hoặc xóa
SELECT * FROM orders WHERE id = 10 FOR NO KEY UPDATE;   -- sẽ sửa cột không phải khóa
SELECT * FROM orders WHERE id = 10 FOR SHARE;           -- nhiều bên cùng giữ, chặn sửa
```

Lock giữ đến `COMMIT` / `ROLLBACK`, không nhả sớm được (trừ `ROLLBACK TO SAVEPOINT` với lock lấy sau savepoint).

## 3. NOWAIT, SKIP LOCKED, lock_timeout

Log chạy thật: A đang giữ một dòng chưa commit.

```text
A> BEGIN;
A> UPDATE accounts SET balance=0 WHERE id=1;
B> UPDATE accounts SET balance=1 WHERE id=1;          -- đang chờ
C> SELECT * FROM accounts WHERE id=1 FOR UPDATE NOWAIT;
   ERROR:  could not obtain lock on row in relation "accounts"
C> SET lock_timeout = '500ms';
C> UPDATE accounts SET balance=2 WHERE id=1;
   ERROR:  canceling statement due to lock timeout
```

`SKIP LOCKED` bỏ qua dòng đang bị khóa, là nền của hàng đợi job trong database:

```text
A> BEGIN;
B> BEGIN;
A> SELECT id FROM jobs WHERE status='pending' ORDER BY id LIMIT 2 FOR UPDATE SKIP LOCKED;   -- 1, 2
B> SELECT id FROM jobs WHERE status='pending' ORDER BY id LIMIT 2 FOR UPDATE SKIP LOCKED;   -- 3, 4
```

```sql
-- worker lấy và đánh dấu job trong một câu
UPDATE jobs SET status = 'running'
WHERE id IN (
  SELECT id FROM jobs WHERE status = 'pending'
  ORDER BY id LIMIT 10
  FOR UPDATE SKIP LOCKED
)
RETURNING *;
```

Job đã `running` mà worker chết cần có cơ chế trả lại (lease timeout), và handler phải **idempotent**.

## 4. Hàng đợi lock và DDL

Lock xếp hàng theo thứ tự đến. Đây là log thật:

```text
A> BEGIN;
A> SELECT count(*) FROM accounts;                 -- giữ ACCESS SHARE
B> ALTER TABLE accounts ADD COLUMN note text;     -- chờ A
C> SELECT count(*) FROM accounts;                 -- cũng chờ, vì đứng sau B
A> COMMIT;                                        -- B chạy, rồi C chạy
```

Một transaction đọc bị bỏ quên cộng một lệnh `ALTER` đủ làm cả bảng đứng. Migration nên đặt `lock_timeout` ngắn rồi thử lại.

## 5. Deadlock

```mermaid
flowchart LR
    A["Transaction A<br/>giữ dòng 1"] -- "chờ dòng 2" --> B["Transaction B<br/>giữ dòng 2"]
    B -- "chờ dòng 1" --> A
```

```text
A> BEGIN;
B> BEGIN;
A> UPDATE accounts SET balance=balance-1 WHERE id=1;
B> UPDATE accounts SET balance=balance-1 WHERE id=2;
A> UPDATE accounts SET balance=balance+1 WHERE id=2;   -- chờ B
B> UPDATE accounts SET balance=balance+1 WHERE id=1;
   ERROR:  deadlock detected
   DETAIL:  Process 6460 waits for ShareLock on transaction 78930; blocked by process 6467.
   Process 6467 waits for ShareLock on transaction 78929; blocked by process 6460.
```

PostgreSQL không kiểm tra liên tục: một process chờ quá `deadlock_timeout` (mặc định 1 giây) mới tìm chu trình trong đồ thị chờ. Transaction bị hủy **không** được chọn theo "chi phí thấp nhất"; tài liệu chính thức nói không nên dựa vào việc đoán bên nào bị hủy.

Sửa: cả hai luôn khóa theo `id` tăng dần.

```sql
BEGIN;
SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
UPDATE accounts SET balance = balance - 1 WHERE id = 2;
UPDATE accounts SET balance = balance + 1 WHERE id = 1;
COMMIT;
```

Deadlock còn đến từ: insert hàng loạt cùng unique key theo thứ tự khác nhau, foreign key, nhiều bảng cập nhật theo thứ tự ngược.

## 6. Ai đang chặn ai

```sql
SELECT a.pid AS bi_chan, p.pid AS dang_chan,
       a.wait_event_type, a.wait_event, a.query AS cau_bi_chan,
       b.state AS trang_thai_ben_chan, b.query AS cau_ben_chan,
       now() - b.xact_start AS tuoi_transaction
FROM pg_stat_activity a
CROSS JOIN LATERAL unnest(pg_blocking_pids(a.pid)) AS p(pid)
JOIN pg_stat_activity b ON b.pid = p.pid;
```

Khi chạy trong kịch bản mục 3, kết quả cho thấy B chờ `Lock / transactionid`, bên chặn ở trạng thái `idle in transaction`. Khi đó `query` là câu **cuối cùng** nó chạy, không nhất thiết là câu đã lấy lock.

`pg_cancel_backend(pid)` hủy câu đang chạy; `pg_terminate_backend(pid)` đóng kết nối (cần thiết với phiên idle in transaction). `pg_locks` cho xem chi tiết (`granted = false` là đang chờ); lock dòng được ghi trong tuple nên không liệt kê từng dòng ở đó. Bật `log_lock_waits` để ghi lại lượt chờ lâu.

## 7. Advisory lock

Khóa theo một số do ứng dụng tự đặt ý nghĩa:

```sql
BEGIN;
SELECT pg_try_advisory_xact_lock(hashtext('job:daily-report')) AS lay_duoc;
COMMIT;
```

Kết quả:

```text
 lay_duoc
----------
 t
(1 row)
```

Bản `_xact_` tự nhả khi kết thúc transaction. Bản theo session dễ rò khi đi qua connection pooler ở chế độ transaction. Xem [row, table, advisory lock](../postgres-study-pack/04-concurrency-and-locking/02-row-table-and-advisory-locks.md).

## 8. MySQL InnoDB

- Khóa đặt trên **index record**. Ở Repeatable Read có **gap lock** và **next-key lock** để chặn phantom khi đọc có khóa.
- `WHERE` không có index phù hợp làm quét và khóa rất nhiều record.
- Deadlock được phát hiện ngay, InnoDB chọn rollback transaction nhỏ hơn (theo số dòng đã sửa). Xem bằng `SHOW ENGINE INNODB STATUS`.
- `innodb_lock_wait_timeout` mặc định 50 giây và mặc định chỉ rollback **câu lệnh**, không phải cả transaction.
- Có `FOR UPDATE`, `FOR SHARE`, `NOWAIT`, `SKIP LOCKED` từ 8.0.

## 9. Cách tránh

- ✅ Khóa theo cùng một thứ tự.
- ✅ Transaction ngắn, không chờ người dùng hay API bên ngoài.
- ✅ Index đúng để không đụng nhiều dòng hơn cần (đặc biệt MySQL).
- ✅ Dùng mode lock vừa đủ.
- ✅ Retry khi `40P01`, thao tác idempotent. Deadlock thỉnh thoảng xảy ra là bình thường; xảy ra liên tục là lỗi thiết kế cần sửa.

Đọc thêm: [deadlock và lock wait](../postgres-study-pack/04-concurrency-and-locking/03-deadlocks-and-lock-waits.md), [upsert và race condition](../postgres-study-pack/04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md).

## 10. Câu hỏi phỏng vấn

> [!question]- Deadlock khác lock wait thế nào?
> Lock wait sẽ tự hết khi bên giữ commit. Deadlock là vòng chờ, không tự hết, database phải hủy một bên.

> [!question]- Optimistic và pessimistic lock?
> Pessimistic khóa trước khi sửa. Optimistic không khóa, kiểm tra version lúc ghi và thử lại nếu lệch.

> [!question]- Làm job queue trên SQL thế nào?
> `FOR UPDATE SKIP LOCKED` để các worker lấy job không trùng nhau, có lease và idempotency.

## Tham khảo

- [PostgreSQL: Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [MySQL: InnoDB Locking](https://dev.mysql.com/doc/refman/9.7/en/innodb-locking.html)

---

- Trước đó: [Transaction và isolation](17-transactions-isolation.md)
- Tiếp theo: [Phân trang](19-pagination.md)
