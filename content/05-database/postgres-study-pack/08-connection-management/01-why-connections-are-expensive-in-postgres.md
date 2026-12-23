---
title: "Vì sao connection trong PostgreSQL đắt"
status: done
---

# Vì sao connection trong PostgreSQL đắt

> [!summary] Tóm tắt 30 giây
> - Mỗi connection là một **backend process riêng** (process-per-connection), không phải một thread hay một object nhẹ.
> - Mở connection mới tốn vài mili giây (tạo process, TLS, xác thực, nạp catalog cache). Mở mới cho mỗi request có thể làm throughput giảm hàng chục lần.
> - Connection idle vẫn chiếm một slot trong `max_connections` (mặc định 100) và giữ bộ nhớ riêng.
> - Quá nhiều backend **active** so với số CPU core làm throughput **giảm**.
> - `max_connections` là trần an toàn, không phải cách scale. Cách scale là **pooling**.

## Mục lục

- [1. Mô hình process per connection](#1-mô-hình-process-per-connection)
- [2. Mở một connection tốn những gì](#2-mở-một-connection-tốn-những-gì)
- [3. Đo chi phí connection churn](#3-đo-chi-phí-connection-churn)
- [4. Bộ nhớ của một backend](#4-bộ-nhớ-của-một-backend)
- [5. Quá nhiều backend active làm chậm database](#5-quá-nhiều-backend-active-làm-chậm-database)
- [6. max_connections và các slot dự phòng](#6-max_connections-và-các-slot-dự-phòng)
- [7. Đọc pg_stat_activity](#7-đọc-pg_stat_activity)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Mô hình process per connection

Khi client kết nối, tiến trình cha `postmaster` tạo (trên Linux là `fork()`) một **backend process** dành riêng cho connection đó. Backend sống đến khi connection đóng và chỉ phục vụ đúng client ấy.

```mermaid
sequenceDiagram
    participant App as Ứng dụng
    participant PM as postmaster
    participant B1 as backend 1
    participant B2 as backend 2
    App->>PM: connect lần 1
    PM->>B1: fork
    App->>PM: connect lần 2
    PM->>B2: fork
    App->>B1: query (đi thẳng tới backend)
    App->>B2: query
    Note over B1,B2: Mỗi backend có catalog cache, session state và work_mem riêng
```

Nhìn thấy trực tiếp: hai phiên `psql` đang chạy thì có hai process `postgres:` con của postmaster (PID 1 trong container).

```text
PID  PPID    VSZ   RSS  COMMAND
  1     0   170m   26m  postgres
 54     1   170m  5488  postgres: checkpointer
 55     1   170m   76m  postgres: background writer
 57     1   170m  9176  postgres: walwriter
 58     1   172m  7308  postgres: autovacuum launcher
167     1   172m   14m  postgres: postgres be_pg2_conn [local] SELECT
168     1   172m   13m  postgres: postgres be_pg2_conn [local] SELECT
```

`RSS` gồm cả các trang **shared memory** (ví dụ `shared_buffers`) mà process đã chạm tới, nên cộng `RSS` của mọi backend sẽ **đếm trùng** nhiều lần.

## 2. Mở một connection tốn những gì

```mermaid
flowchart TD
    A["TCP handshake"] --> B["TLS handshake, nếu bật SSL"]
    B --> C["Xác thực, ví dụ SCRAM-SHA-256"]
    C --> D["postmaster fork một backend"]
    D --> E["Backend khởi tạo, nạp catalog cache"]
    E --> F["Sẵn sàng nhận query"]
```

`fork()` dùng cơ chế **copy-on-write**: kernel không sao chép toàn bộ bộ nhớ ngay, chỉ tạo bảng trang và sao chép trang nào bị ghi. Tổng chi phí thực tế thường từ vài mili giây tới vài chục mili giây, tuỳ TLS, khoảng cách mạng và cách xác thực. Con số này lớn hơn rất nhiều so với một câu `SELECT` theo primary key (dưới 1 ms).

Từ PostgreSQL 17, libpq hỗ trợ `sslnegotiation=direct` (bắt đầu TLS ngay sau TCP, bớt một lượt đi về). Nó giảm chi phí bắt tay, không làm mất chi phí tạo backend.

## 3. Đo chi phí connection churn

`pgbench -C` mở connection mới cho **mỗi transaction**. Đo trên container PostgreSQL 16.15, 4 CPU, kết nối qua Unix socket (không TLS, không mạng):

```bash
pgbench -i -s 10 be_pg2_conn
pgbench -n -S -c 4 -j 2 -T 10 be_pg2_conn      # giữ connection
pgbench -n -S -c 4 -j 2 -T 10 -C be_pg2_conn   # connect lại mỗi transaction
```

| Cách chạy | TPS | Latency trung bình | Ghi chú |
|---|---|---|---|
| Giữ connection | 17 811 | 0,225 ms | |
| `-C` | 436 | 9,169 ms | thời gian connect trung bình 4,429 ms |

Chênh khoảng **40 lần**, dù đây là trường hợp rẻ nhất (socket cục bộ). Con số tuyệt đối phụ thuộc máy, tỉ lệ mới là điều đáng nhớ.

❌ Mở và đóng connection trong mỗi request:

```js
app.get('/orders/:id', async (req, res) => {
  const client = new Client(config);
  await client.connect();           // trả giá fork + auth mỗi request
  const r = await client.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
  await client.end();
  res.json(r.rows[0]);
});
```

✅ Dùng pool sống cùng tiến trình:

```js
const pool = new Pool({ ...config, max: 10 });

app.get('/orders/:id', async (req, res) => {
  const r = await pool.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
  res.json(r.rows[0]);
});
```

## 4. Bộ nhớ của một backend

| Loại | Khi nào cấp phát | Ghi chú |
|---|---|---|
| Catalog cache, relation cache, plan cache | Tăng dần khi backend chạm bảng, index, function | Giữ đến khi connection đóng hoặc bị invalidate |
| Session state | Prepared statement, temp table, biến `SET` | Theo session |
| `work_mem` | Khi cần sort hoặc hash | Giới hạn **cho mỗi node** trong plan, không phải cho mỗi connection |
| `temp_buffers` | Khi dùng temp table | Theo session |

Đo một backend trước và sau khi nó đọc 500 bảng (Linux, `/proc/<pid>/smaps_rollup`):

| Thời điểm | RSS | Pss | Private_Dirty |
|---|---|---|---|
| Vừa connect | 12 408 kB | 2 808 kB | 1 268 kB |
| Sau khi đọc 500 bảng | 33 860 kB | 11 265 kB | 5 588 kB |

Không có một con số "mỗi connection tốn X MB" đúng cho mọi hệ thống. Ghi chú cũ hay nhắc "5 đến 10 MB mỗi process": đó là mức thường gặp, còn thực tế phụ thuộc số bảng, partition, index backend đã chạm và truy vấn đang chạy. Schema nhiều partition cộng connection sống lâu có thể khiến mỗi backend phình tới hàng trăm MB.

Muốn xem bộ nhớ của chính phiên đang dùng (từ PostgreSQL 14):

```sql
SELECT count(*), pg_size_pretty(sum(total_bytes)) AS total
FROM pg_backend_memory_contexts;
-- phiên mới mở: 118 context, 1291 kB
```

> [!note]
> `server_lifetime` của PgBouncer (mặc định 3600 giây) và `maxLifetime` của pool phía ứng dụng giúp tái tạo backend định kỳ, tránh cache phình mãi.

## 5. Quá nhiều backend active làm chậm database

Chạy `pgbench -S` (chỉ đọc) với số client tăng dần trên cùng container 4 CPU:

```bash
for c in 4 8 16 32 64 90; do pgbench -n -S -c $c -j 4 -T 10 be_pg2_conn; done
```

| Client | TPS | Latency trung bình |
|---|---|---|
| 4 | 34 585 | 0,116 ms |
| 8 | 35 467 | 0,226 ms |
| 16 | 43 342 | 0,369 ms |
| 32 | 38 828 | 0,824 ms |
| 64 | 26 766 | 2,391 ms |
| 90 | 18 843 | 4,776 ms |

Từ 16 client lên 90 client, TPS giảm hơn một nửa còn latency tăng khoảng 13 lần. `pgbench` chạy chung máy với server và máy đo là máy ảo dùng chung, nên hãy đọc **xu hướng**, đừng lấy con số làm chuẩn.

```mermaid
flowchart TD
    Burst["500 request cùng đến"] --> Active["500 backend active trên 8 core"]
    Active --> Switch["Context switch và tranh chấp lock nội bộ tăng"]
    Switch --> Slow["Mọi query chậm lại, kể cả query rẻ"]
    Slow --> Hold["Query giữ lock và connection lâu hơn"]
    Hold --> Active
```

Nguyên nhân: context switch, tranh chấp các cấu trúc trong shared memory (lock manager, buffer mapping, snapshot), cache CPU bị đẩy ra liên tục, và nhiều phiên cùng giữ `work_mem`.

Từ PostgreSQL 14, chi phí lấy snapshot khi có **nhiều connection idle** đã giảm đáng kể. Vấn đề đó nhẹ đi, nhưng slot, bộ nhớ và chi phí mở connection vẫn còn.

## 6. max_connections và các slot dự phòng

| Tham số | Mặc định | Ý nghĩa |
|---|---|---|
| `max_connections` | 100 | Tổng số connection tối đa. Đổi phải **restart**. Trên standby phải lớn hơn hoặc bằng primary |
| `superuser_reserved_connections` | 3 | Slot cuối chỉ dành cho superuser |
| `reserved_connections` | 0 | Từ PostgreSQL 16, slot dành cho thành viên role `pg_use_reserved_connections` |

Với mặc định, ứng dụng thường chỉ dùng được 97 slot. PostgreSQL cấp phát sẵn một số cấu trúc shared memory theo `max_connections`, nên tăng nó tốn thêm bộ nhớ ngay cả khi không ai kết nối.

Bức tranh quen thuộc khi có nhiều service:

```mermaid
flowchart LR
    S1["Service orders, 4 instance x pool 100"] --> DB[("PostgreSQL max_connections 350")]
    S2["Service users, 4 instance x pool 100"] --> DB
    S3["Service billing, 2 instance x pool 100"] --> DB
```

Nhu cầu tối đa là `(4 + 4 + 2) × 100 = 1000`, trần chỉ 350. Bình thường không sao vì pool chưa đầy, đến lúc tải cao thì connection thứ 351 trở đi bị từ chối.

Ngoài trần chung, có thể đặt trần theo role hoặc database để một service không chiếm hết:

```sql
CREATE ROLE app_report LOGIN CONNECTION LIMIT 2;
-- khi 2 connection đang mở, connection thứ 3 nhận:
-- FATAL:  too many connections for role "app_report"
ALTER DATABASE shop CONNECTION LIMIT 80;
```

## 7. Đọc pg_stat_activity

```sql
SELECT state, wait_event_type, count(*)
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY state, wait_event_type
ORDER BY count(*) DESC;
```

| `state` | Nghĩa | Đáng lo khi |
|---|---|---|
| `active` | Đang chạy câu lệnh (có thể đang chờ lock hoặc IO) | Nhiều hơn số core khá xa |
| `idle` | Rảnh, ngoài transaction | Chiếm phần lớn `max_connections` |
| `idle in transaction` | Đang giữ transaction mà không làm gì | Kéo dài: giữ lock, cản VACUUM |
| `idle in transaction (aborted)` | Transaction đã lỗi, chờ `ROLLBACK` | Ứng dụng quên rollback |

## 8. Lỗi thường gặp

| Triệu chứng | Cách hiểu vội | Điều thực sự nên kiểm tra |
|---|---|---|
| `FATAL: sorry, too many clients already` | Tăng `max_connections` | Churn, pool phía ứng dụng quá lớn, số instance vừa scale |
| Chậm khi tải tăng dù RAM còn nhiều | Thiếu phần cứng | Số backend `active` so với số core |
| 1000 connection, chỉ 20 `active` | Database quá tải | 980 connection idle: lỗi quản lý pool |
| Tăng 200 lên 1000 để hết timeout | Đã sửa xong | Burst sau sẽ có 800 backend tranh 16 core, lỗi chỉ đổi hình dạng |

❌ Tăng `max_connections` từ 100 lên 2000 khi gặp lỗi hết connection.

✅ Đặt pooler hoặc pool phía ứng dụng, giới hạn số backend active, rồi mới cân nhắc tăng nhẹ trần dựa trên số đo.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao không đặt `max_connections = 2000` cho chắc?
> Mỗi connection là một OS process có bộ nhớ riêng và PostgreSQL cấp phát shared memory theo `max_connections`. Trần cao không thêm CPU, RAM hay IO. Khi số backend active vượt xa số core, context switch và contention khiến throughput giảm. Giới hạn concurrency bằng pooling hiệu quả hơn.

> [!question]- Connection idle có miễn phí không?
> Không. Nó giữ một slot, bộ nhớ riêng (catalog cache đã nạp) và một process. Nó gần như không tốn CPU. Loại nguy hiểm hơn là `idle in transaction`, vì còn giữ lock và cản VACUUM.

> [!question]- `work_mem = 64MB` và 200 connection thì tối đa tốn bao nhiêu RAM?
> Không phải `200 × 64MB`. `work_mem` là giới hạn cho **mỗi thao tác** sort hoặc hash, một query có thể dùng nhiều lần, hash còn được nhân `hash_mem_multiplier`, và parallel worker có phần riêng. Vì vậy trần thực tế có thể cao hơn nhiều, nhưng chỉ backend đang chạy truy vấn cần sort hoặc hash mới dùng.

## Tham khảo

- [PostgreSQL: How connections are established](https://www.postgresql.org/docs/current/connect-estab.html)
- [PostgreSQL: Connections and Authentication](https://www.postgresql.org/docs/current/runtime-config-connection.html)
- [PostgreSQL: Resource consumption, bộ nhớ](https://www.postgresql.org/docs/current/runtime-config-resource.html)
- [PostgreSQL: pgbench](https://www.postgresql.org/docs/current/pgbench.html)

---

⬅️ Bài trước: [Backup, base backup và PITR](../07-replication-and-ha/05-backup-base-backup-and-point-in-time-recovery.md) · ➡️ Bài sau: [PgBouncer và các chế độ pooling](02-pgbouncer-session-vs-transaction-vs-statement-pooling.md)
