---
title: "Cách học bộ tài liệu PostgreSQL này"
status: done
---

# Cách học bộ tài liệu PostgreSQL này

> [!summary] Tóm tắt 30 giây
> - Bộ tài liệu dành cho người đã biết `SELECT`, `JOIN`, `GROUP BY` và muốn hiểu PostgreSQL chạy thế nào bên trong.
> - Có 3 cách đọc: **tuần tự**, **tra cứu theo sự cố**, **ôn phỏng vấn**.
> - Đọc mà không tự chạy `EXPLAIN` thì mất phần lớn giá trị. Phần [thực hành](#3-dựng-môi-trường-thực-hành) mất vài phút.

## Mục lục

- [1. Bản đồ các chương](#1-bản-đồ-các-chương)
- [2. Chọn lộ trình theo mục tiêu](#2-chọn-lộ-trình-theo-mục-tiêu)
- [3. Dựng môi trường thực hành](#3-dựng-môi-trường-thực-hành)
- [4. Đọc các con số trong bài thế nào](#4-đọc-các-con-số-trong-bài-thế-nào)
- [5. Lỗi thường gặp khi học](#5-lỗi-thường-gặp-khi-học)

## 1. Bản đồ các chương

```mermaid
flowchart TB
    O["00 Tổng quan"] --> S["01 Storage và MVCC"]
    S --> P["02 Planner và execution"]
    P --> I["03 Indexing"]
    S --> C["04 Concurrency và locking"]
    S --> M["05 Maintenance và bloat"]
    I --> T["06 Partitioning"]
    M --> R["07 Replication và HA"]
    C --> N["08 Connection management"]
    I --> A["09 SQL nâng cao"]
    C --> D["10 Troubleshooting"]
    D --> L["11 Tài liệu ôn tập"]
```

| Chương | Bạn học được |
|---|---|
| [00 Tổng quan](README.md) | Mental model, 3 schema dùng chung |
| [01 Storage và MVCC](../01-storage-and-mvcc/README.md) | Page, tuple, phiên bản row, vacuum, WAL, snapshot |
| [02 Planner](../02-query-planner-and-execution/README.md) | Đọc `EXPLAIN`, ước lượng, join, sort |
| [03 Indexing](../03-indexing/README.md) | B-tree, composite, partial, GIN, GiST, BRIN |
| [04 Concurrency](../04-concurrency-and-locking/README.md) | Isolation, lock, deadlock, race condition |
| [05 Maintenance](../05-maintenance-and-bloat/README.md) | Autovacuum, bloat, statistics |
| [06 Partitioning](../06-partitioning-and-large-tables/README.md) | Bảng lớn, retention |
| [07 Replication và HA](../07-replication-and-ha/README.md) | Streaming, lag, failover, backup, PITR |
| [08 Connection](../08-connection-management/README.md) | PgBouncer, pool sizing |
| [09 SQL nâng cao](../09-advanced-sql-patterns/README.md) | Window, LATERAL, JSONB, pagination |
| [10 Troubleshooting](../10-troubleshooting-and-anti-patterns/README.md) | Playbook điều tra sự cố |
| [11 Ôn tập](../11-learning-aids/README.md) | Cheatsheet, decision guide, câu hỏi phỏng vấn |

Thuật ngữ tra ở [glossary](../99-glossary.md).

## 2. Chọn lộ trình theo mục tiêu

| Mục tiêu | Đọc theo thứ tự | Đọc kỹ | Để sau |
|---|---|---|---|
| **Tối ưu query** | 00, 01, 02, 03, 09 | 02 và 03 | 07, 08 |
| **Vận hành production** | 00, 01, 04, 05, 06, 07, 08, 10 | 04, 05, 10 | 09 |
| **Phỏng vấn backend** | 00, 01, 02, 03, 04, 11 | 01 (MVCC), 04 | Tham số vận hành ở 05, 07 |
| **Hiểu internals** | 00 tới 08 theo số | 01, 02, 04 | Không bỏ |

Đang có sự cố thì đi ngược: bắt đầu ở chương 10, tìm playbook đúng triệu chứng, rồi quay lại chương cơ chế để hiểu gốc rễ.

| Triệu chứng | Đọc ngay |
|---|---|
| Query đột nhiên chậm | [EXPLAIN](../02-query-planner-and-execution/02-explain-explain-analyze.md), [Statistics](../02-query-planner-and-execution/03-cardinality-estimation-and-statistics.md) |
| Request treo, chờ nhau | [Lock và deadlock](../04-concurrency-and-locking/03-deadlocks-and-lock-waits.md) |
| Bảng phình to | [Vacuum và freeze](../01-storage-and-mvcc/03-visibility-vacuum-freeze.md) |
| Hết connection | [Chương 08](../08-connection-management/README.md) |
| Replica trễ | [Replication lag](../07-replication-and-ha/02-replication-lag-slots-and-backpressure.md) |

## 3. Dựng môi trường thực hành

Cần Docker. Image chính thức nhận mật khẩu qua biến môi trường. Dùng mật khẩu giả cho máy local, không dùng lại ở nơi khác.

```bash
docker run --name pg-lab -e POSTGRES_PASSWORD=lab-only -d postgres:19
docker exec -it pg-lab psql -U postgres
```

> [!note] Đường dẫn dữ liệu từ bản 18
> Image `postgres:18` trở lên đổi vị trí `PGDATA`. Nếu muốn giữ dữ liệu bằng volume, mount vào `/var/lib/postgresql` (không phải `/var/lib/postgresql/data` như bản 17 trở về trước). Xem tài liệu image trên Docker Hub.

Tạo database riêng, chạy [DDL của 3 schema](02-postgres-core-mental-model.md#13-ba-schema-chuẩn-dùng-xuyên-suốt-pack), rồi nạp dữ liệu mẫu:

```sql
SELECT setseed(0.42);  -- cho kết quả lặp lại được

INSERT INTO users (email, full_name)
SELECT 'user'||g||'@example.com', 'User '||g FROM generate_series(1,10000) g;

INSERT INTO products (sku, name, price_cents, stock)
SELECT 'SKU-'||lpad(g::text,4,'0'), 'Product '||g, (g%50+1)*10000, 100
FROM generate_series(1,1000) g;

INSERT INTO orders (user_id, status, total_cents, created_at, updated_at)
SELECT 1 + floor(random()*10000)::int,
       CASE WHEN r < 0.02 THEN 'pending' WHEN r < 0.10 THEN 'cancelled'
            WHEN r < 0.55 THEN 'paid' ELSE 'shipped' END,
       1000*(1+floor(random()*500))::int, t, t
FROM (SELECT random() r, timestamptz '2025-01-01 00:00+00' + g * interval '2 minutes' t
      FROM generate_series(1,200000) g) s;

INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
SELECT o.id, 1 + floor(random()*1000)::int, 1 + floor(random()*3)::int, 10000
FROM orders o CROSS JOIN generate_series(1,3) n;

VACUUM (ANALYZE);
```

Kích thước thu được (bảng chưa tính index):

```text
   bảng      | số row | kích thước heap
-------------+--------+----------------
 orders      | 200000 | 15 MB
 order_items | 600000 | 39 MB
 users       |  10000 | 912 kB
 products    |   1000 | 104 kB
```

## 4. Đọc các con số trong bài thế nào

| Con số | Lặp lại được trên máy bạn? |
|---|---|
| Số row, loại node trong plan, thông báo lỗi | Gần như giống, nếu cùng bản và cùng dữ liệu |
| `cost=...`, số buffer | Gần giống. Lệch nhẹ do `ANALYZE` lấy mẫu ngẫu nhiên |
| `actual time`, thời gian chạy | **Khác**. Phụ thuộc máy và cache. Chỉ so sánh tương đối |
| XID, LSN, PID, OID | **Khác hẳn** |

## 5. Lỗi thường gặp khi học

❌ Học thuộc "index làm query nhanh hơn" rồi thêm index cho mọi cột.
✅ Đo bằng `EXPLAIN (ANALYZE, BUFFERS)` trước và sau.

❌ Thử trên bảng 100 row rồi kết luận planner "không chịu dùng index".
✅ Bảng nhỏ thì `Seq Scan` là đúng. Nạp đủ dữ liệu và chạy `ANALYZE`.

❌ Học indexing khi chưa hiểu heap và MVCC.
✅ Đọc chương 01 trước. Không có nó thì không hiểu vì sao Index Only Scan cần visibility map.

❌ Chạy `EXPLAIN ANALYZE UPDATE ...` trên dữ liệu thật để "xem plan".
✅ `ANALYZE` **thực thi thật**. Bọc trong `BEGIN; ... ROLLBACK;`.

> [!question]- Người phỏng vấn hỏi: "Bạn học PostgreSQL thế nào để giải quyết query chậm?"
> Nêu quy trình chứ không kể tên sách: tái hiện với dữ liệu gần thật, chạy `EXPLAIN (ANALYZE, BUFFERS)`, so số row ước lượng với số row thật, tìm node tốn nhất, đổi một thứ mỗi lần (statistics, index, cách viết query), đo lại.

## Tham khảo

- [Tài liệu PostgreSQL hiện hành](https://www.postgresql.org/docs/current/)
- [Chính sách phiên bản](https://www.postgresql.org/support/versioning/)
- [Docker Official Image: postgres](https://hub.docker.com/_/postgres)

---

Trước: [Mục lục chương](README.md) · Sau: [PostgreSQL khác gì](01-what-makes-postgres-different.md)
