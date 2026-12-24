---
title: "00: Tổng quan PostgreSQL"
status: done
---

# 00: Tổng quan PostgreSQL

Chương này dựng mental model chung và định nghĩa **3 schema** mà cả bộ tài liệu dùng lại.

Kiến thức bám theo **PostgreSQL 19** (bản mới nhất, phát hành tháng 11/2026). Kết quả chạy trong bài được lấy từ **PostgreSQL 16.15**. Tính năng mới hơn 16 được ghi rõ "từ bản N".

## Mục lục chương

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 00 | [Cách học bộ tài liệu này](00-how-to-use-this-pack.md) | Đọc gì trước, dựng môi trường thực hành thế nào |
| 01 | [PostgreSQL khác gì](01-what-makes-postgres-different.md) | Kiến trúc, điểm mạnh, giới hạn, phiên bản 17/18/19 |
| 02 | [Mental model cốt lõi](02-postgres-core-mental-model.md) | Một câu SQL đi qua những gì. DDL của 3 schema |
| 03 | [Khi nào PostgreSQL là đủ](03-when-postgres-is-enough.md) | Workload nào không cần thêm hệ thống khác |
| 04 | [Khi nào PostgreSQL cần trợ giúp](04-when-postgres-needs-help.md) | Dấu hiệu quá tải và công cụ bổ trợ |

> [!tip] Nếu chỉ đọc một bài
> Đọc [Mental model cốt lõi](02-postgres-core-mental-model.md). Mọi chương sau tham chiếu lại schema và sơ đồ ở đó.

---

Trước: [Mục lục bộ tài liệu](../README.md) · Sau: [01: Storage và MVCC](../01-storage-and-mvcc/README.md)
