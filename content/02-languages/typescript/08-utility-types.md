---
title: "TypeScript: utility types"
status: done
---

# TypeScript: utility types

> [!summary] Tóm tắt
> - Utility type là generic type có sẵn trong thư viện chuẩn (định nghĩa trong `lib.es5.d.ts`), không cần import. Mỗi utility thực chất là một mapped type hoặc conditional type ngắn.
> - Theo object (tác động lên property): `Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`.
> - Theo union (tác động lên union member): `Exclude`, `Extract`, `NonNullable`.
> - Theo hàm và class: `Parameters`, `ReturnType`, `ConstructorParameters`, `InstanceType`, `Awaited`.
> - Không utility nào sinh code runtime. `Omit` áp lên union làm mất property riêng của từng nhánh, phải dùng phiên bản phân phối.

## Mục lục

- [1. Bảng tổng hợp](#1-bảng-tổng-hợp)
- [2. Partial, Required, Readonly: mapped type](#2-partial-required-readonly-mapped-type)
- [3. Pick và Omit: giới hạn với union](#3-pick-và-omit-giới-hạn-với-union)
- [4. Record](#4-record)
- [5. Exclude, Extract, NonNullable: conditional type](#5-exclude-extract-nonnullable-conditional-type)
- [6. ReturnType và Parameters: infer](#6-returntype-và-parameters-infer)
- [7. Awaited](#7-awaited)
- [8. this và string utility](#8-this-và-string-utility)
- [9. Tự viết thêm](#9-tự-viết-thêm)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bảng tổng hợp

| Utility | Kết quả | Định nghĩa trong `lib.es5.d.ts` |
|---|---|---|
| `Partial<T>` | Mọi property optional | `{ [P in keyof T]?: T[P] }` |
| `Required<T>` | Mọi property bắt buộc | `{ [P in keyof T]-?: T[P] }` |
| `Readonly<T>` | Mọi property readonly | `{ readonly [P in keyof T]: T[P] }` |
| `Pick<T, K>` | Giữ các key `K` | `{ [P in K]: T[P] }` |
| `Omit<T, K>` | Bỏ các key `K` | `Pick<T, Exclude<keyof T, K>>` |
| `Record<K, V>` | Object có key `K`, value `V` | `{ [P in K]: V }` |
| `Exclude<T, U>` | Bỏ union member gán được vào `U` | `T extends U ? never : T` |
| `Extract<T, U>` | Giữ union member gán được vào `U` | `T extends U ? T : never` |
| `NonNullable<T>` | Bỏ `null`, `undefined` | `T & {}` |
| `ReturnType<F>` | Kiểu trả về của hàm `F` | `F extends (...args: any) => infer R ? R : any` |

Các định nghĩa trên lấy trực tiếp từ `lib.es5.d.ts` của bộ TypeScript 7.1.2 đang cài trong repo. Chúng ổn định qua nhiều phiên bản, nhưng khi nâng cấp vẫn nên đối chiếu lại.

## 2. Partial, Required, Readonly: mapped type

`Partial`, `Required`, `Readonly` đều là **mapped type**: `[P in keyof T]` lặp qua từng key của `T` và sinh một property mới cho mỗi key. Trace `Partial<Todo>` với `interface Todo { title: string; description: string }`:

1. `keyof Todo` là `'title' | 'description'`.
2. Mapped type lặp với `P = 'title'`, rồi `P = 'description'`.
3. Mỗi lần lặp sinh property `P?: T[P]`. Ví dụ `T['title']` là `string`.
4. Kết quả: `{ title?: string; description?: string }`.

Dấu `?` là **modifier**. `-?` (dùng trong `Required`) gỡ modifier optional, còn `readonly` thêm modifier readonly. Các utility này không đụng vào giá trị, chỉ đổi modifier trong kiểu.

Ứng dụng phổ biến là hàm cập nhật từng phần: caller chỉ truyền field cần đổi.

```ts
interface Todo { title: string; description: string }

function updateTodo(todo: Todo, patch: Partial<Todo>): Todo {
  return { ...todo, ...patch };
}
const t1 = { title: 'dọn bàn', description: 'dọn đồ thừa' };
const t2 = updateTodo(t1, { description: 'vứt rác' });
console.log(t2.title, '/', t2.description); // dọn bàn / vứt rác
updateTodo(t1, { done: true }); // ❌ TS2353: 'done' không tồn tại trong Partial<Todo>
```

> [!warning] Partial và undefined
> Mặc định `Partial<Todo>` chấp nhận `{ title: undefined }`, và spread sẽ ghi đè `title` thành `undefined` lúc runtime. Đây là nguồn bug thật khi patch từ form hoặc JSON. Bật [`exactOptionalPropertyTypes`](01-setup-tsconfig.md#exactoptionalpropertytypes) để chặn trường hợp này.

`Required` đảo ngược `Partial`. Lỗi chỉ xuất hiện khi thiếu property:

```ts
interface Props { a?: number; b?: string }
const obj: Props = { a: 5 };
const obj2: Required<Props> = { a: 5 }; // ❌ TS2741: thiếu property 'b'
```

`Readonly` chỉ áp một tầng. Nó cấm gán lại property, không cấm sửa object con:

```ts
interface Todo { title: string; tags: string[] }
const todo: Readonly<Todo> = { title: 'Xoá user cũ', tags: [] };
todo.title = 'Hello'; // ❌ TS2540: cannot assign to 'title' because it is a read-only property
todo.tags.push('x');  // vẫn được: tags là mảng, Readonly không đi sâu
console.log(todo.tags); // [ 'x' ]
```

Muốn bất biến sâu phải viết mapped type recursion, hoặc dùng một thư viện chuyên cho việc đó.

## 3. Pick và Omit: giới hạn với union

`Pick<T, K extends keyof T>` có ràng buộc `K extends keyof T`, nên chỉ nhận key thật của `T`. Vì vậy TypeScript coi nó là **homomorphic mapped type** và sao chép cả modifier của property gốc. `Pick<{ readonly a?: number; b: string }, 'a'>` cho `{ readonly a?: number }`.

```ts
interface Todo {
  title: string;
  description: string;
  completed: boolean;
  createdAt: number;
}

type TodoPreview = Pick<Todo, 'title' | 'completed'>;
const preview: TodoPreview = { title: 'Dọn phòng', completed: false };

type Bad = Pick<Todo, 'titel'>; // ❌ TS2344: 'titel' không thuộc keyof Todo
```

`Omit` có ràng buộc khác: `Omit<T, K extends keyof any>`. Nó chấp nhận **bất kỳ** key nào, nên gõ sai vẫn không báo lỗi:

```ts
type Silent = Omit<Todo, 'titel'>; // KHÔNG lỗi, và không bỏ property nào
```

Trace `Omit<Todo, 'completed' | 'createdAt'>`:

1. `Exclude<keyof Todo, 'completed' | 'createdAt'>` cho `'title' | 'description'`.
2. `Pick<Todo, 'title' | 'description'>` giữ hai property đó.

Muốn ràng buộc chặt như `Pick`, tự viết:

```ts
type StrictOmit<T, K extends keyof T> = Omit<T, K>;
type X = StrictOmit<{ a: 1 }, 'b'>; // ❌ TS2344
```

### Giới hạn của Omit với union

`keyof` trên một union chỉ trả về **key chung** của mọi nhánh, vì một giá trị thuộc union phải có sẵn các key đó. Từ đó `Omit` trên union làm mất property riêng của từng nhánh:

```ts
type Shape =
  | { kind: 'circle'; r: number; id: string }
  | { kind: 'square'; side: number; id: string };

type Flat = Omit<Shape, 'id'>;
// keyof Shape = 'kind' | 'id'  (chỉ key chung)
// Exclude<'kind' | 'id', 'id'> = 'kind'
// Pick<Shape, 'kind'> = { kind: 'circle' | 'square' }

const ff: Flat = { kind: 'circle', r: 1 }; // ❌ TS2353: 'r' không tồn tại trong Flat
```

Sau khi `Omit`, `r` và `side` đã biến mất khỏi kiểu. Trong code thật, điều này làm mất discriminated union và khiến `switch` không còn thu hẹp được kiểu. Cách sửa là áp `Omit` **cho từng nhánh** bằng conditional type, sẽ được giải thích ở mục 5:

```ts
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
const s: DistOmit<Shape, 'id'> = { kind: 'circle', r: 1 }; // hợp lệ
```

## 4. Record

`Record<K extends keyof any, T> = { [P in K]: T }` tạo một object với key là từng thành viên của `K` và value cùng kiểu `T`.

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

Với `K` là union literal, thiếu key là lỗi. Với `K` là `string`, `Record<string, V>` sinh index signature: mọi key đều "tồn tại" về kiểu và trả về `V`, kể cả khi object thật không có key đó. Khi key có thể thiếu, dùng `Partial<Record<K, V>>` hoặc `Map<K, V>`. `Map` còn tránh được va chạm với property có sẵn trên prototype.

## 5. Exclude, Extract, NonNullable: conditional type

`Exclude<T, U> = T extends U ? never : T` là **conditional type**. Khi `T` là type parameter trần (không bọc trong tuple hay object) và được truyền một union, TypeScript áp conditional cho **từng thành viên** rồi gộp kết quả. Đây gọi là **distributive conditional type**.

Trace `Exclude<'a' | 'b' | 'c', 'a'>`:

1. `'a' extends 'a'` đúng, cho `never`.
2. `'b' extends 'a'` sai, cho `'b'`.
3. `'c' extends 'a'` sai, cho `'c'`.
4. Gộp: `never | 'b' | 'c'`, tức `'b' | 'c'`.

Nếu bọc `T` thành `[T] extends [U]`, phép phân phối không xảy ra và kết quả khác hẳn. Đây là lý do `DistOmit` ở mục 3 dùng dạng `T extends unknown ? ... : never`: nó tách union thành từng nhánh.

```ts
type T0 = Exclude<'a' | 'b' | 'c', 'a'>; // kiểu: "b" | "c"
type T1 = Exclude<'a' | 'b' | 'c', 'a' | 'b'>; // kiểu: "c"
type T2 = Exclude<string | number | (() => void), Function>; // kiểu: string | number

type E0 = Extract<'a' | 'b' | 'c', 'a' | 'f'>; // kiểu: "a"
type E1 = Extract<string | number | (() => void), Function>; // kiểu: () => void

type N0 = NonNullable<string | number | undefined>; // kiểu: string | number
type N1 = NonNullable<string[] | null | undefined>; // kiểu: string[]
```

`NonNullable<T> = T & {}` (lib định nghĩa như vậy). Giao với `{}` loại `null` và `undefined` vì chúng không gán được cho `{}`, còn các kiểu nguyên thủy khác vẫn giữ nguyên.

Với discriminated union, `Exclude` và `Extract` làm việc trên **nhánh**:

```ts
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; x: number }
  | { kind: 'triangle'; x: number; y: number };

type NotCircle = Exclude<Shape, { kind: 'circle' }>;
type K1 = NotCircle['kind']; // kiểu: "square" | "triangle"
type Circle = Extract<Shape, { kind: 'circle' }>; // kiểu: { kind: "circle"; radius: number }
```

`Omit` làm việc trên **key của object**, còn `Exclude` làm việc trên **union member**. Nhầm hai cái này là lỗi phổ biến khi làm việc với union.

## 6. ReturnType và Parameters: infer

`ReturnType` định nghĩa là `T extends (...args: any) => infer R ? R : any`. Trace `ReturnType<(s: string) => void>`:

1. Vế trái `(s: string) => void` được so với mẫu `(...args: any) => infer R`.
2. Vì so khớp thành công, TypeScript gán `R = void` (từ kiểu trả về của hàm).
3. Kết quả là `void`.

`infer` là khai báo một biến kiểu chỉ tồn tại trong nhánh `extends`, cho TypeScript tự suy ra phần đó. Ràng buộc `T extends (...args: any) => any` làm chuỗi không được truyền vào.

```ts
declare function f1(): { a: number; b: string };

type T0 = ReturnType<() => string>; // kiểu: string
type T1 = ReturnType<(s: string) => void>; // kiểu: void
type T2 = ReturnType<<T>() => T>; // kiểu: unknown (T không có ràng buộc)
type T3 = ReturnType<<T extends U, U extends number[]>() => T>; // kiểu: number[]
type T4 = ReturnType<typeof f1>; // kiểu: { a: number; b: string }
type T5 = ReturnType<any>; // kiểu: any
type T6 = ReturnType<never>; // kiểu: never
type T7 = ReturnType<string>; // ❌ TS2344: không thoả ràng buộc hàm
```

Với hàm overload, `infer` lấy **chữ ký cuối cùng** được khai báo:

```ts
declare function over(x: string): string;
declare function over(x: number): number;
type R = ReturnType<typeof over>; // kiểu: number
```

`Parameters<F>` dùng cùng cơ chế với `(...args: infer P) => any ? P : never`, trả về tuple tham số. `ConstructorParameters` và `InstanceType` làm tương tự với chữ ký `new`:

```ts
function send(to: string, retries?: number) {}
type P = Parameters<typeof send>; // kiểu: [to: string, retries?: number]

class Client { constructor(url: string, timeout: number) {} }
type CP = ConstructorParameters<typeof Client>; // kiểu: [url: string, timeout: number]
type I = InstanceType<typeof Client>; // kiểu: Client
```

## 7. Awaited

`Awaited<T>` mô phỏng `await`: nó mở Promise **recursion**, và cũng mở các thenable có method `then`. Chữ recursion quan trọng: một Promise lồng nhiều tầng vẫn được mở hết.

```ts
type A = Awaited<Promise<string>>; // kiểu: string
type B = Awaited<Promise<Promise<number>>>; // kiểu: number
type C = Awaited<boolean | Promise<number>>; // kiểu: number | boolean (áp lên từng nhánh)

async function getUsers() { return [{ id: 1 }]; }
type User = Awaited<ReturnType<typeof getUsers>>[number]; // kiểu: { id: number }
```

`ReturnType<typeof getUsers>` trả về `Promise<{ id: number }[]>`. `Awaited` mở nó thành mảng, rồi `[number]` lấy kiểu phần tử. Chuỗi này giúp lấy kiểu dữ liệu từ một hàm async mà không phải khai báo lại.

## 8. this và string utility

| Utility | Công dụng |
|---|---|
| `ThisParameterType<F>` | Lấy kiểu của tham số `this` khai báo trong hàm |
| `OmitThisParameter<F>` | Bỏ tham số `this`, dùng sau khi `bind` |
| `ThisType<T>` | Gán kiểu cho `this` trong object literal (yêu cầu `noImplicitThis`) |
| `NoInfer<T>` | Chặn việc suy luận từ vị trí này, xem [generics](06-generics.md#5-default-const-noinfer) |
| `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize` | Biến đổi literal string ở mức kiểu |

```ts
function hello(this: { name: string }) { return this.name; }
type TP = ThisParameterType<typeof hello>; // kiểu: { name: string }
const bound: OmitThisParameter<typeof hello> = hello.bind({ name: 'An' });
console.log(bound()); // An
```

## 9. Tự viết thêm

Khi thư viện không có utility cần dùng, tự viết bằng đúng hai công cụ trên: mapped type để đổi property, conditional type để đổi union member.

```ts
type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type ValueOf<T> = T[keyof T];

type User = { id: string; name: string; age: number };
type NewUser = Prettify<PartialBy<User, 'id'>>;
const u: NewUser = { name: 'An', age: 1 };
type V = ValueOf<User>; // kiểu: string | number
```

`PartialBy` ghép hai phần: phần không chọn giữ nguyên qua `Omit`, phần được chọn thành optional qua `Partial<Pick<...>>`. `Prettify` không đổi ý nghĩa kiểu, chỉ gom giao (`&`) thành một object phẳng để editor hiện tooltip dễ đọc. `ValueOf` lấy hợp của mọi value trong object.

DTO thường được dẫn xuất từ một nguồn duy nhất để tránh chép lại:

```ts
type User = { id: string; email: string; passwordHash: string; createdAt: Date };
type PublicUser = Omit<User, 'passwordHash'>;
type CreateUser = Pick<User, 'email'> & { password: string };
type UpdateUser = Partial<CreateUser>;
```

> [!warning] Kiểu không lọc dữ liệu
> Kiểu chỉ mô tả hình dạng. Gán một object có thêm field vào `PublicUser` không xoá field đó lúc runtime. Nếu cần loại bỏ `passwordHash` trước khi trả về client, phải xử lý bằng code (ví dụ hàm `toPublicUser` chỉ copy field cần thiết).
>
> ```ts
> type PublicUser = { id: string };
> const row = { id: '1', passwordHash: 'x' };
> const out: PublicUser = row;
> console.log(JSON.stringify(out)); // {"id":"1","passwordHash":"x"}
> ```

## 10. Câu hỏi phỏng vấn

> [!question]- `Pick` khác `Extract`, `Omit` khác `Exclude`?
> `Pick` và `Omit` chọn **property** của object. `Extract` và `Exclude` chọn **union member**. Khi áp lên union, `Omit` lấy key chung nên làm mất property riêng, còn `Exclude` vẫn giữ nguyên các nhánh.

> [!question]- Tự viết `Partial` và `Readonly` thế nào?
> `{ [P in keyof T]?: T[P] }` và `{ readonly [P in keyof T]: T[P] }`. Đây đều là mapped type.

> [!question]- `Omit` có kiểm tra key không?
> Không, ràng buộc là `keyof any`, nên key sai không bị báo. Muốn chặt, viết `K extends keyof T`.

> [!question]- `ReturnType` lấy kiểu từ đâu?
> Từ `infer R` trong nhánh `extends` của conditional type. Với overload, lấy chữ ký cuối cùng.

> [!question]- Làm `DeepPartial`?
> Mapped type recursion, cần xử lý riêng function và array để không làm hỏng chúng. Xem [kiểu recursion](07-type-operators.md#9-kiểu-đệ-quy).

## Tham khảo

- [Handbook: Utility Types](https://www.typescriptlang.org/docs/handbook/utility-types.html)
- Định nghĩa utility: `lib.es5.d.ts` trong bộ TypeScript đang cài (mục `type Partial<T>`, `type Omit<T, K>`, `type ReturnType<T>`)

Bài trước: [Toán tử kiểu](07-type-operators.md) · Bài sau: [Enum](09-enums.md)
