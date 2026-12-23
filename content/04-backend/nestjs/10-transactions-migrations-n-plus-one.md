---
title: "Transaction, migration và N+1 trong NestJS"
status: done
---

# Transaction, migration và N+1

> [!summary] Tóm tắt 30 giây
> - Transaction: mọi câu lệnh phải đi qua **cùng một kết nối** (`manager`, `tx`, `session`). Dùng nhầm repository/client bên ngoài là lệnh nằm ngoài transaction.
> - Migration: thay đổi schema có phiên bản, chạy như **một bước deploy riêng**.
> - N+1: 1 query lấy danh sách + N query lấy quan hệ. Sửa bằng join hoặc nạp theo `IN`.

## Mục lục

- [1. Transaction](#1-transaction)
- [2. Truyền transaction qua nhiều service](#2-truyền-transaction-qua-nhiều-service)
- [3. Đồng thời: lock](#3-đồng-thời-lock)
- [4. Không gọi ra ngoài trong transaction](#4-không-gọi-ra-ngoài-trong-transaction)
- [5. Migration](#5-migration)
- [6. N+1](#6-n1)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Transaction

Cơ chế chung, chạy được với `node:sqlite`:

```ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE account (id TEXT PRIMARY KEY, balance INTEGER NOT NULL CHECK (balance >= 0))');
db.exec("INSERT INTO account VALUES ('a', 100), ('b', 0)");

const add = db.prepare('UPDATE account SET balance = balance + ? WHERE id = ?');

function transfer(from: string, to: string, amount: number) {
  db.exec('BEGIN');
  try {
    add.run(amount, to);     // cộng trước
    add.run(-amount, from);  // vi phạm CHECK nếu không đủ tiền
    db.exec('COMMIT');
    return 'ok';
  } catch {
    db.exec('ROLLBACK');
    return 'rollback';
  }
}

const balances = () => db.prepare('SELECT balance FROM account ORDER BY id').all().map((r) => r.balance);
console.log(transfer('a', 'b', 30), balances());  // ok [ 70, 30 ]
console.log(transfer('a', 'b', 500), balances()); // rollback [ 70, 30 ]
```

**TypeORM**, dạng callback (nên dùng):

```ts
await this.dataSource.transaction('READ COMMITTED', async (manager) => {
  const order = await manager.save(Order, { userId, total });
  await manager.decrement(Product, { id: productId }, 'stock', 1);
  return order;   // commit khi callback xong, rollback khi throw
});
```

Dạng `QueryRunner` khi cần điều khiển tay:

```ts
const qr = this.dataSource.createQueryRunner();
await qr.connect();
await qr.startTransaction();
try {
  await qr.manager.save(order);
  await qr.commitTransaction();
} catch (e) {
  await qr.rollbackTransaction();
  throw e;
} finally {
  await qr.release();      // quên release → rò kết nối, pool cạn
}
```

**Prisma:**

```ts
// Batch: danh sách query độc lập, cùng transaction
await this.prisma.$transaction([this.prisma.user.count(), this.prisma.post.count()]);

// Interactive
await this.prisma.$transaction(
  async (tx) => {
    const order = await tx.order.create({ data: { userId, total } });
    await tx.product.update({ where: { id: productId }, data: { stock: { decrement: 1 } } });
    return order;
  },
  { maxWait: 2000, timeout: 5000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
);
```

**Drizzle:** `await this.db.transaction(async (tx) => { ... })`, throw thì rollback.

**Mongoose** (cần replica set):

```ts
constructor(@InjectConnection() private readonly connection: Connection) {}

const session = await this.connection.startSession();
try {
  await session.withTransaction(async () => {
    await this.orders.create([{ userId, total }], { session });   // create với session phải truyền mảng
    await this.products.updateOne({ _id: productId }, { $inc: { stock: -1 } }, { session });
  });
} finally {
  await session.endSession();
}
```

| ❌ | ✅ |
|---|---|
| `this.repo.save()` bên trong `dataSource.transaction` | `manager.save()` |
| `this.prisma.x` bên trong `$transaction` | `tx.x` |
| Quên `{ session }` ở một lệnh Mongo | Truyền cho **mọi** lệnh |
| `Promise.all` nhiều query trên cùng một `tx` | Chạy tuần tự: một kết nối xử lý lần lượt |

## 2. Truyền transaction qua nhiều service

Cách tường minh: nhận executor làm tham số.

```ts
type Tx = Prisma.TransactionClient;

class StockService {
  reserve(tx: Tx, productId: number) {
    return tx.product.update({ where: { id: productId }, data: { stock: { decrement: 1 } } });
  }
}

await this.prisma.$transaction(async (tx) => {
  await this.stock.reserve(tx, productId);
  await this.orders.insert(tx, dto);
});
```

Cách ngầm: lưu `tx` trong `AsyncLocalStorage` (thư viện `@nestjs-cls/transactional` làm sẵn với decorator `@Transactional()`). Gọn hơn nhưng khó thấy ranh giới.

## 3. Đồng thời: lock

Transaction không tự chống **lost update**.

```ts
// ❌ hai request cùng đọc stock = 1 rồi cùng trừ
const p = await manager.findOneByOrFail(Product, { id });
if (p.stock > 0) await manager.update(Product, id, { stock: p.stock - 1 });
```

```ts
// ✅ 1. Cập nhật có điều kiện (đơn giản nhất)
const r = await manager
  .createQueryBuilder()
  .update(Product)
  .set({ stock: () => 'stock - 1' })
  .where('id = :id AND stock > 0', { id })
  .execute();
if (!r.affected) throw new ConflictException('Hết hàng');

// ✅ 2. Pessimistic lock (SELECT ... FOR UPDATE), phải trong transaction
const p = await manager.findOne(Product, { where: { id }, lock: { mode: 'pessimistic_write' } });

// ✅ 3. Optimistic lock: cột @VersionColumn, update kèm version, 0 dòng → thử lại
const res = await manager.update(Product, { id, version: p.version }, { stock: p.stock - 1 });
```

| Cách | Hợp khi |
|---|---|
| Update có điều kiện | Phép toán diễn đạt được trong một câu |
| Pessimistic | Tranh chấp cao, logic nhiều bước |
| Optimistic | Tranh chấp thấp, người dùng sửa form |

Isolation cao (`Serializable`) và deadlock làm transaction bị huỷ: phải **retry** cả transaction với backoff. Chi tiết isolation level thuộc phần database.

## 4. Không gọi ra ngoài trong transaction

❌ Gọi payment API hay gửi email giữa transaction: giữ lock lâu, và rollback **không** thu hồi được email đã gửi.

✅ Commit trước rồi mới làm, hoặc **transactional outbox**: ghi sự kiện vào bảng outbox trong cùng transaction, một relay đọc và publish sau. NestJS có package `@nestjs/outbox` (1.0).

```mermaid
sequenceDiagram
    participant S as Service
    participant DB as Database
    participant R as Relay
    participant Q as Broker
    S->>DB: BEGIN, INSERT order, INSERT outbox, COMMIT
    R->>DB: đọc outbox chưa gửi
    R->>Q: publish
    R->>DB: đánh dấu đã gửi
```

Đảm bảo là **at-least-once**, nên consumer phải idempotent ([bài 12](./12-queues-scheduling-events.md#3-retry-và-idempotency)).

## 5. Migration

### TypeORM

```bash
# cấu hình: src/data-source.ts (bài 08). Project CommonJS dùng typeorm-ts-node-commonjs
npx typeorm-ts-node-esm migration:generate src/migrations/CreateLibrary -d src/data-source.ts
npx typeorm-ts-node-esm migration:run    -d src/data-source.ts
npx typeorm-ts-node-esm migration:revert -d src/data-source.ts   # hoàn tác MỘT migration gần nhất
npx typeorm migration:create src/migrations/BackfillSlug         # file rỗng để viết tay
```

`generate` so entity với database hiện tại rồi sinh SQL. **Luôn đọc lại**: đổi tên cột có thể bị sinh thành drop + add.

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLibrary1766361600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "author" (
        "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "firstName" varchar NOT NULL,
        "familyName" varchar NOT NULL,
        "dateOfBirth" date,
        "dateOfDeath" date,
        "url" varchar
      )`);
    await q.query(`
      CREATE TABLE "book" (
        "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "title" varchar NOT NULL,
        "summary" text NOT NULL,
        "isbn" varchar(13) NOT NULL UNIQUE,
        "url" varchar,
        "authorId" integer NOT NULL REFERENCES "author"("id") ON DELETE CASCADE
      )`);
    await q.query(`CREATE INDEX "book_author_idx" ON "book" ("authorId")`);
    await q.query(`
      CREATE TABLE "genre" (
        "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "name" varchar NOT NULL UNIQUE,
        "url" varchar
      )`);
    await q.query(`CREATE TYPE "book_instance_status_enum" AS ENUM ('available', 'borrowed', 'reserved')`);
    await q.query(`
      CREATE TABLE "book_instance" (
        "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "imprint" varchar NOT NULL,
        "status" "book_instance_status_enum" NOT NULL DEFAULT 'available',
        "dueDate" date,
        "url" varchar,
        "bookId" integer NOT NULL REFERENCES "book"("id") ON DELETE CASCADE
      )`);
    await q.query(`
      CREATE TABLE "book_genres_genre" (
        "bookId" integer NOT NULL REFERENCES "book"("id") ON DELETE CASCADE,
        "genreId" integer NOT NULL REFERENCES "genre"("id") ON DELETE CASCADE,
        PRIMARY KEY ("bookId", "genreId")
      )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "book_genres_genre"`);   // ngược thứ tự tạo
    await q.query(`DROP TABLE "book_instance"`);
    await q.query(`DROP TYPE "book_instance_status_enum"`);
    await q.query(`DROP TABLE "genre"`);
    await q.query(`DROP TABLE "book"`);
    await q.query(`DROP TABLE "author"`);
  }
}
```

Migration không dùng được DI của Nest. Có thể bật `migrationsRun: true`, nhưng nhiều instance khởi động cùng lúc thì nên chạy migration ở bước release.

### Công cụ khác

| | Tạo | Áp ở production |
|---|---|---|
| Prisma 7 | `prisma migrate dev --name x` | `prisma migrate deploy` |
| Drizzle | `drizzle-kit generate` | `drizzle-kit migrate` |
| Mongoose | Script hoặc `migrate-mongo` | Chạy script; tắt `autoIndex` và tạo index có kế hoạch |

### Không downtime: expand rồi contract

1. **Expand**: thêm cột mới (cho phép null), code ghi cả hai.
2. Backfill theo lô nhỏ.
3. Chuyển code đọc sang cột mới.
4. **Contract**: bản deploy sau mới xoá cột cũ.

Trên PostgreSQL, tạo index bảng lớn bằng `CREATE INDEX CONCURRENTLY` (không chạy trong transaction; với TypeORM đặt `transaction = false` trong class migration và chạy `--transaction each`).

## 6. N+1

```ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT);
  CREATE TABLE book (id INTEGER PRIMARY KEY, title TEXT, author_id INTEGER REFERENCES author(id));
  CREATE INDEX book_author ON book(author_id);
`);
for (let a = 1; a <= 100; a++) {
  db.prepare('INSERT INTO author VALUES (?, ?)').run(a, `Author ${a}`);
  db.prepare('INSERT INTO book (title, author_id) VALUES (?, ?)').run(`Book ${a}`, a);
}

let queries = 0;
const all = (sql: string, ...p: (number | string)[]) => {
  queries++;
  return db.prepare(sql).all(...p) as any[];
};

// ❌ N+1: 1 query lấy author + 100 query lấy sách
const slow = all('SELECT * FROM author').map((a) => ({
  ...a,
  books: all('SELECT * FROM book WHERE author_id = ?', a.id),
}));
console.log(slow.length, queries); // 100 101

// ✅ 2 query: gom id rồi dùng IN
queries = 0;
const authors = all('SELECT * FROM author');
const marks = authors.map(() => '?').join(',');
const books = all(`SELECT * FROM book WHERE author_id IN (${marks})`, ...authors.map((a) => a.id));
const byAuthor = Map.groupBy(books, (b) => b.author_id);
const fast = authors.map((a) => ({ ...a, books: byAuthor.get(a.id) ?? [] }));
console.log(fast.length, queries); // 100 2
```

Sửa theo công cụ:

| Công cụ | Cách |
|---|---|
| TypeORM | `relations: { books: true }` hoặc `leftJoinAndSelect`; `relationLoadStrategy: 'query'` để tách query |
| Prisma | `include`/`select` lồng |
| Drizzle | `db.query.x.findMany({ with })` |
| Mongoose | `populate()` một lần trên cả danh sách |
| GraphQL | `DataLoader` gom key trong một tick |

Phát hiện: bật log query ở dev, đếm query trong test tích hợp, xem trace APM.

> [!warning] Join không phải luôn tốt hơn
> Join nhiều quan hệ một-nhiều cùng lúc làm số dòng nhân lên (tích Descartes). Với TypeORM, phân trang kèm join phải dùng `take`/`skip` (không dùng `limit`/`offset`).

## 7. Câu hỏi phỏng vấn

> [!question]- Transaction trong Nest làm thế nào?
> Dùng API của ORM (`dataSource.transaction`, `$transaction`, `db.transaction`, `session.withTransaction`) và đưa **mọi** lệnh qua đối tượng transaction.

> [!question]- Vì sao transaction vẫn bị bán quá số hàng?
> Ở isolation mặc định, hai transaction cùng đọc giá trị cũ. Cần update có điều kiện, lock hoặc version.

> [!question]- Vì sao không dùng synchronize ở production?
> Schema đổi tự động, không review, không rollback, có thể xoá cột kèm dữ liệu.

> [!question]- N+1 là gì, phát hiện và sửa?
> Một query danh sách kéo theo N query con. Phát hiện qua log SQL; sửa bằng join, `IN` theo lô hoặc DataLoader.

## Tham khảo

- [TypeORM migrations](https://typeorm.io/docs/migrations/why/) · [Transactions](https://typeorm.io/docs/advanced-topics/transactions/)
- [Prisma transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
- [NestJS: transactional outbox](https://docs.nestjs.com/reliability/outbox)

---

Bài trước: [Prisma, Drizzle, Mongoose](./09-prisma-drizzle-mongoose.md) · Bài tiếp: [Caching](./11-caching.md)
