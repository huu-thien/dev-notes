---
title: "NestJS: validation và serialization"
status: done
---

# Validation và serialization

> [!summary] Tóm tắt
> - Kiểu TypeScript **không kiểm tra gì lúc runtime**. Dữ liệu từ ngoài phải được validate.
> - Hai hướng: `ValidationPipe` + `class-validator` (DTO là class), hoặc **Standard Schema** (Zod, Valibot, ArkType) + `StandardSchemaValidationPipe` (mới từ NestJS 12).
> - Serialization là chiều ra: lọc trường nhạy cảm bằng `ClassSerializerInterceptor` hoặc `StandardSchemaSerializerInterceptor`.
> - Áp dụng: NestJS 12, class-validator 0.15.x, zod 4.x.

## Mục lục

- [1. Vì sao cần](#1-vì-sao-cần)
- [2. ValidationPipe và class-validator](#2-validationpipe-và-class-validator)
- [3. Object lồng, mảng, mapped types](#3-object-lồng-mảng-mapped-types)
- [4. Standard Schema với Zod](#4-standard-schema-với-zod)
- [5. Chọn cách nào](#5-chọn-cách-nào)
- [6. Serialization](#6-serialization)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần

```ts
@Post()
create(@Body() dto: { age: number; role?: string }) {
  // Client gửi {"age": "abc", "isAdmin": true} → vẫn vào đây, TypeScript không chặn được
}
```

Nền tảng: [validate lúc runtime trong TypeScript](../../02-languages/typescript/12-runtime-validation.md).

## 2. ValidationPipe và class-validator

```bash
npm i class-validator class-transformer
```

```ts
// main.ts
app.useGlobalPipes(
  new ValidationPipe({
    whitelist: true,              // bỏ field không có decorator
    forbidNonWhitelisted: true,   // thay vì bỏ thì trả 400
    transform: true,              // tạo instance của DTO, ép kiểu tham số primitive
  }),
);
```

```ts
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email!: string;

  @IsString()
  @Length(8, 72)
  password!: string;

  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(120)
  age?: number;
}

export class ListUsersQuery {
  @Type(() => Number)   // query là chuỗi
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
```

`POST /users` với `{"email":"x","password":"1","isAdmin":true}` trả `400`, `message` là mảng lỗi cho từng field. Option `errorFormat: 'grouped'` (NestJS 12) trả object theo đường dẫn property thay vì danh sách phẳng.

### ValidationPipe làm gì với một tham số

Pipe đọc `metadata.metatype`, chính là kiểu lấy từ `design:paramtypes` của method:

1. Metatype là `String`, `Number`, `Boolean`, `Array`, `Object`... (hoặc không có) thì **không validate**. `interface` và `Partial<Dto>` rơi vào `Object`, nên lọt qua mà không báo gì.
2. Nếu là class: `plainToInstance` tạo instance, chạy `@Type` và `@Transform`.
3. `class-validator` kiểm tra instance đó; `whitelist` loại hoặc từ chối property không có decorator.
4. `transform: true` thì handler nhận instance; `false` thì nhận object thường.

Với input `{"email":"  A@X.COM ","password":"12345678"}`: sau bước 2 `email` là `a@x.com`, nên `@IsEmail()` kiểm tra giá trị **đã** trim.

Ở bước 1, `transform: true` vẫn ép kiểu primitive cho `@Param('x')` và `@Query('x')` có tên, và ép rất thô:

| Khai báo | Input | Handler nhận |
|---|---|---|
| `@Query('page') page: number` | `?page=abc` | `NaN`, không có lỗi |
| `@Query('page') page: number` | thiếu | `undefined` |
| `@Query('active') active: boolean` | `?active=yes` | `false` (chỉ `'true'` thành `true`) |
| `@Query('active', ParseBoolPipe)` | `?active=yes` | `false`: global pipe đã đổi trước, `ParseBoolPipe` không còn thấy `'yes'` |

Muốn input sai bị trả `400`, gom query vào một DTO class có `@IsInt()`, `@IsBoolean()` và `@Transform` tường minh, hoặc không bật `transform` cho tham số primitive.

Tuỳ biến lỗi:

```ts
new ValidationPipe({
  exceptionFactory: (errors) =>
    new UnprocessableEntityException(
      errors.map((e) => ({ field: e.property, rules: Object.keys(e.constraints ?? {}) })),
    ),
});
```

## 3. Object lồng, mảng, mapped types

```ts
export class OrderItemDto {
  @IsUUID() productId!: string;
  @IsInt() @Min(1) qty!: number;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)          // thiếu @Type thì item không được validate đúng
  items!: OrderItemDto[];
}
```

Body là **mảng** ở cấp cao nhất: generic bị xoá lúc compile nên phải dùng `ParseArrayPipe`:

```ts
@Post('bulk')
bulk(@Body(new ParseArrayPipe({ items: CreateUserDto })) dtos: CreateUserDto[]) {}
```

Sinh DTO phái sinh, giữ nguyên rule:

```ts
import { PartialType, PickType, OmitType, IntersectionType } from '@nestjs/mapped-types';
// Nếu dùng Swagger, import từ '@nestjs/swagger' để giữ metadata OpenAPI

export class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ['email'] as const)) {}
export class CredentialsDto extends PickType(CreateUserDto, ['email', 'password'] as const) {}
```

## 4. Standard Schema với Zod

[Standard Schema](https://standardschema.dev/) là interface chung của các thư viện validate. NestJS 12 cho gắn schema ngay ở decorator:

```ts
// main.ts
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

```ts
import { z } from 'zod';

export const createCatSchema = z.strictObject({   // strictObject: field lạ là lỗi
  name: z.string().trim().min(1).max(50),
  age: z.number().int().min(0).max(40),
});
export type CreateCatDto = z.infer<typeof createCatSchema>;

@Controller('cats')
export class CatsController {
  @Post()
  create(@Body({ schema: createCatSchema }) dto: CreateCatDto) {
    return dto;
  }

  @Get(':id')
  findOne(@Param('id', { schema: z.coerce.number().int().positive() }) id: number) {
    return { id };
  }
}
```

- Tham số **không** có `schema` đi qua pipe nguyên vẹn.
- Option `transform` mặc định `true`: handler nhận giá trị schema trả ra (đã trim, đã coerce, đã áp default).
- `z.object()` mặc định **bỏ** key lạ; `z.strictObject()` báo lỗi.

## 5. Chọn cách nào

| | class-validator | Standard Schema (Zod…) |
|---|---|---|
| DTO | Class + decorator | Schema, kiểu suy ra bằng `z.infer` |
| Kiểu và rule | Viết hai lần (field + decorator), có thể lệch | Một nguồn duy nhất |
| Dùng chung với frontend | Khó | Dễ |
| Union, refine phức tạp | Vất vả | Tốt |
| Hệ sinh thái Nest | Lâu đời, mapped types, Swagger CLI plugin | Mới trong core (v12); Swagger đọc được schema |

Cả hai đều được hỗ trợ. Trong một project nên chọn một cách làm chính.

Khác biệt đến từ cơ chế: class-validator dựa vào `design:paramtypes` và metadata decorator, nên đổi kiểu field mà quên đổi decorator thì compiler không báo. Với Standard Schema, schema được truyền thẳng vào decorator dưới dạng giá trị, pipe chỉ gọi hàm validate chuẩn của nó, còn kiểu TypeScript suy ra từ cùng schema.

## 6. Serialization

❌ Trả thẳng entity: lộ `passwordHash`.

**Cách class-transformer:**

```ts
export class UserEntity {
  id!: number;
  email!: string;

  @Exclude()
  passwordHash!: string;

  constructor(partial: Partial<UserEntity>) {
    Object.assign(this, partial);
  }
}

@UseInterceptors(ClassSerializerInterceptor)
@Get(':id')
async findOne(@Param('id', ParseIntPipe) id: number) {
  return new UserEntity(await this.users.findOne(id));  // phải là instance, hoặc dùng @SerializeOptions({ type })
}
```

`ClassSerializerInterceptor` chạy ở chiều về: nó gọi `instanceToPlain` trên giá trị handler trả ra, và quy tắc `@Exclude()` được tra theo **class của object**. Một object literal (kết quả `getRawMany`, spread `{ ...user }`, document `lean()`) không có class nên `passwordHash` đi thẳng ra ngoài, không lỗi, không cảnh báo. Đây là denylist: thêm cột nhạy cảm mới mà quên `@Exclude()` là lộ.

**Cách schema** (danh sách cho phép, an toàn hơn):

```ts
const userResponse = z.object({ id: z.number(), email: z.string() });

@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: userResponse })
@Get()
findAll() {
  return this.users.findAll();  // với mảng, schema áp cho TỪNG phần tử
}
```

`passwordHash` không có trong schema nên không ra ngoài. Đăng ký toàn app:

```ts
app.useGlobalInterceptors(new StandardSchemaSerializerInterceptor(app.get(Reflector)));
```

Không áp dụng cho `null`, primitive, `StreamableFile` và handler không khai schema.

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| DTO là `interface` rồi mong `ValidationPipe` kiểm tra | Dùng class hoặc schema |
| `import type { CreateUserDto }` trong controller | Import giá trị, pipe cần class lúc runtime |
| Không bật `whitelist` → client gán được `role: 'admin'` (mass assignment) | `whitelist` + `forbidNonWhitelisted`, hoặc `strictObject` |
| Quên `@Type()` cho nested | Thêm `@ValidateNested` và `@Type` |
| `enableImplicitConversion` rồi `"false"` thành `true` | Chuyển đổi tường minh bằng `@Transform` hoặc `ParseBoolPipe` |
| Không giới hạn độ dài chuỗi và mảng | `@Length`, `@ArrayMaxSize`, giới hạn body size |

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao DTO phải là class khi dùng ValidationPipe?
> Interface và type bị xoá khi compile; class còn tồn tại lúc runtime và mang metadata của decorator. Generic cũng bị xoá nên `T[]` cần `ParseArrayPipe`.

> [!question]- whitelist và forbidNonWhitelisted khác nhau?
> `whitelist` âm thầm loại field thừa; thêm `forbidNonWhitelisted` thì trả lỗi.

> [!question]- Chặn lộ password trong response thế nào?
> Trả response DTO/schema riêng (allowlist) hoặc `@Exclude()` + `ClassSerializerInterceptor`; tốt hơn nữa là không `select` cột đó.

## Tham khảo

- [Validation](https://docs.nestjs.com/application/validation)
- [Serialization](https://docs.nestjs.com/application/serialization)
- [class-validator](https://github.com/typestack/class-validator) · [Zod](https://zod.dev/)

---

Bài trước: [Request lifecycle](./05-request-lifecycle.md) · Bài tiếp: [Configuration và logging](./07-configuration-and-logging.md)
