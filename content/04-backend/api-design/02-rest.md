---
title: "REST và thiết kế resource, URL"
status: done
---

# REST và thiết kế resource, URL

> [!summary] Tóm tắt
> - **REST** là một **kiểu kiến trúc** (Roy Fielding, 2000), không phải protocol hay chuẩn.
> - Ràng buộc: client-server, stateless, cacheable, uniform interface, layered system, code-on-demand (tuỳ chọn).
> - URL là **danh từ** chỉ resource, **method** là động từ.
> - Phần lớn "REST API" ngoài thực tế dừng ở mức 2 của Richardson (resource + method + status), chưa có HATEOAS. Điều đó thường là đủ.

## Mục lục

- [1. Sáu ràng buộc của REST](#1-sáu-ràng-buộc-của-rest)
- [2. Mức trưởng thành Richardson](#2-mức-trưởng-thành-richardson)
- [3. Thiết kế URL](#3-thiết-kế-url)
- [4. Thao tác không phải CRUD](#4-thao-tác-không-phải-crud)
- [5. Thiết kế representation](#5-thiết-kế-representation)
- [6. Tác vụ chạy lâu](#6-tác-vụ-chạy-lâu)
- [7. Controller hoàn chỉnh với NestJS](#7-controller-hoàn-chỉnh-với-nestjs)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Sáu ràng buộc của REST

Fielding không định nghĩa URL hay JSON. Họ mô tả vì sao Web scale được, dưới dạng các ràng buộc: chấp nhận bị hạn chế ở một điểm để được một tính chất của hệ thống.

| Ràng buộc | Nghĩa | Được gì |
|---|---|---|
| **Client-server** | Tách giao diện khỏi lưu trữ | Hai bên phát triển độc lập |
| **Stateless** | Request tự đủ thông tin, server không giữ session context của client | Scale ngang, retry dễ |
| **Cacheable** | Response tự nói có cache được không | Giảm tải, giảm latency |
| **Uniform interface** | Định danh bằng URI, thao tác qua representation, message tự mô tả, HATEOAS | Client và server ít phụ thuộc nhau |
| **Layered system** | Client không biết đang nói với server gốc hay proxy, CDN | Chèn được cache, gateway, load balancer |
| **Code-on-demand** (tuỳ chọn) | Server gửi code cho client chạy | Ví dụ browser tải JavaScript |

**Resource** là bất cứ thứ gì có định danh (user, đơn hàng, báo cáo). **Representation** là dạng biểu diễn của nó tại một thời điểm (JSON, XML, PDF). Một resource có thể có nhiều representation, chọn bằng content negotiation:

```http
GET /invoices/i_7 HTTP/1.1
Accept: application/pdf

HTTP/1.1 200 OK
Content-Type: application/pdf
Vary: Accept
```

Cùng URI, gửi `Accept: application/json` thì nhận JSON. Định danh là của hoá đơn, không phải của file PDF.

### Stateless đổi được gì

Giả sử có 3 instance sau load balancer. Với session giữ trong memory của process:

```text
POST /login   → instance A   (A nhớ: session s1 = user 42)
GET  /orders  → instance B   (B không biết s1) → 401
```

Muốn chạy được thì phải ghim client vào một instance (sticky session), và instance đó restart là mất session. Khi request tự mang đủ thông tin (token), hoặc session nằm ở store chung mà instance nào cũng đọc được, load balancer gửi đi đâu cũng được và retry sang instance khác là an toàn về mặt session.

### Uniform interface đổi được gì

Vì `GET` có ngữ nghĩa giống nhau trên mọi resource, một CDN cache được response mà không cần biết đó là "đơn hàng" hay "bài viết". Với API kiểu `POST /api {"action":"getUser"}`, mọi thứ trung gian chỉ thấy một `POST` tới một URL: không cache, không retry, log và metric không tách được theo thao tác.

## 2. Mức trưởng thành Richardson

| Mức | Đặc điểm | Ví dụ |
|---|---|---|
| 0 | Một URL, một method, hành động nằm trong body | `POST /api {"action":"getUser"}` |
| 1 | Nhiều resource | `POST /users/1` |
| 2 | Dùng đúng method và status | `GET /users/1` → `200` |
| 3 | **HATEOAS**: response chứa link tới hành động hợp lệ tiếp theo | xem bên dưới |

```json
{
  "id": "o_100",
  "status": "pending",
  "_links": {
    "self":   { "href": "/orders/o_100" },
    "pay":    { "href": "/orders/o_100/payments", "method": "POST" },
    "cancel": { "href": "/orders/o_100/cancellation", "method": "PUT" }
  }
}
```

Sau khi thanh toán, server trả về `status: "paid"` kèm `_links` không còn `pay` mà có `refund`. Client chỉ cần hiện nút theo link đang có, không phải chép lại bảng state transition của server. Đổi lại response to hơn và ít client thật sự đi theo link.

## 3. Thiết kế URL

| Quy tắc | ❌ | ✅ |
|---|---|---|
| Danh từ, không động từ | `/getUsers`, `/createOrder` | `GET /users`, `POST /orders` |
| Collection số nhiều | `/user/1` | `/users/1` |
| Chữ thường, `kebab-case` | `/orderItems`, `/Order_Items` | `/order-items` |
| Không đuôi file, không `/` cuối | `/users.json/` | `/users` + `Accept` |
| Lồng tối đa 1–2 cấp | `/users/1/orders/5/items/9/notes` | `/order-items/9/notes` |
| Lọc bằng query | `/users/active` | `/users?status=active` |

```text
GET    /orders                  danh sách
POST   /orders                  tạo (201 + Location)
GET    /orders/{id}             chi tiết
PATCH  /orders/{id}             sửa một phần
DELETE /orders/{id}             xoá
GET    /users/{userId}/orders   đơn hàng của một user
GET    /users/me                user đang đăng nhập
```

- **Lồng URL** diễn tả quan hệ sở hữu. Khi con có ID toàn cục, truy cập thẳng `/orders/{id}` gọn hơn. Lồng sâu còn buộc server trả lời câu hỏi "item 9 có thật thuộc order 5 của user 1 không" ở mỗi cấp; bỏ qua một cấp là lỗ hổng.
- **ID** trên URL: số tự tăng lộ quy mô dữ liệu và dễ đoán; UUIDv7 hoặc ULID sắp xếp theo thời gian, thân thiện với index. Dù ID khó đoán vẫn **phải kiểm tra quyền trên từng object** (lỗi BOLA đứng đầu OWASP API Security Top 10).
- **Singleton**: `/users/{id}/profile`, không có ID riêng.
- `/users/me` phải được khai báo **trước** `/users/:id` trong router khớp theo thứ tự (Express), nếu không `me` bị hiểu là một ID.

## 4. Thao tác không phải CRUD

"Huỷ đơn", "gửi lại email", "khoá tài khoản" không khớp CRUD. Ba cách:

| Cách | Ví dụ | Hợp khi |
|---|---|---|
| Đổi state | `PATCH /orders/1 {"status":"cancelled"}` | State transition đơn giản |
| Biến hành động thành resource | `POST /orders/1/refunds` | Hành động có dữ liệu, lịch sử, cần xem lại |
| Controller resource | `POST /orders/1/cancel` | Lệnh rõ ràng, không muốn ép thành CRUD |

Chọn cách nào cũng được, miễn nhất quán trong toàn API. Cách thứ hai thường tốt nhất: có ID để tra cứu, hỗ trợ [idempotency](./04-errors-idempotency.md).

So sánh khi hoàn tiền một phần. Với `PATCH {"status":"refunded"}` không có chỗ ghi số tiền, lý do, người thực hiện, và lần hoàn thứ hai không biểu diễn được. Với resource:

```http
POST /orders/o_1/refunds HTTP/1.1
Content-Type: application/json

{"amount":"50000","reason":"damaged"}

HTTP/1.1 201 Created
Location: /orders/o_1/refunds/r_1
```

Dù chọn cách nào, server vẫn phải kiểm tra state transition hợp lệ và trả `409` khi không hợp lệ (huỷ đơn đã giao). Kiểm tra đó phải nằm trong câu `UPDATE` để hai request song song không cùng lọt: `UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'pending'`, ảnh hưởng 0 dòng thì trả `409`.

## 5. Thiết kế representation

```json
{
  "id": "o_100",
  "status": "pending",
  "total": { "amount": "150000", "currency": "VND" },
  "createdAt": "2026-12-22T03:00:00Z",
  "customer": { "id": "u_1", "name": "An" }
}
```

- Thời gian: RFC 3339 / ISO 8601, có múi giờ (`Z`).
- Tiền: **không dùng float**. Dùng số nguyên đơn vị nhỏ nhất hoặc chuỗi thập phân, kèm mã tiền tệ.
- Số nguyên lớn hơn `2^53 - 1` gửi dạng **chuỗi**, vì `JSON.parse` của JavaScript làm mất độ chính xác.
- Đặt tên field thống nhất (`camelCase` thường dùng với JS). Enum là chuỗi, client phải chịu được giá trị mới.
- Trả `[]` cho collection rỗng, không trả `null`.
- **Không trả thẳng entity database**: dễ lộ `passwordHash`, cột nội bộ, và khoá cứng API theo schema.

```ts
// run: bigint-json.ts
console.log(JSON.parse('{"id":9007199254740993}').id); // 9007199254740992
console.log(JSON.parse('{"id":"9007199254740993"}').id); // 9007199254740993
console.log(0.1 + 0.2); // 0.30000000000000004
```

`number` của JavaScript là IEEE 754 double với 53 bit cho phần trị, nên `9007199254740993` không có biểu diễn riêng và bị làm tròn **ngay lúc parse**, không có lỗi nào. Client Java hay Go đọc đúng cùng JSON đó, nên bug chỉ xuất hiện ở frontend.

### Map entity sang representation

Liệt kê field được trả ra (allowlist), thay vì xoá field cấm:

```ts
// run: to-response.ts
type OrderEntity = {
  id: string; status: string; total: bigint; createdAt: Date;
  internalNote: string; ownerId: string;
};

const toResponse = (o: OrderEntity) => ({
  id: o.id,
  status: o.status,
  total: { amount: o.total.toString(), currency: 'VND' },
  createdAt: o.createdAt.toISOString(),
});

console.log(JSON.stringify(toResponse({
  id: 'o_100', status: 'pending', total: 150000n, createdAt: new Date('2026-12-22T03:00:00Z'),
  internalNote: 'khách khó tính', ownerId: 'u_1',
})));
// {"id":"o_100","status":"pending","total":{"amount":"150000","currency":"VND"},"createdAt":"2026-12-22T03:00:00.000Z"}
```

Cột mới thêm vào bảng không tự lọt ra API. `bigint` phải đổi sang chuỗi vì `JSON.stringify` ném `TypeError` với `bigint`.

## 6. Tác vụ chạy lâu

Xuất báo cáo 2 phút không nên giữ request mở: proxy hoặc client timeout trước, client retry và bạn chạy báo cáo hai lần. Trả `202 Accepted` và một resource để theo dõi.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant W as Worker
    C->>A: POST /exports
    A->>W: đẩy job vào queue
    A-->>C: 202, Location /exports/e_1
    C->>A: GET /exports/e_1
    A-->>C: 200 status running, Retry-After 5
    W-->>A: xong, lưu file
    C->>A: GET /exports/e_1
    A-->>C: 200 status done, downloadUrl
```

Trên wire:

```http
POST /exports HTTP/1.1

HTTP/1.1 202 Accepted
Location: /exports/e_1

GET /exports/e_1 HTTP/1.1

HTTP/1.1 200 OK
Retry-After: 5
Content-Type: application/json

{"id":"e_1","status":"running","progress":40}
```

Job thất bại vẫn trả `200` cho `GET /exports/e_1` với `{"status":"failed","error":{...}}`: request **hỏi status** đã thành công, cái thất bại là job. `status` nên được ghi vào database trước khi đẩy vào queue, để `GET` ngay sau `202` không nhận `404`.

Thay cho polling có thể dùng [SSE/WebSocket](./11-websocket-sse.md) hoặc [webhook](./12-webhooks.md). Phần worker: xem [Queue và xử lý asynchronous](../general/05-queue-async.md).

## 7. Controller hoàn chỉnh với NestJS

Phiên bản áp dụng: NestJS 12 (`@nestjs/core` 12.7). Validate bằng Standard Schema (Zod).

```ts
// orders.schema.ts
import { z } from 'zod';

export const createOrderSchema = z.object({
  items: z.array(z.object({ productId: z.string(), qty: z.number().int().positive() })).min(1),
});
export type CreateOrderDto = z.infer<typeof createOrderSchema>;
```

```ts
// orders.controller.ts
import {
  Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Post, Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { createOrderSchema, type CreateOrderDto } from './orders.schema.js';
import { OrdersService } from './orders.service.js';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    return toResponse(order); // map entity sang representation
  }

  @Post() // POST mặc định trả 201
  async create(
    @Body({ schema: createOrderSchema }) dto: CreateOrderDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const order = await this.orders.create(dto);
    res.setHeader('Location', `/orders/${order.id}`);
    return toResponse(order);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.orders.remove(id);
  }
}
```

```ts
// main.ts
import { StandardSchemaValidationPipe } from '@nestjs/common';
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

Đường đi của một `POST /orders`: body parser đọc byte thành object, pipe chạy schema (sai thì `400`, handler không được gọi), handler gọi service, `toResponse` lọc field, Nest serialize JSON và gửi `201`. `@Res({ passthrough: true })` cho phép đặt header mà vẫn để Nest gửi response; thiếu `passthrough` thì bạn phải tự gọi `res.send`, nếu không request treo.

Ví dụ trên lược phần xác thực để tập trung vào REST. Bản thật phải lấy user từ guard và lọc theo chủ sở hữu (mục 8).

`ValidationPipe` với `class-validator` vẫn được hỗ trợ. Khi dùng nó, bật `whitelist: true` để bỏ field lạ (chống mass assignment):

```ts
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
```

## 8. Lỗi thường gặp

❌ Truyền thẳng body vào ORM: `repo.update(id, req.body)`. User gửi `{"role":"admin"}` là xong. ✅ Schema liệt kê đúng field được sửa.

❌ Chỉ kiểm tra "đã đăng nhập":

```ts
const order = await repo.findById(id); // ai cũng xem được đơn của người khác
```

✅ Ràng buộc theo chủ sở hữu: `repo.findOne({ id, ownerId: user.id })`, không thấy thì `404`.

❌ API phản chiếu bảng database (`/tbl_order_dtl`). ✅ Thiết kế theo khái niệm client cần.

## 9. Câu hỏi phỏng vấn

> [!question]- RESTful API là gì, nguyên tắc hoạt động
> API tuân theo các ràng buộc REST trên HTTP: resource định danh bằng URI, thao tác bằng method chuẩn, kết quả thể hiện qua status và representation, mỗi request độc lập (stateless), response khai báo khả năng cache.

> [!question]- REST có bắt buộc dùng JSON hay HTTP không
> Không. REST là kiểu kiến trúc. HTTP + JSON chỉ là cách hiện thực phổ biến nhất.

> [!question]- Stateless thì JWT mới đúng, session là sai
> Không chính xác tuyệt đối. Theo REST thuần, session state phía server đi ngược ràng buộc stateless. Nhưng session lưu trong Redis dùng chung vẫn cho phép mọi instance app không giữ state và scale ngang được. Chọn theo nhu cầu thu hồi session, xem [Authentication](../auth/01-authentication.md).

> [!question]- Đặt URL cho chức năng "đổi mật khẩu"
> `PUT /users/me/password` (thay password của chính mình, yêu cầu mật khẩu cũ) hoặc `POST /password-changes`. Tránh `/changePassword`.

> [!question]- Khi nào KHÔNG nên dùng REST
> Client cần ghép dữ liệu linh hoạt từ nhiều nguồn (cân nhắc [GraphQL](./09-graphql.md)), gọi nội bộ giữa service cần contract chặt và streaming ([gRPC](./10-grpc.md)), hoặc giao tiếp hai chiều real-time ([WebSocket](./11-websocket-sse.md)).

## Tham khảo

- [Fielding, Architectural Styles, chương 5: REST](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)
- [Richardson Maturity Model](https://martinfowler.com/articles/richardsonMaturityModel.html)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)
- [NestJS Validation](https://docs.nestjs.com/techniques/validation)

---

Bài trước: [HTTP](./01-http.md) · Bài sau: [Pagination, filtering, versioning](./03-pagination-filtering-versioning.md)
