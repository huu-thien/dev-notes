---
title: "Khi nào partitioning giúp, khi nào không"
status: done
---

# Khi nào partitioning giúp, khi nào không

> [!summary] Tóm tắt 30 giây
> - Kích thước bảng **không** phải tiêu chí. Hỏi: dữ liệu có vòng đời theo một trục nào không, và query/retention/maintenance có đi đúng trục đó không?
> - Lợi ích thật: retention rẻ, maintenance tách theo phần, pruning cho query đúng dạng, thao tác nhỏ hơn trên bảng rất lớn.
> - Partitioning không sửa statistics cũ, thiếu index, join kém hay query viết sai.
> - Query không lọc theo partition key phải hỏi **mọi** partition, nên có thể chậm hơn bảng thường.

## Mục lục

- [1. Partitioning là gì](#1-partitioning-là-gì)
- [2. Bốn lợi ích thật](#2-bốn-lợi-ích-thật)
- [3. Dữ liệu mẫu để chạy thử](#3-dữ-liệu-mẫu-để-chạy-thử)
- [4. Ba thí nghiệm: nhanh hơn, chậm hơn, không đổi](#4-ba-thí-nghiệm-nhanh-hơn-chậm-hơn-không-đổi)
- [5. Quy trình quyết định](#5-quy-trình-quyết-định)
- [6. Bảng tra theo workload](#6-bảng-tra-theo-workload)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Partitioning là gì

Bảng cha (**partitioned table**) không chứa dòng nào. Nó giữ định nghĩa cột và **partition key**. Dữ liệu nằm trong các **partition**, mỗi cái là một bảng thật, có file, index, statistics và autovacuum riêng.

```mermaid
flowchart TD
    Q["INSERT / SELECT trên events"] --> P["events: bảng cha, không chứa dữ liệu"]
    P --> A["events_2026_01<br/>heap + index riêng"]
    P --> B["events_2026_02<br/>heap + index riêng"]
    P --> C["events_2026_12<br/>heap + index riêng"]
```

PostgreSQL tự định tuyến dòng khi ghi, và khi đọc thì cố loại các partition không thể chứa dữ liệu cần tìm (**partition pruning**).

> [!note]
> Không thể biến bảng thường thành bảng partitioned bằng một lệnh `ALTER`. Phải tạo bảng cha mới rồi gắn bảng cũ vào hoặc chuyển dữ liệu (xem [bài 5](05-partitioning-anti-patterns-and-operational-costs.md)). Vì vậy nên nghĩ về nó **trước** khi bảng khổng lồ.

## 2. Bốn lợi ích thật

| Lợi ích | Cơ chế | Điều kiện để có |
|---|---|---|
| **Retention rẻ** | `DETACH`/`DROP` cả partition, không xóa từng dòng | Ranh giới partition khớp với ranh giới dữ liệu cần bỏ |
| **Maintenance tách phần** | Vacuum, analyze, reindex từng partition; phần lạnh gần như không phải đụng lại | Có phần nóng và phần lạnh rõ ràng |
| **Pruning** | Bỏ qua partition không khớp predicate | Query lọc trực tiếp trên partition key |
| **Thao tác nhỏ hơn** | Reindex, nạp dữ liệu, đổi tablespace theo từng mảnh; index của phần nóng nhỏ, dễ nằm trong cache | Bảng đủ lớn |

Docs chính thức đưa một quy tắc ước lượng: lợi ích thường chỉ đáng khi bảng lớn hơn bộ nhớ vật lý của database server. Đây là gợi ý, không phải ngưỡng cứng: bảng nhỏ hơn nhưng phải xóa dữ liệu quá hạn liên tục vẫn có thể đáng.

- Bảng 500 triệu dòng ổn định (autovacuum theo kịp, statistics tươi, index đúng, query nhanh) **không cần** partition chỉ vì nó lớn.
- Bảng 50 triệu dòng phải xóa dữ liệu quá 90 ngày mỗi tuần, mỗi lần hàng triệu dead tuple, có thể lợi rõ rệt.

Câu hỏi thiết kế đúng là: **dữ liệu sinh ra và mất đi theo quy luật nào**, và ứng dụng có thao tác hàng loạt theo đúng quy luật đó không? Đó là quyết định về vòng đời, ảnh hưởng tới retention, backup và cách cả team viết query.

## 3. Dữ liệu mẫu để chạy thử

Dùng bảng `events` của pack ([schema chuẩn](../00-overview/02-postgres-core-mental-model.md)), rút gọn và thêm `tenant_id`. Có hai bản giống nhau: `events_plain` (thường) và `events` (partition theo tháng của `occurred_at`). 1,2 triệu dòng trải đều năm 2026. Chạy bằng `psql` (cần `\gexec`).

```sql
SET timezone = 'UTC';

CREATE TABLE events_plain (
    id          bigint      NOT NULL,
    tenant_id   int         NOT NULL,
    event_type  text        NOT NULL,
    source      text        NOT NULL,
    occurred_at timestamptz NOT NULL
);

INSERT INTO events_plain
SELECT g,
       1 + (g % 100),
       CASE WHEN g % 50 = 0 THEN 'payment.failed'
            WHEN g % 3  = 0 THEN 'order.created'
            ELSE 'user.signed_up' END,
       'svc-' || (g % 5),
       timestamptz '2026-01-01' + g * interval '26 seconds'
FROM generate_series(1, 1200000) g;

ALTER TABLE events_plain ADD PRIMARY KEY (id);
CREATE INDEX ON events_plain (occurred_at);

CREATE TABLE events (LIKE events_plain) PARTITION BY RANGE (occurred_at);

-- Sinh 12 lệnh CREATE TABLE rồi chạy luôn
SELECT format('CREATE TABLE events_%s PARTITION OF events FOR VALUES FROM (%L) TO (%L)',
              to_char(m, 'YYYY_MM'), m, m + interval '1 month')
FROM generate_series(timestamptz '2026-01-01', '2026-12-01', '1 month') m \gexec

INSERT INTO events SELECT * FROM events_plain;
ALTER TABLE events ADD PRIMARY KEY (id, occurred_at);   -- bắt buộc chứa partition key
CREATE INDEX ON events (occurred_at);
VACUUM ANALYZE events_plain;
VACUUM ANALYZE events;
```

Kiểm tra cây partition và dung lượng:

```sql
SELECT relid, parentrelid, isleaf, level, pg_size_pretty(pg_total_relation_size(relid))
FROM pg_partition_tree('events') LIMIT 4;
```

```text
     relid      | parentrelid | isleaf | level | pg_size_pretty
----------------+-------------+--------+-------+----------------
 events         |             | f      |     0 | 0 bytes
 events_2026_01 | events      | t      |     1 | 13 MB
 events_2026_02 | events      | t      |     1 | 11 MB
 events_2026_03 | events      | t      |     1 | 13 MB
```

Tổng cộng: bản partitioned 147 MB, bản thường 136 MB. Partitioning không làm dữ liệu nhỏ đi.

## 4. Ba thí nghiệm: nhanh hơn, chậm hơn, không đổi

### 4.1 Cửa sổ gần đây: lợi một chút

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM events          -- rồi thay bằng events_plain
WHERE occurred_at >= '2026-12-01' AND event_type = 'payment.failed';
```

```text
-- events_plain
 Aggregate
   Buffers: shared hit=32 read=1029 written=1
   ->  Index Scan using events_plain_occurred_at_idx on events_plain (rows=1802)

-- events
 Aggregate
   Buffers: shared hit=812
   ->  Seq Scan on events_2026_12 events (rows=1802)
```

(Đã lược bớt dòng.) Pruning chỉ còn một partition, đọc 812 buffer thay vì 1061. Khác biệt **khiêm tốn**, vì bảng thường đã có index đúng. Đừng so thời gian ở đây: một bên đọc từ đĩa, một bên đã nằm trong cache.

### 4.2 Tra theo id: chậm hơn

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT * FROM events WHERE id = 500000;
```

```text
-- events_plain: 1 index, 4 buffer
 Index Scan using events_plain_pkey on events_plain
   Buffers: shared read=4

-- events: 12 index, 37 buffer
 Append
   Buffers: shared hit=37
   ->  Index Scan using events_2026_01_pkey on events_2026_01 events_1 (rows=0)
   ->  Index Scan using events_2026_02_pkey on events_2026_02 events_2 (rows=0)
   ... (tương tự cho 03 tới 11)
   ->  Index Scan using events_2026_12_pkey on events_2026_12 events_12 (rows=0)
```

`id` không phải partition key, nên không biết dòng nằm ở đâu: phải dò index của cả 12 partition. Với 1000 partition, đây là 1000 lần dò.

### 4.3 Lọc theo tenant, không kèm thời gian

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT count(*) FROM events WHERE tenant_id = 42;
```

```text
 ->  Parallel Append
       ->  Parallel Seq Scan on events_2026_07 events_7
       ->  Parallel Seq Scan on events_2026_10 events_10
       ... đủ cả 12 partition
```

Không pruning gì: partition key là `occurred_at`, predicate là `tenant_id`. Thiếu index trên `tenant_id` thì cả bảng thường lẫn bảng partitioned đều phải quét hết. Partition sai trục so với access pattern không giúp gì, chỉ thêm chi phí.

## 5. Quy trình quyết định

```mermaid
flowchart TD
    P["Bảng hoặc query có vấn đề"] --> T1{"Planner chọn sai plan?"}
    T1 -->|Có| S1["Kiểm tra statistics, ANALYZE"]
    T1 -->|Không| T2{"Bloat, vacuum không theo kịp?"}
    T2 -->|Có| S2["Chỉnh autovacuum, fillfactor, tìm transaction treo"]
    T2 -->|Không| T3{"Thiếu index đúng cho query?"}
    T3 -->|Có| S3["Thiết kế lại index"]
    T3 -->|Không| T4{"Có vòng đời rõ theo một trục?<br/>Query chính có lọc theo trục đó?"}
    T4 -->|Có| S4["Partitioning phù hợp"]
    T4 -->|Không| S5["Chưa xác định được vấn đề, điều tra thêm"]
```

Trước khi quyết định, thu thập bằng chứng:

- Liệt kê **tất cả** query chạm vào bảng, không chỉ query chính. Dùng `pg_stat_statements` trong một đến hai tuần (đủ chu kỳ báo cáo).
- Xem ứng dụng đã có job "xóa dữ liệu cũ hơn X ngày" chưa. Đây là dấu hiệu mạnh cho range theo thời gian.
- `EXPLAIN (ANALYZE, BUFFERS)` query đang chậm, xem thời gian thật sự mất ở đâu.

## 6. Bảng tra theo workload

| Workload | Partition? | Lý do | Nên làm gì |
|---|---|---|---|
| `events`/`audit_logs` giữ 6-12 tháng, query chủ yếu gần đây | Có | Query và retention cùng trục thời gian | Range theo tháng |
| `orders` giữ mãi để audit, vận hành chỉ cần 90 ngày | Cân nhắc | Archival theo thời gian giữ bảng nóng nhỏ | Range, detach phần cũ sang schema archive. Chú ý FK và unique |
| 500 triệu dòng, mọi thứ khỏe | Không | Không có vấn đề để giải | Theo dõi định kỳ |
| Query chậm do statistics cũ | Không | Partition không làm mới statistics | `ANALYZE` |
| Luôn lọc `user_id`, định partition theo `created_at` | Không | Predicate không khớp key | Index, hoặc hash theo `user_id` nếu có lý do khác |
| Xóa 200 triệu dòng quá hạn mỗi tháng | Có | Tránh `DELETE` hàng loạt và bloat | Range khớp retention |
| Vài triệu dòng, ít thay đổi | Không | Chi phí DDL và vận hành lớn hơn lợi ích | Giữ đơn giản |

Cái giá phải trả khi chọn "Có":

- Phải tạo partition tương lai trước khi cần.
- `PRIMARY KEY`/`UNIQUE` phải chứa partition key.
- Mọi query mới phải được review xem có lọc theo key không.
- Số object (bảng, index) nhân lên theo số partition.

## 7. Lỗi thường gặp

❌ "Bảng to nên partition cho nhanh." → ✅ Chẩn đoán trước, partition khi có vòng đời và query khớp trục.

❌ Partition bảng nhỏ "phòng khi tương lai lớn". → ✅ Trả chi phí khi có số liệu tăng trưởng và retention cụ thể.

❌ Chọn key theo cảm tính "log thì phải theo thời gian". → ✅ Chọn theo query và retention thật.

❌ Kỳ vọng partition chữa plan sai do statistics cũ. → ✅ Sửa statistics. Bảng partitioned còn cần `ANALYZE` thủ công ở bảng cha ([bài 5](05-partitioning-anti-patterns-and-operational-costs.md)).

## 8. Câu hỏi phỏng vấn

> [!question]- Một bảng 1 tỷ dòng, bạn có partition nó không?
> Chưa đủ thông tin. Cần biết: dữ liệu có hết hạn theo trục nào không, query chính lọc theo cột gì, vấn đề hiện tại là gì (plan sai, thiếu index, bloat, hay retention). Partition khi vấn đề là vòng đời hoặc maintenance ở quy mô lớn và query khớp key.

> [!question]- Sau khi partition theo tháng, tra theo id chậm đi. Vì sao?
> `id` không phải partition key nên planner không loại được partition nào, phải dò index ở từng partition. Cách giảm: kèm điều kiện thời gian trong query, hoặc dùng id mang thông tin thời gian (ví dụ UUIDv7, `uuidv7()` có từ PostgreSQL 18) và partition theo chính cột đó, hoặc chấp nhận chi phí nếu số partition ít.

> [!question]- Partitioning khác sharding thế nào?
> Partitioning chia bảng **trong một** instance: chung CPU, RAM, WAL, nên không tăng năng lực ghi của máy. Sharding chia dữ liệu ra **nhiều** instance, đổi lại phải xử lý routing, transaction và join xuyên node.

> [!question]- Partitioning có tự làm query nhanh hơn không?
> Không. Nó chỉ giúp khi pruning loại được phần lớn dữ liệu mà index chưa loại tốt, hoặc khi phần nóng và index của nó nằm gọn trong cache. Với truy vấn điểm đã có index tốt, nó thường ngang hoặc kém hơn.

## Tham khảo

- [Table Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html)
- [Partitioning best practices](https://www.postgresql.org/docs/current/ddl-partitioning.html#DDL-PARTITIONING-DECLARATIVE-BEST-PRACTICES)
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)

---

- Trước: [Vận hành maintenance an toàn](../05-maintenance-and-bloat/05-safe-maintenance-operations-and-anti-patterns.md)
- Tiếp: [Range, list, hash partitioning](02-range-list-hash-partitioning.md)
