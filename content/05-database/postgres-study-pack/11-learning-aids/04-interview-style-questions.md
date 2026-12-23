---
title: "Câu hỏi phỏng vấn PostgreSQL theo cơ chế"
status: done
---

# Câu hỏi phỏng vấn PostgreSQL theo cơ chế

> [!summary] Tóm tắt 30 giây
> Trả lời tốt gồm: **cơ chế**, **đánh đổi**, **cách kiểm chứng**. Tự trả lời trước khi mở đáp án. Phần SQL tổng quát: [câu hỏi phỏng vấn SQL](../../sql/24-interview-questions.md).

## Mục lục

- [1. MVCC và storage](#1-mvcc-và-storage)
- [2. Planner và index](#2-planner-và-index)
- [3. Concurrency](#3-concurrency)
- [4. Vận hành](#4-vận-hành)
- [5. Tình huống thiết kế](#5-tình-huống-thiết-kế)

## 1. MVCC và storage

> [!question]- MVCC hoạt động thế nào?
> Mỗi phiên bản dòng mang `xmin` (transaction tạo) và `xmax` (transaction xoá). Snapshot quyết định phiên bản nào nhìn thấy. Đánh đổi: đọc không chặn ghi, nhưng cần vacuum. [Bài](../01-storage-and-mvcc/02-mvcc-row-versions.md).

> [!question]- WAL để làm gì, và checkpoint?
> Ghi thay đổi ra log trước, commit chỉ cần flush log. Sau crash thì replay. Checkpoint đẩy dirty page xuống đĩa để giới hạn đoạn phải replay. [Bài](../01-storage-and-mvcc/04-wal-checkpoints-crash-recovery.md).

> [!question]- TOAST là gì?
> Cơ chế nén và đẩy giá trị lớn ra bảng phụ vì một tuple không vượt quá một page. `SELECT *` phải gom lại, nên tốn.

## 2. Planner và index

> [!question]- Đọc một plan, bạn nhìn gì trước?
> Node tốn thời gian nhất (nhớ nhân `loops`), chênh giữa ước lượng và thực tế, `Buffers`, và dòng bị filter bỏ.

> [!question]- Ba thuật toán join và điều kiện?
> Nested Loop: phía ngoài nhỏ, phía trong có index. Hash Join: điều kiện bằng, tập lớn, đủ `work_mem`. Merge Join: hai phía đã sắp xếp. [Bài](../02-query-planner-and-execution/04-join-strategies.md).

> [!question]- Index Only Scan cần gì?
> Mọi cột cần có trong index và page được đánh dấu all-visible. Xem `Heap Fetches`.

> [!question]- Thứ tự cột của composite index chọn thế nào?
> Theo query: cột so sánh bằng trước, rồi cột range hoặc sort. Không phải cứ "chọn lọc nhất đứng đầu".

## 3. Concurrency

> [!question]- Write skew là gì?
> Hai transaction đọc cùng tập, ghi vào dòng khác nhau, cùng phá một bất biến. `REPEATABLE READ` không chặn được, `SERIALIZABLE` phát hiện và trả `40001`, hoặc khoá tường minh.

> [!question]- Hai người mua món hàng cuối?
> `UPDATE products SET stock = stock - 1 WHERE id = $1 AND stock > 0 RETURNING *`, kèm `CHECK (stock >= 0)`. Không đọc rồi ghi ở ứng dụng.

> [!question]- `idle in transaction` hại gì?
> Giữ lock, giữ snapshot làm vacuum không dọn được, chiếm connection.

## 4. Vận hành

> [!question]- Bảng phình nhanh, điều tra thế nào?
> Đo (`pgstattuple`), xem dead tuple và thứ giữ xmin, kiểu ghi, ngưỡng autovacuum. Sửa nguyên nhân rồi mới thu hồi đĩa.

> [!question]- RPO và RTO của thiết kế chỉ có async standby?
> RPO bằng phần WAL chưa tới standby lúc primary chết. RTO gồm thời gian phát hiện, promote, chuyển kết nối, và phải được diễn tập.

> [!question]- Vì sao cần PgBouncer khi driver đã có pool?
> Pool của driver nằm trong từng instance, tổng connection tăng theo số instance. PgBouncer gom toàn bộ lại phía trước database.

> [!question]- Nâng major version với ít downtime?
> Logical replication sang cluster mới rồi chuyển (nhớ DDL và sequence: từ PG19 đồng bộ được sequence). Hoặc `pg_upgrade --link` với downtime ngắn.

## 5. Tình huống thiết kế

> [!question]- Bảng `events` nhận 5.000 dòng mỗi giây, giữ 90 ngày
> - Partition `RANGE (occurred_at)` theo ngày hoặc tuần, tạo trước partition, `DROP` cái hết hạn.
> - Index tối thiểu, BRIN cho thời gian nếu dữ liệu đến theo thứ tự.
> - Ghi theo lô hoặc `COPY`.
> - Theo dõi autovacuum (insert-triggered), WAL, lag.
> - Phân tích nặng đẩy sang kho khác.

> [!question]- SaaS đa tenant, một tenant chiếm 60% dữ liệu
> - `tenant_id` đứng đầu composite index.
> - Statistics target cao hơn cho `tenant_id`, để ý generic plan của prepared statement (`plan_cache_mode`).
> - Cân nhắc list partition hoặc database riêng cho tenant lớn.
> - Row-level security nếu cần cách ly ở database.

> [!question]- Hàng đợi job trên PostgreSQL được không?
> Được ở tải vừa: `SKIP LOCKED`, partial index, commit sớm, job idempotent, dọn dẹp và vacuum. Chuyển sang broker khi cần fan-out, throughput rất cao hoặc lưu stream. [Bài](../09-advanced-sql-patterns/05-upsert-merge-dedup-patterns.md#7-hàng-đợi-với-skip-locked).

## Tham khảo

- [PostgreSQL documentation](https://www.postgresql.org/docs/current/)

---

⬅️ Trước: [Sai lầm hay gặp](03-common-mistakes.md) · 🔝 [README của pack](../README.md)
