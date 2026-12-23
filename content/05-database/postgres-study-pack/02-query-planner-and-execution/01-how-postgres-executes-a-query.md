---
title: "Vòng đời của một query"
status: done
---

# Vòng đời của một query

> [!summary] Tóm tắt 30 giây
> - SQL đi qua **parse → analyze → rewrite → plan → execute**.
> - Planner chỉ làm việc với metadata và statistics, nó **đoán**.
> - Executor chạy cây plan theo kiểu kéo: node cha xin node con **từng row**.
> - Prepared statement có thể dùng **generic plan**, không nhìn giá trị tham số.

## Mục lục

- [1. Các giai đoạn](#1-các-giai-đoạn)
- [2. Planner: chọn đường đi](#2-planner-chọn-đường-đi)
- [3. Executor: kéo từng row](#3-executor-kéo-từng-row)
- [4. Prepared statement: custom và generic plan](#4-prepared-statement-custom-và-generic-plan)
- [5. Parallel query và JIT](#5-parallel-query-và-jit)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Các giai đoạn

```mermaid
flowchart LR
    SQL["SQL text"] --> P["Parser"]
    P --> A["Analyzer"]
    A --> R["Rewriter"]
    R --> PL["Planner"]
    PL --> E["Executor"]
    E --> C["Client"]
```

| Giai đoạn | Làm gì | Lỗi hay gặp ở đây |
|---|---|---|
| Parser | Kiểm tra cú pháp, tạo parse tree. Chưa đụng catalog | `syntax error at or near` |
| Analyzer | Tra bảng, cột, kiểu, hàm trong catalog | `column "x" does not exist`, `operator does not exist` |
| Rewriter | Thay view bằng query của nó, áp rule và Row-Level Security | |
| Planner | Sinh các cách chạy, ước lượng chi phí, chọn một | |
| Executor | Chạy plan, đọc page, kiểm tra visibility | Deadlock, chia cho 0, `out of shared memory` |

`EXPLAIN` dừng sau planner. `EXPLAIN ANALYZE` chạy cả executor.

Hệ quả: view thường **không** phải cache. Query trên view được mở ra rồi tối ưu như một câu duy nhất. Materialized view thì lưu kết quả thật.

## 2. Planner: chọn đường đi

Với mỗi bảng, planner xét các **access path**:

| Path | Cách đọc |
|---|---|
| Seq Scan | Đọc mọi page |
| Index Scan | Đi index, với mỗi entry nhảy vào heap |
| Index Only Scan | Đi index, chỉ vào heap khi page chưa all-visible |
| Bitmap Index + Heap Scan | Gom `ctid` thành bitmap rồi đọc heap theo thứ tự page |
| Tid Scan | Truy cập thẳng theo `ctid` |

Sau đó nó chọn **thứ tự join** và **thuật toán join**, rồi sort, aggregate, limit. Số thứ tự join tăng theo giai thừa: quá `geqo_threshold` (mặc định 12 bảng) planner chuyển sang tìm kiếm di truyền. `join_collapse_limit` (mặc định 8) giới hạn việc sắp lại các `JOIN` viết tường minh.

```mermaid
flowchart TB
    Q["Query"] --> S["Ước lượng số row từ statistics"]
    S --> C["Tính cost cho từng path"]
    C --> M["Chọn path rẻ nhất, ghép thành join"]
    M --> F["Plan cuối"]
```

PostgreSQL **không có hint** trong core. Muốn đổi plan thì đổi đầu vào: statistics, index, cách viết query, tham số chi phí. Từ bản 19 có module `pg_plan_advice` để cố định hoặc điều hướng quyết định của planner (chưa chạy thử trong bài này).

## 3. Executor: kéo từng row

Plan là một cây. Node gốc xin một row, yêu cầu truyền xuống lá (mô hình **Volcano**).

```mermaid
flowchart BT
  O["Scan orders"] --> N["Nested Loop<br/>trả row ngay khi ghép được"]
  I["Scan order_items<br/>chạy lại mỗi row ngoài"] --> N
  N --> S["Sort<br/>phải đọc hết con mới trả được row đầu"]
  S --> L["Limit"]
```

| Node trả row ngay | Node phải gom hết trước (blocking) |
|---|---|
| Seq Scan, Index Scan, Nested Loop | Sort, Hash (phía build), Hash Aggregate |

Vì vậy `LIMIT 20` rẻ khi đường đi bên dưới không có node blocking, ví dụ index đã đúng thứ tự.

## 4. Prepared statement: custom và generic plan

```sql
PREPARE p1(bigint) AS SELECT count(*) FROM activity_logs WHERE tenant_id = $1;
EXPLAIN EXECUTE p1(7);
EXPLAIN EXECUTE p1(8);
SET plan_cache_mode = force_generic_plan;
EXPLAIN EXECUTE p1(8);
```

```text
-- p1(7): custom plan
 Aggregate  (cost=5860.42..5860.43 rows=1 width=8)
   ->  Index Only Scan using idx_al_tenant on activity_logs  (... rows=250200)
         Index Cond: (tenant_id = '7'::bigint)
-- p1(8): custom plan
   ->  Index Only Scan ... (... rows=5067)
         Index Cond: (tenant_id = '8'::bigint)
-- generic plan
   ->  Index Only Scan ... (... rows=9804)
         Index Cond: (tenant_id = $1)
```

| | Custom plan | Generic plan |
|---|---|---|
| Lập plan | Mỗi lần execute | Một lần, dùng lại |
| Biết giá trị tham số | Có | Không, dùng ước lượng trung bình |
| Hợp với | Dữ liệu lệch | Query đơn giản, chạy rất nhiều |

Mặc định (`plan_cache_mode = auto`): 5 lần đầu dùng custom, sau đó chuyển sang generic nếu chi phí của nó không cao hơn đáng kể so với trung bình custom. Trong plan, thấy `$1` nghĩa là đang dùng generic.

> [!warning] "Chạy psql thì nhanh, từ app thì chậm"
> App thường dùng prepared statement. Với dữ liệu lệch, generic plan có thể tệ cho tenant lớn. Tái hiện bằng `PREPARE` + `EXECUTE`, thử `plan_cache_mode = force_custom_plan`. Từ bản 16 có `EXPLAIN (GENERIC_PLAN)` để xem generic plan của query có `$1`.

PgBouncer transaction mode hỗ trợ prepared statement mức protocol từ bản PgBouncer 1.21. Xem [caveats](../08-connection-management/04-prepared-statements-session-state-and-pooling-caveats.md).

## 5. Parallel query và JIT

**Parallel query**: leader chia việc cho worker, gom lại bằng `Gather`.

```text
 Finalize Aggregate
   ->  Gather
         Workers Planned: 2
         Workers Launched: 2
         ->  Partial Aggregate
               ->  Parallel Seq Scan on order_items (actual ... rows=200000 loops=3)
```

`loops=3` là leader cộng 2 worker, `rows` là trung bình mỗi vòng. Mặc định `max_parallel_workers_per_gather = 2`. `Launched` ít hơn `Planned` nghĩa là hết worker.

**JIT** biên dịch biểu thức thành mã máy, chỉ có ích cho query phân tích nặng. Mặc định bật từ bản 12 tới 18, **tắt từ bản 19** vì ước lượng chi phí để kích hoạt không đáng tin. Trên 16 hoặc 18, nếu query OLTP ngắn tốn hàng trăm ms cho mục `JIT` trong `EXPLAIN ANALYZE`, hãy `SET jit = off`.

## 6. Lỗi thường gặp

❌ Tưởng planner đọc dữ liệu để đếm trước khi chọn plan.
✅ Nó chỉ dùng statistics và kích thước bảng.

❌ Nối chuỗi giá trị vào SQL để "planner thấy giá trị thật".
✅ Vẫn dùng tham số (chống SQL injection). Cần custom plan thì đặt `plan_cache_mode`.

❌ Đặt `enable_seqscan = off` ở production.
✅ Các `enable_*` chỉ để chẩn đoán trong session. Chúng tăng chi phí của path đó chứ không cấm tuyệt đối.

## 7. Câu hỏi phỏng vấn

> [!question]- Điều gì xảy ra từ lúc gửi SELECT tới lúc có kết quả?
> Backend parse, tra catalog, rewrite view, planner chọn plan bằng statistics, executor kéo row qua các node, đọc page qua shared buffers, kiểm tra visibility, gửi row về.

> [!question]- Vì sao cùng một prepared statement lúc nhanh lúc chậm?
> Sau vài lần có thể chuyển sang generic plan không xét giá trị tham số. Dữ liệu lệch thì plan đó hợp với đa số nhưng tệ cho giá trị phổ biến.

## Tham khảo

- [The Path of a Query](https://www.postgresql.org/docs/current/query-path.html)
- [PREPARE](https://www.postgresql.org/docs/current/sql-prepare.html)
- [Parallel Query](https://www.postgresql.org/docs/current/parallel-query.html)
- [JIT](https://www.postgresql.org/docs/current/jit.html)

---

Trước: [Mục lục chương](README.md) · Sau: [EXPLAIN](02-explain-explain-analyze.md)
