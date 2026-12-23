---
title: "Partition pruning, query shape và index"
status: done
---

# Partition pruning, query shape và index

> [!summary] Tóm tắt 30 giây
> - Pruning cần điều kiện **trực tiếp trên partition key**. Bọc key trong hàm hay ép kiểu là mất pruning.
> - Pruning xảy ra ở ba thời điểm: lúc lập plan, lúc khởi tạo executor (`Subplans Removed`), lúc đang chạy (`never executed`).
> - Pruning dựa trên ranh giới partition, **không** dựa trên index. Trong partition còn lại vẫn cần index.
> - Tạo index ở bảng cha để mọi partition (kể cả tương lai) có. Muốn không chặn ghi: `ON ONLY` + `CONCURRENTLY` + `ATTACH`.

## Mục lục

- [1. Pruning hoạt động ra sao](#1-pruning-hoạt-động-ra-sao)
- [2. Query shape tốt và kém](#2-query-shape-tốt-và-kém)
- [3. Ba thời điểm pruning](#3-ba-thời-điểm-pruning)
- [4. Index bên trong partition](#4-index-bên-trong-partition)
- [5. Tạo index không chặn ghi](#5-tạo-index-không-chặn-ghi)
- [6. Cùng key, khác plan](#6-cùng-key-khác-plan)
- [7. ORDER BY và LIMIT](#7-order-by-và-limit)
- [8. Join giữa hai bảng partitioned](#8-join-giữa-hai-bảng-partitioned)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

Ví dụ dùng bảng `events` 12 tháng ở [bài 1](01-when-partitioning-helps-and-when-it-does-not.md#3-dữ-liệu-mẫu-để-chạy-thử), chạy với `SET timezone = 'UTC'` và `SET max_parallel_workers_per_gather = 0` cho plan dễ đọc.

> [!note]
> Nếu bạn đã chạy các ví dụ ghi dữ liệu ở bài 2, dọn trước khi tiếp tục:
> `DELETE FROM events WHERE id >= 9000000 OR event_type = 'dup';` rồi `DROP TABLE IF EXISTS events_default, events_2027_01;`

## 1. Pruning hoạt động ra sao

Mỗi partition có một ràng buộc ngầm suy ra từ `FOR VALUES`. Planner và executor so điều kiện trong `WHERE` với ràng buộc đó, rồi bỏ những partition chắc chắn không có dòng khớp.

```mermaid
flowchart LR
    Q["WHERE ..."] --> M{"Có điều kiện so sánh trực tiếp trên partition key?"}
    M -->|Có| P["Bỏ partition không thể khớp"]
    M -->|Không| N["Phải quét tất cả partition"]
```

Tham số `enable_partition_pruning` (mặc định `on`) bật cơ chế này. `constraint_exclusion` là cơ chế khác, cũ hơn, dùng cho partition kiểu inheritance.

## 2. Query shape tốt và kém

### ✅ So sánh trực tiếp

```sql
EXPLAIN (COSTS OFF)
SELECT count(*) FROM events
WHERE occurred_at >= '2026-02-01' AND occurred_at < '2026-03-01'
  AND event_type = 'payment.failed';
```

```text
 Aggregate
   ->  Seq Scan on events_2026_02 events
         Filter: (...)
```

### ❌ Bọc key trong hàm hoặc ép kiểu

```sql
SELECT count(*) FROM events WHERE date_trunc('month', occurred_at) = '2026-02-01';
SELECT count(*) FROM events WHERE occurred_at::date = '2026-02-15';
```

```text
 Aggregate
   ->  Append
         ->  Seq Scan on events_2026_01 events_1
               Filter: ((occurred_at)::date = '2026-02-15'::date)
         ->  Seq Scan on events_2026_02 events_2
         ... đủ 12 partition
```

Planner không suy ngược được từ kết quả hàm về khoảng của `occurred_at`. ✅ Viết lại thành khoảng nửa mở:

```sql
WHERE occurred_at >= '2026-02-15' AND occurred_at < '2026-02-16'
```

### ❌ OR với điều kiện ngoài key

```sql
SELECT count(*) FROM events WHERE occurred_at >= '2026-12-01' OR event_type = 'critical';
-- Append đủ 12 partition: tháng nào cũng có thể chứa 'critical'
```

`OR` giữa hai điều kiện **cùng** trên key thì vẫn pruning được:

```sql
SELECT count(*) FROM events WHERE occurred_at < '2026-02-01' OR occurred_at >= '2026-12-01';
-- Append chỉ gồm events_2026_01 và events_2026_12
```

### Bảng tra

| Query shape (key là `occurred_at`) | Pruning | Vẫn cần index? | Sai lầm hay gặp |
|---|---|---|---|
| `occurred_at >= X AND occurred_at < Y` | Tốt | Có, cho điều kiện phụ | Nghĩ pruning là đủ |
| `tenant_id = 42 AND occurred_at >= X` | Theo thời gian | Có, `(tenant_id, occurred_at)` | Chỉ có index một cột |
| `tenant_id = 42` | Không | Bắt buộc, ở mọi partition | Tưởng partition tự làm nhanh |
| `date_trunc('day', occurred_at) = current_date` | Không | Index không cứu được pruning | Viết qua hàm |
| `occurred_at >= X` với X rất xa | Một phần | Có | Báo cáo toàn lịch sử vẫn chạm hàng chục partition |

Partition key vì vậy là một phần của **thiết kế API và query**: endpoint mới quên điều kiện thời gian sẽ âm thầm quét mọi partition. Nên có điều kiện thời gian bắt buộc ở tầng repository.

## 3. Ba thời điểm pruning

```mermaid
flowchart TD
    A["Lập plan<br/>giá trị là hằng số"] --> A1["Partition bị loại không xuất hiện trong plan"]
    B["Khởi tạo executor<br/>now(), tham số của prepared statement"] --> B1["Dòng Subplans Removed: N"]
    C["Đang chạy<br/>subquery, tham số từ nested loop"] --> C1["Node ghi never executed"]
```

### 3.1 Lúc khởi tạo executor: now và generic plan

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM events WHERE occurred_at >= now() - interval '7 days';
```

```text
 Aggregate (actual rows=1 loops=1)
   ->  Append (actual rows=42520 loops=1)
         Subplans Removed: 11
         ->  Index Only Scan using events_2026_12_occurred_at_idx on events_2026_12 events_1
               Index Cond: (occurred_at >= (now() - '7 days'::interval))
```

(Chạy ngày 2026-12-22.) `now()` không phải hằng số lúc lập plan, nhưng đã biết khi executor khởi động. Prepared statement dùng generic plan cũng vậy:

```sql
SET plan_cache_mode = force_generic_plan;
PREPARE q(timestamptz) AS
  SELECT count(*) FROM events WHERE occurred_at >= $1 AND occurred_at < $1 + interval '1 day';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE q('2026-02-15');
RESET plan_cache_mode;
```

```text
 Aggregate (actual rows=1 loops=1)
   ->  Append (actual rows=3323 loops=1)
         Subplans Removed: 11
         ->  Index Only Scan using events_2026_02_occurred_at_idx on events_2026_02 events_1
               Index Cond: ((occurred_at >= $1) AND (occurred_at < ($1 + '1 day'::interval)))
```

> [!note]
> Partition bị loại ở bước này không có trong output, nhưng **vẫn bị lock** khi bắt đầu thực thi. Số lock không giảm như khi prune lúc lập plan.

### 3.2 Trong lúc chạy: subquery và nested loop

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM events WHERE occurred_at >= (SELECT timestamptz '2026-11-15');
```

```text
 Aggregate (actual rows=1 loops=1)
   InitPlan 1 (returns $0)
     ->  Result (actual rows=1 loops=1)
   ->  Append (actual rows=143262 loops=1)
         ->  Index Only Scan ... on events_2026_01 events_1 (never executed)
         ... (02 tới 10 cũng never executed)
         ->  Index Only Scan ... on events_2026_11 events_11 (actual rows=53169 loops=1)
         ->  Index Only Scan ... on events_2026_12 events_12 (actual rows=90093 loops=1)
```

Join theo khoảng thời gian cũng prune theo từng dòng phía ngoài:

```sql
CREATE TABLE incident_windows (from_at timestamptz, to_at timestamptz);
INSERT INTO incident_windows VALUES ('2026-03-10 10:00', '2026-03-10 12:00');
ANALYZE incident_windows;

EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM incident_windows w
JOIN events e ON e.occurred_at >= w.from_at AND e.occurred_at < w.to_at;
-- Nested Loop -> Append: chỉ events_2026_03 chạy (277 dòng), 11 node còn lại (never executed)
```

Vì vậy `EXPLAIN` không `ANALYZE` có thể liệt kê nhiều partition hơn số thật sự được đọc. Muốn kết luận, dùng `EXPLAIN ANALYZE` và xem `Subplans Removed`, `loops`, `never executed`.

## 4. Index bên trong partition

Pruning chỉ quyết định **bảng nào** được đọc. Đọc bảng đó thế nào vẫn là chuyện của index.

```sql
CREATE INDEX events_type_time_idx ON events (event_type, occurred_at);
ANALYZE events;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)
SELECT count(*) FROM events WHERE occurred_at >= '2026-12-01' AND event_type = 'payment.failed';
```

```text
 Aggregate (actual rows=1 loops=1)
   Buffers: shared hit=2 read=12
   ->  Index Only Scan using events_2026_12_event_type_occurred_at_idx on events_2026_12 events
         Index Cond: ((event_type = 'payment.failed') AND (occurred_at >= '2026-12-01 00:00:00+00'))
```

Từ 812 buffer (Seq Scan một partition ở bài 1) còn 14 buffer. Pruning và index bổ sung cho nhau.

Index khai báo trên bảng cha (từ PostgreSQL 11) được tạo cho mọi partition hiện có và **tự tạo** cho partition thêm sau:

```sql
CREATE TABLE events_2027_01 PARTITION OF events FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
SELECT indexname FROM pg_indexes WHERE tablename = 'events_2027_01' ORDER BY 1;
```

```text
 events_2027_01_event_type_occurred_at_idx
 events_2027_01_occurred_at_idx
 events_2027_01_pkey
```

Vẫn có thể tạo index riêng cho một partition, ví dụ index nặng chỉ cho phần nóng. Đổi lại bạn phải tự quản lý nó.

## 5. Tạo index không chặn ghi

`CREATE INDEX` thường chặn ghi trên toàn bộ cây partition trong lúc build. Và không dùng được `CONCURRENTLY` trên bảng cha:

```sql
CREATE INDEX CONCURRENTLY ON events (tenant_id);
-- ERROR:  cannot create index on partitioned table "events" concurrently
```

Quy trình ba bước:

```sql
-- 1. Tạo "vỏ" index trên bảng cha, chưa đụng partition nào
CREATE INDEX events_tenant_idx ON ONLY events (tenant_id);
SELECT indisvalid FROM pg_index WHERE indexrelid = 'events_tenant_idx'::regclass;  -- f

-- 2. Build từng partition, không chặn ghi
SELECT format('CREATE INDEX CONCURRENTLY %I ON %s (tenant_id)',
              relid::regclass || '_tenant_idx', relid::regclass)
FROM pg_partition_tree('events') WHERE isleaf \gexec

-- 3. Gắn vào index cha
SELECT format('ALTER INDEX events_tenant_idx ATTACH PARTITION %I', relid::regclass || '_tenant_idx')
FROM pg_partition_tree('events') WHERE isleaf \gexec

SELECT indisvalid FROM pg_index WHERE indexrelid = 'events_tenant_idx'::regclass;  -- t
```

Index cha chỉ `valid` khi **mọi** partition đã gắn. Nếu một lần `CONCURRENTLY` thất bại, nó để lại index `invalid`: `DROP INDEX CONCURRENTLY` rồi tạo lại.

## 6. Cùng key, khác plan

Sau khi có `events_tenant_idx`:

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) SELECT count(*) FROM events WHERE tenant_id = 42;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)
SELECT count(*) FROM events WHERE tenant_id = 42 AND occurred_at >= '2026-12-01';
```

| Query | Plan | Buffers |
|---|---|---|
| Chỉ `tenant_id` | `Append` 13 node, `Index Only Scan` | 52 |
| `tenant_id` và thời gian | 2 partition, `Bitmap Heap Scan` trên `events_2026_12` | 817 |

Query đã pruning lại đọc **nhiều** hơn: index `(tenant_id)` không có `occurred_at` nên phải vào heap để lọc (812 heap block). Index `(tenant_id, occurred_at)` mới đúng cho query thứ hai. Pruning tốt không thay được việc thiết kế [composite index](../03-indexing/02-multicolumn-covering-and-order.md).

Mỗi partition cũng có statistics riêng. Tháng cao điểm và tháng thường có phân bố khác nhau, nên cùng một câu SQL có thể ra plan khác nhau ở các partition khác nhau. Đó là bình thường, miễn là [ước lượng đúng](../02-query-planner-and-execution/03-cardinality-estimation-and-statistics.md).

## 7. ORDER BY và LIMIT

Với range partitioning, planner biết thứ tự các partition nên đọc lần lượt và dừng sớm, không cần sort toàn bộ:

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT id, occurred_at FROM events ORDER BY occurred_at DESC LIMIT 5;
```

```text
 Limit (actual rows=5 loops=1)
   ->  Append (actual rows=5 loops=1)
         ->  Index Scan Backward using events_2027_01_occurred_at_idx on events_2027_01 events_13 (actual rows=0 loops=1)
         ->  Index Scan Backward using events_2026_12_occurred_at_idx on events_2026_12 events_12 (actual rows=5 loops=1)
         ->  Index Scan Backward using events_2026_11_occurred_at_idx on events_2026_11 events_11 (never executed)
         ... (các tháng còn lại never executed)
```

Không có predicate nào, nhưng chỉ hai partition bị đọc. Nếu có default partition, thứ tự này không còn đảm bảo và planner phải dùng `Merge Append`.

## 8. Join giữa hai bảng partitioned

```sql
CREATE TABLE event_payloads (
    event_id    bigint NOT NULL,
    occurred_at timestamptz NOT NULL,
    payload     jsonb NOT NULL,
    PRIMARY KEY (event_id, occurred_at),
    FOREIGN KEY (event_id, occurred_at) REFERENCES events (id, occurred_at)
) PARTITION BY RANGE (occurred_at);

SELECT format('CREATE TABLE event_payloads_%s PARTITION OF event_payloads FOR VALUES FROM (%L) TO (%L)',
              to_char(m, 'YYYY_MM'), m, m + interval '1 month')
FROM generate_series(timestamptz '2026-01-01', '2027-01-01', '1 month') m \gexec

INSERT INTO event_payloads SELECT id, occurred_at, jsonb_build_object('k', id % 10) FROM events;
ANALYZE event_payloads;

EXPLAIN (COSTS OFF)
SELECT count(*) FROM events e
JOIN event_payloads p ON p.event_id = e.id AND p.occurred_at = e.occurred_at
WHERE e.occurred_at >= '2026-11-01' AND e.occurred_at < '2027-01-01';
```

Mặc định `enable_partitionwise_join = off`:

```text
 Aggregate
   ->  Hash Join
         ->  Append            -- event_payloads: đủ 13 partition
         ->  Hash
               ->  Append      -- events: chỉ 2 partition
```

Để ý: điều kiện **khoảng** trên `e.occurred_at` không được chuyển sang `p.occurred_at` dù hai cột bằng nhau trong `ON`. Lặp điều kiện cho cả hai bảng, hoặc bật partitionwise join:

```sql
SET enable_partitionwise_join = on;
```

```text
 Aggregate
   ->  Append
         ->  Hash Join         -- events_2026_11 với event_payloads_2026_11
         ->  Hash Join         -- events_2026_12 với event_payloads_2026_12
```

Partitionwise join chỉ áp dụng khi điều kiện join chứa **toàn bộ** partition key, cùng kiểu dữ liệu, và các partition hai bên tương ứng được với nhau. Nó mặc định tắt vì tốn thêm CPU/RAM lúc lập plan và mỗi join con có thể dùng `work_mem` riêng. Tương tự có `enable_partitionwise_aggregate`. Chi tiết về join ở [join strategies](../02-query-planner-and-execution/04-join-strategies.md).

## 9. Lỗi thường gặp

❌ `WHERE date(created_at) = '...'` trên bảng partition theo `created_at`. → ✅ Khoảng nửa mở trên chính cột.

❌ "Partition rồi không cần index." → ✅ Thiết kế index theo điều kiện phụ, khai báo ở bảng cha.

❌ Kết luận pruning hỏng chỉ từ `EXPLAIN`. → ✅ Dùng `EXPLAIN ANALYZE`.

❌ Join hai bảng partitioned, chỉ lọc thời gian ở một bảng. → ✅ Lọc cả hai, kiểm tra plan.

❌ `CREATE INDEX` thẳng trên bảng cha đang có tải ghi. → ✅ `ON ONLY` + `CONCURRENTLY` + `ATTACH`.

## 10. Câu hỏi phỏng vấn

> [!question]- Đã partition theo created_at, có cần thêm index không?
> Có. Pruning chỉ giảm số partition phải đọc. Trong mỗi partition, left-prefix, selectivity, covering index vẫn áp dụng như bảng thường. Khai báo index ở bảng cha để partition mới tự có.

> [!question]- Pruning có cần index trên partition key không?
> Không. Pruning dựa trên ranh giới khai báo trong `FOR VALUES`. Index trên key chỉ giúp tìm dòng **bên trong** partition, và thường thừa nếu query luôn lấy cả partition.

> [!question]- Ứng dụng dùng prepared statement, pruning có còn hoạt động không?
> Có. Custom plan prune lúc lập plan. Generic plan prune lúc khởi tạo executor, `EXPLAIN` hiện `Subplans Removed`. Khác biệt: generic plan vẫn mang đủ các partition trong plan, nên tốn hơn khi số partition rất lớn.

> [!question]- Vì sao query đã pruning vẫn chậm?
> Kiểm tra: partition còn lại quá lớn và thiếu index, index không khớp điều kiện phụ, statistics của partition cũ, hoặc khoảng lọc rộng nên vẫn chạm nhiều partition.

## Tham khảo

- [Partition Pruning](https://www.postgresql.org/docs/current/ddl-partitioning.html#DDL-PARTITION-PRUNING)
- [Query planning settings](https://www.postgresql.org/docs/current/runtime-config-query.html)
- [CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html)

---

- Trước: [Range, list, hash](02-range-list-hash-partitioning.md)
- Tiếp: [Retention, archival và drop partition](04-retention-archival-and-drop-partition-patterns.md)
