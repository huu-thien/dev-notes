---
title: "Failover, timeout và anti-pattern quản lý connection"
status: done
---

# Failover, timeout và anti-pattern quản lý connection

> [!summary] Tóm tắt 30 giây
> - Mỗi tầng timeout bảo vệ một thứ khác nhau. Tầng trong phải **ngắn hơn** tầng ngoài.
> - Mọi timeout phía PostgreSQL mặc định **tắt**. Đặt theo role, đừng đặt chung trong `postgresql.conf`.
> - Sau failover, connection cũ không tự biết. Cần timeout mạng, chọn đúng node, và retry có backoff cộng jitter.
> - Mất connection đúng lúc `COMMIT` thì **không biết** đã commit hay chưa. Chỉ idempotency mới xử lý được.

## Mục lục

- [1. Connection cũ sau failover](#1-connection-cũ-sau-failover)
- [2. Các tầng timeout](#2-các-tầng-timeout)
- [3. Thử các timeout của PostgreSQL](#3-thử-các-timeout-của-postgresql)
- [4. Chọn đúng node và phát hiện connection chết](#4-chọn-đúng-node-và-phát-hiện-connection-chết)
- [5. PgBouncer khi failover và switchover](#5-pgbouncer-khi-failover-và-switchover)
- [6. Retry và retry storm](#6-retry-và-retry-storm)
- [7. Không biết đã commit hay chưa](#7-không-biết-đã-commit-hay-chưa)
- [8. Anti-pattern](#8-anti-pattern)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Connection cũ sau failover

Sau khi promote (xem [failover và HA](../07-replication-and-ha/04-failover-promotion-and-ha-trade-offs.md)), connection trỏ tới primary cũ gặp một trong các tình huống:

| Tình trạng node cũ | Client thấy gì |
|---|---|
| Process PostgreSQL dừng | Lỗi ngay: connection bị đóng |
| Máy mất điện hoặc mất mạng | **Treo**, vì không có gói TCP nào báo đóng |
| Bị hạ xuống standby | `ERROR: cannot execute ... in a read-only transaction` |
| DNS chưa cập nhật | Kết nối lại vẫn vào địa chỉ cũ |
| Không bị cô lập (split brain) | Ghi **thành công** vào node sai. Phải chặn bằng fencing ở tầng HA |

```mermaid
sequenceDiagram
    participant App
    participant Pool
    participant Old as primary cũ
    participant New as primary mới
    App->>Pool: ghi payment
    Pool->>Old: gửi trên connection cũ
    Old--xPool: treo hoặc đứt
    Pool--xApp: lỗi, không rõ đã commit hay chưa
    App->>App: chờ theo backoff
    App->>Pool: thử lại với cùng idempotency key
    Pool->>New: connection mới
    New-->>App: kết quả
```

## 2. Các tầng timeout

| Tầng | Tham số | Mặc định | Khi hết hạn |
|---|---|---|---|
| Mở connection (libpq) | `connect_timeout` | chờ vô hạn, tính **cho từng host** | Thử host kế hoặc báo lỗi |
| Chờ connection từ pool app | ví dụ `connectionTimeoutMillis`, `connectionTimeout` | tuỳ thư viện | Lỗi phía app |
| Chờ server connection (PgBouncer) | `query_wait_timeout` | 120 s | Ngắt client |
| Chờ lock | `lock_timeout` | 0 (tắt) | Huỷ câu lệnh |
| Một câu lệnh | `statement_timeout` | 0 | Huỷ câu lệnh |
| Cả transaction | `transaction_timeout` (PostgreSQL **17+**) | 0 | **Đóng session** |
| Idle trong transaction | `idle_in_transaction_session_timeout` | 0 | Đóng session |
| Idle ngoài transaction | `idle_session_timeout` (14+) | 0 | Đóng session |
| Cả request nghiệp vụ | cấu hình ứng dụng | tuỳ | Huỷ request |

```mermaid
flowchart TD
    A["Request của ứng dụng, 5 s"] --> B["Chờ connection từ pool, 1 s"]
    A --> C["transaction_timeout, 4 s"]
    C --> D["statement_timeout, 3 s"]
    D --> E["lock_timeout, 500 ms"]
```

Nguyên tắc:

- `lock_timeout` nhỏ hơn `statement_timeout`. Đặt bằng hoặc lớn hơn thì `statement_timeout` luôn nổ trước, `lock_timeout` vô dụng.
- `transaction_timeout` phải dài hơn `statement_timeout` và `idle_in_transaction_session_timeout`, nếu không hai timeout kia không còn tác dụng.
- Tổng thời gian chờ pool cộng thời gian chạy (kể cả retry) phải nằm trong hạn của request.
- Phía client bỏ cuộc **không tự dừng** query trên server. Cần `statement_timeout`, hoặc gửi cancel. Trên Linux có thể bật `client_connection_check_interval` để server phát hiện client đã ngắt khi query còn đang chạy.

❌ Mọi thứ 30 giây:

```text
connect_timeout = 30s, statement_timeout = 30s, lock_timeout = 30s, request = 30s
-> request hết hạn cùng lúc với database, log chỉ thấy "timeout" mơ hồ
```

✅ Theo role:

```sql
ALTER ROLE api_user    SET statement_timeout = '3s';
ALTER ROLE api_user    SET lock_timeout = '500ms';
ALTER ROLE api_user    SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE report_user SET statement_timeout = '5min';
-- PostgreSQL 17+
ALTER ROLE api_user    SET transaction_timeout = '4s';
```

PgBouncer cũng có `query_timeout`, `idle_transaction_timeout`, `transaction_timeout` (từ 1.25), `client_idle_timeout` (từ 1.24). Chúng **ngắt client**, lỗi kém rõ ràng hơn so với để PostgreSQL huỷ, nên dùng làm lưới an toàn với giá trị lớn hơn phía server.

> [!warning]
> `idle_session_timeout` dễ gây lỗi với pooler và thư viện pool: connection nằm chờ trong pool bị server đóng. Tài liệu PostgreSQL khuyên chỉ bật cho phiên tương tác.

## 3. Thử các timeout của PostgreSQL

Chạy trên PostgreSQL 16.15:

```sql
SET statement_timeout = '200ms';
SELECT pg_sleep(1);
-- ERROR:  canceling statement due to statement timeout

-- một phiên khác đang giữ LOCK TABLE payments
SET lock_timeout = '500ms';
SELECT count(*) FROM payments;
-- ERROR:  canceling statement due to lock timeout

SET idle_in_transaction_session_timeout = '500ms';
BEGIN;
-- chờ 1,5 giây
SELECT 1;
-- FATAL:  terminating connection due to idle-in-transaction timeout

SET idle_session_timeout = '500ms';
-- chờ 1,5 giây
SELECT 1;
-- FATAL:  terminating connection due to idle-session timeout

SET transaction_timeout = '1s';
-- ERROR:  unrecognized configuration parameter "transaction_timeout"   (chưa có ở bản 16)
```

Khác biệt quan trọng cho ứng dụng: `ERROR` thì connection còn dùng được (rollback rồi đi tiếp), `FATAL` thì connection đã mất, pool phải bỏ nó đi.

## 4. Chọn đúng node và phát hiện connection chết

libpq (và nhiều driver dựa trên nó) nhận nhiều host:

```text
postgresql://db1:5432,db2:5432/shop?target_session_attrs=read-write&connect_timeout=3&keepalives_idle=30&keepalives_interval=10&keepalives_count=3&tcp_user_timeout=10000
```

| Tham số | Tác dụng |
|---|---|
| `target_session_attrs` | `any`, `read-write`, `read-only`, `primary`, `standby`, `prefer-standby` |
| `load_balance_hosts` | `disable` (mặc định, thử theo thứ tự) hoặc `random` (PostgreSQL 16+) |
| `connect_timeout` | Tính theo từng host: 2 host × 3 s có thể mất 6 s |
| `keepalives_*` | Phát hiện connection **idle** đã chết |
| `tcp_user_timeout` | Đóng connection khi dữ liệu gửi đi không được ACK quá lâu (đơn vị ms, chỉ nơi OS hỗ trợ) |
| `sslnegotiation=direct` | PostgreSQL 17+, cần `sslmode=require` trở lên |

Phía server có `tcp_keepalives_idle`, `tcp_keepalives_interval`, `tcp_keepalives_count`, `tcp_user_timeout` để dọn backend của client đã biến mất.

Kiểm tra node đang nói chuyện có phải primary không:

```sql
SELECT pg_is_in_recovery();   -- false là primary
```

Pool app nên có `maxLifetime` hữu hạn và kiểm tra connection trước khi cấp. Gặp lỗi read-only hoặc lỗi lớp `08` thì **bỏ** connection, không trả lại pool.

## 5. PgBouncer khi failover và switchover

PgBouncer **không tự phát hiện** failover và không chọn primary. Cần công cụ HA hoặc script tác động: đổi DNS, đổi `host=` rồi `RELOAD`, hoặc đổi đích của proxy phía sau rồi `RECONNECT`.

Switchover **có kế hoạch**:

```mermaid
sequenceDiagram
    participant Op as Script vận hành
    participant PB as PgBouncer
    participant DB as PostgreSQL
    Op->>PB: PAUSE shop
    Note over PB: chờ transaction đang chạy xong, client mới đứng đợi
    Op->>DB: switchover, chờ standby bắt kịp rồi promote
    Op->>PB: sửa host trong pgbouncer.ini
    Op->>PB: RELOAD
    Op->>PB: RESUME shop
```

- `PAUSE` đợi nhả hết server connection, nên transaction dài làm nó đứng lâu. Đặt `transaction_timeout`.
- `query_wait_timeout` phải dài hơn thời gian tạm dừng, nếu không client đang đợi bị ngắt.
- Không dùng `PAUSE` khi primary đã chết đột ngột và transaction đang treo: dùng `KILL` rồi `RESUME`, hoặc `RECONNECT`.
- Đổi DNS: PgBouncer cache theo `dns_max_ttl` (15 giây), bỏ qua TTL thật.
- Ở session pooling, `server_fast_close = 1` đóng connection ngay sau transaction hiện tại thay vì đợi client ngắt.
- Chính PgBouncer cũng là điểm chết đơn: chạy ít nhất hai instance.

## 6. Retry và retry storm

```mermaid
sequenceDiagram
    participant R as 1000 client
    participant S as Hệ thống đang hồi phục
    R->>S: lỗi, thử lại ngay
    S--xR: quá tải lần nữa
    R->>S: lại thử ngay
    S--xR: không bao giờ ổn định
```

Exponential backoff kèm **jitter** (chờ ngẫu nhiên) và giới hạn số lần:

```python
import random

def delays(attempts=5, base=0.1, cap=2.0, rng=random):
    """Full jitter: chờ ngẫu nhiên trong [0, min(cap, base * 2^n)]."""
    return [rng.uniform(0, min(cap, base * 2 ** n)) for n in range(attempts)]

rng = random.Random(1)
print([round(d, 3) for d in delays(rng=rng)])

# 1000 client cùng mất kết nối: lần retry đầu rơi vào bao nhiêu ô 10 ms?
for name, first in [("khong jitter", lambda: 0.1), ("full jitter", lambda: rng.uniform(0, 0.1))]:
    buckets = {}
    for _ in range(1000):
        b = int(first() * 100)
        buckets[b] = buckets.get(b, 0) + 1
    print(f"{name:13s} so o = {len(buckets):2d}, o dong nhat = {max(buckets.values())}")
```

```text
[0.013, 0.169, 0.306, 0.204, 0.793]
khong jitter  so o =  1, o dong nhat = 1000
full jitter   so o = 10, o dong nhat = 116
```

Không jitter thì 1000 client dội vào cùng một khoảnh khắc. Có jitter thì tải được trải ra.

Chỉ retry lỗi đáng retry:

| SQLSTATE | Lỗi | Retry? |
|---|---|---|
| `40001`, `40P01` | serialization failure, deadlock | Có, chạy lại **cả transaction** |
| lớp `08`, `57P01` | mất connection, server bị shutdown | Có, nếu thao tác idempotent |
| `25006` | ghi vào node read-only | Có, sau khi lấy connection mới tới primary |
| `53300` | too many connections | Có, backoff dài. Đây là dấu hiệu quá tải |
| `55P03` | lock timeout | Có thể, ít lần |
| `57014` | bị huỷ do statement timeout | Thường không, query sẽ lại chậm |
| lớp `23` | vi phạm ràng buộc | Không |

Khi quá tải kéo dài, dùng **circuit breaker** (tạm ngừng gọi) và tắt bớt tính năng phụ, không retry mù. Chỉ retry ở **một tầng**: ba tầng mỗi tầng thử 3 lần thành 27 lần.

## 7. Không biết đã commit hay chưa

```sql
BEGIN;
UPDATE payments SET status = 'succeeded' WHERE order_id = 456;
COMMIT;     -- mạng đứt ngay đây: server có thể đã commit mà ack không về
```

Thiết kế để chạy lại vẫn đúng, bằng một khoá duy nhất do client sinh **trước** lần gọi đầu:

```sql
CREATE TABLE payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        bigint  NOT NULL,
  idempotency_key text    NOT NULL UNIQUE,
  amount          numeric NOT NULL,
  status          text    NOT NULL
);

INSERT INTO payments (order_id, idempotency_key, amount, status)
VALUES (456, 'idem-abc123', 100, 'succeeded')
ON CONFLICT (idempotency_key) DO NOTHING
RETURNING id, status;
-- lần 1: 1 | succeeded
-- lần 2: (0 rows)

SELECT id, order_id, status FROM payments WHERE idempotency_key = 'idem-abc123';
-- 1 | 456 | succeeded
```

Lần 2 không trả dòng nào thì đọc lại theo khoá để lấy kết quả cũ. Side-effect bên ngoài (gọi cổng thanh toán, gửi email) cũng cần idempotency key của phía đó.

Cách bổ sung (PostgreSQL 13+): lấy transaction id trước khi `COMMIT`, sau đó hỏi trạng thái.

```sql
BEGIN;
SELECT pg_current_xact_id();        -- ứng dụng lưu lại, ví dụ 1234
COMMIT;
SELECT pg_xact_status('1234'::xid8); -- committed, aborted hoặc in progress
```

Cách này chỉ hữu ích khi hỏi đúng cluster còn giữ lịch sử đó. Với replication bất đồng bộ, primary mới có thể **không có** transaction đã commit trên node cũ.

## 8. Anti-pattern

| ❌ Anti-pattern | Hậu quả | ✅ Thay bằng |
|---|---|---|
| Mọi timeout cùng một con số | Lỗi mơ hồ | Timeout lồng nhau theo tầng |
| Không timeout | Request treo, pool cạn dần | Đặt ở cả client, pooler, server |
| Retry vô hạn, không backoff | Retry storm | Backoff, jitter, giới hạn lần |
| Mọi client reconnect cùng lúc | Dồn chi phí tạo backend vào node vừa lên | Jitter, pooler đứng giữa |
| Retry mọi loại lỗi | Làm quá tải nặng hơn | Phân loại theo SQLSTATE |
| Ghi thanh toán không idempotency | Trừ tiền hai lần | Unique key |
| Tin DNS đổi là xong | Connection cũ vẫn trỏ node cũ | `maxLifetime`, `RECONNECT`, `target_session_attrs` |
| Giữ transaction qua lời gọi ngoài | Giữ lock và connection | Transaction ngắn |
| Bắt lỗi rồi trả connection hỏng về pool | Lỗi lây sang request sau | Huỷ connection sau lỗi `FATAL` hoặc lớp `08` |

## 9. Câu hỏi phỏng vấn

> [!question]- Sau failover, ứng dụng cần làm gì ngoài reconnect?
> Bỏ connection cũ trong pool, bảo đảm kết nối mới vào đúng primary, retry với backoff và jitter, và xử lý các thao tác ghi có kết quả không xác định bằng idempotency key.

> [!question]- Vì sao `lock_timeout` phải nhỏ hơn `statement_timeout`?
> Nếu không, `statement_timeout` luôn kích hoạt trước, và lỗi trả về không cho biết nguyên nhân là chờ lock.

> [!question]- Client đã timeout, query trên server có dừng không?
> Không tự dừng. Cần `statement_timeout`, cancel request, hoặc `client_connection_check_interval`. Nếu không, retry sẽ chạy song song với bản cũ còn đang chạy.

## Tham khảo

- [PostgreSQL: Client Connection Defaults, các timeout](https://www.postgresql.org/docs/current/runtime-config-client.html)
- [PostgreSQL: libpq connection parameters](https://www.postgresql.org/docs/current/libpq-connect.html)
- [PostgreSQL: Error codes](https://www.postgresql.org/docs/current/errcodes-appendix.html)
- [PgBouncer: Usage, PAUSE, RECONNECT](https://www.pgbouncer.org/usage.html)
- [PgBouncer: FAQ, failover](https://www.pgbouncer.org/faq.html)
- [AWS Architecture Blog: Exponential Backoff And Jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/)

Xem thêm: [Upsert, race condition và pattern an toàn](../04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md).

---

⬅️ Bài trước: [Prepared statement, session state và pooling](04-prepared-statements-session-state-and-pooling-caveats.md) · ➡️ Bài sau: [Advanced SQL Patterns](../09-advanced-sql-patterns/README.md)
