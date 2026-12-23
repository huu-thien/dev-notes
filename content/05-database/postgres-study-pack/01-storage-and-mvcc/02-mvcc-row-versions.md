---
title: "MVCC: mỗi lần ghi tạo ra một phiên bản"
status: done
---

# MVCC: mỗi lần ghi tạo ra một phiên bản

> [!summary] Tóm tắt 30 giây
> - `INSERT` tạo tuple có `xmin`. `DELETE` đặt `xmax`. `UPDATE` làm cả hai.
> - `ROLLBACK` không xoá gì: tuple của transaction abort đơn giản là vô hình.
> - **HOT update**: không đổi cột có index và page còn chỗ thì không phải thêm index entry.
> - Cái giá: dead tuple, phải vacuum.

## Mục lục

- [1. Ý tưởng](#1-ý-tưởng)
- [2. INSERT, UPDATE, DELETE, ROLLBACK trên page thật](#2-insert-update-delete-rollback-trên-page-thật)
- [3. Quy tắc nhìn thấy, bản rút gọn](#3-quy-tắc-nhìn-thấy-bản-rút-gọn)
- [4. Hai transaction cùng chạm một row](#4-hai-transaction-cùng-chạm-một-row)
- [5. HOT update](#5-hot-update)
- [6. XID, subtransaction, multixact](#6-xid-subtransaction-multixact)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ý tưởng

**MVCC** (Multi-Version Concurrency Control): thay vì sửa tại chỗ, giữ nhiều phiên bản và cho mỗi transaction chọn phiên bản đúng với nó. Đây không phải tính năng bật tắt, mọi thao tác ghi trên heap đều như vậy.

| Câu lệnh | Tuple cũ | Tuple mới |
|---|---|---|
| `INSERT` | | `xmin` = XID hiện tại |
| `UPDATE` | `xmax` = XID hiện tại | `xmin` = XID hiện tại |
| `DELETE` | `xmax` = XID hiện tại | không có |

`UPDATE` sao chép **cả row**, không chỉ cột bị sửa (giá trị TOAST không đổi thì dùng lại con trỏ).

## 2. INSERT, UPDATE, DELETE, ROLLBACK trên page thật

Tiếp bảng `demo_acc` ở [bài trước](01-pages-tuples-heap.md) (3 row, do XID 825 insert):

```sql
UPDATE demo_acc SET balance = 150 WHERE id = 1;       -- XID 826
DELETE FROM demo_acc WHERE id = 2;                    -- XID 827
BEGIN;
UPDATE demo_acc SET balance = 999 WHERE id = 3;       -- XID 828
ROLLBACK;

SELECT lp, t_xmin, t_xmax, t_ctid,
       (heap_tuple_infomask_flags(t_infomask, t_infomask2)).raw_flags AS flags
FROM heap_page_items(get_raw_page('demo_acc', 0));
```

```text
 lp | t_xmin | t_xmax | t_ctid | flags (rút bớt HEAP_HASVARWIDTH)
----+--------+--------+--------+--------------------------------------------------------
  1 |    825 |    826 | (0,4)  | XMIN_COMMITTED, XMAX_COMMITTED, HOT_UPDATED
  2 |    825 |    827 | (0,2)  | XMIN_COMMITTED, KEYS_UPDATED
  3 |    825 |    828 | (0,5)  | XMIN_COMMITTED, HOT_UPDATED
  4 |    826 |      0 | (0,4)  | XMIN_COMMITTED, XMAX_INVALID, UPDATED, ONLY_TUPLE
  5 |    828 |      0 | (0,5)  | XMAX_INVALID, UPDATED, ONLY_TUPLE
```

Đọc từng dòng:

- **lp 1**: phiên bản cũ của id=1, `t_ctid` trỏ tới lp 4 (bản mới).
- **lp 2**: bị delete, không có bản kế tiếp.
- **lp 3**: `xmax = 828` nhưng 828 đã rollback, nên đây **vẫn là bản sống** của id=3.
- **lp 5**: do transaction abort tạo ra, là rác.

```sql
SELECT ctid, xmin, xmax, * FROM demo_acc ORDER BY id;
```

```text
 ctid  | xmin | xmax | id | balance | note
-------+------+------+----+---------+------
 (0,4) |  826 |    0 |  1 |     150 | a
 (0,3) |  825 |  828 |  3 |     300 | c
```

Thấy `xmax <> 0` **không** có nghĩa row đã bị xoá: có thể transaction đó đã rollback, hoặc chỉ đang khoá row (`SELECT ... FOR UPDATE`).

`ROLLBACK` rẻ vì PostgreSQL chỉ ghi trạng thái "aborted" của XID vào commit log (`pg_xact`), không đi hoàn tác từng page.

Sau `VACUUM demo_acc`:

```text
 lp | lp_off | lp_flags | lp_len | t_ctid
----+--------+----------+--------+--------
  1 |      4 |        2 |      0 |          <- redirect sang lp 4
  2 |      0 |        0 |      0 |          <- unused
  3 |   8152 |        1 |     34 | (0,5)
  4 |   8112 |        1 |     34 | (0,4)
```

lp 5 ở cuối mảng được cắt bỏ. `upper` tăng từ 7992 lên 8112, chỗ trống được dồn lại.

## 3. Quy tắc nhìn thấy, bản rút gọn

Tuple nhìn thấy được khi:

1. `xmin` đã commit **và** commit đó nằm trong snapshot (hoặc `xmin` là chính mình), **và**
2. `xmax` bằng 0, hoặc `xmax` abort, hoặc `xmax` chưa commit theo snapshot, hoặc `xmax` chỉ là lock.

Quy tắc đầy đủ còn tính tới command ID (thay đổi của chính mình ở câu lệnh trước), subtransaction và multixact.

> [!note] XID nhỏ hơn không có nghĩa là commit trước
> XID được cấp lúc transaction **ghi lần đầu**, commit theo thứ tự bất kỳ. Vì vậy snapshot gồm ba phần `xmin:xmax:danh_sách_đang_chạy`, xem bằng `pg_current_snapshot()`.

## 4. Hai transaction cùng chạm một row

```mermaid
sequenceDiagram
    participant A as Session A
    participant H as products.id=77
    participant B as Session B
    Note over H: v1 stock=50
    A->>H: BEGIN, UPDATE stock=49
    Note over H: v1 xmax=A, v2 stock=49 xmin=A (chưa commit)
    B->>H: SELECT stock
    H-->>B: 50 (A chưa commit)
    A->>H: COMMIT
    B->>H: SELECT stock
    H-->>B: 49 nếu READ COMMITTED, 50 nếu REPEATABLE READ
```

`xmax` được đặt **ngay khi** A chạy `UPDATE`, chưa cần commit. Chính `xmax` đó là row lock: ai muốn update row này phải chờ A kết thúc. Người đọc thì nhìn trạng thái của A và bỏ qua v2.

## 5. HOT update

Bình thường mỗi phiên bản mới cần entry trong **mọi index**, kể cả index trên cột không đổi. **HOT** (Heap-Only Tuple) tránh việc đó khi:

1. Không cột nào được index tham chiếu bị đổi giá trị (tính cả cột trong expression và predicate của partial index). Từ bản 16, index "tổng hợp" như BRIN không cản HOT.
2. Phiên bản mới nằm **cùng page**.

Index vẫn trỏ vào line pointer gốc, đi theo chuỗi `t_ctid` trong page. Page có thể tự dọn (**pruning**) khi được đọc, không cần chờ vacuum.

```sql
CREATE TABLE hot_t(id int PRIMARY KEY, v int, w int)
  WITH (fillfactor = 100, autovacuum_enabled = false);
CREATE INDEX hot_w ON hot_t(w);
INSERT INTO hot_t SELECT g, 0, g FROM generate_series(1,10000) g;

CREATE TABLE hot_f (LIKE hot_t INCLUDING ALL)
  WITH (fillfactor = 70, autovacuum_enabled = false);
INSERT INTO hot_f SELECT * FROM hot_t;

UPDATE hot_t SET v = v + 1 WHERE id % 10 = 0;   -- v không có index
UPDATE hot_f SET v = v + 1 WHERE id % 10 = 0;

SELECT relname, n_tup_upd, n_tup_hot_upd
FROM pg_stat_user_tables WHERE relname LIKE 'hot_%' ORDER BY 1;
```

```text
 relname | n_tup_upd | n_tup_hot_upd
---------+-----------+---------------
 hot_f   |      1000 |          1000
 hot_t   |      1000 |             0
```

Page của `hot_t` đã đầy nên bản mới phải sang page khác. `hot_f` chừa 30% nên HOT 100%. Tiếp tục update **cột có index**:

```sql
UPDATE hot_f SET w = w + 1 WHERE id % 10 = 1;
```

```text
 relname | n_tup_upd | n_tup_hot_upd
---------+-----------+---------------
 hot_f   |      2000 |          1000
```

1000 update mới không cái nào là HOT, dù page còn chỗ.

| Muốn tăng tỷ lệ HOT | Đánh đổi |
|---|---|
| Giảm `fillfactor` (ví dụ 80 tới 90) | Bảng to hơn, quét nhiều page hơn |
| Không index cột thay đổi liên tục | Query lọc theo cột đó chậm |
| Tách cột hay đổi sang bảng riêng | Thêm join |

> [!warning] Đổi fillfactor không viết lại dữ liệu cũ
> `ALTER TABLE t SET (fillfactor = 80)` chỉ áp cho page được ghi sau đó.

## 6. XID, subtransaction, multixact

- **XID** 32 bit, quay vòng. So sánh theo modulo nên mỗi XID có khoảng 2 tỷ "quá khứ". Xem [freeze](03-visibility-vacuum-freeze.md#6-freeze-và-xid-wraparound).
- Transaction chỉ đọc **không tốn XID**, chỉ có virtual XID.
- `pg_current_xact_id()` (bản 13+) trả XID 64 bit và **cấp mới nếu chưa có**. `pg_current_xact_id_if_assigned()` không cấp. `txid_current()` là tên cũ.
- `SAVEPOINT` và khối `EXCEPTION` trong PL/pgSQL tạo **subtransaction** với XID riêng. Quá nhiều subtransaction trong một transaction làm chậm việc kiểm tra visibility.
- Nhiều transaction cùng khoá một row (ví dụ `FOR SHARE`, hoặc kiểm tra foreign key) thì `xmax` chứa **multixact ID**, cũng phải freeze.

## 7. Lỗi thường gặp

❌ "`ROLLBACK` dọn sạch, không để lại gì."
✅ Tuple vẫn chiếm chỗ. Import lỗi rồi rollback vài lần làm bảng phình.

❌ "Soft delete (`deleted_at`) nhẹ hơn `DELETE`."
✅ Soft delete là `UPDATE`: vẫn tạo dead tuple và thêm một bản mới. Lợi ích là giữ dữ liệu, không phải tiết kiệm.

❌ `UPDATE t SET status = 'x' WHERE id = 1` cả khi status đã là `'x'`.
✅ Vẫn tạo phiên bản mới. Thêm điều kiện:

```sql
UPDATE tasks SET status = 'done', updated_at = now()
WHERE id = 1 AND status IS DISTINCT FROM 'done';
```

❌ Đánh index mọi cột, kể cả `updated_at`, trên bảng update liên tục.
✅ Index trên cột đổi mỗi lần update làm mất HOT.

## 8. Câu hỏi phỏng vấn

> [!question]- MVCC xử lý UPDATE thế nào?
> Đặt `xmax` cho bản cũ, chèn bản mới với `xmin` là XID hiện tại, `t_ctid` của bản cũ trỏ sang bản mới. HOT nếu không đổi cột index và cùng page. Bản cũ được dọn khi không snapshot nào còn cần.

> [!question]- Vì sao `SELECT count(*)` không lấy được ngay từ metadata?
> Số row khác nhau theo snapshot. Phải quét (bảng hoặc index, có kiểm tra visibility). Cần số xấp xỉ thì đọc `pg_class.reltuples`.

> [!question]- `SELECT` có thể làm bẩn page không?
> Có. Lần đọc đầu có thể ghi **hint bit** (xmin đã commit) hoặc prune page. Vì vậy `SELECT` ngay sau bulk load có thể sinh I/O ghi.

## Tham khảo

- [MVCC Introduction](https://www.postgresql.org/docs/current/mvcc-intro.html)
- [Heap-Only Tuples](https://www.postgresql.org/docs/current/storage-hot.html)
- [System Columns](https://www.postgresql.org/docs/current/ddl-system-columns.html)
- [Transaction and Snapshot Functions](https://www.postgresql.org/docs/current/functions-info.html#FUNCTIONS-PG-SNAPSHOT)

---

Trước: [Page, tuple, heap](01-pages-tuples-heap.md) · Sau: [Visibility, vacuum, freeze](03-visibility-vacuum-freeze.md)
