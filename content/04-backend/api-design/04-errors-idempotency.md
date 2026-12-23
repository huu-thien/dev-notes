---
title: "Error format (Problem Details) và idempotency"
status: done
---

# Error format (Problem Details) và idempotency

> [!summary] Tóm tắt 30 giây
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

## 2. Exception filter trong NestJS

NestJS mặc định trả `{ "statusCode", "message", "error" }`. Đổi sang Problem Details bằng một filter toàn cục:

```ts
// problem.filter.ts
import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;

    if (status >= 500) this.logger.error(error); // log đầy đủ ở server

    const body = error instanceof HttpException ? error.getResponse() : undefined;
    res
      .status(status)
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: 'about:blank',
          title: error instanceof HttpException ? error.name : 'Internal Server Error',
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

Lỗi từ tầng domain (`InsufficientFunds`) nên là class riêng, filter mới đổi sang HTTP. Service không nên biết status code. Xem [Layered architecture](../general/02-mvc-layered-architecture.md).

## 3. Idempotency là gì

Một thao tác idempotent khi làm nhiều lần cho cùng kết quả như làm một lần. Vấn đề xuất hiện vì **mạng không cho biết** server đã làm hay chưa:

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

Bản hiện thực với SQLite. Điểm mấu chốt: **chiếm key bằng unique constraint trước**, không "SELECT rồi mới INSERT".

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

async function handle(key: string, payload: { amount: number }) {
  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const claim = db.prepare('INSERT OR IGNORE INTO idem (key, hash) VALUES (?, ?)').run(key, hash);

  if (claim.changes === 0) {
    const row = db.prepare('SELECT * FROM idem WHERE key = ?').get(key) as
      { hash: string; status: number | null; body: string };
    if (row.hash !== hash) return '422 key reused';
    if (row.status === null) return '409 in progress';
    return `${row.status} ${row.body} (replayed)`;
  }

  try {
    await sleep(20); // gọi cổng thanh toán
    charged += payload.amount;
    const body = JSON.stringify({ id: 'pay_1' });
    db.prepare('UPDATE idem SET status = 201, body = ? WHERE key = ?').run(body, key);
    return `201 ${body}`;
  } catch (e) {
    db.prepare('DELETE FROM idem WHERE key = ?').run(key); // chỉ an toàn khi chắc chắn chưa có side effect
    throw e;
  }
}

const [a, b] = await Promise.all([handle('k1', { amount: 100 }), handle('k1', { amount: 100 })]);
console.log(a); // 201 {"id":"pay_1"}
console.log(b); // 409 in progress
console.log(await handle('k1', { amount: 100 })); // 201 {"id":"pay_1"} (replayed)
console.log(await handle('k1', { amount: 999 })); // 422 key reused
console.log(charged); // 100
```

Lưu ý production:

- Key theo phạm vi **từng user/tenant** (khoá chính `(user_id, key)`), đặt TTL (thường 24 giờ trở lên).
- Ghi kết quả và thay đổi nghiệp vụ trong **cùng một transaction** khi có thể.
- Gọi dịch vụ ngoài: truyền tiếp idempotency key cho họ. Nếu process chết giữa chừng, bản ghi "đang chạy" cần cơ chế thu hồi và đối soát, không xoá mù.
- Nhiều instance thì lưu ở database hoặc Redis (`SET key value NX EX 86400`), không lưu trong bộ nhớ.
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
> Disable nút chỉ giảm tần suất. Phía server: idempotency key hoặc unique constraint theo đơn hàng, chiếm key nguyên tử, trả lại response cũ cho lần sau.

> [!question]- Exactly-once có đạt được không
> Qua mạng thì không đảm bảo được exactly-once delivery. Thực tế là **at-least-once + xử lý idempotent** để có hiệu ứng giống exactly-once.

> [!question]- Bạn xử lý lỗi trong backend thế nào
> Phân loại lỗi vận hành (input sai, timeout, không tìm thấy) và lỗi lập trình (bug). Lỗi vận hành đổi thành status và Problem Details ở một chỗ. Bug trả `500`, log kèm stack và request id, cảnh báo. Trạng thái process không còn tin được thì để nó tắt và được khởi động lại.

## Tham khảo

- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457)
- [Draft: The Idempotency-Key HTTP Header Field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)

---

Bài trước: [Pagination và versioning](./03-pagination-filtering-versioning.md) · Bài sau: [HTTP caching và ETag](./05-caching-etag.md)
