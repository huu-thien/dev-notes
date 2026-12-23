---
title: "05. Maintenance và Bloat"
status: done
---

# 05. Maintenance và Bloat

Phần nối tiếp [storage và MVCC](../01-storage-and-mvcc/README.md) và [concurrency và locking](../04-concurrency-and-locking/README.md). Maintenance là hệ quả của **cách ứng dụng ghi dữ liệu**: bảng nào update nhiều, xoá thế nào, transaction dài ở đâu.

## Thứ tự đọc

1. [Autovacuum, VACUUM, ANALYZE, FREEZE](01-autovacuum-vacuum-analyze-freeze.md): nền tảng.
2. [Table bloat và index bloat](02-table-bloat-and-index-bloat.md): đo và phân biệt "to" với "bloat".
3. [Statistics freshness](03-statistics-freshness-and-planner-health.md): khi planner tin số liệu cũ.
4. [Fillfactor và HOT update](04-fillfactor-hot-updates-and-write-patterns.md): giảm write amplification.
5. [Thao tác maintenance an toàn](05-safe-maintenance-operations-and-anti-patterns.md): chạy gì, khoá gì, khi nào không chạy.

Ít thời gian thì đọc bài 1, 5, rồi 2.

## Tra nhanh theo triệu chứng

| Triệu chứng | Nguyên nhân hay gặp | Đọc |
|---|---|---|
| Query chậm dần theo tuần dù dữ liệu không tăng nhiều | Bloat | Bài 2 |
| Đột nhiên đổi sang plan tệ | Statistics cũ | Bài 3 |
| Đĩa lớn hơn nhiều so với dữ liệu | Bloat hoặc free space có chủ đích | Bài 2, 4 |
| Autovacuum chạy mà dead tuple không giảm | xmin horizon bị giữ | Bài 1 |
| Cảnh báo wraparound | Freeze không theo kịp hoặc bị chặn | Bài 1 |
| Index phình nhanh trên bảng update nhiều | Mất HOT | Bài 4 |

⬅️ [04. Concurrency và Locking](../04-concurrency-and-locking/README.md) · ➡️ [06. Partitioning và bảng lớn](../06-partitioning-and-large-tables/README.md)
