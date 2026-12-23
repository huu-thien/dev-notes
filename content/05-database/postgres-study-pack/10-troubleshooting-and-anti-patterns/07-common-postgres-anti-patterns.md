---
title: "Anti-pattern PostgreSQL hay gặp"
status: done
---

# Anti-pattern PostgreSQL hay gặp

> [!summary] Tóm tắt 30 giây
> Phần lớn sự cố đến từ vài thói quen: transaction dài, thiếu index trên foreign key, `OFFSET` sâu, check-then-insert, migration khoá bảng, và maintenance theo phản xạ. Bài này là danh mục tra nhanh, mỗi mục trỏ tới bài giải thích.

## Mục lục

- [1. Schema](#1-schema)
- [2. Query](#2-query)
- [3. Index](#3-index)
- [4. Transaction và concurrency](#4-transaction-và-concurrency)
- [5. Migration](#5-migration)
- [6. Vận hành](#6-vận-hành)
- [7. Truy vấn rà soát](#7-truy-vấn-rà-soát)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Schema

| ❌ | Hậu quả | ✅ |
|---|---|---|
| Tiền bằng `float` | Sai số | `numeric` hoặc số nguyên |
| `timestamp` cho thời điểm | Lệch múi giờ | `timestamptz` |
| `int` cho khoá tăng nhanh | Hết số ở 2,1 tỷ | `bigint` identity |
| UUIDv4 làm khoá chính bảng ghi nhiều | Index phân mảnh, cache kém | `uuidv7()` (PG18) hoặc `bigint` |
| Mọi thứ trong một cột `jsonb` | Không ràng buộc, statistics kém | [Cột cho field ổn định](../09-advanced-sql-patterns/03-jsonb-practical-usage.md) |
| Bỏ foreign key, unique "cho nhanh" | Dữ liệu rác | Ràng buộc trong database |

## 2. Query

| ❌ | ✅ |
|---|---|
| `SELECT *` lấy cả cột TOAST lớn | Chỉ cột cần |
| N+1 từ ORM | Join, hoặc `= ANY($1)` |
| `OFFSET` sâu | [Keyset](../09-advanced-sql-patterns/06-pagination-and-counting.md) |
| `NOT IN (subquery)` | [`NOT EXISTS`](../09-advanced-sql-patterns/01-join-patterns.md#4-bẫy-not-in) |
| Join 1-nhiều rồi `sum` | [Gom trước](../09-advanced-sql-patterns/01-join-patterns.md#5-bẫy-nhân-dòng) |
| `DISTINCT` để che join sai | `EXISTS` |
| `UNION` khi không cần khử trùng | `UNION ALL` |
| `count(*)` để biết có tồn tại | `EXISTS` |
| Nối chuỗi SQL | Tham số hoá ([SQL injection](../../sql/20-sql-injection.md)) |
| `ORDER BY random()` trên bảng lớn | `TABLESAMPLE` hoặc chọn theo khoảng id |

## 3. Index

- ❌ Không index cột foreign key hay join và hay xoá dòng cha.
- ❌ Index mỗi cột một cái, thay vì composite theo query.
- ❌ Giữ index không dùng và index trùng.
- ❌ `CREATE INDEX` không `CONCURRENTLY` trên bảng đang ghi.

Xem [index anti-pattern](../03-indexing/05-index-anti-patterns.md).

## 4. Transaction và concurrency

- ❌ Gọi HTTP, gửi mail trong transaction.
- ❌ [Check-then-insert](../09-advanced-sql-patterns/05-upsert-merge-dedup-patterns.md).
- ❌ Không retry `40001`/`40P01` khi dùng `SERIALIZABLE` hoặc có deadlock.
- ❌ Không đặt `statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`.
- ❌ Giả định `READ COMMITTED` cho cùng kết quả giữa hai câu trong một transaction ([isolation](../04-concurrency-and-locking/01-isolation-levels-and-anomalies.md)).

## 5. Migration

| ❌ | ✅ |
|---|---|
| `ALTER TABLE` không `lock_timeout` | `SET lock_timeout = '2s'` và retry |
| `ADD FOREIGN KEY` / `CHECK` trực tiếp trên bảng lớn | `NOT VALID`, sau đó `VALIDATE CONSTRAINT` |
| `ADD COLUMN ... DEFAULT random()` | Default hằng số không viết lại bảng (PG11+), default volatile thì có |
| Đổi kiểu cột trên bảng lớn | Cột mới, backfill theo lô, đổi tên |
| Backfill một `UPDATE` | Theo lô, mỗi lô một transaction |
| `SET NOT NULL` quét dưới lock mạnh | Thêm `CHECK (c IS NOT NULL) NOT VALID`, validate, rồi `SET NOT NULL` |

## 6. Vận hành

- ❌ Tắt autovacuum. ❌ `VACUUM FULL` định kỳ. ❌ Coi replica là backup. ❌ Backup chưa từng restore thử. ❌ Slot không giám sát. ❌ `fsync = off` hoặc `full_page_writes = off` trên dữ liệu thật. ❌ Không nâng minor version. ❌ Dùng superuser cho ứng dụng.

## 7. Truy vấn rà soát

Foreign key chưa có index bắt đầu bằng cột đó:

```sql
SELECT c.conrelid::regclass, c.conname
FROM pg_constraint c
WHERE c.contype = 'f' AND NOT EXISTS (
  SELECT 1 FROM pg_index i
  WHERE i.indrelid = c.conrelid
    AND (i.indkey::int2[])[0:cardinality(c.conkey)-1] @> c.conkey)
ORDER BY 1::text, 2;
```

Trên schema của pack kết quả gồm `order_items_product_id_fkey`, `payments_order_id_fkey`, `tasks_project_id_fkey` và nhiều cái khác. Không phải cái nào cũng cần index: xét theo query và việc xoá dòng cha.

Index ít dùng:

```sql
SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes WHERE idx_scan = 0
ORDER BY pg_relation_size(indexrelid) DESC;
```

Trước khi xoá: đừng xoá index của primary key/unique, kiểm tra cả trên replica (bộ đếm riêng), và chờ đủ một chu kỳ nghiệp vụ.

## 8. Câu hỏi phỏng vấn

> [!question]- Kể ba lỗi migration gây downtime?
> DDL chờ lock không timeout, tạo index không `CONCURRENTLY`, backfill một transaction khổng lồ.

> [!question]- Vì sao foreign key không index lại nguy hiểm?
> Xoá hoặc đổi khoá dòng cha phải quét cả bảng con và giữ lock lâu.

## Tham khảo

- [PostgreSQL wiki: Don't Do This](https://wiki.postgresql.org/wiki/Don%27t_Do_This)
- [ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)

---

⬅️ Trước: [Sự cố connection](06-pgbouncer-and-connection-issues.md) · ➡️ Sau: [Cheatsheet](../11-learning-aids/01-cheatsheet.md)
