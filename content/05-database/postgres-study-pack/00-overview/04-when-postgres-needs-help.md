---
title: "Khi nào PostgreSQL cần trợ giúp"
status: done
---

# Khi nào PostgreSQL cần trợ giúp

> [!summary] Tóm tắt 30 giây
> - Thêm công cụ cho **đúng điểm yếu**, PostgreSQL vẫn là nguồn sự thật.
> - Dấu hiệu phải đo được: latency, throughput, tốc độ vacuum, số connection.
> - Khó nhất không phải cài công cụ mới mà là **giữ hai nơi khớp nhau**.

## Mục lục

- [1. Dấu hiệu quá tải](#1-dấu-hiệu-quá-tải)
- [2. Vấn đề và công cụ bổ trợ](#2-vấn-đề-và-công-cụ-bổ-trợ)
- [3. Đồng bộ dữ liệu ra ngoài](#3-đồng-bộ-dữ-liệu-ra-ngoài)
- [4. Ba anti-pattern](#4-ba-anti-pattern)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Dấu hiệu quá tải

| Dấu hiệu | Đo bằng |
|---|---|
| Search đã tối ưu GIN mà vẫn không đạt UX | p95 của endpoint search |
| Insert dồn dập, autovacuum không theo kịp | `n_dead_tup`, `age(relfrozenxid)`, lag replica |
| WAL sinh nhanh hơn backup/replica tiêu thụ | `pg_stat_wal`, `pg_stat_replication` |
| Serverless/nhiều pod làm cạn connection | `pg_stat_activity` so với `max_connections` |
| Xoá dữ liệu cũ bằng `DELETE` gây bloat | Thời gian job dọn, kích thước bảng |
| Dashboard nặng làm chậm checkout | `pg_stat_statements`, CPU, I/O |

## 2. Vấn đề và công cụ bổ trợ

| Vấn đề | Cám dỗ | Giải pháp hợp hơn |
|---|---|---|
| Search phức tạp | "Đã có `tsvector`" | OpenSearch/Elasticsearch, đồng bộ từ PostgreSQL |
| Cache tải cao | "Đọc bảng có index là được" | [Redis](../../redis/01-cache.md) với TTL và invalidation |
| Fan-out, throughput cao | "Bảng job đang chạy ổn" | Kafka, RabbitMQ, SQS |
| Quá nhiều connection | "Tăng `max_connections`" | PgBouncer transaction mode |
| Bảng log khổng lồ | "Disk còn chỗ" | Partition theo thời gian + `DROP`, archive sang object storage |
| Analytics trên tỷ row | "Cũng là SQL" | Read replica cho tải vừa, warehouse cho tải lớn |

```mermaid
flowchart TB
    APP["Application"] --> PB["PgBouncer"]
    PB --> PG["PostgreSQL: nguồn sự thật"]
    PG -- "logical decoding / outbox" --> Q["Message broker"]
    Q --> S["Search engine"]
    Q --> W["Warehouse"]
    APP -- "cache-aside" --> R["Redis"]
    PG -- "streaming replication" --> RR["Read replica"]
```

## 3. Đồng bộ dữ liệu ra ngoài

❌ **Dual write** trong code ứng dụng:

```text
BEGIN; INSERT order; COMMIT;
publish("order.created")      -- process chết ở đây thì event mất
```

✅ **Outbox**: hai lệnh ghi cùng transaction.

```sql
CREATE TABLE outbox (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    topic      TEXT NOT NULL,
    payload    JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

BEGIN;
INSERT INTO orders (user_id, total_cents) VALUES (42, 250000);
INSERT INTO outbox (topic, payload)
VALUES ('order.created', jsonb_build_object('user_id', 42, 'total_cents', 250000));
COMMIT;
```

| Cách đọc outbox | Ưu | Nhược |
|---|---|---|
| Polling + `SKIP LOCKED` rồi `DELETE` | Dễ làm | Tạo dead tuple, có độ trễ polling |
| CDC (Debezium đọc logical replication slot) | Không polling, giữ thứ tự commit | Phải giám sát slot: consumer chết thì WAL tích lại đầy đĩa |

> [!warning] Đừng phân phối theo `id` kiểu "lấy các id lớn hơn lần trước"
> Sequence được cấp lúc insert, không phải lúc commit. Row `id=10` có thể commit **sau** row `id=11`, consumer đọc theo "id > 11" sẽ bỏ sót vĩnh viễn row 10.

Đặt `max_slot_wal_keep_size` để giới hạn WAL mà slot bị bỏ quên có thể giữ. Chi tiết ở [chương 07](../07-replication-and-ha/README.md).

## 4. Ba anti-pattern

### 4.1 Audit log giữ vĩnh viễn

`activity_logs` ghi mọi hành động, không có retention. Sau vài năm: index to, vacuum và backup lâu, cache bị loãng.
✅ Partition theo tháng, giữ N tháng, detach và archive phần cũ. Xem [retention](../06-partitioning-and-large-tables/04-retention-archival-and-drop-partition-patterns.md).

### 4.2 Bảng job bị ép làm message broker

Hàng chục loại job, nhiều consumer đọc cùng event theo tốc độ khác nhau. Polling liên tục, bảng bloat vì đổi `status`.
✅ Fan-out đưa sang broker. PostgreSQL giữ job cần transaction chặt với dữ liệu nghiệp vụ.

### 4.3 Dashboard real-time trên database giao dịch

Aggregate toàn bộ lịch sử mỗi vài giây, tranh CPU và buffer với checkout.
✅ Tính tăng dần vào bảng tổng hợp, chuyển đọc nặng sang replica, hoặc warehouse.

> [!note] Query dài trên replica
> Query dài trên hot standby có thể bị huỷ vì xung đột với replay, hoặc (khi bật `hot_standby_feedback`) giữ dead tuple trên primary. Xem [chương 07](../07-replication-and-ha/03-read-replicas-consistency-and-routing.md).

## 5. Lỗi thường gặp

❌ Để hệ thống phụ dần thành nguồn sự thật thứ hai.
✅ Ghi rõ dữ liệu nào thuộc nơi nào, có cách **dựng lại** search index và cache từ PostgreSQL.

❌ Trì hoãn nhiều tháng "tối ưu thêm chút nữa" dù đã chạm trần.
✅ Đặt SLO và ngưỡng trước, vượt thì đổi thiết kế.

❌ Thêm công cụ xong không đo lại.
✅ So latency, chi phí và tỷ lệ lỗi trước và sau.

## 6. Câu hỏi phỏng vấn

> [!question]- Khi nào đưa Kafka vào hệ thống đang chỉ dùng PostgreSQL?
> Khi nhiều consumer độc lập cần cùng một luồng event, cần replay, hoặc polling đã gây tải đáng kể. Nêu luôn cái giá: eventual consistency, idempotency, vận hành broker.

> [!question]- Cache invalidation thế nào cho đúng?
> Không có cách miễn phí. Cache-aside + TTL, xoá key **sau khi** commit, hoặc invalidate theo CDC. Vẫn còn cửa sổ đọc dữ liệu cũ.

> [!question]- Logical replication slot nguy hiểm ở đâu?
> Primary giữ WAL cho tới khi slot xác nhận đã đọc. Consumer chết thì WAL tăng tới khi đầy đĩa. Giám sát `pg_replication_slots`, đặt `max_slot_wal_keep_size`.

## Tham khảo

- [Logical Decoding](https://www.postgresql.org/docs/current/logicaldecoding.html)
- [Replication settings](https://www.postgresql.org/docs/current/runtime-config-replication.html)
- [Hot Standby conflicts](https://www.postgresql.org/docs/current/hot-standby.html)

---

Trước: [Khi nào PostgreSQL là đủ](03-when-postgres-is-enough.md) · Sau: [01: Storage và MVCC](../01-storage-and-mvcc/README.md)
