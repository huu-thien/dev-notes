---
title: "TypeScript: utility types"
status: done
---

# TypeScript: utility types

> [!summary] Tóm tắt 30 giây
> - Utility type là kiểu generic **có sẵn** để biến đổi kiểu, không cần import.
> - Theo object: `Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`.
> - Theo union: `Exclude`, `Extract`, `NonNullable`.
> - Theo hàm và class: `Parameters`, `ReturnType`, `ConstructorParameters`, `InstanceType`, `Awaited`.
> - Đa số chỉ tác động **một tầng** và không làm gì lúc runtime.

## Mục lục

- [1. Bảng tổng hợp](#1-bảng-tổng-hợp)
- [2. Partial, Required, Readonly](#2-partial-required-readonly)
- [3. Pick, Omit](#3-pick-omit)
- [4. Record](#4-record)
- [5. Exclude, Extract, NonNullable](#5-exclude-extract-nonnullable)
- [6. Kiểu lấy từ hàm và class](#6-kiểu-lấy-từ-hàm-và-class)
- [7. Awaited](#7-awaited)
- [8. this và chuỗi](#8-this-và-chuỗi)
- [9. Tự viết thêm](#9-tự-viết-thêm)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bảng tổng hợp

| Utility | Kết quả | Cài đặt tương đương |
|---|---|---|
| `Partial<T>` | Mọi thuộc tính optional | `{ [K in keyof T]?: T[K] }` |
| `Required<T>` | Mọi thuộc tính bắt buộc | `{ [K in keyof T]-?: T[K] }` |
| `Readonly<T>` | Mọi thuộc tính chỉ đọc | `{ readonly [K in keyof T]: T[K] }` |
| `Pick<T, K>` | Giữ các key K | `{ [P in K]: T[P] }` |
| `Omit<T, K>` | Bỏ các key K | `Pick<T, Exclude<keyof T, K>>` |
| `Record<K, V>` | Object key K, value V | `{ [P in K]: V }` |
| `Exclude<T, U>` | Bỏ khỏi union T phần gán được vào U | `T extends U ? never : T` |
| `Extract<T, U>` | Giữ phần gán được vào U | `T extends U ? T : never` |
| `NonNullable<T>` | Bỏ `null`, `undefined` | `T & {}` |

## 2. Partial, Required, Readonly

```ts
interface Todo { title: string; description: string }

function updateTodo(todo: Todo, patch: Partial<Todo>): Todo {
  return { ...todo, ...patch };
}
const t1 = { title: 'dọn bàn', description: 'dọn đồ thừa' };
const t2 = updateTodo(t1, { description: 'vứt rác' });
console.log(t2.title, '/', t2.description); // dọn bàn / vứt rác
updateTodo(t1, { done: true }); // ❌ TS2353
```

> [!warning] Partial và undefined
> Mặc định `Partial` cho phép truyền `{ title: undefined }`, và spread sẽ ghi đè thành `undefined`. Bật [`exactOptionalPropertyTypes`](01-setup-tsconfig.md#exactoptionalpropertytypes) để chặn.

```ts
interface Props { a?: number; b?: string }
const obj: Props = { a: 5 };
const obj2: Required<Props> = { a: 5 }; // ❌ TS2741
```

```ts
interface Todo { title: string; tags: string[] }
const todo: Readonly<Todo> = { title: 'Xoá user cũ', tags: [] };
todo.title = 'Hello'; // ❌ TS2540
todo.tags.push('x');          // vẫn được: chỉ một tầng
console.log(todo.tags); // [ 'x' ]
```

## 3. Pick, Omit

```ts
interface Todo {
  title: string;
  description: string;
  completed: boolean;
  createdAt: number;
}

type TodoPreview = Pick<Todo, 'title' | 'completed'>;
const preview: TodoPreview = { title: 'Dọn phòng', completed: false };

type TodoInfo = Omit<Todo, 'completed' | 'createdAt'>;
const info: TodoInfo = { title: 'Đón con', description: 'Trường đóng cửa 5 giờ' };

type Bad = Pick<Todo, 'titel'>; // ❌ TS2344
type Silent = Omit<Todo, 'titel'>;   // KHÔNG lỗi, chẳng bỏ gì
```

`Omit` nhận key bất kỳ nên gõ sai không bị bắt. Bản chặt:

```ts
type StrictOmit<T, K extends keyof T> = Omit<T, K>;
type X = StrictOmit<{ a: 1 }, 'b'>; // ❌ TS2344
```

`Omit` và `Pick` trên union chỉ thấy key chung, làm mất discriminated union. Cần bản phân phối:

```ts
type Shape = { kind: 'circle'; r: number; id: string } | { kind: 'square'; side: number; id: string };

type Flat = Omit<Shape, 'id'>;
type FlatKeys = keyof Flat; // kiểu: "kind"

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
const s: DistOmit<Shape, 'id'> = { kind: 'circle', r: 1 };
```

## 4. Record

```ts
interface CatInfo { age: number; breed: string }
type CatName = 'miffy' | 'boris' | 'mordred';

const cats: Record<CatName, CatInfo> = {
  miffy: { age: 10, breed: 'Persian' },
  boris: { age: 5, breed: 'Maine Coon' },
  mordred: { age: 16, breed: 'British Shorthair' },
};
console.log(cats.boris.breed); // Maine Coon
```

Với key là union literal, thiếu key là lỗi. Với `Record<string, V>`, mọi key đều "tồn tại" theo kiểu; dùng `Partial<Record<K, V>>` hoặc `Map` nếu có thể thiếu.

## 5. Exclude, Extract, NonNullable

```ts
type T0 = Exclude<'a' | 'b' | 'c', 'a'>; // kiểu: "b" | "c"
type T1 = Exclude<'a' | 'b' | 'c', 'a' | 'b'>; // kiểu: "c"
type T2 = Exclude<string | number | (() => void), Function>; // kiểu: string | number

type E0 = Extract<'a' | 'b' | 'c', 'a' | 'f'>; // kiểu: "a"
type E1 = Extract<string | number | (() => void), Function>; // kiểu: () => void

type N0 = NonNullable<string | number | undefined>; // kiểu: string | number
type N1 = NonNullable<string[] | null | undefined>; // kiểu: string[]
```

Với discriminated union:

```ts
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; x: number }
  | { kind: 'triangle'; x: number; y: number };

type NotCircle = Exclude<Shape, { kind: 'circle' }>;
type K1 = NotCircle['kind']; // kiểu: "square" | "triangle"
type Circle = Extract<Shape, { kind: 'circle' }>; // kiểu: { kind: "circle"; radius: number }
```

`Omit` làm việc trên **key của object**, `Exclude` làm việc trên **thành viên của union**.

## 6. Kiểu lấy từ hàm và class

```ts
declare function f1(): { a: number; b: string };

type T0 = ReturnType<() => string>; // kiểu: string
type T1 = ReturnType<(s: string) => void>; // kiểu: void
type T2 = ReturnType<<T>() => T>; // kiểu: unknown
type T3 = ReturnType<<T extends U, U extends number[]>() => T>; // kiểu: number[]
type T4 = ReturnType<typeof f1>; // kiểu: { a: number; b: string }
type T5 = ReturnType<any>; // kiểu: any
type T6 = ReturnType<never>; // kiểu: never
type T7 = ReturnType<string>; // ❌ TS2344
type T8 = ReturnType<Function>; // ❌ TS2344
```

```ts
function send(to: string, retries?: number) {}
type P = Parameters<typeof send>; // kiểu: [to: string, retries?: number]

class Client { constructor(url: string, timeout: number) {} }
type CP = ConstructorParameters<typeof Client>; // kiểu: [url: string, timeout: number]
type I = InstanceType<typeof Client>; // kiểu: Client
```

Với hàm overload, các utility này lấy **chữ ký cuối cùng**.

```ts
declare function over(x: string): string;
declare function over(x: number): number;
type R = ReturnType<typeof over>; // kiểu: number
```

## 7. Awaited

Mô phỏng `await`: mở Promise (và thenable) **đệ quy**.

```ts
type A = Awaited<Promise<string>>; // kiểu: string
type B = Awaited<Promise<Promise<number>>>; // kiểu: number
type C = Awaited<boolean | Promise<number>>; // kiểu: number | boolean

async function getUsers() { return [{ id: 1 }]; }
type User = Awaited<ReturnType<typeof getUsers>>[number]; // kiểu: { id: number }
```

## 8. this và chuỗi

| Utility | Công dụng |
|---|---|
| `ThisParameterType<F>` | Lấy kiểu `this` của hàm |
| `OmitThisParameter<F>` | Bỏ tham số `this` |
| `ThisType<T>` | Đánh dấu kiểu `this` cho object literal (cần `noImplicitThis`) |
| `NoInfer<T>` | Chặn suy luận, xem [generics](06-generics.md#5-default-const-noinfer) |
| `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize` | Biến đổi literal string |

```ts
function hello(this: { name: string }) { return this.name; }
type TP = ThisParameterType<typeof hello>; // kiểu: { name: string }
const bound: OmitThisParameter<typeof hello> = hello.bind({ name: 'An' });
console.log(bound()); // An
```

## 9. Tự viết thêm

```ts
type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type ValueOf<T> = T[keyof T];

type User = { id: string; name: string; age: number };
type NewUser = Prettify<PartialBy<User, 'id'>>;
const u: NewUser = { name: 'An', age: 1 };
type V = ValueOf<User>; // kiểu: string | number
```

`Prettify` không đổi ý nghĩa, chỉ giúp tooltip trong editor hiện ra object phẳng.

DTO dẫn xuất từ một nguồn:

```ts
type User = { id: string; email: string; passwordHash: string; createdAt: Date };
type PublicUser = Omit<User, 'passwordHash'>;
type CreateUser = Pick<User, 'email'> & { password: string };
type UpdateUser = Partial<CreateUser>;
```

> [!warning] Kiểu không lọc dữ liệu
> Gán `User` vào `PublicUser` không xoá `passwordHash` lúc runtime.
> ```ts
> type PublicUser = { id: string };
> const row = { id: '1', passwordHash: 'x' };
> const out: PublicUser = row;
> console.log(JSON.stringify(out)); // {"id":"1","passwordHash":"x"}
> ```

## 10. Câu hỏi phỏng vấn

> [!question]- `Pick` khác `Extract`, `Omit` khác `Exclude`?
> `Pick`/`Omit` chọn **thuộc tính** của object. `Extract`/`Exclude` chọn **thành viên** của union.

> [!question]- Tự viết `Partial` và `Readonly`?
> `{ [K in keyof T]?: T[K] }` và `{ readonly [K in keyof T]: T[K] }`.

> [!question]- Làm `DeepPartial`?
> Mapped type đệ quy, xử lý riêng function và array, xem [kiểu đệ quy](07-type-operators.md#9-kiểu-đệ-quy).

## Tham khảo

- [Handbook: Utility Types](https://www.typescriptlang.org/docs/handbook/utility-types.html)

Bài trước: [Toán tử kiểu](07-type-operators.md) · Bài sau: [Enum](09-enums.md)
