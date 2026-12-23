---
title: "OpenAPI 3.2"
status: done
---

# OpenAPI 3.2

> [!summary] Tóm tắt 30 giây
> - **OpenAPI** mô tả HTTP API bằng YAML/JSON để sinh tài liệu, client, mock, kiểm thử hợp đồng.
> - Dòng mới nhất là **3.2** (3.2.0 tháng 9/2025, bản vá 3.2.1). Schema dùng JSON Schema 2020-12 từ 3.1.
> - Mới ở 3.2: operation `query`, `additionalOperations`, `itemSchema` cho stream (SSE), tag lồng nhau.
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

| | Design-first | Code-first |
|---|---|---|
| Nguồn sự thật | File OpenAPI viết tay | Code, decorator, schema |
| Ưu | Thống nhất hợp đồng trước, frontend mock song song | Không lệch giữa tài liệu và code |
| Nhược | Phải kiểm tra code khớp spec | Dễ thành "tài liệu hoá sau" |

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

## 3. Các phiên bản

| Phiên bản | Điểm chính |
|---|---|
| 2.0 (Swagger 2.0) | Tên cũ, không nên dùng cho dự án mới |
| 3.0 | `requestBody`, `components`, `nullable: true` |
| 3.1 | Đồng bộ JSON Schema 2020-12, `type: [string, 'null']` thay `nullable`, thêm `webhooks` |
| 3.2 | `query`, streaming, tag phân cấp, `querystring` |

Công cụ hỗ trợ chậm hơn đặc tả. Trước khi nâng lên 3.2 hãy kiểm tra generator, gateway, linter đang dùng.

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
          description: Luồng sự kiện
          content:
            text/event-stream:
              itemSchema:  # schema cho TỪNG item của stream
                type: object
                required: [data]
                properties:
                  data: { type: string }
                  event: { type: string }
                  id: { type: string }
```

Ngoài ra có parameter `in: querystring` mô tả **toàn bộ** query string bằng một schema (không dùng chung với `in: query`).

## 5. NestJS Swagger

Phiên bản áp dụng: `@nestjs/swagger` 12.1.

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

- `setup()` **không được guard bảo vệ**: chỉ bật ở môi trường cần, hoặc tự đặt xác thực phía trước.
- Route dùng Standard Schema (`@Body({ schema })`) với Zod 4.2+ được chuyển sang schema OpenAPI tự động. Thư viện khác cung cấp `standardSchemaConverter`.
- DTO dạng class dùng `@ApiProperty` hoặc bật CLI plugin `@nestjs/swagger` trong `nest-cli.json` để giảm khai báo lặp.
- Phiên bản OpenAPI được sinh ra: mở file `/docs-json` xem field `openapi` trước khi giả định công cụ phía sau đọc được.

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

| Việc | Công cụ |
|---|---|
| Lint spec | Spectral, Redocly CLI |
| Phát hiện breaking change | oasdiff |
| Sinh client/type | `openapi-typescript`, OpenAPI Generator |
| Mock server | Prism |
| Test hợp đồng tự động | Schemathesis |
| Mô tả API hướng sự kiện | **AsyncAPI** (không phải OpenAPI) |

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

Trong CI:

```bash
# fail khi PR phá hợp đồng so với nhánh chính
oasdiff breaking main-openapi.yaml pr-openapi.yaml --fail-on ERR
```

## 8. Lỗi thường gặp

❌ Chỉ mô tả response `200`. ✅ Khai cả lỗi (`400`, `401`, `404`, `429`) theo Problem Details.

❌ Bỏ `operationId`: client sinh ra tên hàm xấu và đổi lung tung. ✅ Đặt ID ổn định, duy nhất.

❌ Để `/docs` công khai ở production ngoài ý muốn.

❌ Tin spec là đã validate. ✅ Spec chỉ mô tả, validation runtime vẫn phải làm.

## 9. Câu hỏi phỏng vấn

> [!question]- Swagger và OpenAPI khác nhau thế nào
> Đặc tả trước đây tên Swagger, từ 3.0 đổi thành OpenAPI. "Swagger" nay chỉ bộ công cụ.

> [!question]- Giữ tài liệu và code không lệch nhau bằng cách nào
> Sinh spec từ code (hoặc sinh type/server stub từ spec), commit spec, CI so sánh và chặn breaking change, contract test chạy với server thật.

## Tham khảo

- [OpenAPI Specification](https://spec.openapis.org/oas/)
- [OpenAPI 3.2.0](https://spec.openapis.org/oas/v3.2.0.html)
- [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction)

---

Bài trước: [CORS](./07-cors.md) · Bài sau: [GraphQL](./09-graphql.md)
