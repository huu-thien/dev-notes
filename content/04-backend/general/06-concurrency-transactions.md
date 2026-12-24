---
title: "Concurrency và transaction ở mức ứng dụng"
status: done
---

# Concurrency và transaction ở mức ứng dụng

> [!summary] Tóm tắt
> - Nhiều request chạy xen kẽ (kể cả trên một thread) nên **đọc rồi ghi** dễ sai.
> - Ưu tiên: **câu lệnh atomic** và **constraint** → optimistic lock → pessimistic lock → distributed lock.
> - **Transaction** gói nhiều thay đổi thành tất cả hoặc không (ACID). Isolation level quyết định thấy gì của nhau.
> - Không gọi API ngoài khi đang giữ transaction.

## Mục lục

- [1. Race condition](#1-race-condition)
- [2. Bốn cách sửa](#2-bốn-cách-sửa)
- [3. Transaction và isolation](#3-transaction-và-isolation)
- [4. Deadlock và retry](#4-deadlock-và-retry)
- [5. Trong NestJS](#5-trong-nestjs)
- [6. Distributed lock và saga](#6-distributed-lock-và-saga)
- [7. Optimistic lock đầu cuối](#7-optimistic-lock-đầu-cuối)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Race condition

**Race condition**: kết quả phụ thuộc vào thứ tự xen kẽ của các thao tác đồng thời, và có thứ tự cho kết quả sai. Dạng phổ biến nhất trong backend là **check-then-act**: đọc, quyết định dựa trên giá trị đọc được, rồi ghi. Giữa lúc đọc và lúc ghi, giá trị đã có thể khác.

```mermaid
sequenceDiagram
    participant A as Request A
    participant DB as Database
    participant B as Request B
    A->>DB: SELECT stock (được 1)
    B->>DB: SELECT stock (được 1)
    A->>DB: UPDATE stock = 0
    B->>DB: UPDATE stock = 0
    Note over DB: bán 2 sản phẩm khi chỉ có 1
```

```ts
// run: race.ts
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY, stock INTEGER CHECK (stock >= 0))');
const reset = () => db.exec('DELETE FROM p; INSERT INTO p VALUES (1, 1)');

async function buyUnsafe() {
  const { stock } = db.prepare('SELECT stock FROM p WHERE id = 1').get() as { stock: number };
  if (stock < 1) return false;
  await sleep(5); // I/O khác chen vào
  db.prepare('UPDATE p SET stock = ? WHERE id = 1').run(stock - 1);
  return true;
}

async function buyAtomic() {
  await sleep(5);
  return db.prepare('UPDATE p SET stock = stock - 1 WHERE id = 1 AND stock >= 1').run().changes === 1;
}

reset();
console.log((await Promise.all([buyUnsafe(), buyUnsafe()])).join()); // true,true
reset();
console.log((await Promise.all([buyAtomic(), buyAtomic()])).join()); // true,false
```

`buyUnsafe` không vi phạm `CHECK` vì cả hai cùng ghi `0`, constraint không thấy gì sai. `buyAtomic` để database vừa kiểm tra vừa ghi trong một câu lệnh.

## 2. Bốn cách sửa

| Cách | Làm gì | Hợp khi |
|---|---|---|
| **Atomic update + constraint** | `SET stock = stock - 1 WHERE stock >= 1`, `UNIQUE`, `CHECK` | Quy tắc diễn đạt được trong một câu lệnh. Ưu tiên |
| **Optimistic lock** | `WHERE version = ?`, 0 row thì retry hoặc báo conflict | Ít tranh chấp, người dùng sửa form |
| **Pessimistic lock** | `SELECT ... FOR UPDATE` trong transaction | Tranh chấp cao, cần đọc rồi quyết định phức tạp |
| **Distributed lock / xếp hàng** | Redis lock, partition queue theo key | Bảo vệ tài nguyên ngoài database |

**Vì sao atomic update đúng** (PostgreSQL, Read committed): câu `UPDATE` lock row nó sửa. Transaction B chạy cùng câu lệnh phải chờ A commit, sau đó database **đánh giá lại `WHERE` trên phiên bản row mới** (`stock = 0`), không khớp nữa nên B cập nhật 0 row. App phải kiểm tra row count, nếu không thì "hết hàng" bị coi là thành công.

```sql
-- optimistic
UPDATE docs SET body = $1, version = version + 1 WHERE id = $2 AND version = $3;

-- pessimistic
BEGIN;
SELECT balance FROM accounts WHERE id = $1 FOR UPDATE;  -- B chạy câu này sẽ chờ ở đây
-- app kiểm tra balance >= amount, tính phí, hạn mức...
UPDATE accounts SET balance = balance - $2 WHERE id = $1;
COMMIT;                                                  -- lock nhả, B đọc balance mới
```

`FOR UPDATE` chỉ chặn những ai cũng xin lock trên row đó (`UPDATE`, `DELETE`, `FOR UPDATE`...); `SELECT` thường vẫn đọc được. Nó cũng không lock được row **chưa tồn tại**: "chưa có booking nào cho ghế này thì insert" phải dựa vào unique constraint.

`SKIP LOCKED` cho nhiều worker lấy việc khác nhau (bỏ qua row người khác đang giữ). `NOWAIT` báo lỗi ngay thay vì chờ. Phiên bản HTTP của optimistic lock là [`If-Match`](../api-design/05-caching-etag.md#5-if-match-chống-ghi-đè).

Lock trong memory (promise mutex) chỉ đúng khi **một process**.

## 3. Transaction và isolation

**ACID**: Atomicity (tất cả hoặc không), Consistency (dữ liệu đi từ trạng thái hợp lệ này sang trạng thái hợp lệ khác theo các constraint đã khai báo), Isolation (các transaction đồng thời ít ảnh hưởng nhau), Durability (đã commit thì bền qua sự cố).

Isolation hoàn toàn (như chạy lần lượt) tốn kém, nên SQL chuẩn định nghĩa các mức nới lỏng:

| Level (SQL chuẩn) | Dirty read | Non-repeatable read | Phantom |
|---|:-:|:-:|:-:|
| Read uncommitted | Có thể | Có thể | Có thể |
| Read committed | Không | Có thể | Có thể |
| Repeatable read | Không | Không | Có thể |
| Serializable | Không | Không | Không |

- **Dirty read**: thấy dữ liệu chưa commit.
- **Non-repeatable read**: đọc cùng một row hai lần ra hai giá trị.
- **Phantom**: chạy cùng một điều kiện hai lần, tập row khác nhau.

Database hiện thực khác nhau. PostgreSQL mặc định **Read committed**, không có dirty read kể cả khi xin Read uncommitted, và Repeatable read của nó (snapshot isolation) không có phantom. MySQL InnoDB mặc định **Repeatable read**, với cơ chế khác: `SELECT` thường đọc snapshot, còn `UPDATE` và locking read đọc bản mới nhất.

### Lost update, cùng SQL ở hai level (PostgreSQL)

Tài khoản id = 1 có `balance = 100`. Hai transaction cùng rút: A rút 30, B rút 50, mỗi bên tự tính số mới trong app.

| Bước | Transaction A | Transaction B |
|---|---|---|
| 1 | `BEGIN;` | `BEGIN;` |
| 2 | `SELECT balance FROM accounts WHERE id = 1;` → 100 | |
| 3 | | `SELECT balance FROM accounts WHERE id = 1;` → 100 |
| 4 | `UPDATE accounts SET balance = 70 WHERE id = 1;` | |
| 5 | | `UPDATE accounts SET balance = 50 WHERE id = 1;` (chờ lock của A) |
| 6 | `COMMIT;` | hết chờ |

- **Read committed**: B ghi `50`. Đã rút 80 mà số dư chỉ giảm 50: lost update, không có lỗi nào báo ra.
- **Repeatable read** (`BEGIN ISOLATION LEVEL REPEATABLE READ;` cả hai): bước 6, B nhận `ERROR: could not serialize access due to concurrent update` (SQLSTATE `40001`). Phải `ROLLBACK` và chạy lại cả transaction; lần này đọc được 70.
- Sửa mà không đổi level: `SET balance = balance - 50 WHERE id = 1 AND balance >= 50`, hoặc `SELECT ... FOR UPDATE` ở bước 2 và 3.

### Write skew

Repeatable read phát hiện hai bên sửa **cùng row**. Sửa **hai row khác nhau** dựa trên cùng một điều kiện thì không. Quy tắc: phải còn ít nhất một bác sĩ trực.

| Bước | Bác sĩ An | Bác sĩ Bình |
|---|---|---|
| 1 | `SELECT count(*) FROM doctor WHERE on_call;` → 2 | `SELECT count(*) FROM doctor WHERE on_call;` → 2 |
| 2 | `UPDATE doctor SET on_call = false WHERE name = 'An';` | `UPDATE doctor SET on_call = false WHERE name = 'Binh';` |
| 3 | `COMMIT;` | `COMMIT;` |

Ở Repeatable read cả hai commit, không còn ai trực. Ở `SERIALIZABLE`, PostgreSQL theo dõi phụ thuộc đọc-ghi giữa các transaction và huỷ một bên với `40001`; ứng dụng phải retry, lần chạy lại thấy `count = 1` và từ chối. Cách không cần Serializable: lock các row làm căn cứ (`SELECT ... WHERE on_call FOR UPDATE`).

Chi tiết từng anomaly ở [Isolation level và anomaly](../../05-database/postgres-study-pack/04-concurrency-and-locking/01-isolation-levels-and-anomalies.md).

## 4. Deadlock và retry

| Bước | Transaction A (chuyển 1 → 2) | Transaction B (chuyển 2 → 1) |
|---|---|---|
| 1 | lock row 1 | lock row 2 |
| 2 | xin row 2: chờ B | xin row 1: chờ A |

Không bên nào đi tiếp được. Database phát hiện vòng chờ (PostgreSQL kiểm tra sau `deadlock_timeout`, mặc định 1 giây) và huỷ một bên.

- Lock theo **thứ tự cố định** (ví dụ id nhỏ trước): cả A và B đều xin row 1 trước, người đến sau chờ ngay từ đầu, không thành vòng.
- Transaction ngắn, có index để không lock thừa.
- Retry **cả transaction** (PostgreSQL: SQLSTATE `40P01` deadlock, `40001` serialization failure). Chạy lại một câu lệnh riêng lẻ là vô nghĩa vì transaction đã bị huỷ và dữ liệu đọc trước đó đã cũ.

```ts
// run: retry-tx.ts
async function withTxRetry<T>(fn: () => Promise<T>, max = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(); // fn phải mở transaction MỚI mỗi lần
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (attempt >= max || (code !== '40001' && code !== '40P01')) throw e;
      await new Promise((r) => setTimeout(r, Math.random() * 20 * attempt));
    }
  }
}

let calls = 0;
const result = await withTxRetry(async () => {
  if (++calls < 3) throw Object.assign(new Error('serialization'), { code: '40001' });
  return 'ok';
});
console.log(result, calls); // ok 3
```

`e.code` là SQLSTATE với driver `pg`; ORM thường bọc lỗi trong mã riêng (ví dụ Prisma báo conflict bằng `P2034`), nên kiểm tra theo thư viện đang dùng. Vì `fn` có thể chạy nhiều lần, không đặt side effect ngoài database (gửi email, gọi API) bên trong nó.

## 5. Trong NestJS

Transaction bắt đầu ở **service** (nơi biết use case), mọi query trong đó phải dùng cùng connection `tx`. Ví dụ với Prisma:

```ts
@Injectable()
export class TransferService {
  constructor(private readonly prisma: PrismaService) {}

  async transfer(from: string, to: string, amount: number) {
    if (amount <= 0) throw new InvalidAmount();
    await this.prisma.$transaction(async (tx) => {
      const debited = await tx.account.updateMany({
        where: { id: from, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (debited.count !== 1) throw new InsufficientFunds(); // throw = rollback
      await tx.account.update({ where: { id: to }, data: { balance: { increment: amount } } });
    });
  }
}
```

`updateMany` được dùng vì nó nhận điều kiện ngoài primary key và trả về số row, chính là atomic update ở mục 2. Hai chuyển khoản ngược chiều đồng thời vẫn có thể deadlock, cần retry. Interactive transaction của Prisma có timeout mặc định 5 giây.

TypeORM dùng `dataSource.transaction(async (manager) => ...)`. Muốn không phải truyền `tx` qua từng hàm, có `@nestjs-cls/transactional` (dựa trên `AsyncLocalStorage`). Xem [Transaction, migration và N+1](../nestjs/10-transactions-migrations-n-plus-one.md).

## 6. Distributed lock và saga

Khi tài nguyên cần bảo vệ không nằm trong một database (tạo file báo cáo, gọi API bên thứ ba) và có nhiều instance:

```ts
const ok = await redis.set(`lock:report:${id}`, token, { NX: true, PX: 30_000 });
// giải phóng: Lua script chỉ DEL khi giá trị còn đúng token của mình
```

`NX`: chỉ đặt nếu chưa có. `PX`: tự hết hạn để holder chết không giữ lock vĩnh viễn. `token` ngẫu nhiên: tránh xoá nhầm lock của người khác. Nhưng TTL tạo ra lỗ hổng:

| Thời điểm | Instance A | Instance B |
|---|---|---|
| 0 s | Lấy lock (TTL 30 s), token fencing 33 | |
| 5 s | Bị pause (GC, VM treo) | |
| 30 s | | Lock hết hạn, B lấy được, token 34 |
| 35 s | | Ghi kết quả với token 34 |
| 40 s | Tỉnh lại, tưởng còn giữ lock, ghi với token 33 | |

Kiểm tra lock trước khi ghi cũng không đủ vì pause có thể xảy ra sau lúc kiểm tra. **Fencing token** (số tăng dần cấp cùng lock) giải quyết ở phía nơi ghi: `UPDATE report SET ..., token = 33 WHERE id = $1 AND token < 33` không đổi row nào. Redis lock đơn giản không tự sinh token (phải tự `INCR`). Dùng lock để **tránh làm trùng việc** thì chấp nhận được; nếu trùng là mất tiền thì cần fencing hoặc constraint ở database.

Nghiệp vụ trải nhiều service không có transaction chung: dùng **saga**, chuỗi transaction cục bộ kèm **compensating action** (hoàn tiền, trả kho). Saga không có isolation: người khác thấy trạng thái trung gian. Chi tiết ở [Saga](../../06-architecture/microservices/07-saga.md).

## 7. Optimistic lock đầu cuối

```ts
// run: optimistic.ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE doc (id INTEGER PRIMARY KEY, body TEXT, version INTEGER); INSERT INTO doc VALUES (1, 'v', 1)");

function save(body: string, version: number) {
  const r = db.prepare('UPDATE doc SET body = ?, version = version + 1 WHERE id = 1 AND version = ?').run(body, version);
  return r.changes === 1 ? 'saved' : 'conflict';
}

console.log(save('của An', 1)); // saved
console.log(save('của Bình', 1)); // conflict
```

`version` phải đi **đầu cuối**: client nhận khi đọc form, gửi lại khi lưu. Đọc `version` mới ngay trước khi `UPDATE` ở server thì mất tác dụng vì luôn khớp.

Khi conflict: trả `409`/`412` để người dùng tải lại và hợp nhất, hoặc tự đọc lại và thử lại nếu thao tác **tính lại được** từ dữ liệu mới. Đừng tự thử lại bằng cách ghi đè giá trị cũ. Tranh chấp cao thì optimistic lock kém: phần lớn lượt bị từ chối và phải làm lại.

Ví dụ chống đặt trùng ghế chỉ bằng constraint:

```sql
CREATE TABLE booking (
  showtime_id uuid NOT NULL,
  seat_no     text NOT NULL,
  user_id     uuid NOT NULL,
  UNIQUE (showtime_id, seat_no)
);
-- INSERT thứ hai cho cùng ghế lỗi 23505 (unique_violation): trả 409
```

Nếu `INSERT` thứ nhất chưa commit, `INSERT` thứ hai chờ: commit thì nhận lỗi, rollback thì được ghi.

## 8. Lỗi thường gặp

❌ Gọi cổng thanh toán **bên trong** transaction: giữ lock vài giây, và rollback không hoàn được tiền. ✅ Ghi trạng thái `pending`, commit, gọi ngoài kèm idempotency key, cập nhật kết quả, có job đối soát các bản ghi `pending` lâu.

❌ Trong callback transaction lại dùng `this.prisma` thay vì `tx`: câu đó nằm ngoài transaction, không rollback cùng.

❌ Nghĩ "Node single thread nên không có race". `await` là chỗ request khác chen vào.

❌ Chỉ kiểm tra trùng bằng `SELECT` trước `INSERT`. ✅ Unique constraint, bắt lỗi trả `409`.

❌ Nghĩ mở transaction là đủ: ở Read committed, đọc rồi ghi vẫn mất cập nhật.

## 9. Câu hỏi phỏng vấn

> [!question]- Optimistic và pessimistic lock
> Optimistic không lock, phát hiện conflict lúc ghi, tốt khi hiếm đụng nhau. Pessimistic lock trước, người khác chờ, tốt khi đụng nhiều nhưng giảm throughput và có deadlock.

> [!question]- Đã có transaction sao vẫn mất cập nhật
> Ở Read committed, hai transaction đọc cùng giá trị cũ rồi ghi đè nhau. Dùng atomic update, `FOR UPDATE`, hoặc level cao hơn kèm retry.

> [!question]- Flash sale 100 sản phẩm, 100 nghìn người mua
> Chặn bớt ở cổng (rate limit, hàng chờ), trừ tồn atomic (Redis Lua hoặc `UPDATE ... WHERE stock > 0`), tạo đơn qua queue, unique `(user, campaign)`, hết hạn giữ hàng thì trả kho, đối soát.

> [!question]- Vì sao không giữ transaction dài
> Giữ lock và connection, tăng deadlock, cản dọn dẹp phiên bản cũ (MVCC), pool cạn kéo theo cả API.

## Tham khảo

- [PostgreSQL: Transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [Explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Prisma transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
- [Martin Kleppmann: How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)

---

Bài trước: [Queue](./05-queue-async.md) · Bài sau: [Resilience](./07-resilience.md)
