---
title: "REST và thiết kế resource, URL"
status: done
---

# REST và thiết kế resource, URL

> [!summary] Tóm tắt 30 giây
> - **REST** là một **kiểu kiến trúc** (Roy Fielding, 2000), không phải giao thức hay chuẩn.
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

| Ràng buộc | Nghĩa | Được gì |
|---|---|---|
| **Client-server** | Tách giao diện khỏi lưu trữ | Hai bên phát triển độc lập |
| **Stateless** | Request tự đủ thông tin, server không giữ session context của client | Scale ngang, retry dễ |
| **Cacheable** | Response tự nói có cache được không | Giảm tải, giảm latency |
| **Uniform interface** | Định danh bằng URI, thao tác qua representation, message tự mô tả, HATEOAS | Client và server ít phụ thuộc nhau |
| **Layered system** | Client không biết đang nói với server gốc hay proxy, CDN | Chèn được cache, gateway, load balancer |
| **Code-on-demand** (tuỳ chọn) | Server gửi code cho client chạy | Ví dụ browser tải JavaScript |

**Resource** là bất cứ thứ gì có định danh (user, đơn hàng, báo cáo). **Representation** là dạng biểu diễn của nó tại một thời điểm (JSON, XML, PDF). Một resource có thể có nhiều representation, chọn bằng content negotiation.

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

HATEOAS có ích khi client cần biết "làm được gì tiếp theo" mà không tự suy ra từ `status`. Đổi lại response to hơn và ít client thật sự đi theo link.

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

- **Lồng URL** diễn tả quan hệ sở hữu. Khi con có ID toàn cục, truy cập thẳng `/orders/{id}` gọn hơn.
- **ID** trên URL: số tự tăng lộ quy mô dữ liệu và dễ đoán; UUIDv7 hoặc ULID sắp xếp theo thời gian, thân thiện với index. Dù ID khó đoán vẫn **phải kiểm tra quyền trên từng object** (lỗi BOLA đứng đầu OWASP API Security Top 10).
- **Singleton**: `/users/{id}/profile`, không có ID riêng.

## 4. Thao tác không phải CRUD

"Huỷ đơn", "gửi lại email", "khoá tài khoản" không khớp CRUD. Ba cách:

| Cách | Ví dụ | Hợp khi |
|---|---|---|
| Đổi trạng thái | `PATCH /orders/1 {"status":"cancelled"}` | Chuyển trạng thái đơn giản |
| Biến hành động thành resource | `POST /orders/1/refunds` | Hành động có dữ liệu, lịch sử, cần xem lại |
| Controller resource | `POST /orders/1/cancel` | Lệnh rõ ràng, không muốn ép thành CRUD |

Chọn cách nào cũng được, miễn nhất quán trong toàn API. Cách thứ hai thường tốt nhất: có ID để tra cứu, hỗ trợ [idempotency](./04-errors-idempotency.md).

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

## 6. Tác vụ chạy lâu

Xuất báo cáo 2 phút không nên giữ request mở. Trả `202 Accepted` và một resource để theo dõi.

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

Thay cho polling có thể dùng [SSE/WebSocket](./11-websocket-sse.md) hoặc [webhook](./12-webhooks.md). Phần worker: xem [Queue và xử lý bất đồng bộ](../general/05-queue-async.md).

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
> Không chính xác tuyệt đối. Theo REST thuần, session state phía server đi ngược ràng buộc stateless. Nhưng session lưu trong Redis dùng chung vẫn cho phép mọi instance app không giữ state và scale ngang được. Chọn theo nhu cầu thu hồi phiên, xem [Authentication](../auth/01-authentication.md).

> [!question]- Đặt URL cho chức năng "đổi mật khẩu"
> `PUT /users/me/password` (thay password của chính mình, yêu cầu mật khẩu cũ) hoặc `POST /password-changes`. Tránh `/changePassword`.

> [!question]- Khi nào KHÔNG nên dùng REST
> Client cần ghép dữ liệu linh hoạt từ nhiều nguồn (cân nhắc [GraphQL](./09-graphql.md)), gọi nội bộ giữa service cần contract chặt và streaming ([gRPC](./10-grpc.md)), hoặc giao tiếp hai chiều thời gian thực ([WebSocket](./11-websocket-sse.md)).

## Tham khảo

- [Fielding, Architectural Styles, chương 5: REST](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)
- [Richardson Maturity Model](https://martinfowler.com/articles/richardsonMaturityModel.html)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)
- [NestJS Validation](https://docs.nestjs.com/techniques/validation)

---

Bài trước: [HTTP](./01-http.md) · Bài sau: [Pagination, filtering, versioning](./03-pagination-filtering-versioning.md)
