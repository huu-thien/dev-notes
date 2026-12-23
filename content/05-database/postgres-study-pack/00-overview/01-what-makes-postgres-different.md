---
title: "PostgreSQL khác gì so với một RDBMS bất kỳ"
status: done
---

# PostgreSQL khác gì so với một RDBMS bất kỳ

> [!summary] Tóm tắt 30 giây
> - MVCC của PostgreSQL giữ **mọi phiên bản row ngay trong heap**. Đổi lại phải có vacuum.
> - Mỗi connection là **một process**. Nhiều connection cần pooler.
> - Mạnh ở: tính đúng đắn của transaction, nhiều loại index, JSONB, extension.
> - Không tự scale ghi theo chiều ngang, không thay được search engine, message broker hay warehouse ở quy mô lớn.

## Mục lục

- [1. Khác biệt ở kiến trúc](#1-khác-biệt-ở-kiến-trúc)
- [2. Điểm mạnh, kèm ví dụ chạy được](#2-điểm-mạnh-kèm-ví-dụ-chạy-được)
- [3. Giới hạn](#3-giới-hạn)
- [4. Phiên bản hiện tại: 17, 18, 19 đổi gì](#4-phiên-bản-hiện-tại-17-18-19-đổi-gì)
- [5. Hiểu lầm phổ biến](#5-hiểu-lầm-phổ-biến)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Khác biệt ở kiến trúc

| Khía cạnh | Cách nghĩ "RDBMS nào cũng vậy" | PostgreSQL |
|---|---|---|
| Đồng thời | Có lock là đủ | **MVCC** là lõi: ghi tạo phiên bản mới, đọc không chặn ghi |
| Phiên bản cũ | Nằm ở undo log riêng (MySQL/InnoDB, Oracle) | Nằm **ngay trong bảng**, vacuum dọn sau |
| Cấu trúc bảng | Bảng được sắp theo primary key (clustered index của InnoDB) | **Heap** không thứ tự, mọi index đều là index phụ trỏ vào heap |
| Kết nối | Mỗi connection một thread | Mỗi connection một **process** |
| Mở rộng | Dùng tính năng có sẵn | Extension thêm kiểu dữ liệu, index, hàm |
| DDL | Thường tự commit | Phần lớn DDL **rollback được** trong transaction |

```mermaid
flowchart LR
    subgraph PG["PostgreSQL"]
        H["Heap: v1 (cũ), v2 (mới) nằm cạnh nhau"] --> V["VACUUM dọn v1 sau"]
    end
    subgraph Undo["Kiểu undo log"]
        T["Bảng: chỉ giữ v2"] --> U["Undo log: đủ thông tin dựng lại v1"]
    end
```

Hệ quả của thiết kế heap: `ROLLBACK` gần như tức thời (không phải hoàn tác gì), nhưng bảng update nhiều sẽ tích dead tuple.

> [!note] Bảng so sánh chỉ nói điểm khác chính
> Mỗi hệ có nhiều tuỳ chọn. Khi quyết định chọn database, đọc tài liệu của đúng phiên bản đang cân nhắc.

## 2. Điểm mạnh, kèm ví dụ chạy được

### 2.1 DDL nằm trong transaction

```sql
BEGIN;
ALTER TABLE products ADD COLUMN weight_g int;
ROLLBACK;
-- cột weight_g không tồn tại
```

Nhờ vậy migration nhiều bước hoặc thành công trọn vẹn, hoặc không đổi gì. Ngoại lệ: `CREATE INDEX CONCURRENTLY`, `VACUUM`, `CREATE DATABASE` không chạy được trong transaction block.

### 2.2 Nhiều loại index

| Loại | Dùng cho |
|---|---|
| B-tree | So sánh `=`, `<`, `>`, sort, unique |
| GIN | JSONB, array, full-text |
| GiST | Range, hình học, exclusion constraint |
| SP-GiST | Dữ liệu phân vùng không cân (IP, prefix) |
| BRIN | Bảng rất lớn, giá trị tăng theo vị trí vật lý |
| Hash | Chỉ so sánh `=` |

Chi tiết ở [chương 03](../03-indexing/README.md).

### 2.3 JSONB cùng query với dữ liệu quan hệ

```sql
SELECT e.id, e.occurred_at, p.payload->>'amount' AS amount
FROM events e
JOIN event_payloads p ON p.event_id = e.id
WHERE p.payload @> '{"tags":["vip"]}'   -- dùng được GIN index
  AND e.event_type = 'payment.failed';
```

### 2.4 Queue đơn giản bằng `SKIP LOCKED`

```sql
UPDATE processing_jobs SET status = 'running'
WHERE id = (
  SELECT id FROM processing_jobs
  WHERE status = 'queued'
  ORDER BY id
  FOR UPDATE SKIP LOCKED      -- bỏ qua job worker khác đang giữ
  LIMIT 1
)
RETURNING *;
```

Kết quả trên một bảng thử có 10 job `queued`:

```text
 id | status  | payload
----+---------+---------
  1 | running | p1
```

Hai worker chạy đồng thời sẽ nhận hai job khác nhau, không ai phải chờ ai.

### 2.5 Full-text search có sẵn

```sql
SELECT to_tsvector('english','Fixing the slow queries')
       @@ websearch_to_tsquery('english','slow query') AS match;
--  match
--  t
```

`queries` khớp `query` nhờ stemming.

### 2.6 Extension

`CREATE EXTENSION` thêm năng lực vào database: `pg_stat_statements` (thống kê query), `pg_trgm` (tìm gần đúng), `btree_gin`, `pageinspect` đi kèm bản phân phối. `PostGIS`, `pgvector`, `pg_partman`, `pg_cron` là extension bên ngoài, phải cài thêm và kiểm tra bản tương thích trước khi nâng major version.

## 3. Giới hạn

| Giới hạn | Chi tiết | Hướng xử lý |
|---|---|---|
| Một primary nhận ghi | Replica chỉ đọc | Tách đọc, partition, sharding (ở ứng dụng hoặc Citus) |
| Connection tốn kém | Một process mỗi connection, `max_connections` mặc định 100 | PgBouncer, xem [chương 08](../08-connection-management/README.md) |
| Search nâng cao | Không có BM25 sẵn trong core, facet và xử lý lỗi gõ hạn chế | OpenSearch/Elasticsearch hoặc extension search |
| Không phải message broker | Không có replay theo offset, fan-out tự quản | Kafka, RabbitMQ |
| Lưu theo hàng | Aggregate hàng tỷ row tốn I/O | ClickHouse, BigQuery, hoặc extension columnar |
| Vacuum là việc bắt buộc | Bảng ghi nhiều phải tune autovacuum | [Chương 05](../05-maintenance-and-bloat/README.md) |

## 4. Phiên bản hiện tại: 17, 18, 19 đổi gì

Mỗi major version được hỗ trợ 5 năm. Tại thời điểm viết (12/2026):

| Major | Minor mới nhất | Phát hành | Hết hỗ trợ |
|---|---|---|---|
| 19 | 19.0 | 11/2026 | 11/2031 |
| 18 | 18.7 | 9/2025 | 11/2030 |
| 17 | 17.12 | 9/2024 | 11/2029 |
| 16 | 16.16 | 9/2023 | 11/2028 |
| 15 | 15.20 | 10/2022 | 11/2027 |
| 14 trở xuống | | | **Đã hết hỗ trợ** |

| Bản | Thay đổi đáng nhớ cho backend developer |
|---|---|
| **17** | Vacuum dùng bộ nhớ hiệu quả hơn nhiều (bỏ trần ngầm 1 GB). `IN (...)` trên B-tree nhanh hơn. `MERGE ... RETURNING`. `transaction_timeout`. Bỏ `old_snapshot_threshold`. `pg_stat_checkpointer` tách khỏi `pg_stat_bgwriter` |
| **18** | **Asynchronous I/O** (`io_method`). B-tree **skip scan**. `uuidv7()`. `EXPLAIN ANALYZE` kèm `BUFFERS` mặc định. Generated column mặc định là virtual. `OLD`/`NEW` trong `RETURNING`. Ràng buộc temporal `WITHOUT OVERLAPS`. Data checksum bật mặc định khi `initdb`. MD5 password bị deprecated |
| **19** | `REPACK` (kể cả `CONCURRENTLY`) thay `VACUUM FULL`/`CLUSTER`. `ON CONFLICT DO SELECT`. Autovacuum chạy song song được. Module `pg_plan_advice`. `jit` **tắt** mặc định. `default_toast_compression` là `lz4`. `log_lock_waits` bật mặc định. `max_locks_per_transaction` 64 → 128 |

> [!warning] Nâng cấp major
> Không thể chỉ đổi binary. Dùng `pg_upgrade`, dump/restore hoặc logical replication, và đọc mục "Migration" trong release notes của **mọi** bản bị nhảy qua.

## 5. Hiểu lầm phổ biến

❌ "PostgreSQL và MySQL chỉ khác cú pháp."
✅ Khác ở nơi lưu phiên bản cũ, cách tổ chức bảng, mô hình process và hành vi isolation level mặc định (`READ COMMITTED` so với `REPEATABLE READ` của InnoDB).

❌ "Có JSONB thì khỏi thiết kế bảng."
✅ Field cần ràng buộc, join, thống kê nên là cột. JSONB cho phần thật sự linh hoạt. Planner ước lượng trên JSONB kém hơn nhiều so với cột thường.

❌ "Thêm extension là thành hệ thống chuyên dụng."
✅ Extension mở rộng khả năng, nhưng vẫn dùng chung CPU, I/O và một primary.

❌ "Planner luôn chọn plan tốt nhất."
✅ Planner chọn plan có **chi phí ước lượng** thấp nhất. Ước lượng sai thì plan sai.

## 6. Câu hỏi phỏng vấn

> [!question]- Vì sao chọn PostgreSQL thay MySQL cho hệ thống mới?
> Nêu điều kiện cụ thể: cần DDL rollback được, JSONB và quan hệ trong một query, index chuyên biệt (GIN, GiST, partial, expression), exclusion constraint. Nói thêm khi nào MySQL vẫn hợp lý: đội đã vận hành thành thạo, workload truy cập theo primary key hưởng lợi từ clustered index.

> [!question]- PostgreSQL làm queue, search, cache được không?
> Được ở quy mô nhỏ và vừa: `SKIP LOCKED` cho queue, `tsvector` + GIN cho search. Ở quy mô lớn thì polling gây update liên tục (dead tuple), search thiếu ranking nâng cao. Xem [khi nào cần trợ giúp](04-when-postgres-needs-help.md).

> [!question]- Điểm yếu lớn nhất của MVCC kiểu PostgreSQL?
> Update tạo phiên bản mới trong heap, có thể kéo theo ghi vào mọi index (trừ HOT update). Phải vacuum để dọn, và transaction dài làm vacuum không dọn được.

## Tham khảo

- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)
- [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html)
- [PostgreSQL 17 release notes](https://www.postgresql.org/docs/17/release-17.html)
- [Versioning policy](https://www.postgresql.org/support/versioning/)
- [Concurrency Control](https://www.postgresql.org/docs/current/mvcc.html)

---

Trước: [Cách học](00-how-to-use-this-pack.md) · Sau: [Mental model cốt lõi](02-postgres-core-mental-model.md)
