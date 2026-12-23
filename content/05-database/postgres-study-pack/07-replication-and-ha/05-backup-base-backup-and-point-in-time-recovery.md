---
title: "Backup, base backup và point-in-time recovery"
status: done
---

# Backup, base backup và point-in-time recovery

> [!summary] Tóm tắt 30 giây
> - **Replication không phải backup**: lỗi logic (xoá nhầm, migration hỏng) được replay sang mọi standby.
> - **PITR** = base backup + WAL archive liên tục + recovery target.
> - PG17+ có **incremental backup**: `pg_basebackup --incremental` và `pg_combinebackup`.
> - `pg_dump` là backup logic, không làm PITR được.
> - Backup chưa restore thử thì chưa phải backup.

## Mục lục

- [1. Replication không phải backup](#1-replication-không-phải-backup)
- [2. Các loại backup](#2-các-loại-backup)
- [3. Base backup và WAL archive](#3-base-backup-và-wal-archive)
- [4. Thực hành PITR](#4-thực-hành-pitr)
- [5. Incremental backup (PostgreSQL 17+)](#5-incremental-backup-postgresql-17)
- [6. Công cụ quản lý backup](#6-công-cụ-quản-lý-backup)
- [7. Chiến lược là một phần của thiết kế](#7-chiến-lược-là-một-phần-của-thiết-kế)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Replication không phải backup

```mermaid
flowchart TD
    B["DELETE nhầm trên primary rồi COMMIT"] --> R["Mọi standby replay y hệt"]
    R --> N["Không replica nào còn bản cũ"]
    N --> P["Chỉ base backup + WAL archive quay lại được trước lúc DELETE"]
```

| | Replication (HA) | Backup + PITR (DR) |
|---|---|---|
| Mục đích | Phục vụ tiếp khi node chết | Quay về trước khi có lỗi |
| Chống | Hỏng node, hardware | Xoá nhầm, migration hỏng, bug ghi sai, corruption phát hiện muộn |
| Có bản cũ | Không | Có, trong phạm vi retention |
| Thời gian phục hồi | Giây tới phút | Phút tới giờ |

Hai ví dụ điển hình:

```sql
DELETE FROM orders WHERE created_at < '2026-01-01';   -- quên AND status = 'cancelled'

ALTER TABLE activity_logs DROP COLUMN metadata;       -- lẽ ra chỉ rename
```

`recovery_min_apply_delay` (standby cố ý trễ, ví dụ 1 giờ) cho bạn một cửa sổ để lấy lại dữ liệu nhanh, nhưng **không thay** backup.

## 2. Các loại backup

| Loại | Công cụ | PITR | Khác major | Hợp với |
|---|---|---|---|---|
| Logical | `pg_dump`, `pg_dumpall`, `pg_restore` | Không (một thời điểm dump) | Có | Database nhỏ, lấy lại một bảng, upgrade |
| Physical full | `pg_basebackup` | Có, kèm WAL archive | Không | Nền tảng DR |
| Physical incremental | `pg_basebackup --incremental` (17+) | Có | Không | Database lớn, ít thay đổi |
| Snapshot filesystem/volume | Công cụ của hạ tầng | Có, nếu làm đúng | Không | Cloud, volume lớn |

```bash
pg_dump -Fc -d shop -f shop.dump
pg_restore -d shop_restore -t orders shop.dump    # lấy riêng một bảng
pg_dumpall --globals-only > globals.sql           # role, tablespace: pg_dump không gồm
```

Snapshot phải **atomic trên mọi volume** (data, WAL, tablespace). Không làm được thì dùng `pg_backup_start()` / `pg_backup_stop()` quanh lúc copy. `cp -r` data directory đang chạy mà không có hai hàm đó sẽ cho bản sao hỏng.

## 3. Base backup và WAL archive

- **Base backup**: bản sao vật lý cả cluster, là điểm xuất phát.
- **WAL archive**: mọi segment WAL sau đó, lưu ở nơi bền vững và **tách khỏi máy database**.
- **Recovery target**: điểm dừng replay.

```mermaid
sequenceDiagram
    participant BB as Base backup 00h00
    participant A as WAL archive
    participant I as Sự cố 09h15
    participant R as Restore
    BB->>A: WAL archive liên tục từ 00h00
    I->>A: DELETE nhầm cũng nằm trong WAL
    R->>BB: giải nén vào máy mới
    R->>A: replay tới 09h14
    Note over R: Dừng trước sự cố
```

### `archive_command` phải đúng hai điều

1. Trả mã 0 **khi và chỉ khi** file đã được lưu an toàn. PostgreSQL sẽ xoá segment dựa vào đó.
2. **Không ghi đè** file đã tồn tại.

```ini
archive_mode    = on          # đổi cần restart
archive_command = 'test ! -f /wal_archive/%f && cp %p /wal_archive/%f'
archive_timeout = 60s         # chặn trên độ trễ archive khi ít ghi
```

Ví dụ `cp` trên chỉ để học: chưa fsync, chưa nén, chưa đẩy ra ngoài máy. Archive thất bại thì WAL dồn trong `pg_wal` tới khi đầy đĩa và server PANIC.

RPO của archive bằng độ trễ của segment cuối. Muốn gần 0, dùng thêm `pg_receivewal` để stream WAL ra kho.

```sql
SELECT archived_count, failed_count, last_failed_wal, last_archived_time
FROM pg_stat_archiver;
```

Khi `archive_command` trỏ vào thư mục không tồn tại:

```text
archived_count  | 0
failed_count    | 3
last_failed_wal | 000000020000000000000003
```

Alert khi `failed_count` tăng, hoặc `last_archived_time` cũ bất thường.

## 4. Thực hành PITR

Đã chạy trên 16.15. Cluster có 1000 đơn hàng và `archive_mode = on`.

```bash
# 1. Base backup và kiểm tra toàn vẹn
pg_basebackup -h $B/sock -p 55435 -D $B/base -c fast -X stream
pg_verifybackup $B/base
# backup successfully verified
```

```sql
-- 2. Sau backup, ghi thêm, ghi nhớ mốc thời gian, rồi gây sự cố
INSERT INTO orders VALUES (1001, 'done');
SELECT now();                          -- 2026-12-22 07:41:52.466968+00
DELETE FROM orders WHERE id <= 900;    -- DELETE 900
INSERT INTO orders VALUES (1002, 'done');
SELECT count(*) FROM orders;           -- 102
SELECT pg_switch_wal();                -- đẩy segment hiện tại vào archive
```

```bash
# 3. Restore sang thư mục khác (không đè cluster đang chạy)
cp -a $B/base $B/restore
cat >> $B/restore/postgresql.conf <<'EOF'
port = 55436
archive_mode = off
restore_command = 'cp /tmp/be_pg2_repl/archive/%f %p'
recovery_target_time = '2026-12-22 07:41:52.466968+00'
recovery_target_action = 'pause'
EOF
touch $B/restore/recovery.signal
pg_ctl -D $B/restore -l $B/restore.log start
```

```text
LOG:  starting point-in-time recovery to 2026-12-22 07:41:52.466968+00
LOG:  restored log file "000000010000000000000002" from archive
LOG:  consistent recovery state reached at 0/2000100
LOG:  recovery stopping before commit of transaction 733, time 2026-12-22 07:41:53.51919+00
LOG:  pausing at the end of recovery
```

```sql
-- 4. Đang pause: đọc được, kiểm tra trước khi quyết định
SELECT pg_is_in_recovery(), pg_get_wal_replay_pause_state();   -- t | paused
SELECT count(*), max(id) FROM orders;                          -- 1001 | 1001

-- 5. Đúng rồi thì kết thúc recovery
SELECT pg_wal_replay_resume();
SELECT pg_is_in_recovery();                                    -- f, mở timeline 2
```

900 dòng đã trở lại. Dòng `1002` ghi **sau** mốc thì không có: PITR đưa cả cluster về quá khứ. Thường bạn restore ra máy phụ rồi **chỉ chép lại phần bị mất** (bằng `pg_dump -t`) thay vì thay primary.

### Các tham số recovery

| Tham số | Ghi chú |
|---|---|
| `recovery_target_time` / `_xid` / `_lsn` / `_name` / `recovery_target = 'immediate'` | Chỉ đặt **một**. `_name` dùng điểm tạo bởi `pg_create_restore_point()` |
| `recovery_target_inclusive` | Mặc định `on` |
| `recovery_target_timeline` | Mặc định `latest`, đặt `current` hoặc số timeline khi cần |
| `recovery_target_action` | Mặc định `pause`, có `promote`, `shutdown` |

- Mốc phải **sau** thời điểm base backup kết thúc.
- Thời gian nên ghi kèm offset số (`+07`), tránh viết tắt múi giờ.
- `recovery.signal` cho PITR, `standby.signal` cho standby. `recovery.conf` không còn từ PG12.
- File `postgresql.conf`, `pg_hba.conf` sửa tay không nằm trong WAL: sao lưu riêng.

```mermaid
flowchart TD
    I["Phát hiện sự cố dữ liệu"] --> Q1{"Đã COMMIT chưa?"}
    Q1 -->|Chưa| RB["ROLLBACK"]
    Q1 -->|Rồi| Q2{"Còn base backup trước sự cố và đủ WAL?"}
    Q2 -->|Có| P["Restore sang máy phụ, PITR, chép lại dữ liệu"]
    Q2 -->|Không| L["Mất dữ liệu phần thiếu"]
```

## 5. Incremental backup (PostgreSQL 17+)

Chỉ chép các block thay đổi từ backup trước, nhờ **WAL summarizer**. Lệnh theo tài liệu, **chưa chạy thử** (môi trường là 16).

```ini
summarize_wal = on            # mặc định off
wal_summary_keep_time = 10d   # phải dài hơn khoảng cách giữa hai backup
```

```bash
pg_basebackup -D /backup/full  -c fast                                        # chủ nhật
pg_basebackup -D /backup/incr1 --incremental=/backup/full/backup_manifest     # thứ hai
pg_basebackup -D /backup/incr2 --incremental=/backup/incr1/backup_manifest    # thứ ba

# restore: ghép thành một full backup tổng hợp, đúng thứ tự cũ -> mới
pg_combinebackup /backup/full /backup/incr1 /backup/incr2 -o /restore/data
# rồi cấu hình restore_command + recovery.signal như PITR thường
```

```mermaid
flowchart LR
    F["full"] --> I1["incr1"] --> I2["incr2"]
    F --> C["pg_combinebackup"]
    I1 --> C
    I2 --> C
    C --> D["data directory đầy đủ"]
```

| Lưu ý | Chi tiết |
|---|---|
| Phụ thuộc chuỗi | Mất một mắt xích là mất các bản sau. PostgreSQL **không** theo dõi phụ thuộc hộ bạn |
| Không chạy trực tiếp | Bản incremental phải qua `pg_combinebackup` |
| Checksum | Đổi trạng thái checksum (`pg_checksums`) thì chụp full mới |
| PG18 | `pg_combinebackup --link`, `pg_verifybackup` kiểm được backup dạng tar |

## 6. Công cụ quản lý backup

Ngoài công cụ có sẵn, production thường dùng công cụ lo lịch, nén, mã hoá, đẩy object storage, retention, kiểm tra:

| Công cụ | Điểm mạnh |
|---|---|
| **pgBackRest** | Full/differential/incremental, song song, S3/Azure/GCS. Kho mã từng bị đóng tháng 4/2026 rồi tiếp tục nhờ nhóm nhà tài trợ, bản 2.60.2 ra ngày 21/12/2026 |
| **Barman** | Máy backup tập trung cho nhiều server |
| **WAL-G** | Gọn, hướng object storage |
| Dịch vụ managed | PITR có sẵn, kiểm tra retention và quyền xoá |

Chọn công cụ thì kiểm tra nó đã hỗ trợ đúng major version của bạn chưa và dự án còn được bảo trì không.

## 7. Chiến lược là một phần của thiết kế

Quyết định cùng lúc với thiết kế hệ thống:

- **RPO/RTO cho DR** (khác RPO/RTO của [HA](04-failover-promotion-and-ha-trade-offs.md)). RTO gồm copy base backup và replay WAL: base backup càng thưa thì replay càng lâu.
- **Retention**: phải dài hơn thời gian **phát hiện** sự cố. Phát hiện sau 10 ngày mà chỉ giữ 7 ngày thì không cứu được.
- **Khớp với vòng đời dữ liệu**: partition đã [`DROP` theo retention](../06-partitioning-and-large-tables/04-retention-archival-and-drop-partition-patterns.md) chỉ lấy lại được khi backup trước đó còn. Hai policy không tự trùng nhau.
- **Quy tắc 3-2-1**: ba bản, hai loại lưu trữ, một bản khác site. Thêm khoá chống xoá (object lock) và tài khoản riêng để chống ransomware.

| Cơ chế | Chống | Không chống | Việc phải làm |
|---|---|---|---|
| Streaming replication | Hỏng node | Lỗi đã commit | Giám sát lag |
| Base backup định kỳ | Mất cả cụm (về mốc backup) | Dữ liệu sau mốc | Verify, lưu trữ |
| WAL archive | Lấp khoảng giữa hai backup | Không dùng được nếu thiếu base backup hoặc thủng một segment | Giám sát, retention |
| PITR | Sự cố logic tại thời điểm cụ thể | Lỗi có trước backup xa nhất còn giữ | Diễn tập restore |

**Restore test định kỳ** (tự động càng tốt): restore ra máy sạch, chạy vài truy vấn đối chiếu, đo thời gian. `pg_verifybackup` chỉ kiểm file khớp manifest, **không** chứng minh restore được.

## 8. Lỗi thường gặp

- ❌ Có replica nên bỏ backup. ✅ Backup độc lập với HA.
- ❌ `archive_command` lỗi nhiều ngày không ai biết (hết hạn credential). ✅ Alert theo `pg_stat_archiver`.
- ❌ Chỉ biết "backup chạy mỗi đêm". ✅ Restore test, có runbook viết sẵn.
- ❌ Retention WAL ngắn hơn thời gian phát hiện lỗi. ✅ Tính theo thực tế tổ chức.
- ❌ Restore đè lên cluster production. ✅ Restore sang chỗ khác.
- ❌ Cluster restore vẫn giữ `archive_command` cũ và ghi vào archive production. ✅ Tắt `archive_mode` hoặc đổi đích.

## 9. Câu hỏi phỏng vấn

> [!question]- Có 2 read replica rồi, cần backup nữa không?
> Cần. Replica chống hỏng node, không chống lỗi logic đã commit. Chỉ base backup + WAL archive quay được về trước sự cố, và chỉ đáng tin khi đã restore thử.

> [!question]- PITR hoạt động thế nào?
> Restore base backup, đặt `restore_command` và một recovery target, tạo `recovery.signal`. Server replay WAL từ archive tới target, pause để kiểm tra, rồi promote sang timeline mới.

> [!question]- `pg_dump` hàng đêm đã đủ chưa?
> RPO tới 24 giờ, restore database lớn rất lâu, không có PITR. Đủ cho database nhỏ ít quan trọng, không đủ cho hệ thống giao dịch.

> [!question]- Incremental backup khác WAL archive thế nào?
> Incremental rút ngắn việc chụp backup (và lượng WAL phải replay nếu chụp dày). Nó là mốc rời rạc, còn WAL archive mới cho phép dừng ở thời điểm bất kỳ.

## Tham khảo

- [Continuous Archiving and PITR](https://www.postgresql.org/docs/current/continuous-archiving.html)
- [pg_basebackup](https://www.postgresql.org/docs/current/app-pgbasebackup.html) · [pg_combinebackup](https://www.postgresql.org/docs/current/app-pgcombinebackup.html) · [pg_verifybackup](https://www.postgresql.org/docs/current/app-pgverifybackup.html)
- [Recovery target settings](https://www.postgresql.org/docs/current/runtime-config-wal.html#RUNTIME-CONFIG-WAL-RECOVERY-TARGET)
- [pgBackRest news](https://pgbackrest.org/news.html)

---

⬅️ Bài trước: [Failover, promotion và HA](04-failover-promotion-and-ha-trade-offs.md) · ➡️ Bài sau: [Vì sao connection đắt trong PostgreSQL](../08-connection-management/01-why-connections-are-expensive-in-postgres.md)
