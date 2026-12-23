---
title: "Read replica: consistency và routing"
status: done
---

# Read replica: consistency và routing

> [!summary] Tóm tắt 30 giây
> - Replica **luôn có thể cũ hơn** primary. Câu hỏi đúng: "dữ liệu cũ X giây thì nghiệp vụ hỏng gì?"
> - **Read-your-writes** và **check-then-act** (claim job, trừ kho, xác nhận thanh toán) phải về primary, trừ khi có cơ chế bù.
> - Cơ chế bù: `RETURNING`, sticky read, so LSN, `WAIT FOR LSN` (PG19), `synchronous_commit = remote_apply`.
> - "GET thì đọc replica" là quy tắc sai.

## Mục lục

- [1. Stale read](#1-stale-read)
- [2. Phân loại query đọc](#2-phân-loại-query-đọc)
- [3. Bảo đảm read-your-writes](#3-bảo-đảm-read-your-writes)
- [4. Claim job và trừ kho](#4-claim-job-và-trừ-kho)
- [5. Routing ở tầng kết nối](#5-routing-ở-tầng-kết-nối)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Stale read

```mermaid
sequenceDiagram
    participant U as User
    participant A as App
    participant P as Primary
    participant R as Replica
    U->>A: PATCH /profile (đổi email)
    A->>P: UPDATE accounts rồi COMMIT
    P-->>A: ok
    A-->>U: Cập nhật thành công
    U->>A: GET /profile
    A->>R: SELECT email
    Note over R: Chưa replay tới UPDATE
    R-->>A: email cũ
    A-->>U: Hiển thị email cũ
```

Tái hiện thật (replay trên standby bị tạm dừng):

```sql
-- primary
UPDATE accounts SET email = 'new@example.com' WHERE id = 42 RETURNING email;
--  new@example.com

-- replica
SELECT email FROM accounts WHERE id = 42;
--  old@example.com        <- stale read

SELECT pg_wal_replay_resume();
SELECT email FROM accounts WHERE id = 42;
--  new@example.com
```

Đây là vi phạm **read-after-write consistency**. Nó hiếm lộ ra ở môi trường test (lag gần 0) và xuất hiện khi tải cao, nên rất khó tái hiện.

## 2. Phân loại query đọc

- **Replica-safe**: không phụ thuộc thay đổi vừa ghi của request/user đó, và nghiệp vụ chấp nhận trễ vài giây tới vài phút.
- **Coordination-sensitive**: cần phản ánh ngay thay đổi vừa xảy ra, hoặc kết quả dùng để quyết định ghi tiếp.

| Kiểu đọc | Replica an toàn? | Vì sao | Cách làm |
|---|---|---|---|
| Đổi profile rồi tải lại ngay | ❌ | Replica có thể chưa replay | `RETURNING`, hoặc đọc primary |
| Trạng thái `orders`/`payments` ngay sau thanh toán | ❌ | User thấy "đang xử lý", bấm thanh toán lại | Đọc primary |
| Lịch sử đơn cũ | ✅ | Ít đổi | Replica |
| Report `activity_logs`, `events` theo ngày/tuần | ✅ | Chấp nhận trễ | Replica, ghi "số liệu tính tới HH:mm" |
| Worker chọn job để claim | ❌ | Thấy job "pending" đã bị claim | Primary, một statement |
| Kiểm tra `products.stock` để trừ kho | ❌ | Bán vượt | Transaction trên primary |
| Search/autocomplete | ✅ | Trễ vài giây vô hại | Replica |
| Kiểm tra quyền vừa bị thu hồi | ❌ | Cửa sổ bảo mật | Primary |

```mermaid
flowchart TD
    Q1{"Phụ thuộc thay đổi vừa ghi của chính user này?"} -->|Có| P1["Primary, hoặc replica có chờ LSN"]
    Q1 -->|Không| Q2{"Dùng để quyết định ghi tiếp?"}
    Q2 -->|Có| P2["Primary"]
    Q2 -->|Không| Q3{"Chấp nhận trễ vài giây tới vài phút?"}
    Q3 -->|Có| R["Replica"]
    Q3 -->|Chưa rõ| P3["Mặc định Primary"]
```

Lịch sử đơn hàng cũ:

```sql
SELECT status FROM payments WHERE order_id = 123;      -- xác nhận thanh toán: PRIMARY

SELECT * FROM orders                                    -- lịch sử cũ: REPLICA
WHERE user_id = 42 AND created_at < now() - interval '1 hour';

SELECT tenant_id, count(*) FROM activity_logs           -- dashboard: REPLICA
WHERE created_at >= now() - interval '7 days'
GROUP BY tenant_id;
```

## 3. Bảo đảm read-your-writes

### Cách 1: không đọc lại

```sql
UPDATE accounts SET email = $1 WHERE id = $2 RETURNING email, updated_at;
```

Rẻ nhất, đủ cho phần lớn form. Không giúp được khi user tải lại trang bằng request khác.

### Cách 2: sticky read

Sau khi ghi, request của user đó đọc primary trong N giây. Đơn giản, nhưng N chỉ là phỏng đoán: lag vượt N thì vẫn sai.

### Cách 3: so LSN

Lưu vị trí WAL sau khi ghi (trong session/cookie), rồi chỉ đọc replica nào đã replay qua vị trí đó.

```sql
-- primary, SAU KHI COMMIT
SELECT pg_current_wal_insert_lsn();                  -- ví dụ 0/1B113540

-- replica
SELECT pg_last_wal_replay_lsn() >= '0/1B113540'::pg_lsn AS fresh_enough;
```

`fresh_enough = false` thì đọc primary. Dùng `pg_current_wal_insert_lsn()` để vẫn đúng khi `synchronous_commit = off`.

### Cách 4: `WAIT FOR LSN` (PostgreSQL 19)

Thay vì tự poll, replica chờ tới khi replay đến LSN. Theo tài liệu, **chưa chạy thử** ở đây.

```sql
-- replica, ngoài transaction block hoặc là câu đầu tiên
WAIT FOR LSN '0/0306EE20' WITH (TIMEOUT '200ms', NO_THROW);
-- status: success | timeout | not in recovery
```

| Điểm cần nhớ | Chi tiết |
|---|---|
| `MODE` | `standby_replay` (mặc định), `standby_write`, `standby_flush`, `primary_flush` |
| `TIMEOUT` | Không đặt là chờ vô hạn |
| `NO_THROW` | Trả `status` thay vì ném lỗi. **Phải kiểm tra status** trước khi tin dữ liệu |
| Giới hạn | Không chạy trong function/`DO`, không chạy khi đang giữ snapshot |
| Failover | So LSN không kiểm tra timeline |

```mermaid
sequenceDiagram
    participant A as App
    participant P as Primary
    participant R as Replica
    A->>P: UPDATE rồi COMMIT
    A->>P: lấy pg_current_wal_insert_lsn
    A->>R: WAIT FOR LSN có TIMEOUT
    alt success
        A->>R: SELECT thấy dữ liệu mới
    else timeout
        A->>P: SELECT trên primary
    end
```

### Cách 5: `synchronous_commit = remote_apply`

COMMIT chỉ trả về khi các synchronous standby đã **replay** xong. Đọc trên đúng các standby đó sẽ thấy dữ liệu. Giá phải trả: latency ghi cao hơn, và ghi bị chặn khi standby chậm (xem [bài 04](04-failover-promotion-and-ha-trade-offs.md)). Bật theo từng transaction:

```sql
BEGIN;
SET LOCAL synchronous_commit = remote_apply;
UPDATE accounts SET email = $1 WHERE id = $2;
COMMIT;
```

Với `ANY 1 (s1, s2)` chỉ **một** trong hai được đảm bảo, bạn không biết trước là node nào.

## 4. Claim job và trừ kho

❌ Đọc replica rồi ghi primary:

```sql
-- replica
SELECT id FROM processing_jobs WHERE status = 'pending' LIMIT 10;
-- primary
UPDATE processing_jobs SET status = 'claimed' WHERE id = ANY($1);
```

Danh sách từ replica có thể đã bị worker khác claim. `UPDATE` không kiểm tra lại `status`, nên hai worker cùng chạy một job.

✅ Đọc và claim trong **một statement trên primary**:

```sql
UPDATE processing_jobs
SET status = 'claimed', claimed_at = now()
WHERE id IN (
  SELECT id FROM processing_jobs
  WHERE status = 'pending'
  ORDER BY scheduled_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 2
)
RETURNING id;
--  1
--  2
```

Trừ kho cũng vậy, đặt điều kiện ngay trong lệnh ghi:

```sql
UPDATE products SET stock = stock - 1 WHERE id = 55 AND stock > 0 RETURNING stock;
-- 0 dòng nghĩa là hết hàng
```

Xem thêm [upsert và race condition](../04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md).

## 5. Routing ở tầng kết nối

libpq (và nhiều driver) nhận nhiều host:

```text
# cho ghi
postgresql://app@db1:5432,db2:5432/shop?target_session_attrs=read-write
# cho đọc (PG14+), chia ngẫu nhiên (load_balance_hosts từ PG16)
postgresql://app@db1:5432,db2:5432,db3:5432/shop?target_session_attrs=prefer-standby&load_balance_hosts=random
```

| Cách | Ưu | Nhược |
|---|---|---|
| Hai connection pool trong app (primary, replica) | Rõ ràng, quyết định theo từng use case | Lập trình viên phải chọn đúng |
| `target_session_attrs` của driver | Không cần proxy, tự tìm primary sau failover | Chỉ kiểm tra lúc mở kết nối |
| Proxy (HAProxy + health check, pgpool-II) | App không biết topology | Proxy phân loại SQL dễ sai với function có ghi |

PostgreSQL không tự chuyển `SELECT` sang replica, và PgBouncer không tách đọc/ghi. Xem [chương connection management](../08-connection-management/02-pgbouncer-session-vs-transaction-vs-statement-pooling.md).

Nên ghi log node nào phục vụ mỗi query để truy vết khi có báo cáo "dữ liệu không khớp".

## 6. Lỗi thường gặp

- ❌ Route mọi `SELECT`/GET sang replica. ✅ Mặc định primary, chuyển từng query đã rà soát.
- ❌ Thêm replica "để scale đọc" mà không audit query hiện có. ✅ Liệt kê các luồng claim, check-then-act trước.
- ❌ Dashboard không ghi mốc thời gian dữ liệu. ✅ Hiển thị "tính tới HH:mm".
- ❌ Sticky read theo thời gian rồi coi là đảm bảo. ✅ Cần đảm bảo thật thì dùng LSN.
- ❌ Không có đường lui khi replica chết hoặc trễ. ✅ Loại replica vượt ngưỡng lag khỏi pool, nhưng tính xem primary có chịu nổi tải dồn về không.

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào route query đọc sang replica?
> Khi query không phụ thuộc ghi vừa xảy ra, không dùng để quyết định ghi tiếp, và nghiệp vụ chịu được trễ. Còn lại về primary, hoặc dùng cơ chế chờ LSN.

> [!question]- Làm read-your-writes với replica thế nào?
> Theo mức tăng dần: `RETURNING`, sticky read, lưu LSN và so `pg_last_wal_replay_lsn()`, `WAIT FOR LSN` (PG19), `remote_apply`.

> [!question]- Đọc trong `REPEATABLE READ` trên replica có nhất quán không?
> Nhất quán trong transaction (một snapshot), nhưng snapshot đó vẫn là quá khứ so với primary. Nhất quán khác với tươi. Ngoài ra hot standby không hỗ trợ `SERIALIZABLE`.

## Tham khảo

- [Hot Standby](https://www.postgresql.org/docs/current/hot-standby.html)
- [WAIT](https://www.postgresql.org/docs/19/sql-wait.html)
- [synchronous_commit](https://www.postgresql.org/docs/current/runtime-config-wal.html#GUC-SYNCHRONOUS-COMMIT)
- [libpq connection strings](https://www.postgresql.org/docs/current/libpq-connect.html)

---

⬅️ Bài trước: [Replication lag, slot và backpressure](02-replication-lag-slots-and-backpressure.md) · ➡️ Bài sau: [Failover, promotion và HA](04-failover-promotion-and-ha-trade-offs.md)
