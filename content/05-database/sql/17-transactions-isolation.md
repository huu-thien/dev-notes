---
title: "Transaction, ACID và isolation"
status: done
---

# Transaction, ACID và isolation

> [!summary] Tóm tắt 30 giây
> - Transaction là nhóm thao tác **thành công cùng nhau hoặc không có gì**.
> - PostgreSQL mặc định `READ COMMITTED`: mỗi **câu lệnh** thấy một snapshot mới.
> - `REPEATABLE READ`: cả transaction một snapshot. `SERIALIZABLE`: kết quả như chạy lần lượt.
> - Hai mức cao có thể báo lỗi `40001`, ứng dụng phải **chạy lại cả transaction**.
> - MySQL InnoDB mặc định `REPEATABLE READ` và hành xử khác.

## Mục lục

- [1. Cú pháp](#1-cú-pháp)
- [2. ACID](#2-acid)
- [3. MVCC trong một phút](#3-mvcc-trong-một-phút)
- [4. Các anomaly và mức isolation](#4-các-anomaly-và-mức-isolation)
- [5. Thử bằng hai session](#5-thử-bằng-hai-session)
- [6. Lost update và cách sửa](#6-lost-update-và-cách-sửa)
- [7. Retry](#7-retry)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cú pháp

```sql
BEGIN;                       -- hoặc START TRANSACTION
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;                      -- hoặc ROLLBACK
```

Không ghi `BEGIN` thì mỗi câu lệnh là một transaction (autocommit). `BEGIN TRANSACTION` chạy được ở PostgreSQL; MySQL dùng `START TRANSACTION` hoặc `BEGIN`.

```sql
BEGIN;
UPDATE products SET stock = stock - 1 WHERE id = 1;
SAVEPOINT sp;
UPDATE products SET stock = stock - 1000 WHERE id = 2;
ROLLBACK TO SAVEPOINT sp;
COMMIT;
SELECT id, stock FROM products WHERE id IN (1, 2) ORDER BY id;
```

Kết quả:

```text
ERROR:  new row for relation "products" violates check constraint "products_stock_check"
DETAIL:  Failing row contains (2, Chuột, 4, 300000, -900).
 id | stock
----+-------
  1 |     4
  2 |   100
(2 rows)
```

Câu `UPDATE` thứ hai cố ý lỗi; nhờ savepoint, thay đổi đầu tiên vẫn được commit.

Trong PostgreSQL, một câu lỗi làm cả transaction vào trạng thái hỏng cho đến khi `ROLLBACK` (hoặc `ROLLBACK TO SAVEPOINT`):

```sql
BEGIN;
SELECT 1/0;
SELECT 1;
ROLLBACK;
```

Kết quả:

```text
ERROR:  division by zero
ERROR:  current transaction is aborted, commands ignored until end of transaction block
```

## 2. ACID

| | Nghĩa | Cơ chế chính |
|---|---|---|
| **Atomicity** | Tất cả hoặc không gì | Commit log, MVCC (PostgreSQL), undo log (InnoDB) |
| **Consistency** | Chuyển từ trạng thái hợp lệ sang hợp lệ | Constraint **và** logic đúng của ứng dụng |
| **Isolation** | Transaction đồng thời không phá nhau, ở mức đã chọn | MVCC, lock |
| **Durability** | Đã commit thì không mất khi sự cố | WAL / redo log được flush xuống đĩa |

Durability phụ thuộc cấu hình: `synchronous_commit = off` đổi vài trăm mili giây dữ liệu gần nhất lấy tốc độ. Mất cả máy thì cần replica và backup. Xem [WAL và crash recovery](../postgres-study-pack/01-storage-and-mvcc/04-wal-checkpoints-crash-recovery.md).

## 3. MVCC trong một phút

`UPDATE` không ghi đè mà tạo **phiên bản dòng mới**; mỗi transaction đọc theo **snapshot** của nó nên đọc không chặn ghi và ghi không chặn đọc. Hai người ghi **cùng một dòng** thì người sau phải chờ. Chi tiết: [MVCC](../postgres-study-pack/01-storage-and-mvcc/02-mvcc-row-versions.md).

## 4. Các anomaly và mức isolation

| Anomaly | Mô tả |
|---|---|
| Dirty read | Đọc dữ liệu chưa commit |
| Non-repeatable read | Đọc lại một dòng thấy giá trị khác |
| Phantom read | Chạy lại query thấy tập dòng khác |
| Lost update | Hai bên đọc rồi ghi đè, mất một thay đổi |
| Write skew | Hai bên đọc cùng điều kiện, ghi **dòng khác nhau**, cùng phá luật |

| Mức (PostgreSQL) | Dirty | Non-repeatable | Phantom | Write skew |
|---|---|---|---|---|
| Read Uncommitted (chạy như RC) | Không | Có | Có | Có |
| Read Committed (mặc định) | Không | Có | Có | Có |
| Repeatable Read (snapshot isolation) | Không | Không | Không | Có |
| Serializable (SSI) | Không | Không | Không | Không |

Chuẩn SQL cho phép phantom ở Repeatable Read; PostgreSQL chặt hơn chuẩn.

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET default_transaction_isolation = 'serializable';
```

## 5. Thử bằng hai session

Mở hai cửa sổ `psql` (A và B). Dữ liệu:

```sql
CREATE TABLE accounts (id int PRIMARY KEY, balance int NOT NULL);
INSERT INTO accounts VALUES (1, 100), (2, 100);
CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean NOT NULL);
INSERT INTO doctors VALUES ('An', true), ('Binh', true);
```

Kết quả dưới đây là log chạy thật (rút gọn), lúc bắt đầu mỗi kịch bản `balance = 100`.

### Read Committed: đọc lại ra số khác

```text
A> BEGIN;
A> SELECT balance FROM accounts WHERE id=1;      -- 100
B> UPDATE accounts SET balance=50 WHERE id=1;    -- autocommit
A> SELECT balance FROM accounts WHERE id=1;      -- 50
A> COMMIT;
```

### Repeatable Read: snapshot ổn định, ghi đụng thì lỗi

```text
A> BEGIN ISOLATION LEVEL REPEATABLE READ;
A> SELECT balance FROM accounts WHERE id=1;      -- 100
B> UPDATE accounts SET balance=50 WHERE id=1;
A> SELECT balance FROM accounts WHERE id=1;      -- vẫn 100
A> UPDATE accounts SET balance=balance-10 WHERE id=1;
   ERROR:  could not serialize access due to concurrent update
A> ROLLBACK;
```

### Write skew: Repeatable Read không chặn được

Luật: luôn có ít nhất một bác sĩ trực.

```text
A> BEGIN ISOLATION LEVEL REPEATABLE READ;
B> BEGIN ISOLATION LEVEL REPEATABLE READ;
A> SELECT count(*) FROM doctors WHERE on_call;   -- 2
B> SELECT count(*) FROM doctors WHERE on_call;   -- 2
A> UPDATE doctors SET on_call=false WHERE name='An';
B> UPDATE doctors SET on_call=false WHERE name='Binh';
A> COMMIT;
B> COMMIT;
A> SELECT count(*) FROM doctors WHERE on_call;   -- 0  ← luật bị phá
```

### Serializable: một bên bị hủy

Cùng thao tác với `ISOLATION LEVEL SERIALIZABLE`:

```text
A> COMMIT;
B> COMMIT;
   ERROR:  could not serialize access due to read/write dependencies among transactions
   DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.
   HINT:  The transaction might succeed if retried.
A> SELECT count(*) FROM doctors WHERE on_call;   -- 1
```

## 6. Lost update và cách sửa

```text
A> BEGIN;                    B> BEGIN;
A> SELECT balance ...;  -- 100
                             B> SELECT balance ...;  -- 100
A> UPDATE accounts SET balance=100-30 WHERE id=1;
                             B> UPDATE accounts SET balance=100-50 WHERE id=1;  -- chờ A
A> COMMIT;                   -- B được chạy tiếp
                             B> COMMIT;
A> SELECT balance ...;  -- 50, khoản trừ 30 biến mất
```

| Cách sửa | Viết thế nào | Khi nào |
|---|---|---|
| Cập nhật nguyên tử | `UPDATE ... SET balance = balance - 30 WHERE id = 1 AND balance >= 30` | Luôn ưu tiên. Kiểm tra số dòng bị ảnh hưởng |
| Khóa bi quan | `SELECT ... FOR UPDATE` rồi mới tính | Logic phải nằm ở ứng dụng |
| Khóa lạc quan | cột `version`, `WHERE id = ? AND version = ?` | Ít tranh chấp, hoặc người dùng sửa form lâu |
| Tăng isolation | `REPEATABLE READ` + retry | Nhiều dòng liên quan |

Với `FOR UPDATE`, B chờ ngay ở câu `SELECT` và đọc được số mới:

```text
A> SELECT balance FROM accounts WHERE id=1 FOR UPDATE;   -- 100
B> SELECT balance FROM accounts WHERE id=1 FOR UPDATE;   -- đang chờ
A> UPDATE accounts SET balance=balance-30 WHERE id=1;
A> COMMIT;
                                                          -- B nhận 70
```

> [!note] MySQL InnoDB ở Repeatable Read
> `SELECT` thường đọc theo snapshot, còn `SELECT ... FOR UPDATE` và `UPDATE` đọc bản **mới nhất** đã commit và không báo lỗi serialize như PostgreSQL. Mẫu "đọc rồi ghi" ở trên vẫn mất cập nhật.

## 7. Retry

SQLSTATE `40001` (serialization_failure) và `40P01` (deadlock_detected) là lỗi **thử lại được**. Phải chạy lại **toàn bộ** transaction, kể cả các câu đọc.

```ts
async function withRetry<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>, max = 3): Promise<T> {
  for (let i = 1; ; i++) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e: any) {
      await client.query('ROLLBACK');
      if (i >= max || !['40001', '40P01'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 2 ** i * 10 + Math.random() * 10));
    } finally {
      client.release();
    }
  }
}
```

Không đặt side effect ra ngoài (gửi email, gọi cổng thanh toán) bên trong `fn`.

## 8. Lỗi thường gặp

- ❌ Các câu trong một transaction chạy qua `pool.query` khác nhau (connection khác nhau). ✅ Lấy một client và dùng nó suốt.
- ❌ Mở transaction rồi gọi API bên ngoài vài giây. ✅ Transaction ngắn; đặt `idle_in_transaction_session_timeout`.
- ❌ Bắt lỗi rồi vẫn `COMMIT`. ✅ Rollback.
- ❌ Tưởng `REPEATABLE READ` giống nhau ở mọi database.

Đọc thêm: [isolation trong PostgreSQL](../postgres-study-pack/04-concurrency-and-locking/01-isolation-levels-and-anomalies.md), [transaction dài](../postgres-study-pack/04-concurrency-and-locking/04-long-transactions-and-idle-in-transaction.md).

## 9. Câu hỏi phỏng vấn

> [!question]- ACID là gì?
> Atomicity, Consistency, Isolation, Durability, như bảng ở mục 2.

> [!question]- Read Committed khác Repeatable Read?
> RC chụp snapshot mỗi câu lệnh, RR chụp một lần ở câu đầu tiên của transaction.

> [!question]- Chuyển tiền an toàn thế nào?
> Một transaction, cập nhật nguyên tử có điều kiện số dư, khóa hai tài khoản theo thứ tự cố định, retry khi deadlock, kèm khóa idempotency cho request.

## Tham khảo

- [PostgreSQL: Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
- [MySQL: InnoDB Transaction Isolation Levels](https://dev.mysql.com/doc/refman/9.7/en/innodb-transaction-isolation-levels.html)

---

- Trước đó: [Execution plan](16-execution-plan.md)
- Tiếp theo: [Lock và deadlock](18-locks-deadlocks.md)
