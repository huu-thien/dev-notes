---
title: "EXPLAIN và EXPLAIN ANALYZE"
status: done
---

# EXPLAIN và EXPLAIN ANALYZE

> [!summary] Tóm tắt 30 giây
> - `EXPLAIN` in plan và **ước lượng**. `EXPLAIN ANALYZE` **chạy thật** và in số đo.
> - `cost` là đơn vị tương đối, **không phải mili giây**.
> - `actual time` và `rows` là **trung bình mỗi loop**. Nhân với `loops`.
> - Tìm node đầu tiên từ dưới lên mà `rows` ước lượng lệch xa thực tế.
> - Thêm `BUFFERS` để biết đọc bao nhiêu page.

## Mục lục

- [1. Các tuỳ chọn](#1-các-tuỳ-chọn)
- [2. Giải phẫu một node](#2-giải-phẫu-một-node)
- [3. Cost được tính thế nào](#3-cost-được-tính-thế-nào)
- [4. BUFFERS](#4-buffers)
- [5. loops](#5-loops)
- [6. Quy trình đọc plan](#6-quy-trình-đọc-plan)
- [7. Bảng tín hiệu](#7-bảng-tín-hiệu)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Các tuỳ chọn

```sql
EXPLAIN (ANALYZE, BUFFERS, SETTINGS) SELECT ...;
```

| Tuỳ chọn | Cho biết | Từ bản |
|---|---|---|
| `ANALYZE` | Chạy thật, số row và thời gian thật | |
| `BUFFERS` | Số page hit, read, dirtied, temp | Từ 18 tự bật kèm `ANALYZE` |
| `VERBOSE` | Cột output, schema, worker | |
| `SETTINGS` | Tham số planner đã đổi khỏi mặc định | 12 |
| `WAL` | Số record và byte WAL | 13 |
| `GENERIC_PLAN` | Plan cho query có `$1` | 16 |
| `MEMORY` | Bộ nhớ planner dùng | 17 |
| `SERIALIZE` | Chi phí chuyển kết quả sang dạng gửi đi | 17 |
| `IO` | Hoạt động asynchronous I/O | 19 |
| `FORMAT JSON` | Cho công cụ đọc | |

`Settings` rất hữu ích khi gửi plan cho người khác:

```text
 Index Scan using orders_pkey on orders  (cost=0.42..8.44 rows=1 width=46)
   Index Cond: (id = 1)
 Settings: max_parallel_workers_per_gather = '0'
```

> [!warning] ANALYZE thực thi cả INSERT, UPDATE, DELETE
> ```sql
> BEGIN;
> EXPLAIN (ANALYZE, TIMING OFF) UPDATE orders SET status = 'paid' WHERE id <= 5;
> ROLLBACK;
> ```
> ```text
>  Update on orders  (cost=0.42..8.51 rows=0 width=0) (actual rows=0 loops=1)
>    ->  Index Scan using orders_pkey on orders  (... rows=5 width=38) (actual rows=5 loops=1)
>          Index Cond: (id <= 5)
> ```
> Rollback hoàn tác dữ liệu nhưng lock vẫn được giữ tới lúc đó, và sequence đã tăng thì không lùi.

## 2. Giải phẫu một node

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE status = 'pending';
```

```text
 Seq Scan on orders  (cost=0.00..4386.00 rows=4000 width=46) (actual time=0.018..23.104 rows=3985 loops=1)
   Filter: (status = 'pending'::text)
   Rows Removed by Filter: 196015
   Buffers: shared hit=1886
 Planning Time: 0.078 ms
 Execution Time: 23.335 ms
```

| Phần | Nghĩa |
|---|---|
| `cost=0.00..4386.00` | Chi phí khởi động .. tổng |
| `rows=4000` | Số row **ước lượng** trả ra |
| `width=46` | Số byte trung bình mỗi row |
| `actual time=0.018..23.104` | ms tới row đầu .. tới row cuối |
| `rows=3985` | Số row thật |
| `loops=1` | Số lần node chạy |
| `Rows Removed by Filter` | Đọc rồi bỏ. Lớn so với `rows` là gợi ý thiếu index |

Phân biệt `Index Cond` và `Filter`: `Index Cond` thu hẹp phần index phải quét, `Filter` kiểm tra **sau** khi đã lấy row.

## 3. Cost được tính thế nào

| Tham số | Mặc định |
|---|---|
| `seq_page_cost` | 1.0 |
| `random_page_cost` | 4.0 |
| `cpu_tuple_cost` | 0.01 |
| `cpu_index_tuple_cost` | 0.005 |
| `cpu_operator_cost` | 0.0025 |

Kiểm chứng với bảng `orders` (`relpages = 1886`, `reltuples = 200000`):

```text
Seq Scan không lọc: 1886 × 1.0 + 200000 × 0.01            = 3886
Có WHERE:           3886 + 200000 × 0.0025 (một phép so)  = 4386
```

Đúng bằng `cost=0.00..3886.00` và `..4386.00` mà `EXPLAIN` in ra.

Trên SSD, nhiều hệ giảm `random_page_cost` về khoảng 1.1 tới 2 để planner bớt ngại index. Đổi xong phải đo lại.

## 4. BUFFERS

| Mục | Nghĩa |
|---|---|
| `shared hit` | Có sẵn trong shared buffers |
| `shared read` | Phải xin từ OS (có thể vẫn nằm trong OS page cache) |
| `shared dirtied`, `written` | Page bị sửa, page phải ghi ra |
| `temp read/written` | Sort hoặc hash tràn ra file tạm |

1 buffer = 8 KB. Số buffer của node cha **bao gồm** node con. So sánh buffer giữa hai phiên bản query ổn định hơn so sánh thời gian, vì thời gian phụ thuộc cache.

```sql
SET track_io_timing = on;  -- cần quyền phù hợp, thêm dòng I/O Timings
```

## 5. loops

```text
->  Index Scan using job2_event_id_idx on job2 j  (cost=0.42..23.89 rows=5 width=6)
                                   (actual time=0.003..0.005 rows=5 loops=50000)
      Buffers: shared hit=400000
```

Nhìn qua thì 0.005 ms, 5 row. Thực tế: 5 × 50 000 = **250 000 row**, khoảng 250 ms, 400 000 lượt truy cập buffer. `Buffers` là tổng, còn `time` và `rows` là trung bình mỗi loop. Từ bản 18, `rows` có phần thập phân để không bị làm tròn về 0.

## 6. Quy trình đọc plan

1. Xem `Execution Time` và `Planning Time`.
2. Đọc cây **từ trong ra ngoài**.
3. Ở mỗi node so `rows` ước lượng với `rows × loops` thật. Lệch từ 10 lần trở lên thì đó là nghi phạm, ưu tiên node **sâu nhất** bắt đầu lệch.
4. Tính thời gian riêng của node = tổng của nó trừ con (nhớ nhân loops). Với parallel, thời gian là song song, không cộng dồn.
5. Tìm `external merge`, `Batches > 1`, `Heap Fetches` lớn, `Rows Removed` lớn.
6. Đổi **một** thứ, đo lại.

```mermaid
flowchart TB
    A["Query chậm"] --> B["EXPLAIN ANALYZE BUFFERS"]
    B --> C{"Ước lượng lệch nhiều?"}
    C -- Có --> D["Statistics: ANALYZE, extended statistics"]
    C -- Không --> E{"Đọc nhiều rồi bỏ?"}
    E -- Có --> F["Index hoặc viết lại điều kiện"]
    E -- Không --> G{"Spill ra đĩa?"}
    G -- Có --> H["work_mem, bớt cột, bớt row"]
    G -- Không --> I["Khối lượng thật sự lớn: phân trang, tổng hợp trước, cache"]
```

## 7. Bảng tín hiệu

| Thấy | Có thể là | Hành động |
|---|---|---|
| `rows=1` nhưng thật 5000 | Statistics cũ | `ANALYZE` |
| `Rows Removed by Filter` rất lớn | Thiếu index, index sai cột | [Chương 03](../03-indexing/README.md) |
| `Sort Method: external merge Disk:` | Thiếu `work_mem` | Index đúng thứ tự, hoặc tăng theo session |
| `Batches: 8` ở Hash | Hash không vừa bộ nhớ | Tương tự |
| `Heap Fetches` lớn ở Index Only Scan | Visibility map cũ | `VACUUM` |
| `lossy=` ở Bitmap Heap Scan | Bitmap vượt `work_mem` | Tăng `work_mem` |
| Planning Time lớn | Quá nhiều bảng, partition, index | Đơn giản hoá, prepared statement |

`EXPLAIN` **không** cho biết thời gian chờ lock là bao nhiêu (nó gộp vào actual time), thời gian mạng, và thời gian ở ứng dụng. Query nhanh trong `EXPLAIN` mà API chậm thì xem [lock](../04-concurrency-and-locking/03-deadlocks-and-lock-waits.md), pool, N+1.

### Bắt plan ở production

```conf
shared_preload_libraries = 'pg_stat_statements,auto_explain'
auto_explain.log_min_duration = '500ms'
auto_explain.log_analyze = off      # bật sẽ tốn thêm chi phí đo cho mọi query
```

## 8. Lỗi thường gặp

❌ So `cost` giữa hai máy hoặc coi `cost` là ms.
✅ Cost chỉ để so các plan của cùng một query.

❌ Thấy `Seq Scan` là thêm index.
✅ Bảng nhỏ hoặc lấy phần lớn row thì `Seq Scan` đúng.

❌ Đo một lần rồi kết luận.
✅ Lần đầu cache lạnh. Chạy vài lần, xem cả `shared read`.

❌ Test trên dữ liệu dev vài trăm row.
✅ Plan phụ thuộc kích thước và phân bố.

## 9. Câu hỏi phỏng vấn

> [!question]- EXPLAIN khác EXPLAIN ANALYZE?
> Cái đầu chỉ lập plan. Cái sau thực thi và đo, nên có side effect với DML.

> [!question]- Plan có Nested Loop, node trong `actual time=0.01 loops=100000`. Đánh giá?
> Tổng khoảng 1 giây ở node đó. Kiểm tra ước lượng số row của node ngoài.

> [!question]- `shared read` cao nghĩa là gì?
> Page không có trong shared buffers. Có thể do working set lớn hơn cache, bảng bloat, hoặc query đọc nhiều hơn cần.

## Tham khảo

- [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [EXPLAIN](https://www.postgresql.org/docs/current/sql-explain.html)
- [Planner cost constants](https://www.postgresql.org/docs/current/runtime-config-query.html)
- [auto_explain](https://www.postgresql.org/docs/current/auto-explain.html)

---

Trước: [Vòng đời query](01-how-postgres-executes-a-query.md) · Sau: [Statistics](03-cardinality-estimation-and-statistics.md)
