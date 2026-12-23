---
title: "Sự cố lock contention và deadlock"
status: done
---

# Sự cố lock contention và deadlock

> [!summary] Tóm tắt 30 giây
> - `pg_blocking_pids(pid)` cho biết ai chặn ai. Lần theo tới **gốc** của chuỗi.
> - Lock **đang chờ** cũng chặn người đến sau: một `ALTER TABLE` chờ có thể làm đứng cả bảng.
> - Gỡ: `pg_cancel_backend` trước, `pg_terminate_backend` sau.
> - Phòng: transaction ngắn, `lock_timeout`, thứ tự khoá nhất quán.

## Mục lục

- [1. Triệu chứng](#1-triệu-chứng)
- [2. Tìm chuỗi chặn](#2-tìm-chuỗi-chặn)
- [3. Gỡ sự cố](#3-gỡ-sự-cố)
- [4. Deadlock](#4-deadlock)
- [5. Phòng ngừa](#5-phòng-ngừa)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Triệu chứng

Latency tăng vọt, CPU **thấp**, pool cạn, nhiều session `wait_event_type = 'Lock'`.

## 2. Tìm chuỗi chặn

Tái hiện thật: session A `UPDATE` rồi không commit, B chạy `ALTER TABLE`, C chỉ `SELECT`.

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, wait_event, state,
       left(query, 40) AS query
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
ORDER BY backend_start;
```

```text
 pid  | blocked_by | wait_event_type | wait_event | state  |               query
 7921 | {}         | Timeout         | PgSleep    | active | SELECT pg_sleep(6)
 7925 | {7921}     | Lock            | relation   | active | ALTER TABLE acct ADD COLUMN x int
 7928 | {7925}     | Lock            | relation   | active | SELECT * FROM acct
```

```text
 pid  | relation |        mode         | granted
 7921 | acct     | RowExclusiveLock    | t
 7925 | acct     | AccessExclusiveLock | f
 7928 | acct     | AccessShareLock     | f
```

`SELECT` không xung đột với `UPDATE`, nhưng bị xếp sau `ALTER TABLE`. Gốc là pid 7921.

```mermaid
flowchart RL
    C["C: SELECT"] -->|"chờ"| B["B: ALTER TABLE (đang chờ)"]
    B -->|"chờ"| A["A: transaction chưa commit"]
```

Truy vấn gom về các blocker gốc:

```sql
SELECT a.pid, a.state, now() - a.xact_start AS xact_age, a.application_name, left(a.query, 80)
FROM pg_stat_activity a
WHERE cardinality(pg_blocking_pids(a.pid)) = 0
  AND a.pid IN (SELECT unnest(pg_blocking_pids(pid)) FROM pg_stat_activity);
```

Cột `query` của session `idle in transaction` là câu **cuối cùng** nó chạy, có thể không phải câu lấy lock.

## 3. Gỡ sự cố

```sql
SELECT pg_cancel_backend(7925);      -- huỷ câu đang chạy: nhẹ, an toàn
SELECT pg_terminate_backend(7921);   -- đóng connection, rollback transaction
```

- Gốc đang `idle in transaction` thì `cancel` không có tác dụng, phải `terminate`.
- Gốc là DDL đang chờ (như B): huỷ B là hàng đợi phía sau thông ngay.
- Gốc là autovacuum **thường** thì nó tự nhường cho DDL. Anti-wraparound (`to prevent wraparound`) thì không nhường, hãy để nó chạy.

PostgreSQL 19 bật `log_lock_waits` mặc định và thêm view `pg_stat_lock`.

## 4. Deadlock

Hai transaction khoá hai dòng theo thứ tự ngược nhau:

```text
ERROR:  deadlock detected
DETAIL:  Process 7935 waits for ShareLock on transaction 80040; blocked by process 7937.
         Process 7937 waits for ShareLock on transaction 80039; blocked by process 7935.
CONTEXT:  while updating tuple (0,2) in relation "acct"
```

PostgreSQL phát hiện sau `deadlock_timeout` (1 giây) và huỷ một bên (SQLSTATE `40P01`). Ứng dụng **retry cả transaction**. Sửa gốc: khoá theo thứ tự cố định.

```sql
SELECT id FROM acct WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
```

Chi tiết: [deadlock và lock wait](../04-concurrency-and-locking/03-deadlocks-and-lock-waits.md).

## 5. Phòng ngừa

| Biện pháp | Cấu hình |
|---|---|
| Không chờ lock vô hạn | `lock_timeout` cho ứng dụng và migration |
| Cắt transaction treo | `idle_in_transaction_session_timeout`, `transaction_timeout` (PG17+) |
| Giới hạn thời gian câu lệnh | `statement_timeout` theo role |
| Không gọi API ngoài trong transaction | Thiết kế |
| Điểm nóng một dòng | Chia bộ đếm, gom batch |
| Worker tranh nhau | `FOR UPDATE SKIP LOCKED` |
| Migration | `CONCURRENTLY`, `NOT VALID` rồi `VALIDATE CONSTRAINT` |

## 6. Câu hỏi phỏng vấn

> [!question]- Thêm một cột làm cả site đứng, vì sao?
> `ALTER TABLE` chờ `ACCESS EXCLUSIVE` sau một transaction dài, mọi query mới xếp sau nó. Đặt `lock_timeout` rồi retry.

> [!question]- Xử lý deadlock thế nào?
> Retry ở ứng dụng và khoá theo thứ tự nhất quán. Tăng `deadlock_timeout` không giải quyết gì.

## Tham khảo

- [Explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [pg_locks](https://www.postgresql.org/docs/current/view-pg-locks.html)

---

⬅️ Trước: [Index không được dùng](02-index-not-used.md) · ➡️ Sau: [Sự cố vacuum và bloat](04-vacuum-bloat-incidents.md)
