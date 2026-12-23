---
title: "10. Troubleshooting và Anti-pattern"
status: done
---

# 10. Troubleshooting và Anti-pattern

Điều tra theo bằng chứng: triệu chứng, giả thuyết, số liệu, rồi mới sửa.

## Thứ tự đọc

1. [Điều tra slow query](01-slow-query-investigation.md): playbook nền.
2. [Index không được dùng](02-index-not-used.md).
3. [Lock contention và deadlock](03-lock-contention.md).
4. [Vacuum, bloat, wraparound, đầy đĩa](04-vacuum-bloat-incidents.md).
5. [Replication lag](05-replication-lag-incidents.md).
6. [Connection và PgBouncer](06-pgbouncer-and-connection-issues.md).
7. [Anti-pattern hay gặp](07-common-postgres-anti-patterns.md).

## Chọn bài theo triệu chứng

| Triệu chứng | Bài |
|---|---|
| Một màn hình chậm | 1, 2 |
| Mọi thứ đứng, CPU thấp | 3, 6 |
| Đĩa tăng nhanh | 4 |
| Ghi xong đọc không thấy | 5 |
| `too many clients` | 6 |

⬅️ [09. Advanced SQL Patterns](../09-advanced-sql-patterns/README.md) · ➡️ [11. Learning Aids](../11-learning-aids/README.md)
