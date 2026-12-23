---
title: "GraphQL"
status: done
---

# GraphQL

> [!summary] Tóm tắt 30 giây
> - GraphQL là **ngôn ngữ truy vấn** và runtime: client chọn đúng field cần, qua thường là **một endpoint**.
> - **Schema** có kiểu chặt. Ba loại operation: `query`, `mutation`, `subscription`.
> - Đổi lại: **N+1**, caching HTTP khó hơn, phải chặn query đắt.
> - Đặc tả hiện hành: bản **September 2025**. `@defer`/`@stream` chưa nằm trong đặc tả.

## Mục lục

- [1. REST và GraphQL](#1-rest-và-graphql)
- [2. Schema và operation](#2-schema-và-operation)
- [3. Resolver và N+1](#3-resolver-và-n1)
- [4. Qua HTTP và xử lý lỗi](#4-qua-http-và-xử-lý-lỗi)
- [5. Bảo mật và hiệu năng](#5-bảo-mật-và-hiệu-năng)
- [6. NestJS code-first](#6-nestjs-code-first)
- [7. Tiến hoá schema, phân trang và subscription](#7-tiến-hoá-schema-phân-trang-và-subscription)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. REST và GraphQL

| | REST | GraphQL |
|---|---|---|
| Endpoint | Nhiều, theo resource | Thường một |
| Dữ liệu trả về | Server quyết định (dễ over/under-fetching) | Client chọn field |
| Lấy dữ liệu liên quan | Nhiều request hoặc `include` | Một query lồng nhau |
| HTTP cache | Tự nhiên | Cần `GET` + persisted query, hoặc cache ở client |
| Lỗi | Status code | Thường `200` + mảng `errors` |
| Versioning | `/v1` hoặc header | Tiến hoá schema, `@deprecated` |
| Hợp với | API công khai, CRUD, file | Nhiều loại client, màn hình ghép nhiều nguồn (BFF) |

## 2. Schema và operation

```graphql
type User {
  id: ID!
  name: String!
  posts(first: Int = 10, after: String): PostConnection!
}

type Post { id: ID!, title: String!, author: User! }
type PostEdge { cursor: String!, node: Post! }
type PageInfo { hasNextPage: Boolean!, endCursor: String }
type PostConnection { edges: [PostEdge!]!, pageInfo: PageInfo! }

input CreatePostInput { title: String! }

type Query { user(id: ID!): User }
type Mutation { createPost(input: CreatePostInput!): Post! }
type Subscription { postCreated: Post! }
```

`!` nghĩa là non-null. `input` là kiểu riêng cho tham số. Phân trang kiểu `Connection`/`Edge` là quy ước của Relay, dùng cursor.

```graphql
query UserPage($id: ID!) {
  user(id: $id) {
    name
    posts(first: 2) {
      edges { node { title } }
      pageInfo { hasNextPage endCursor }
    }
  }
}
```

```json
{
  "data": {
    "user": {
      "name": "An",
      "posts": {
        "edges": [{ "node": { "title": "Xin chào" } }],
        "pageInfo": { "hasNextPage": false, "endCursor": "c1" }
      }
    }
  }
}
```

**Fragment** tái dùng tập field. **Variables** tách dữ liệu khỏi query, không nối chuỗi.

## 3. Resolver và N+1

Mỗi field có một **resolver**. Lấy 20 bài, mỗi bài resolve `author` bằng một câu SQL thì thành 1 + 20 câu.

**DataLoader** gom các lần `load` trong cùng một lượt thành một truy vấn. Cơ chế cốt lõi:

```ts
// run: dataloader.ts
function createLoader<K, V>(batch: (keys: K[]) => Promise<V[]>) {
  let queue: { key: K; resolve: (v: V) => void; reject: (e: unknown) => void }[] = [];
  return (key: K) =>
    new Promise<V>((resolve, reject) => {
      if (queue.length === 0) {
        process.nextTick(async () => {
          const items = queue;
          queue = [];
          try {
            const values = await batch(items.map((i) => i.key)); // cùng thứ tự với keys
            items.forEach((i, n) => i.resolve(values[n]));
          } catch (e) {
            items.forEach((i) => i.reject(e));
          }
        });
      }
      queue.push({ key, resolve, reject });
    });
}

let queries = 0;
const loadUser = createLoader(async (ids: number[]) => {
  queries++;
  return ids.map((id) => `user${id}`);
});

const names = await Promise.all([1, 2, 3].map((id) => loadUser(id)));
console.log(names.join(), queries); // user1,user2,user3 1
```

Trong dự án dùng package `dataloader` (có thêm cache theo key), và tạo loader **mới cho mỗi request** để không rò dữ liệu giữa các user.

## 4. Qua HTTP và xử lý lỗi

Request thường là `POST /graphql` với `{ "query", "variables", "operationName" }`. `GET` chỉ dùng cho query, không cho mutation.

```json
{
  "data": { "user": null },
  "errors": [
    { "message": "Not allowed", "path": ["user"], "extensions": { "code": "FORBIDDEN" } }
  ]
}
```

Đặc tả **GraphQL over HTTP** (còn là working draft) định nghĩa media type `application/graphql-response+json`: request lỗi trước khi thực thi (sai cú pháp, sai validation) trả `4xx`, lỗi trong lúc thực thi vẫn có thể là `2xx`. Server cũ với `application/json` thường trả `200` cho mọi thứ, nên monitoring phải đọc mảng `errors`.

Lỗi nghiệp vụ dự kiến (hết hàng) nên mô hình hoá thành kiểu trong schema (union `CreateOrderResult = Order | OutOfStock`).

## 5. Bảo mật và hiệu năng

- **Giới hạn độ sâu và độ phức tạp** query. `{ user { posts { author { posts { ... } } } } }` rất rẻ để viết, rất đắt để chạy.
- Bắt buộc phân trang, chặn `first` quá lớn.
- **Persisted/trusted documents**: production chỉ nhận query đã đăng ký theo hash.
- Giới hạn số alias và batch, rate limit theo **chi phí** chứ không chỉ số request.
- Phân quyền ở tầng service hoặc **từng field**, không chỉ ở `Query` gốc.
- Tắt introspection ở production là giảm bề mặt, không thay cho phân quyền.

## 6. NestJS code-first

Phiên bản áp dụng: `@nestjs/graphql` 14.2, `@nestjs/apollo` 14 (cần Apollo Server 5). Cài: `@nestjs/graphql @nestjs/apollo @apollo/server @as-integrations/express5 graphql`. `graphql` (GraphQL.js) mới nhất là 17, nhưng hãy kiểm tra peer dependency của driver trước khi nâng.

```ts
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { join } from 'node:path';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
    }),
  ],
  providers: [UsersResolver, UsersService],
})
export class AppModule {}
```

```ts
import { Args, Field, ID, ObjectType, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';

@ObjectType()
export class User {
  @Field(() => ID) id!: string;
  @Field() name!: string;
}

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly users: UsersService) {}

  @Query(() => User, { nullable: true })
  user(@Args('id', { type: () => ID }) id: string) {
    return this.users.findById(id);
  }

  @ResolveField(() => [Post])
  posts(@Parent() user: User) {
    return this.users.postsLoader.load(user.id); // loader theo request
  }
}
```

Subscription chạy qua giao thức `graphql-ws` (gói `subscriptions-transport-ws` cũ đã bị gỡ ở NestJS 12).

## 7. Tiến hoá schema, phân trang và subscription

GraphQL thường không đánh version. Thay đổi an toàn là **thêm** type và field. Muốn bỏ field:

```graphql
type User {
  fullName: String!
  name: String! @deprecated(reason: "Dùng fullName")
}
```

Theo dõi field còn ai gọi (từ log operation) rồi mới xoá. Đổi nullable thành non-null cho **output** là an toàn, chiều ngược lại là breaking. Với **input** thì ngược lại.

**Nullability**: khi một field non-null bị lỗi, `null` lan lên cha gần nhất cho phép null, có thể làm mất cả `data`. Field phụ thuộc dịch vụ ngoài nên để nullable.

Resolver phân trang kiểu connection chỉ cần lấy dư một bản ghi:

```ts
// run: connection.ts
const rows = [1, 2, 3, 4, 5].map((id) => ({ id, title: `post ${id}` }));
const cursorOf = (id: number) => Buffer.from(String(id)).toString('base64url');

function connection(first: number, after?: string) {
  const size = Math.min(Math.max(first, 0), 100);
  const afterId = after ? Number(Buffer.from(after, 'base64url').toString()) : 0;
  const found = rows.filter((r) => r.id > afterId).slice(0, size + 1);
  const edges = found.slice(0, size).map((node) => ({ node, cursor: cursorOf(node.id) }));
  return { edges, pageInfo: { hasNextPage: found.length > size, endCursor: edges.at(-1)?.cursor ?? null } };
}

const first = connection(2);
console.log(first.edges.map((e) => e.node.id).join(), first.pageInfo.hasNextPage); // 1,2 true
const next = connection(10, first.pageInfo.endCursor!);
console.log(next.edges.map((e) => e.node.id).join(), next.pageInfo.hasNextPage); // 3,4,5 false
```

Subscription trong NestJS:

```ts
import { PubSub } from 'graphql-subscriptions';

const pubSub = new PubSub(); // chỉ trong một instance

@Mutation(() => Post)
async createPost(@Args('input') input: CreatePostInput) {
  const post = await this.posts.create(input);
  await pubSub.publish('postCreated', { postCreated: post });
  return post;
}

@Subscription(() => Post)
postCreated() {
  return pubSub.asyncIterableIterator('postCreated');
}
```

Bật bằng `subscriptions: { 'graphql-ws': true }` trong `GraphQLModule.forRoot`. Chạy nhiều instance thì thay `PubSub` trong bộ nhớ bằng bản dùng Redis.

## 8. Lỗi thường gặp

❌ Resolver gọi database trực tiếp cho từng phần tử. ✅ DataLoader.

❌ Loader tạo một lần cho cả app. ✅ Mỗi request một loader.

❌ Dùng `CacheInterceptor` của NestJS cho GraphQL: interceptor chạy riêng cho field resolver nên không hoạt động đúng.

❌ Expose schema giống hệt bảng database. ✅ Thiết kế schema theo nhu cầu màn hình và nghiệp vụ.

## 9. Câu hỏi phỏng vấn

> [!question]- REST khác GraphQL thế nào
> REST: nhiều endpoint theo resource, server quyết định hình dạng, tận dụng HTTP cache tốt, dễ over/under-fetching. GraphQL: một schema, client chọn field, giảm số request, đổi lại phải lo N+1, chi phí query và cache.

> [!question]- N+1 trong GraphQL xử lý thế nào
> DataLoader gom key trong một tick thành một truy vấn `IN (...)`, trả kết quả đúng thứ tự key, loader theo request.

> [!question]- Khi nào không nên dùng GraphQL
> API CRUD đơn giản, chủ yếu upload/download file, cần HTTP cache mạnh ở CDN, hoặc đội chưa sẵn sàng vận hành kiểm soát chi phí query.

## Tham khảo

- [GraphQL Specification September 2025](https://spec.graphql.org/September2025/)
- [GraphQL over HTTP (draft)](https://graphql.github.io/graphql-over-http/draft/)
- [NestJS GraphQL](https://docs.nestjs.com/graphql/quick-start)
- [DataLoader](https://github.com/graphql/dataloader)

---

Bài trước: [OpenAPI](./08-openapi.md) · Bài sau: [gRPC](./10-grpc.md)
