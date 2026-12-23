---
title: "Prepared statement, session state và pooling"
status: done
---

# Prepared statement, session state và pooling

> [!summary] Tóm tắt 30 giây
> - Quy tắc: state nào **sống lâu hơn một transaction** và gắn với server connection thì không an toàn dưới transaction pooling.
> - Rủi ro gồm cả hai chiều: state **biến mất** với bạn, và state **rò sang** client khác.
> - Protocol-level prepared statement **dùng được** từ PgBouncer 1.21 khi `max_prepared_statements > 0` (mặc định 200 từ 1.24). `PREPARE` viết bằng SQL thì không.
> - Thay thế an toàn: `SET LOCAL`, `pg_advisory_xact_lock`, `ON COMMIT DROP`.

## Mục lục

- [1. Bảng tương thích](#1-bảng-tương-thích)
- [2. Vì sao state bị mất hoặc rò rỉ](#2-vì-sao-state-bị-mất-hoặc-rò-rỉ)
- [3. Prepared statement](#3-prepared-statement)
- [4. SET và search_path](#4-set-và-search_path)
- [5. Temp table](#5-temp-table)
- [6. Advisory lock](#6-advisory-lock)
- [7. LISTEN, NOTIFY và cursor](#7-listen-notify-và-cursor)
- [8. Rà soát trước khi bật transaction pooling](#8-rà-soát-trước-khi-bật-transaction-pooling)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Bảng tương thích

"Trực tiếp" và "session" giống nhau: mọi thứ đều chạy.

| Tính năng | Session | Transaction | Thay thế dưới transaction pooling |
|---|---|---|---|
| Protocol-level prepared statement | ✅ | ✅ cần `max_prepared_statements > 0` | |
| `PREPARE`, `EXECUTE`, `DEALLOCATE` bằng SQL | ✅ | ❌ | Dùng prepared statement của driver |
| `SET`, `RESET` mức session | ✅ | ❌ (trừ parameter được track) | `SET LOCAL`, `ALTER ROLE ... SET` |
| `SET LOCAL`, `set_config(..., true)` | ✅ | ✅ | |
| Temp table `ON COMMIT DROP` | ✅ | ✅ | |
| Temp table `ON COMMIT PRESERVE ROWS` / `DELETE ROWS` | ✅ | ❌ | Bảng thường hoặc bảng `UNLOGGED` có cột `batch_id` |
| `pg_advisory_lock` | ✅ | ❌ | `pg_advisory_xact_lock` |
| `pg_advisory_xact_lock` | ✅ | ✅ | |
| `LISTEN` | ✅ | ❌ | Connection riêng hoặc pool session |
| `NOTIFY` | ✅ | ✅ | |
| Cursor không `WITH HOLD` (trong transaction) | ✅ | ✅ | |
| Cursor `WITH HOLD` | ✅ | ❌ | Keyset pagination |
| `LOAD` | ✅ | ❌ | `session_preload_libraries` |

## 2. Vì sao state bị mất hoặc rò rỉ

```mermaid
sequenceDiagram
    participant A as Client A
    participant PB as PgBouncer
    participant S as server conn S
    participant B as Client B
    A->>PB: SET search_path = tenant_42
    PB->>S: chạy trên S
    Note over PB,S: Câu lệnh xong, S về pool nhưng vẫn giữ setting
    B->>PB: SELECT * FROM invoices
    PB->>S: chạy trên S
    Note over B,S: B đọc nhầm schema của tenant 42
    A->>PB: SELECT * FROM invoices
    Note over A,PB: A có thể rơi vào connection khác, không còn search_path
```

`server_reset_query` (`DISCARD ALL`) **không chạy** trong transaction pooling, nên không có ai dọn giúp.

Tự thấy hiệu ứng bằng hai phiên `psql` (mỗi phiên đóng vai một server connection):

```sql
-- phiên 1
PREPARE s1 AS SELECT 1;
CREATE TEMP TABLE staging(i int);
-- phiên 2
EXECUTE s1;               -- ERROR:  prepared statement "s1" does not exist
SELECT * FROM staging;    -- ERROR:  relation "staging" does not exist
```

## 3. Prepared statement

Có ba thứ cùng được gọi là "prepared statement":

| Loại | Cơ chế | Transaction pooling |
|---|---|---|
| SQL-level | `PREPARE x AS ...` là một câu SQL | ❌ PgBouncer chuyển thẳng, không theo dõi |
| Protocol-level | Driver gửi message `Parse`, `Bind`, `Execute` | ✅ PgBouncer 1.21+ theo dõi |
| Client-side (giả lập) | Driver tự nội suy tham số vào SQL | ✅ Không có state phía server, mất lợi ích dùng lại plan |

Với `max_prepared_statements > 0`, PgBouncer ghi nhớ statement của từng client, đặt tên nội bộ `PGBOUNCER_<id>`, và khi client `Execute` trên một server connection chưa có statement đó thì tự `Parse` trước. Mỗi server connection giữ một cache LRU đúng bằng giá trị này.

```mermaid
sequenceDiagram
    participant C as Client
    participant PB as PgBouncer
    participant A as server conn A
    participant B as server conn B
    C->>PB: Parse stmt_1
    PB->>A: Parse PGBOUNCER_1
    C->>PB: Bind và Execute stmt_1 (transaction sau)
    Note over PB,B: B chưa có PGBOUNCER_1
    PB->>B: Parse PGBOUNCER_1
    PB->>B: Bind và Execute
    B-->>C: kết quả
```

Lưu ý:

- Sau migration làm đổi kiểu cột trả về, có thể gặp `cached plan must not change result type`. Chạy `RECONNECT` trên admin console sau migration.
- `DEALLOCATE ALL` và `DISCARD ALL` được PgBouncer nhận biết. `DEALLOCATE tên` viết bằng SQL thì không.
- `max_prepared_statements = 0` là tắt. Khi đó driver dùng named statement sẽ gặp `prepared statement "..." does not exist`.

Cấu hình driver:

| Driver | Ghi chú |
|---|---|
| PgJDBC | PgBouncer cũ hoặc tắt hỗ trợ: thêm `prepareThreshold=0` |
| psycopg 3 | Cần PgBouncer 1.22+ và `max_prepared_statements > 0`, libpq 17+. Thiếu libpq 17 thì đặt `prepared_max = None`, hoặc tắt hẳn bằng `prepare_threshold=None` |
| asyncpg | PgBouncer cũ hoặc `max_prepared_statements = 0`: đặt `statement_cache_size=0` |
| node-postgres | Chỉ tạo named statement khi query có `name` |
| PHP PDO | `PDO::ATTR_EMULATE_PREPARES = true` để giả lập phía client |
| Npgsql | Mặc định không auto-prepare. Sau PgBouncer nên cân nhắc `No Reset On Close=true` |

## 4. SET và search_path

`SET LOCAL` hết hiệu lực khi transaction kết thúc:

```sql
BEGIN;
SET LOCAL search_path = tenant_42;
SHOW search_path;          -- tenant_42
COMMIT;
SHOW search_path;          -- "$user", public

BEGIN;
SET search_path = tenant_42;
COMMIT;
SHOW search_path;          -- tenant_42, còn nguyên trên connection này
```

Truyền ngữ cảnh tenant cho Row Level Security:

```sql
BEGIN;
SELECT set_config('app.tenant_id', '42', true);   -- true nghĩa là chỉ trong transaction
-- các query của request
COMMIT;
SELECT '[' || current_setting('app.tenant_id', true) || ']';   -- []
```

**Parameter được PgBouncer track** thì khác: PgBouncer nhớ giá trị của từng client và khôi phục lên server connection được gán. Danh sách mặc định gồm `client_encoding`, `DateStyle`, `IntervalStyle`, `TimeZone`, `standard_conforming_strings`, `application_name`, `scram_iterations`, `session_authorization`, và từ 1.26 thêm `default_transaction_read_only`, `search_path`.

- `search_path` chỉ track được với **PostgreSQL 18 trở lên**, vì server cũ không báo giá trị này cho client. 1.26.1 ghi nhận việc track `search_path` phát sinh một số lỗi báo về, nên đừng coi nó là lý do để dùng `SET search_path` thoải mái.
- `statement_timeout`, `lock_timeout`, `work_mem` không được báo về nên không track được. Đặt ở role hoặc dùng `SET LOCAL`:

```sql
ALTER ROLE app_user SET statement_timeout = '5s';   -- áp khi server connection đăng nhập

BEGIN;
SET LOCAL work_mem = '256MB';
-- query nặng
COMMIT;
```

Đổi `ALTER ROLE ... SET` chỉ áp cho connection **mới**, chạy `RECONNECT` để PgBouncer thay connection cũ.

## 5. Temp table

❌ Mỗi bước là một transaction:

```sql
BEGIN;
CREATE TEMP TABLE staging (id bigint, payload jsonb);
COMMIT;
-- transaction sau có thể ở connection khác
INSERT INTO staging VALUES (1, '{}');     -- relation "staging" does not exist
```

✅ Gói gọn trong một transaction:

```sql
BEGIN;
CREATE TEMP TABLE staging (i int) ON COMMIT DROP;
INSERT INTO staging VALUES (1);
SELECT count(*) FROM staging;             -- 1
COMMIT;
SELECT to_regclass('pg_temp.staging');    -- NULL, bảng đã bị xoá
```

Công việc kéo dài nhiều request thì dùng bảng thường có cột định danh phiên (`batch_id`) và dọn định kỳ.

## 6. Advisory lock

❌ Lock mức session không nhả khi `COMMIT`:

```sql
BEGIN;
SELECT pg_advisory_lock(12345);
COMMIT;

SELECT locktype, objid, granted FROM pg_locks
WHERE locktype = 'advisory' AND pid = pg_backend_pid();
--  advisory | 12345 | t     vẫn đang giữ
```

Dưới transaction pooling, server connection giữ lock quay về pool. Client khác mượn nó sẽ "thừa hưởng" lock (advisory lock cho phép cùng session lấy lại nhiều lần, nên họ tưởng mình vừa lấy được). Lệnh `pg_advisory_unlock` của bạn có thể chạy trên connection khác, trả `false`, và lock treo đến khi connection bị đóng.

✅ Lock mức transaction:

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('daily_report_job'));
-- làm việc
COMMIT;      -- tự nhả
```

Job không được chạy trùng nhưng dài hơn một transaction hợp lý: dùng bảng lease (`locked_until`), hoặc cho job đó đi qua pool session.

## 7. LISTEN, NOTIFY và cursor

`LISTEN` đăng ký trên **một backend**. Dưới transaction pooling, thông báo đến backend đó trong khi client không còn gắn với nó, nên tin bị mất. `NOTIFY` chỉ là gửi đi nên dùng được.

```ini
[databases]
shop        = host=10.0.0.10 dbname=shop
shop_listen = host=10.0.0.10 dbname=shop pool_mode=session pool_size=2
```

Cursor thường (`DECLARE ... CURSOR` trong `BEGIN ... COMMIT`) an toàn vì cả transaction ở trên một connection. `WITH HOLD` sống sau `COMMIT` nên không an toàn.

```sql
BEGIN;
DECLARE c CURSOR FOR SELECT id FROM orders ORDER BY id;
FETCH 1000 FROM c;
COMMIT;
```

Công cụ dựa trên session (một số trình migration giữ advisory lock, `pg_dump` dùng nhiều `SET`) nên kết nối **thẳng** vào PostgreSQL hoặc qua pool session.

## 8. Rà soát trước khi bật transaction pooling

Tìm trong code và cả trong function của database:

```bash
grep -rniE "\bSET (SESSION )?(search_path|statement_timeout|role|app\.)|pg_(try_)?advisory_lock|CREATE (GLOBAL |LOCAL )?TEMP|\bLISTEN\b|WITH HOLD|\bPREPARE\b" src/
```

- Kiểm tra ORM: có chạy `SET` lúc mở connection không, có dùng named prepared statement không.
- Test với `default_pool_size` **nhỏ** (ví dụ 2) và nhiều client song song. Pool rộng và ít tải thường vô tình trả lại đúng connection cũ (PgBouncer dùng lại theo LIFO) nên lỗi không lộ.

| Lỗi quan sát được | Nghi ngờ đầu tiên |
|---|---|
| `prepared statement "..." does not exist` hoặc `already exists` | `max_prepared_statements = 0`, hoặc `PREPARE` bằng SQL |
| `relation "..." does not exist` với temp table | Temp table vượt transaction |
| Query trả dữ liệu sai schema hoặc sai tenant | `SET` session bị rò rỉ |
| Job "khoá" mà vẫn chạy trùng, hoặc kẹt mãi | Advisory lock session |
| Không nhận được thông báo | `LISTEN` qua transaction pool |

## 9. Câu hỏi phỏng vấn

> [!question]- Ứng dụng dùng `LISTEN`/`NOTIFY` có dùng transaction pooling được không?
> `NOTIFY` thì được, `LISTEN` thì không, vì việc nghe gắn với một backend cụ thể. Cho phần nghe đi qua pool session hoặc nối thẳng, phần còn lại vẫn dùng transaction pool.

> [!question]- PgBouncer transaction mode có hỗ trợ prepared statement không?
> Có với protocol-level, từ 1.21 khi `max_prepared_statements > 0`, mặc định 200 từ 1.24. Không với `PREPARE`/`EXECUTE` viết bằng SQL.

> [!question]- Vì sao lỗi loại này ít lộ ở môi trường test?
> Ít client đồng thời thì các transaction liên tiếp thường được cấp lại đúng server connection, nên state "tình cờ" còn đó. Tải thật mới làm connection xáo trộn.

## Tham khảo

- [PgBouncer: Features, bảng tương thích SQL](https://www.pgbouncer.org/features.html)
- [PgBouncer: max_prepared_statements và track_extra_parameters](https://www.pgbouncer.org/config.html)
- [PgBouncer: FAQ](https://www.pgbouncer.org/faq.html)
- [PostgreSQL: SET](https://www.postgresql.org/docs/current/sql-set.html)
- [PostgreSQL: Advisory Locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
- [psycopg 3: Prepared statements](https://www.psycopg.org/psycopg3/docs/advanced/prepare.html)

Xem thêm: [Row, table và advisory lock](../04-concurrency-and-locking/02-row-table-and-advisory-locks.md).

---

⬅️ Bài trước: [Pool sizing, queueing và backpressure](03-pool-sizing-queueing-and-backpressure.md) · ➡️ Bài sau: [Failover, timeout và anti-pattern](05-failover-timeouts-and-connection-management-anti-patterns.md)
