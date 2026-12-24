---
title: "03: Indexing"
status: done
---

# 03: Indexing

Index đúng là index **khớp với query**: đúng toán tử, đúng thứ tự cột, đúng predicate. Index sai thì planner bỏ qua mà bạn vẫn trả phí ghi.

## Mục lục chương

| # | Bài | Trả lời câu hỏi |
|---|---|---|
| 01 | [B-tree](01-btree-basics.md) | Cấu trúc, phục vụ được gì, khi nào Seq Scan đúng hơn |
| 02 | [Composite, covering, thứ tự](02-multicolumn-covering-and-order.md) | Thứ tự cột, `INCLUDE`, `ORDER BY`, keyset pagination |
| 03 | [Partial, expression, operator class](03-partial-expression-and-specialized-indexes.md) | Index trên tập con và biểu thức, `LIKE` |
| 04 | [GIN, GiST, BRIN, Hash](04-gin-gist-brin-hash-when-to-use.md) | Chọn loại index |
| 05 | [Anti-pattern](05-index-anti-patterns.md) | Index thừa, thiếu, không dùng được, tạo an toàn |

Ít thời gian: đọc 02, rồi 05.

---

Trước: [02: Planner và execution](../02-query-planner-and-execution/README.md) · Sau: [04: Concurrency và locking](../04-concurrency-and-locking/README.md)
