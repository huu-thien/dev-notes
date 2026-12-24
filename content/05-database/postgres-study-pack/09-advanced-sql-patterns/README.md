---
title: "09. Advanced SQL Patterns"
status: done
---

# 09. Advanced SQL Patterns

Áp dụng pattern SQL nâng cao vào schema của pack. SQL cơ bản nằm ở [phần SQL](../../sql/01-overview.md).

## Thứ tự đọc

1. [Join pattern](01-join-patterns.md): semi-join, anti-join, self-join, bẫy `NOT IN` và nhân dòng.
2. [LATERAL, set-returning function, CTE](02-lateral-and-set-returning-patterns.md): top N mỗi nhóm, recursive và writable CTE.
3. [JSON và JSONB](03-jsonb-practical-usage.md): toán tử, hàm, index.
4. [Window function](04-window-functions.md): xếp hạng, frame, gaps and islands.
5. [Upsert, MERGE, dedup, hàng đợi](05-upsert-merge-dedup-patterns.md).
6. [Pagination và đếm](06-pagination-and-counting.md).
7. [Kiểu dữ liệu, mảng, aggregate, function](07-types-arrays-and-aggregates.md).
8. [Bài thực hành: shop với JSONB](08-practice-jsonb-shop.md).

Mới với PostgreSQL thì đọc bài 7 trước. Hay gặp nhất trong code review và phỏng vấn: bài 1, 2, 5, 6.

⬅️ [08. Connection Management](../08-connection-management/README.md) · ➡️ [10. Troubleshooting](../10-troubleshooting-and-anti-patterns/README.md)
