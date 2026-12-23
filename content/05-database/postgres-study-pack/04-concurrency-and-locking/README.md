---
title: "04: Concurrency và locking"
status: done
---

# 04: Concurrency và locking

MVCC để đọc và ghi không chặn nhau. Nhưng ghi chồng lên ghi thì vẫn phải xử lý: isolation level, lock, constraint và retry.

## Mục lục chương

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 01 | [Isolation level và anomaly](01-isolation-levels-and-anomalies.md) | Lost update, write skew, serialization failure |
| 02 | [Row, table và advisory lock](02-row-table-and-advisory-locks.md) | Lock nào chặn lock nào |
| 03 | [Deadlock và lock wait](03-deadlocks-and-lock-waits.md) | Ai đang chặn ai |
| 04 | [Long transaction, idle in transaction](04-long-transactions-and-idle-in-transaction.md) | Vì sao một session bỏ quên làm hại cả hệ thống |
| 05 | [Upsert và pattern an toàn](05-upserts-race-conditions-and-safe-concurrency-patterns.md) | `ON CONFLICT`, `MERGE`, job queue, idempotency |

## Tra nhanh

| Triệu chứng | Đọc |
|---|---|
| Hai request trừ kho, mất một lần trừ | [01](01-isolation-levels-and-anomalies.md), [05](05-upserts-race-conditions-and-safe-concurrency-patterns.md) |
| API treo, CPU database thấp | [03](03-deadlocks-and-lock-waits.md) |
| `deadlock detected` | [03](03-deadlocks-and-lock-waits.md) |
| Bloat tăng dù autovacuum chạy | [04](04-long-transactions-and-idle-in-transaction.md) |
| Bản ghi trùng | [05](05-upserts-race-conditions-and-safe-concurrency-patterns.md) |

> [!note] Cách chạy thí nghiệm
> Mở hai cửa sổ `psql` (session A và B) và gõ lệnh theo đúng thứ tự thời gian. Kết quả trong chương chạy trên PostgreSQL 16.15.

---

Trước: [03: Indexing](../03-indexing/README.md) · Sau: [05: Maintenance và bloat](../05-maintenance-and-bloat/README.md)
