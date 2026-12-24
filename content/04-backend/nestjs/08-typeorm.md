---
title: "NestJS với TypeORM 1.x"
status: done
---

# NestJS với TypeORM

> [!summary] Tóm tắt
> - TypeORM là ORM cho TypeScript/JavaScript: **entity** là class có decorator, thao tác qua **repository** hoặc **QueryBuilder**.
> - Hỗ trợ PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, Oracle, MongoDB…
> - **TypeORM 1.0** (tháng 5/2026) là major mới: `Connection` bị bỏ (dùng `DataSource`), `where` chứa `null`/`undefined` **ném lỗi**. Bài áp dụng `typeorm` 1.1.x, `@nestjs/typeorm` 12.x.

## Mục lục

- [1. Cài đặt và kết nối](#1-cài-đặt-và-kết-nối)
- [2. Entity và quan hệ](#2-entity-và-quan-hệ)
- [3. Repository trong module](#3-repository-trong-module)
- [4. Truy vấn](#4-truy-vấn)
- [5. save, insert, update, delete](#5-save-insert-update-delete)
- [6. DataSource độc lập và seed dữ liệu](#6-datasource-độc-lập-và-seed-dữ-liệu)
- [7. Thay đổi trong TypeORM 1.0](#7-thay-đổi-trong-typeorm-10)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cài đặt và kết nối

```bash
npm i @nestjs/typeorm typeorm
npm i pg                 # PostgreSQL;  MySQL/MariaDB: mysql2;  SQLite: better-sqlite3
```

```ts
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        autoLoadEntities: true,   // lấy entity đã khai trong forFeature
        synchronize: false,       // KHÔNG bật ở production: tự sửa schema, có thể mất dữ liệu
        logging: ['error', 'warn'],
        extra: { max: 10 },       // kích thước pool của driver pg
      }),
    }),
  ],
})
export class AppModule {}
```

## 2. Entity và quan hệ

Ví dụ thư viện: tác giả, sách, bản in, thể loại.

```mermaid
erDiagram
    AUTHOR ||--o{ BOOK : viết
    BOOK ||--o{ BOOK_INSTANCE : "có bản"
    BOOK }o--o{ GENRE : thuộc
```

```ts
// author.entity.ts
import { Column, Entity, OneToMany, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Book } from './book.entity.js';

@Entity()
export class Author {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  firstName!: string;

  @Column()
  familyName!: string;

  @Column({ type: 'date', nullable: true })
  dateOfBirth!: string | null;      // cột date trả về chuỗi 'YYYY-MM-DD'

  @Column({ type: 'date', nullable: true })
  dateOfDeath!: string | null;

  @Column({ type: 'varchar', nullable: true })
  url!: string | null;

  @OneToMany(() => Book, (book) => book.author)
  books!: Book[];
}
```

```ts
// book.entity.ts
@Entity()
export class Book {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  title!: string;

  @Column('text')
  summary!: string;

  @Column({ length: 13, unique: true })
  isbn!: string;

  @Column({ type: 'varchar', nullable: true })
  url!: string | null;

  @Index()                                   // PostgreSQL không tự tạo index cho FK
  @Column()
  authorId!: number;

  @ManyToOne(() => Author, (author) => author.books, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorId' })
  author!: Relation<Author>;                 // Relation<> tránh lỗi vòng import khi chạy ESM

  @OneToMany(() => BookInstance, (instance) => instance.book)
  instances!: BookInstance[];

  @ManyToMany(() => Genre, (genre) => genre.books)
  @JoinTable()                               // bảng nối; chỉ đặt ở MỘT phía
  genres!: Genre[];
}
```

```ts
// book-instance.entity.ts
export enum BookStatus { Available = 'available', Borrowed = 'borrowed', Reserved = 'reserved' }

@Entity()
export class BookInstance {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  imprint!: string;

  @Column({ type: 'enum', enum: BookStatus, default: BookStatus.Available })
  status!: BookStatus;

  @Column({ type: 'date', nullable: true })
  dueDate!: string | null;

  @Column({ type: 'varchar', nullable: true })
  url!: string | null;

  @ManyToOne(() => Book, (book) => book.instances, { nullable: false, onDelete: 'CASCADE' })
  book!: Relation<Book>;                     // không có @JoinColumn thì cột là bookId
}

// genre.entity.ts
@Entity()
export class Genre {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  name!: string;

  @Column({ type: 'varchar', nullable: true })
  url!: string | null;

  @ManyToMany(() => Book, (book) => book.genres)
  books!: Book[];
}
```

| Decorator | Ý nghĩa |
|---|---|
| `@Entity()` | Class ứng với bảng |
| `@PrimaryGeneratedColumn()` | Primary key tự sinh (`'uuid'` nếu muốn UUID) |
| `@Column()` | Cột |
| `@ManyToOne` / `@OneToMany` | Một-nhiều; phía `ManyToOne` giữ foreign key |
| `@ManyToMany` + `@JoinTable` | Nhiều-nhiều qua bảng nối |
| `@OneToOne` + `@JoinColumn` | Một-một; phía có `JoinColumn` giữ foreign key |
| `@CreateDateColumn`, `@UpdateDateColumn` | Thời điểm tạo, sửa |
| `@DeleteDateColumn` | Soft delete |
| `@VersionColumn` | Optimistic lock |

`onDelete: 'CASCADE'` là hành động **của database**: xoá tác giả thì sách và bản in bị xoá theo. `cascade: true` là chuyện khác: **TypeORM** lưu/xoá kèm entity liên quan khi bạn `save()`.

Hai cơ chế này không thay nhau được. `delete()` gửi thẳng `DELETE` nên chỉ `onDelete` có tác dụng; `cascade` chỉ tồn tại trong process Node, script SQL chạy tay không biết gì về nó.

## 3. Repository trong module

```ts
@Module({
  imports: [TypeOrmModule.forFeature([Book, Author])],
  providers: [BooksService],
  exports: [TypeOrmModule],     // nếu module khác cần repository
})
export class BooksModule {}

@Injectable()
export class BooksService {
  constructor(@InjectRepository(Book) private readonly books: Repository<Book>) {}

  async findOne(id: number) {
    const book = await this.books.findOne({ where: { id }, relations: { author: true, genres: true } });
    if (!book) throw new NotFoundException();
    return book;
  }
}
```

Custom repository (thay cho `@EntityRepository` đã bị bỏ):

```ts
export const bookRepositoryProvider = {
  provide: 'BOOK_REPO',
  inject: [DataSource],
  useFactory: (ds: DataSource) =>
    ds.getRepository(Book).extend({
      findByAuthor(authorId: number) {
        return this.findBy({ authorId });
      },
    }),
};
```

Nhiều database: đặt `name` cho connection phụ, rồi `forFeature([Album], 'albums')`, `@InjectRepository(Album, 'albums')`, `@InjectDataSource('albums')`.

## 4. Truy vấn

```ts
const [rows, total] = await this.books.findAndCount({
  select: { id: true, title: true, author: { familyName: true } },  // object, không còn mảng chuỗi
  relations: { author: true },
  where: { title: ILike('%node%'), author: { familyName: 'Doe' } },
  order: { id: 'DESC' },
  skip: 0,
  take: 20,
});

await this.books.findOneBy({ isbn: '9780000000001' });
await this.books.findBy({ id: In([1, 2, 3]) });
await this.books.findBy({ url: IsNull() });
await this.books.exists({ where: { isbn: '9780000000001' } });
```

QueryBuilder cho truy vấn phức tạp:

```ts
const stats = await this.books
  .createQueryBuilder('book')
  .innerJoin('book.author', 'author')
  .select('author.id', 'authorId')
  .addSelect('COUNT(*)', 'total')
  .where('author.familyName = :name', { name })   // luôn dùng tham số, không nối chuỗi
  .groupBy('author.id')
  .getRawMany<{ authorId: number; total: string }>();
```

### TypeORM sinh SQL gì

Cách tìm và quan hệ quyết định số câu SQL, không phải số dòng code. SQL dưới đây đã rút gọn alias và danh sách cột; xem câu thật bằng `logging: ['query']`, hoặc `qb.getQueryAndParameters()`.

Không có quan hệ thì một câu:

```sql
-- findOneBy({ isbn })
SELECT id, title, ... FROM book WHERE isbn = $1 LIMIT 1
```

`findOne` luôn đặt `take: 1`. Khi có `take`/`skip` **cùng** join, TypeORM không thể đặt `LIMIT` thẳng lên kết quả join (một sách có 3 thể loại chiếm 3 dòng), nên tách thành hai câu. Với `findOne({ where: { id }, relations: { author: true, genres: true } })`:

```sql
-- 1. chọn id của entity chính, LIMIT áp ở đây
SELECT DISTINCT d.book_id
FROM (SELECT ... FROM book
      INNER JOIN author ON author.id = book."authorId"          -- nullable: false
      LEFT JOIN book_genres_genre bg ON bg."bookId" = book.id
      LEFT JOIN genre ON genre.id = bg."genreId"
      WHERE book.id = $1) d
LIMIT 1;

-- 2. lấy đủ dòng join cho đúng các id đó, rồi gộp thành object
SELECT ... FROM book INNER JOIN ... LEFT JOIN ...
WHERE book.id = $1 AND book.id IN (7);
```

`findAndCount` kèm join và `take` có thể thêm câu thứ ba, `SELECT COUNT(DISTINCT book.id) ...`, tốn kém trên bảng lớn. Nếu chỉ cần một dòng theo primary key kèm quan hệ, `find` không có `take` (hoặc `relationLoadStrategy: 'query'`) tránh được câu `DISTINCT`; đo trước khi đổi.

## 5. save, insert, update, delete

| Method | Hành vi | Ghi chú |
|---|---|---|
| `save(entity)` | Có id thì `SELECT` rồi update hoặc insert; không id thì insert | Chạy cascade, listener; nhiều query hơn |
| `insert(obj)` | `INSERT` thẳng | Nhanh, không cascade quan hệ |
| `update(criteria, patch)` | `UPDATE` thẳng | Không nạp entity, `@BeforeUpdate` không thấy entity đầy đủ |
| `upsert(obj, ['isbn'])` | Insert hoặc update theo cột unique | |
| `delete(criteria)` | `DELETE` | Không chạy `@BeforeRemove` |
| `remove(entity)` | Xoá entity đã nạp | Chạy listener |
| `softDelete(id)` | Set cột `@DeleteDateColumn` | |

`save` phải biết trạng thái hiện tại trong database để quyết định ghi gì. Với entity có id:

```text
await books.save({ id: 7, title: 'Node 2' })
  SELECT ... FROM book WHERE id IN (7)         -- nạp bản hiện có
  → có dòng: so từng cột được truyền
  START TRANSACTION
  UPDATE book SET title = $1 WHERE id = $2     -- chỉ cột khác giá trị cũ
  COMMIT
  → không có dòng: INSERT thay vì UPDATE
  → không cột nào khác: không có UPDATE
```

Hai hệ quả. `save` với id do client gửi có thể **tạo mới** khi bạn tưởng đang sửa, hoặc ghi đè bản ghi của người khác. Và giữa `SELECT` với `UPDATE`, request khác vẫn chen được vào: `save` không chống lost update ([bài 10](./10-transactions-migrations-n-plus-one.md#3-đồng-thời-lock)).

```ts
const book = this.books.create({ title: 'Node', summary: '…', isbn: '9780000000001', authorId: 1 });
await this.books.save({ ...book, genres: [{ id: 1 }] });   // ghi cả bảng nối
```

## 6. DataSource độc lập và seed dữ liệu

```ts
// src/data-source.ts — dùng cho CLI và script
import 'dotenv/config';
import { DataSource } from 'typeorm';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/migrations/*.ts'],
});
```

TypeORM 1.x không còn tự đọc `.env` hay biến `TYPEORM_*`, nên phải tự import `dotenv/config`.

Seed bằng `@faker-js/faker`:

```bash
npm i -D @faker-js/faker
```

```ts
// src/seed.ts
import { faker } from '@faker-js/faker';
import dataSource from './data-source.js';

async function seed() {
  await dataSource.initialize();
  try {
    await dataSource.transaction(async (m) => {
      const authors = await m.save(
        Array.from({ length: 5 }, () =>
          m.create(Author, {
            firstName: faker.person.firstName(),
            familyName: faker.person.lastName(),
            dateOfBirth: faker.date.birthdate().toISOString().slice(0, 10),
          }),
        ),
      );
      const genres = await m.save(
        faker.helpers.uniqueArray(faker.word.noun, 3).map((name) => m.create(Genre, { name })),
      );
      const books = await m.save(
        Array.from({ length: 10 }, () =>
          m.create(Book, {
            title: faker.lorem.words(5),
            summary: faker.lorem.paragraph(),
            isbn: faker.string.numeric(13),
            author: faker.helpers.arrayElement(authors),
            genres: faker.helpers.arrayElements(genres, 2),   // 2 thể loại khác nhau
          }),
        ),
      );
      await m.save(
        Array.from({ length: 20 }, () =>
          m.create(BookInstance, {
            imprint: faker.company.name(),
            status: faker.helpers.enumValue(BookStatus),
            dueDate: faker.date.soon({ days: 30 }).toISOString().slice(0, 10),
            book: faker.helpers.arrayElement(books),
          }),
        ),
      );
    });
  } finally {
    await dataSource.destroy();
  }
}
await seed();
```

```bash
npx tsx src/seed.ts     # ❌ tsx/esbuild không sinh decorator metadata
npm run build && node dist/seed.js   # ✅ (đường dẫn entities khi đó trỏ tới dist/**/*.entity.js)
```

Cách khác: `node --import @swc-node/register/esm-register src/seed.ts`, hoặc viết seed thành Nest standalone context ([bài 01](./01-introduction.md#5-bootstrap-trong-maints)).

Migration: [bài 10](./10-transactions-migrations-n-plus-one.md#5-migration).

## 7. Thay đổi trong TypeORM 1.0

| Cũ (0.3) | Mới (1.x) |
|---|---|
| `Connection`, `createConnection()`, `connection.close()` | `new DataSource()`, `initialize()`, `destroy()` |
| `getRepository()`, `getConnection()` global | `dataSource.getRepository()` |
| `findOneById`, `findByIds` | `findOneBy({ id })`, `findBy({ id: In(ids) })` |
| `exist()` | `exists()` |
| `@EntityRepository`, `getCustomRepository` | `repository.extend({})` |
| `where: { x: undefined }` bị bỏ qua | **Ném lỗi** (`invalidWhereValuesBehavior: 'throw'`) |
| `relations: ['author']`, `select: ['id']` | Dạng object `{ author: true }` |
| Option `join` | `relations` hoặc QueryBuilder |
| Driver `sqlite3`, `mysql` | `better-sqlite3`, `mysql2` |
| `.env`/`TYPEORM_*` tự nạp | Tự cấu hình |
| `onConflict()` | `orIgnore()`, `orUpdate()` |
| `pessimistic_write_or_fail` | `pessimistic_write` + `onLocked: 'nowait'` |

Quan hệ `ManyToOne`/`OneToOne` khai `nullable: false` nay được nạp bằng `INNER JOIN`: dữ liệu vi phạm constraint sẽ biến mất khỏi kết quả. Cần Node 20+. Công cụ chuyển đổi:

```bash
npx @typeorm/codemod v1 src/ --dry
```

## 8. Lỗi thường gặp

❌ `findOneBy({ id: user?.id })` khi `user` là `undefined`. Bản 0.3 bỏ qua điều kiện và trả **bản ghi đầu tiên** (lỗ hổng bảo mật); bản 1.x ném lỗi. ✅ Kiểm tra trước.

❌ `synchronize: true` trên production. ✅ Migration.

❌ Truy cập `book.author` mà không nạp `relations` → `undefined`. ✅ Nạp tường minh.

❌ `eager: true` khắp nơi → query nặng ngầm. ✅ Chỉ nạp nơi cần.

❌ `.where(`name = '${name}'`)` → SQL injection. ✅ `.where('name = :name', { name })`.

## 9. Câu hỏi phỏng vấn

> [!question]- TypeORM là gì, tích hợp vào Nest thế nào?
> ORM ánh xạ class sang bảng. Cài `@nestjs/typeorm`, `forRoot` cấu hình connection, `forFeature` đăng ký entity, `@InjectRepository` tiêm repository.

> [!question]- save khác insert/update?
> `save` có thể `SELECT` trước, chạy cascade và listener; `insert`/`update` là một câu SQL.

> [!question]- cascade khác onDelete?
> `cascade` do TypeORM thực hiện khi save/remove; `onDelete` là foreign key constraint trong database.

## Tham khảo

- [NestJS: TypeORM](https://docs.nestjs.com/data/typeorm)
- [TypeORM](https://typeorm.io/) · [Upgrading from 0.3](https://typeorm.io/docs/releases/1.0/upgrading-from-0.3/)

---

Bài trước: [Configuration và logging](./07-configuration-and-logging.md) · Bài tiếp: [Prisma, Drizzle, Mongoose](./09-prisma-drizzle-mongoose.md)
