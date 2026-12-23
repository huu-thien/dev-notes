---
title: "Join strategies: Nested Loop, Hash Join, Merge Join"
status: done
---

# Join strategies: Nested Loop, Hash Join, Merge Join

> [!summary] Tóm tắt 30 giây
> - **Nested Loop**: phía ngoài ít row, phía trong có index.
> - **Hash Join**: hai tập lớn, điều kiện `=`, đủ bộ nhớ.
> - **Merge Join**: hai input đã sắp sẵn theo khoá join.
> - Không có loại "tốt nhất". Chọn sai thường do ước lượng sai.

## Mục lục

- [1. Ba thuật toán](#1-ba-thuật-toán)
- [2. Nested Loop](#2-nested-loop)
- [3. Hash Join](#3-hash-join)
- [4. Merge Join](#4-merge-join)
- [5. Khi ước lượng sai](#5-khi-ước-lượng-sai)
- [6. Kiểu join: semi, anti, outer](#6-kiểu-join-semi-anti-outer)
- [7. Chẩn đoán](#7-chẩn-đoán)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ba thuật toán

```mermaid
flowchart TB
    subgraph NL["Nested Loop"]
      O1["mỗi row ngoài"] --> I1["tìm trong bảng trong"]
    end
    subgraph HJ["Hash Join"]
      O2["build hash từ bên nhỏ"] --> I2["probe bằng bên lớn"]
    end
    subgraph MJ["Merge Join"]
      O3["hai input đã sort"] --> I3["đi song song hai con trỏ"]
    end
```

| | Chi phí xấp xỉ | Điều kiện join | Bộ nhớ | Row đầu tiên |
|---|---|---|---|---|
| Nested Loop | ngoài × mỗi lần tra trong | Bất kỳ | Gần như không | Ngay |
| Hash Join | N + M | Chỉ `=` | `work_mem × hash_mem_multiplier` | Sau khi build xong |
| Merge Join | N + M (cộng sort nếu cần) | `=` (btree) | Ít nếu đã sort | Ngay nếu đã sort |

## 2. Nested Loop

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.id, oi.product_id, oi.quantity
FROM orders o JOIN order_items oi ON oi.order_id = o.id
WHERE o.user_id = 42;
```

```text
 Nested Loop  (cost=5.00..391.18 rows=60 width=20) (actual ... rows=39 loops=1)
   Buffers: shared hit=40 read=58
   ->  Bitmap Heap Scan on orders o  (... rows=20) (actual ... rows=13 loops=1)
         ->  Bitmap Index Scan on idx_orders_user_created
               Index Cond: (user_id = 42)
   ->  Index Scan using idx_order_items_order on order_items oi  (actual ... rows=3 loops=13)
         Index Cond: (order_id = o.id)
```

13 lần tra index, 98 buffer. Hash Join ở đây sẽ phải đọc cả 600 000 `order_items`.

Không có index trên `order_items(order_id)` thì Nested Loop quét lại cả bảng mỗi lần: PostgreSQL không tự tạo index cho foreign key.

**Memoize** (bản 14+) là cache kết quả phía trong theo khoá, hữu ích khi phía ngoài lặp lại giá trị. Xuất hiện dưới dạng node `Memoize` với `Cache Key`, `Hits`, `Misses`.

## 3. Hash Join

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id;
```

Với `work_mem = '1MB'`:

```text
 Hash Join  (actual time=49.730..495.330 rows=600000 loops=1)
   Buffers: shared hit=6528 read=359 written=28, temp read=2397 written=2397
   ->  Seq Scan on order_items oi
   ->  Hash
         Buckets: 65536  Batches: 8  Memory Usage: 1491kB
         ->  Seq Scan on orders o
```

Với `work_mem = '64MB'`:

```text
   ->  Hash
         Buckets: 262144  Batches: 1  Memory Usage: 9861kB
```

`Batches > 1` nghĩa là hash table không vừa bộ nhớ: cả hai phía được chia thành batch và ghi ra file tạm (`temp written`). Bảng tạm nhỏ còn nằm trong OS cache thì thời gian có thể không tệ, nhưng dưới tải thật nó là I/O đĩa.

Hash mem tối đa là `work_mem × hash_mem_multiplier` (mặc định 2.0 từ bản 15).

## 4. Merge Join

```sql
EXPLAIN ANALYZE
SELECT o.id, p.provider, p.status
FROM orders o JOIN payments p ON p.order_id = o.id
ORDER BY o.id;
```

```text
 Merge Join  (cost=0.84..18404.38 rows=220000 width=24) (actual time=0.167..140.155 rows=220000 loops=1)
   Merge Cond: (o.id = p.order_id)
   ->  Index Only Scan using orders_pkey on orders o  (rows=200000)
         Heap Fetches: 92
   ->  Index Scan using idx_payments_order on payments p  (rows=220000)
```

Cả hai index đã đúng thứ tự, output cũng đúng `ORDER BY` nên không cần Sort.

Merge Join không phải lúc nào cũng nhanh. Ép bỏ Hash Join cho query tổng hợp toàn bộ:

```sql
SET enable_hashjoin = off;
EXPLAIN (ANALYZE, TIMING OFF)
SELECT o.status, sum(oi.quantity)
FROM orders o JOIN order_items oi ON oi.order_id = o.id GROUP BY 1;
```

Plan chuyển sang Merge Join đi theo hai index, chạy khoảng **3,6 giây** so với khoảng **0,6 giây** của Hash Join: đọc 600 000 row theo thứ tự index tốn nhiều truy cập ngẫu nhiên hơn hai lượt quét tuần tự.

## 5. Khi ước lượng sai

```sql
-- ev2: 100k row t='ok', ANALYZE, rồi nạp thêm 50k 'payment.failed' chưa ANALYZE
EXPLAIN (ANALYZE, BUFFERS)
SELECT e.id, j.st FROM ev2 e JOIN job2 j ON j.event_id = e.id
WHERE e.t = 'payment.failed';
```

```text
 Nested Loop  (cost=0.72..28.25 rows=4 width=6) (actual time=0.048..370.614 rows=250000 loops=1)
   Buffers: shared hit=400360
   ->  Index Scan using ev2_t_idx on ev2 e  (rows=1) (actual rows=50000 loops=1)
   ->  Index Scan using job2_event_id_idx on job2 j  (actual rows=5 loops=50000)
```

Sau `ANALYZE ev2; ANALYZE job2;`:

```text
 Hash Join  (cost=1928.44..14716.25 rows=249282 width=6) (actual time=284.665..451.832 rows=250000 loops=1)
   Buffers: shared hit=3679
```

Bài học thú vị: lần đo này Nested Loop **không chậm hơn** về thời gian vì mọi page đã nằm trong cache. Nhưng nó truy cập buffer gấp **hơn 100 lần** (400 360 so với 3 679). Khi dữ liệu không còn trong RAM, mỗi truy cập là random I/O và cùng plan đó có thể chậm hàng chục lần. Đừng chỉ nhìn thời gian trên máy đã ấm cache.

## 6. Kiểu join: semi, anti, outer

| Trong plan | Sinh từ |
|---|---|
| `Semi Join` | `EXISTS`, `IN (subquery)` |
| `Anti Join` | `NOT EXISTS`, `LEFT JOIN ... WHERE r.id IS NULL` |
| `Left`, `Right`, `Full` | Outer join (planner có thể đảo phía để build hash từ bên nhỏ) |

`NOT IN (subquery)` không biến thành Anti Join trên bản 18 trở về trước, xem [subquery](06-cte-subquery-lateral.md#3-in-exists-not-in). Bản 19 chuyển được khi biết chắc không có NULL, và cho phép aggregate một phần trước join, Memoize với Anti Join.

## 7. Chẩn đoán

| Thấy | Kiểm tra |
|---|---|
| Nested Loop `loops` hàng trăm nghìn | Ước lượng phía ngoài |
| Nested Loop với `Seq Scan` phía trong | Thiếu index cột join |
| Hash `Batches` lớn | `work_mem`, số row và `width` phía build |
| Sort ngay trước Merge Join tốn nhiều | Index đúng thứ tự, hoặc join khác |

Dùng `enable_nestloop`, `enable_hashjoin`, `enable_mergejoin` = off **trong session** để so plan thay thế và hiểu vì sao planner chọn, không phải để sửa production.

❌ "Nested Loop luôn xấu."
✅ Cho truy vấn OLTP ít row, nó là tốt nhất.

❌ Tăng `work_mem` toàn cục lên 1 GB để hash khỏi spill.
✅ Mỗi node, mỗi connection, mỗi worker có thể dùng ngần đó. Đặt theo session hoặc role cho query báo cáo.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào planner chọn Hash Join thay Nested Loop?
> Phía ngoài lớn đến mức tra index từng row đắt hơn đọc cả bảng kia một lần, và join bằng `=`.

> [!question]- Thứ tự viết bảng trong FROM có quan trọng không?
> Thường không, planner tự sắp. Ngoại lệ: quá `join_collapse_limit`, hoặc outer join ràng buộc thứ tự.

## Tham khảo

- [Planner/Optimizer](https://www.postgresql.org/docs/current/planner-optimizer.html)
- [Controlling the Planner with Explicit JOIN Clauses](https://www.postgresql.org/docs/current/explicit-joins.html)
- [Resource Consumption: memory](https://www.postgresql.org/docs/current/runtime-config-resource.html)

---

Trước: [Statistics](03-cardinality-estimation-and-statistics.md) · Sau: [Sort, hash, materialize](05-sorting-hashing-materialization.md)
