---
title: "Partitioning và bảng lớn"
status: done
---

# Partitioning và bảng lớn

> [!summary] Tóm tắt 30 giây
> - Partitioning tách một bảng logic thành nhiều bảng vật lý theo **partition key**.
> - Lợi ích rõ nhất là **vòng đời dữ liệu**: bỏ cả một partition thay vì `DELETE` hàng loạt, vacuum/reindex từng phần.
> - Query chỉ nhanh hơn khi predicate khớp partition key (**partition pruning**). Không khớp thì có thể chậm hơn bảng thường.
> - Nó **không** thay thế index, statistics hay việc viết query đúng.

## Thứ tự đọc

1. [Khi nào partitioning giúp, khi nào không](01-when-partitioning-helps-and-when-it-does-not.md): chẩn đoán trước khi đổi schema, có bảng dữ liệu mẫu để chạy thử.
2. [Range, list, hash](02-range-list-hash-partitioning.md): chọn kiểu và key, default partition, ràng buộc unique.
3. [Partition pruning, query shape và index](03-partition-pruning-query-shape-and-index-strategy.md): phần quan trọng nhất.
4. [Retention, archival và drop partition](04-retention-archival-and-drop-partition-patterns.md): lock, `DETACH CONCURRENTLY`, tự động hóa.
5. [Anti-pattern và chi phí vận hành](05-partitioning-anti-patterns-and-operational-costs.md): quá nhiều partition, migrate bảng đang chạy.

Ít thời gian: đọc bài 1, 3, 5.

## Bản đồ vấn đề

| Vấn đề | Partitioning có giúp không | Nếu không, làm gì trước |
|---|---|---|
| Định kỳ xóa hàng trăm triệu dòng cũ (`events`, `audit_logs`) | Có: detach/drop partition, không sinh dead tuple | |
| Bảng to vì lịch sử, query chỉ cần cửa sổ gần đây | Có, nếu query lọc theo cột thời gian | |
| Muốn vacuum/reindex phần nóng tách khỏi phần lạnh | Có: mỗi partition được maintenance riêng | |
| Planner chọn sai plan | Không | [Statistics](../05-maintenance-and-bloat/03-statistics-freshness-and-planner-health.md), [index](../03-indexing/02-multicolumn-covering-and-order.md) |
| Bloat do update dồn vào ít dòng | Không trực tiếp | [Fillfactor và HOT](../05-maintenance-and-bloat/04-fillfactor-hot-updates-and-write-patterns.md) |
| Query chỉ lọc `user_id`, định partition theo `created_at` | Không: mọi partition bị quét | Index, hoặc chọn key khác |

## Phiên bản và môi trường ví dụ

- Kết quả chạy trong các bài lấy từ **PostgreSQL 16.15**. Số liệu thời gian phụ thuộc máy, hãy nhìn vào hình dạng plan và số buffer.
- Bản major mới nhất là **19**. Tính năng riêng của 17, 18, 19 được ghi rõ "từ bản N" và không nằm trong phần đã chạy.
- PostgreSQL 14 đã hết hỗ trợ từ 2026-11-12.

| Từ bản | Thay đổi đáng nhớ |
|---|---|
| 10 | Declarative partitioning (`PARTITION BY`) |
| 11 | Hash partitioning, default partition, index tạo ở bảng cha, runtime pruning, `UPDATE` chuyển dòng giữa partition |
| 12 | Foreign key trỏ **tới** bảng partitioned, `ATTACH PARTITION` dùng lock nhẹ hơn |
| 14 | `DETACH PARTITION ... CONCURRENTLY` |
| 17 | Identity column và exclusion constraint trên bảng partitioned |
| 18 | Foreign key `NOT VALID` trên bảng partitioned, `VACUUM`/`ANALYZE ONLY`, lập plan với nhiều partition hiệu quả hơn, cấm unlogged partitioned table |
| 19 | `COPY TO` chạy trực tiếp trên bảng partitioned, `max_locks_per_transaction` mặc định 128 |

> [!warning] Không có MERGE / SPLIT PARTITION
> `ALTER TABLE ... MERGE PARTITIONS` và `SPLIT PARTITION` **không có** trong PostgreSQL 19. Tính năng đã được commit trong giai đoạn phát triển rồi bị revert trước khi phát hành. Muốn gộp hay tách partition, bạn tự tạo bảng mới, chuyển dữ liệu, rồi detach/attach.

## Tham khảo

- [PostgreSQL: Table Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html)
- [PostgreSQL: ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)

---

- Trước: [Vận hành maintenance an toàn](../05-maintenance-and-bloat/05-safe-maintenance-operations-and-anti-patterns.md)
- Bắt đầu: [Khi nào partitioning giúp](01-when-partitioning-helps-and-when-it-does-not.md)
