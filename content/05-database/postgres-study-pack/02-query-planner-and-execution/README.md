---
title: "02: Query planner và execution"
status: done
---

# 02: Query planner và execution

PostgreSQL biến một câu SQL thành kế hoạch thực thi thế nào, và vì sao chọn plan này mà không phải plan khác. Đây là chương dùng nhiều nhất khi tối ưu query.

## Mục lục chương

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 01 | [Vòng đời một query](01-how-postgres-executes-a-query.md) | Parse, rewrite, plan, execute. Prepared statement, generic plan |
| 02 | [EXPLAIN và EXPLAIN ANALYZE](02-explain-explain-analyze.md) | Đọc plan |
| 03 | [Ước lượng và statistics](03-cardinality-estimation-and-statistics.md) | Vì sao planner đoán sai số row |
| 04 | [Join strategies](04-join-strategies.md) | Nested Loop, Hash Join, Merge Join |
| 05 | [Sort, hash, materialize](05-sorting-hashing-materialization.md) | `work_mem`, spill ra đĩa |
| 06 | [CTE, subquery, LATERAL](06-cte-subquery-lateral.md) | Viết thế nào thì planner xử lý ra sao |

## Ít thời gian thì đọc

1. [EXPLAIN](02-explain-explain-analyze.md)
2. [Statistics](03-cardinality-estimation-and-statistics.md)
3. [Join](04-join-strategies.md)

> [!note] Dữ liệu dùng trong chương
> Schema ở [mental model](../00-overview/02-postgres-core-mental-model.md#13-ba-schema-chuẩn-dùng-xuyên-suốt-pack): 200 000 `orders`, 600 000 `order_items`, 220 000 `payments`, 500 000 `activity_logs` (một nửa thuộc `tenant_id = 7`). Chạy trên PostgreSQL 16.15, `jit = off`, và tắt parallel (`max_parallel_workers_per_gather = 0`) để plan dễ đọc, trừ chỗ ghi khác.

---

Trước: [01: Storage và MVCC](../01-storage-and-mvcc/README.md) · Sau: [03: Indexing](../03-indexing/README.md)
