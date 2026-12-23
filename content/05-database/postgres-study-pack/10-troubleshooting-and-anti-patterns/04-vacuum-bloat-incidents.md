---
title: "Sự cố vacuum, bloat, wraparound và đầy đĩa"
status: done
---

# Sự cố vacuum, bloat, wraparound và đầy đĩa

> [!summary] Tóm tắt 30 giây
> - Dead tuple không giảm thì tìm thứ giữ **xmin horizon** trước khi chỉnh autovacuum.
> - Cảnh báo wraparound là khẩn cấp: gỡ thứ chặn, rồi `VACUUM` bảng cũ nhất.
> - Đĩa đầy vì `pg_wal`: xem replication slot và archiving. **Không** xoá file WAL bằng tay.

## Mục lục

- [1. Dead tuple không giảm](#1-dead-tuple-không-giảm)
- [2. Cảnh báo wraparound](#2-cảnh-báo-wraparound)
- [3. Đĩa đầy](#3-đĩa-đầy)
- [4. Autovacuum ăn I/O](#4-autovacuum-ăn-io)
- [5. Alert nên có](#5-alert-nên-có)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

Nền tảng: [autovacuum](../05-maintenance-and-bloat/01-autovacuum-vacuum-analyze-freeze.md), [bloat](../05-maintenance-and-bloat/02-table-bloat-and-index-bloat.md).

## 1. Dead tuple không giảm

```sql
SELECT 'session' AS source, pid::text AS id, age(backend_xmin) AS xmin_age, state
FROM pg_stat_activity WHERE backend_xmin IS NOT NULL
UNION ALL
SELECT 'slot', slot_name, greatest(age(xmin), age(catalog_xmin)), active::text
FROM pg_replication_slots
UNION ALL
SELECT 'standby', application_name, age(backend_xmin), state
FROM pg_stat_replication WHERE backend_xmin IS NOT NULL
UNION ALL
SELECT 'prepared', gid, age(transaction), owner FROM pg_prepared_xacts
ORDER BY xmin_age DESC NULLS LAST;
```

Gỡ nguồn đứng đầu, rồi `VACUUM (VERBOSE)` bảng và xác nhận `dead but not yet removable` về 0.

Nếu không có gì giữ: worker không đủ hoặc bị hãm. Xem `pg_stat_progress_vacuum`, tăng cost limit, hạ ngưỡng theo bảng.

## 2. Cảnh báo wraparound

```text
WARNING:  database "app" must be vacuumed within 39985967 transactions
```

```sql
SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY 2 DESC;
SELECT oid::regclass, age(relfrozenxid) FROM pg_class
WHERE relkind IN ('r','m','t') ORDER BY 2 DESC LIMIT 10;
```

1. Gỡ transaction cũ, prepared transaction, slot bỏ hoang.
2. `VACUUM` các bảng cũ nhất (không `FULL`, không `FREEZE`, chạy tay thì không bị hãm cost).
3. Nhiều bảng lớn: chạy song song nhiều session.
4. Theo dõi `age` giảm.
5. Sau sự cố: tìm vì sao autovacuum không theo kịp.

Đã đến mức server từ chối ghi: vẫn làm các bước trên, database vẫn đọc và vacuum được.

## 3. Đĩa đầy

```sql
SELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();

SELECT slot_name, active, wal_status,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;

SELECT failed_count, last_failed_wal, last_failed_time FROM pg_stat_archiver;

SELECT relname, pg_size_pretty(pg_total_relation_size(oid))
FROM pg_class WHERE relkind = 'r' ORDER BY pg_total_relation_size(oid) DESC LIMIT 10;
```

| Thủ phạm | Xử lý |
|---|---|
| Slot không tiêu thụ | Sửa consumer hoặc `pg_drop_replication_slot()`, đặt `max_slot_wal_keep_size` |
| `archive_command` lỗi | Sửa archive, WAL tự được dọn sau checkpoint |
| File tạm của query | Huỷ query, đặt `temp_file_limit` |
| Log | Xoay log |
| Bloat | Cần thêm đĩa **trước** khi viết lại bảng |

❌ Xoá file trong `pg_wal/` làm hỏng cluster. ✅ Mở rộng đĩa, gỡ nguyên nhân, để PostgreSQL tự dọn.

## 4. Autovacuum ăn I/O

Xem `pg_stat_activity` có `autovacuum: VACUUM ... (to prevent wraparound)` không. Giảm tải bằng cost delay, **không** tắt autovacuum và không kill lặp đi lặp lại. Đẩy việc freeze sang giờ thấp điểm bằng `VACUUM (FREEZE)` tay.

## 5. Alert nên có

| Chỉ số | Ngưỡng gợi ý |
|---|---|
| `max(age(datfrozenxid))` | Cảnh báo ở 500 triệu, khẩn ở 1 tỷ |
| Transaction lâu nhất | Vài phút với OLTP |
| WAL bị slot giữ | Theo dung lượng đĩa còn lại |
| `n_dead_tup / n_live_tup` bảng lớn | Tăng liên tục |
| Đĩa trống | Dưới 20% |
| `pg_stat_archiver.failed_count` | Tăng |

Ngưỡng là điểm khởi đầu, chỉnh theo tốc độ tiêu XID và ghi của hệ thống.

## 6. Câu hỏi phỏng vấn

> [!question]- `pg_wal` phình 200 GB, kiểm tra gì?
> Replication slot, `pg_stat_archiver`, `wal_keep_size`, checkpoint. Không xoá tay.

> [!question]- Vì sao một replica có thể làm primary bloat?
> `hot_standby_feedback` hoặc slot báo xmin cũ về primary, vacuum không được dọn.

## Tham khảo

- [Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- [Replication slots](https://www.postgresql.org/docs/current/warm-standby.html#STREAMING-REPLICATION-SLOTS)

---

⬅️ Trước: [Lock contention](03-lock-contention.md) · ➡️ Sau: [Sự cố replication lag](05-replication-lag-incidents.md)
