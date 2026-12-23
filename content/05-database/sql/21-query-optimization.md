---
title: "Tối ưu query"
status: done
---

# Tối ưu query

> [!summary] Tóm tắt 30 giây
> - **Đo trước**: tìm query tốn nhiều tổng thời gian, xem plan thật, mới sửa.
> - Thứ tự hay hiệu quả: bớt việc thừa (N+1, cột, dòng) → sửa query → index → mô hình dữ liệu → hạ tầng.
> - Điều kiện phải **sargable**: để cột trần, không bọc hàm.
> - Sau khi sửa phải chứng minh kết quả **không đổi** và nhanh hơn thật.

## Mục lục

- [1. Quy trình](#1-quy-trình)
- [2. Vấn đề N+1](#2-vấn-đề-n1)
- [3. Lấy thừa và lấy thiếu](#3-lấy-thừa-và-lấy-thiếu)
- [4. Điều kiện sargable](#4-điều-kiện-sargable)
- [5. Viết lại query](#5-viết-lại-query)
- [6. Ghi nhanh hơn](#6-ghi-nhanh-hơn)
- [7. Khi query đã tốt mà vẫn chậm](#7-khi-query-đã-tốt-mà-vẫn-chậm)
- [8. Các vấn đề hay gặp](#8-các-vấn-đề-hay-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Quy trình

```mermaid
flowchart LR
    A["Tìm query chậm<br/>pg_stat_statements, APM"] --> B["Tái hiện với dữ liệu<br/>đủ lớn"]
    B --> C["EXPLAIN ANALYZE"]
    C --> D["Một thay đổi"]
    D --> E["Đo lại + so kết quả"]
    E -- "chưa đạt" --> C
```

```sql
-- cần shared_preload_libraries = 'pg_stat_statements' và CREATE EXTENSION pg_stat_statements
SELECT calls, round(total_exec_time) AS total_ms, round(mean_exec_time::numeric, 2) AS mean_ms, rows, query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

Một query 5 ms chạy một triệu lần đáng sửa hơn query 2 giây chạy mỗi ngày một lần. MySQL có slow query log và `performance_schema`.

## 2. Vấn đề N+1

1 query lấy danh sách, rồi **mỗi phần tử** thêm 1 query lấy dữ liệu liên quan.

```ts
// ❌ 1 + N lượt đi về
const orders = await db.query('SELECT * FROM orders LIMIT 100');
for (const o of orders.rows) {
  o.items = (await db.query('SELECT * FROM order_items WHERE order_id = $1', [o.id])).rows;
}
```

```ts
// ✅ 2 lượt
const orders = (await db.query('SELECT * FROM orders ORDER BY id LIMIT 100')).rows;
const items = (await db.query('SELECT * FROM order_items WHERE order_id = ANY($1::int[])',
  [orders.map((o) => o.id)])).rows;
const byOrder = Map.groupBy(items, (i) => i.order_id);
for (const o of orders) o.items = byOrder.get(o.id) ?? [];
```

Hoặc một query gom sẵn:

```sql
SELECT o.id,
       jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty) ORDER BY i.product_id) AS items
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.id IN (101, 103)
GROUP BY o.id
ORDER BY o.id;
```

Kết quả:

```text
 id  |                           items
-----+------------------------------------------------------------
 101 | [{"qty": 1, "product_id": 1}, {"qty": 2, "product_id": 2}]
 103 | [{"qty": 1, "product_id": 2}, {"qty": 1, "product_id": 3}]
(2 rows)
```

Join một-nhiều nhiều nhánh cùng lúc làm số dòng nhân lên (cartesian), khi đó tách query lại tốt hơn. Trong ORM, bật eager loading (`include`, `relations`, `Include`) hoặc DataLoader, và **bật log SQL khi phát triển** để thấy N+1.

## 3. Lấy thừa và lấy thiếu

- **Overfetching**: `SELECT *` kéo cột lớn (`text`, `jsonb`), chặn Index Only Scan, tốn mạng; lấy cả nghìn dòng rồi lọc ở ứng dụng.
- **Underfetching**: lấy không đủ nên phải gọi thêm, dẫn tới N+1.

Để database lọc, gom, sắp xếp; chỉ trả đúng thứ màn hình cần.

## 4. Điều kiện sargable

| ❌ Khó dùng index | ✅ Viết lại |
|---|---|
| `date(created_at) = '2026-05-03'` | `created_at >= '2026-05-03' AND created_at < '2026-05-04'` |
| `price * 1.1 > 1000` | `price > 1000 / 1.1` |
| `lower(email) = $1` | Giữ, thêm index trên `lower(email)` |
| `coalesce(deleted_at, now()) >= now()` | `deleted_at IS NULL OR deleted_at >= now()` |
| `name LIKE '%an%'` | GIN `pg_trgm` hoặc full-text |
| `id::text = '5'` | `id = 5` |

## 5. Viết lại query

| Mẫu chậm | Thay bằng |
|---|---|
| `count(*) > 0` để kiểm tra tồn tại | `EXISTS` |
| `DISTINCT` để chữa join nhân dòng | `EXISTS`, hoặc gom trước khi join |
| Scalar subquery lặp cho nhiều cột | `LATERAL` hoặc join bảng đã gom |
| `NOT IN (subquery)` | `NOT EXISTS` |
| `UNION` khi không thể trùng | `UNION ALL` |
| `ORDER BY random() LIMIT 1` trên bảng lớn | Chọn id ngẫu nhiên, `TABLESAMPLE` |
| `OR` giữa nhiều cột | Kiểm tra plan; thử `UNION` |
| `($1 IS NULL OR col = $1)` cho mọi bộ lọc | Dựng câu theo bộ lọc thực có (vẫn tham số hóa) |

Đừng tối ưu theo truyền thuyết: `count(1)` không nhanh hơn `count(*)`, thứ tự điều kiện trong `WHERE` không quyết định plan.

## 6. Ghi nhanh hơn

- Gom nhiều dòng vào một `INSERT`, hoặc `COPY`.
- Một transaction cho một lô thay vì commit từng dòng.
- Update / delete lớn thì chia lô ([procedure ở bài 14](14-functions-procedures-triggers.md#4-procedure)).
- Bỏ index không dùng.
- Đừng update dòng khi giá trị không đổi: `WHERE col IS DISTINCT FROM $1`.

## 7. Khi query đã tốt mà vẫn chậm

1. Thống kê và vacuum ổn chưa, bảng và index có bloat không.
2. Đang **chờ lock** hay đang chờ connection trong pool.
3. Bộ nhớ, I/O của máy.
4. Cache kết quả, materialized view, read replica.
5. Partition hoặc archive dữ liệu cũ. Partition không tự làm mọi query nhanh.

Đọc thêm: [bloat](../postgres-study-pack/05-maintenance-and-bloat/02-table-bloat-and-index-bloat.md), [khi nào partition](../postgres-study-pack/06-partitioning-and-large-tables/01-when-partitioning-helps-and-when-it-does-not.md), [connection pool](../postgres-study-pack/08-connection-management/03-pool-sizing-queueing-and-backpressure.md).

## 8. Các vấn đề hay gặp

| Triệu chứng | Nghi ngờ | Xem |
|---|---|---|
| API gọi hàng trăm query | N+1 | Log SQL, mục 2 |
| Một query quét cả bảng lớn | Thiếu index, điều kiện không sargable | [Index](15-indexes.md) |
| Nhanh lúc ít người, chậm lúc đông | Lock, pool cạn, thiếu CPU | [Lock](18-locks-deadlocks.md) |
| Thỉnh thoảng lỗi deadlock | Thứ tự khóa | [Lock](18-locks-deadlocks.md#5-deadlock) |
| Kết quả thiếu dòng | `NULL`, inner join thay vì left join | [NULL](04-data-types-null.md), [JOIN](07-joins.md) |
| Dữ liệu lệch nhau | Thiếu transaction, constraint | [Transaction](17-transactions-isolation.md) |
| Chậm dần theo thời gian | Dữ liệu lớn, bloat, thống kê cũ | [Plan](16-execution-plan.md) |
| Lộ dữ liệu qua ô tìm kiếm | SQL injection | [Injection](20-sql-injection.md) |

## 9. Câu hỏi phỏng vấn

> [!question]- API chậm do database, bạn làm gì?
> Đo xem thời gian nằm ở đâu (số query, từng query, chờ pool, chờ lock), lấy `EXPLAIN ANALYZE` với dữ liệu giống thật, sửa một thứ, đo lại.

> [!question]- N+1 là gì và sửa thế nào?
> Một query danh sách kéo theo N query chi tiết. Sửa bằng join, `IN`/`ANY` theo lô, eager loading hoặc DataLoader.

## Tham khảo

- [PostgreSQL: Performance Tips](https://www.postgresql.org/docs/current/performance-tips.html)
- [PostgreSQL: pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)
- [MySQL: Optimization](https://dev.mysql.com/doc/refman/9.7/en/optimization.html)

---

- Trước đó: [SQL injection](20-sql-injection.md)
- Tiếp theo: [PostgreSQL và MySQL](22-postgresql-vs-mysql.md)
