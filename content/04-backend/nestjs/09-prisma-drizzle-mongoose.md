---
title: "NestJS với Prisma, Drizzle và Mongoose"
status: done
---

# Prisma, Drizzle và Mongoose

> [!summary] Tóm tắt
> - **Prisma**: schema riêng, client sinh tự động, kiểu rất chặt. Bản ổn định dùng ở đây là **Prisma 7** (`7.10.x`).
> - **Drizzle**: schema bằng TypeScript, API sát SQL. `latest` là `0.45.x`, v1 đang ở **release candidate**.
> - **Mongoose** (`9.x`): ODM cho MongoDB, schema + model.

> [!warning] Prisma 8
> Tra npm ngày 2026-12-24: tag `latest` của package `prisma` là **8.0.1** (phát hành 2026-12-22), còn `latest` của `@prisma/client` vẫn là **7.10.1**. Prisma 8 đổi lớn về CLI, config, package runtime và query API, và yêu cầu Node `^22.18`, `^24.11` hoặc `>=26`. Bài này **không** áp dụng cho Prisma 8. Cài **ghim major**: `prisma@7`, `@prisma/client@7`; nếu không, CLI và client lệch major.

## Mục lục

- [1. Chọn công cụ](#1-chọn-công-cụ)
- [2. Prisma 7](#2-prisma-7)
- [3. Drizzle](#3-drizzle)
- [4. Mongoose](#4-mongoose)
- [5. Repository pattern](#5-repository-pattern)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Chọn công cụ

| | TypeORM | Prisma | Drizzle | Mongoose |
|---|---|---|---|---|
| Database | SQL (và Mongo) | SQL | SQL | MongoDB |
| Khai schema | Class + decorator | File `.prisma` | Hàm TypeScript | `Schema` |
| Sinh code | Không | `prisma generate` | Không | Không |
| Phong cách | Repository, QueryBuilder | Client theo model | SQL bằng TypeScript | Model, document |
| Hợp khi | Quen kiểu OOP/JPA | Ưu tiên DX và type safety | Muốn kiểm soát SQL, cold start nhỏ | Dữ liệu dạng document |

## 2. Prisma 7

```bash
npm i -D prisma@7 dotenv
npm i @prisma/client@7 @prisma/adapter-pg
npx prisma init --output ../src/generated/prisma
```

```prisma
// prisma/schema.prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  // moduleFormat = "cjs"   // thêm khi project Nest là CommonJS
}

datasource db {
  provider = "postgresql"
}

model User {
  id    Int    @id @default(autoincrement())
  email String @unique
  posts Post[]
}

model Post {
  id       Int    @id @default(autoincrement())
  title    String
  author   User   @relation(fields: [authorId], references: [id])
  authorId Int

  @@index([authorId])
}
```

Connection URL cho CLI nằm trong file config (từ 7.10 tên mặc định là `prisma7.config.ts`, bản trước là `prisma.config.ts`):

```ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
```

```bash
npx prisma migrate dev --name init   # dev: tạo và áp migration
npx prisma generate                  # sinh client (v7: chạy riêng)
```

Prisma 7 **bắt buộc driver adapter**:

```ts
import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnApplicationShutdown {
  constructor(config: ConfigService) {
    super({ adapter: new PrismaPg({ connectionString: config.getOrThrow<string>('DATABASE_URL') }) });
  }
  async onModuleInit() { await this.$connect(); }
  async onApplicationShutdown() { await this.$disconnect(); }   // sau khi server đã đóng
}

@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
```

Connection pool do driver `pg` bên trong adapter quản lý, nên chỉnh kích thước và timeout ở options của `PrismaPg`, không ở tham số URL của Prisma cũ. Mỗi instance `PrismaService` là một pool: khai nó trong `providers` của nhiều module sẽ nhân số connection.

```ts
import { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.user.findMany({
      select: { id: true, email: true, posts: { select: { title: true }, take: 5 } },
      orderBy: { id: 'asc' },
      take: 20,
    });
  }

  async create(email: string) {
    try {
      return await this.prisma.user.create({ data: { email } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email đã tồn tại');   // vi phạm unique
      }
      throw e;
    }
  }
}
```

### Prisma sinh SQL gì

Prisma không để bạn viết join: bạn mô tả hình dạng kết quả, client quyết định SQL. Với PostgreSQL có hai chiến lược. `relationLoadStrategy: 'join'` gộp thành một câu (`LATERAL JOIN`, dựng JSON trong database) nhưng vẫn là **Preview** ở Prisma 7, cần `previewFeatures = ["relationJoins"]`; khi bật thì `join` là mặc định. `'query'` gửi mỗi bảng một câu rồi ghép trong app, hình dạng là:

```sql
SELECT id, email FROM "User" ORDER BY id LIMIT $1;
SELECT title, "authorId" FROM "Post" WHERE "authorId" IN ($1, $2, ...);
```

Số câu phụ thuộc số tầng quan hệ, không phụ thuộc số user, nên không phải N+1. Đừng đoán: bật `new PrismaClient({ adapter, log: ['query'] })` và đọc câu thật, vì `take` lồng trong quan hệ có thể được xử lý một phần ở phía app.

## 3. Drizzle

```ts
// db/schema.ts
import { index, integer, pgTable, text } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  email: text().notNull().unique(),
});

export const posts = pgTable(
  'posts',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    title: text().notNull(),
    authorId: integer('author_id').notNull().references(() => users.id),
  },
  (t) => [index('posts_author_idx').on(t.authorId)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
```

Cách dùng provider thường (chạy với cả 0.45 và v1):

```ts
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export const DB = Symbol('DB');
export type Db = NodePgDatabase;

@Module({
  providers: [
    {
      provide: Pool,
      inject: [ConfigService],
      useFactory: (c: ConfigService) => new Pool({ connectionString: c.getOrThrow('DATABASE_URL'), max: 10 }),
    },
    { provide: DB, inject: [Pool], useFactory: (pool: Pool) => drizzle({ client: pool }) },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end(); }
}

@Injectable()
export class PostsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  findByAuthor(authorId: number) {
    return this.db
      .select({ id: posts.id, title: posts.title, email: users.email })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.authorId, authorId))
      .limit(20);
  }

  async create(data: typeof posts.$inferInsert) {
    const [row] = await this.db.insert(posts).values(data).returning();
    return row;
  }
}
```

**Relational query** khác nhau giữa hai nhánh:

| Drizzle 0.45 | Drizzle v1 (RC) |
|---|---|
| `relations(users, ...)` cho từng bảng, truyền `schema` vào `drizzle()` | Một lần `defineRelations(schema, (r) => ...)`, truyền `relations` |

Với v1, docs Nest dùng package `@nestjs/drizzle` (`DrizzleModule.forRoot({ drizzle, connection })`, `@InjectDrizzle()`). Package này mới ở `0.0.x`, cân nhắc trước khi dùng cho production.

```bash
npx drizzle-kit generate   # sinh file SQL migration từ schema
npx drizzle-kit migrate    # áp dụng
```

## 4. Mongoose

```bash
npm i @nestjs/mongoose mongoose
```

```ts
import { Prop, Schema, SchemaFactory, MongooseModule, InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Cat {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ min: 0 })
  age?: number;

  @Prop({ type: Types.ObjectId, ref: 'Owner', index: true })
  owner?: Types.ObjectId;
}
export type CatDocument = HydratedDocument<Cat>;
export const CatSchema = SchemaFactory.createForClass(Cat);

@Module({
  imports: [MongooseModule.forFeature([{ name: Cat.name, schema: CatSchema }])],
  providers: [CatsService],
})
export class CatsModule {}

@Injectable()
export class CatsService {
  constructor(@InjectModel(Cat.name) private readonly model: Model<Cat>) {}

  findAll() {
    return this.model.find().populate('owner', 'name').limit(50).lean().exec();
  }
  create(dto: CreateCatDto) {
    return this.model.create(dto);
  }
}

// root: MongooseModule.forRootAsync({ inject: [ConfigService], useFactory: c => ({ uri: c.getOrThrow('MONGO_URL') }) })
```

- `lean()` trả object thường, nhẹ hơn nhiều so với document; dùng cho đọc.
- `populate()` chạy thêm query cho mỗi đường dẫn (không phải mỗi document khi gọi trên danh sách): một `find` trên `cats`, rồi một `find` trên `owners` với `_id: { $in: [...] }`, ghép trong app. Gọi `populate` trong vòng lặp thì thành N+1.
- Hook phải đăng ký **trước** khi model được compile:

```ts
MongooseModule.forFeatureAsync([{
  name: Cat.name,
  useFactory: () => {
    CatSchema.pre('save', function () {
      this.name = this.name.trim();
    });
    return CatSchema;
  },
}]);
```

- Transaction MongoDB cần **replica set**; xem [bài 10](./10-transactions-migrations-n-plus-one.md#1-transaction).
- Chặn operator injection (`{"email": {"$ne": null}}`): validate kiểu input và bật `sanitizeFilter`.

## 5. Repository pattern

Ẩn thư viện DB sau một abstract class giúp service test được mà không biết ORM:

```ts
export abstract class UserRepository {
  abstract findByEmail(email: string): Promise<{ id: number; email: string } | null>;
}

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) { super(); }
  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }
}
// module: { provide: UserRepository, useClass: PrismaUserRepository }
```

Đáng làm khi có nghiệp vụ phức tạp hoặc cần test nhanh. Với CRUD đơn giản, lớp bọc chỉ thêm code.

## 6. Câu hỏi phỏng vấn

> [!question]- Prisma khác TypeORM?
> Prisma sinh client từ file schema, kiểu kết quả theo đúng `select`/`include`; TypeORM ánh xạ class bằng decorator, có repository và QueryBuilder. Prisma 7 cần driver adapter.

> [!question]- Khi nào chọn Drizzle?
> Muốn viết truy vấn sát SQL mà vẫn có kiểu, ít lớp trừu tượng, không bước sinh code.

> [!question]- lean() trong Mongoose làm gì?
> Bỏ việc dựng Mongoose document (getter, change tracking, `save`), trả plain object nên nhanh và ít bộ nhớ hơn.

## Tham khảo

- [NestJS: Prisma](https://docs.nestjs.com/data/prisma) · [Drizzle](https://docs.nestjs.com/data/drizzle) · [MongoDB](https://docs.nestjs.com/data/mongodb)
- [Upgrade to Prisma 7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7)
- [Drizzle ORM](https://orm.drizzle.team/) · [Mongoose](https://mongoosejs.com/)

---

Bài trước: [TypeORM](./08-typeorm.md) · Bài tiếp: [Transaction, migration, N+1](./10-transactions-migrations-n-plus-one.md)
