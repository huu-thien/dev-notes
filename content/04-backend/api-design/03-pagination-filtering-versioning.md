---
title: "Pagination, filtering, sorting và versioning"
status: done
---

# Pagination, filtering, sorting và versioning

> [!summary] Tóm tắt
> - Mọi endpoint trả danh sách phải **pagination**, có `limit` tối đa.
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

Không pagination thì một bảng 1 triệu dòng thành một response hàng trăm MB: database đọc hết, app giữ hết trong memory để serialize, client parse hết. Có hai cách cắt trang, khác nhau ở **mốc** để bắt đầu trang sau: offset dùng **vị trí** (bỏ 40 dòng đầu), keyset dùng **giá trị** (lấy các dòng đứng sau dòng cuối đã thấy).

| | Offset (`LIMIT/OFFSET`) | Cursor / keyset |
|---|---|---|
| Câu SQL | `ORDER BY id LIMIT 20 OFFSET 40` | `WHERE (created_at, id) < (?, ?) ORDER BY ... LIMIT 20` |
| Trang sâu | Chậm dần: database vẫn phải duyệt qua các dòng bị bỏ | Gần như không đổi nếu có index đúng |
| Dữ liệu chèn/xoá giữa hai trang | Lặp hoặc sót dòng | Không lặp, không sót dòng cũ vì mốc là giá trị |
| Nhảy tới trang N | Được | Không |
| Tổng số trang | Thường kèm `COUNT(*)` (tốn) | Thường bỏ, chỉ trả `hasMore` |
| Hợp với | Trang quản trị, dữ liệu nhỏ | Feed, infinite scroll, API công khai, export |

### Trace: dữ liệu thay đổi giữa hai trang

Bảng `posts` sắp theo `(created_at DESC, id DESC)`, mỗi trang 3 dòng:

```text
id          6  5  4  3  2  1
created_at  3  3  2  2  1  1
```

| Bước | Offset | Keyset |
|---|---|---|
| Trang 1 | `OFFSET 0` → 6, 5, 4 | → 6, 5, 4; mốc = `(2, 4)` |
| Có bài mới `id=7` chen vào đầu | thứ tự: 7 6 5 4 3 2 1 | |
| Trang 2 | `OFFSET 3` → **4**, 3, 2 (4 bị lặp) | `< (2, 4)` → 3, 2, 1 |

Xoá thì ngược lại: nếu bài 6 bị xoá sau trang 1, thứ tự là 5 4 3 2 1, `OFFSET 3` trả 2, 1 và bài **3 không bao giờ xuất hiện**. Lỗi sót này nguy hiểm khi job export hoặc sync đi qua toàn bộ bảng bằng offset, đặc biệt khi chính job đó sửa dữ liệu làm dòng rời khỏi filter.

Keyset không cho "ảnh chụp" nhất quán: dòng bị sửa sort key giữa chừng (ví dụ sort theo `updated_at`) có thể nhảy vị trí và bị thấy hai lần. Sort key nên bất biến.

### Vì sao offset sâu chậm

Index B-tree lưu key theo thứ tự nhưng không lưu "dòng này là thứ mấy". Để làm `OFFSET 900000 LIMIT 20`, database đi từ đầu index, đếm và bỏ 900.000 entry rồi mới lấy 20. Với điều kiện `(created_at, id) < (?, ?)`, nó đi từ root xuống lá tới đúng mốc (vài lần đọc page) rồi quét 20 entry kế tiếp. Chi phí: offset là O(offset + limit), keyset là O(log n + limit).

Đo trên SQLite 3.54.1 (đi kèm `node:sqlite` của Node 26.15.1), bảng 1.000.000 dòng trong memory, index `(created_at DESC, id DESC)`:

| Query | `EXPLAIN QUERY PLAN` | Thời gian |
|---|---|---|
| `... LIMIT 20 OFFSET 900000` | `SCAN posts USING INDEX idx_posts` | ~30 ms |
| `... WHERE (created_at, id) < (50000, 100000) ... LIMIT 20` | `SEARCH posts USING INDEX idx_posts (created_at<?)` | ~0,02 ms |

`SCAN` là đi qua index từ đầu, `SEARCH` là nhảy tới một khoảng. Con số tuyệt đối phụ thuộc máy; khi bảng nằm trên đĩa và không vừa cache, chênh lệch còn lớn hơn. Kiểm trên database thật bằng `EXPLAIN` của chính nó: planner của mỗi hệ xử lý row value `(a, b) < (x, y)` khác nhau, có hệ không dùng được cả hai cột làm điểm bắt đầu.

### Hình dạng response và cursor

Response nên có hình dạng ổn định:

```json
{
  "data": [{ "id": 42 }],
  "page": { "nextCursor": "eyJjIjoxMDAsImlkIjo0Mn0", "hasMore": true }
}
```

Hoặc dùng header `Link` (RFC 8288): `Link: </posts?cursor=abc>; rel="next"`.

**Cursor là chuỗi opaque**: client chỉ gửi lại, không tự suy diễn. Thường là base64url của sort key: chuỗi trên decode ra `{"c":100,"id":42}`. Base64 không phải mã hoá: đừng đặt dữ liệu nhạy cảm, và vẫn phải validate khi decode. Muốn chống sửa thì ký HMAC. Nhờ opaque, server đổi được cấu trúc bên trong cursor mà không phá client. Cursor chỉ có nghĩa với đúng bộ filter và sort đã sinh ra nó, nên hãy nhét chúng (hoặc hash của chúng) vào cursor và trả `400` khi không khớp.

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

Offset trả lại bài `4` đã thấy ở trang 1. Keyset thì không. Mẹo `limit + 1`: xin dư một dòng, có dòng thứ tư nghĩa là còn trang sau, không tốn thêm câu `COUNT`.

> [!warning] Sort key phải duy nhất
> Nếu chỉ `WHERE created_at < ?`, các dòng cùng `created_at` nằm ở ranh giới trang sẽ bị bỏ sót. Luôn thêm `id` làm tie-breaker.

Ví dụ với dữ liệu trên: trang 1 là 6, 5, 4, dòng cuối `id=4` có `created_at=2`. Câu `WHERE created_at < 2` nhảy thẳng tới `id=2`, và `id=3` (cũng `created_at=2`) không xuất hiện ở trang nào.

`(created_at, id) < (c, i)` tương đương `created_at < c OR (created_at = c AND id < i)`. Khi các cột sort **khác chiều** (`created_at DESC, id ASC`) thì không viết được bằng một row value, phải dùng dạng `OR`, và index phải khai đúng chiều từng cột.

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

Filter quá phức tạp thì dùng [`QUERY`](./01-http.md#3-query-method).

Whitelist còn là chuyện performance, không chỉ bảo mật: mỗi tổ hợp filter + sort được phép cần một index phục vụ được. `WHERE status = ? ORDER BY created_at DESC, id DESC` cần index `(status, created_at, id)`. Cho sort tự do theo mọi cột nghĩa là một client có thể ép database sort cả triệu dòng ở mỗi request.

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

Trong câu SQL, **giá trị** đi qua placeholder (`status = ?`), còn **tên cột và chiều sort** không dùng placeholder được nên phải lấy từ bảng ánh xạ cố định (`createdAt` → `created_at`), không bao giờ từ chuỗi client gửi.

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

`z.coerce` cần thiết vì mọi giá trị trong query string đều là chuỗi.

## 4. Versioning

Versioning tồn tại vì bạn không điều khiển được thời điểm client nâng cấp: app mobile cũ còn chạy nhiều tháng. Phá vỡ tương thích (breaking change) và không phá vỡ:

| Thường an toàn | Breaking |
|---|---|
| Thêm endpoint | Xoá, đổi tên field |
| Thêm field **tuỳ chọn** vào request | Thêm field bắt buộc vào request |
| Thêm field vào response | Đổi kiểu dữ liệu, đổi ý nghĩa |
| | Đổi status code, format lỗi |
| | Siết validation, đổi mặc định (sort, limit) |

Thêm giá trị enum vào response chỉ an toàn khi hợp đồng đã yêu cầu client chịu được giá trị lạ.

Thường tránh được v2 bằng **expand rồi contract**. Muốn đổi `name` thành `fullName`: trả cả hai field và nhận cả hai ở request, chuyển dần client, đo tới khi không còn ai dùng `name`, rồi mới bỏ.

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

Giữ logic nghiệp vụ chung, chỉ tách controller và phần map representation theo version. Copy cả service cho v2 thì mỗi bug phải sửa hai nơi.

### Khai tử version cũ

```http
HTTP/1.1 200 OK
Deprecation: @1798761600
Sunset: Thu, 01 Jul 2027 00:00:00 GMT
Link: <https://api.example.com/docs/migrate-v2>; rel="deprecation"
```

- `Deprecation` ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)): thời điểm bị deprecate, dạng `@` + Unix timestamp (`1798761600` là 2027-01-01 00:00:00 UTC).
- `Sunset` (RFC 8594): thời điểm ngừng phục vụ, dạng HTTP-date, không được sớm hơn `Deprecation`.

Đo ai còn gọi version cũ (theo API key) và báo trước khi tắt. Header chỉ có tác dụng với client chịu đọc nó, nên vẫn cần liên hệ trực tiếp.

## 5. Lỗi thường gặp

❌ `?limit=1000000` được chấp nhận. ✅ Kẹp `limit` tối đa.

❌ Ghép tên cột vào SQL: `ORDER BY ${req.query.sort}` (SQL injection, placeholder không dùng được cho tên cột). ✅ Map qua whitelist.

❌ `COUNT(*)` cho mọi trang trên bảng lớn: database phải đếm mọi dòng khớp filter, đắt hơn chính câu lấy trang. ✅ Bỏ tổng, trả `hasMore`, hoặc ước lượng.

❌ Trả array trần `[...]`, sau này muốn thêm metadata là breaking. ✅ Trả object `{ "data": [] }`.

❌ Đổi nghĩa field trong cùng version. ✅ Thêm field mới, deprecate field cũ.

## 6. Câu hỏi phỏng vấn

> [!question]- Vì sao OFFSET lớn thì chậm
> Database phải tạo ra và bỏ đi `OFFSET` dòng trước khi trả kết quả, kể cả khi có index. Keyset nhảy thẳng tới vị trí bằng index nên chỉ đọc `limit` dòng. Chi tiết index thuộc phần database.

> [!question]- Thiết kế pagination cho feed có bài mới liên tục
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
