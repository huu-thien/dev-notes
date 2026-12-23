---
title: "NestJS: OpenAPI và Swagger"
status: done
---

# OpenAPI và Swagger

> [!summary] Tóm tắt 30 giây
> - `@nestjs/swagger` (12.x) sinh tài liệu **OpenAPI** từ controller, DTO và schema.
> - Bật **CLI plugin** để khỏi viết `@ApiProperty()` cho từng field.
> - Zod 4.2+ được đọc trực tiếp từ `@Body({ schema })`.

## Mục lục

- [1. Cài đặt](#1-cài-đặt)
- [2. Mô tả DTO và endpoint](#2-mô-tả-dto-và-endpoint)
- [3. CLI plugin](#3-cli-plugin)
- [4. Standard Schema](#4-standard-schema)
- [5. Dùng tài liệu](#5-dùng-tài-liệu)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Cài đặt

```bash
npm i @nestjs/swagger
```

```ts
const app = await NestFactory.create(AppModule);
app.enableVersioning();           // gọi TRƯỚC khi tạo document

const config = new DocumentBuilder()
  .setTitle('Shop API')
  .setVersion('1.0')
  .addBearerAuth()
  .build();

const documentFactory = () => SwaggerModule.createDocument(app, config); // chỉ sinh khi được hỏi tới
SwaggerModule.setup('docs', app, documentFactory, {
  jsonDocumentUrl: 'docs/json',
  // ui: false, raw: ['json']     // tắt UI, giữ JSON
});
await app.listen(3000);
```

UI ở `/docs`, JSON ở `/docs/json`.

## 2. Mô tả DTO và endpoint

```ts
export class CreateUserDto {
  @ApiProperty({ example: 'an@example.com' })
  email!: string;

  @ApiPropertyOptional({ minimum: 13 })
  age?: number;

  @ApiProperty({ enum: Role, enumName: 'Role' })
  role!: Role;

  @ApiProperty({ type: () => [TagDto] })   // mảng phải khai kiểu vì generic bị xoá
  tags!: TagDto[];
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  @ApiOperation({ summary: 'Tạo user' })
  @ApiCreatedResponse({ type: UserResponse })
  @ApiConflictResponse({ description: 'Email đã tồn tại' })
  @Post()
  create(@Body() dto: CreateUserDto) {}

  @ApiQuery({ name: 'q', required: false })
  @ApiOkResponse({ type: [UserResponse] })
  @Get()
  list(@Query('q') q?: string) {}
}
```

`PartialType`, `PickType`, `OmitType`, `IntersectionType` phải import từ `@nestjs/swagger` để giữ metadata.

Response phân trang generic cần helper:

```ts
export const ApiPaginated = <T extends Type>(model: T) =>
  applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      schema: {
        properties: {
          total: { type: 'integer' },
          data: { type: 'array', items: { $ref: getSchemaPath(model) } },
        },
      },
    }),
  );
```

## 3. CLI plugin

```json
{
  "compilerOptions": {
    "deleteOutDir": true,
    "plugins": [
      { "name": "@nestjs/swagger", "options": { "introspectComments": true, "classValidatorShim": true } }
    ]
  }
}
```

Plugin đọc kiểu TypeScript, dấu `?`, rule `class-validator` và comment để sinh metadata lúc build. Mặc định áp cho file `*.dto.ts`, `*.entity.ts`.

- Đổi option thì xoá `dist` và build lại.
- Dùng SWC builder cần bật `--type-check`; monorepo phải sinh file metadata và `SwaggerModule.loadPluginMetadata()`.
- Plugin không chạy qua test runner nếu không cấu hình AST transformer.

## 4. Standard Schema

```ts
const createCat = z.object({ name: z.string().describe('Tên mèo'), age: z.number().int().min(0) });

@Post()
create(@Body({ schema: createCat }) dto: z.infer<typeof createCat>) {}
```

Một schema dùng cho cả validate và tài liệu. Thư viện không tự xuất được JSON Schema thì khai `standardSchemaConverter` trong `SwaggerDocumentOptions`.

## 5. Dùng tài liệu

- Sinh client có kiểu cho frontend từ file JSON (`openapi-typescript`, `openapi-generator`).
- Contract test và phát hiện thay đổi phá vỡ trong CI.
- Import vào Postman/Insomnia.

> [!warning] Production
> Tài liệu lộ toàn bộ bề mặt API. API nội bộ thì tắt theo môi trường hoặc đặt sau xác thực. Tắt UI không làm endpoint an toàn hơn: bảo vệ vẫn phải nằm ở guard.

Lỗi thường gặp: ❌ DTO hiện `{}` (thiếu plugin và `@ApiProperty`), dùng `interface` làm DTO, import mapped type từ `@nestjs/mapped-types` khi đang dùng Swagger.

## 6. Câu hỏi phỏng vấn

> [!question]- Làm tài liệu API trong Nest thế nào?
> `@nestjs/swagger`: `DocumentBuilder` + `SwaggerModule.setup`, DTO mô tả bằng CLI plugin, decorator hoặc Standard Schema.

> [!question]- Code-first khác design-first?
> Code-first sinh spec từ code (Nest mặc định theo hướng này), ít lệch. Design-first viết spec trước để thống nhất hợp đồng giữa các team.

## Tham khảo

- [OpenAPI introduction](https://docs.nestjs.com/openapi/introduction) · [CLI plugin](https://docs.nestjs.com/openapi/cli-plugin)
- [OpenAPI Specification](https://spec.openapis.org/oas/latest.html)

---

Bài trước: [WebSocket, microservices, CQRS](./15-websockets-microservices-cqrs.md) · Bài tiếp: [Testing](./17-testing.md)
