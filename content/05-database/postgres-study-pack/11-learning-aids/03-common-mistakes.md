---
title: "Hiểu lầm hay gặp về PostgreSQL"
status: done
---

# Hiểu lầm hay gặp về PostgreSQL

> [!summary] Tóm tắt 30 giây
> Danh sách để tự kiểm tra trước phỏng vấn hoặc review. Bài [anti-pattern](../10-troubleshooting-and-anti-patterns/07-common-postgres-anti-patterns.md) nói về việc **làm** sai, bài này nói về việc **hiểu** sai.

## Mục lục

- [1. Storage và MVCC](#1-storage-và-mvcc)
- [2. Planner và index](#2-planner-và-index)
- [3. Concurrency](#3-concurrency)
- [4. Maintenance và partitioning](#4-maintenance-và-partitioning)
- [5. Replication và connection](#5-replication-và-connection)
- [6. Kiến thức đã cũ](#6-kiến-thức-đã-cũ)

## 1. Storage và MVCC

| Hiểu lầm | Thực tế |
|---|---|
| `UPDATE` sửa tại chỗ | Tạo phiên bản mới |
| `DELETE` giải phóng đĩa ngay | Chỉ đánh dấu, chờ vacuum |
| `VACUUM` làm file nhỏ lại | Chủ yếu để tái sử dụng |
| Reader chặn writer | Đọc thường không chặn ghi và ngược lại, DDL thì có |
| `ROLLBACK` phải hoàn tác từng dòng | Chỉ đánh dấu transaction aborted |

## 2. Planner và index

| Hiểu lầm | Thực tế |
|---|---|
| Seq Scan là xấu | Đúng khi lấy phần lớn bảng |
| Có index là sẽ dùng | Phải khớp toán tử, kiểu, và đáng dùng |
| `cost` là mili giây | Đơn vị tương đối |
| Foreign key tự có index | Không |
| Thêm index không tốn gì | Ghi chậm hơn, có thể mất HOT |
| CTE luôn materialize | Từ PG12 có thể inline |
| Thiếu cột dẫn đầu thì index vô dụng hoàn toàn | Có thể quét toàn index, PG18 có skip scan |

## 3. Concurrency

| Hiểu lầm | Thực tế |
|---|---|
| `READ UNCOMMITTED` cho dirty read | PostgreSQL xử lý như `READ COMMITTED` |
| `REPEATABLE READ` vẫn có phantom | PostgreSQL không có phantom ở mức này, nhưng còn write skew |
| Transaction là đủ chống race | Phụ thuộc isolation và cách khoá |
| `SELECT` không bao giờ bị chặn | Xếp sau DDL đang chờ |
| Row lock nhiều sẽ escalate thành table lock | Không có lock escalation |

## 4. Maintenance và partitioning

| Hiểu lầm | Thực tế |
|---|---|
| Autovacuum gây chậm, nên tắt | Tắt thì chậm hơn và nguy hiểm |
| Vacuum tốt thì statistics tốt | Hai ngưỡng riêng |
| Partition làm mọi query nhanh | Chỉ khi pruning được |
| Unique trên bất kỳ cột nào của bảng partition | Phải chứa partition key |

## 5. Replication và connection

| Hiểu lầm | Thực tế |
|---|---|
| Replica là backup | Lỗi người dùng được sao chép ngay |
| Sync replication thì đọc replica luôn mới | Chỉ với `remote_apply` và đúng standby đó |
| `max_connections` lớn thì chịu tải tốt | Thường ngược lại |
| Pooler làm query nhanh hơn | Giảm chi phí connection, không sửa query |
| Transaction pooling không dùng được prepared statement | Protocol-level dùng được từ PgBouncer 1.21 |

## 6. Kiến thức đã cũ

Hay gặp trong blog và đề phỏng vấn cũ:

| Câu cũ | Hiện tại |
|---|---|
| Dùng `serial` | `GENERATED ... AS IDENTITY` |
| Freeze ghi đè `xmin` thành 2 | Từ 9.4 dùng cờ trong header |
| `ADD COLUMN` có default phải viết lại bảng | Không, với default không volatile (PG11+) |
| Cần `recovery.conf` | Bỏ từ PG12, dùng `recovery.signal`/`standby.signal` |
| Exclusive backup `pg_start_backup` | PG15 đổi thành `pg_backup_start`, chỉ còn non-exclusive |
| Schema `public` ai cũng tạo được bảng | PG15 bỏ quyền `CREATE` mặc định |
| `md5` cho mật khẩu | `scram-sha-256`, `md5` bị deprecated từ PG18 |
| `VACUUM FULL` là cách duy nhất co bảng | PG19 có `REPACK (CONCURRENTLY)` |

## Tham khảo

- [Release notes](https://www.postgresql.org/docs/release/)

---

⬅️ Trước: [Bảng quyết định](02-decision-guide.md) · ➡️ Sau: [Câu hỏi phỏng vấn](04-interview-style-questions.md)
