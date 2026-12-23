---
title: "Câu hỏi phỏng vấn SQL"
status: done
---

# Câu hỏi phỏng vấn SQL

> [!summary] Cách dùng
> Tự trả lời thành tiếng, rồi mở đáp án. Mỗi nhóm có link về bài chi tiết; cuối mỗi bài còn câu hỏi riêng.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Thiết kế](#2-thiết-kế)
- [3. Truy vấn](#3-truy-vấn)
- [4. Index và hiệu năng](#4-index-và-hiệu-năng)
- [5. Transaction và lock](#5-transaction-và-lock)
- [6. Tình huống](#6-tình-huống)

## 1. Nền tảng

> [!question]- SQL là gì, gồm những nhóm lệnh nào?
> Ngôn ngữ khai báo cho database quan hệ: truy vấn, thay đổi dữ liệu, định nghĩa cấu trúc, phân quyền. DDL, DML, DCL, TCL ([tổng quan](01-overview.md#3-các-nhóm-lệnh)).

> [!question]- DELETE, TRUNCATE, DROP?
> Xóa dòng theo điều kiện; xóa sạch dữ liệu nhanh; xóa cả bảng ([DDL và DML](03-ddl-dml.md#4-delete-và-truncate)).

> [!question]- NULL = NULL trả gì?
> `UNKNOWN`. Dùng `IS NULL` ([NULL](04-data-types-null.md#6-null-và-logic-ba-giá-trị)).

> [!question]- WHERE và HAVING?
> Lọc dòng trước khi gom và lọc nhóm sau khi gom ([aggregate](09-aggregate-group-by-having.md#4-having-và-where)).

> [!question]- Thứ tự xử lý của SELECT?
> FROM/JOIN, WHERE, GROUP BY, HAVING, SELECT, DISTINCT, ORDER BY, LIMIT.

## 2. Thiết kế

> [!question]- Primary key, unique, foreign key?
> Định danh dòng; cấm trùng (cho `NULL`); bắt buộc tham chiếu tồn tại ([constraint](05-constraints.md)).

> [!question]- Chuẩn hóa là gì, khi nào phi chuẩn hóa?
> Ghi mỗi sự thật một chỗ để tránh anomaly; phi chuẩn hóa khi đã đo thấy đọc cần nhanh hơn và có cơ chế đồng bộ ([chuẩn hóa](06-data-modeling-normalization.md)).

> [!question]- View và materialized view?
> View chạy lại query mỗi lần; materialized view lưu kết quả và phải refresh ([view](13-views.md)).

> [!question]- Surrogate key hay natural key?
> Thường surrogate làm primary key, thêm unique trên natural key.

## 3. Truy vấn

> [!question]- Các loại JOIN?
> Inner, left, right, full, cross, self ([JOIN](07-joins.md)).

> [!question]- LEFT JOIN nhưng kết quả như INNER JOIN, vì sao?
> Điều kiện lọc bảng phải nằm ở `WHERE`, hoặc có inner join phía sau.

> [!question]- UNION và UNION ALL?
> Có và không khử trùng ([set operation](08-set-operations.md)).

> [!question]- IN, EXISTS, NOT IN khác nhau?
> `NOT IN` gặp `NULL` cho kết quả rỗng; dùng `NOT EXISTS` ([subquery](10-subqueries.md#4-bẫy-not-in-với-null)).

> [!question]- Lương cao thứ N của mỗi phòng?
> `dense_rank() OVER (PARTITION BY department ORDER BY salary DESC)`, lọc ở query ngoài ([window](12-window-functions.md)).

> [!question]- Khi nào dùng CTE đệ quy?
> Dữ liệu phân cấp hoặc đồ thị: cây danh mục, sơ đồ tổ chức ([CTE](11-cte.md)).

## 4. Index và hiệu năng

> [!question]- Index là gì, có những loại nào?
> Cấu trúc phụ để tìm nhanh: đơn cột, nhiều cột, unique, partial, expression, covering; B-tree, hash, GIN, GiST, BRIN ([index](15-indexes.md)).

> [!question]- Vì sao index làm INSERT, UPDATE, DELETE chậm?
> Mỗi index phải được duy trì, thêm I/O, WAL và công vacuum.

> [!question]- Composite index (a, b, c) phục vụ query nào?
> Tốt nhất khi lọc theo prefix `a`, `a, b`, `a, b, c`.

> [!question]- Đọc EXPLAIN ANALYZE thế nào?
> Từ node trong cùng ra, so rows ước lượng với thực tế, nhân `loops` ([plan](16-execution-plan.md#8-checklist-đọc-plan)).

> [!question]- N+1?
> Một query danh sách kéo theo N query con ([tối ưu](21-query-optimization.md#2-vấn-đề-n1)).

> [!question]- Phân trang bảng 10 triệu dòng?
> Keyset theo `(sort_key, id)` ([phân trang](19-pagination.md)).

## 5. Transaction và lock

> [!question]- ACID?
> Atomicity, Consistency, Isolation, Durability ([transaction](17-transactions-isolation.md#2-acid)).

> [!question]- Các mức isolation và anomaly?
> RU, RC, RR, Serializable; dirty, non-repeatable, phantom, write skew.

> [!question]- Deadlock là gì, tránh thế nào?
> Vòng chờ lock. Khóa theo thứ tự cố định, transaction ngắn, retry ([lock](18-locks-deadlocks.md#5-deadlock)).

> [!question]- SELECT có bị UPDATE chặn không?
> Trong PostgreSQL và InnoDB, `SELECT` thường đọc bản đã commit theo MVCC, không bị chặn. `SELECT ... FOR UPDATE` thì chờ.

## 6. Tình huống

> [!question]- Hai người mua món hàng cuối cùng cùng lúc?
> `UPDATE ... SET stock = stock - 1 WHERE id = ? AND stock > 0`, kiểm tra số dòng bị ảnh hưởng; hoặc `FOR UPDATE`.

> [!question]- Request thanh toán bị gửi lại?
> Lưu idempotency key với unique constraint, `ON CONFLICT DO NOTHING`, trả lại kết quả cũ.

> [!question]- Query hôm qua nhanh, hôm nay chậm?
> So plan: thống kê đổi, dữ liệu tăng, bloat, lock, cache lạnh, tham số khác làm planner chọn khác.

> [!question]- Thêm cột và index vào bảng 100 triệu dòng đang chạy?
> Cột nullable hoặc default hằng, `lock_timeout`, `CREATE INDEX CONCURRENTLY`, backfill theo lô ([DDL an toàn](03-ddl-dml.md#8-đổi-schema-an-toàn)).

> [!question]- Ô tìm kiếm nhận input người dùng, chặn SQL injection?
> Tham số hóa, escape ký tự của `LIKE`, allowlist cho cột sắp xếp ([injection](20-sql-injection.md)).

## Tham khảo

- [PostgreSQL Documentation](https://www.postgresql.org/docs/current/)
- [MySQL Reference Manual](https://dev.mysql.com/doc/refman/9.7/en/)

---

- Trước đó: [Bài tập thực hành](23-exercises.md)
- Đi sâu: [PostgreSQL study pack](../postgres-study-pack/00-overview/00-how-to-use-this-pack.md)
