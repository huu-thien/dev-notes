---
title: "Pool sizing, queueing và backpressure"
status: done
---

# Pool sizing, queueing và backpressure

> [!summary] Tóm tắt 30 giây
> - Pool size tính theo **năng lực của database**, không theo số thread hay số request của ứng dụng.
> - Điểm bắt đầu thường dùng: khoảng `2 × số core` cho workload ngắn, rồi **đo** và chỉnh.
> - Request dư phải chờ ở đâu đó. Chờ ở pool, có timeout, là backpressure lành mạnh.
> - Cộng connection của **mọi instance**, mọi pool, không nhìn từng cái.
> - Workload dài (report) phải có pool riêng.

## Mục lục

- [1. Năm khái niệm hay bị gộp lẫn](#1-năm-khái-niệm-hay-bị-gộp-lẫn)
- [2. Hàng đợi nằm ở đâu](#2-hàng-đợi-nằm-ở-đâu)
- [3. Ước lượng pool size](#3-ước-lượng-pool-size)
- [4. Tính tổng trên toàn hệ thống](#4-tính-tổng-trên-toàn-hệ-thống)
- [5. Hai tầng pool](#5-hai-tầng-pool)
- [6. Backpressure](#6-backpressure)
- [7. Ba tình huống thực tế](#7-ba-tình-huống-thực-tế)
- [8. Chẩn đoán theo triệu chứng](#8-chẩn-đoán-theo-triệu-chứng)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Năm khái niệm hay bị gộp lẫn

| Khái niệm | Là gì | Đo ở đâu |
|---|---|---|
| App concurrency | Số request ứng dụng đang xử lý, chưa chắc đang dùng database | Metric ứng dụng |
| Active DB work | Số backend đang chạy query | `pg_stat_activity` với `state = 'active'` |
| Idle connections | Connection mở nhưng không làm gì | `state = 'idle'` |
| Queued requests | Request đang chờ được cấp connection | Pool ứng dụng, `SHOW POOLS` cột `cl_waiting` |
| Saturated database | CPU hoặc IO đã hết, thêm việc chỉ làm tất cả chậm hơn | CPU, IO, `wait_event` |

Pool size hợp lý giữ **active DB work** sát năng lực database. Phần vượt quá trở thành **queued requests**, và đó là hành vi mong muốn.

## 2. Hàng đợi nằm ở đâu

```mermaid
flowchart LR
    R["Request"] --> Q1["Hàng đợi worker hoặc pool của app"]
    Q1 --> Q2["Hàng đợi PgBouncer, cl_waiting"]
    Q2 --> DB["Backend đang chạy query"]
    DB --> Q3["Chờ lock hoặc IO bên trong database"]
    Q3 --> Done["Xong, trả connection"]
```

```mermaid
sequenceDiagram
    participant App as App (100 request)
    participant Pool as Pool (20 server conn)
    participant DB as PostgreSQL (16 core)
    App->>Pool: 100 request xin connection
    Pool->>DB: 20 request chạy ngay
    Note over Pool: 80 request xếp hàng, chưa chạm database
    DB-->>Pool: một query xong
    Pool->>DB: request kế tiếp trong hàng
    Note over App,DB: Database không bao giờ thấy quá 20 query cùng lúc
```

## 3. Ước lượng pool size

**Cách 1, theo phần cứng.** PostgreSQL wiki đưa công thức khởi điểm:

```text
active connections ≈ (số core × 2) + số ổ đĩa hiệu dụng
```

Công thức ra đời thời ổ đĩa quay. Trên SSD và cloud storage, coi nó là con số để **bắt đầu đo**, không phải đáp án. Máy 8 core: thử quanh 16 đến 20.

**Cách 2, theo tải (định luật Little).**

```text
connection cần = số transaction mỗi giây × thời gian giữ connection (giây)
```

| Tải | Thời gian giữ connection | Connection bận trung bình |
|---|---|---|
| 500 TPS | 10 ms | 5 |
| 500 TPS | 100 ms | 50 |
| 2000 TPS | 20 ms | 40 |

Thời gian giữ connection trong transaction pooling là **cả transaction**, gồm cả lúc ứng dụng đang tính toán hoặc gọi API ngoài giữa hai câu lệnh.

❌ Gọi dịch vụ ngoài trong transaction:

```js
await client.query('BEGIN');
await client.query('UPDATE orders SET status = $1 WHERE id = $2', ['paying', id]);
await paymentProvider.charge(id);          // 2 giây giữ connection và row lock
await client.query('COMMIT');
```

✅ Tách thành hai transaction ngắn, lời gọi ngoài nằm giữa (kèm idempotency key, xem [bài 05](05-failover-timeouts-and-connection-management-anti-patterns.md)):

```js
await db.query(`UPDATE orders SET status = 'paying' WHERE id = $1 AND status = 'new'`, [id]);
await paymentProvider.charge(id, { idempotencyKey: `order-${id}` });
await db.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [id]);
```

**Cách 3, đo.** Chạy load test với vài mức pool, lấy mức mà tăng thêm không còn tăng TPS. Số liệu chỉ đọc ở [bài 01](01-why-connections-are-expensive-in-postgres.md#5-quá-nhiều-backend-active-làm-chậm-database): trên máy 4 core, đỉnh quanh 16 client, 90 client chỉ còn chưa tới một nửa.

```mermaid
flowchart TD
    Q1{"Query dài hay ngắn?"}
    Q1 -->|Ngắn, vài ms| S["Bắt đầu quanh 2 lần số core, đo rồi chỉnh"]
    Q1 -->|Dài, vài giây| L["Pool riêng, nhỏ, có statement_timeout riêng"]
    S --> Q2{"Tăng pool mà TPS không tăng?"}
    Q2 -->|Đúng| Stop["Dừng. Tối ưu query hoặc tăng tài nguyên"]
    Q2 -->|Sai, CPU còn rảnh| Up["Tăng từng bước nhỏ"]
```

## 4. Tính tổng trên toàn hệ thống

Ràng buộc cần giữ:

```text
Σ (số instance × pool mỗi instance) + admin + migration + giám sát + replication
  ≤ max_connections - slot dự phòng
```

Walsender dùng `max_wal_senders`, tách khỏi `max_connections`. Autovacuum worker cũng tính riêng.

Với PgBouncer:

```text
server connection tối đa ≈ Σ theo cặp (user, database) của pool_size + reserve_pool_size
                           × số tiến trình PgBouncer
```

Chặn trên bằng `max_db_connections`. Nhớ rằng trần này áp cho **từng tiến trình**: hai PgBouncer với `max_db_connections = 40` có thể mở 80 connection.

Autoscaling là bẫy hay gặp:

```text
Trước: 10 worker × 20 = 200 connection tiềm năng, database 16 core
Scale: 30 worker × 20 = 600, throughput không tăng, còn giảm
Sửa:   giới hạn tổng ở PgBouncer (ví dụ 40), hoặc 30 worker × 2
```

## 5. Hai tầng pool

```mermaid
flowchart LR
    subgraph I1["instance 1"]
        P1["pool app, max 10"]
    end
    subgraph I2["instance N"]
        P2["pool app, max 10"]
    end
    P1 --> PB["PgBouncer, pool_size 30"]
    P2 --> PB
    PB --> DB[("PostgreSQL")]
```

| Tầng | Lợi ích | Cần để ý |
|---|---|---|
| Pool trong app (HikariCP, `pg.Pool`, Npgsql) | Tránh connect lại, giới hạn concurrency mỗi instance | Tổng nhân theo số instance |
| PgBouncer | Giới hạn tổng tập trung, gộp nhiều service | Thêm thành phần cần vận hành và giám sát |

Dùng cả hai là bình thường: pool app nhỏ, `idle timeout` của pool app ngắn hơn `client_idle_timeout` hoặc timeout của load balancer để không cầm connection đã chết.

```js
const pool = new Pool({
  host: 'pgbouncer.internal',        // tên giả
  port: 6432,
  max: 10,
  connectionTimeoutMillis: 2000,     // chờ lấy connection tối đa 2 giây
  idleTimeoutMillis: 30000,
});
```

## 6. Backpressure

Không thiết kế nào loại bỏ được quá tải. Câu hỏi đúng là quá tải nên dồn vào đâu.

| | Chờ ở pool | Dồn vào database |
|---|---|---|
| Số query đang chạy | Bị chặn trên | Không giới hạn tới `max_connections` |
| Query rẻ | Vẫn nhanh khi tới lượt | Chậm theo tất cả |
| Tín hiệu cho client | Timeout rõ ràng, có thể trả 503 | Chậm dần, khó đoán |
| Phục hồi sau burst | Nhanh | Lâu, dễ kéo theo retry storm |

Ba van cần có:

1. **Giới hạn chờ**: `query_wait_timeout` của PgBouncer (mặc định 120 giây, thường quá dài cho API, cân nhắc vài giây) hoặc acquire timeout của pool app.
2. **Giới hạn chạy**: `statement_timeout`, `transaction_timeout` (PostgreSQL 17+).
3. **Từ chối sớm**: hàng đợi ứng dụng có độ dài tối đa, trả 429 hoặc 503 thay vì nhận vô hạn.

`reserve_pool_size` cho pool nới thêm một ít khi có client chờ quá `reserve_pool_timeout`. Nó dành cho đột biến ngắn, không phải chỗ chữa pool quá nhỏ.

## 7. Ba tình huống thực tế

**Burst vào API orders.**

```text
Bình thường: 50 request/giây × 20 ms = 1 connection bận
Flash sale:  2000 request/giây × 20 ms = 40 connection bận
Pool 30:     xử lý được 30 / 0,02 = 1500 request/giây
             mỗi giây dư 500 request xếp hàng, sau 4 giây hàng dài 2000,
             request mới chờ hơn 1 giây
```

Burst **ngắn** thì hàng đợi hấp thụ được. Burst **kéo dài** quá năng lực thì hàng đợi tăng mãi, lúc đó cần timeout và từ chối bớt, hoặc tăng năng lực thật.

**Report dùng chung pool với API.**

```sql
SELECT tenant_id, count(*)
FROM activity_logs
WHERE created_at >= now() - interval '90 days'
GROUP BY tenant_id;                      -- chạy 30 giây
```

Năm report như vậy chiếm 5 trong 20 connection suốt 30 giây, hai mươi report chiếm hết. API vài mili giây phải đợi. Sửa bằng pool riêng:

```ini
[databases]
shop     = host=10.0.0.10 dbname=shop pool_size=20
shop_rpt = host=10.0.0.10 dbname=shop pool_size=3
```

**Đăng ký thêm worker để xử lý backlog.** Tăng worker nhanh hơn chỉ khi database còn dư năng lực. Nếu nút thắt là lock trên cùng vài dòng, worker thêm chỉ chờ nhau.

## 8. Chẩn đoán theo triệu chứng

| Triệu chứng | Hàng đợi ở đâu | Kiểm tra | Hướng xử lý |
|---|---|---|---|
| Timeout khi xin connection, CPU database thấp | Pool | `cl_waiting`, `maxwait` | Tìm transaction dài, `idle in transaction`, rồi mới tăng pool |
| CPU 100%, query đơn giản cũng chậm | Trong database | Số `active` so với core | Giảm pool, tối ưu query |
| Nhiều backend `wait_event_type = 'Lock'` | Chờ lock | `pg_blocking_pids(pid)` | Rút ngắn transaction, sửa thứ tự khoá |
| Scale worker mà không nhanh hơn | Tổng connection quá lớn | Cộng toàn hệ thống | Trần chung ở pooler |
| Tăng pool 20 lên 100 không đỡ | Database đã bão hoà | TPS trước và sau | Index, query, phần cứng |

Truy vấn xem ai đang chặn ai:

```sql
SELECT pid, state, wait_event_type, wait_event, pg_blocking_pids(pid) AS blocked_by
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
ORDER BY pid;
```

```text
 pid  | state  | wait_event_type | wait_event | blocked_by
------+--------+-----------------+------------+------------
 5597 | active | Timeout         | PgSleep    | {}
 5603 | active | Lock            | relation   | {5597}
```

Backend 5603 đang `active` nhưng thực ra đứng chờ 5597. Phía PgBouncer, `SHOW POOLS` với `cl_waiting` và `maxwait` tăng đều nghĩa là pool không theo kịp.

## 9. Lỗi thường gặp

- ❌ Pool size bằng số worker thread. ✅ Theo năng lực database.
- ❌ Mỗi instance tự chọn pool, không ai cộng tổng. ✅ Ghi ngân sách connection cho từng service.
- ❌ Tăng pool để chữa query thiếu index. ✅ Xem `EXPLAIN` trước.
- ❌ Chờ connection vô hạn. ✅ Luôn có acquire timeout.
- ❌ `min_pool_size` hoặc `minimumIdle` lớn ở hàng chục instance. ✅ Giữ sẵn ít connection.

## 10. Câu hỏi phỏng vấn

> [!question]- Pool size nên đặt bao nhiêu?
> Theo năng lực database: bắt đầu khoảng 2 lần số core cho query ngắn, kiểm lại bằng `TPS × thời gian giữ connection`, rồi load test để tìm điểm mà tăng thêm không còn lợi. Tách pool cho workload dài và cộng tổng trên mọi instance.

> [!question]- Pool nhỏ hơn số request đồng thời có phải lỗi không?
> Không. Request dư chờ ở pool là cách bảo vệ database, miễn là có timeout và hàng đợi không tăng vô hạn.

> [!question]- 1000 TPS, mỗi transaction giữ connection 50 ms thì cần bao nhiêu connection?
> Trung bình `1000 × 0,05 = 50`. Nếu database 8 core không chạy nổi 50 query cùng lúc thì phải rút ngắn transaction, vì tăng pool không giải quyết được.

## Tham khảo

- [PostgreSQL wiki: Number Of Database Connections](https://wiki.postgresql.org/wiki/Number_Of_Database_Connections)
- [HikariCP: About Pool Sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing)
- [PgBouncer: Configuration](https://www.pgbouncer.org/config.html)
- [PgBouncer: SHOW POOLS](https://www.pgbouncer.org/usage.html)

---

⬅️ Bài trước: [PgBouncer và các chế độ pooling](02-pgbouncer-session-vs-transaction-vs-statement-pooling.md) · ➡️ Bài sau: [Prepared statement, session state và pooling](04-prepared-statements-session-state-and-pooling-caveats.md)
