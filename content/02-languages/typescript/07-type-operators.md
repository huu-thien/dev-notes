---
title: "TypeScript: keyof, mapped, conditional và template literal type"
status: done
---

# TypeScript: keyof, mapped, conditional và template literal type

> [!summary] Tóm tắt 30 giây
> - `typeof` lấy kiểu từ giá trị, `keyof` lấy union các key, `T[K]` lấy kiểu của thuộc tính.
> - **Mapped type** lặp qua key; **conditional type** là if/else ở mức kiểu; `infer` bắt một phần của kiểu ra biến.
> - **Template literal type** ghép chuỗi ở mức kiểu.
> - `as const` giữ literal và readonly; `satisfies` kiểm tra mà không làm mất kiểu suy luận.

## Mục lục

- [1. keyof](#1-keyof)
- [2. typeof](#2-typeof)
- [3. Indexed access](#3-indexed-access)
- [4. Mapped type](#4-mapped-type)
- [5. Conditional type](#5-conditional-type)
- [6. infer](#6-infer)
- [7. Template literal type](#7-template-literal-type)
- [8. as const và satisfies](#8-as-const-và-satisfies)
- [9. Kiểu đệ quy](#9-kiểu-đệ-quy)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. keyof

```ts
interface Person { name: string; age: number; city: string }
type PersonKeys = keyof Person; // kiểu: "name" | "age" | "city"

function getProperty(obj: Person, key: keyof Person) {
  return obj[key];
}
const p: Person = { name: 'John', age: 30, city: 'New York' };
getProperty(p, 'name');
getProperty(p, 'address'); // ❌ TS2345
```

Với index signature:

```ts
type A = keyof { [k: string]: number }; // kiểu: string | number
type B = keyof { [k: number]: string }; // kiểu: number
type C = keyof ({ a: 1; b: 2 } | { b: 3; c: 4 }); // kiểu: "b"
```

`A` có `number` vì JavaScript đổi key số thành chuỗi. `keyof` của union chỉ còn key chung.

`Object.keys` trả `string[]`, không phải `(keyof T)[]`, vì object lúc runtime có thể có nhiều key hơn kiểu khai báo:

```ts
const p = { a: 1, b: 2 };
for (const k of Object.keys(p)) {
  p[k]; // ❌ TS7053
}
```

## 2. typeof

Trong vị trí kiểu, `typeof` lấy kiểu của biến, hàm, thuộc tính.

```ts
const config = { host: 'localhost', port: 5432 };
type Config = typeof config; // kiểu: { host: string; port: number }

function makeUser() { return { id: 1, name: 'An' }; }
type User = ReturnType<typeof makeUser>; // kiểu: { id: number; name: string }
```

Chỉ áp dụng cho tên biến hoặc thuộc tính, không cho biểu thức bất kỳ: `typeof makeUser()` sai cú pháp.

## 3. Indexed access

```ts
type User = { id: number; profile: { name: string }; tags: string[] };
type Id = User['id']; // kiểu: number
type Name = User['profile']['name']; // kiểu: string
type Tag = User['tags'][number]; // kiểu: string
type V = User[keyof User]; // kiểu: number | { name: string } | string[]
type X = User['missing']; // ❌ TS2339
```

Mẫu rất hay dùng: union từ mảng hằng.

```ts
const ROLES = ['admin', 'editor', 'viewer'] as const;
type Role = (typeof ROLES)[number]; // kiểu: "admin" | "editor" | "viewer"

const isRole = (s: string): s is Role => (ROLES as readonly string[]).includes(s);
console.log(isRole('admin'), isRole('root')); // true false
```

Một nguồn duy nhất cho cả giá trị runtime lẫn kiểu.

## 4. Mapped type

```ts
type Flags<T> = { [K in keyof T]: boolean };
type F = Flags<{ a: string; b: number }>; // kiểu: { a: boolean; b: boolean }

type Lang = { [K in 'vi' | 'en']: string }; // kiểu: { vi: string; en: string }
```

### Modifier: thêm và bỏ readonly, ?

```ts
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Concrete<T> = { [K in keyof T]-?: T[K] };

type M = Mutable<{ readonly a: number }>; // kiểu: { a: number }
type C = Concrete<{ a?: number }>; // kiểu: { a: number }
```

Mapped type dạng `[K in keyof T]` (homomorphic) **giữ nguyên** `readonly` và `?` của `T`.

### Đổi tên và lọc key bằng as

```ts
type Getters<T> = {
  [K in keyof T & string as `get${Capitalize<K>}`]: () => T[K];
};
type G = Getters<{ name: string; age: number }>;
declare const g: G;
const n = g.getName(); // kiểu: string

type OnlyStrings<T> = { [K in keyof T as T[K] extends string ? K : never]: T[K] };
type S = OnlyStrings<{ a: string; b: number; c: string }>;
type SK = keyof S; // kiểu: "a" | "c"
```

Key bị ánh xạ thành `never` sẽ biến mất.

## 5. Conditional type

```ts
type IsString<T> = T extends string ? 'yes' : 'no';
type A = IsString<'a'>; // kiểu: "yes"
type B = IsString<42>; // kiểu: "no"
```

### Distributive

Khi `T` là tham số kiểu **đứng trần** và nhận một union, điều kiện áp cho **từng thành viên** rồi gộp lại.

```ts
type ToArray<T> = T extends unknown ? T[] : never;
type ToArrayOne<T> = [T] extends [unknown] ? T[] : never;

type A = ToArray<string | number>; // kiểu: string[] | number[]
type B = ToArrayOne<string | number>; // kiểu: (string | number)[]
```

Bọc `[T]` để tắt phân phối. Hệ quả dễ gây bối rối: union rỗng `never` phân phối ra `never`.

```ts
type IsNever<T> = T extends never ? true : false;
type Wrong = IsNever<never>; // kiểu: never

type IsNever2<T> = [T] extends [never] ? true : false;
type Right = IsNever2<never>; // kiểu: true
```

> [!note] TS 7.1
> Trong mỗi nhánh, tham số kiểu đang được phân phối được coi là một kiểu hẹp riêng, nên một số phép gán trước đây được chấp nhận nay có thể báo lỗi.

## 6. infer

`infer X` đặt tên cho phần kiểu cần bắt ra, chỉ dùng trong vế `extends`.

```ts
type ElementOf<T> = T extends readonly (infer E)[] ? E : never;
type Unwrap<T> = T extends Promise<infer V> ? Unwrap<V> : T;
type Args<T> = T extends (...a: infer P) => any ? P : never;
type First<T> = T extends [infer H extends string, ...unknown[]] ? H : never;

type A = ElementOf<number[]>; // kiểu: number
type B = Unwrap<Promise<Promise<string>>>; // kiểu: string
type C = Args<(a: number, b: string) => void>; // kiểu: [a: number, b: string]
type D = First<['x', 1]>; // kiểu: "x"
type E = First<[1, 'x']>; // kiểu: never
```

## 7. Template literal type

```ts
type Lang = 'vi' | 'en';
type Page = 'home' | 'about';
type Route = `/${Lang}/${Page}`; // kiểu: "/vi/home" | "/vi/about" | "/en/home" | "/en/about"

const r: Route = '/vi/home';
const bad: Route = '/fr/home'; // ❌ TS2322

type Px = `${number}px`;
const w: Px = '10px';
const h: Px = 'tenpx'; // ❌ TS2322
```

Có sẵn `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize`.

Kết hợp `infer` để phân tích chuỗi, ví dụ lấy tham số của route:

```ts
type Params<S extends string> =
  S extends `${string}:${infer P}/${infer Rest}` ? P | Params<Rest>
  : S extends `${string}:${infer P}` ? P
  : never;

type P = Params<'/users/:userId/orders/:orderId'>; // kiểu: "userId" | "orderId"

function build<S extends string>(path: S, params: Record<Params<S>, string>): string {
  return path.replace(/:(\w+)/g, (_, k) => (params as Record<string, string>)[k]!);
}
console.log(build('/users/:id', { id: '7' })); // /users/7
build('/users/:id', {}); // ❌ TS2741
```

Số tổ hợp nhân lên rất nhanh; union quá lớn sẽ báo `TS2590` và làm chậm editor.

## 8. as const và satisfies

### as const

Biến literal thành kiểu hẹp nhất: không widening, object `readonly`, array thành `readonly` tuple.

```ts
const a = { method: 'GET', codes: [200, 201] };
const b = { method: 'GET', codes: [200, 201] } as const;
type A = typeof a; // kiểu: { method: string; codes: number[] }
type B = typeof b; // kiểu: { readonly method: "GET"; readonly codes: readonly [200, 201] }
b.method = 'PUT'; // ❌ TS2540
```

Chỉ có tác dụng lúc compile; object vẫn sửa được lúc runtime.

### satisfies

`expr satisfies T` (TS 4.9) kiểm tra `expr` khớp `T` nhưng **giữ kiểu suy luận** của `expr`.

```ts
type Color = string | [number, number, number];

const a: Record<string, Color> = { red: [255, 0, 0], green: '#0f0' };
a.green!.toUpperCase(); // ❌ TS2339

const b = { red: [255, 0, 0], green: '#0f0' } satisfies Record<string, Color>;
console.log(b.green.toUpperCase()); // #0F0
console.log(b.red[0]); // 255
b.blue; // ❌ TS2339

const c = { rde: [1, 2, 3] } satisfies Record<'red', Color>; // ❌ TS2353
```

| Cách viết | Bắt lỗi sai | Kiểu của biến |
|---|---|---|
| `const x: T = v` | Có | `T` (mất chi tiết) |
| `const x = v satisfies T` | Có | Suy luận từ `v` |
| `const x = v as T` | Gần như không | `T` |
| `const x = v as const satisfies T` | Có | Literal, readonly |

```ts
type Route = { path: string; auth: boolean };
const routes = [
  { path: '/', auth: false },
  { path: '/me', auth: true },
] as const satisfies readonly Route[];

type Path = (typeof routes)[number]['path']; // kiểu: "/" | "/me"
```

## 9. Kiểu đệ quy

```ts
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

type DeepReadonly<T> = T extends (...a: any[]) => any ? T
  : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

declare const c: DeepReadonly<{ db: { hosts: string[] } }>;
c.db.hosts.push('x'); // ❌ TS2339

const ok: Json = { a: [1, { b: null }] };
const no: Json = { d: new Date() }; // ❌ TS2322
```

## 10. Lỗi thường gặp

```ts
const handlers = { a: () => 1, b: () => 2 };
declare const key: string;

// ❌ ép kiểu cho qua
handlers[key as keyof typeof handlers]();

// ✅ kiểm tra thật
const isKey = (k: string): k is keyof typeof handlers => Object.hasOwn(handlers, k);
if (isKey(key)) handlers[key]();
```

Đừng viết kiểu quá thông minh: conditional lồng nhiều tầng làm thông báo lỗi khó đọc và type-check chậm. Nếu overload hoặc hai kiểu tường minh đủ dùng thì chọn chúng.

## 11. Câu hỏi phỏng vấn

> [!question]- `keyof typeof obj` nghĩa là gì?
> `typeof obj` lấy kiểu của giá trị, `keyof` lấy union tên thuộc tính của kiểu đó.

> [!question]- Distributive conditional type là gì, tắt thế nào?
> Điều kiện áp lên từng thành viên union khi tham số đứng trần. Tắt bằng `[T] extends [U]`.

> [!question]- `satisfies` khác annotation ở đâu?
> Cả hai kiểm tra; annotation làm biến mang kiểu khai báo, `satisfies` giữ kiểu suy luận hẹp hơn.

> [!question]- Tự viết `ReturnType`?
> `type R<T> = T extends (...a: any[]) => infer U ? U : never;`

## Tham khảo

- [Handbook: Creating Types from Types](https://www.typescriptlang.org/docs/handbook/2/types-from-types.html)
- [Release notes 4.9: satisfies](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html)

Bài trước: [Generics](06-generics.md) · Bài sau: [Utility types](08-utility-types.md)
