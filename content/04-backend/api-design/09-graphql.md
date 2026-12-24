---
title: "GraphQL"
status: done
---

# GraphQL

> [!summary] Tóm tắt
> - GraphQL là **query language** và runtime: client chọn đúng field cần, qua thường là **một endpoint**.
> - **Schema** có type chặt. Ba loại operation: `query`, `mutation`, `subscription`.
> - Server thực thi query bằng cách gọi **resolver** theo từng field, từng tầng. Đó là nguồn gốc của **N+1**, và **DataLoader** xử lý bằng cách gom key.
> - Đổi lại: caching HTTP khó hơn, phải chặn query đắt.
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

Với REST, server quyết định hình dạng response. Màn hình chỉ cần tên tác giả vẫn nhận cả profile (**over-fetching**), màn hình cần bài viết kèm tác giả phải gọi nhiều request (**under-fetching**). Khi có nhiều loại client với nhu cầu khác nhau, server phải thêm endpoint hoặc tham số cho từng nhu cầu. GraphQL đảo lại: server công bố một đồ thị type, client mô tả phần đồ thị nó cần.

| | REST | GraphQL |
|---|---|---|
| Endpoint | Nhiều, theo resource | Thường một |
| Dữ liệu trả về | Server quyết định | Client chọn field |
| Lấy dữ liệu liên quan | Nhiều request hoặc `include` | Một query lồng nhau |
| HTTP cache | Tự nhiên, theo URL | Cần `GET` + persisted query, hoặc cache ở client |
| Lỗi | Status code | Mảng `errors` trong body |
| Versioning | `/v1` hoặc header | Tiến hoá schema, `@deprecated` |
| Hợp với | API công khai, CRUD, file | Nhiều loại client, màn hình ghép nhiều nguồn (BFF) |

Số request từ client giảm, nhưng khối lượng việc phía server không giảm theo: nó chuyển vào bên trong một request.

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

`!` nghĩa là non-null. `input` là type riêng cho tham số. Phân trang kiểu `Connection`/`Edge` là quy ước của Relay, dùng cursor.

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

**Fragment** tái dùng tập field. **Variables** tách dữ liệu khỏi query: không phải nối chuỗi, và cùng một document dùng lại được cho mọi `id`.

Server xử lý một request qua ba bước: **parse** chuỗi thành AST, **validate** AST với schema (field không tồn tại, sai type bị chặn ở đây, chưa resolver nào chạy), rồi **execute**.

## 3. Resolver và N+1

### Execution chạy thế nào

Mỗi field có một **resolver**, là function nhận `(parent, args, context, info)`. Field không khai resolver dùng resolver mặc định: đọc property cùng tên trên `parent`. Server bắt đầu từ field của `Query`, lấy kết quả làm `parent` cho các field con, rồi đi xuống tiếp. Các field ngang cấp của `query` được phép chạy đồng thời. Riêng các field gốc của `mutation` chạy **tuần tự** theo thứ tự viết.

Resolver của một field không biết có bao nhiêu `parent` anh em đang cần cùng loại dữ liệu. Giả sử schema có thêm `Query.posts` và `User.company` (viết gọn, bỏ `edges`/`node`):

```graphql
query { posts(first: 3) { title author { name company { name } } } }
```

```text
Query.posts                -> SELECT * FROM post LIMIT 3           (1 query)
  Post.author   x 3 lần    -> SELECT * FROM user WHERE id = ?      (3 query)
  User.company  x 3 lần    -> SELECT * FROM company WHERE id = ?   (3 query)
                                                        tổng: 7
```

Với `first: 100` thành 201 query, mỗi query chịu thêm một round trip tới database. Viết `JOIN` sẵn trong `Query.posts` thì client không hỏi `author` cũng phải trả giá join.

### DataLoader gom key

Ý tưởng: `load(key)` không query ngay mà ghi key vào một batch và trả về promise. Khi mọi resolver của lượt này đã gọi `load`, batch function chạy **một lần** với danh sách key. Bản rút gọn dưới đây giữ đủ ba cơ chế: gom, cache theo key, trả đúng thứ tự.

```ts
// run: dataloader.ts
function createLoader<K, V>(batch: (keys: K[]) => Promise<V[]>) {
  let pending: { key: K; resolve: (v: V) => void; reject: (e: unknown) => void }[] = [];
  const cache = new Map<K, Promise<V>>();
  return (key: K) => {
    const hit = cache.get(key);
    if (hit) return hit; // cùng key trong một request: dùng lại promise
    const promise = new Promise<V>((resolve, reject) => {
      if (pending.length === 0) {
        // chạy sau khi call stack và các promise job hiện tại xong
        Promise.resolve().then(() => process.nextTick(async () => {
          const items = pending;
          pending = [];
          try {
            const values = await batch(items.map((i) => i.key)); // cùng thứ tự với keys
            items.forEach((i, n) => i.resolve(values[n]!));
          } catch (e) {
            items.forEach((i) => i.reject(e));
          }
        }));
      }
      pending.push({ key, resolve, reject });
    });
    cache.set(key, promise);
    return promise;
  };
}

const users = [{ id: 7, name: 'An', companyId: 1 }, { id: 9, name: 'Bình', companyId: 1 }];
const companies = [{ id: 1, name: 'Acme' }];
const posts = [{ authorId: 9 }, { authorId: 7 }, { authorId: 9 }];
const log: string[] = [];

const byId = <T extends { id: number }>(table: string, rows: T[]) =>
  createLoader(async (ids: number[]) => {
    log.push(`${table} IN (${ids.join()})`);
    const found = rows.filter((r) => ids.includes(r.id)); // DB không giữ thứ tự của IN
    const map = new Map(found.map((r) => [r.id, r]));
    return ids.map((id) => map.get(id)!); // xếp lại theo thứ tự keys
  });

const loadUser = byId('user', users);
const loadCompany = byId('company', companies);

const result = await Promise.all(posts.map(async (p) => {
  const author = await loadUser(p.authorId);
  const company = await loadCompany(author.companyId);
  return `${author.name}@${company.name}`;
}));
console.log(result.join()); // Bình@Acme,An@Acme,Bình@Acme
console.log(log.join(' | ')); // user IN (9,7) | company IN (1)
```

Trace từng bước:

| Bước | Việc xảy ra | `pending` | Query đã chạy |
|---|---|---|---|
| 1 | 3 resolver gọi `loadUser(9)`, `(7)`, `(9)` đồng bộ | `[9, 7]` (lần 3 trúng cache) | 0 |
| 2 | Call stack rỗng, promise job xong, batch chạy | `[]` | `user IN (9,7)` |
| 3 | Promise của user resolve, 3 resolver gọi `loadCompany(1)` | `[1]` | 1 |
| 4 | Batch company chạy | `[]` | `company IN (1)` |

6 query con còn 2: cả operation từ 7 query còn 3 (tính cả query lấy `posts`), và số query phụ thuộc **độ sâu** của operation chứ không phụ thuộc số dòng.

Điều kiện để hoạt động đúng:

- Batch function trả mảng **cùng độ dài và cùng thứ tự** với keys. Trả thẳng kết quả `WHERE id IN` thì ở ví dụ trên post của Bình nhận nhầm user An. Key không tìm thấy phải trả `null` hoặc một `Error` tại đúng vị trí.
- Với quan hệ một-nhiều (`User.posts`), batch function group kết quả thành mảng theo từng key.
- `load` phải được gọi trong cùng lượt. Resolver `await` một I/O khác rồi mới `load` sẽ rơi vào batch riêng, N+1 quay lại một phần.
- Tạo loader **mới cho mỗi request**. Loader sống theo app trả dữ liệu cũ, phình memory, và user B có thể nhận dữ liệu đã load bằng quyền của user A.
- Sau mutation trong cùng request, gọi `loader.clear(key)` cho bản ghi vừa sửa.

Trong dự án dùng package `dataloader` (có `maxBatchSize` để tránh `IN` quá dài). Cách phát hiện N+1: bật query log hoặc tracing, đếm số query trên một operation khi tăng `first`.

## 4. Qua HTTP và xử lý lỗi

Request thường là `POST /graphql` với `{ "query", "variables", "operationName" }`. `GET` chỉ dùng cho query, không cho mutation.

Lỗi trong lúc execute không huỷ cả response. Field bị lỗi thành `null`, lỗi được ghi vào `errors` kèm `path`, các field khác vẫn trả về:

```json
{
  "data": { "user": { "name": "An", "salary": null } },
  "errors": [
    { "message": "Not allowed", "path": ["user", "salary"], "extensions": { "code": "FORBIDDEN" } }
  ]
}
```

Client phải đọc cả `data` lẫn `errors`: chỉ xem một trong hai sẽ bỏ sót partial result.

**Nullability quyết định lỗi lan bao xa.** Nếu `salary` khai là `Float!`, server không được đặt `null` vào đó, nên `null` lan lên cha gần nhất cho phép null:

| Schema | `data` nhận được |
|---|---|
| `salary: Float` | `{ "user": { "name": "An", "salary": null } }` |
| `salary: Float!`, `user: User` | `{ "user": null }`, mất luôn `name` |
| `salary: Float!`, `user: User!` | `null`, mất toàn bộ |

Vì vậy field phụ thuộc dịch vụ ngoài hoặc phân quyền nên để nullable.

**Status code** do đặc tả **GraphQL over HTTP** (còn là draft) quy định cho media type `application/graphql-response+json`: response không có `data` (sai cú pháp, sai validation) dùng `4xx`/`5xx`. Có `data` và không có `errors` dùng `200`. Có cả hai thì draft hiện tại đề nghị status `294` chưa đăng ký, client không biết thì coi như `200`. Đây là draft nên server bạn dùng có thể chưa làm theo. Server cũ với `application/json` thường trả `200` cho hầu hết mọi thứ, nên monitoring dựa trên status code sẽ không thấy lỗi: phải đếm mảng `errors` theo `operationName` và `extensions.code`.

Lỗi nghiệp vụ dự kiến (hết hàng) nên mô hình hoá thành type trong schema (union `CreateOrderResult = Order | OutOfStock`), để client bị buộc xử lý từng trường hợp thay vì so chuỗi `message`.

## 5. Bảo mật và hiệu năng

Vì client viết query, client quyết định chi phí. Chuỗi ngắn (viết gọn) `{ posts(first:100) { author { posts(first:100) { author { posts(first:100) { title } } } } } }` yêu cầu tới 100 × 100 × 100 = 1.000.000 node. Rate limit theo số request không chặn được: đây chỉ là một request.

- **Giới hạn độ sâu**: chặn lồng quá N tầng. Đơn giản, nhưng query nông mà `first` rất lớn vẫn lọt.
- **Giới hạn độ phức tạp**: trước khi execute, cộng chi phí từng field, nhân theo `first`, vượt ngưỡng thì từ chối. Đây cũng là đơn vị hợp lý để rate limit.
- Bắt buộc phân trang, chặn `first` quá lớn.
- **Alias và batch**: `a: login(...) b: login(...)` gộp nhiều lần thử mật khẩu vào một request. Giới hạn số alias và số operation trong batch.
- **Persisted/trusted documents**: client gửi hash, production chỉ chạy query đã đăng ký lúc build. Chặn được query tuỳ ý, và cho phép `GET` để CDN cache. Không dùng được khi API mở cho bên thứ ba tự viết query.
- Phân quyền ở tầng service hoặc **từng field**, không chỉ ở `Query` gốc: cùng một `User` có thể đi tới được qua nhiều đường (`Post.author`, `Comment.author`).
- Tắt introspection ở production là giảm bề mặt, không thay cho phân quyền.

## 6. NestJS code-first

Phiên bản áp dụng: `@nestjs/graphql` 14.x, `@nestjs/apollo` 14 (cần Apollo Server 5). Cài: `@nestjs/graphql @nestjs/apollo @apollo/server @as-integrations/express5 graphql`. `graphql` (GraphQL.js) mới nhất là 17, nhưng hãy kiểm tra peer dependency của driver trước khi nâng.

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
  providers: [UsersResolver, UsersService, PostsLoader],
})
export class AppModule {}
```

```ts
import { Injectable, Scope } from '@nestjs/common';
import { Args, Field, ID, ObjectType, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import DataLoader from 'dataloader';

@ObjectType()
export class User {
  @Field(() => ID) id!: string;
  @Field() name!: string;
}

@Injectable({ scope: Scope.REQUEST }) // mỗi request một instance, tức một cache riêng
export class PostsLoader {
  readonly byAuthor: DataLoader<string, Post[]>;
  constructor(users: UsersService) {
    this.byAuthor = new DataLoader(async (ids) => {
      const rows = await users.findPostsByAuthors(ids); // một query WHERE author_id IN (...)
      return ids.map((id) => rows.filter((p) => p.authorId === id));
    });
  }
}

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly users: UsersService, private readonly loaders: PostsLoader) {}

  @Query(() => User, { nullable: true })
  user(@Args('id', { type: () => ID }) id: string) {
    return this.users.findById(id);
  }

  @ResolveField(() => [Post])
  posts(@Parent() user: User) {
    return this.loaders.byAuthor.load(user.id);
  }
}
```

Scope `REQUEST` lan lên: resolver inject loader cũng được tạo lại mỗi request. Muốn tránh chi phí đó thì tạo các loader trong function `context` của `GraphQLModule.forRoot` và lấy ra bằng `@Context()`.

Subscription chạy qua giao thức `graphql-ws`. `@nestjs/graphql` 14 đã bỏ hỗ trợ `subscriptions-transport-ws`, hai giao thức không tương thích trên wire nên client cũ phải đổi theo.

## 7. Tiến hoá schema, phân trang và subscription

GraphQL thường không đánh version: client chỉ nhận field nó hỏi, nên **thêm** type và field không ảnh hưởng ai. Muốn bỏ field:

```graphql
type User {
  fullName: String!
  name: String! @deprecated(reason: "Dùng fullName")
}
```

Theo dõi field còn ai gọi (từ log operation) rồi mới xoá. Đổi nullability là breaking theo chiều dữ liệu:

- **Output**: `String` thành `String!` an toàn (client đã xử lý được cả hai), chiều ngược lại breaking.
- **Input**: `String!` thành `String` an toàn, chiều ngược lại breaking.

Resolver phân trang kiểu connection chỉ cần lấy dư một bản ghi để biết còn trang sau:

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

Bật bằng `subscriptions: { 'graphql-ws': true }` trong `GraphQLModule.forRoot`. Với nhiều instance, mutation chạy ở instance A không tới subscriber đang nối vào instance B, nên thay `PubSub` trong memory bằng bản dùng Redis. Event phát ra lúc client đang mất kết nối sẽ không được phát lại: client nối lại phải query lại trạng thái hiện tại.

## 8. Lỗi thường gặp

❌ Resolver field gọi database riêng cho từng phần tử. ✅ DataLoader.

❌ Loader tạo một lần cho cả app. ✅ Mỗi request một loader.

❌ Dùng `CacheInterceptor` của NestJS cho GraphQL: interceptor chạy riêng cho field resolver nên không hoạt động đúng.

❌ Khai mọi field là `!`: một lỗi nhỏ xoá cả response. ✅ Nullable cho field có thể lỗi.

❌ Expose schema giống hệt bảng database. ✅ Thiết kế schema theo nhu cầu màn hình và nghiệp vụ.

## 9. Câu hỏi phỏng vấn

> [!question]- REST khác GraphQL thế nào
> REST: nhiều endpoint theo resource, server quyết định hình dạng, tận dụng HTTP cache tốt, dễ over/under-fetching. GraphQL: một schema, client chọn field, giảm số request từ client, đổi lại phải lo N+1, chi phí query và cache.

> [!question]- N+1 trong GraphQL xử lý thế nào
> Nguyên nhân: execution gọi resolver riêng cho từng parent. DataLoader gom các key được `load` trong cùng một lượt thành một query `IN (...)`, trả kết quả đúng thứ tự key, loader theo request.

> [!question]- Khi nào không nên dùng GraphQL
> API CRUD đơn giản, chủ yếu upload/download file, cần HTTP cache mạnh ở CDN, hoặc đội chưa sẵn sàng vận hành kiểm soát chi phí query.

## Tham khảo

- [GraphQL Specification September 2025](https://spec.graphql.org/September2025/)
- [GraphQL over HTTP (draft)](https://graphql.github.io/graphql-over-http/draft/)
- [NestJS GraphQL](https://docs.nestjs.com/graphql/quick-start)
- [DataLoader](https://github.com/graphql/dataloader)

---

Bài trước: [OpenAPI](./08-openapi.md) · Bài sau: [gRPC](./10-grpc.md)
