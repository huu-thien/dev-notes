---
title: "TypeScript: interface, type alias, union và narrowing"
status: done
---

# TypeScript: interface, type alias, union và narrowing

> [!summary] Tóm tắt 30 giây
> - `interface` và `type` đều đặt tên cho kiểu object. `interface` **merge** và `extends` được; `type` viết được union, tuple, mapped, conditional.
> - `A | B`: là A **hoặc** B, chỉ dùng được phần chung. `A & B`: vừa A vừa B.
> - **Narrowing** là TypeScript thu hẹp kiểu theo luồng code (`typeof`, `in`, `instanceof`, so sánh).
> - **Discriminated union** cộng **exhaustive check** bằng `never` giúp compiler nhắc khi quên một trường hợp.

## Mục lục

- [1. Type alias và interface](#1-type-alias-và-interface)
- [2. So sánh interface và type](#2-so-sánh-interface-và-type)
- [3. Union và intersection](#3-union-và-intersection)
- [4. Narrowing](#4-narrowing)
- [5. Discriminated union](#5-discriminated-union)
- [6. Exhaustive check](#6-exhaustive-check)
- [7. Type predicate và assertion function](#7-type-predicate-và-assertion-function)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Type alias và interface

**Type alias** đặt tên mới cho một kiểu bất kỳ: `type Ten = KieuDaCo`.

```ts
type Primitive = string | number | boolean;
type Id = string;
type Point = [number, number];
type Handler = (e: string) => void;

const result: Primitive = '123';
```

Alias không tạo kiểu mới: `Id` và `string` hoàn toàn thay thế được cho nhau.

**Interface** khai báo hình dạng của object:

```ts
interface Animal { name: string }
interface Dog extends Animal { bark(): void }

const rex: Dog = { name: 'Rex', bark() { console.log('gâu'); } };
rex.bark(); // gâu
```

## 2. So sánh interface và type

| Khả năng | `interface` | `type` |
|---|---|---|
| Kiểu object, hàm | Có | Có |
| Union, primitive, tuple | Không | Có |
| Mapped, conditional, template literal | Không | Có |
| Mở rộng | `extends` | `&` |
| Declaration merging | **Có** | Không (trùng tên là lỗi) |
| `class implements` | Có | Có, nếu không phải union |
| Gán vào `Record<string, unknown>` | Không | Có |

### Declaration merging

```ts
interface Box { w: number }
interface Box { h: number }
const b: Box = { w: 1, h: 2 };

type T = { a: number }; // ❌ TS2300
type T = { b: number }; // ❌ TS2300
```

Merging dùng để bổ sung kiểu cho thư viện ([module augmentation](10-modules-declarations.md#5-augmentation)).

### extends báo xung đột, & thì không

```ts
interface A { id: string }
interface B extends A { id: number } // ❌ TS2430

type C = { id: string } & { id: number };
declare const c: C;
type CId = C['id']; // kiểu: never
```

### Index signature ngầm

```ts
interface IUser { name: string }
type TUser = { name: string };
declare const i: IUser;
declare const t: TUser;

const x: Record<string, unknown> = i; // ❌ TS2322
const y: Record<string, unknown> = t;
```

Interface có thể được bổ sung thêm ở nơi khác nên TypeScript không dám coi nó thoả index signature.

> [!tip] Chọn cái nào
> Hợp đồng object, API công khai của thư viện: `interface`. Union, biến đổi kiểu: `type`. Quan trọng nhất là **nhất quán** trong dự án.

## 3. Union và intersection

```ts
let id: number | string | boolean = 1;
id = 'a';
id = true;
id = {}; // ❌ TS2322
```

Với union, chỉ truy cập được thành viên **chung**:

```ts
type Cat = { name: string; meow(): void };
type Dog = { name: string; bark(): void };

function f(pet: Cat | Dog) {
  pet.name;
  pet.bark(); // ❌ TS2339
}
```

Intersection gộp yêu cầu:

```ts
type Timestamps = { createdAt: Date; updatedAt: Date };
type User = { id: string; name: string };
type UserRecord = User & Timestamps;
const u: UserRecord = { id: '1', name: 'An' }; // ❌ TS2322
```

| | `A \| B` | `A & B` |
|---|---|---|
| Tập giá trị | Hợp | Giao |
| Thuộc tính truy cập được | Phần chung | Tất cả |
| Giá trị phải thoả | Ít nhất một | Cả hai |

## 4. Narrowing

TypeScript phân tích **control flow** và thu hẹp kiểu theo từng nhánh.

```ts
function format(v: string | number | string[] | null | Date) {
  if (v === null) return 'trống';
  if (typeof v === 'string') return v.toUpperCase();
  if (typeof v === 'number') return v.toFixed(2);
  if (Array.isArray(v)) return v.join(',');
  return v.toISOString();          // còn lại chỉ có Date
}
console.log(format('a')); // A
console.log(format(1)); // 1.00
console.log(format(['x', 'y'])); // x,y
console.log(format(null)); // trống
console.log(format(new Date(0))); // 1970-01-01T00:00:00.000Z
```

| Kỹ thuật | Dùng cho | Lưu ý |
|---|---|---|
| `typeof x === '...'` | Primitive, function | `typeof null === 'object'` |
| `x instanceof C` | Class | Không dùng được với interface |
| `'k' in x` | Phân biệt theo thuộc tính | |
| `===`, `!==`, `== null` | Literal, null | `== null` bắt cả `undefined` |
| Truthiness `if (x)` | Loại `null`/`undefined` | Loại luôn `0`, `''`, `NaN` |
| `Array.isArray` | Mảng | |

```ts
type Cat = { meow(): string };
type Dog = { bark(): string };
const speak = (p: Cat | Dog) => ('meow' in p ? p.meow() : p.bark());
console.log(speak({ bark: () => 'gâu' })); // gâu
```

```ts
// ❌ truthiness làm mất số 0
function bad(limit?: number) { return limit || 10; }
// ✅
function good(limit?: number) { return limit ?? 10; }
console.log(bad(0)); // 10
console.log(good(0)); // 0
```

### Khi nào narrowing bị mất

Narrowing trên biến `let` hoặc thuộc tính có thể mất khi đi vào callback, vì compiler không biết callback chạy lúc nào.

```ts
declare const state: { user: string | null };
if (state.user !== null) {
  [1].forEach(() => state.user.toUpperCase()); // ❌ TS18047
}

const user = state.user;       // ✅ đưa vào const
if (user !== null) {
  [1].forEach(() => user.toUpperCase());
}
```

## 5. Discriminated union

Mỗi thành viên có một thuộc tính **literal** chung tên (`kind`, `type`, `status`) để phân biệt.

```ts
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; side: number }
  | { kind: 'triangle'; base: number; height: number };

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.radius ** 2;
    case 'square': return s.side ** 2;
    case 'triangle': return (s.base * s.height) / 2;
  }
}
console.log(area({ kind: 'square', side: 3 })); // 9
```

Lợi ích lớn nhất: **không biểu diễn được trạng thái vô lý**.

```ts
// ❌ cho phép loading mà vừa có data vừa có error
type Loose = { loading: boolean; data?: string; error?: Error };

// ✅ mỗi trạng thái chỉ có đúng dữ liệu của nó
type State =
  | { status: 'loading' }
  | { status: 'ok'; data: string }
  | { status: 'error'; error: Error };

function view(s: State) {
  if (s.status === 'ok') return s.data;
  s.data; // ❌ TS2339
}
```

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> ok: có data
    loading --> error: có error
    error --> loading: thử lại
```

## 6. Exhaustive check

Khi đã loại hết mọi trường hợp, biến còn lại có kiểu `never`. Nếu sau này thêm thành viên mới, phép gán vào `never` sẽ lỗi.

```ts
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; side: number }
  | { kind: 'rect'; w: number; h: number };      // thành viên mới thêm

function assertNever(x: never): never {
  throw new Error('Chưa xử lý: ' + JSON.stringify(x));
}

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.radius ** 2;
    case 'square': return s.side ** 2;
    default: return assertNever(s); // ❌ TS2345
  }
}
```

Hàm `assertNever` còn bảo vệ lúc runtime khi dữ liệu ngoài gửi giá trị lạ. Cách khác là dùng `Record`, thiếu key là lỗi:

```ts
type Status = 'new' | 'paid' | 'shipped';
const label: Record<Status, string> = { new: 'Mới', paid: 'Đã trả' }; // ❌ TS2741
```

## 7. Type predicate và assertion function

Khi logic kiểm tra nằm trong hàm riêng, khai báo cho compiler biết kết quả nghĩa là gì.

```ts
type User = { name: string };

function isUser(v: unknown): v is User {
  return typeof v === 'object' && v !== null && 'name' in v && typeof v.name === 'string';
}

function assertUser(v: unknown): asserts v is User {
  if (!isUser(v)) throw new Error('không phải User');
}

const a: unknown = JSON.parse('{"name":"An"}');
if (isUser(a)) console.log(a.name); // An
assertUser(a);
console.log(a.name.length); // 2
```

> [!warning] Compiler tin bạn tuyệt đối
> Thân hàm `v is User` viết sai thì TypeScript không phát hiện. Cần test hoặc dùng [schema validator](12-runtime-validation.md).

Từ TS 5.5, predicate được **tự suy ra** cho hàm đơn giản:

```ts
const xs = [1, undefined, 2];
const ys = xs.filter((x) => x !== undefined); // kiểu: number[]
const zs = [0, 1, null].filter(Boolean); // kiểu: (number | null)[]
```

`filter(Boolean)` không được suy ra predicate.

## 8. Lỗi thường gặp

```ts
// ❌ discriminant bị widening thành string
type Action = { type: 'add'; n: number } | { type: 'reset' };
declare function dispatch(a: Action): void;

const bad = { type: 'reset' };
dispatch(bad); // ❌ TS2345

// ✅
const good: Action = { type: 'reset' };
dispatch(good);
```

```ts
// ❌ ok: boolean không phải discriminant, kiểm tra nó không thu hẹp được gì
type Loose = { ok: boolean; value?: string };
function bad(r: Loose) {
  if (r.ok) return r.value.length; // ❌ TS18048
  return 0;
}

// ✅ dùng literal true / false
type Result = { ok: true; value: string } | { ok: false; error: string };
function good(r: Result) {
  return r.ok ? r.value.length : r.error.length;
}
```

## 9. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng `interface`, khi nào dùng `type`?
> Cả hai mô tả object được. `type` bắt buộc cho union, tuple, mapped, conditional. `interface` hợp khi cần `extends`, merging, hoặc công bố API cho người khác mở rộng.

> [!question]- Discriminated union là gì?
> Union các object có chung một thuộc tính literal. Kiểm tra thuộc tính đó thì compiler biết chính xác thành viên nào.

> [!question]- Làm sao để compiler nhắc khi thêm một case mới?
> Ở nhánh `default`, truyền biến vào tham số kiểu `never`.

> [!question]- Type predicate khác type assertion thế nào?
> Predicate gắn với một phép kiểm tra chạy thật và narrow theo kết quả. Assertion `as` không kiểm tra gì.

## Tham khảo

- [Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [Handbook: Differences Between Type Aliases and Interfaces](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#differences-between-type-aliases-and-interfaces)
- [Handbook: Declaration Merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html)

Bài trước: [Kiểu cơ bản](02-basic-types.md) · Bài sau: [Hàm và overload](04-functions.md)
