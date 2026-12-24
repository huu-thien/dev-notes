---
title: "TypeScript: validate dữ liệu lúc runtime"
status: done
---

# TypeScript: validate dữ liệu lúc runtime

> [!summary] Tóm tắt
> - Type không tồn tại lúc chạy. Compiler xoá toàn bộ khai báo kiểu khi emit, nên `as User` chỉ là lời khẳng định lúc compile, không kiểm tra gì.
> - Mọi dữ liệu từ bên ngoài (HTTP, file, env, database, message queue) có kiểu thật là `unknown`. Cần validate một lần tại ranh giới, rồi phần còn lại của code tin vào kiểu.
> - Schema library (Zod, Valibot, ArkType...) giữ **một nguồn** cho cả kiểm tra runtime lẫn kiểu compile, bằng cách suy ra kiểu từ schema. Đổi lại là code validation chạy mỗi lần nhận dữ liệu.
> - `class-validator` là cách truyền thống trong NestJS. DTO là class vì class có mặt lúc runtime; interface thì không.

## Mục lục

- [1. Vì sao type không kiểm được dữ liệu lúc chạy](#1-vì-sao-type-không-kiểm-được-dữ-liệu-lúc-chạy)
- [2. Type guard viết bằng tay](#2-type-guard-viết-bằng-tay)
- [3. Schema mini: cách library suy ra kiểu](#3-schema-mini-cách-library-suy-ra-kiểu)
- [4. Thư viện schema](#4-thư-viện-schema)
- [5. NestJS](#5-nestjs)
- [6. Biến môi trường](#6-biến-môi-trường)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao type không kiểm được dữ liệu lúc chạy

```ts
type User = { id: number; name: string };
const user = JSON.parse('{"id":"7"}') as User;
console.log(typeof user.id); // string
console.log(user.name); // undefined
```

Đoạn này compile không lỗi, và chạy cũng không ném exception. Lý do nằm ở ba bước:

1. `JSON.parse` trả về `any`. Nó không biết chuỗi đầu vào có hình dạng gì.
2. `as User` nói với compiler "tin tôi, đây là `User`". Compiler không kiểm tra, chỉ đổi kiểu của biểu thức trong lúc kiểm.
3. `type User = ...` không sinh ra dòng nào trong JavaScript. Khi chạy, không còn thông tin nào về `User`, nên không có gì để so sánh với `{"id":"7"}`.

Hệ quả là `user.id` là chuỗi `'7'` thay vì số, và `user.name` là `undefined`. Lỗi chỉ lộ ra ở một chỗ xa hơn, khi code khác dùng `user.name` và gặp `undefined`.

Quy tắc thực tế: mọi giá trị đi vào từ bên ngoài gán vào `unknown`, rồi kiểm tra bằng code hoặc schema trước khi dùng như kiểu cụ thể.

```mermaid
flowchart LR
    X["HTTP, file, env, DB, queue<br/>unknown"] --> V{"Validate"}
    V -- "sai" --> E["400 / log / dừng"]
    V -- "đúng" --> D["Domain code<br/>kiểu tin cậy được"]
```

## 2. Type guard viết bằng tay

Type guard là hàm trả về `v is T`. Khi hàm trả `true`, TypeScript thu hẹp kiểu của `v` thành `T` trong nhánh đó. Đây là cách duy nhất để thu hẹp `unknown` mà không dùng `as`.

```ts
type User = { id: number; name: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function isUser(v: unknown): v is User {
  return isRecord(v) && typeof v.id === 'number' && typeof v.name === 'string';
}

console.log(isUser({ id: 1, name: 'An' }), isUser({ id: '1' }), isUser(null)); // true false false
```

`isRecord` loại trừ `null` và mảng trước khi truy cập property. Nếu thiếu bước này, `typeof v.id` ném lỗi khi `v` là `null`.

Cách này ổn với vài kiểu nhỏ. Nhược điểm là kiểu `User` và hàm `isUser` viết hai lần. Khi thêm field `email` vào `User` mà quên sửa `isUser`, compiler không báo gì, vì nó không biết hai chỗ phải khớp nhau.

## 3. Schema mini: cách library suy ra kiểu

Để hiểu cách một schema library cho ra kiểu từ schema, viết một bản tối giản. Ý tưởng: mỗi schema là một **parser** có kiểu trả về. Kiểu của cả schema được suy ra từ kiểu của từng parser con.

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

Trace việc suy ra kiểu `User`:

1. `object({ id: num, name: str, tags: array(str) })` nhận object chứa các parser. Kiểu của `S` là `{ id: Parser<number>; name: Parser<string>; tags: Parser<string[]> }`.
2. Kiểu trả về của `object` là `Parser<{ [K in keyof S]: Infer<S[K]> }>`. Đây là mapped type: lặp qua từng key của `S`.
3. Với mỗi key, `Infer<S[K]>` mở parser bằng conditional type. `Parser<number> extends Parser<infer T>` cho `T = number`. Tương tự, `tags` cho `string[]`.
4. Kết quả: `{ id: number; name: string; tags: string[] }`.

Lúc chạy, `object` duyệt `Object.entries(shape)`, gọi từng parser với giá trị tương ứng, và ném lỗi có đường dẫn (`user.tags[1]`) khi sai. Chính parser làm việc kiểm tra, còn kiểu chỉ là phần phản chiếu của nó.

Hai điểm đáng chú ý:

- Kiểu `User` được **sinh ra từ** schema. Không có định nghĩa kiểu thứ hai để lệch nhau.
- Field thừa `isAdmin` không xuất hiện trong kết quả. Hàm `object` chỉ copy các key có trong `shape`. Đây là cách chặn mass assignment khi gán thẳng request body vào entity. Bản mini này chỉ copy, không lọc; thư viện thật có tuỳ chọn để báo lỗi hoặc giữ key thừa.

## 4. Thư viện schema

Ví dụ với Zod 4 (`npm install zod`). Đoạn này cần cài thư viện nên không chạy trực tiếp trong repo:

```ts skip
import * as z from 'zod';

const User = z.object({
  id: z.number().int().positive(),
  email: z.email(),
  role: z.enum(['admin', 'user']).default('user'),
});

type User = z.infer<typeof User>;          // kiểu output: role luôn có giá trị
type UserInput = z.input<typeof User>;     // kiểu input: role là optional

const result = User.safeParse(await res.json());
if (!result.success) {
  console.error(result.error.issues);      // có path và message từng lỗi
} else {
  result.data.email;                       // đã đúng kiểu
}
```

Zod lưu kiểu trong schema object qua các thuộc tính chỉ có ở mức kiểu (`z.infer` và `z.input` đọc chúng). Giá trị runtime là các hàm kiểm tra. Cơ chế giống schema mini ở mục 3, nhưng đầy đủ hơn: hỗ trợ `default`, transform, refinement và thông báo lỗi.

Phân biệt `z.infer` và `z.input` quan trọng khi có `default` hoặc transform. `z.infer` là kiểu sau khi parse, còn `z.input` là kiểu dữ liệu đầu vào được phép. Ví dụ `role` là optional ở input nhưng bắt buộc ở output.

Các cách parse và cách báo lỗi:

| Cách | Khi lỗi |
|---|---|
| `parse` | Ném `ZodError` |
| `safeParse` | Trả `{ success: false, error }`, không ném |
| `parseAsync`, `safeParseAsync` | Bắt buộc khi schema có refinement hoặc transform async |

Đối với object, `z.object` mặc định loại bỏ key lạ khỏi kết quả. `z.strictObject` ném lỗi khi có key lạ. Tài liệu Zod 4 xác nhận `z.email()` là bộ kiểm email cấp top-level.

| Thư viện | Đặc điểm |
|---|---|
| Zod | Phổ biến, API dạng chain |
| Valibot | Dạng hàm rời, thiết kế để bundle nhỏ |
| ArkType | Cú pháp gần với kiểu TypeScript |
| class-validator | Decorator trên class, quen thuộc trong NestJS |
| Ajv | Theo chuẩn JSON Schema |

**Standard Schema** là interface chung, được gắn qua thuộc tính `~standard`, mà nhiều thư viện cài đặt. Framework nhận schema theo chuẩn này mà không cần biết đó là Zod hay Valibot.

### Trade-off

| Ưu điểm | Đánh đổi |
|---|---|
| Một nguồn cho kiểu và kiểm tra, không lệch nhau | Code validation chạy mỗi lần nhận dữ liệu, có chi phí CPU |
| Lỗi có path và message, dễ hiển thị | Bundle lớn hơn, nhất là với thư viện nhiều tính năng |
| Kiểu suy ra có thể rất phức tạp, khó đọc khi lỗi | Type error của schema lồng sâu thường dài và khó đọc |
| Phân biệt input và output rõ ràng | Schema không tự đồng bộ với API ngoài. Nếu API đổi, schema phải đổi theo |

Khi có OpenAPI, sinh schema hoặc client từ spec thường an toàn hơn viết tay, vì nguồn sự thật nằm ở spec của bên cung cấp.

## 5. NestJS

Cách truyền thống dùng DTO là **class**, vì class có mặt lúc runtime để `ValidationPipe` đọc decorator metadata. Interface bị xoá khi compile nên không dùng được cho DTO.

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
  forbidNonWhitelisted: true,   // hoặc báo lỗi thay vì bỏ
  transform: true,              // biến plain object thành instance DTO
}));
```

Trace một request `POST /users` với body `{ email: 'x', age: 12, admin: true }`:

1. `ValidationPipe` nhận body dạng plain object và dùng `transform` để tạo instance `CreateUserDto`.
2. `class-validator` chạy các decorator trên từng property: `email` sai định dạng, `age` nhỏ hơn 18.
3. `whitelist` loại `admin` vì nó không có decorator nào trong DTO. Nếu bật `forbidNonWhitelisted`, bước này báo lỗi thay vì bỏ.
4. Lỗi được gom và trả về 400. Controller không được gọi.

NestJS 12 có hướng schema-first, nhưng bài này chưa xác minh chi tiết trên tài liệu chính thức. Nếu dùng, kiểm tra cấu hình pipe trong tài liệu của phiên bản đang cài.

## 6. Biến môi trường

`process.env.X` luôn có kiểu `string | undefined`. Kiểu này không cho biết biến có tồn tại hay không, hay có đúng định dạng không. Cách làm tốt là đọc và kiểm tra tất cả biến ở một chỗ, và dừng ngay khi khởi động nếu thiếu.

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

Hai chi tiết đáng chú ý. `Boolean('false')` là `true` vì mọi chuỗi không rỗng đều truthy, nên phải so sánh `=== 'true'`. `Number(undefined ?? 3000)` là `3000`, nhưng `Number('abc')` là `NaN`, và `Number.isInteger(NaN)` là `false`, nên hàm bắt được cả hai trường hợp.

Sau khi `loadConfig` trả về, các phần khác của app nhận `databaseUrl` là `string` chắc chắn, không cần kiểm tra lại.

## 7. Lỗi thường gặp

| ❌ | ✅ | Lý do |
|---|---|---|
| `(await res.json()) as User` | Gán `unknown` rồi parse bằng schema | `as` không kiểm tra gì lúc chạy |
| Khai báo `interface` và schema riêng | `type User = z.infer<typeof UserSchema>` | Hai nguồn sẽ lệch nhau |
| Validate lặp ở mọi tầng | Validate ở ranh giới | Mỗi tầng validate làm chậm và dễ bỏ sót |
| `Boolean(env.FLAG)` | `env.FLAG === 'true'` | Chuỗi `'false'` là truthy |
| `Number(query.page)` không kiểm tra | Kiểm tra `Number.isInteger`, giới hạn trên dưới | `Number('')` là `0`, `Number('abc')` là `NaN` |
| Trả chi tiết lỗi nội bộ cho client | Trả field và thông báo, log phần còn lại | Stack trace và SQL lộ cấu trúc hệ thống |
| `Object.assign(entity, body)` | Chỉ lấy field đã validate | Body có thể chứa field không được phép đổi |

> [!warning] `res.ok` cũng phải kiểm tra
> `fetch` không ném khi gặp 404 hoặc 500. Nó chỉ ném khi lỗi mạng. Phải kiểm tra `res.ok` hoặc `res.status` trước khi parse, nếu không sẽ parse thân lỗi như thể là dữ liệu hợp lệ.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao TypeScript không tự validate request body?
> Kiểu bị xoá khi emit, lúc chạy không còn thông tin nào để so với dữ liệu thật. Compiler chỉ kiểm tra code tĩnh.

> [!question]- Làm sao để kiểu và validator không lệch nhau?
> Sinh kiểu từ schema (`z.infer`), hoặc dùng class có decorator validate làm cả kiểu lẫn validator. Hai cách đều giữ một nguồn sự thật.

> [!question]- Schema library suy ra kiểu thế nào?
> Mỗi parser có kiểu trả về. Object schema là mapped type lặp qua key và dùng conditional type với `infer` để mở từng parser con. Lúc chạy, cùng schema đó kiểm tra dữ liệu.

> [!question]- Validate ở đâu?
> Ở ranh giới hệ thống: controller hoặc pipe, consumer của queue, chỗ đọc file và env, và response của service ngoài.

## Tham khảo

- [Zod: API](https://zod.dev/api)
- [Standard Schema](https://standardschema.dev/)
- [NestJS: Validation](https://docs.nestjs.com/techniques/validation)
- [Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)

Bài trước: [Decorators](11-decorators.md) · Bài sau: [Mẫu và anti-pattern](13-patterns-and-anti-patterns.md)
