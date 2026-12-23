---
title: "Transaction và snapshot"
status: done
---

# Transaction và snapshot

> [!summary] Tóm tắt 30 giây
> - Transaction là đơn vị **atomic**, đồng thời quyết định **snapshot** được lấy khi nào.
> - `READ COMMITTED`: snapshot mới cho **mỗi câu lệnh**.
> - `REPEATABLE READ`: một snapshot cho **cả transaction**, ghi đè thay đổi của người khác thì lỗi, phải retry.
> - Một lỗi làm cả transaction **aborted** cho tới khi `ROLLBACK`.

## Mục lục

- [1. Ranh giới transaction](#1-ranh-giới-transaction)
- [2. Snapshot là gì](#2-snapshot-là-gì)
- [3. READ COMMITTED và REPEATABLE READ, chạy thật](#3-read-committed-và-repeatable-read-chạy-thật)
- [4. Lỗi trong transaction và savepoint](#4-lỗi-trong-transaction-và-savepoint)
- [5. Thứ gì không rollback](#5-thứ-gì-không-rollback)
- [6. Timeout bảo vệ](#6-timeout-bảo-vệ)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ranh giới transaction

Không có `BEGIN` thì mỗi câu lệnh là một transaction riêng (autocommit).

```sql
BEGIN;
INSERT INTO orders (user_id, total_cents) VALUES (42, 125000);
INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
VALUES (currval(pg_get_serial_sequence('orders','id')), 77, 1, 125000);
UPDATE products SET stock = stock - 1 WHERE id = 77 AND stock >= 1;
-- ứng dụng kiểm tra số row bị ảnh hưởng: 0 thì ROLLBACK
COMMIT;
```

Ranh giới này quyết định bốn thứ: atomic, snapshot, **thời gian giữ lock** (tới `COMMIT`/`ROLLBACK`) và việc [cản vacuum](03-visibility-vacuum-freeze.md#3-ai-giữ-horizon).

## 2. Snapshot là gì

```sql
SELECT pg_current_snapshot();   -- ví dụ 897:897:
```

Định dạng `xmin:xmax:xip_list`:

- XID < `xmin`: đã kết thúc.
- XID >= `xmax`: chưa bắt đầu với snapshot này, vô hình.
- XID trong `xip_list`: đang chạy lúc chụp, vô hình dù sau đó commit.

Kết hợp với trạng thái commit/abort trong `pg_xact` để quyết định [visibility](02-mvcc-row-versions.md#3-quy-tắc-nhìn-thấy-bản-rút-gọn). Snapshot được lấy ở **câu lệnh đầu tiên**, không phải tại `BEGIN`.

## 3. READ COMMITTED và REPEATABLE READ, chạy thật

Bảng `snap_p(id, stock)` có row `(77, 50)`. Session 1 đọc, chờ 3 giây, đọc lại. Giữa chừng session 2 chạy `UPDATE snap_p SET stock=49 WHERE id=77;`.

**READ COMMITTED** (mặc định):

```text
BEGIN ISOLATION LEVEL READ COMMITTED;
SELECT stock, pg_current_snapshot() ...   ->  50 | 897:897:
-- session 2 commit
SELECT stock, pg_current_snapshot() ...   ->  49 | 898:898:
UPDATE snap_p SET stock=stock-1 ...       ->  UPDATE 1   (stock = 48)
```

**REPEATABLE READ**:

```text
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT stock, pg_current_snapshot() ...   ->  50 | 900:900:
-- session 2 commit
SELECT stock, pg_current_snapshot() ...   ->  50 | 900:900:
UPDATE snap_p SET stock=stock-1 ...
ERROR:  could not serialize access due to concurrent update
```

| | `READ COMMITTED` | `REPEATABLE READ` | `SERIALIZABLE` |
|---|---|---|---|
| Snapshot | Mỗi câu lệnh | Cả transaction | Cả transaction + theo dõi phụ thuộc đọc/ghi |
| Ghi row đã bị người khác sửa và commit | Đọc lại bản mới rồi làm tiếp | Lỗi `40001` | Lỗi `40001` |
| Cần retry | Hiếm (deadlock) | Có | Có |

`SERIALIZABLE` và các anomaly được phân tích ở [isolation level](../04-concurrency-and-locking/01-isolation-levels-and-anomalies.md).

Đặt isolation:

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
-- nhiều SELECT báo cáo khớp nhau tại cùng một thời điểm
COMMIT;
```

## 4. Lỗi trong transaction và savepoint

Sau một lỗi, mọi lệnh tiếp theo bị từ chối:

```text
ERROR:  current transaction is aborted, commands ignored until end of transaction block
```

`COMMIT` lúc này thực chất là rollback. Muốn làm tiếp phải dùng savepoint:

```sql
BEGIN;
INSERT INTO accounts (tenant_id, email) VALUES (7, 'new@example.com');
SAVEPOINT s1;
INSERT INTO accounts (tenant_id, email) VALUES (7, 'new@example.com'); -- trùng, lỗi
ROLLBACK TO SAVEPOINT s1;
INSERT INTO accounts (tenant_id, email) VALUES (7, 'other@example.com');
COMMIT;
```

Savepoint tạo subtransaction, đừng đặt hàng nghìn cái trong một transaction. Trùng khoá là tình huống bình thường thì dùng [`ON CONFLICT`](../04-concurrency-and-locking/05-upserts-race-conditions-and-safe-concurrency-patterns.md).

## 5. Thứ gì không rollback

| Thứ | Vì sao |
|---|---|
| `nextval()` của sequence và identity | Để các transaction không chờ nhau. Id **có lỗ** là bình thường |
| Hiệu ứng ngoài database (HTTP, email) | Database không biết |
| `NOTIFY` | Ngược lại: chỉ gửi khi commit |

Cần số liên tục không lỗ (số hoá đơn) thì dùng bảng đếm và `UPDATE ... RETURNING` trong cùng transaction, chấp nhận các transaction xếp hàng.

## 6. Timeout bảo vệ

| Tham số | Huỷ cái gì | Mặc định |
|---|---|---|
| `statement_timeout` | Một câu lệnh chạy quá lâu | 0 (tắt) |
| `lock_timeout` | Chờ lock quá lâu | 0 |
| `idle_in_transaction_session_timeout` | Session idle trong transaction (ngắt kết nối) | 0 |
| `transaction_timeout` (bản 17+) | Tổng thời gian transaction | 0 |

```sql
ALTER ROLE app_user SET statement_timeout = '5s';
ALTER ROLE app_user SET idle_in_transaction_session_timeout = '30s';
```

Đặt theo role hoặc transaction tốt hơn đặt toàn cục, vì migration và báo cáo cần giới hạn khác.

## 7. Lỗi thường gặp

❌ Đọc tồn kho, tính trong code, ghi lại giá trị tuyệt đối:

```sql
SELECT stock FROM products WHERE id = 77;          -- 1
UPDATE products SET stock = 0 WHERE id = 77;       -- hai request cùng làm thế: bán 2 lần
```

✅ Điều kiện và phép tính nằm trong một câu:

```sql
UPDATE products SET stock = stock - 1 WHERE id = 77 AND stock >= 1;
```

❌ Thư viện/ORM mở transaction rồi code gọi API ngoài 3 tới 10 giây.
✅ Ghi trạng thái `pending`, commit, gọi API, mở transaction mới ghi kết quả (kèm idempotency key).

❌ Nuốt lỗi `40001`/`40P01`.
✅ Retry **cả transaction** (đọc lại dữ liệu), có giới hạn số lần và backoff.

❌ Dùng `REPEATABLE READ` cho job báo cáo chạy hàng giờ trên primary.
✅ Chia nhỏ, chạy trên replica, hoặc dùng bảng tổng hợp.

## 8. Câu hỏi phỏng vấn

> [!question]- READ COMMITTED và REPEATABLE READ khác nhau thế nào trong PostgreSQL?
> Thời điểm lấy snapshot. Minh hoạ bằng hai `SELECT` có một commit xen giữa. `REPEATABLE READ` của PostgreSQL còn chặn phantom read, và báo lỗi khi update row đã bị thay đổi.

> [!question]- Vì sao id tự tăng bị nhảy số?
> Sequence không rollback, ngoài ra còn do cache sequence, `ON CONFLICT` và crash. Đừng dựa vào tính liên tục.

> [!question]- Autocommit có nghĩa không có transaction?
> Ngược lại: mỗi câu lệnh là một transaction đầy đủ. `UPDATE` một triệu row vẫn atomic.

## Tham khảo

- [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
- [Transactions tutorial](https://www.postgresql.org/docs/current/tutorial-transactions.html)
- [Snapshot functions](https://www.postgresql.org/docs/current/functions-info.html#FUNCTIONS-PG-SNAPSHOT)
- [Client connection defaults: timeouts](https://www.postgresql.org/docs/current/runtime-config-client.html)

---

Trước: [WAL, checkpoint](04-wal-checkpoints-crash-recovery.md) · Sau: [02: Planner và execution](../02-query-planner-and-execution/README.md)
