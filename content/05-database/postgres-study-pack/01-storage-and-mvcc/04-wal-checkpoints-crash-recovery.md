---
title: "WAL, checkpoint và crash recovery"
status: done
---

# WAL, checkpoint và crash recovery

> [!summary] Tóm tắt 30 giây
> - `COMMIT` đảm bảo **WAL** đã xuống đĩa, không đảm bảo data file đã cập nhật.
> - **Checkpoint** ghi dirty page xuống data file, giới hạn lượng WAL phải replay.
> - Lần sửa đầu tiên của mỗi page sau checkpoint ghi **cả page** vào WAL (full-page image).
> - WAL cũng là nền của replication, PITR và logical decoding.

## Mục lục

- [1. Vì sao cần WAL](#1-vì-sao-cần-wal)
- [2. Nhìn thấy WAL record thật](#2-nhìn-thấy-wal-record-thật)
- [3. Checkpoint](#3-checkpoint)
- [4. Full-page write](#4-full-page-write)
- [5. Crash recovery](#5-crash-recovery)
- [6. Đánh đổi độ bền: synchronous_commit và fsync](#6-đánh-đổi-độ-bền-synchronous_commit-và-fsync)
- [7. Giám sát](#7-giám-sát)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần WAL

Một transaction sửa nhiều page nằm rải rác. Ghi và `fsync` từng page lúc commit thì chậm, và crash giữa chừng để lại dữ liệu nửa vời. Thay vào đó: ghi **tuần tự** một nhật ký mô tả thay đổi, `fsync` nhật ký, còn page ghi sau.

```mermaid
sequenceDiagram
    participant T as Backend
    participant B as Shared buffers
    participant W as pg_wal
    participant D as Data files
    T->>B: sửa page (dirty)
    T->>W: thêm WAL record
    T->>W: COMMIT record + fsync
    W-->>T: client nhận COMMIT
    B->>D: checkpointer / bgwriter ghi sau
```

Quy tắc write-ahead: page chỉ được ghi xuống data file sau khi WAL mô tả nó đã bền vững. Mỗi page lưu **LSN** (vị trí trong WAL) của thay đổi cuối cùng.

## 2. Nhìn thấy WAL record thật

```sql
SELECT pg_current_wal_lsn();          -- LSN trước
BEGIN;
INSERT INTO snap_p VALUES (1,1);
UPDATE snap_p SET stock = 2 WHERE id = 1;
DELETE FROM snap_p WHERE id = 1;
COMMIT;
SELECT pg_current_wal_lsn();          -- LSN sau
```

`snap_p(id int PRIMARY KEY, stock int)`. Đọc bằng `pg_waldump -p $PGDATA/pg_wal -s <trước> -e <sau>` (rút gọn cột):

```text
rmgr: Heap        len (rec/tot): 54/330, tx: 942, desc: INSERT off: 7 ... FPW
rmgr: Btree       len (rec/tot): 53/133, tx: 942, desc: INSERT_LEAF off: 1 ... FPW
rmgr: Heap        len (rec/tot): 71/ 71, tx: 942, desc: HOT_UPDATE old_off: 7, new_off: 8
rmgr: Heap        len (rec/tot): 54/ 54, tx: 942, desc: DELETE off: 8, infobits: [KEYS_UPDATED]
rmgr: Transaction len (rec/tot): 34/ 34, tx: 942, desc: COMMIT
```

WAL ghi thay đổi **ở mức page**, không phải câu SQL. `FPW` là full-page write. Từ bản 15 có `pg_walinspect` để xem bằng SQL.

## 3. Checkpoint

Checkpoint ghi mọi dirty page xuống data file rồi ghi mốc vào WAL. WAL trước mốc (redo point) không còn cần cho crash recovery và có thể tái sử dụng, trừ khi replication slot, archiving hoặc `wal_keep_size` giữ lại.

Kích hoạt khi một trong hai tới trước: hết `checkpoint_timeout`, hoặc WAL sắp vượt `max_wal_size`. Ngoài ra còn lệnh `CHECKPOINT`, base backup, shutdown.

| Tham số | Mặc định | Ý nghĩa |
|---|---|---|
| `checkpoint_timeout` | 5min | Khoảng cách tối đa |
| `max_wal_size` | 1GB | Mốc **mềm** kích hoạt checkpoint, không phải trần cứng |
| `min_wal_size` | 80MB | Giữ sẵn để tái sử dụng |
| `checkpoint_completion_target` | 0.9 | Trải I/O trên 90% chu kỳ (mặc định từ bản 14) |
| `full_page_writes` | on | |
| `wal_level` | replica | |
| `wal_segment_size` | 16MB | |

| Checkpoint | Thưa | Dày |
|---|---|---|
| Lượng full-page image | Ít | Nhiều |
| Crash recovery | Lâu hơn | Nhanh hơn |
| Đĩa cho WAL | Nhiều hơn | Ít hơn |

Cấu hình thường gặp cho hệ ghi nhiều: tăng `max_wal_size` để checkpoint chủ yếu theo thời gian, rồi đo thời gian recovery.

## 4. Full-page write

Page PostgreSQL 8 KB thường lớn hơn đơn vị ghi nguyên tử của đĩa/OS. Crash giữa lúc ghi có thể để lại page nửa cũ nửa mới (**torn page**). Vì vậy lần sửa **đầu tiên** sau checkpoint ghi nguyên page vào WAL.

```sql
CHECKPOINT;
-- đo LSN quanh hai update liên tiếp trên cùng page
UPDATE vb SET v = v + 1 WHERE id = 1;
UPDATE vb SET v = v + 1 WHERE id = 2;
```

```text
 first_after_ckpt | second
------------------+--------
            13936 |    112
```

Cùng một thao tác, lần đầu tốn gấp hơn 100 lần WAL. `EXPLAIN` cũng cho biết:

```sql
EXPLAIN (ANALYZE, WAL, COSTS OFF, TIMING OFF) UPDATE vb SET v = v + 1;
```

```text
 Update on vb (actual rows=0 loops=1)
   WAL: records=30021 fpi=144 bytes=2841592
```

`fpi` là số full-page image. `wal_compression` (mặc định `off`) nén các image này: `pglz`, `lz4`, `zstd` (bản 15+). Từ bản 19, `on` chọn phương pháp tốt nhất có sẵn thay vì luôn `pglz`.

## 5. Crash recovery

```mermaid
flowchart TB
    A["Khởi động, thấy không shutdown sạch"] --> B["Đọc pg_control, tìm redo point"]
    B --> C["Replay WAL từ đó tới hết"]
    C --> D["Ghi checkpoint, mở cho kết nối"]
```

PostgreSQL chỉ **redo**, không có pha undo. Transaction chưa commit lúc crash coi như aborted: tuple của nó vô hình nhờ MVCC, vacuum dọn sau.

Ví dụ: webhook thanh toán cập nhật `payments.status = 'succeeded'`, commit xong, server mất điện 2 giây sau. Data file còn giá trị cũ, nhưng replay WAL khôi phục đúng.

Điều đó chỉ đúng nếu đĩa thật sự thực hiện `fsync`. Ổ có write cache không có nguồn dự phòng mà báo "đã ghi" thì vẫn mất dữ liệu. Data checksum (mặc định bật khi `initdb` từ bản 18) giúp **phát hiện** page hỏng, không tự sửa.

> [!note]
> Crash recovery trong bài này mô tả theo tài liệu, không được mô phỏng khi kiểm chứng.

## 6. Đánh đổi độ bền: synchronous_commit và fsync

| `synchronous_commit` | `COMMIT` trả về khi | Crash primary có mất commit đã báo? |
|---|---|---|
| `on` (mặc định) | WAL fsync ở primary (và standby đồng bộ nếu có) | Không |
| `remote_apply` | Standby đồng bộ đã replay | Không, và đọc standby thấy ngay |
| `remote_write` | Standby đã ghi vào OS | Không (primary) |
| `local` | Chỉ fsync ở primary | Không (primary), standby có thể thiếu |
| `off` | Chưa fsync | **Có thể mất** vài trăm ms cuối, database vẫn nhất quán |

```sql
BEGIN;
SET LOCAL synchronous_commit = off;   -- chỉ cho log không quan trọng
INSERT INTO activity_logs (tenant_id, entity_type, entity_id, action)
VALUES (7, 'task', 1, 'viewed');
COMMIT;
```

> [!warning] `fsync = off` khác hẳn
> `synchronous_commit = off` chỉ mất các transaction gần nhất. `fsync = off` có thể **hỏng cả database** khi crash. Chỉ dùng cho dữ liệu dựng lại được.

Commit nhiều transaction nhỏ: gộp thành batch giảm số lần fsync hiệu quả hơn mọi tham số.

## 7. Giám sát

Bản **16 trở về trước** dùng `pg_stat_bgwriter` (`checkpoints_timed`, `checkpoints_req`). Từ **bản 17** số liệu checkpoint chuyển sang `pg_stat_checkpointer`:

```sql
-- bản 16
SELECT checkpoints_timed, checkpoints_req, buffers_checkpoint FROM pg_stat_bgwriter;

-- bản 17 trở lên
SELECT num_timed, num_requested, buffers_written FROM pg_stat_checkpointer;
```

```sql
SELECT wal_records, wal_fpi, pg_size_pretty(wal_bytes) FROM pg_stat_wal;   -- bản 14+
SELECT slot_name, active,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;
```

`requested` cao hơn nhiều so với `timed` là dấu hiệu `max_wal_size` nhỏ (trừ khi do lệnh thủ công hay backup). Log `checkpoints are occurring too frequently` nói cùng điều đó.

## 8. Lỗi thường gặp

❌ Backup bằng cách copy thư mục dữ liệu khi server đang chạy.
✅ Dùng `pg_basebackup` hoặc công cụ backup hiểu WAL. Xem [backup và PITR](../07-replication-and-ha/05-backup-base-backup-and-point-in-time-recovery.md).

❌ Xoá file trong `pg_wal` bằng tay khi đầy đĩa.
✅ Database có thể không khởi động được. Tìm nguyên nhân giữ WAL: slot, `archive_command` lỗi, `wal_keep_size`.

❌ Tắt `full_page_writes` để giảm WAL.
✅ Chỉ an toàn khi storage đảm bảo ghi nguyên page. Hãy nén WAL hoặc giãn checkpoint.

❌ Nghĩ `max_wal_size` chặn được đĩa đầy.
✅ Đặt `max_slot_wal_keep_size` và cảnh báo dung lượng.

## 9. Câu hỏi phỏng vấn

> [!question]- Crash ngay sau COMMIT, trước khi data file được ghi, có mất dữ liệu không?
> Không (với `synchronous_commit` khác `off` và đĩa fsync thật). COMMIT record đã bền vững, recovery replay từ redo point.

> [!question]- Vì sao WAL tăng vọt ngay sau checkpoint?
> Full-page image cho lần sửa đầu của mỗi page. Giãn checkpoint và bật `wal_compression` làm giảm.

> [!question]- PostgreSQL có undo log không?
> Không. Phiên bản cũ nằm trong heap, abort chỉ đánh dấu XID. Vì vậy recovery chỉ redo, còn chi phí dọn dẹp dồn cho vacuum.

## Tham khảo

- [Reliability and WAL](https://www.postgresql.org/docs/current/wal.html)
- [WAL Configuration](https://www.postgresql.org/docs/current/wal-configuration.html)
- [pg_waldump](https://www.postgresql.org/docs/current/pgwaldump.html), [pg_walinspect](https://www.postgresql.org/docs/current/pgwalinspect.html)
- [PostgreSQL 17 release notes](https://www.postgresql.org/docs/17/release-17.html)

---

Trước: [Visibility, vacuum, freeze](03-visibility-vacuum-freeze.md) · Sau: [Transaction và snapshot](05-transactions-and-snapshots.md)
