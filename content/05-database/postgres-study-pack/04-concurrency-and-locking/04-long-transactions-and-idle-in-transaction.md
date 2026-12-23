---
title: "Long transaction và idle in transaction"
status: done
---

# Long transaction và idle in transaction

> [!summary] Tóm tắt 30 giây
> - `idle in transaction`: đã `BEGIN`, đang không chạy gì, **vẫn giữ lock**.
> - Transaction giữ **snapshot** hoặc đã có **XID** chặn vacuum dọn dead tuple mới hơn nó.
> - Đặt `idle_in_transaction_session_timeout`. Bản 17 có thêm `transaction_timeout`.
> - Không gọi HTTP hay chờ người dùng trong transaction.

## Mục lục

- [1. Hai loại hại](#1-hai-loại-hại)
- [2. Khi nào vacuum bị chặn](#2-khi-nào-vacuum-bị-chặn)
- [3. Timeout làm lưới an toàn](#3-timeout-làm-lưới-an-toàn)
- [4. Pattern ứng dụng gây lỗi](#4-pattern-ứng-dụng-gây-lỗi)
- [5. Tìm và giám sát](#5-tìm-và-giám-sát)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Hai loại hại

| Giữ cái gì | Hại gì |
|---|---|
| Row lock, table lock | Người khác phải chờ, DDL xếp hàng |
| XID (đã ghi) hoặc snapshot (`backend_xmin`) | Vacuum không dọn được, bloat, XID không freeze được |
| Connection | Cạn pool |

```text
 pid  |        state        |    xact_age     | backend_xid | backend_xmin
 7780 | idle in transaction | 00:00:02.187502 |       79945 |
 7788 | active              | 00:00:00.978249 |       79946 |        79945
```

Session 7780 đã ghi nên có XID. Session 7788 đang chờ, `backend_xmin` của nó trỏ tới 79945.

## 2. Khi nào vacuum bị chặn

Không phải "mọi transaction đang mở đều chặn vacuum". Thí nghiệm chi tiết ở [visibility và vacuum](../01-storage-and-mvcc/03-visibility-vacuum-freeze.md#3-ai-giữ-horizon):

| Transaction đang mở (cùng database) | Chặn dọn dead tuple của bảng khác? |
|---|---|
| Read Committed, chỉ đọc, đang idle | **Không** (snapshot đã nhả sau mỗi câu) |
| Read Committed đã ghi (có XID), idle | Có |
| Repeatable Read hoặc Serializable | Có |
| Một câu query chạy rất lâu | Có, trong lúc câu đó chạy |
| Session ở database khác | Không (trừ catalog dùng chung) |

Ngoài session còn có: replication slot, prepared transaction (`pg_prepared_xacts`), standby bật `hot_standby_feedback`.

Về replication: transaction dài trên primary **không** tự làm chậm streaming replication. Nó ảnh hưởng logical decoding (phải giữ lại WAL và gom thay đổi), còn query dài trên standby có thể làm việc apply WAL bị hoãn. Xem [replication](../07-replication-and-ha/README.md).

## 3. Timeout làm lưới an toàn

```sql
SET idle_in_transaction_session_timeout = '1s';
BEGIN;
-- chờ 2 giây
SELECT 1;
```

```text
FATAL:  terminating connection due to idle-in-transaction timeout
server closed the connection unexpectedly
```

Cả **connection** bị đóng, không chỉ transaction. Pool của ứng dụng phải loại connection hỏng.

| Tham số | Cắt khi | Từ bản |
|---|---|---|
| `statement_timeout` | Một câu chạy quá lâu | |
| `idle_in_transaction_session_timeout` | Idle trong transaction quá lâu | 9.6 |
| `idle_session_timeout` | Idle ngoài transaction | 14 |
| `transaction_timeout` | **Cả transaction** quá lâu | **17** |

Trên 16: `SET transaction_timeout` báo `unrecognized configuration parameter`. Hai tham số đầu không bắt được transaction chạy hàng nghìn câu ngắn liên tiếp, đó là chỗ `transaction_timeout` bù vào.

```sql
ALTER ROLE api_user SET idle_in_transaction_session_timeout = '30s';
```

## 4. Pattern ứng dụng gây lỗi

❌

```javascript
await client.query('BEGIN');
await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [id]);
await paymentGateway.charge(order);        // 2-30 giây, lock vẫn giữ
await client.query('UPDATE orders SET status=$1 WHERE id=$2', ['paid', id]);
await client.query('COMMIT');
```

✅ Chia ba bước: (1) transaction ngắn ghi ý định (`status='paying'`, idempotency key), (2) gọi gateway **ngoài** transaction, (3) transaction ngắn ghi kết quả. Thêm job đối soát cho các đơn kẹt ở `paying`.

Các nguồn khác:

- ORM mở transaction bao quanh cả request (hoặc `@Transactional` bao cả lời gọi mạng).
- Gõ `BEGIN` trong `psql` rồi bỏ đi.
- Worker mở transaction rồi chờ message.
- Driver tắt autocommit: chỉ `SELECT` cũng mở transaction.
- Cursor duyệt hàng triệu row trong một transaction.

## 5. Tìm và giám sát

```sql
SELECT pid, application_name, state,
       now() - xact_start  AS xact_age,
       now() - state_change AS in_state,
       age(backend_xmin) AS xmin_age,
       left(query, 80) AS last_query
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
ORDER BY xact_start;
```

Cảnh báo gợi ý (ngưỡng tuỳ hệ thống): `xact_age` trên vài phút với OLTP, `idle in transaction` trên vài chục giây. Theo dõi thêm `n_dead_tup` và `age(datfrozenxid)`.

Báo cáo dài: chạy trên replica hoặc kho phân tích, chia nhỏ theo khoảng.

## 6. Câu hỏi phỏng vấn

> [!question]- `idle in transaction` nguy hiểm vì sao?
> Thời gian kéo dài không giới hạn, giữ lock và có thể giữ horizon của vacuum.

> [!question]- Autovacuum chạy đều mà bảng vẫn phình?
> Có thứ giữ xmin horizon: transaction dài, replication slot, prepared transaction, `hot_standby_feedback`. Log của `VACUUM (VERBOSE)` cho biết số tuple chết chưa dọn được và `removable cutoff`.

## Tham khảo

- [Client connection defaults: timeouts](https://www.postgresql.org/docs/current/runtime-config-client.html)
- [Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- [pg_stat_activity](https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-ACTIVITY-VIEW)

---

Trước: [Deadlock](03-deadlocks-and-lock-waits.md) · Sau: [Upsert và pattern an toàn](05-upserts-race-conditions-and-safe-concurrency-patterns.md)
