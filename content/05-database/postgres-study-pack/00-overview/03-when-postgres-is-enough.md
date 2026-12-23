---
title: "Khi nào PostgreSQL là đủ"
status: done
---

# Khi nào PostgreSQL là đủ

> [!summary] Tóm tắt 30 giây
> - Mỗi hệ thống thêm vào là thêm một điểm lỗi, một bản sao dữ liệu phải đồng bộ và một thứ phải vận hành.
> - PostgreSQL đơn lẻ gánh được OLTP, báo cáo vừa phải, JSONB, search cơ bản, queue nhỏ.
> - Chỉ thêm công cụ khi **đo được** PostgreSQL không đáp ứng.

## Mục lục

- [1. Nguyên tắc](#1-nguyên-tắc)
- [2. Use case và dấu hiệu chạm giới hạn](#2-use-case-và-dấu-hiệu-chạm-giới-hạn)
- [3. Đo trước khi quyết định](#3-đo-trước-khi-quyết-định)
- [4. Ba tình huống](#4-ba-tình-huống)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Nguyên tắc

**Tận dụng trước, mở rộng sau.** Chi phí của Redis hay Kafka không chỉ là tiền máy:

| Chi phí ẩn | Ví dụ |
|---|---|
| Đồng bộ | Cache còn giá cũ sau khi database đã đổi |
| Dual write | Ghi DB thành công nhưng publish event thất bại |
| Vận hành | Thêm backup, giám sát, nâng cấp, on-call |
| Kiến thức | Đội phải hiểu thêm một mô hình lỗi |

## 2. Use case và dấu hiệu chạm giới hạn

| Use case | Vì sao đủ | Dấu hiệu chạm giới hạn |
|---|---|---|
| OLTP (e-commerce, SaaS) | ACID, row lock, MVCC | Vài row "nóng" làm lock xếp hàng dù transaction đã ngắn |
| Báo cáo nội bộ | Aggregate vài triệu row trong vài giây, parallel query, materialized view | Cần dưới giây trên hàng trăm triệu row, chạy liên tục |
| Dữ liệu linh hoạt | JSONB + GIN | Gần như toàn bộ là document lồng sâu, không có quan hệ |
| Full-text search | `tsvector`, GIN, `pg_trgm` cho gõ sai | Cần ranking tinh chỉnh, facet nhiều chiều, nhiều ngôn ngữ |
| Queue nhỏ | `FOR UPDATE SKIP LOCKED` | Hàng chục nghìn message mỗi giây, replay, nhiều consumer group |
| Pub/sub nhẹ | `LISTEN/NOTIFY` | Cần lưu message khi consumer offline (NOTIFY không lưu) |
| Cache kết quả | Bảng tổng hợp, materialized view | Latency dưới mili giây ở tải rất cao, TTL theo từng key |
| Multi-tenant vừa | Index bắt đầu bằng `tenant_id`, Row-Level Security | Một tenant chiếm phần lớn tải (noisy neighbor) |
| Vector search | Extension `pgvector` | Số vector và QPS vượt khả năng một node |

Các ngưỡng phụ thuộc phần cứng và query. Không có con số đúng cho mọi nơi, hãy đo.

## 3. Đo trước khi quyết định

```sql
-- Query nào chiếm nhiều thời gian nhất (cần extension pg_stat_statements,
-- khai báo trong shared_preload_libraries và restart)
SELECT calls, round(total_exec_time) AS total_ms,
       round(mean_exec_time::numeric, 2) AS mean_ms, rows, left(query, 80)
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;

-- Tỷ lệ đọc trúng shared buffers
SELECT sum(blks_hit)::float / nullif(sum(blks_hit) + sum(blks_read), 0) AS hit_ratio
FROM pg_stat_database;

-- Đang dùng bao nhiêu connection
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
```

```mermaid
flowchart TB
    A["Chậm"] --> B{"Query đã có plan hợp lý?"}
    B -- Chưa --> C["Sửa query, index, statistics"]
    B -- Rồi --> D{"Nghẽn ở đâu?"}
    D -- "Connection" --> E["Pooler"]
    D -- "Đọc" --> F["Cache hoặc read replica"]
    D -- "Ghi" --> G["Partition, batch, scale máy"]
    D -- "Tính năng thiếu" --> H["Hệ thống chuyên dụng"]
```

## 4. Ba tình huống

**SaaS quản lý task, 500 công ty.** Vài triệu `tasks`, vài chục triệu `activity_logs`, query luôn lọc theo `tenant_id`. Index `(tenant_id, project_id, status)` là đủ. Partition `activity_logs` theo tháng khi cần retention.

**E-commerce vài chục nghìn đơn mỗi ngày.** Giao dịch cần ACID chặt. Báo cáo doanh thu theo ngày dùng bảng tổng hợp hoặc materialized view. Chưa cần warehouse.

**Log sự kiện vài triệu event mỗi ngày.** Trung bình vài chục insert mỗi giây, đỉnh cao hơn nhiều. Partition theo thời gian, BRIN trên `occurred_at`, `DROP` partition cũ. Vẫn một PostgreSQL.

```sql
CREATE MATERIALIZED VIEW daily_revenue AS
SELECT date_trunc('day', created_at) AS day, sum(total_cents) AS revenue_cents, count(*) AS orders
FROM orders WHERE status IN ('paid','shipped')
GROUP BY 1;

CREATE UNIQUE INDEX ON daily_revenue (day);
REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;  -- người đọc không bị chặn, cần unique index
```

## 5. Lỗi thường gặp

❌ Thêm Redis từ ngày đầu "cho nhanh" khi chưa đo.
✅ Query theo primary key đã có trong buffer thường dưới 1 ms. Đo rồi mới thêm.

❌ Đưa toàn bộ dữ liệu sang Elasticsearch chỉ để tìm theo tên.
✅ Thử `pg_trgm` + GIN trước.

❌ Dựng Kafka cho vài trăm job mỗi phút.
✅ Bảng job + `SKIP LOCKED`, job được tạo **cùng transaction** với dữ liệu nghiệp vụ (không lo dual write).

❌ Gửi `NOTIFY` và coi đó là queue bền vững.
✅ `NOTIFY` chỉ đánh thức consumer đang nghe. Dữ liệu job vẫn phải nằm trong bảng.

## 6. Câu hỏi phỏng vấn

> [!question]- Thiết kế backend SaaS dưới 2000 tenant, có cần Elasticsearch, Kafka, Redis ngay không?
> Chưa. Dữ liệu quan hệ rõ, search theo tiêu đề dùng GIN, job nền dùng bảng + `SKIP LOCKED`. Nêu điều kiện sẽ thay đổi quyết định: latency đo được vượt SLO sau khi đã tối ưu, cần replay event, cần ranking search.

> [!question]- Cách nào publish event chắc chắn khớp với dữ liệu đã commit?
> **Transactional outbox**: ghi event vào bảng outbox trong cùng transaction, một tiến trình (hoặc CDC qua logical decoding) đọc và publish. Consumer phải idempotent vì có thể nhận lặp.

> [!question]- Read replica có giải quyết được tải ghi không?
> Không. Replica phải replay toàn bộ WAL của primary. Nó chỉ chia tải đọc, và đọc có thể trễ.

## Tham khảo

- [Full Text Search](https://www.postgresql.org/docs/current/textsearch.html)
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)
- [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html)
- [REFRESH MATERIALIZED VIEW](https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html)

---

Trước: [Mental model cốt lõi](02-postgres-core-mental-model.md) · Sau: [Khi nào cần trợ giúp](04-when-postgres-needs-help.md)
