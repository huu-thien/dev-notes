---
title: "NestJS: OpenAPI và Swagger"
status: done
---

# OpenAPI và Swagger

> [!summary] Tóm tắt
> - `@nestjs/swagger` (12.x) sinh tài liệu **OpenAPI** từ controller, DTO và schema.
> - Kiểu TypeScript bị xoá khi chạy, nên cần **CLI plugin**, decorator hoặc schema để mô tả field.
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
app.enableVersioning();           // cấu hình route TRƯỚC khi tạo document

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

`createDocument` không chạy handler nào. Nó duyệt module đã được dựng, đọc **metadata** mà decorator gắn lên controller (path, method, `@Param`, `@Query`, `@Body`) và lên class DTO, rồi ghép thành một JSON theo đặc tả OpenAPI. Thông tin nào không để lại metadata lúc runtime thì không có trong tài liệu.

## 2. Mô tả DTO và endpoint

`design:type` mà TypeScript phát ra chỉ cho biết `Array` hoặc `Object`, không biết phần tử là gì, còn dấu `?` và union biến mất hoàn toàn. Vì vậy phải khai thêm:

```ts
export class CreateUserDto {
  @ApiProperty({ example: 'an@example.com' })
  email!: string;

  @ApiPropertyOptional({ minimum: 13 })
  age?: number;

  @ApiProperty({ enum: Role, enumName: 'Role' })   // enumName: tái dùng một schema Role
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

`@ApiBearerAuth()` và `addBearerAuth()` chỉ **mô tả** rằng endpoint cần token (và hiện nút Authorize trên UI); việc chặn request vẫn là của guard.

`PartialType`, `PickType`, `OmitType`, `IntersectionType` phải import từ `@nestjs/swagger`: bản của `@nestjs/mapped-types` sao chép rule validate nhưng không sao chép metadata của Swagger, nên schema rỗng.

Response phân trang generic (`Page<User>`) không tồn tại lúc runtime, cần helper:

```ts
export const ApiPaginated = <T extends Type>(model: T) =>
  applyDecorators(
    ApiExtraModels(model),          // đăng ký model vì không chỗ nào khác tham chiếu tới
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

Plugin là một **AST transformer** chạy lúc build: nó đọc kiểu TypeScript khi kiểu còn tồn tại, rồi chèn metadata tương đương `@ApiProperty` vào code JavaScript sinh ra. Nhờ vậy nó biết dấu `?`, giá trị mặc định, rule `class-validator` và comment. Mặc định chỉ xử lý DTO trong file `*.dto.ts`, `*.entity.ts`; đặt tên khác thì DTO hiện rỗng (hoặc đổi `dtoFileNameSuffix`).

- Đổi option thì xoá `dist` và build lại.
- Dùng SWC builder cần bật `--type-check`; monorepo phải sinh file metadata và `SwaggerModule.loadPluginMetadata()`.
- Plugin không chạy qua test runner (nó thuộc Nest CLI) nếu không cấu hình AST transformer, nên test so sánh spec có thể ra schema khác bản build.

Plugin chỉ sinh tài liệu. `ValidationPipe` mới là thứ từ chối dữ liệu sai; hai thứ có thể lệch nhau nếu bạn khai `@ApiProperty` tay mà không khai rule validate.

## 4. Standard Schema

```ts
const createCat = z.object({ name: z.string().describe('Tên mèo'), age: z.number().int().min(0) });

@Post()
create(@Body({ schema: createCat }) dto: z.infer<typeof createCat>) {}
```

Schema là object tồn tại lúc runtime nên dùng được cho cả validate (qua `StandardSchemaValidationPipe`, xem [bài 06](./06-validation-and-serialization.md)) lẫn tài liệu, không lệch nhau. Thư viện không tự xuất được JSON Schema thì khai `standardSchemaConverter` trong `SwaggerDocumentOptions`.

## 5. Dùng tài liệu

- Sinh client có kiểu cho frontend từ file JSON (`openapi-typescript`, `openapi-generator`). Đặt `operationId` ổn định (`operationIdFactory`) để tên hàm sinh ra không đổi khi refactor.
- So spec của nhánh hiện tại với bản đã phát hành trong CI để bắt thay đổi phá vỡ (xoá field, field mới bắt buộc).
- Import vào Postman/Insomnia.

> [!warning] Production
> Tài liệu lộ toàn bộ bề mặt API. **Guard global không áp cho route của `setup()`**, gồm UI, JSON và YAML. Chỉ gọi `setup()` ngoài production, hoặc đặt middleware xác thực trước cả ba path (đăng ký middleware trước `setup()`). Tắt UI (`ui: false`) vẫn để lại JSON.

Lỗi thường gặp: ❌ DTO hiện `{}` (thiếu plugin và `@ApiProperty`), dùng `interface` làm DTO, import mapped type từ `@nestjs/mapped-types` khi đang dùng Swagger.

## 6. Câu hỏi phỏng vấn

> [!question]- Làm tài liệu API trong Nest thế nào?
> `@nestjs/swagger`: `DocumentBuilder` + `SwaggerModule.setup`, DTO mô tả bằng CLI plugin, decorator hoặc Standard Schema.

> [!question]- Vì sao Swagger không tự đọc được kiểu TypeScript?
> Kiểu bị xoá khi biên dịch; lúc runtime chỉ còn metadata rất thô. Plugin đọc kiểu lúc build và ghi lại thành metadata.

> [!question]- Code-first khác design-first?
> Code-first sinh spec từ code (Nest mặc định theo hướng này), ít lệch. Design-first viết spec trước để thống nhất hợp đồng giữa các team.

## Tham khảo

- [OpenAPI introduction](https://docs.nestjs.com/openapi/introduction) · [CLI plugin](https://docs.nestjs.com/openapi/cli-plugin)
- [OpenAPI Specification](https://spec.openapis.org/oas/latest.html)

---

Bài trước: [WebSocket, microservices, CQRS](./15-websockets-microservices-cqrs.md) · Bài tiếp: [Testing](./17-testing.md)
