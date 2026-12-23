---
title: "Concurrency và transaction ở mức ứng dụng"
status: done
---

# Concurrency và transaction ở mức ứng dụng

> [!summary] Tóm tắt 30 giây
> - Nhiều request chạy xen kẽ (kể cả trên một thread) nên **đọc rồi ghi** dễ sai.
> - Ưu tiên: **câu lệnh nguyên tử** và **constraint** → optimistic lock → pessimistic lock → distributed lock.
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

```mermaid
sequenceDiagram
    participant A as Request A
    participant DB as Database
    participant B as Request B
    A->>DB: SELECT stock = 1
    B->>DB: SELECT stock = 1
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

## 2. Bốn cách sửa

| Cách | Làm gì | Hợp khi |
|---|---|---|
| **Atomic update + constraint** | `SET stock = stock - 1 WHERE stock >= 1`, `UNIQUE`, `CHECK` | Quy tắc diễn đạt được trong một câu lệnh. Ưu tiên |
| **Optimistic lock** | `WHERE version = ?`, 0 dòng thì retry hoặc báo xung đột | Ít tranh chấp, người dùng sửa form |
| **Pessimistic lock** | `SELECT ... FOR UPDATE` trong transaction | Tranh chấp cao, cần đọc rồi quyết định phức tạp |
| **Distributed lock / xếp hàng** | Redis lock, partition queue theo key | Bảo vệ tài nguyên ngoài database |

```sql
-- optimistic
UPDATE docs SET body = $1, version = version + 1 WHERE id = $2 AND version = $3;

-- pessimistic
BEGIN;
SELECT balance FROM accounts WHERE id = $1 FOR UPDATE;
UPDATE accounts SET balance = balance - $2 WHERE id = $1;
COMMIT;
```

`SKIP LOCKED` cho nhiều worker lấy việc khác nhau. `NOWAIT` báo lỗi ngay thay vì chờ. Phiên bản HTTP của optimistic lock là [`If-Match`](../api-design/05-caching-etag.md#5-if-match-chống-ghi-đè).

Lock trong bộ nhớ (promise mutex) chỉ đúng khi **một process**.

## 3. Transaction và isolation

**ACID**: Atomicity (tất cả hoặc không), Consistency (ràng buộc luôn đúng), Isolation (các transaction ít ảnh hưởng nhau), Durability (đã commit thì bền).

| Level (SQL chuẩn) | Dirty read | Non-repeatable read | Phantom |
|---|:-:|:-:|:-:|
| Read uncommitted | Có thể | Có thể | Có thể |
| Read committed | Không | Có thể | Có thể |
| Repeatable read | Không | Không | Có thể |
| Serializable | Không | Không | Không |

Mỗi database hiện thực khác nhau: PostgreSQL mặc định **Read committed**, MySQL InnoDB mặc định **Repeatable read**. Còn những bất thường như **lost update** và **write skew** (hai bác sĩ cùng thấy "còn người trực" rồi cùng xin nghỉ). `Serializable` của PostgreSQL chặn được nhưng ứng dụng phải **retry** khi gặp lỗi serialization. Chi tiết ở phần database.

## 4. Deadlock và retry

A khoá dòng 1 chờ dòng 2, B khoá dòng 2 chờ dòng 1. Database huỷ một bên.

- Khoá theo **thứ tự cố định** (ví dụ id nhỏ trước).
- Transaction ngắn, có index để không khoá thừa.
- Retry **cả transaction** (PostgreSQL: SQLSTATE `40P01` deadlock, `40001` serialization failure).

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

## 5. Trong NestJS

Transaction bắt đầu ở **service** (nơi biết use case), mọi truy vấn trong đó phải dùng cùng kết nối `tx`. Ví dụ với Prisma:

```ts
@Injectable()
export class TransferService {
  constructor(private readonly prisma: PrismaService) {}

  async transfer(from: string, to: string, amount: number) {
    await this.prisma.$transaction(async (tx) => {
      const debited = await tx.account.updateMany({
        where: { id: from, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (debited.count !== 1) throw new InsufficientFunds();
      await tx.account.update({ where: { id: to }, data: { balance: { increment: amount } } });
    });
  }
}
```

TypeORM dùng `dataSource.transaction(async (manager) => ...)`. Muốn không phải truyền `tx` qua từng hàm, có `@nestjs-cls/transactional` (dựa trên `AsyncLocalStorage`).

## 6. Distributed lock và saga

```ts
const ok = await redis.set(`lock:report:${id}`, token, { NX: true, PX: 30_000 });
// giải phóng: Lua script chỉ DEL khi giá trị còn đúng token của mình
```

Lock có TTL có thể **hết hạn khi việc chưa xong** (GC pause, mạng chậm). Nếu sai là mất tiền thì cần **fencing token** (số tăng dần mà nơi ghi kiểm tra) hoặc constraint ở database.

Nghiệp vụ trải nhiều service không có transaction chung: dùng **saga**, chuỗi transaction cục bộ kèm **compensating action** (hoàn tiền, trả kho). Chi tiết ở phần kiến trúc microservice.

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

Khi xung đột: trả `409`/`412` để người dùng tải lại và hợp nhất, hoặc tự đọc lại và thử lại nếu thao tác **tính lại được** từ dữ liệu mới. Đừng tự thử lại bằng cách ghi đè giá trị cũ.

Ví dụ chống đặt trùng ghế chỉ bằng constraint:

```sql
CREATE TABLE booking (
  showtime_id uuid NOT NULL,
  seat_no     text NOT NULL,
  user_id     uuid NOT NULL,
  UNIQUE (showtime_id, seat_no)
);
-- INSERT thứ hai cho cùng ghế sẽ lỗi: trả 409
```

## 8. Lỗi thường gặp

❌ Gọi cổng thanh toán **bên trong** transaction: giữ lock vài giây, và rollback không hoàn được tiền. ✅ Ghi trạng thái `pending`, commit, gọi ngoài kèm idempotency key, cập nhật kết quả.

❌ Trong callback transaction lại dùng `this.prisma` thay vì `tx`: câu đó nằm ngoài transaction.

❌ Nghĩ "Node đơn luồng nên không có race". `await` là chỗ request khác chen vào.

❌ Chỉ kiểm tra trùng bằng `SELECT` trước `INSERT`. ✅ Unique constraint, bắt lỗi trả `409`.

❌ Nghĩ mở transaction là đủ: ở Read committed, đọc rồi ghi vẫn mất cập nhật.

## 9. Câu hỏi phỏng vấn

> [!question]- Optimistic và pessimistic lock
> Optimistic không khoá, phát hiện xung đột lúc ghi, tốt khi hiếm đụng nhau. Pessimistic khoá trước, người khác chờ, tốt khi đụng nhiều nhưng giảm throughput và có deadlock.

> [!question]- Flash sale 100 sản phẩm, 100 nghìn người mua
> Chặn bớt ở cổng (rate limit, hàng chờ), đếm tồn nguyên tử (Redis Lua hoặc `UPDATE ... WHERE stock > 0`), tạo đơn qua queue, unique `(user, campaign)`, hết hạn giữ hàng thì trả kho, đối soát.

> [!question]- Vì sao không giữ transaction dài
> Giữ lock và connection, tăng deadlock, cản dọn dẹp phiên bản cũ (MVCC), pool cạn kéo theo cả API.

## Tham khảo

- [PostgreSQL: Transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [Explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Prisma transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
- [Martin Kleppmann: How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)

---

Bài trước: [Queue](./05-queue-async.md) · Bài sau: [Resilience](./07-resilience.md)
