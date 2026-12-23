---
title: "08 — Connection Management"
status: done
---

# 08 — Connection Management

> [!summary] Tóm tắt 30 giây
> - Mỗi connection PostgreSQL là một process. Mở mới thì đắt, mở quá nhiều thì database chậm.
> - Pooling giới hạn số backend thật. PgBouncer transaction pooling tiết kiệm nhất nhưng đổi ngữ nghĩa session.
> - Pool size tính theo năng lực database. Request dư nên chờ ở pool, có timeout.
> - Failover cần timeout theo tầng, retry có jitter và idempotency.
> - Phiên bản tham chiếu: PostgreSQL 19 (minor mới của các nhánh cũ: 18.7, 17.12, 16.16, 15.20, bản 14 đã hết hỗ trợ), PgBouncer 1.26.2.

## Thứ tự đọc

| Bài | Trả lời câu hỏi |
|---|---|
| [01. Vì sao connection đắt](01-why-connections-are-expensive-in-postgres.md) | Một connection tốn gì, vì sao nhiều hơn lại chậm hơn |
| [02. PgBouncer và các chế độ pooling](02-pgbouncer-session-vs-transaction-vs-statement-pooling.md) | Pooling hoạt động ra sao, cài và cấu hình thế nào |
| [03. Pool sizing, queueing, backpressure](03-pool-sizing-queueing-and-backpressure.md) | Pool bao nhiêu, request đang xếp hàng ở đâu |
| [04. Prepared statement và session state](04-prepared-statements-session-state-and-pooling-caveats.md) | Tính năng nào vỡ dưới transaction pooling |
| [05. Failover, timeout, anti-pattern](05-failover-timeouts-and-connection-management-anti-patterns.md) | Đặt timeout và retry thế nào cho an toàn |

```mermaid
flowchart LR
    A["01 Chi phí"] --> B["02 Pooling"]
    B --> C["03 Sizing"]
    B --> D["04 Session state"]
    C --> E["05 Failover và timeout"]
    D --> E
```

Ít thời gian thì đọc bài 01 và 02 trước. Bài 02 là xương sống: cách gán server connection quyết định mọi điều ở bài 03 đến 05.

## Tra nhanh theo triệu chứng

| Triệu chứng | Khả năng | Xem đầu tiên |
|---|---|---|
| `too many clients already` | Churn hoặc thiếu pooling | `pg_stat_activity`, tách `active` và `idle`, [bài 01](01-why-connections-are-expensive-in-postgres.md) |
| Chậm khi tải cao | Quá nhiều backend active | Số `active` so với số core, [bài 01](01-why-connections-are-expensive-in-postgres.md) |
| Timeout mà database có vẻ rảnh | Đang xếp hàng ở pool | `SHOW POOLS`, cột `cl_waiting`, [bài 03](03-pool-sizing-queueing-and-backpressure.md) |
| Chạy đúng khi nối thẳng, lỗi lạ qua PgBouncer | Session state dưới transaction pooling | [Bài 04](04-prepared-statements-session-state-and-pooling-caveats.md) |
| Sau failover lỗi hàng loạt rồi retry dồn dập | Connection cũ và retry storm | [Bài 05](05-failover-timeouts-and-connection-management-anti-patterns.md) |
| Tăng pool vẫn chậm | Database đã bão hoà hoặc query chậm | [Bài 03](03-pool-sizing-queueing-and-backpressure.md) |

## Quan niệm cần bỏ

- ❌ "Cứ tăng `max_connections`". ✅ Trần cao không thêm CPU, có thể làm chậm hơn.
- ❌ "Lắp PgBouncer là xong". ✅ Transaction pooling yêu cầu ứng dụng không dựa vào session.
- ❌ "Pool to thì an toàn". ✅ Pool to che quá tải cho tới khi database sụp.
- ❌ "Failover là việc của hạ tầng". ✅ Ứng dụng phải xử lý connection cũ, retry và kết quả không xác định.

## Tham khảo

- [PostgreSQL: Connections and Authentication](https://www.postgresql.org/docs/current/runtime-config-connection.html)
- [PostgreSQL: Versioning Policy](https://www.postgresql.org/support/versioning/)
- [PgBouncer](https://www.pgbouncer.org/)

---

⬅️ Chương trước: [07 — Replication & HA](../07-replication-and-ha/README.md) · ➡️ Chương sau: [09 — Advanced SQL Patterns](../09-advanced-sql-patterns/README.md)
