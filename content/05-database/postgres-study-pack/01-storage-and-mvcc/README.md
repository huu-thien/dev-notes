---
title: "01: Storage và MVCC"
status: done
---

# 01: Storage và MVCC

Dữ liệu nằm ở đâu, một `UPDATE` tạo ra gì, ai thấy gì, ai dọn dẹp, và vì sao crash không làm mất dữ liệu đã commit. Planner, index, lock, vacuum, replication đều dựa trên chương này.

## Mục lục chương

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 01 | [Page, tuple, heap](01-pages-tuples-heap.md) | Row nằm ở đâu trên đĩa. TOAST, fillfactor |
| 02 | [MVCC và phiên bản row](02-mvcc-row-versions.md) | `xmin`, `xmax`, HOT update |
| 03 | [Visibility, vacuum, freeze](03-visibility-vacuum-freeze.md) | Ai dọn dead tuple, XID wraparound |
| 04 | [WAL, checkpoint, crash recovery](04-wal-checkpoints-crash-recovery.md) | `COMMIT` đảm bảo điều gì |
| 05 | [Transaction và snapshot](05-transactions-and-snapshots.md) | Vì sao cùng một `SELECT` ra hai kết quả |

## Đọc gì trước

| Mục tiêu | Đọc kỹ | Đọc lướt |
|---|---|---|
| Tối ưu query | 01, 02 | 04 |
| Xử lý đồng thời | 02, 05 | 01 |
| Vận hành | 03, 04 | |

> [!note] Cách kiểm chứng
> Kết quả trong chương lấy từ PostgreSQL 16.15 với extension `pageinspect`, `pgstattuple`, `pg_visibility`. Các extension này cần quyền superuser hoặc role được cấp riêng, chỉ nên dùng để học và chẩn đoán.

---

Trước: [00: Tổng quan](../00-overview/README.md) · Sau: [02: Planner và execution](../02-query-planner-and-execution/README.md)
