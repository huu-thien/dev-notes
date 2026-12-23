---
title: "Deadlock và lock wait"
status: done
---

# Deadlock và lock wait

> [!summary] Tóm tắt 30 giây
> - **Lock wait**: xếp hàng, sẽ xong khi người giữ kết thúc. **Deadlock**: chờ vòng tròn, không bao giờ tự xong.
> - Sau `deadlock_timeout` (1s), PostgreSQL phát hiện vòng và huỷ **một** transaction (`40P01`).
> - Chữa gốc: **khoá theo một thứ tự cố định**.
> - "Query treo" hãy nhìn `wait_event_type` và `pg_blocking_pids` trước khi xem plan.

## Mục lục

- [1. Chờ hay chậm](#1-chờ-hay-chậm)
- [2. Tái hiện deadlock](#2-tái-hiện-deadlock)
- [3. Cách tránh](#3-cách-tránh)
- [4. Ba loại timeout](#4-ba-loại-timeout)
- [5. Ai đang chặn ai](#5-ai-đang-chặn-ai)
- [6. Ghi log và metric](#6-ghi-log-và-metric)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Chờ hay chậm

| | Đang chờ lock | Plan tệ hoặc I/O |
|---|---|---|
| `wait_event_type` | `Lock` | `IO` hoặc NULL |
| CPU database | Thấp | Cao hoặc I/O cao |
| Chạy riêng query đó | Nhanh | Vẫn chậm |

## 2. Tái hiện deadlock

```mermaid
sequenceDiagram
    participant A
    participant DB
    participant B
    A->>DB: UPDATE inv 501
    B->>DB: UPDATE inv 502
    A->>DB: UPDATE inv 502 (chờ B)
    B->>DB: UPDATE inv 501 (chờ A)
    DB-->>B: ERROR 40P01
```

```text
-- session B
UPDATE inv SET stock=stock-1 WHERE id=501;
ERROR:  40P01: deadlock detected
DETAIL:  Process 7558 waits for ShareLock on transaction 79854; blocked by process 7550.
         Process 7550 waits for ShareLock on transaction 79855; blocked by process 7558.
HINT:  See server log for query details.
CONTEXT:  while updating tuple (0,1) in relation "inv"
COMMIT;
ROLLBACK
```

Log server ghi thêm câu lệnh của cả hai process:

```text
	Process 7558: UPDATE inv SET stock=stock-1 WHERE id=501;
	Process 7550: UPDATE inv SET stock=stock-1 WHERE id=502;
```

Session A tiếp tục và commit. Toàn bộ việc của B bị huỷ, kể cả update `502` đã làm trước đó.

## 3. Cách tránh

1. **Thứ tự cố định**, ví dụ luôn theo `id` tăng dần:

```sql
BEGIN;
SELECT id FROM products WHERE id IN (502, 501) ORDER BY id FOR UPDATE;
UPDATE products SET stock = stock - 1 WHERE id IN (501, 502);
COMMIT;
```

`UPDATE ... WHERE id IN (...)` hay `UPDATE ... FROM` **không** bảo đảm thứ tự khoá, nên cần `SELECT ... ORDER BY ... FOR UPDATE` trước.

2. Thống nhất thứ tự **giữa các bảng**: luôn `orders` rồi `payments` rồi `shipments`, ở mọi luồng code.
3. Transaction ngắn.
4. Lấy lock mạnh nhất ngay từ đầu, tránh nâng cấp từ `FOR SHARE` lên `FOR UPDATE` (hai transaction cùng làm là deadlock).
5. Index cho cột foreign key.
6. Batch insert hay upsert nhiều row: sắp theo khoá trước khi gửi.

Vẫn phải **retry** `40P01`, vì deadlock không loại trừ được hoàn toàn. Xem [vòng retry](01-isolation-levels-and-anomalies.md#6-retry).

## 4. Ba loại timeout

| Tham số | Giới hạn | Mặc định | Lỗi |
|---|---|---|---|
| `deadlock_timeout` | Chờ bao lâu thì **kiểm tra** vòng (không huỷ nếu không có vòng) | 1s | `40P01` |
| `lock_timeout` | Chờ **một** lock | 0 (tắt) | `55P03` |
| `statement_timeout` | Cả câu lệnh | 0 | `57014` |

```text
SET statement_timeout='500ms';
SELECT pg_sleep(2);
ERROR:  57014: canceling statement due to statement timeout
```

`lock_timeout` nên nhỏ hơn `statement_timeout`. Đặt theo role hoặc database thay vì toàn server:

```sql
ALTER ROLE api_user SET lock_timeout = '3s';
ALTER ROLE api_user SET statement_timeout = '15s';
```

## 5. Ai đang chặn ai

```sql
SELECT blocked.pid AS blocked_pid, blocked.wait_event_type, blocked.wait_event,
       blocker.pid AS blocker_pid, blocker.application_name, blocker.state,
       left(blocker.query, 45) AS blocker_last_query
FROM pg_stat_activity blocked
CROSS JOIN LATERAL unnest(pg_blocking_pids(blocked.pid)) AS b(pid)
JOIN pg_stat_activity blocker ON blocker.pid = b.pid;
```

```text
 blocked_pid | wait_event_type |  wait_event   | blocker_pid | application_name |        state        |              blocker_last_query
        7788 | Lock            | transactionid |        7780 | api-checkout     | idle in transaction | SELECT stock FROM inv WHERE id=501 FOR UPDATE
```

Đọc: thủ phạm **không đang chạy gì**, nó `idle in transaction`. `query` chỉ là câu **cuối cùng** nó chạy, không nhất thiết là câu đã lấy lock. Đặt `application_name` cho từng service để biết ngay ai.

```sql
SELECT pg_cancel_backend(7780);      -- huỷ câu đang chạy (vô dụng nếu đang idle)
SELECT pg_terminate_backend(7780);   -- đóng session, rollback
```

Nếu có chuỗi chặn, đi ngược tới session đầu chuỗi (không bị ai chặn). `SELECT * FROM pg_locks WHERE NOT granted;` cho thấy lock đang chờ.

## 6. Ghi log và metric

```conf
log_lock_waits = on     # log khi chờ lâu hơn deadlock_timeout
```

Mặc định tắt tới bản 18, **bật từ bản 19**. Bản 19 còn thêm view `pg_stat_lock` thống kê theo loại lock. Số deadlock: `SELECT datname, deadlocks FROM pg_stat_database;`.

## 7. Câu hỏi phỏng vấn

> [!question]- API treo, làm gì đầu tiên?
> Xem `pg_stat_activity` (state, wait_event), `pg_blocking_pids`, tìm đầu chuỗi chặn, terminate nếu cần, rồi sửa nguyên nhân (transaction giữ quá lâu, DDL xếp hàng).

> [!question]- Vì sao `UPDATE` một câu vẫn deadlock?
> Một câu update nhiều row khoá từng row theo thứ tự plan quét. Hai câu quét ngược thứ tự nhau là đủ.

## Tham khảo

- [Deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS)
- [Lock management parameters](https://www.postgresql.org/docs/current/runtime-config-locks.html)
- [Statement behavior timeouts](https://www.postgresql.org/docs/current/runtime-config-client.html)

---

Trước: [Lock](02-row-table-and-advisory-locks.md) · Sau: [Long transaction](04-long-transactions-and-idle-in-transaction.md)
