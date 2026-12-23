---
title: "PgBouncer: session, transaction và statement pooling"
status: done
---

# PgBouncer: session, transaction và statement pooling

> [!summary] Tóm tắt 30 giây
> - PgBouncer đứng giữa ứng dụng và PostgreSQL: rất nhiều **client connection** dùng chung ít **server connection**.
> - Khác biệt giữa ba chế độ là **lúc nào server connection được trả về pool**: khi client ngắt (session), khi transaction kết thúc (transaction), khi câu lệnh kết thúc (statement).
> - Transaction pooling tiết kiệm nhất trong thực tế, đổi lại **không được dựa vào session state**.
> - Mặc định: `pool_mode = session`, `max_client_conn = 100`, `default_pool_size = 20`, cổng `6432`.
> - Bản mới nhất: **1.26.2** (2026-12-15, vá 10 CVE). Nên nâng cấp ngay.

> [!note] Phạm vi kiểm chứng
> Cấu hình và lệnh PgBouncer trong bài được đối chiếu với tài liệu chính thức, **chưa chạy thử** (máy kiểm chứng không có PgBouncer). Vì vậy bài không có output của PgBouncer.

## Mục lục

- [1. PgBouncer giải quyết việc gì](#1-pgbouncer-giải-quyết-việc-gì)
- [2. Ba chế độ pooling](#2-ba-chế-độ-pooling)
- [3. Đường đi của một transaction](#3-đường-đi-của-một-transaction)
- [4. Ví dụ 1000 client và 50 server connection](#4-ví-dụ-1000-client-và-50-server-connection)
- [5. Cài đặt](#5-cài-đặt)
- [6. Cấu hình pgbouncer.ini](#6-cấu-hình-pgbouncerini)
- [7. Xác thực và userlist.txt](#7-xác-thực-và-userlisttxt)
- [8. Chạy thử bằng Docker Compose](#8-chạy-thử-bằng-docker-compose)
- [9. Admin console](#9-admin-console)
- [10. Nâng cấp và chạy nhiều tiến trình](#10-nâng-cấp-và-chạy-nhiều-tiến-trình)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. PgBouncer giải quyết việc gì

Hệ thống có nhiều service, mỗi service nhiều instance, mỗi instance một pool lớn. Tổng nhu cầu dễ vượt `max_connections`, và phần lớn connection trong số đó đang idle (xem [bài 01](01-why-connections-are-expensive-in-postgres.md)).

```mermaid
flowchart LR
    subgraph Apps["Nhiều instance ứng dụng"]
        A1["app 1"]
        A2["app 2"]
        A3["app N"]
    end
    Apps -- "hàng nghìn client connection" --> PB["PgBouncer :6432"]
    PB -- "vài chục server connection" --> PG[("PostgreSQL :5432")]
```

PgBouncer giúp:

- **Giảm số backend thật** trên PostgreSQL.
- **Tái sử dụng** server connection, ứng dụng không phải trả giá `fork` cho mỗi lần connect.
- **Phục vụ hàng nghìn client** mà không tăng `max_connections`.
- **Điều tiết tải**: quá số server connection cho phép thì client xếp hàng thay vì đổ thẳng vào database.

PgBouncer **không** làm query chậm thành nhanh, không thay cho index, và không tăng năng lực xử lý của database.

## 2. Ba chế độ pooling

| Chế độ | Server connection được trả về pool khi | Dùng được | Không dùng được | Trường hợp dùng |
|---|---|---|---|---|
| `session` (mặc định) | Client ngắt kết nối | Mọi tính năng session | Không tiết kiệm khi client sống lâu | Ứng dụng cần session state, công cụ admin, giảm chi phí connect |
| `transaction` | `COMMIT` hoặc `ROLLBACK` | Transaction đầy đủ, `SET LOCAL`, advisory xact lock, protocol-level prepared statement | `SET` session, `LISTEN`, advisory session lock, `PREPARE` bằng SQL, temp table giữ qua transaction | API, worker với transaction ngắn |
| `statement` | Sau mỗi câu lệnh | Autocommit từng câu | **Transaction nhiều câu lệnh bị từ chối** | Rất hiếm, workload autocommit thuần |

Bảng tương thích đầy đủ ở [bài 04](04-prepared-statements-session-state-and-pooling-caveats.md).

```mermaid
flowchart TD
    Q1{"Ứng dụng có cần LISTEN, temp table giữ lâu,<br/>SET session hoặc advisory session lock?"}
    Q1 -->|Không| T["transaction pooling"]
    Q1 -->|Có, ở một phần nhỏ| Split["Hai pool: transaction cho phần chính,<br/>session cho phần đặc biệt"]
    Q1 -->|Có, khắp nơi| S["session pooling"]
```

## 3. Đường đi của một transaction

```mermaid
sequenceDiagram
    participant C as Client
    participant PB as PgBouncer
    participant A as server conn A
    participant B as server conn B
    C->>PB: connect và xác thực
    Note over C,PB: Chưa gán server connection nào
    C->>PB: BEGIN
    PB->>A: lấy A từ pool
    C->>PB: UPDATE orders
    PB->>A: chạy trên A
    C->>PB: COMMIT
    PB->>A: chạy COMMIT rồi trả A về pool
    C->>PB: BEGIN (transaction sau)
    PB->>B: có thể là connection khác
```

Khi client cần server connection, PgBouncer làm theo thứ tự:

1. Pool có server connection rảnh thì gán ngay.
2. Không có, và pool chưa chạm `pool_size`, thì mở connection mới tới PostgreSQL.
3. Pool đã đầy thì client **xếp hàng**. Chờ quá `query_wait_timeout` (mặc định 120 giây) thì bị ngắt. Từ 1.25, client chờ quá 5 giây còn nhận một NOTICE (`query_wait_notify`).

Client bị **từ chối ngay** khi số client vượt `max_client_conn`.

Khi một câu SQL lỗi, server connection **không** bị đóng: client `ROLLBACK` xong thì connection quay về pool. PgBouncer đóng server connection khi trạng thái của nó không dùng lại được, ví dụ client ngắt giữa chừng một transaction hoặc connection tới PostgreSQL bị hỏng.

## 4. Ví dụ 1000 client và 50 server connection

Giả sử PostgreSQL có `max_connections = 100`, PgBouncer đặt:

```ini
pool_mode = transaction
max_client_conn = 1200
default_pool_size = 50
```

```mermaid
flowchart LR
    C["1000 client"] --> Q["Hàng đợi trong PgBouncer"]
    Q --> P["Pool 50 server connection"]
    P --> DB[("PostgreSQL max_connections 100")]
```

- 1000 client cùng kết nối được vì `max_client_conn = 1200`. Để mặc định 100 thì client thứ 101 bị từ chối.
- PostgreSQL chỉ thấy tối đa 50 backend từ pool này, còn lại 50 slot cho migration, giám sát, admin.
- Tại một thời điểm tối đa 50 transaction chạy. 950 client còn lại hoặc đang không làm gì với database, hoặc đang xếp hàng.
- Client `A` commit xong thì server connection đó được client `B` dùng ngay.

> [!warning] pool_size tính theo cặp user và database
> `default_pool_size = 50` là 50 cho **mỗi cặp (user, database)**. Ba user cùng vào một database có thể mở tới 150 server connection. Muốn chặn tổng, dùng `max_db_connections`.

## 5. Cài đặt

Nên lấy từ repo của PostgreSQL (PGDG), vì bản trong repo hệ điều hành thường cũ hơn.

```bash
# Debian, Ubuntu: sau khi đã thêm repo apt.postgresql.org
sudo apt update
sudo apt install pgbouncer
pgbouncer --version
sudo systemctl enable --now pgbouncer

# RHEL, Rocky, Alma: sau khi đã thêm repo yum.postgresql.org
sudo dnf install pgbouncer
```

Gói Debian đặt cấu hình ở `/etc/pgbouncer/pgbouncer.ini` và `/etc/pgbouncer/userlist.txt`. Build từ source cần libevent 2.0+, pkg-config, OpenSSL và trình biên dịch C11 (bắt buộc từ 1.26):

```bash
./configure --prefix=/usr/local && make && sudo make install
```

## 6. Cấu hình pgbouncer.ini

```ini
[databases]
; tên client dùng = chuỗi kết nối tới PostgreSQL
shop      = host=10.0.0.10 port=5432 dbname=shop
; pool riêng cho báo cáo, cùng database thật
shop_rpt  = host=10.0.0.10 port=5432 dbname=shop pool_mode=session pool_size=5

[users]
report_user = max_user_connections=5

[pgbouncer]
listen_addr = 127.0.0.1
listen_port = 6432

auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt

pool_mode = transaction
max_client_conn = 1000
default_pool_size = 20
reserve_pool_size = 5
reserve_pool_timeout = 3
max_db_connections = 60

max_prepared_statements = 200
query_wait_timeout = 10
server_idle_timeout = 600
server_lifetime = 3600

admin_users = pgb_admin
stats_users = pgb_monitor
logfile = /var/log/postgresql/pgbouncer.log
pidfile = /var/run/postgresql/pgbouncer.pid
```

`10.0.0.10` và tên database, user là giá trị ví dụ.

| Tham số | Mặc định | Ý nghĩa |
|---|---|---|
| `listen_addr` | không đặt | Không đặt thì chỉ nghe Unix socket. `*` là mọi interface |
| `listen_port` | 6432 | |
| `pool_mode` | `session` | Đặt được global, theo database, theo user |
| `max_client_conn` | 100 | Trần client connection. Nhớ tăng giới hạn file descriptor của OS |
| `default_pool_size` | 20 | Server connection cho mỗi cặp (user, database) |
| `min_pool_size` | 0 | Giữ sẵn một số server connection |
| `reserve_pool_size` | 0 | Số connection thêm khi client phải chờ quá `reserve_pool_timeout` (5 giây) |
| `max_db_connections` | 0 (không giới hạn) | Trần server connection cho một database |
| `max_user_connections` | 0 | Trần server connection cho một user |
| `max_db_client_connections`, `max_user_client_connections` | 0 | Trần client theo database, user (từ 1.24) |
| `query_wait_timeout` | 120 s | Thời gian xếp hàng tối đa. Từ 1.26 đặt được theo user và database |
| `server_idle_timeout` | 600 s | Đóng server connection rảnh quá lâu |
| `server_lifetime` | 3600 s | Đóng server connection sống quá lâu, khi nó đang rảnh |
| `server_login_retry` | 15 s | Sau khi connect tới PostgreSQL thất bại thì chờ bao lâu mới thử lại |
| `server_reset_query` | `DISCARD ALL` | Dọn session khi trả connection. **Không chạy** trong transaction pooling |
| `max_prepared_statements` | 200 | Từ 1.24. Trước đó mặc định 0 (tắt) |
| `ignore_startup_parameters` | rỗng | Startup parameter được bỏ qua thay vì bị từ chối, ví dụ `extra_float_digits` của JDBC |
| `track_extra_parameters` | rỗng | Track thêm parameter mà PostgreSQL có báo về client |
| `pool_idle_timeout` | 0 (tắt) | Từ 1.26, giải phóng pool không còn ai dùng |
| `server_tls_sslmode` | `prefer` | TLS tới PostgreSQL. Production nên `verify-full` |
| `client_tls_sslmode` | `disable` | TLS phía client. Từ 1.25 nhận cả direct TLS |

Một số điểm dễ sai:

- Comment trong `pgbouncer.ini` nên đặt trên dòng riêng, đừng viết sau giá trị.
- `[databases]` hỗ trợ entry `*` để nhận mọi tên database.
- `host=a,b` chia tải vòng tròn, **không** tự bỏ qua host chết.
- Đổi cấu hình xong dùng `RELOAD`, phần lớn tham số không cần restart.

## 7. Xác thực và userlist.txt

`userlist.txt` có mỗi dòng hai trường trong ngoặc kép: tên user, rồi mật khẩu hoặc secret.

```text
"app_user"    "SCRAM-SHA-256$4096:<salt>$<storedkey>:<serverkey>"
"report_user" "SCRAM-SHA-256$4096:<salt>$<storedkey>:<serverkey>"
"pgb_admin"   "mat_khau_gia_chi_dung_khi_dev"
```

Lấy secret SCRAM từ PostgreSQL (cần quyền superuser):

```sql
SELECT format('"%s" "%s"', rolname, rolpassword)
FROM pg_authid
WHERE rolname IN ('app_user', 'report_user');
```

- Secret SCRAM dùng được để PgBouncer đăng nhập tiếp vào PostgreSQL chỉ khi client cũng xác thực bằng SCRAM, entry trong `[databases]` không ép `user=`, và secret giống hệt bên server (cùng salt, số vòng lặp).
- ❌ `auth_type = md5`: MD5 đã bị **deprecated** từ PostgreSQL 18, bản 19 cảnh báo sau khi đăng nhập bằng MD5. ✅ Dùng `scram-sha-256`. Lưu ý mặc định của PgBouncer vẫn là `md5`.
- File này là bí mật: `chmod 600`, không commit vào git.

Không muốn liệt kê từng user thì dùng `auth_query`: PgBouncer đăng nhập bằng `auth_user` và hỏi database. Nên đi qua function `SECURITY DEFINER` để `auth_user` không cần quyền đọc `pg_authid`. Function phải có trong **mỗi** database đích.

```sql
CREATE ROLE pgbouncer LOGIN PASSWORD 'mat_khau_gia';
CREATE SCHEMA pgbouncer AUTHORIZATION pgbouncer;

CREATE OR REPLACE FUNCTION pgbouncer.user_lookup(in i_username text, out uname text, out phash text)
RETURNS record AS $$
BEGIN
    SELECT rolname, CASE WHEN rolvaliduntil < now() THEN NULL ELSE rolpassword END
    FROM pg_authid WHERE rolname = i_username AND rolcanlogin
    INTO uname, phash;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp;

REVOKE ALL ON FUNCTION pgbouncer.user_lookup(text) FROM public;
GRANT EXECUTE ON FUNCTION pgbouncer.user_lookup(text) TO pgbouncer;
```

```ini
auth_user  = pgbouncer
auth_query = SELECT uname, phash FROM pgbouncer.user_lookup($1)
```

## 8. Chạy thử bằng Docker Compose

Cấu hình cho môi trường dev. `edoburu/pgbouncer` là image cộng đồng, không phải của dự án PgBouncer. Ghim tag cụ thể.

```yaml
services:
  postgres:
    image: postgres:19
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?thieu bien}
      POSTGRES_DB: learning-postgres
    volumes:
      # image 18 trở đi mount ở /var/lib/postgresql, không phải .../data
      - postgres_data:/var/lib/postgresql
      - ./init-app-user.sql:/docker-entrypoint-initdb.d/10-app-user.sql:ro
    ports:
      - "127.0.0.1:5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d learning-postgres"]
      interval: 5s
      retries: 10

  pgbouncer:
    image: edoburu/pgbouncer:v1.26.2-p0
    volumes:
      - ./pgbouncer.ini:/etc/pgbouncer/pgbouncer.ini:ro
      - ./userlist.txt:/etc/pgbouncer/userlist.txt:ro
    ports:
      - "127.0.0.1:6432:6432"
    depends_on:
      postgres:
        condition: service_healthy

volumes:
  postgres_data:
```

```sql
-- init-app-user.sql (mật khẩu giả, chỉ cho dev)
CREATE ROLE app_user LOGIN PASSWORD 'dev_only_password';
GRANT ALL ON DATABASE "learning-postgres" TO app_user;
GRANT ALL ON SCHEMA public TO app_user;
```

```ini
; pgbouncer.ini
[databases]
learning-postgres = host=postgres port=5432 dbname=learning-postgres

[pgbouncer]
listen_addr = *
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt
pool_mode = transaction
max_client_conn = 500
default_pool_size = 20
admin_users = app_user
```

```text
"app_user" "dev_only_password"
```

```bash
export POSTGRES_PASSWORD=dev_only_superuser_password
docker compose up -d
psql "host=127.0.0.1 port=6432 dbname=learning-postgres user=app_user"
```

❌ `image: postgres:latest` và mật khẩu viết thẳng trong compose: bản major tự đổi làm hỏng volume, mật khẩu lọt vào git. ✅ Ghim major, đưa mật khẩu ra biến môi trường hoặc secret. Khoá `version:` ở đầu file Compose đã lỗi thời, bỏ đi.

## 9. Admin console

Kết nối vào database ảo tên `pgbouncer` bằng user trong `admin_users` (hoặc `stats_users` để chỉ đọc):

```bash
psql -h 127.0.0.1 -p 6432 -U pgb_admin pgbouncer
```

| Lệnh | Tác dụng |
|---|---|
| `SHOW POOLS` | Trạng thái từng pool: `cl_active`, `cl_waiting`, `sv_active`, `sv_idle`, `sv_used`, `maxwait` |
| `SHOW STATS` | Số transaction, query, byte, thời gian chờ theo database |
| `SHOW CLIENTS`, `SHOW SERVERS`, `SHOW CONFIG` | Chi tiết connection và cấu hình đang chạy |
| `RELOAD` | Đọc lại `pgbouncer.ini`, `auth_file` |
| `PAUSE db`, `RESUME db` | Chờ nhả hết server connection rồi giữ client chờ, sau đó mở lại |
| `RECONNECT db` | Thay server connection khi chúng được nhả ra |
| `WAIT_CLOSE db` | Chờ tới khi các connection cần đóng đã đóng |
| `KILL db`, `KILL_CLIENT id` | Ngắt ngay |

## 10. Nâng cấp và chạy nhiều tiến trình

> [!warning] Cập nhật bảo mật
> **1.26.2** vá 10 CVE (CVE-2026-145678 đến 145687). Trong đó CVE-2026-145683 cho phép, ở transaction và statement pooling, một server connection bị dùng lại khi gói tin còn đang chuyển tiếp, khiến SQL chạy dưới danh nghĩa user khác. CVE-2026-145678 cho đăng nhập bằng mật khẩu `md5` vào role không có mật khẩu hoặc đã hết hạn khi dùng `auth_query`. 1.26.1 cũng đã vá lỗi mạo danh user SCRAM.

Các thay đổi hành vi cần biết khi nâng cấp:

| Bản | Thay đổi |
|---|---|
| 1.21 | Hỗ trợ protocol-level prepared statement |
| 1.23 | `SIGTERM` chờ client ngắt hết mới thoát, `SIGQUIT` mới là thoát ngay |
| 1.24 | `max_prepared_statements` mặc định 200 |
| 1.25 | LDAP, client direct TLS, `transaction_timeout`, `server_check_query` mặc định là câu rỗng |
| 1.26 | Track `search_path` (PostgreSQL 18+) và `default_transaction_read_only`. `pool_idle_timeout`. **Bỏ** online restart `-R`, `SHOW FDS`, `SUSPEND` |
| 1.26.1 | `ignore_startup_parameters = search_path` hoạt động trở lại như 1.25 |

PgBouncer chạy **một thread**. Muốn dùng nhiều core hoặc khởi động lại không gián đoạn thì chạy nhiều tiến trình cùng cổng với `so_reuseport = 1`, kèm `[peers]` và `peer_id` để yêu cầu huỷ query đến đúng tiến trình:

```ini
[peers]
1 = host=/tmp/pgbouncer1
2 = host=/tmp/pgbouncer2

[pgbouncer]
so_reuseport = 1
unix_socket_dir = /tmp/pgbouncer1
peer_id = 1
```

Tiến trình thứ hai dùng cùng `[peers]`, đổi `unix_socket_dir` và `peer_id = 2`. Rolling restart: gửi `SIGTERM` (hoặc `SHUTDOWN WAIT_FOR_CLIENTS`) cho từng tiến trình, chờ thoát, khởi động lại, rồi sang tiến trình kế.

## 11. Lỗi thường gặp

| Lỗi | Nguyên nhân | Cách sửa |
|---|---|---|
| ❌ Nghĩ lắp PgBouncer là ứng dụng vẫn như cũ | Transaction pooling đổi ngữ nghĩa session | ✅ Rà theo [bài 04](04-prepared-statements-session-state-and-pooling-caveats.md) trước khi bật |
| ❌ Tăng `default_pool_size` mà quên `max_client_conn` | Client vẫn bị từ chối ở 100 | ✅ Đặt cả hai |
| ❌ `pool_size × số user × số database` vượt `max_connections` | Pool tính theo cặp | ✅ Đặt `max_db_connections` |
| ❌ Để `listen_addr = *` cùng `auth_type = trust` | Ai vào được mạng là vào được database | ✅ Giới hạn địa chỉ, dùng SCRAM và TLS |
| ❌ Client gửi `search_path` hoặc `options=` lúc connect và bị từ chối | PgBouncer không biết parameter đó | ✅ `track_extra_parameters` hoặc `ignore_startup_parameters`, hoặc đặt bằng `ALTER ROLE` |

## 12. Câu hỏi phỏng vấn

> [!question]- Transaction pooling và session pooling khác nhau thế nào?
> Khác ở thời điểm trả server connection. Session giữ đến khi client ngắt, tương thích hoàn toàn nhưng tiết kiệm ít. Transaction chỉ mượn trong một transaction, hàng nghìn client dùng chung vài chục connection, nhưng mọi state gắn với session không còn đáng tin.

> [!question]- Vì sao statement pooling ít dùng?
> Vì mỗi câu lệnh có thể chạy trên một connection khác nên PgBouncer cấm transaction nhiều câu lệnh.

> [!question]- PgBouncer có làm database chạy nhanh hơn không?
> Nó giảm chi phí connect và giữ concurrency ở mức database chịu được, nhờ đó throughput dưới tải cao tốt hơn. Nó không làm một câu query đơn lẻ nhanh hơn, còn thêm một chặng mạng nhỏ.

## Tham khảo

- [PgBouncer: Configuration](https://www.pgbouncer.org/config.html)
- [PgBouncer: Usage và admin console](https://www.pgbouncer.org/usage.html)
- [PgBouncer: Features](https://www.pgbouncer.org/features.html)
- [PgBouncer: Changelog](https://www.pgbouncer.org/changelog.html)
- [PgBouncer: Downloads](https://www.pgbouncer.org/downloads/)
- [Image edoburu/pgbouncer](https://github.com/edoburu/docker-pgbouncer)

---

⬅️ Bài trước: [Vì sao connection đắt](01-why-connections-are-expensive-in-postgres.md) · ➡️ Bài sau: [Pool sizing, queueing và backpressure](03-pool-sizing-queueing-and-backpressure.md)
