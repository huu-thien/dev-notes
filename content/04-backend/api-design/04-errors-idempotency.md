---
title: "Error format (Problem Details) và idempotency"
status: done
---

# Error format (Problem Details) và idempotency

> [!summary] Tóm tắt
> - Dùng **một** format lỗi cho cả API. Chuẩn có sẵn: **Problem Details**, [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), `application/problem+json`.
> - Không trả stack trace, câu SQL, chi tiết nội bộ cho client.
> - **Idempotency key** biến `POST` thành retry được: cùng key thì chỉ thực hiện một lần và trả lại đúng response cũ.
> - Header `Idempotency-Key` vẫn là **IETF draft** (bản -09, tháng 11/2026), chưa là RFC, nhưng được dùng rộng rãi.

## Mục lục

- [1. Problem Details](#1-problem-details)
- [2. Exception filter trong NestJS](#2-exception-filter-trong-nestjs)
- [3. Idempotency là gì](#3-idempotency-là-gì)
- [4. Idempotency key](#4-idempotency-key)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Problem Details

Status code chỉ nói được loại lỗi ở mức HTTP. `422` không cho client biết đó là "không đủ số dư" hay "tài khoản bị khoá". Nếu mỗi endpoint tự chế một kiểu JSON, client phải viết một bộ xử lý lỗi cho từng endpoint. Problem Details là khuôn chung:

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://api.example.com/problems/insufficient-funds",
  "title": "Insufficient funds",
  "status": 422,
  "detail": "Balance is 30, but the transfer needs 50.",
  "instance": "/transfers/t_9",
  "balance": 30,
  "requestId": "req_7f3a"
}
```

| Member | Ý nghĩa |
|---|---|
| `type` | URI định danh **loại** lỗi. Client dựa vào đây để xử lý. Mặc định `about:blank` |
| `title` | Tóm tắt ngắn, ổn định cho một `type` |
| `status` | Trùng với HTTP status (chỉ để tham khảo) |
| `detail` | Giải thích cho **lần này**, dành cho người đọc, client không nên parse |
| `instance` | URI định danh lần xảy ra |
| extension | Field riêng: `errors`, `balance`, `requestId`... |

Phía client rẽ nhánh theo `type` và đọc số liệu từ extension, không cắt chuỗi `detail`:

```ts
if (problem.type.endsWith('/insufficient-funds')) showTopUp(problem.balance);
```

RFC 9457 thay thế RFC 7807. Lỗi validation nhiều field:

```json
{
  "type": "https://api.example.com/problems/validation",
  "title": "Validation failed",
  "status": 400,
  "errors": [
    { "pointer": "/items/0/qty", "detail": "must be a positive integer" }
  ]
}
```

`pointer` là JSON Pointer (RFC 6901) trỏ vào đúng vị trí trong request body, frontend dùng nó để tô đỏ đúng ô nhập.

## 2. Exception filter trong NestJS

NestJS mặc định trả `{ "statusCode", "message", "error" }`. Đổi sang Problem Details bằng một filter toàn cục. Luồng là: handler hoặc pipe throw, exception đi ngược lên, filter `@Catch()` bắt được và là nơi **duy nhất** quyết định byte nào ra ngoài.

```ts
// problem.filter.ts
import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    // lỗi của body-parser (vd. body quá lớn) không phải HttpException nhưng có `status`
    const raw = error instanceof HttpException
      ? error.getStatus()
      : (error as { status?: unknown })?.status;
    const status = typeof raw === 'number' && raw >= 400 && raw < 600 ? raw : 500;

    if (status >= 500) this.logger.error(error); // log đầy đủ ở server

    const body = error instanceof HttpException ? error.getResponse() : undefined;
    res
      .status(status)
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: 'about:blank',
          title: STATUS_CODES[status], // với about:blank, title là tên của status
          status,
          // 5xx không bao giờ lộ message gốc
          detail: status < 500 ? (typeof body === 'string' ? body : (body as { message?: unknown })?.message) : undefined,
          instance: req.originalUrl,
        }),
      );
  }
}
```

```ts
// app.module.ts
providers: [{ provide: APP_FILTER, useClass: ProblemFilter }];
```

`instance: req.originalUrl` chép cả query string. Nếu query có thể chứa dữ liệu nhạy cảm, chỉ lấy `req.path`.

Lỗi từ tầng domain (`InsufficientFunds`) nên là class riêng, filter mới đổi sang HTTP. Service không nên biết status code. Xem [Layered architecture](../general/02-mvc-layered-architecture.md).

## 3. Idempotency là gì

Một thao tác idempotent khi làm nhiều lần cho cùng tác dụng như làm một lần. Vấn đề xuất hiện vì **mạng không cho biết** server đã làm hay chưa:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: POST /payments 100k
    S->>S: trừ tiền thành công
    S--xC: response bị mất
    Note over C: timeout, không biết đã trừ chưa
    C->>S: POST /payments 100k (thử lại)
    Note over S: không có idempotency thì trừ lần hai
```

Từ phía client, ba tình huống sau giống hệt nhau (đều là timeout): request chưa tới server; server đang xử lý; server xử lý xong nhưng response bị mất. Không retry thì có thể mất đơn, retry thì có thể trừ tiền hai lần. Chỉ server mới phân biệt được, nên request phải mang theo thứ giúp server nhận ra "đây là lần thử lại".

Cách đạt idempotency:

| Cách | Ví dụ |
|---|---|
| Ngữ nghĩa sẵn có | `PUT`, `DELETE`, `SET status = 'paid'` (không phải `balance = balance - 100`) |
| ID do client sinh | `PUT /orders/{uuid}` |
| Unique constraint nghiệp vụ | `UNIQUE (order_id)` trên bảng payment |
| Điều kiện phiên bản | `If-Match`, xem [Caching và ETag](./05-caching-etag.md) |
| **Idempotency key** | Header đi kèm `POST`/`PATCH` |

## 4. Idempotency key

```http
POST /payments HTTP/1.1
Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"
Content-Type: application/json

{"amount":100000}
```

Draft IETF định nghĩa giá trị là Structured Field String (có dấu ngoặc kép). Nhiều API hiện hành (Stripe) nhận chuỗi trần: ghi rõ trong tài liệu API của bạn.

Server phải xử lý đủ các tình huống:

| Tình huống | Draft khuyến nghị |
|---|---|
| Thiếu key ở endpoint bắt buộc | `400` |
| Key đã dùng với **payload khác** | `422` |
| Request đầu vẫn **đang chạy** | `409` |
| Key đã xong | Trả lại response đã lưu |

### Race condition: kiểm tra rồi mới làm

Cách viết đầu tiên mà ai cũng nghĩ tới là `SELECT` xem key có chưa, chưa thì trừ tiền rồi `INSERT`. Với hai request gần như đồng thời (double click, hoặc retry khi request đầu còn chạy):

| Thời điểm | Request A | Request B |
|---|---|---|
| t0 | `SELECT key` → không có | |
| t1 | | `SELECT key` → không có (A chưa ghi gì) |
| t2 | gọi cổng thanh toán... | gọi cổng thanh toán... |
| t3 | trừ 100k, `INSERT key` | |
| t4 | | trừ 100k, `INSERT key` lỗi trùng, **nhưng tiền đã trừ** |

Khoảng giữa "kiểm tra" và "ghi" là cửa sổ cho request khác chen vào. Cách sửa là gộp hai việc thành **một thao tác atomic**: `INSERT` trước để chiếm key, `PRIMARY KEY` đảm bảo chỉ một request thắng. Kẻ thua biết ngay mình thua **trước** khi làm side effect nào.

Bản hiện thực với SQLite, chạy cả cách sai và cách đúng:

```ts
// run: idempotency.ts
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE idem (
  key TEXT PRIMARY KEY, hash TEXT NOT NULL, status INTEGER, body TEXT
)`);
let charged = 0;
const charge = async (amount: number) => { await sleep(20); charged += amount; }; // gọi cổng thanh toán

// ❌ check-then-act
async function naive(key: string, amount: number) {
  if (db.prepare('SELECT 1 FROM idem WHERE key = ?').get(key)) return 'duplicate';
  await charge(amount); // request thứ hai SELECT đúng lúc này, chưa thấy gì
  db.prepare('INSERT OR IGNORE INTO idem (key, hash) VALUES (?, ?)').run(key, '-');
  return 'charged';
}

// ✅ chiếm key trước bằng PRIMARY KEY
async function handle(key: string, payload: { amount: number }) {
  const hash = createHash('sha256').update(JSON.stringify([payload.amount])).digest('hex');
  const claim = db.prepare('INSERT OR IGNORE INTO idem (key, hash) VALUES (?, ?)').run(key, hash);

  if (claim.changes === 0) {
    const row = db.prepare('SELECT * FROM idem WHERE key = ?').get(key) as
      { hash: string; status: number | null; body: string };
    if (row.hash !== hash) return '422 key reused';
    if (row.status === null) return '409 in progress';
    return `${row.status} ${row.body} (replayed)`;
  }

  await charge(payload.amount);
  const body = JSON.stringify({ id: 'pay_1' });
  db.prepare('UPDATE idem SET status = 201, body = ? WHERE key = ?').run(body, key);
  return `201 ${body}`;
}

await Promise.all([naive('n1', 100), naive('n1', 100)]);
console.log(charged); // 200

charged = 0;
const [a, b] = await Promise.all([handle('k1', { amount: 100 }), handle('k1', { amount: 100 })]);
console.log(a); // 201 {"id":"pay_1"}
console.log(b); // 409 in progress
console.log(await handle('k1', { amount: 100 })); // 201 {"id":"pay_1"} (replayed)
console.log(await handle('k1', { amount: 999 })); // 422 key reused
console.log(charged); // 100
```

State của một key đi qua: không tồn tại → đang chạy (`status IS NULL`) → xong (có `status`, `body`).

**Hash của payload** phải tính trên dạng chuẩn hoá. `JSON.stringify` giữ thứ tự khai báo key, nên `{"a":1,"b":2}` và `{"b":2,"a":1}` ra hai hash khác nhau và client hợp lệ nhận `422`. Hãy chọn đúng các field có ý nghĩa theo thứ tự cố định (như demo), hoặc sort key trước khi hash.

### Khi process chết giữa chừng

Demo cố ý không xoá key khi `charge` throw, vì một exception không cho biết tiền đã trừ hay chưa (timeout từ cổng thanh toán là ví dụ). Và nếu process bị kill giữa `charge` và `UPDATE`, không code nào chạy tiếp: key kẹt ở "đang chạy", mọi retry nhận `409` mãi.

**Trường hợp side effect nằm trong cùng database** (ví dụ chuyển tiền giữa hai tài khoản nội bộ): đặt `INSERT` key, thay đổi nghiệp vụ và lưu response trong **một transaction**. Chết giữa chừng thì tất cả rollback, key biến mất, retry chạy lại từ đầu an toàn. Lưu ý hành vi khi đồng thời: với PostgreSQL, `INSERT ... ON CONFLICT DO NOTHING` của B đụng key mà A chèn nhưng **chưa commit** thì B **chờ** A kết thúc, chứ không nhận ngay "đang chạy". A commit thì B không chèn gì và đọc được response; A rollback thì B chèn được và thực hiện. Muốn B trả `409` ngay phải đặt `lock_timeout` hoặc commit bản ghi claim ở transaction riêng.

**Trường hợp gọi dịch vụ ngoài**: không transaction nào bao được hai hệ thống. Cần:

1. Commit claim trước, kèm `locked_until` (lease).
2. Gọi dịch vụ ngoài và **truyền tiếp một idempotency key** ổn định cho họ.
3. Lưu kết quả.
4. Retry gặp key "đang chạy" đã hết lease: chiếm lại bằng `UPDATE idem SET locked_until = ? WHERE key = ? AND status IS NULL AND locked_until < ?` (chỉ một request cập nhật được 1 dòng), rồi gọi lại với **cùng key hạ nguồn**, hoặc hỏi bên kia state của transaction. Không có hai khả năng này thì phải đối soát, không được chạy lại mù.

### Lưu response nào

Kết quả xác định (`201`, hoặc lỗi nghiệp vụ như "không đủ số dư") nên được lưu và trả lại y nguyên. Lỗi trước khi thao tác bắt đầu (thiếu field, chưa đăng nhập) thì không lưu, để client sửa rồi gửi lại. Với `5xx` phải chọn rõ: Stripe API v1 lưu cả `500` và trả lại cho các lần retry cùng key; nhiều hệ thống khác bỏ claim khi **chắc chắn** chưa có side effect.

Lưu ý production:

- Key theo phạm vi **từng user/tenant** (primary key `(user_id, key)`), nếu không user này đoán được key sẽ đọc được response của user kia. Đặt TTL (thường 24 giờ trở lên); hết TTL thì cùng key được coi là request mới.
- Nhiều instance thì lưu ở database hoặc Redis (`SET key value NX EX 86400` là claim atomic), không lưu trong memory.
- Trong NestJS, đặt logic này ở **interceptor** gắn cho endpoint cần thiết.

```ts
@Post('payments')
@UseInterceptors(IdempotencyInterceptor) // tự viết theo logic trên
pay(@Body({ schema: paymentSchema }) dto: PaymentDto) {
  return this.payments.charge(dto);
}
```

## 5. Lỗi thường gặp

❌ `res.status(500).json({ error: err.stack })`. ✅ Log chi tiết ở server, trả `requestId` cho client.

❌ Mỗi endpoint một format lỗi. ✅ Một filter toàn cục.

❌ Client so khớp chuỗi `message`. ✅ So `type` hoặc mã lỗi ổn định.

❌ Kiểm tra key bằng `SELECT` rồi `INSERT`: hai request song song cùng lọt. ✅ Unique constraint hoặc `SET NX`.

❌ Client sinh key **mới** cho mỗi lần retry. ✅ Sinh một key cho một **ý định** của người dùng, retry dùng lại.

## 6. Câu hỏi phỏng vấn

> [!question]- Làm sao chống thanh toán hai lần khi user bấm nút hai lần
> Disable nút chỉ giảm tần suất. Phía server: idempotency key hoặc unique constraint theo đơn hàng, chiếm key atomic, trả lại response cũ cho lần sau.

> [!question]- Exactly-once có đạt được không
> Qua mạng thì không đảm bảo được exactly-once delivery. Thực tế là **at-least-once + xử lý idempotent** để có hiệu ứng giống exactly-once.

> [!question]- Bạn xử lý lỗi trong backend thế nào
> Phân loại lỗi vận hành (input sai, timeout, không tìm thấy) và lỗi lập trình (bug). Lỗi vận hành đổi thành status và Problem Details ở một chỗ. Bug trả `500`, log kèm stack và request id, cảnh báo. State của process không còn tin được thì để nó tắt và được khởi động lại.

## Tham khảo

- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457)
- [Draft: The Idempotency-Key HTTP Header Field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)
- [Stripe: Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- [PostgreSQL: INSERT ... ON CONFLICT](https://www.postgresql.org/docs/current/sql-insert.html)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)

---

Bài trước: [Pagination và versioning](./03-pagination-filtering-versioning.md) · Bài sau: [HTTP caching và ETag](./05-caching-etag.md)
