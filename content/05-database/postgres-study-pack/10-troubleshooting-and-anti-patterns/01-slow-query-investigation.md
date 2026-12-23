---
title: "Điều tra slow query: từ API chậm tới nguyên nhân"
status: done
---

# Điều tra slow query: từ API chậm tới nguyên nhân

> [!summary] Tóm tắt 30 giây
> - Trước hết xác định thời gian mất ở đâu: ứng dụng, pool, chờ lock, hay execution.
> - Tìm query đáng sửa bằng `pg_stat_statements`: nhìn **tổng** thời gian, không chỉ query chậm nhất.
> - `EXPLAIN (ANALYZE, BUFFERS)` với **đúng tham số**, so ước lượng với thực tế.
> - Sửa xong phải đo lại bằng cùng thước đo.

## Mục lục

- [1. Quy trình](#1-quy-trình)
- [2. Thời gian mất ở đâu](#2-thời-gian-mất-ở-đâu)
- [3. Tìm query](#3-tìm-query)
- [4. Bắt plan thật](#4-bắt-plan-thật)
- [5. Đọc plan](#5-đọc-plan)
- [6. Chọn cách sửa](#6-chọn-cách-sửa)
- [7. Ví dụ điều tra](#7-ví-dụ-điều-tra)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Quy trình

```mermaid
flowchart TD
    A["API chậm"] --> B{"Chậm ở database?"}
    B -->|"không"| X["Xem code, pool, network"]
    B -->|"có"| C{"Đang chờ lock?"}
    C -->|"có"| L["Tìm blocker"]
    C -->|"không"| D["Tìm query trong pg_stat_statements"]
    D --> E["EXPLAIN ANALYZE BUFFERS với tham số thật"]
    E --> F["Một giả thuyết, một thay đổi"]
    F --> G["Đo lại"]
```

## 2. Thời gian mất ở đâu

```sql
SELECT pid, now() - query_start AS running, state, wait_event_type, wait_event,
       pg_blocking_pids(pid) AS blocked_by, left(query, 80) AS query
FROM pg_stat_activity
WHERE state <> 'idle' AND backend_type = 'client backend'
ORDER BY running DESC NULLS LAST;
```

| `wait_event_type` | Nghĩa | Đi đâu |
|---|---|---|
| `NULL` (state `active`) | Đang dùng CPU | Plan |
| `Lock` | Chờ lock | [Lock contention](03-lock-contention.md) |
| `IO` | Đọc/ghi đĩa | Plan, cache, bloat |
| `LWLock` | Tranh chấp nội bộ | Quá nhiều connection, WAL, buffer |
| `Client` | Chờ ứng dụng đọc hoặc gửi | Ứng dụng, network |

Nếu database báo query 5 ms mà API mất 2 s: N+1 query, chờ connection trong pool ([sự cố connection](06-pgbouncer-and-connection-issues.md)), hoặc trả quá nhiều dữ liệu.

## 3. Tìm query

`pg_stat_statements` cần nạp lúc khởi động:

```ini
shared_preload_libraries = 'pg_stat_statements'   # cần restart
```

```sql
CREATE EXTENSION pg_stat_statements;

SELECT calls, round(total_exec_time) AS total_ms, round(mean_exec_time::numeric, 2) AS mean_ms,
       rows, shared_blks_hit, shared_blks_read, temp_blks_written,
       left(query, 100) AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 15;
```

| Sắp theo | Tìm ra |
|---|---|
| `total_exec_time` | Thứ tiêu tốn server nhiều nhất |
| `mean_exec_time` | Thứ làm người dùng đợi |
| `calls` | N+1, query gọi trong vòng lặp |
| `shared_blks_read` | Đọc đĩa nhiều |
| `temp_blks_written` | Sort/hash tràn đĩa |

Bộ đếm cộng dồn: `pg_stat_statements_reset()` rồi đo một khoảng để thấy hiện trạng.

Log: `log_min_duration_statement = 500ms`. Với plan tự động:

```ini
session_preload_libraries = 'auto_explain'
auto_explain.log_min_duration = 500ms
auto_explain.log_analyze = on        # có overhead, bật có cân nhắc
auto_explain.log_buffers = on
```

## 4. Bắt plan thật

```sql
BEGIN;
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT ...;
ROLLBACK;            -- ANALYZE chạy thật, rollback nếu là lệnh ghi
```

- Dùng **tham số của request chậm**, không dùng id bất kỳ. Tenant lớn và tenant nhỏ cho plan khác nhau.
- Query từ ORM thường là prepared statement, sau vài lần có thể chuyển sang **generic plan**. Tái hiện:

```sql
PREPARE q(bigint) AS SELECT * FROM orders WHERE user_id = $1;
SET plan_cache_mode = force_generic_plan;
EXPLAIN EXECUTE q(1);
```

PG16+ có `EXPLAIN (GENERIC_PLAN) SELECT ... WHERE user_id = $1`. PG18 hiển thị `BUFFERS` mặc định khi `ANALYZE`.

## 5. Đọc plan

| Dấu hiệu | Ý nghĩa |
|---|---|
| `rows=` lệch `actual rows` nhiều lần | [Statistics](../05-maintenance-and-bloat/03-statistics-freshness-and-planner-health.md) |
| `Rows Removed by Filter` lớn | Thiếu index, hoặc index không khớp điều kiện |
| `loops=` hàng nghìn | Nested Loop với phía ngoài quá lớn (thời gian node phải **nhân** với loops) |
| `Sort Method: external merge Disk:` | Thiếu `work_mem`, hoặc index cho `ORDER BY` |
| `Buffers: read` lớn | Đọc đĩa |
| `Buffers: hit` khổng lồ so với số dòng trả về | Đọc thừa: bloat, `OFFSET`, index kém chọn lọc |
| `Heap Fetches` cao | Index Only Scan phải về heap, cần vacuum |

Cách đọc đầy đủ: [EXPLAIN](../02-query-planner-and-execution/02-explain-explain-analyze.md).

## 6. Chọn cách sửa

| Nguyên nhân | Sửa |
|---|---|
| Thiếu index | [Thiết kế index](../03-indexing/02-multicolumn-covering-and-order.md), `CREATE INDEX CONCURRENTLY` |
| Index không được dùng | [Bài sau](02-index-not-used.md) |
| Ước lượng sai | `ANALYZE`, extended statistics |
| Đọc quá nhiều dòng rồi bỏ | Viết lại query, keyset, lọc sớm |
| N+1 | Join hoặc `= ANY($1)` một lần |
| Báo cáo nặng trên OLTP | Materialized view, replica, kho phân tích |
| Chỉ một lần sort lớn | `SET LOCAL work_mem` trong transaction đó, không tăng toàn cục |

## 7. Ví dụ điều tra

Triệu chứng: trang "đơn hàng cũ" càng lật sâu càng chậm.

1. `pg_stat_statements`: câu `... ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2` có `shared_blks` cao bất thường so với `rows`.
2. `EXPLAIN (ANALYZE, BUFFERS)` với `OFFSET 100000`:

```text
Limit (actual rows=20)
  Buffers: shared hit=1 read=386
  ->  Index Only Scan using orders_created_id (actual rows=100020)
```

3. Giả thuyết: không phải thiếu index mà là `OFFSET` bắt đọc 100.020 entry.
4. Sửa: [keyset pagination](../09-advanced-sql-patterns/06-pagination-and-counting.md). Đo lại: `rows=20`, `Buffers: shared hit=4`.

## 8. Câu hỏi phỏng vấn

> [!question]- API chậm, bạn làm gì đầu tiên?
> Xác định phần nào chậm bằng trace/APM. Nếu là DB: xem đang chờ gì, lấy query từ `pg_stat_statements`, rồi mới `EXPLAIN`.

> [!question]- Query chạy nhanh trong psql nhưng chậm trong ứng dụng?
> Khác tham số, generic plan của prepared statement, khác kiểu tham số (làm mất index), khác `search_path` hoặc setting, hoặc thời gian nằm ở chờ lock và truyền dữ liệu.

## Tham khảo

- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)
- [auto_explain](https://www.postgresql.org/docs/current/auto-explain.html)
- [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)

---

⬅️ Trước: [Bài thực hành](../09-advanced-sql-patterns/08-practice-jsonb-shop.md) · ➡️ Sau: [Index không được dùng](02-index-not-used.md)
