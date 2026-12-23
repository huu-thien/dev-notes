---
title: "TypeScript: validate dữ liệu lúc runtime"
status: done
---

# TypeScript: validate dữ liệu lúc runtime

> [!summary] Tóm tắt 30 giây
> - Kiểu bị xoá khi chạy. Mọi dữ liệu **từ bên ngoài** (HTTP, file, env, database, message queue) là `unknown`.
> - Validate **một lần tại ranh giới**, bên trong tin vào kiểu.
> - Dùng schema (Zod, Valibot, ArkType…) để có **một nguồn** cho cả kiểm tra lẫn kiểu; NestJS truyền thống dùng `class-validator`.
> - `as T` không phải là validate.

## Mục lục

- [1. Vấn đề](#1-vấn-đề)
- [2. Viết type guard bằng tay](#2-viết-type-guard-bằng-tay)
- [3. Schema mini tự viết](#3-schema-mini-tự-viết)
- [4. Thư viện schema](#4-thư-viện-schema)
- [5. NestJS](#5-nestjs)
- [6. Biến môi trường](#6-biến-môi-trường)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vấn đề

```ts
type User = { id: number; name: string };
const user = JSON.parse('{"id":"7"}') as User;
console.log(typeof user.id); // string
console.log(user.name); // undefined
```

Compiler hoàn toàn hài lòng. Lỗi sẽ nổ ở một nơi xa hơn, khó truy.

```mermaid
flowchart LR
    X["HTTP, file, env, DB, queue<br/>unknown"] --> V{"Validate"}
    V -- "sai" --> E["400 / log / dừng"]
    V -- "đúng" --> D["Domain code<br/>kiểu tin cậy được"]
```

## 2. Viết type guard bằng tay

```ts
type User = { id: number; name: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function isUser(v: unknown): v is User {
  return isRecord(v) && typeof v.id === 'number' && typeof v.name === 'string';
}

console.log(isUser({ id: 1, name: 'An' }), isUser({ id: '1' }), isUser(null)); // true false false
```

Ổn cho vài kiểu nhỏ. Nhược điểm: kiểu và hàm kiểm tra viết hai lần, dễ lệch; thêm field vào `User` mà quên sửa guard thì compiler không báo.

## 3. Schema mini tự viết

Hiểu cách thư viện suy ra kiểu từ schema: viết bản tối giản.

```ts
type Parser<T> = (v: unknown, path: string) => T;
type Infer<P> = P extends Parser<infer T> ? T : never;

const str: Parser<string> = (v, p) => {
  if (typeof v !== 'string') throw new Error(`${p}: cần string`);
  return v;
};
const num: Parser<number> = (v, p) => {
  if (typeof v !== 'number' || Number.isNaN(v)) throw new Error(`${p}: cần number`);
  return v;
};
const array = <T>(item: Parser<T>): Parser<T[]> => (v, p) => {
  if (!Array.isArray(v)) throw new Error(`${p}: cần array`);
  return v.map((x, i) => item(x, `${p}[${i}]`));
};
const object = <S extends Record<string, Parser<unknown>>>(shape: S): Parser<{ [K in keyof S]: Infer<S[K]> }> =>
  (v, p) => {
    if (typeof v !== 'object' || v === null) throw new Error(`${p}: cần object`);
    const out: Record<string, unknown> = {};
    for (const [k, parse] of Object.entries(shape)) {
      out[k] = parse((v as Record<string, unknown>)[k], `${p}.${k}`);
    }
    return out as { [K in keyof S]: Infer<S[K]> };
  };

const userSchema = object({ id: num, name: str, tags: array(str) });
type User = Infer<typeof userSchema>;

const ok: User = userSchema({ id: 1, name: 'An', tags: [], isAdmin: true }, 'user');
console.log(JSON.stringify(ok)); // {"id":1,"name":"An","tags":[]}

try {
  userSchema({ id: 1, name: 'An', tags: ['a', 2] }, 'user');
} catch (e) {
  console.log((e as Error).message); // user.tags[1]: cần string
}
```

Hai điểm đáng chú ý: kiểu `User` **sinh ra từ** schema; field thừa (`isAdmin`) bị loại, nên chặn được mass assignment.

## 4. Thư viện schema

Ví dụ với Zod 4 (`npm install zod`):

```ts skip
import * as z from 'zod';

const User = z.object({
  id: z.number().int().positive(),
  email: z.email(),
  role: z.enum(['admin', 'user']).default('user'),
});

type User = z.infer<typeof User>;          // kiểu output
type UserInput = z.input<typeof User>;     // kiểu input: role là optional

const result = User.safeParse(await res.json());
if (!result.success) {
  console.error(result.error.issues);      // có path và message từng lỗi
} else {
  result.data.email;                       // đã đúng kiểu
}
```

| Cách | Khi lỗi |
|---|---|
| `parse` | Ném `ZodError` |
| `safeParse` | Trả `{ success: false, error }` |
| `parseAsync`, `safeParseAsync` | Khi schema có refinement async |

`z.object` mặc định loại key lạ; `z.strictObject` báo lỗi khi có key lạ. Từ Zod 4, `z.email()` thay cho `z.string().email()` (deprecated).

| Thư viện | Đặc điểm |
|---|---|
| Zod | Phổ biến, API dạng chain |
| Valibot | Dạng hàm rời, bundle nhỏ |
| ArkType | Cú pháp giống kiểu TypeScript |
| class-validator | Decorator trên class, quen thuộc trong NestJS |
| Ajv | Theo chuẩn JSON Schema |

**Standard Schema** là interface chung (thuộc tính `~standard`) mà nhiều thư viện cài đặt, giúp framework nhận schema mà không phụ thuộc thư viện cụ thể.

## 5. NestJS

Cách truyền thống: DTO là **class** (interface bị xoá nên không dùng được).

```ts skip
import { IsEmail, IsInt, Min } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsInt()
  @Min(18)
  age!: number;
}

app.useGlobalPipes(new ValidationPipe({
  whitelist: true,              // bỏ field không khai báo
  forbidNonWhitelisted: true,   // hoặc báo lỗi
  transform: true,              // biến plain object thành instance DTO
}));
```

NestJS 12 thêm hướng schema-first:

```ts skip
@Post()
create(@Body({ schema: createUserSchema }) body: CreateUserDto) {}

// bắt buộc: option schema chỉ gắn metadata, pipe mới thực sự validate
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

## 6. Biến môi trường

`process.env.X` luôn là `string | undefined`. Đọc và kiểm tra một chỗ, **dừng sớm** khi khởi động.

```ts
function loadConfig(env: Record<string, string | undefined>) {
  const required = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Thiếu biến môi trường ${k}`);
    return v;
  };
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new Error('PORT không hợp lệ');
  return { databaseUrl: required('DATABASE_URL'), port, debug: env.DEBUG === 'true' } as const;
}

console.log(loadConfig({ DATABASE_URL: 'pg://x', DEBUG: 'false' }).debug); // false
console.log(Boolean('false')); // true
try { loadConfig({}); } catch (e) { console.log((e as Error).message); } // in: Thiếu biến môi trường DATABASE_URL
```

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `(await res.json()) as User` | Gán `unknown` rồi parse bằng schema |
| Khai báo `interface` và schema riêng | `type User = z.infer<typeof UserSchema>` |
| Validate lặp ở mọi tầng | Validate ở ranh giới |
| `Boolean(env.FLAG)` | `env.FLAG === 'true'` |
| `Number(query.page)` không kiểm tra | Kiểm tra `Number.isInteger`, giới hạn trên dưới |
| Trả chi tiết lỗi nội bộ cho client | Trả field và thông báo, log phần còn lại |
| `Object.assign(entity, body)` | Chỉ lấy field đã validate |

> [!warning] `res.ok` cũng phải kiểm tra
> `fetch` không ném khi gặp 404/500. Kiểm tra status trước khi parse.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao TypeScript không tự validate request body?
> Kiểu bị xoá khi emit, lúc chạy không còn thông tin để so.

> [!question]- Làm sao để kiểu và validator không lệch?
> Sinh kiểu từ schema (`z.infer`), hoặc dùng class có decorator validate làm luôn kiểu.

> [!question]- Validate ở đâu?
> Ở ranh giới hệ thống: controller/pipe, consumer của queue, chỗ đọc file và env, response của service ngoài.

## Tham khảo

- [Zod](https://zod.dev/)
- [Standard Schema](https://standardschema.dev/)
- [NestJS: Validation](https://docs.nestjs.com/techniques/validation)

Bài trước: [Decorators](11-decorators.md) · Bài sau: [Mẫu và anti-pattern](13-patterns-and-anti-patterns.md)
