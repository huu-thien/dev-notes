---
title: "Replication lag, slot và backpressure"
status: done
---

# Replication lag, slot và backpressure

> [!summary] Tóm tắt 30 giây
> - Lag là một **pipeline**: send → write → flush → replay. Mỗi chặng có nguyên nhân và cách sửa riêng.
> - **Replication slot** giữ WAL cho consumer. Consumer chết mà slot còn thì **đĩa primary đầy dần**.
> - Đặt `max_slot_wal_keep_size` (PG13+) và `idle_replication_slot_timeout` (PG18+) làm lưới an toàn.
> - Query dài trên standby có thể bị huỷ (`conflict with recovery`) hoặc làm replay trễ.

## Mục lục

- [1. Bốn chặng của lag](#1-bốn-chặng-của-lag)
- [2. Đo lag đúng cách](#2-đo-lag-đúng-cách)
- [3. Replication slot](#3-replication-slot)
- [4. Query conflict trên standby](#4-query-conflict-trên-standby)
- [5. Bảng triệu chứng](#5-bảng-triệu-chứng)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bốn chặng của lag

```mermaid
flowchart LR
    G["WAL sinh ra trên primary"] -->|send| W["standby ghi (write)"]
    W -->|flush| F["standby fsync"]
    F -->|replay| R["áp dụng vào page"]
    R --> V["query nhìn thấy"]
```

| Chặng | So hai mốc | Nguyên nhân thường gặp |
|---|---|---|
| **Send** | `pg_current_wal_lsn()` và `sent_lsn` | Mạng nghẽn, `walsender` thiếu CPU/IO |
| **Write** | `sent_lsn` và `write_lsn` | Mạng, standby ghi chậm |
| **Flush** | `write_lsn` và `flush_lsn` | Đĩa standby fsync chậm |
| **Replay** | `flush_lsn` và `replay_lsn` | Xung đột với query trên standby, CPU/IO đọc page. Replay do **một process** làm, trong khi primary ghi bằng nhiều backend song song |

Replay thường là chặng hay nghẽn, nhưng hãy đo trước khi kết luận. Ngoài "standby chậm" còn một nguyên nhân khác hẳn: **primary sinh WAL tăng đột biến** (bulk load, update hàng loạt, `VACUUM FULL`, tạo index lớn).

## 2. Đo lag đúng cách

### Thí nghiệm: tạm dừng replay

Cách tái hiện lag một cách chủ động (PostgreSQL 16.15):

```sql
-- standby
SELECT pg_wal_replay_pause();

-- primary
UPDATE accounts SET email = 'new@example.com' WHERE id = 42;
INSERT INTO events (payload) SELECT repeat('x', 100) FROM generate_series(1, 100000);

SELECT application_name,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), sent_lsn)) AS send_gap,
       pg_size_pretty(pg_wal_lsn_diff(sent_lsn, flush_lsn))           AS flush_gap,
       pg_size_pretty(pg_wal_lsn_diff(flush_lsn, replay_lsn))         AS replay_gap,
       write_lag, flush_lag, replay_lag
FROM pg_stat_replication;
```

```text
 application_name | send_gap | flush_gap | replay_gap |    write_lag    |    flush_lag    |   replay_lag
------------------+----------+-----------+------------+-----------------+-----------------+-----------------
 standby1         | 0 bytes  | 0 bytes   | 23 MB      | 00:00:00.000192 | 00:00:00.002725 | 00:00:01.982859
```

Đọc kết quả: WAL đã **đến nơi và đã fsync** (hai gap đầu bằng 0), chỉ replay bị kẹt. Đổ lỗi cho mạng ở đây là sai. Chạy `pg_wal_replay_resume()` để tiếp tục.

`write_lag`, `flush_lag`, `replay_lag` là thời gian từ lúc primary flush WAL tới lúc nhận được xác nhận tương ứng từ standby. Khi hệ thống rảnh, chúng trở thành `NULL` hoặc giữ giá trị cũ, không phải "lag hiện tại".

### Bẫy `now() - pg_last_xact_replay_timestamp()`

```sql
-- standby đã bắt kịp hoàn toàn, chỉ là primary không ghi gì trong vài giây
SELECT now() - pg_last_xact_replay_timestamp() AS delay,
       pg_last_wal_receive_lsn() = pg_last_wal_replay_lsn() AS caught_up;
--       delay      | caught_up
--  00:00:04.317621 | t
```

❌ Cảnh báo chỉ dựa vào `delay` sẽ báo động giả lúc ít ghi.

✅ Kết hợp với so sánh LSN:

```sql
SELECT CASE
         WHEN pg_last_wal_receive_lsn() = pg_last_wal_replay_lsn() THEN interval '0'
         ELSE now() - pg_last_xact_replay_timestamp()
       END AS replay_delay;
```

Công thức này không phát hiện được trường hợp **mất kết nối** (không nhận thêm gì thì receive bằng replay). Vì vậy phải giám sát thêm từ primary (standby có còn trong `pg_stat_replication` không) và `pg_stat_wal_receiver` trên standby.

## 3. Replication slot

### Bảo vệ gì, nguy hiểm gì

Slot là ghi nhớ bền vững trên server: "consumer này mới lấy tới LSN X". Server **không xoá WAL** từ X trở đi.

- ✅ Standby restart hay đứt mạng vẫn bắt kịp được.
- ❌ Consumer biến mất mà slot còn: `pg_wal` phình tới khi hết đĩa, primary **PANIC và ngừng phục vụ**.
- ❌ Slot còn giữ `xmin` / `catalog_xmin` (logical slot, hoặc `hot_standby_feedback`) sẽ chặn vacuum dọn dead tuple.

```mermaid
flowchart TD
    S["Slot nhớ restart_lsn"] --> K["Giữ WAL từ restart_lsn"]
    K --> Q{"Consumer còn sống?"}
    Q -->|Có| OK["restart_lsn tiến lên, WAL cũ được dọn"]
    Q -->|Không| D["WAL tích luỹ, đĩa đầy dần"]
    D --> L{"Vượt max_slot_wal_keep_size?"}
    L -->|Có| X["Slot bị vô hiệu (lost), WAL được dọn"]
```

### Thí nghiệm: slot mồ côi

```sql
SELECT pg_create_physical_replication_slot('orphan', true);  -- true: giữ WAL ngay
INSERT INTO events (payload) SELECT repeat('x', 200) FROM generate_series(1, 200000);
CHECKPOINT;

SELECT slot_name, active, restart_lsn, wal_status, safe_wal_size,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots ORDER BY 1;
```

```text
 slot_name | active | restart_lsn | wal_status | safe_wal_size | retained
-----------+--------+-------------+------------+---------------+----------
 orphan    | f      | 0/3000028   | reserved   |               | 90 MB
 standby1  | t      | 0/89B0E70   | reserved   |               | 0 bytes
```

Đặt giới hạn rồi ghi tiếp:

```sql
ALTER SYSTEM SET max_slot_wal_keep_size = '64MB';
SELECT pg_reload_conf();
-- ngay lúc này orphan: wal_status = unreserved, safe_wal_size = -10161776
INSERT INTO events (payload) SELECT repeat('x', 200) FROM generate_series(1, 400000);
CHECKPOINT;
```

```text
 slot_name | active | restart_lsn | wal_status | safe_wal_size | retained
-----------+--------+-------------+------------+---------------+----------
 orphan    | f      |             | lost       |               |
 standby1  | t      | 0/10C4C218  | reserved   |      70991336 | 0 bytes

LOG:  invalidating obsolete replication slot "orphan"
```

| `wal_status` | Ý nghĩa |
|---|---|
| `reserved` | WAL cần thiết nằm trong `max_wal_size` |
| `extended` | Đã vượt `max_wal_size` nhưng còn được giữ |
| `unreserved` | Vượt giới hạn slot, WAL có thể bị xoá ở checkpoint tới, còn cứu được |
| `lost` | Slot hỏng. Consumer phải dựng lại |

Slot đã `lost` không dùng lại được:

```sql
SELECT pg_drop_replication_slot('orphan');
```

(`DROP_REPLICATION_SLOT` là lệnh của replication protocol, không phải SQL thường.)

### Hai lưới an toàn

| Tham số | Từ bản | Mặc định | Giới hạn theo |
|---|---|---|---|
| `max_slot_wal_keep_size` | 13 | `-1` (không giới hạn) | Dung lượng WAL slot được giữ |
| `idle_replication_slot_timeout` | 18 | `0` (tắt) | Thời gian slot không có kết nối |

```ini
max_slot_wal_keep_size        = 100GB
idle_replication_slot_timeout = 1d      # PostgreSQL 18+, chưa chạy thử trên 16
```

Cả hai được áp dụng **tại checkpoint**, nên tác dụng không tức thời. Đổi lại việc bảo vệ primary là consumer có thể bị mất slot. Từ PG17, `pg_replication_slots` có thêm `inactive_since` và `invalidation_reason` để giám sát.

`wal_keep_size` (mặc định 0) là cách khác: luôn giữ tối thiểu một lượng WAL, không cần slot, nhưng standby trễ quá mức đó thì vẫn đứt.

## 4. Query conflict trên standby

Primary vacuum xoá một row version, nhưng query trên standby vẫn cần nó. Replay phải chọn: **đợi** (lag tăng) hoặc **huỷ query**. `max_standby_streaming_delay` (mặc định `30s`) quyết định đợi bao lâu. Đây là tổng độ trễ cho phép khi áp dụng WAL đã nhận, không phải hạn riêng cho từng query.

Tái hiện với `max_standby_streaming_delay = '3s'`:

```sql
-- standby
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM jobs;          -- 10000
SELECT pg_sleep(20);
-- primary, trong lúc đó
DELETE FROM jobs;
VACUUM jobs;
```

```text
ERROR:  canceling statement due to conflict with recovery
DETAIL:  User query might have needed to see row versions that must be removed.
```

```sql
SELECT confl_snapshot, confl_lock, confl_bufferpin
FROM pg_stat_database_conflicts WHERE datname = current_database();
--  1 | 0 | 0
```

| Lựa chọn | Được | Mất |
|---|---|---|
| Giữ `max_standby_streaming_delay` thấp | Standby tươi, sẵn sàng failover | Query dài bị huỷ |
| Tăng cao hoặc `-1` | Query dài chạy xong | Replay lag lớn |
| `hot_standby_feedback = on` | Tránh conflict do vacuum | Primary giữ dead tuple, **bloat** |
| Standby riêng cho report | Tách hai nhu cầu | Thêm một máy |

`hot_standby_feedback` không tránh được conflict do **lock** (DDL, `DROP`, `TRUNCATE`, vacuum cắt đuôi bảng). Nó cũng không làm replay chậm hơn: cái giá nằm ở [vacuum trên primary](../05-maintenance-and-bloat/README.md). Ứng dụng đọc standby nên sẵn sàng retry lỗi SQLSTATE `40001`.

## 5. Bảng triệu chứng

| Triệu chứng | Nghi ngờ | Kiểm chứng | Hướng sửa |
|---|---|---|---|
| "Lag cao" chung chung | Chưa rõ chặng | Tách `send`/`flush`/`replay` | Xác định chặng rồi mới hành động |
| Replay gap lớn, flush gap nhỏ | Query dài trên standby, CPU/IO | `pg_stat_activity` trên standby | Tối ưu query, tách standby report, chỉnh delay |
| Đĩa primary tăng dù ghi đều | Slot inactive | `pg_replication_slots` với `active = f` | Khôi phục consumer hoặc drop slot |
| Lag nhảy vọt giờ batch | WAL sinh tăng đột biến | Tốc độ tăng `pg_current_wal_lsn()` | Chia batch nhỏ, chấp nhận lag ngắn |
| Dead tuple trên primary không giảm | `hot_standby_feedback` hoặc slot giữ `xmin` | `backend_xmin` trong `pg_stat_replication`, `xmin` trong slot | Xem [long transaction](../04-concurrency-and-locking/04-long-transactions-and-idle-in-transaction.md) |

Một batch lớn làm lag tăng tạm thời là hệ quả bình thường:

```sql
INSERT INTO events (tenant_id, event_type, created_at, payload)
SELECT tenant_id, event_type, created_at, payload FROM staging_import;  -- hàng triệu dòng
```

**Backpressure** nghĩa là để tầng ghi chậm lại theo khả năng của standby: batch job chia lô, kiểm tra lag giữa các lô, tạm dừng khi vượt ngưỡng.

```sql
-- giữa hai lô của batch job, chạy trên primary
SELECT coalesce(max(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)), 0) AS max_bytes_behind
FROM pg_stat_replication;
```

## 6. Lỗi thường gặp

- ❌ Tạo slot để thử (logical, CDC) rồi quên. ✅ Alert slot `active = f` quá vài phút, đặt `max_slot_wal_keep_size`.
- ❌ Cứ lag là đổ lỗi mạng. ✅ Tách chặng trước.
- ❌ Chỉ theo dõi một con số lag tổng. ✅ Alert riêng cho từng chặng, cho dung lượng `pg_wal`, cho slot.
- ❌ Chỉ coi lag là chuyện đọc dữ liệu cũ. ✅ Lag và slot còn là rủi ro đĩa trên **primary**.
- ❌ Bật `hot_standby_feedback` theo phản xạ. ✅ Hiểu đánh đổi bloat trước.

## 7. Câu hỏi phỏng vấn

> [!question]- Replica lag 30 giây, bạn điều tra thế nào?
> Tách send/write/flush/replay bằng LSN trong `pg_stat_replication`. Chỉ replay cao: query dài hoặc conflict trên standby, CPU/IO. Mọi chặng cùng tăng: primary sinh WAL đột biến hoặc mạng. Đồng thời xem `pg_replication_slots` để loại trừ slot bỏ quên.

> [!question]- Replication slot khác `wal_keep_size` thế nào?
> Slot giữ đúng phần consumer chưa lấy, không giới hạn nếu không đặt `max_slot_wal_keep_size`. `wal_keep_size` giữ một lượng cố định bất kể consumer.

> [!question]- Query báo cáo trên replica hay bị huỷ, sửa sao?
> Do recovery conflict. Chọn giữa tăng `max_standby_streaming_delay` (lag), `hot_standby_feedback` (bloat), standby riêng cho report, hoặc chia nhỏ query và retry.

## Tham khảo

- [pg_stat_replication](https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-REPLICATION-VIEW)
- [pg_replication_slots](https://www.postgresql.org/docs/current/view-pg-replication-slots.html)
- [Replication configuration](https://www.postgresql.org/docs/current/runtime-config-replication.html)
- [Handling query conflicts](https://www.postgresql.org/docs/current/hot-standby.html#HOT-STANDBY-CONFLICT)

---

⬅️ Bài trước: [Streaming replication](01-streaming-replication-and-wal-shipping.md) · ➡️ Bài sau: [Read replica, consistency và routing](03-read-replicas-consistency-and-routing.md)
