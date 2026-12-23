---
title: "Isolation level và anomaly"
status: done
---

# Isolation level và anomaly

> [!summary] Tóm tắt 30 giây
> - PostgreSQL có 3 mức thật: **Read Committed** (mặc định), **Repeatable Read**, **Serializable**. `READ UNCOMMITTED` chạy như Read Committed.
> - Read Committed: snapshot **mỗi câu lệnh**. Hai mức kia: snapshot **cả transaction**.
> - Đọc rồi tính ở ứng dụng rồi ghi thì **mất update**.
> - Repeatable Read vẫn bị **write skew**. Serializable chặn được, đổi lại phải **retry**.

## Mục lục

- [1. Bảng anomaly](#1-bảng-anomaly)
- [2. Lost update](#2-lost-update)
- [3. Read Committed khi hai câu ghi cùng một row](#3-read-committed-khi-hai-câu-ghi-cùng-một-row)
- [4. Repeatable Read](#4-repeatable-read)
- [5. Write skew và Serializable](#5-write-skew-và-serializable)
- [6. Retry](#6-retry)
- [7. Chọn mức nào](#7-chọn-mức-nào)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bảng anomaly

| Anomaly | Read Committed | Repeatable Read | Serializable |
|---|---|---|---|
| Dirty read | Không | Không | Không |
| Non-repeatable read | Có | Không | Không |
| Phantom read | Có | Không (chuẩn SQL cho phép, PostgreSQL thì không) | Không |
| Serialization anomaly (gồm write skew) | Có | **Có** | Không |

Thử đọc hai lần giữa lúc transaction khác commit: xem [transaction và snapshot](../01-storage-and-mvcc/05-transactions-and-snapshots.md).

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SHOW transaction_isolation;
```

## 2. Lost update

`inv(id, stock)` có `stock = 10`. Ứng dụng đọc, tính, ghi:

```mermaid
sequenceDiagram
    participant A
    participant DB
    participant B
    A->>DB: SELECT stock (10)
    B->>DB: SELECT stock (10)
    A->>DB: UPDATE stock = 10 - 3, COMMIT
    B->>DB: UPDATE stock = 10 - 5, COMMIT
    Note over DB: stock = 5, đáng lẽ 2
```

Chạy thật ở Read Committed cho `stock = 5`. Ba cách sửa:

| Cách | Câu lệnh | Khi nào |
|---|---|---|
| Tính trong SQL | `UPDATE inv SET stock = stock - 5 WHERE id=501 AND stock >= 5` | Ưu tiên số một |
| Khoá trước khi đọc | `SELECT ... FOR UPDATE` | Logic phức tạp giữa đọc và ghi |
| Optimistic | `UPDATE ... SET version = version+1 WHERE id=$1 AND version=$2`, 0 row thì đọc lại | Người dùng sửa form lâu |

Với `FOR UPDATE`, session B bị chặn ở câu `SELECT` cho tới khi A commit, rồi nhận **giá trị mới** (`7`), không phải `10`.

## 3. Read Committed khi hai câu ghi cùng một row

```sql
-- A (chưa commit)
BEGIN;
UPDATE inv SET stock = stock - 8 WHERE id=501 AND stock >= 8 RETURNING stock;  -- 2
-- B
UPDATE inv SET stock = stock - 8 WHERE id=501 AND stock >= 8 RETURNING stock;  -- chờ A
-- A
COMMIT;
```

Session B sau đó trả `(0 rows)`, `UPDATE 0`: PostgreSQL chờ, đọc **phiên bản mới nhất** của row rồi **kiểm tra lại `WHERE`**. `2 >= 8` sai nên bỏ qua. Vì vậy câu update có điều kiện là nguyên tử đối với một row.

Giới hạn: chỉ row đang bị tranh chấp được đánh giá lại. Điều kiện dựa trên **row khác** hay aggregate thì không được bảo vệ.

Ứng dụng **phải** kiểm tra số row bị ảnh hưởng.

## 4. Repeatable Read

Cùng kịch bản đọc rồi ghi, cả hai `BEGIN ISOLATION LEVEL REPEATABLE READ`:

```text
-- B, sau khi A đã update và commit
UPDATE inv SET stock = 5 WHERE id=501;
ERROR:  40001: could not serialize access due to concurrent update
```

Không mất update một cách âm thầm: B bị huỷ và phải chạy lại toàn bộ transaction.

Snapshot được lấy ở **câu lệnh đầu tiên** sau `BEGIN`, không phải ở `BEGIN`.

## 5. Write skew và Serializable

Quy tắc nghiệp vụ: **luôn còn ít nhất một bác sĩ trực**. Hai người cùng xin nghỉ.

```sql
CREATE TABLE oncall(doctor text PRIMARY KEY, on_call bool);
INSERT INTO oncall VALUES ('an', true), ('binh', true);
-- Mỗi session:
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM oncall WHERE on_call;        -- cả hai thấy 2
UPDATE oncall SET on_call=false WHERE doctor='an';  -- session kia: 'binh'
COMMIT;
```

```text
 doctor | on_call
 an     | f
 binh   | f          <- không còn ai trực, không có lỗi nào
```

Hai transaction ghi **hai row khác nhau** nên không có xung đột ghi. Đó là write skew.

Đổi thành `SERIALIZABLE`:

```text
ERROR:  could not serialize access due to read/write dependencies among transactions
DETAIL:  Reason code: Canceled on identification as a pivot, during write.
HINT:  The transaction might succeed if retried.
-- COMMIT của session đó trả ROLLBACK, còn lại 'binh' vẫn trực
```

Serializable (SSI) theo dõi quan hệ đọc và ghi bằng **predicate lock** (`SIReadLock` trong `pg_locks`). Nó không chặn thêm, mà huỷ một transaction khi phát hiện vòng phụ thuộc.

Lưu ý:

- Mọi transaction liên quan phải cùng ở mức Serializable thì bảo đảm mới đúng.
- Có thể báo lỗi "oan". Lỗi có thể xuất hiện ở câu lệnh hoặc ở `COMMIT`.
- `Seq Scan` tạo predicate lock cả bảng, làm tăng lỗi. Index giúp giảm.
- Transaction ngắn, và `READ ONLY DEFERRABLE` cho báo cáo dài.

Cách khác không cần Serializable: khoá các row làm căn cứ (`SELECT ... FROM oncall WHERE on_call FOR UPDATE`), hoặc đưa quy tắc vào constraint, hoặc khoá một row "đại diện".

## 6. Retry

| SQLSTATE | Tên | Xử lý |
|---|---|---|
| `40001` | `serialization_failure` | Chạy lại **cả transaction** |
| `40P01` | `deadlock_detected` | Chạy lại cả transaction |
| `23505` | `unique_violation` | Tuỳ nghiệp vụ |
| `55P03` | `lock_not_available` | Thử lại sau, hoặc báo bận |

```javascript
async function withRetry(pool, fn, max = 3) {
  for (let attempt = 1; ; attempt++) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK');
      if (!['40001', '40P01'].includes(e.code) || attempt >= max) throw e;
      await new Promise(r => setTimeout(r, 20 * 2 ** attempt + Math.random() * 20));
    } finally {
      client.release();
    }
  }
}
```

(Đoạn code minh hoạ, chưa chạy.) `fn` không được có side effect ngoài database (gọi API, gửi email) vì sẽ bị lặp lại.

## 7. Chọn mức nào

| Tình huống | Mức |
|---|---|
| CRUD, update có điều kiện một row | Read Committed |
| Báo cáo nhiều câu cần nhất quán | Repeatable Read (cẩn thận vacuum horizon) |
| Quy tắc trải trên nhiều row, khó khoá | Serializable + retry |
| Duy nhất một giá trị | Unique constraint, không cần đổi isolation |

❌ Chuyển cả hệ thống sang Serializable mà không có retry.
✅ Đặt theo từng transaction cần nó.

## 8. Câu hỏi phỏng vấn

> [!question]- PostgreSQL Repeatable Read có phantom read không?
> Không, nó dùng snapshot cố định (snapshot isolation). Nhưng vẫn có write skew.

> [!question]- Hai request trừ kho cùng lúc, chống thế nào?
> `UPDATE ... SET stock = stock - n WHERE id=? AND stock >= n`, kiểm tra số row, cộng `CHECK (stock >= 0)`.

> [!question]- Serializable của PostgreSQL có khoá bảng không?
> Không. SSI chỉ ghi nhận đọc và huỷ transaction gây nguy cơ bất thường.

## Tham khảo

- [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
- [Serialization failure handling](https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html)
- [SET TRANSACTION](https://www.postgresql.org/docs/current/sql-set-transaction.html)

---

Trước: [Mục lục chương](README.md) · Sau: [Lock](02-row-table-and-advisory-locks.md)
