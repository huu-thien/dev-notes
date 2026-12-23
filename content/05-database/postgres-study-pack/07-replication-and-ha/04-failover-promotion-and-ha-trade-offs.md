---
title: "Failover, promotion và đánh đổi của HA"
status: done
---

# Failover, promotion và đánh đổi của HA

> [!summary] Tóm tắt 30 giây
> - **Failover** = phát hiện + fencing + promote + đổi routing. Mỗi bước tốn thời gian (RTO).
> - Async có thể mất giao dịch đã commit (RPO > 0). Sync giảm rủi ro nhưng tăng latency và có thể **chặn ghi**.
> - PostgreSQL có `pg_promote()` nhưng **không tự failover**: cần Patroni, operator hoặc dịch vụ managed.
> - Primary cũ sống lại mà không bị fence là **split-brain**. Đưa nó về bằng `pg_rewind`.
> - App phải tự xử lý kết nối cũ, retry và idempotency.

## Mục lục

- [1. Promotion và failover](#1-promotion-và-failover)
- [2. RPO và RTO](#2-rpo-và-rto)
- [3. Synchronous replication và quorum](#3-synchronous-replication-và-quorum)
- [4. Thực hành: promote, split-brain, pg_rewind](#4-thực-hành-promote-split-brain-pg_rewind)
- [5. Công cụ HA](#5-công-cụ-ha)
- [6. Logical slot sau failover](#6-logical-slot-sau-failover)
- [7. Ứng dụng phải làm gì](#7-ứng-dụng-phải-làm-gì)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Promotion và failover

**Promotion** biến một standby thành primary (`pg_ctl promote` hoặc `SELECT pg_promote()`):

1. Dừng nhận WAL từ primary cũ.
2. Replay hết WAL đã có.
3. Mở **timeline mới** (đánh số để phân biệt lịch sử trước và sau mỗi lần promote) và nhận ghi.

**Failover** là quy trình bao quanh:

```mermaid
sequenceDiagram
    participant App
    participant Old as Primary cũ
    participant S as Standby
    participant M as Orchestrator
    App->>Old: đọc ghi bình thường
    Old--xApp: ngừng phản hồi
    M->>M: health check thất bại quá ngưỡng
    M->>Old: fencing (tắt, cô lập)
    M->>S: promote
    S->>S: replay hết WAL, mở timeline mới
    M->>App: đổi routing sang S
    App->>S: kết nối lại
    Note over App,S: Commit chưa kịp sang S trên primary cũ có thể đã mất
```

**Switchover** là đổi vai trò có chủ đích (bảo trì): dừng ghi, đợi standby bắt kịp, rồi promote. Không mất dữ liệu.

## 2. RPO và RTO

| | Định nghĩa | Phụ thuộc vào |
|---|---|---|
| **RPO** (Recovery Point Objective) | Chấp nhận mất tối đa bao nhiêu dữ liệu | Phần WAL **chưa tới** standby được promote (send/flush lag). WAL đã nhận nhưng chưa replay **không mất**, chỉ làm promote lâu hơn |
| **RTO** (Recovery Time Objective) | Chấp nhận ngừng ghi tối đa bao lâu | Phát hiện + fencing + replay còn lại + promote + đổi routing |

Đó là con số **phải đo bằng diễn tập**, không phải ghi trong tài liệu.

## 3. Synchronous replication và quorum

### Hai tham số

- `synchronous_standby_names` (trên primary): chờ **ai**. Rỗng nghĩa là không có sync replication.
- `synchronous_commit`: chờ **tới mức nào**. Đổi được theo session/transaction.

| `synchronous_commit` | COMMIT trả về khi | Mất dữ liệu khi |
|---|---|---|
| `off` | Chưa cần fsync cục bộ | Primary crash (mất vài trăm ms gần nhất, DB vẫn nhất quán) |
| `local` | WAL đã fsync trên primary | Mất primary |
| `remote_write` | Standby đã nhận và ghi ra OS, chưa fsync | Cả primary mất và OS standby crash |
| `on` (mặc định) | Standby đã **fsync** | Mất cả hai đĩa |
| `remote_apply` | Standby đã replay, query thấy được | Như `on` |

Khi `synchronous_standby_names` rỗng, `on` chỉ đợi fsync cục bộ (async).

### FIRST và ANY

```ini
synchronous_standby_names = 'standby1'                        # tương đương FIRST 1
synchronous_standby_names = 'FIRST 1 (standby1, standby2)'    # theo ưu tiên
synchronous_standby_names = 'ANY 1 (standby1, standby2)'      # quorum
```

Tên là `application_name` trong `primary_conninfo` của standby. Kết quả thật:

```text
FIRST 1 (standby1, standby2)          ANY 1 (standby1, standby2)
 standby1 | 1 | sync                   standby1 | 1 | quorum
 standby2 | 2 | potential              standby2 | 1 | quorum
```

(cột: `application_name | sync_priority | sync_state`)

```mermaid
flowchart LR
    P["Primary chờ ANY 1"] --> S1["standby1"]
    P --> S2["standby2"]
    S1 -->|ack đến trước| OK["COMMIT trả về"]
    S2 -.ack đến sau.-> OK
```

### Ba hành vi phải biết (đã chạy thử)

**`on` không đợi replay, `remote_apply` thì có.** Tạm dừng replay trên standby đồng bộ:

```sql
SET synchronous_commit = on;
INSERT INTO events (payload) VALUES ('commit on');            -- xong (255 ms)

SET synchronous_commit = remote_apply;
SET statement_timeout = '2s';
INSERT INTO events (payload) VALUES ('commit remote_apply');  -- TREO quá 2 giây
```

**`statement_timeout` không cắt được thời gian chờ đồng bộ.** Câu trên vẫn đứng ở `wait_event = SyncRep` cho tới khi bị `pg_cancel_backend()`:

```text
WARNING:  canceling wait for synchronous replication due to user request
DETAIL:  The transaction has already committed locally, but might not have been replicated to the standby.
INSERT 0 1
Time: 5877.947 ms (00:05.878)
```

Huỷ chờ **không rollback**: dữ liệu đã commit trên primary, và lệnh vẫn báo thành công kèm `WARNING`.

**Standby đồng bộ chết thì ghi bị treo**, PostgreSQL không tự hạ xuống async:

```sql
-- standby1 đã tắt
INSERT INTO events (payload) VALUES ('waiting');   -- treo

-- session khác
SELECT wait_event_type, wait_event FROM pg_stat_activity WHERE wait_event = 'SyncRep';
--  IPC | SyncRep
SELECT count(*) FROM events WHERE payload = 'waiting';
--  0        <- chưa ai thấy, kể cả trên primary

SET synchronous_commit = local;
INSERT INTO events (payload) VALUES ('local only');   -- xong ngay
```

Khi standby quay lại, câu treo tự hoàn tất. Vì vậy cần **nhiều ứng viên hơn số phải chờ** (`ANY 1` trên 2 standby trở lên). Nếu số standby khoẻ xuống dưới quorum, ghi bị chặn cho tới khi bạn (hoặc công cụ HA) sửa `synchronous_standby_names`.

Ngoài ra: cascading standby luôn async, và read-only transaction không phải chờ.

### Chọn mức nào

| Lựa chọn | Được | Mất | Đau ở đâu |
|---|---|---|---|
| Async | Latency thấp, không phụ thuộc standby | RPO > 0 | Giao dịch tiền mất dù hiếm vẫn nghiêm trọng |
| Sync 1 standby | Commit đã báo thì có ở standby | Thêm round-trip, standby chết thì ghi treo | Availability |
| Quorum `ANY k` | Chịu được standby chậm/chết | Cần thêm node | Cấu hình, chi phí |
| Automatic failover | RTO thấp | Promote nhầm khi network partition | Split-brain nếu fencing yếu |
| Manual failover | Ít promote nhầm | RTO theo tốc độ con người | SLA chặt |

Bật sync **đúng chỗ**, không cần toàn hệ thống:

```sql
BEGIN;
SET LOCAL synchronous_commit = on;       -- thanh toán
INSERT INTO payments (order_id, status, provider_ref) VALUES (789, 'succeeded', 'ch_abc123');
COMMIT;

SET synchronous_commit = local;          -- log ít quan trọng
```

Để sync toàn bộ traffic trên đường mạng xa hoặc không ổn định sẽ làm latency ghi tăng và kéo throughput xuống.

## 4. Thực hành: promote, split-brain, pg_rewind

Đã chạy trên 16.15. `p1` (55431) là primary, `s1` (55432) là standby.

```bash
pg_ctl -D $B/p1 -m immediate stop            # giả lập primary chết
psql -p 55432 -c "SELECT pg_promote(true, 60)"   # t
```

```sql
SELECT pg_is_in_recovery();                              -- f
SELECT substr(pg_walfile_name(pg_current_wal_lsn()), 1, 8);  -- 00000002 (timeline 2)
INSERT INTO payments (note) VALUES ('on new primary') RETURNING *;
--  34 | on new primary
```

Id nhảy từ 1 lên 34 vì sequence được ghi WAL trước một đoạn: sau failover **đừng giả định id liên tục**.

Giờ cố ý bật lại primary cũ mà không fence:

```text
-- old (55431)                        -- new (55432)
  1 | before failover                   1 | before failover
 34 | written to OLD primary           34 | on new primary
```

Cả hai đều nhận ghi, cùng id `34` khác nội dung. Đây là **split-brain**. PostgreSQL không tự hợp nhất được.

### pg_rewind

`pg_rewind` đưa primary cũ về điểm phân kỳ rồi chép các block khác biệt từ primary mới, không cần copy lại toàn bộ.

Điều kiện: `wal_log_hints = on` **hoặc** data checksums (PG18 bật mặc định khi `initdb`), `full_page_writes = on`, target tắt sạch, và còn đủ WAL tới điểm phân kỳ (hoặc dùng `-c` để lấy từ archive).

```bash
pg_ctl -D $B/p1 stop
pg_rewind -D $B/p1 --source-server="host=$B/sock port=55432 user=postgres dbname=postgres" -R -P
```

```text
pg_rewind: servers diverged at WAL location 0/1B13AB88 on timeline 1
pg_rewind: rewinding from last common checkpoint at 0/11000060 on timeline 1
pg_rewind: need to copy 499 MB (total source directory size is 552 MB)
pg_rewind: Done!
```

(Cluster thử quá nhỏ, phần lớn dung lượng là WAL nên tỉ lệ copy cao. Với database lớn, phần tiết kiệm mới rõ.)

> [!warning] pg_rewind chép cả file cấu hình từ nguồn
> Sau lệnh trên, `postgresql.conf` của node cũ mang `port` của node mới, và `postgresql.auto.conf` còn `primary_slot_name = 'standby1'`. Luôn rà lại cấu hình trước khi start.

```bash
# sửa port, tạo slot mới trên primary mới rồi trỏ primary_slot_name vào đó
pg_ctl -D $B/p1 start
```

```sql
SELECT pg_is_in_recovery();   -- t
SELECT * FROM payments;
--   1 | before failover
--  34 | on new primary          <- dòng ghi nhầm trên primary cũ đã bị bỏ
```

Dữ liệu ghi trên nhánh cũ **mất**. Cần thì trích ra trước khi rewind. Nếu `pg_rewind` lỗi giữa chừng, coi data directory đó đã hỏng và làm base backup mới.

## 5. Công cụ HA

PostgreSQL cung cấp replication và promote, không cung cấp phát hiện lỗi, bầu chọn, fencing.

| Công cụ | Cách làm | Ghi chú |
|---|---|---|
| **Patroni** | Agent trên mỗi node, bầu leader qua DCS (etcd, Consul, ZooKeeper, Kubernetes) | Phổ biến nhất. 4.1.6 công bố tương thích PostgreSQL 19, 5.0.0 ra ngày 16/12/2026 (có breaking change với strict sync mode) |
| **CloudNativePG** | Kubernetes operator | Kèm backup, không dùng Patroni |
| **repmgr** | Quản lý replication và failover bằng `repmgrd` | Cần tự lo fencing/witness kỹ |
| **pg_auto_failover** | Monitor node riêng điều khiển | Gọn cho cụm nhỏ |
| Managed (RDS, Cloud SQL, Azure...) | Nhà cung cấp lo | Vẫn phải xử lý phía app |

```mermaid
flowchart TD
    DCS[("etcd: khoá leader có TTL")]
    A["Node A: Patroni + Postgres"] <--> DCS
    B["Node B: Patroni + Postgres"] <--> DCS
    HA["HAProxy hỏi REST API của Patroni"] --> A
    HA --> B
```

Ý tưởng chống split-brain của Patroni: chỉ node giữ **khoá leader** mới được làm primary, mất khoá (không gia hạn được) thì tự hạ vai trò. Dùng thêm watchdog để phòng trường hợp chính Patroni bị treo. DCS cần số node lẻ (thường 3).

```yaml
# Trích cấu hình Patroni (ví dụ, chưa chạy thử ở đây)
bootstrap:
  dcs:
    ttl: 30
    loop_wait: 10
    maximum_lag_on_failover: 1048576   # byte, replica trễ hơn thì không được bầu
    synchronous_mode: quorum           # hoặc true, false
    synchronous_mode_strict: false     # true: thà chặn ghi còn hơn về async
    postgresql:
      use_pg_rewind: true
      use_slots: true
```

Khác với PostgreSQL thuần, Patroni ở `synchronous_mode` **tự hạ xuống chạy một mình** khi không còn standby đồng bộ, trừ khi bật `synchronous_mode_strict`.

## 6. Logical slot sau failover

Trước PG17, logical slot chỉ tồn tại trên primary: promote xong, subscriber và công cụ CDC mất vị trí. Từ **PG17** slot có thể được đồng bộ sang standby (theo tài liệu, chưa chạy thử):

```ini
# standby
sync_replication_slots = on
primary_slot_name      = 'standby_physical_slot'
hot_standby_feedback   = on
primary_conninfo       = 'host=primary user=replicator dbname=appdb'   # bắt buộc có dbname
```

```ini
# primary
synchronized_standby_slots = 'standby_physical_slot'
```

```sql
-- subscriber
CREATE SUBSCRIPTION sub1 CONNECTION '...' PUBLICATION pub1 WITH (failover = true);
-- standby: kiểm tra trước khi promote
SELECT slot_name, synced AND NOT temporary AND invalidation_reason IS NULL AS failover_ready
FROM pg_replication_slots;
```

`synchronized_standby_slots` giữ subscriber không chạy trước standby. Hệ quả: standby đó chết thì logical replication cũng đứng.

## 7. Ứng dụng phải làm gì

1. **Kết nối cũ**: pool còn giữ socket tới primary cũ. Đặt `connect_timeout`, TCP keepalive, health check, đừng chờ TCP timeout mặc định. Xem [timeout và failover ở tầng kết nối](../08-connection-management/05-failover-timeouts-and-connection-management-anti-patterns.md).
2. **Commit không rõ kết quả**: mất kết nối đúng lúc COMMIT thì không biết đã ghi chưa.
3. **Retry phải idempotent**.

❌ Retry mù trừ kho hai lần:

```sql
UPDATE products SET stock = stock - 1 WHERE id = 55;
```

❌ Kiểm tra bằng `NOT EXISTS` rồi mới insert key cũng sai: hai request đồng thời đều thấy "chưa có".

✅ Chiếm key trước, chỉ trừ kho nếu chiếm được, trong cùng một statement:

```sql
WITH claim AS (
  INSERT INTO processed_requests (idempotency_key) VALUES ('req-xyz')
  ON CONFLICT DO NOTHING
  RETURNING 1
)
UPDATE products SET stock = stock - 1
WHERE id = 55 AND EXISTS (SELECT 1 FROM claim);
-- lần 1: UPDATE 1
-- lần 2: UPDATE 0      -> stock từ 10 còn 9, không phải 8
```

`idempotency_key` phải là `PRIMARY KEY`/`UNIQUE`.

Với async, app có thể đã trả "thanh toán thành công" mà dòng `payments` không còn trên primary mới. Ngoài sync cho luồng đó, hãy có đối soát (webhook, reconciliation) với payment provider. Idempotency key lưu trong cùng database cũng mất theo cùng giao dịch, nên phía gọi ra ngoài cần key được bên nhận ghi nhớ.

## 8. Lỗi thường gặp

- ❌ Cho rằng failover trong suốt với app. ✅ Kiểm thử retry, timeout.
- ❌ Primary cũ tự khởi động lại thành primary. ✅ Fencing (STONITH, watchdog), rồi rewind.
- ❌ Sync một standby duy nhất. ✅ Ít nhất hai ứng viên.
- ❌ Bật sync toàn hệ thống mà không đo latency. ✅ Chọn theo transaction.
- ❌ Timeout phát hiện quá ngắn, chập mạng là promote. ✅ Cân giữa RTO và false positive.
- ❌ Kế hoạch failover chưa diễn tập. ✅ Diễn tập định kỳ, ghi 3 mốc: primary ngừng, promote xong, app ghi lại được. Rà log quanh thời điểm đó tìm request retry.

## 9. Câu hỏi phỏng vấn

> [!question]- Sync an toàn hơn async, sao không dùng cho mọi thứ?
> Mỗi commit thêm round-trip và xác nhận của standby, standby hỏng có thể chặn ghi. Sync chỉ giảm RPO, không xoá nhu cầu retry/idempotency. Chọn theo độ nhạy của dữ liệu và ngân sách latency.

> [!question]- Split-brain là gì, tránh thế nào?
> Hai node cùng nhận ghi nên dữ liệu phân kỳ. Tránh bằng quorum ở DCS, lease có TTL, fencing, watchdog. Đưa node cũ về bằng `pg_rewind` hoặc base backup mới.

> [!question]- `pg_cancel_backend` một COMMIT đang chờ sync thì sao?
> Transaction **đã commit** cục bộ, chỉ bỏ chờ. Client nhận `WARNING`, dữ liệu có thể chưa sang standby.

> [!question]- Standby trễ replay 1 GB, promote có mất 1 GB đó không?
> Không, nếu WAL đã nằm trên standby: nó replay hết rồi mới nhận ghi, chỉ làm RTO dài. Mất là phần chưa kịp gửi tới.

## Tham khảo

- [Failover](https://www.postgresql.org/docs/current/warm-standby-failover.html)
- [Synchronous Replication](https://www.postgresql.org/docs/current/warm-standby.html#SYNCHRONOUS-REPLICATION)
- [pg_rewind](https://www.postgresql.org/docs/current/app-pgrewind.html)
- [Replication Slot Synchronization](https://www.postgresql.org/docs/current/logicaldecoding-explanation.html)
- [Patroni: replication modes](https://patroni.github.io/latest/replication_modes.html) · [release notes](https://patroni.github.io/latest/releases.html)

---

⬅️ Bài trước: [Read replica, consistency và routing](03-read-replicas-consistency-and-routing.md) · ➡️ Bài sau: [Backup, base backup và PITR](05-backup-base-backup-and-point-in-time-recovery.md)
