---
title: "OpenAPI 3.2"
status: done
---

# OpenAPI 3.2

> [!summary] Tóm tắt
> - **OpenAPI** mô tả HTTP API bằng YAML/JSON. Vì máy đọc được, cùng một document sinh ra tài liệu, type/client, mock server và test hợp đồng.
> - Dòng mới nhất là **3.2** (3.2.0 tháng 9/2025, bản vá 3.2.1). Schema dùng JSON Schema 2020-12 từ 3.1.
> - Mới ở 3.2: operation `query`, `additionalOperations`, `itemSchema` cho stream (SSE), tag lồng nhau.
> - Document chỉ **mô tả**: nó không tự validate request và không tự giữ cho code khớp.
> - **Swagger** là bộ công cụ (UI, Editor, Codegen). **OpenAPI** là tên đặc tả.

## Mục lục

- [1. Design-first hay code-first](#1-design-first-hay-code-first)
- [2. Một document hoàn chỉnh](#2-một-document-hoàn-chỉnh)
- [3. Các phiên bản](#3-các-phiên-bản)
- [4. Tính năng mới của 3.2](#4-tính-năng-mới-của-32)
- [5. NestJS Swagger](#5-nestjs-swagger)
- [6. Công cụ trong CI](#6-công-cụ-trong-ci)
- [7. Sinh client và kiểm tra hợp đồng](#7-sinh-client-và-kiểm-tra-hợp-đồng)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Design-first hay code-first

Vấn đề OpenAPI giải quyết: frontend, backend và đối tác cần thống nhất request trông thế nào, response có field gì. Mô tả bằng văn xuôi thì mỗi người hiểu một kiểu và không công cụ nào kiểm được. Câu hỏi tiếp theo là file mô tả đó **sinh ra từ đâu**.

| | Design-first | Code-first |
|---|---|---|
| Nguồn sự thật | File OpenAPI viết tay | Code, decorator, schema |
| Được | Thống nhất hợp đồng trước khi code, frontend mock song song | Đổi code thì tài liệu đổi theo |
| Mất | Code có thể lệch spec, cần contract test để phát hiện | Hợp đồng chỉ có sau khi code xong, dễ đổi vỡ mà không ai nhìn thấy |
| Hợp khi | Nhiều đội, API công khai | Một đội sở hữu cả hai đầu |

Code-first không tự động đúng: generator chỉ thấy thứ được khai báo. Handler khai trả `OrderDto` nhưng thực tế trả cả entity có `costPrice` thì spec vẫn "sạch" còn dữ liệu vẫn lộ.

## 2. Một document hoàn chỉnh

```yaml
openapi: 3.2.0
info:
  title: Orders API
  version: 1.0.0
servers:
  - url: https://api.example.com/v1
security:
  - bearer: []
paths:
  /orders/{id}:
    parameters:
      - name: id
        in: path
        required: true
        schema: { type: string, format: uuid }
    get:
      operationId: getOrder
      summary: Lấy một đơn hàng
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
        '404':
          $ref: '#/components/responses/NotFound'
components:
  securitySchemes:
    bearer: { type: http, scheme: bearer, bearerFormat: JWT }
  schemas:
    Order:
      type: object
      required: [id, status]
      properties:
        id: { type: string, format: uuid }
        status: { type: string, enum: [pending, paid, cancelled] }
        note: { type: [string, 'null'] }
    Problem:
      type: object
      properties:
        type: { type: string, format: uri-reference }
        title: { type: string }
        status: { type: integer }
  responses:
    NotFound:
      description: Không tìm thấy
      content:
        application/problem+json:
          schema: { $ref: '#/components/schemas/Problem' }
```

Công cụ đọc file này theo cấu trúc sau:

- `paths` + method tạo thành một **operation**. `operationId` phải duy nhất trong toàn document vì generator lấy nó làm tên function.
- `parameters` đặt ở cấp path áp cho mọi method của path đó. Path cụ thể (`/orders/export`) được khớp trước path có template (`/orders/{id}`).
- `$ref` trỏ tới phần dùng chung trong `components` hoặc file khác. Nhờ vậy `Order` chỉ định nghĩa một lần.
- `security` ở gốc là mặc định cho mọi operation. Operation công khai phải ghi đè bằng `security: []`, nếu không tài liệu và client sinh ra vẫn đòi token.

### Những điểm của schema hay bị hiểu sai

`required` và `'null'` là hai chuyện độc lập:

| Khai báo | `{}` | `{"note": null}` | `{"note": "x"}` |
|---|---|---|---|
| `type: string`, không required | hợp lệ | sai | hợp lệ |
| `type: [string, 'null']`, không required | hợp lệ | hợp lệ | hợp lệ |
| `type: [string, 'null']`, required | sai | hợp lệ | hợp lệ |

JSON Schema mặc định **cho phép property lạ**: `Order` ở trên chấp nhận `{"id":..., "status":"paid", "costPrice": 5}`. Muốn cấm thì thêm `additionalProperties: false`. Nhưng khi mô phỏng inheritance bằng `allOf` sẽ có bẫy:

```yaml
Base:
  type: object
  additionalProperties: false
  properties: { id: { type: string } }
Extended:
  allOf:
    - $ref: '#/components/schemas/Base'
    - type: object
      properties: { total: { type: integer } }
```

`{"id":"a","total":1}` **không hợp lệ** với `Extended`: mỗi nhánh của `allOf` được kiểm độc lập, và `Base` không biết gì về `total`. Cách đúng là bỏ ràng buộc khỏi `Base` rồi đặt `unevaluatedProperties: false` ở `Extended` (JSON Schema 2020-12, tức từ OpenAPI 3.1).

`format: uuid` mặc định chỉ là chú thích: validator có thể không kiểm nếu không bật.

## 3. Các phiên bản

| Phiên bản | Điểm chính |
|---|---|
| 2.0 (Swagger 2.0) | Tên cũ, không nên dùng cho dự án mới |
| 3.0 | `requestBody`, `components`, `nullable: true` |
| 3.1 | Đồng bộ JSON Schema 2020-12, `type: [string, 'null']` thay `nullable`, thêm `webhooks` |
| 3.2 | `query`, streaming, tag phân cấp, `querystring` |

Công cụ hỗ trợ chậm hơn đặc tả. Một document 3.1/3.2 đưa vào công cụ chỉ hiểu 3.0 có thể không báo lỗi mà bỏ qua phần nó không biết, ví dụ sinh type thiếu `null`. Trước khi nâng version hãy kiểm tra generator, gateway, linter đang dùng.

## 4. Tính năng mới của 3.2

```yaml
tags:
  - name: external
    summary: API công khai
    kind: audience
  - name: orders
    parent: external   # tag lồng nhau
paths:
  /products:
    query:             # method QUERY (RFC 10008)
      requestBody:
        content:
          application/json:
            schema: { type: object }
      responses:
        '200': { description: OK }
    additionalOperations:
      COPY:            # method không có field riêng
        responses:
          '200': { description: OK }
  /events:
    get:
      responses:
        '200':
          description: Stream các event
          content:
            text/event-stream:
              itemSchema:  # schema cho TỪNG item của stream
                type: object
                required: [data]
                properties:
                  data:
                    type: string
                    contentMediaType: application/json
                    contentSchema:
                      type: object
                      properties: { orderId: { type: string } }
                  event: { type: string }
                  id: { type: string }
```

Vì sao cần `itemSchema`: `schema` mô tả **toàn bộ body**, còn stream SSE hay JSON Lines có thể không bao giờ kết thúc. `itemSchema` được áp độc lập lên từng item, nên client kiểm được mỗi event ngay khi nó tới. Trong SSE, `data` luôn là chuỗi. Muốn mô tả JSON nằm trong chuỗi đó thì dùng `contentMediaType` và `contentSchema`, và lưu ý `contentSchema` mặc định không được validate.

`additionalOperations` chỉ dành cho method chưa có field riêng: không được khai `POST` trong đó. Parameter `in: querystring` mô tả **toàn bộ** query string bằng một schema qua field `content`, tối đa một lần và không dùng chung với `in: query`.

## 5. NestJS Swagger

Phiên bản áp dụng: `@nestjs/swagger` 12.x.

```ts
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder()
  .setTitle('Orders API')
  .setVersion('1.0')
  .addBearerAuth()
  .build();
const factory = () => SwaggerModule.createDocument(app, config);

if (process.env.NODE_ENV !== 'production') {
  SwaggerModule.setup('docs', app, factory); // UI: /docs, JSON: /docs-json
}
await app.listen(3000);
```

Decorator chỉ ghi metadata. `createDocument` duyệt các module, controller, route đã đăng ký rồi ghép metadata thành document. Type TypeScript bị xoá khi compile nên generator không biết gì về `interface`: DTO phải là class có `@ApiProperty` (hoặc bật CLI plugin `@nestjs/swagger` trong `nest-cli.json` để tự thêm lúc build), hoặc route khai schema.

- **Guard không chạy cho route của `setup()`**: global guard không bảo vệ `/docs` và `/docs-json`. Chỉ bật ở môi trường cần, hoặc đặt xác thực phía trước.
- Route khai Standard Schema (`@Body({ schema })`) được đưa vào document. Zod 4.2+ được chuyển tự động, thư viện khác cung cấp `standardSchemaConverter`. Nest yêu cầu schema theo target `openapi-3.0`.
- `DocumentBuilder` mặc định ghi `openapi: '3.0.0'` (kiểm trên source hiện tại). Đừng giả định bạn đang có 3.1 hay 3.2: mở `/docs-json` xem field `openapi`.

```ts
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';

export class OrderDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['pending', 'paid', 'cancelled'] }) status!: string;
}

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  @Get(':id')
  @ApiOkResponse({ type: OrderDto })
  findOne(@Param('id') id: string): Promise<OrderDto> {
    return this.orders.findOne(id);
  }
}
```

## 6. Công cụ trong CI

| Việc | Công cụ | Bắt được gì |
|---|---|---|
| Lint spec | Spectral, Redocly CLI | Thiếu `operationId`, thiếu response lỗi, sai cấu trúc |
| Phát hiện breaking change | oasdiff | Khác biệt giữa hai bản spec |
| Sinh client/type | `openapi-typescript`, OpenAPI Generator | Frontend dùng field đã mất sẽ fail lúc compile |
| Mock server | Prism | Frontend chạy trước khi backend xong |
| Test hợp đồng tự động | Schemathesis | Server thật trả khác spec, lỗi 500 với input lạ |
| Mô tả event-driven API | **AsyncAPI** (không phải OpenAPI) | |

Chiều của dữ liệu quyết định thay đổi nào là breaking:

| Thay đổi | Trong request | Trong response |
|---|---|---|
| Thêm field optional | An toàn | Thường an toàn (client phải chịu được field lạ) |
| Thêm field required | **Breaking** | An toàn |
| Xoá field | Tuỳ server: từ chối field lạ thì breaking | **Breaking** nếu client đang đọc |
| Thêm giá trị `enum` | An toàn | Có thể breaking: client `switch` thiếu nhánh |
| Bỏ giá trị `enum` | **Breaking** | An toàn |

## 7. Sinh client và kiểm tra hợp đồng

Sinh type TypeScript từ spec để frontend không tự gõ lại:

```bash
npx openapi-typescript https://api.example.com/docs-json -o src/api/schema.d.ts
```

```ts
import createClient from 'openapi-fetch';
import type { paths } from './api/schema.js';

const api = createClient<paths>({ baseUrl: 'https://api.example.com/v1' });
const { data, error } = await api.GET('/orders/{id}', { params: { path: { id } } });
```

Type này chỉ tồn tại lúc compile. Server trả `status: "refunded"` chưa có trong spec thì TypeScript không phát hiện, dữ liệu sai đi thẳng vào UI. Vì vậy cần thêm kiểm tra lúc chạy ở một trong hai đầu: server validate response trong test, hoặc client validate bằng schema.

Trong CI:

```bash
# fail khi PR phá hợp đồng so với nhánh chính
oasdiff breaking main-openapi.yaml pr-openapi.yaml --fail-on ERR
```

Luồng code-first: CI khởi động app (hoặc gọi `createDocument`), ghi spec ra file, so với spec của nhánh chính, rồi chạy contract test vào server thật. oasdiff chỉ so **hai document**: nếu document không phản ánh hành vi thật thì nó không thấy gì.

## 8. Lỗi thường gặp

❌ Chỉ mô tả response `200`: client sinh ra không có type cho lỗi. ✅ Khai cả `400`, `401`, `404`, `429` theo Problem Details.

❌ Bỏ `operationId`: client sinh ra tên function xấu và đổi tên khi đổi path. ✅ Đặt ID ổn định, duy nhất.

❌ Để `/docs` công khai ở production ngoài ý muốn.

❌ Tin rằng có spec là đã validate. ✅ Validation lúc chạy vẫn phải làm (pipe, middleware hoặc gateway).

❌ Response schema dùng lại entity database. ✅ Schema riêng cho API, có `readOnly` cho field server tự sinh như `id`, `createdAt`.

## 9. Câu hỏi phỏng vấn

> [!question]- Swagger và OpenAPI khác nhau thế nào
> Đặc tả trước đây tên Swagger, từ 3.0 đổi thành OpenAPI. "Swagger" nay chỉ bộ công cụ.

> [!question]- Giữ tài liệu và code không lệch nhau bằng cách nào
> Sinh spec từ code (hoặc sinh type/server stub từ spec), commit spec, CI so sánh và chặn breaking change, contract test chạy với server thật. Riêng việc sinh từ code không đủ vì generator chỉ thấy phần được khai báo.

## Tham khảo

- [OpenAPI Specification](https://spec.openapis.org/oas/)
- [OpenAPI 3.2.0](https://spec.openapis.org/oas/v3.2.0.html)
- [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction)

---

Bài trước: [CORS](./07-cors.md) · Bài sau: [GraphQL](./09-graphql.md)
