---
title: "Streaming replication, WAL shipping và logical replication"
status: done
---

# Streaming replication, WAL shipping và logical replication

> [!summary] Tóm tắt 30 giây
> - Replication trong PostgreSQL là **gửi WAL rồi áp dụng lại**, không phải "so bảng rồi đồng bộ".
> - **Physical (streaming) replication**: standby replay WAL ở mức page, giống primary cả cluster, chỉ đọc.
> - **WAL shipping**: chuyển từng file WAL qua archive, trễ hơn nhưng không cần kết nối liên tục.
> - **Logical replication**: giải mã WAL thành thay đổi ở mức row, chọn được bảng, subscriber ghi được, nhưng **không chuyển DDL** và có nhiều giới hạn.
> - Trạng thái standby luôn là "đã replay tới LSN nào", không bao giờ là trạng thái tức thời của primary.

## Mục lục

- [1. Mô hình tư duy](#1-mô-hình-tư-duy)
- [2. Streaming replication hoạt động ra sao](#2-streaming-replication-hoạt-động-ra-sao)
- [3. Dựng standby từ đầu](#3-dựng-standby-từ-đầu)
- [4. WAL shipping và cascading](#4-wal-shipping-và-cascading)
- [5. Logical replication](#5-logical-replication)
- [6. Có gì mới ở PostgreSQL 17, 18, 19](#6-có-gì-mới-ở-postgresql-17-18-19)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Mô hình tư duy

Mọi thay đổi dữ liệu trong PostgreSQL được ghi vào **WAL (Write-Ahead Log)** trước khi ghi vào data file (xem [WAL, checkpoint và crash recovery](../01-storage-and-mvcc/04-wal-checkpoints-crash-recovery.md)). Replication tận dụng đúng luồng log đó.

```mermaid
flowchart LR
    Tx["COMMIT trên primary"] --> WAL["WAL được fsync trên primary"]
    WAL --> Send["walsender gửi WAL"]
    Send --> Recv["walreceiver trên standby ghi và fsync"]
    Recv --> Replay["startup process replay vào page"]
    Replay --> Visible["Query trên standby nhìn thấy"]
```

Standby **không nhận câu SQL** và không nhận "kết quả query". Nó nhận chuỗi byte mô tả thay đổi vật lý trên page và áp dụng lại đúng thứ tự.

Bốn khái niệm hay bị gộp làm một:

| Mục tiêu | Câu hỏi | Công cụ chính |
|---|---|---|
| **High Availability** | Primary chết thì phục vụ tiếp thế nào | Standby và failover |
| **Read scaling** | Giảm tải đọc | Read replica |
| **Disaster recovery** | Mất cả site hoặc mất dữ liệu thì sao | Standby ở xa, backup |
| **Backup / PITR** | Quay về trước lúc xoá nhầm | Base backup và WAL archive |

## 2. Streaming replication hoạt động ra sao

Streaming replication (có từ PostgreSQL 9.0) dùng một kết nối liên tục giữa hai process:

1. Transaction trên primary sinh WAL record. WAL được sinh và gửi **ngay trong lúc transaction đang chạy**, không đợi COMMIT.
2. `walsender` trên primary đọc WAL đã flush và stream sang standby, không đợi file segment (mặc định 16 MB) đầy.
3. `walreceiver` trên standby ghi vào `pg_wal` của nó rồi fsync.
4. `startup` process **replay** record. Đây chính là cơ chế redo của crash recovery, chỉ khác là chạy mãi.
5. Transaction chỉ hiện ra cho query trên standby khi **commit record** của nó được replay.

```mermaid
sequenceDiagram
    participant App
    participant P as Primary
    participant S as Standby
    App->>P: INSERT INTO orders rồi COMMIT
    P->>P: fsync WAL
    P-->>App: commit thành công (chế độ async)
    P->>S: stream WAL
    S->>S: ghi, fsync, replay
    Note over S: Dòng mới chỉ hiện ra sau bước replay
```

Ở chế độ mặc định (**bất đồng bộ**) primary không đợi standby. Chế độ đồng bộ xem [failover và HA](04-failover-promotion-and-ha-trade-offs.md).

## 3. Dựng standby từ đầu

Các bước dưới đây đã chạy trên PostgreSQL 16.15, hai instance trên cùng một máy (port 55431 và 55432, unix socket ở `$B/sock`).

```bash
# Primary
initdb -D $B/p1 -k -U postgres --auth=trust     # -k: bật data checksums (mặc định từ PG18)
# postgresql.conf: port = 55431, wal_level = logical
pg_ctl -D $B/p1 -l $B/p1.log -w start

# Standby: chụp base backup và tạo luôn replication slot
pg_basebackup -h $B/sock -p 55431 -D $B/s1 -c fast -R -C -S standby1 -X stream
# sửa port = 55432, thêm application_name=standby1 vào primary_conninfo
pg_ctl -D $B/s1 -l $B/s1.log -w start
```

| Tuỳ chọn | Ý nghĩa |
|---|---|
| `-R` | Tạo file `standby.signal` và ghi `primary_conninfo` vào `postgresql.auto.conf` |
| `-C -S standby1` | Tạo replication slot tên `standby1` và dùng nó |
| `-X stream` | Lấy kèm WAL sinh ra trong lúc copy |
| `-c fast` | Checkpoint ngay. Mặc định là `spread`, có thể khiến lệnh trông như bị treo vài phút |

> [!note]
> Từ PostgreSQL 12 không còn `recovery.conf`. Standby được nhận diện bằng file `standby.signal`, tham số nằm trong `postgresql.conf` / `postgresql.auto.conf`.

Môi trường thật cần thêm: một role có thuộc tính `REPLICATION` (xác thực `scram-sha-256`, MD5 đã deprecated từ PG18), dòng `replication` trong `pg_hba.conf`, và TLS.

Kiểm tra từ primary:

```sql
SELECT application_name, state, sent_lsn, write_lsn, flush_lsn, replay_lsn,
       write_lag, flush_lag, replay_lag, sync_state
FROM pg_stat_replication;
```

```text
application_name | standby1
state            | streaming
sent_lsn         | 0/303D668
write_lsn        | 0/303D668
flush_lsn        | 0/303D668
replay_lsn       | 0/303D668
write_lag        | 00:00:00.000585
flush_lag        | 00:00:00.003048
replay_lag       | 00:00:00.007564
sync_state       | async
```

Và từ standby:

```sql
SELECT pg_is_in_recovery(), pg_last_wal_receive_lsn(), pg_last_wal_replay_lsn();
--  t | 0/303D668 | 0/303D668

UPDATE accounts SET email = 'x';
-- ERROR:  cannot execute UPDATE in a read-only transaction
```

## 4. WAL shipping và cascading

**WAL shipping** (file-based): primary đẩy từng segment đã đóng vào kho lưu trữ bằng `archive_command` (hoặc `archive_library`), standby kéo về bằng `restore_command`.

```ini
# primary
archive_mode    = on
archive_command = 'test ! -f /wal_archive/%f && cp %p /wal_archive/%f'
archive_timeout = 60s        # ép chuyển segment khi ít ghi

# standby (kèm file standby.signal)
restore_command = 'cp /wal_archive/%f %p'
```

**Cascading replication**: standby làm nguồn cho standby khác, giảm số `walsender` trên primary.

```mermaid
flowchart LR
    P["Primary"] --> S1["Standby 1"]
    S1 --> S2["Standby 2 (cascade)"]
    P --> A[("WAL archive")]
    A --> DR["Standby DR ở xa"]
```

| Cơ chế | Hợp với | Điểm yếu | Vận hành |
|---|---|---|---|
| Streaming | HA, read replica, lag thấp | Cần mạng ổn định liên tục | Cần slot hoặc `wal_keep_size` để không mất WAL |
| WAL shipping | DR ở xa, đi qua object storage, PITR | Lag theo chu kỳ segment (có thể vài phút) | Không hợp failover nhanh |
| Cascading | Nhiều standby, đỡ tải primary | Cộng dồn lag, **luôn bất đồng bộ** | Theo dõi lag ở từng tầng |

Hai cách kết hợp được: khi streaming đứt và WAL trên primary đã bị dọn, standby có `restore_command` vẫn lấy được từ archive.

## 5. Logical replication

### Khác physical thế nào

Logical replication giải mã WAL thành các thao tác `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` trên **row**, gửi theo mô hình **publication** (bên phát) và **subscription** (bên nhận).

| | Physical | Logical |
|---|---|---|
| Đơn vị | Cả cluster | Từng bảng (có thể lọc row, cột) |
| Phiên bản hai bên | Cùng major | Khác major được (dùng để upgrade) |
| Bên nhận ghi được | Không | Có |
| DDL | Theo cả | **Không** |
| Sequence | Theo cả | Không theo liên tục (PG19 đồng bộ theo lệnh) |
| Dùng cho | HA, DR, read replica | Upgrade ít downtime, tách dữ liệu, CDC, gộp nhiều nguồn |

```mermaid
flowchart LR
    W["WAL trên publisher"] --> D["walsender giải mã bằng pgoutput"]
    D --> Sub["apply worker trên subscriber"]
    Slot["logical replication slot"] -.giữ vị trí.-> D
```

### Ví dụ chạy được

`wal_level = logical` trên publisher (trước PG19 phải restart). Tạo bảng **giống nhau ở cả hai bên** trước.

```sql
-- cả hai bên
CREATE TABLE orders (id bigserial PRIMARY KEY, status text NOT NULL);
CREATE TABLE audit  (msg text);

-- publisher
INSERT INTO orders (status) VALUES ('new'), ('paid'), ('new');
CREATE PUBLICATION pub_orders FOR TABLE orders, audit;

-- subscriber
CREATE SUBSCRIPTION sub_orders
  CONNECTION 'host=... port=55432 user=postgres dbname=be_pg2_repl'
  PUBLICATION pub_orders;
-- NOTICE:  created replication slot "sub_orders" on publisher

SELECT * FROM orders ORDER BY id;   -- 3 dòng đã được copy ban đầu
SELECT srrelid::regclass, srsubstate FROM pg_subscription_rel;
--  orders | r
--  audit  | r        (r = ready)
```

### Ba cái bẫy đã chạy ra lỗi thật

**Sequence không đi theo.** Publisher có `orders_id_seq.last_value = 3`, subscriber vẫn là `1, is_called = f`:

```sql
-- subscriber
INSERT INTO orders (status) VALUES ('local');
-- ERROR:  duplicate key value violates unique constraint "orders_pkey"
-- DETAIL:  Key (id)=(1) already exists.
```

**Bảng không có replica identity không UPDATE/DELETE được** (lỗi xảy ra ở **publisher**):

```sql
UPDATE audit SET msg = 'b';
-- ERROR:  cannot update table "audit" because it does not have a replica identity and publishes updates

ALTER TABLE audit REPLICA IDENTITY FULL;   -- tốt hơn: thêm PRIMARY KEY
UPDATE audit SET msg = 'b';                -- UPDATE 1
```

**DDL không được replicate.**

```sql
-- publisher
ALTER TABLE orders ADD COLUMN note text;
INSERT INTO orders (status, note) VALUES ('new', 'hi');
```

```text
ERROR:  logical replication target relation "public.orders" is missing replicated column: "note"
```

Apply worker lỗi rồi thử lại liên tục, slot trở thành `active = f` và **giữ WAL ngày một nhiều**. Sửa bằng cách `ALTER TABLE orders ADD COLUMN note text;` trên subscriber, replication tự chạy tiếp.

Thứ tự an toàn: thêm cột thì làm ở **subscriber trước**, xoá cột thì làm ở **publisher trước**.

### Xử lý conflict

Nếu subscriber đã có sẵn `id = 100`, publisher insert `id = 100` sẽ làm luồng apply dừng hẳn, mọi transaction sau (kể cả `id = 101` vô hại) đều bị chặn:

```text
ERROR:  duplicate key value violates unique constraint "orders_pkey"
DETAIL:  Key (id)=(100) already exists.
CONTEXT:  processing remote data for replication origin "pg_16399" during message type "INSERT"
          for replication target relation "public.orders" in transaction 776, finished at 0/1B16A448
```

```sql
-- Cách 1: xoá/sửa dòng gây trùng trên subscriber
-- Cách 2: bỏ qua CẢ transaction lỗi (PG15+), dùng LSN trong log
ALTER SUBSCRIPTION sub_orders SKIP (lsn = '0/1B16A448');
SELECT id, status FROM orders WHERE id >= 100 ORDER BY 1;
--  100 | sub only         (bản của subscriber được giữ)
--  101 | after conflict
```

> [!warning]
> `SKIP` bỏ toàn bộ transaction từ publisher, gồm cả những thay đổi không xung đột trong đó. Theo dõi `pg_stat_subscription_stats` để phát hiện apply lỗi sớm.

### Giới hạn cần nhớ

Theo tài liệu PostgreSQL 19: không replicate schema/DDL, không replicate thay đổi sequence liên tục, không replicate large object, chỉ replicate **table** (kể cả partitioned), không view/materialized view/foreign table. `TRUNCATE` được hỗ trợ nhưng lỗi nếu có foreign key trỏ tới bảng ngoài subscription.

## 6. Có gì mới ở PostgreSQL 17, 18, 19

Phần này dựa trên release notes, **chưa chạy thử** (môi trường kiểm chứng là 16.15).

| Bản | Thay đổi |
|---|---|
| 17 | **Failover logical slot** (`failover = true`, `sync_replication_slots`). `pg_createsubscriber` biến physical standby thành logical replica. `pg_upgrade` giữ lại logical slot và subscription (khi cluster cũ từ 17) |
| 18 | `streaming` của subscription mặc định thành `parallel`. Log và đếm conflict trong `pg_stat_subscription_stats`. Replicate được generated column. `max_active_replication_origins`. `idle_replication_slot_timeout` |
| 19 | Đồng bộ **sequence** (`FOR ALL SEQUENCES`, `ALTER SUBSCRIPTION ... REFRESH SEQUENCES`). `FOR ALL TABLES EXCEPT (TABLE ...)`. Bật logical không cần restart khi `wal_level = replica` (xem `effective_wal_level`). Cột `sync_error_count` đổi tên thành `sync_table_error_count` |

```sql
-- PostgreSQL 19
CREATE PUBLICATION pub_all FOR ALL TABLES EXCEPT (TABLE audit), ALL SEQUENCES;
-- trên subscriber, ngay trước khi switchover
ALTER SUBSCRIPTION sub_all REFRESH SEQUENCES;
```

## 7. Lỗi thường gặp

- ❌ Nghĩ replica đồng bộ tức thời với primary. ✅ Luôn giả định lag khác 0 và thiết kế [routing đọc](03-read-replicas-consistency-and-routing.md) theo đó.
- ❌ Coi replica là backup. `DELETE` nhầm được replay y hệt sang mọi standby. ✅ Backup và [PITR](05-backup-base-backup-and-point-in-time-recovery.md) độc lập.
- ❌ Standby đứt mạng lâu mà không có slot hay `wal_keep_size`, WAL bị dọn, phải dựng lại. ✅ Dùng slot kèm `max_slot_wal_keep_size`.
- ❌ Dùng logical replication cho HA mà quên DDL, sequence, large object. ✅ HA dùng physical.
- ❌ Bảng publish không có primary key. ✅ Thêm PK trước khi publish.

## 8. Câu hỏi phỏng vấn

> [!question]- PostgreSQL replication hoạt động thế nào?
> Physical replication dựa trên WAL: primary stream (hoặc ship theo file) WAL record, standby ghi, fsync rồi replay bằng đúng cơ chế redo của crash recovery. Vì vậy standby luôn ở trạng thái "đã replay tới một LSN", đó là nguồn gốc của mọi caveat về lag.

> [!question]- Khi nào chọn logical thay vì physical?
> Khi cần chọn lọc bảng, khác major version (upgrade ít downtime), bên nhận cần ghi hoặc có index riêng, hoặc làm CDC. Đổi lại phải tự quản DDL, sequence, conflict.

> [!question]- Standby mất kết nối 10 phút thì sao?
> Nếu WAL từ lúc đứt còn giữ (slot, `wal_keep_size` hoặc archive) thì standby tự bắt kịp. Nếu đã mất, phải dựng lại bằng base backup mới.

## Tham khảo

- [Log-Shipping Standby Servers](https://www.postgresql.org/docs/current/warm-standby.html)
- [Logical Replication](https://www.postgresql.org/docs/current/logical-replication.html)
- [Restrictions](https://www.postgresql.org/docs/current/logical-replication-restrictions.html)
- [pg_basebackup](https://www.postgresql.org/docs/current/app-pgbasebackup.html)
- [Release 19](https://www.postgresql.org/docs/release/19.0/) · [Release 18](https://www.postgresql.org/docs/release/18.0/) · [Release 17](https://www.postgresql.org/docs/release/17.0/)

---

⬅️ Bài trước: [Anti-pattern partitioning](../06-partitioning-and-large-tables/05-partitioning-anti-patterns-and-operational-costs.md) · ➡️ Bài sau: [Replication lag, slot và backpressure](02-replication-lag-slots-and-backpressure.md)
