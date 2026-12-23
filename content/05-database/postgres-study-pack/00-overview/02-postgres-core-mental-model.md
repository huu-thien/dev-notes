---
title: "Mental model cốt lõi của PostgreSQL"
status: done
---

# Mental model cốt lõi của PostgreSQL

> [!summary] Tóm tắt 30 giây
> - Bảng là **heap** gồm các page 8 KB. Index trỏ vào heap.
> - `UPDATE`/`DELETE` không xoá ngay: tạo phiên bản mới, vacuum dọn sau.
> - Planner chọn plan bằng **ước lượng** từ statistics.
> - Thay đổi được ghi vào **WAL** trước, data file ghi sau.
> - Mỗi transaction nhìn dữ liệu qua **snapshot**. Ghi đè nhau thì phải **lock**.
> - Mỗi connection là một process.

## Mục lục

- [1. Vì sao cần mental model](#1-vì-sao-cần-mental-model)
- [2. Một request đi qua những gì](#2-một-request-đi-qua-những-gì)
- [3. Storage: heap, page, tuple](#3-storage-heap-page-tuple)
- [4. MVCC: một row có nhiều phiên bản](#4-mvcc-một-row-có-nhiều-phiên-bản)
- [5. Index: con đường tắt, không phải nguồn sự thật](#5-index-con-đường-tắt-không-phải-nguồn-sự-thật)
- [6. Planner và executor](#6-planner-và-executor)
- [7. WAL và checkpoint](#7-wal-và-checkpoint)
- [8. Vacuum](#8-vacuum)
- [9. Lock](#9-lock)
- [10. Transaction và snapshot](#10-transaction-và-snapshot)
- [11. Replication: nhân bản WAL sang nơi khác](#11-replication-nhân-bản-wal-sang-nơi-khác)
- [12. Connection và pooling](#12-connection-và-pooling)
- [13. Ba schema chuẩn dùng xuyên suốt pack](#13-ba-schema-chuẩn-dùng-xuyên-suốt-pack)
- [14. Hiểu lầm phổ biến](#14-hiểu-lầm-phổ-biến)
- [15. Câu hỏi phỏng vấn](#15-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần mental model

Không hình dung được row nằm đâu thì sẽ không giải thích được những chuyện rất thường gặp:

- Bảng vài nghìn row mà file nặng hàng GB.
- Update một cột không có index mà index vẫn phình.
- Có index rồi planner vẫn `Seq Scan`.
- Hai session cùng `SELECT` ra hai kết quả.

## 2. Một request đi qua những gì

```mermaid
flowchart TB
    A["Client gửi SQL"] --> B["Parser: cú pháp, tạo parse tree"]
    B --> C["Analyzer và rewriter: tra tên, áp view và rule"]
    C --> D["Planner: ước lượng chi phí, chọn plan"]
    D --> E["Executor: chạy plan"]
    E --> F["Đọc page qua shared buffers"]
    F --> G["Kiểm tra MVCC visibility"]
    G --> H["Trả row về client"]
```

Một backend process (riêng cho connection của bạn) làm toàn bộ các bước này. Chi tiết ở [vòng đời query](../02-query-planner-and-execution/01-how-postgres-executes-a-query.md).

## 3. Storage: heap, page, tuple

Bảng `orders` là tập hợp **page** 8 KB. Mỗi page chứa các **tuple** (phiên bản vật lý của row).

```mermaid
flowchart TB
  subgraph P0["Page 0 (8 KB)"]
    direction LR
    H0["header"] --- L0["line pointers<br/>lớn dần về sau"] --- F0["vùng trống"] --- T0["tuples<br/>lớn dần về trước"]
  end
  subgraph P1["Page 1 (8 KB)"]
    direction LR
    H1["header"] --- L1["line pointers"] --- F1["vùng trống"] --- T1["tuples"]
  end
  P0 ~~~ P1
```

Vị trí vật lý của một tuple là `ctid = (số page, số line pointer)`. Nó **thay đổi** khi row được update. Mỗi tuple header có `xmin` (XID tạo ra) và `xmax` (XID xoá hoặc thay thế, hoặc khoá row).

Heap **không có thứ tự**: muốn có thứ tự phải `ORDER BY`. Chi tiết ở [page và tuple](../01-storage-and-mvcc/01-pages-tuples-heap.md).

## 4. MVCC: một row có nhiều phiên bản

```sql
UPDATE orders SET status = 'paid' WHERE id = 501;
```

PostgreSQL không ghi đè. Nó đặt `xmax` cho tuple cũ và chèn tuple mới có `xmin` là XID hiện tại.

```mermaid
flowchart LR
    T1["v1: status=pending, xmin=100, xmax=105"] -- "UPDATE bởi XID 105" --> T2["v2: status=paid, xmin=105, xmax=0"]
```

- Snapshot chưa thấy XID 105 commit thì đọc v1.
- Snapshot lấy sau khi 105 commit thì đọc v2.
- **Đọc không chặn ghi, ghi không chặn đọc.**

Cái giá: v1 thành **dead tuple** khi không ai còn cần. Chi tiết ở [MVCC](../01-storage-and-mvcc/02-mvcc-row-versions.md).

## 5. Index: con đường tắt, không phải nguồn sự thật

Index B-tree lưu `(giá trị khoá, ctid)`. Nó **không biết** tuple còn sống hay đã chết, nên thường phải quay lại heap để kiểm tra.

```sql
CREATE INDEX idx_orders_user_created ON orders(user_id, created_at DESC);

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, status, created_at FROM orders
WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20;
```

Kết quả thật trên 200 000 đơn hàng (PostgreSQL 16.15):

```text
 Limit  (cost=79.08..79.13 rows=20 width=22) (actual time=0.243..0.249 rows=13 loops=1)
   Buffers: shared hit=14 read=5
   ->  Sort  (cost=79.08..79.13 rows=20 width=22) (actual time=0.241..0.243 rows=13 loops=1)
         Sort Key: created_at DESC
         Sort Method: quicksort  Memory: 25kB
         ->  Bitmap Heap Scan on orders  (cost=4.58..78.65 rows=20 width=22) (actual time=0.089..0.143 rows=13 loops=1)
               Recheck Cond: (user_id = 42)
               Heap Blocks: exact=13
               ->  Bitmap Index Scan on idx_orders_user_created  (... rows=13 loops=1)
                     Index Cond: (user_id = 42)
 Execution Time: 0.348 ms
```

Đáng chú ý: user này chỉ có 13 đơn nên planner chọn **Bitmap scan rồi sort**, không đi theo thứ tự của index. Index đúng rồi, nhưng plan cụ thể là do chi phí quyết định. 13 đơn nằm ở 13 page khác nhau (`Heap Blocks: exact=13`).

**Index Only Scan** tránh được việc đọc heap khi index đủ cột **và** page được đánh dấu all-visible trong visibility map.

## 6. Planner và executor

- **Planner** đọc statistics (`pg_statistic`, xem qua `pg_stats`) để ước lượng số row và chi phí. Nó không chạy thử.
- **Executor** chạy đúng plan đó. PostgreSQL **không** đổi plan giữa chừng khi thấy ước lượng sai. Một số node tự thích nghi trong phạm vi của nó (ví dụ Hash Join chia thêm batch khi hết bộ nhớ, partition pruning lúc chạy).

| Số row khớp | Plan thường gặp |
|---|---|
| Rất ít | Index Scan |
| Vừa | Bitmap Index Scan + Bitmap Heap Scan |
| Phần lớn bảng | Seq Scan |

Statistics cũ thì ước lượng sai, plan sai. Xem [statistics](../02-query-planner-and-execution/03-cardinality-estimation-and-statistics.md).

## 7. WAL và checkpoint

Nguyên tắc **write-ahead**: WAL record mô tả thay đổi phải xuống đĩa **trước** page dữ liệu tương ứng, và trước khi `COMMIT` được báo thành công.

```mermaid
sequenceDiagram
    participant Tx as Backend
    participant Buf as Shared buffers
    participant WAL as WAL trên đĩa
    participant Data as Data files
    Tx->>Buf: sửa page trong RAM
    Tx->>WAL: ghi WAL record, fsync khi COMMIT
    WAL-->>Tx: xong, trả COMMIT cho client
    Buf->>Data: checkpoint hoặc background writer ghi page sau
```

Crash xảy ra thì replay WAL từ checkpoint gần nhất. Chi tiết ở [WAL](../01-storage-and-mvcc/04-wal-checkpoints-crash-recovery.md).

## 8. Vacuum

Vacuum làm bốn việc:

1. Dọn dead tuple và index entry trỏ tới chúng, để dùng lại chỗ (thường **không** trả đĩa cho OS).
2. Cập nhật **visibility map** (cho Index Only Scan) và free space map.
3. **Freeze** tuple cũ để chống XID wraparound.
4. (`ANALYZE`, thường đi cùng autovacuum) cập nhật statistics.

`VACUUM FULL` viết lại cả bảng và khoá độc quyền. Từ bản 19 có `REPACK ... CONCURRENTLY` để viết lại mà không khoá lâu.

## 9. Lock

MVCC giải quyết đọc và ghi. **Hai lần ghi cùng row** vẫn phải xếp hàng bằng row lock.

```mermaid
sequenceDiagram
    participant A as Đơn 1001
    participant R as products.id=77
    participant B as Đơn 1002
    A->>R: UPDATE stock = stock - 1 (giữ row lock)
    B->>R: UPDATE stock = stock - 1 (chờ)
    A->>R: COMMIT
    R-->>B: đọc phiên bản mới nhất rồi trừ tiếp
```

Lock giữ tới khi transaction **kết thúc**, không phải hết câu lệnh. Xem [chương 04](../04-concurrency-and-locking/README.md).

## 10. Transaction và snapshot

Snapshot trả lời câu hỏi "XID nào đã commit tại thời điểm này".

| Isolation level | Snapshot lấy khi nào |
|---|---|
| `READ COMMITTED` (mặc định) | Đầu **mỗi câu lệnh** |
| `REPEATABLE READ`, `SERIALIZABLE` | Câu lệnh đầu tiên của transaction, giữ tới hết |

PostgreSQL chấp nhận cả cú pháp `READ UNCOMMITTED` nhưng nó chạy như `READ COMMITTED`, nên không bao giờ có dirty read. Xem [snapshot](../01-storage-and-mvcc/05-transactions-and-snapshots.md).

## 11. Replication: nhân bản WAL sang nơi khác

```mermaid
flowchart LR
    P["Primary sinh WAL"] -- "streaming" --> R["Standby nhận và replay"]
    R --> Q["Phục vụ đọc"]
```

Streaming replication mặc định là **bất đồng bộ**: đọc replica ngay sau khi ghi primary có thể chưa thấy. Logical replication gửi thay đổi ở mức row, chọn được bảng. Xem [chương 07](../07-replication-and-ha/README.md).

## 12. Connection và pooling

Mỗi connection là một OS process với bộ nhớ riêng (catalog cache, `work_mem` cấp theo từng thao tác). `max_connections` mặc định **100**.

```mermaid
flowchart LR
    A1["App 1"] --> PB["PgBouncer"]
    A2["App N"] --> PB
    PB -- "ít connection thật" --> PG["PostgreSQL"]
```

Xem [chương 08](../08-connection-management/README.md).

## 13. Ba schema chuẩn dùng xuyên suốt pack

Khoá chính dùng `GENERATED BY DEFAULT AS IDENTITY` (chuẩn SQL, có từ bản 10) thay cho `BIGSERIAL`. Muốn cấm chèn id thủ công thì dùng `GENERATED ALWAYS`. Toàn bộ DDL dưới đây đã chạy trên PostgreSQL 16.

| Schema | Bảng | Dùng để minh hoạ |
|---|---|---|
| E-commerce | `users`, `products`, `orders`, `order_items`, `payments`, `shipments` | Join, pagination, tồn kho, race condition |
| Multi-tenant SaaS | `tenants`, `accounts`, `projects`, `tasks`, `activity_logs` | Composite index theo `tenant_id`, JSONB |
| Event/log | `events`, `event_payloads`, `audit_logs`, `processing_jobs` | Append-heavy, partition, BRIN, queue |

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : appears_in
    ORDERS ||--o{ PAYMENTS : paid_by
    ORDERS ||--o{ SHIPMENTS : shipped_by
    TENANTS ||--o{ ACCOUNTS : has
    TENANTS ||--o{ PROJECTS : has
    PROJECTS ||--o{ TASKS : contains
    TENANTS ||--o{ ACTIVITY_LOGS : records
    EVENTS ||--o| EVENT_PAYLOADS : details
    EVENTS ||--o{ PROCESSING_JOBS : triggers
    EVENTS |o--o{ AUDIT_LOGS : referenced_by
```

```sql
CREATE TABLE users (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE,
    full_name   TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE products (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    sku         TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    price_cents BIGINT NOT NULL CHECK (price_cents >= 0),
    stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE orders (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users(id),
    status      TEXT NOT NULL DEFAULT 'pending',
    total_cents BIGINT NOT NULL CHECK (total_cents >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
    id               BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    order_id         BIGINT NOT NULL REFERENCES orders(id),
    product_id       BIGINT NOT NULL REFERENCES products(id),
    quantity         INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0)
);
CREATE TABLE payments (
    id           BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    order_id     BIGINT NOT NULL REFERENCES orders(id),
    amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
    provider     TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'initiated',
    provider_ref TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE shipments (
    id            BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    order_id      BIGINT NOT NULL REFERENCES orders(id),
    carrier       TEXT NOT NULL,
    tracking_code TEXT,
    status        TEXT NOT NULL DEFAULT 'preparing',
    shipped_at    TIMESTAMPTZ,
    delivered_at  TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE tenants (
    id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    name       TEXT NOT NULL,
    plan       TEXT NOT NULL DEFAULT 'free',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE accounts (
    id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id  BIGINT NOT NULL REFERENCES tenants(id),
    email      TEXT NOT NULL,
    role       TEXT NOT NULL DEFAULT 'member',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, email)
);
CREATE TABLE projects (
    id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id  BIGINT NOT NULL REFERENCES tenants(id),
    name       TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE tasks (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id   BIGINT NOT NULL REFERENCES tenants(id),
    project_id  BIGINT NOT NULL REFERENCES projects(id),
    assignee_id BIGINT REFERENCES accounts(id),
    title       TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'todo',
    due_at      TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE activity_logs (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id   BIGINT NOT NULL REFERENCES tenants(id),
    actor_id    BIGINT REFERENCES accounts(id),
    entity_type TEXT NOT NULL,
    entity_id   BIGINT NOT NULL,
    action      TEXT NOT NULL,
    metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE events (
    id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    event_type  TEXT NOT NULL,
    source      TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE event_payloads (
    event_id       BIGINT PRIMARY KEY REFERENCES events(id),
    payload        JSONB NOT NULL,
    schema_version SMALLINT NOT NULL DEFAULT 1
);
CREATE TABLE audit_logs (
    id           BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    event_id     BIGINT REFERENCES events(id),
    actor        TEXT,
    action       TEXT NOT NULL,
    target_table TEXT NOT NULL,
    target_id    BIGINT,
    diff         JSONB,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE processing_jobs (
    id           BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    event_id     BIGINT NOT NULL REFERENCES events(id),
    job_type     TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'queued',
    attempts     INTEGER NOT NULL DEFAULT 0,
    last_error   TEXT,
    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);
```

> [!note] Cách dùng giá trị trạng thái
> `status` là `TEXT` để ví dụ gọn. Hệ thống thật nên thêm `CHECK (status IN (...))` hoặc bảng tra cứu.

| Cột | Giá trị dùng trong bài |
|---|---|
| `users.status` | `active`, `suspended`, `deleted` |
| `orders.status` | `pending`, `paid`, `shipped`, `cancelled` |
| `payments.status` | `initiated`, `succeeded`, `failed`, `refunded` |
| `shipments.status` | `preparing`, `in_transit`, `delivered`, `returned` |
| `tasks.status` | `todo`, `in_progress`, `done` |
| `processing_jobs.status` | `queued`, `running`, `succeeded`, `failed` |

PostgreSQL **không tự tạo index cho cột foreign key**. Schema trên cố ý chưa có index phụ, các bài sau tạo khi cần.

Ba query mẫu quay lại nhiều lần:

```sql
-- E-commerce: 20 đơn gần nhất của user
SELECT o.id, o.status, o.created_at, sum(oi.quantity) AS total_items
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
WHERE o.user_id = 42
GROUP BY o.id            -- o.id là primary key nên các cột khác của o dùng được
ORDER BY o.created_at DESC
LIMIT 20;

-- SaaS: task đang làm của một project
SELECT id, title, status, due_at FROM tasks
WHERE tenant_id = 7 AND project_id = 123 AND status = 'in_progress'
ORDER BY due_at ASC NULLS LAST;

-- Event/log: lọc theo loại và khoảng thời gian nửa mở
SELECT e.id, e.event_type, e.occurred_at, p.payload
FROM events e JOIN event_payloads p ON p.event_id = e.id
WHERE e.event_type = 'payment.failed'
  AND e.occurred_at >= '2025-01-01' AND e.occurred_at < '2025-02-01';
```

Ba dòng đầu của query thứ nhất với dữ liệu ở [bài cách học](00-how-to-use-this-pack.md):

```text
   id   | status  |       created_at       | total_items
--------+---------+------------------------+-------------
 169787 | paid    | 2025-08-24 19:34:00+00 |           7
 136249 | paid    | 2025-07-09 05:38:00+00 |           5
 134646 | shipped | 2025-07-07 00:12:00+00 |           7
```

## 14. Hiểu lầm phổ biến

| ❌ Hiểu lầm | ✅ Thực tế |
|---|---|
| Có index thì chắc nhanh | Khớp nhiều row thì `Seq Scan` rẻ hơn |
| `UPDATE` chỉ tốn theo số cột đổi | Tạo tuple mới. Nếu không HOT, mọi index thêm entry |
| Autovacuum tự lo hết | Bị snapshot cũ chặn, ngưỡng mặc định thưa với bảng lớn |
| Replica luôn mới | Bất đồng bộ thì có lag |
| Transaction mở lâu chỉ ảnh hưởng bảng nó chạm | Snapshot cũ cản vacuum dọn **mọi bảng trong cùng database** |
| Connection rẻ như thread | Là process |

## 15. Câu hỏi phỏng vấn

> [!question]- Chạy UPDATE một row thì chuyện gì xảy ra?
> Khoá row, tạo tuple mới với `xmin` hiện tại, đặt `xmax` cho tuple cũ. Nếu không đổi cột nào có index và page còn chỗ thì là HOT update, không thêm index entry. Ghi WAL. `COMMIT` fsync WAL. Tuple cũ thành dead tuple, được dọn khi không snapshot nào còn cần.

> [!question]- Có index rồi sao planner không dùng?
> Selectivity thấp, bảng nhỏ, statistics cũ, biểu thức không khớp index (`lower(email)`), lệch kiểu dữ liệu, sai thứ tự cột composite.

> [!question]- Đọc và ghi trong PostgreSQL có chặn nhau không?
> `SELECT` thường và `UPDATE` không chặn nhau nhờ MVCC. Ghi cùng row thì chặn nhau. DDL lấy `ACCESS EXCLUSIVE` thì chặn cả đọc.

## Tham khảo

- [Database Physical Storage](https://www.postgresql.org/docs/current/storage.html)
- [Concurrency Control](https://www.postgresql.org/docs/current/mvcc.html)
- [The Path of a Query](https://www.postgresql.org/docs/current/query-path.html)
- [Reliability and the Write-Ahead Log](https://www.postgresql.org/docs/current/wal.html)
- [Identity Columns](https://www.postgresql.org/docs/current/ddl-identity-columns.html)

---

Trước: [PostgreSQL khác gì](01-what-makes-postgres-different.md) · Sau: [Khi nào PostgreSQL là đủ](03-when-postgres-is-enough.md)
