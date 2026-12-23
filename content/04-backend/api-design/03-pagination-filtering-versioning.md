---
title: "Pagination, filtering, sorting và versioning"
status: done
---

# Pagination, filtering, sorting và versioning

> [!summary] Tóm tắt 30 giây
> - Mọi endpoint trả danh sách phải **phân trang**, có `limit` tối đa.
> - **Offset** dễ làm, nhảy trang được, nhưng chậm ở trang sâu và lệch khi dữ liệu thay đổi.
> - **Cursor/keyset** ổn định và nhanh ở mọi độ sâu, không nhảy tới trang N được. Cần sort key **duy nhất**.
> - Filter và sort phải theo **whitelist**.
> - Ưu tiên thay đổi **tương thích ngược**. Chỉ tăng version khi buộc phải phá vỡ.

## Mục lục

- [1. Offset và cursor](#1-offset-và-cursor)
- [2. Demo bằng SQLite](#2-demo-bằng-sqlite)
- [3. Filtering, sorting, sparse fields](#3-filtering-sorting-sparse-fields)
- [4. Versioning](#4-versioning)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Offset và cursor

```http
GET /posts?page=3&limit=20
GET /posts?limit=20&cursor=eyJjIjoxMDAsImlkIjo0Mn0
```

| | Offset (`LIMIT/OFFSET`) | Cursor / keyset |
|---|---|---|
| Câu SQL | `ORDER BY id LIMIT 20 OFFSET 40` | `WHERE (created_at, id) < (?, ?) ORDER BY ... LIMIT 20` |
| Trang sâu | Chậm dần: database vẫn phải duyệt qua các dòng bị bỏ | Gần như không đổi nếu có index đúng |
| Dữ liệu chèn/xoá giữa hai trang | Lặp hoặc sót dòng | Không lệch vì mốc là giá trị |
| Nhảy tới trang N | Được | Không |
| Tổng số trang | Thường kèm `COUNT(*)` (tốn) | Thường bỏ, chỉ trả `hasMore` |
| Hợp với | Trang quản trị, dữ liệu nhỏ | Feed, infinite scroll, API công khai, export |

Response nên có hình dạng ổn định:

```json
{
  "data": [{ "id": 42 }],
  "page": { "nextCursor": "eyJjIjoxMDAsImlkIjo0Mn0", "hasMore": true }
}
```

Hoặc dùng header `Link` (RFC 8288): `Link: </posts?cursor=abc>; rel="next"`.

**Cursor là chuỗi opaque**: client chỉ gửi lại, không tự suy diễn. Thường là base64url của sort key. Base64 không phải mã hoá: đừng đặt dữ liệu nhạy cảm, và vẫn phải validate khi decode. Muốn chống sửa thì ký HMAC.

## 2. Demo bằng SQLite

```ts
// run: keyset.ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE posts (id INTEGER PRIMARY KEY, created_at INTEGER)');
db.exec('CREATE INDEX idx_posts ON posts (created_at DESC, id DESC)');
const insert = db.prepare('INSERT INTO posts (id, created_at) VALUES (?, ?)');
// cố ý để created_at trùng nhau
for (let id = 1; id <= 6; id++) insert.run(id, Math.ceil(id / 2));

type Cursor = { c: number; id: number };
const encode = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url');
const decode = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString()) as Cursor;

function page(limit: number, cursor?: string) {
  const after = cursor ? decode(cursor) : { c: Number.MAX_SAFE_INTEGER, id: 0 };
  const rows = db
    .prepare(
      `SELECT id, created_at FROM posts
       WHERE (created_at, id) < (?, ?)
       ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(after.c, after.id, limit + 1) as { id: number; created_at: number }[]; // lấy dư 1 dòng
  const hasMore = rows.length > limit;
  const data = rows.slice(0, limit);
  const last = data.at(-1);
  return { ids: data.map((r) => r.id), next: hasMore && last ? encode({ c: last.created_at, id: last.id }) : undefined };
}

const p1 = page(3);
console.log(p1.ids.join(',')); // 6,5,4
insert.run(7, 99); // có bài mới chen vào đầu
console.log(page(3, p1.next).ids.join(',')); // 3,2,1
const offset = db.prepare('SELECT id FROM posts ORDER BY created_at DESC, id DESC LIMIT 3 OFFSET 3').all();
console.log(offset.map((r) => r.id).join(',')); // 4,3,2
```

Offset trả lại bài `4` đã thấy ở trang 1. Keyset thì không.

> [!warning] Sort key phải duy nhất
> Nếu chỉ `WHERE created_at < ?`, các dòng cùng `created_at` nằm ở ranh giới trang sẽ bị bỏ sót. Luôn thêm `id` làm tie-breaker.

## 3. Filtering, sorting, sparse fields

```http
GET /products?category=book&price[gte]=10&price[lte]=50&sort=-createdAt,name&fields=id,name
```

Không có chuẩn chung. Vài quy ước hay gặp:

| Nhu cầu | Cú pháp |
|---|---|
| Bằng | `?status=paid` |
| Nhiều giá trị | `?status=paid,shipped` hoặc `?status=paid&status=shipped` |
| Khoảng | `?createdAfter=2026-01-01` hoặc `?price[gte]=10` |
| Sort | `?sort=-createdAt,name` (`-` là giảm dần) |
| Tìm text | `?q=laptop` |
| Chọn field | `?fields=id,name` |
| Kèm quan hệ | `?include=author` |

Bộ lọc quá phức tạp thì dùng [`QUERY`](./01-http.md#3-query-method).

> [!note] Express 5 đổi cách parse query
> Express 5 (mặc định của NestJS từ bản 11) dùng parser `simple`: `price[gte]=10` thành key chuỗi `"price[gte]"`, không thành object lồng. Muốn như cũ: `app.set('query parser', 'extended')`.

```ts
// run: parse-query.ts
const SORTABLE = new Set(['createdAt', 'name']);

function parseListQuery(qs: string) {
  const p = new URLSearchParams(qs);
  const limit = Math.min(Math.max(Number(p.get('limit')) || 20, 1), 100);
  const sort = (p.get('sort') ?? '-createdAt').split(',').map((raw) => {
    const desc = raw.startsWith('-');
    const field = desc ? raw.slice(1) : raw;
    if (!SORTABLE.has(field)) throw new Error(`Cannot sort by ${field}`);
    return { field, dir: desc ? 'DESC' : 'ASC' };
  });
  return { limit, sort, status: p.get('status')?.split(',') ?? [] };
}

console.log(JSON.stringify(parseListQuery('limit=999&sort=name&status=a,b')));
// {"limit":100,"sort":[{"field":"name","dir":"ASC"}],"status":["a","b"]}
try {
  parseListQuery('sort=passwordHash');
} catch (e) {
  console.log((e as Error).message); // Cannot sort by passwordHash
}
```

Phiên bản NestJS với Zod:

```ts
import { z } from 'zod';

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional(),
  status: z.enum(['pending', 'paid', 'cancelled']).optional(),
  sort: z.enum(['createdAt', '-createdAt']).default('-createdAt'),
});

@Get()
list(@Query({ schema: listQuerySchema }) query: z.infer<typeof listQuerySchema>) {
  return this.orders.list(query);
}
```

## 4. Versioning

Phá vỡ tương thích (breaking change) và không phá vỡ:

| Thường an toàn | Breaking |
|---|---|
| Thêm endpoint | Xoá, đổi tên field |
| Thêm field **tuỳ chọn** vào request | Thêm field bắt buộc vào request |
| Thêm field vào response | Đổi kiểu dữ liệu, đổi ý nghĩa |
| | Đổi status code, format lỗi |
| | Siết validation, đổi mặc định (sort, limit) |

Thêm giá trị enum vào response chỉ an toàn khi hợp đồng đã yêu cầu client chịu được giá trị lạ.

| Cách đánh version | Ví dụ | Ưu | Nhược |
|---|---|---|---|
| URI | `/v1/users` | Dễ thấy, dễ route và cache | "Resource" bị nhân đôi URL |
| Header riêng | `Api-Version: 2026-12-01` | URL sạch | Khó thử bằng browser, cache cần `Vary` |
| Media type | `Accept: application/vnd.acme.v2+json` | Đúng content negotiation | Phức tạp |
| Query | `?version=2` | Đơn giản | Dễ quên, dễ lẫn với filter |

```ts
// main.ts
import { VersioningType } from '@nestjs/common';
app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

// users.controller.ts
@Controller({ path: 'users', version: '2' })
export class UsersV2Controller {} // GET /v2/users
```

NestJS còn hỗ trợ `HEADER`, `MEDIA_TYPE`, `CUSTOM` và `VERSION_NEUTRAL`.

### Khai tử version cũ

```http
HTTP/1.1 200 OK
Deprecation: @1798761600
Sunset: Thu, 01 Jul 2027 00:00:00 GMT
Link: <https://api.example.com/docs/migrate-v2>; rel="deprecation"
```

- `Deprecation` ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)): thời điểm bị deprecate, dạng `@` + Unix timestamp.
- `Sunset` (RFC 8594): thời điểm ngừng phục vụ, dạng HTTP-date, không được sớm hơn `Deprecation`.

Đo ai còn gọi version cũ (theo API key) và báo trước khi tắt.

## 5. Lỗi thường gặp

❌ `?limit=1000000` được chấp nhận. ✅ Kẹp `limit` tối đa.

❌ Ghép tên cột vào SQL: `ORDER BY ${req.query.sort}` (SQL injection, placeholder không dùng được cho tên cột). ✅ Map qua whitelist.

❌ `COUNT(*)` cho mọi trang trên bảng lớn. ✅ Bỏ tổng, trả `hasMore`, hoặc ước lượng.

❌ Trả mảng trần `[...]`, sau này muốn thêm metadata là breaking. ✅ Trả object `{ "data": [] }`.

❌ Đổi nghĩa field trong cùng version. ✅ Thêm field mới, deprecate field cũ.

## 6. Câu hỏi phỏng vấn

> [!question]- Vì sao OFFSET lớn thì chậm
> Database phải tạo ra và bỏ đi `OFFSET` dòng trước khi trả kết quả, kể cả khi có index. Keyset nhảy thẳng tới vị trí bằng index nên chỉ đọc `limit` dòng. Chi tiết index thuộc phần database.

> [!question]- Thiết kế phân trang cho feed có bài mới liên tục
> Cursor theo `(createdAt, id)` giảm dần, index cùng thứ tự, lấy `limit + 1` để biết còn trang không. Bài mới lấy bằng một request "newer than" riêng.

> [!question]- Cần nhảy trang và dữ liệu rất lớn thì sao
> Hỏi lại nhu cầu thật: thường người dùng cần lọc và tìm kiếm chứ không cần trang 5000. Nếu vẫn cần: giới hạn độ sâu, dùng search engine, hoặc offset trên index nhỏ rồi join lại.

> [!question]- Khi nào tạo v2
> Khi không thể thay đổi theo kiểu cộng thêm. Version càng nhiều càng tốn công duy trì, nên có chính sách thời gian hỗ trợ và đường migrate.

## Tham khảo

- [RFC 8288: Web Linking](https://www.rfc-editor.org/rfc/rfc8288)
- [RFC 9745: Deprecation header](https://www.rfc-editor.org/rfc/rfc9745), [RFC 8594: Sunset header](https://www.rfc-editor.org/rfc/rfc8594)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
- [Use The Index, Luke: paging through results](https://use-the-index-luke.com/sql/partial-results/fetch-next-page)

---

Bài trước: [REST](./02-rest.md) · Bài sau: [Error format và idempotency](./04-errors-idempotency.md)
