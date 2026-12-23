---
title: "Sự cố connection và PgBouncer"
status: done
---

# Sự cố connection và PgBouncer

> [!summary] Tóm tắt 30 giây
> - "Too many connections" và "chờ pool" là hai vấn đề khác nhau ở hai tầng.
> - Tăng pool hiếm khi chữa được: tìm vì sao connection bị giữ lâu.
> - Lỗi lạ sau khi bật transaction pooling thường do **session state**.
> - Giữ PgBouncer ở bản vá mới nhất (1.26.2 ngày 2026-12-15 vá nhiều CVE).

## Mục lục

- [1. Bảng triệu chứng](#1-bảng-triệu-chứng)
- [2. Too many connections](#2-too-many-connections)
- [3. Client chờ trong PgBouncer](#3-client-chờ-trong-pgbouncer)
- [4. Lỗi do transaction pooling](#4-lỗi-do-transaction-pooling)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)

Nền tảng: [vì sao connection đắt](../08-connection-management/01-why-connections-are-expensive-in-postgres.md), [pool sizing](../08-connection-management/03-pool-sizing-queueing-and-backpressure.md).

## 1. Bảng triệu chứng

| Lỗi | Tầng | Nghĩa |
|---|---|---|
| `FATAL: sorry, too many clients already` | PostgreSQL | Hết `max_connections` |
| `remaining connection slots are reserved for ...` | PostgreSQL | Chỉ còn slot dành riêng |
| `query_wait_timeout` | PgBouncer | Chờ server connection quá lâu |
| `no more connections allowed (max_client_conn)` | PgBouncer | Quá nhiều client |
| Timeout lấy connection trong app | Pool của driver | Pool nhỏ hoặc connection bị rò |
| `prepared statement "..." does not exist` / `already exists` | Pooling | Prepared statement qua nhiều server connection |

## 2. Too many connections

```sql
SELECT usename, application_name, client_addr, state, count(*),
       max(now() - state_change) AS oldest
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY 1,2,3,4 ORDER BY count(*) DESC;
```

| Thấy | Nguyên nhân | Xử lý |
|---|---|---|
| Nhiều `idle` từ một app | Pool mỗi instance × số instance quá lớn | Giảm pool, thêm pooler |
| `idle in transaction` | Rò transaction | Timeout, sửa code |
| Nhiều `active` cùng query | Query chậm hoặc chờ lock | [Slow query](01-slow-query-investigation.md), [lock](03-lock-contention.md) |

Phép tính hay bị quên: 20 pod × pool 20 = 400 connection, và khi autoscale còn tăng.

## 3. Client chờ trong PgBouncer

Trên admin console (`psql -p 6432 pgbouncer`):

```text
SHOW POOLS;    -- cl_waiting, maxwait, sv_active, sv_idle
SHOW STATS;    -- avg_wait_time, avg_xact_time, avg_query_time
SHOW CLIENTS;
SHOW SERVERS;
```

Đọc:

- `cl_waiting` > 0 và `maxwait` tăng: thiếu server connection.
- `avg_xact_time` lớn hơn nhiều `avg_query_time`: ứng dụng giữ transaction mở mà không chạy query.
- `sv_idle` nhiều mà client vẫn chờ: xem giới hạn theo database/user.

Công thức nhanh (Little): connection cần ≈ số transaction mỗi giây × thời gian transaction. 500 tps × 20 ms = 10.

## 4. Lỗi do transaction pooling

| Triệu chứng | Nguyên nhân | Sửa |
|---|---|---|
| `SET` lúc được lúc không, lộ sang request khác | Session `SET` | `SET LOCAL`, hoặc `ALTER ROLE ... SET` |
| Advisory lock không nhả | `pg_advisory_lock` theo session | `pg_advisory_xact_lock` |
| `LISTEN` không nhận | Cần session cố định | Kết nối thẳng hoặc session mode |
| Temp table biến mất | Server connection khác | Dùng trong một transaction, `ON COMMIT DROP` |
| Prepared statement lỗi | PgBouncer cũ hoặc `max_prepared_statements = 0`, hoặc `PREPARE` bằng SQL | Nâng cấp (protocol-level từ 1.21, mặc định 200 từ 1.24) |

Chi tiết: [session state và pooling](../08-connection-management/04-prepared-statements-session-state-and-pooling-caveats.md).

## 5. Câu hỏi phỏng vấn

> [!question]- Tăng `max_connections` lên 2000 được không?
> Mỗi connection là một process tốn bộ nhớ, và quá nhiều backend active làm tranh chấp. Dùng pooler, giữ số connection thật nhỏ.

> [!question]- Pool cạn nhưng CPU database 5%?
> Connection đang bị giữ mà không làm việc: transaction bao quanh lời gọi HTTP, chờ lock, hoặc rò connection.

## Tham khảo

- [PgBouncer usage (admin console)](https://www.pgbouncer.org/usage.html)
- [PgBouncer changelog](https://www.pgbouncer.org/changelog.html)

> [!note]
> Các lệnh PgBouncer trong bài viết theo tài liệu, chưa chạy thử vì môi trường kiểm chứng không có PgBouncer.

---

⬅️ Trước: [Sự cố replication lag](05-replication-lag-incidents.md) · ➡️ Sau: [Anti-pattern hay gặp](07-common-postgres-anti-patterns.md)
