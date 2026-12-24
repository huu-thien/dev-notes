---
title: "TypeScript: keyof, mapped, conditional và template literal type"
status: done
---

# TypeScript: keyof, mapped, conditional và template literal type

> [!summary] Tóm tắt
> - `typeof` lấy kiểu từ giá trị, `keyof` lấy union các key của một kiểu, `T[K]` lấy kiểu của thuộc tính tại key `K`. Ba toán tử này là nền để viết kiểu từ kiểu khác.
> - **Mapped type** lặp qua một union các key và tạo kiểu mới; **conditional type** là if/else ở mức kiểu; `infer` bắt một phần của kiểu để đặt tên và dùng lại.
> - Conditional type **phân phối** (distributive) qua union khi tham số đứng trần. Muốn tắt, bọc tham số trong tuple: `[T] extends [U]`.
> - **Template literal type** ghép và tách chuỗi ở mức kiểu. `as const` giữ literal và readonly; `satisfies` kiểm tra mà không làm mất kiểu suy luận.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict`. Các toán tử kiểu trong bài không sinh code runtime. `as const` và `satisfies` cũng không đổi output JavaScript; chúng chỉ đổi kiểu được suy ra.

## Mục lục

- [1. keyof](#1-keyof)
- [2. typeof](#2-typeof)
- [3. Indexed access](#3-indexed-access)
- [4. Mapped type](#4-mapped-type)
- [5. Conditional type](#5-conditional-type)
- [6. infer](#6-infer)
- [7. Template literal type](#7-template-literal-type)
- [8. as const và satisfies](#8-as-const-và-satisfies)
- [9. Kiểu recursion](#9-kiểu-đệ-quy)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. keyof

`keyof T` là union của các key của `T`, và mỗi key là một literal type:

```ts
interface Person { name: string; age: number; city: string }
type PersonKeys = keyof Person; // kiểu: "name" | "age" | "city"

function getProperty(obj: Person, key: keyof Person) {
  return obj[key];
}
const p: Person = { name: 'John', age: 30, city: 'New York' };
getProperty(p, 'name');
getProperty(p, 'address'); // ❌ TS2345: Argument of type '"address"' is not assignable to parameter of type 'keyof Person'
```

`keyof` cho union chứ không phải danh sách, nên `key` có thể là bất kỳ thành viên nào trong union. Nếu `Person` có thêm thuộc tính, `keyof Person` tự cập nhật, và mọi hàm dùng `keyof Person` cũng đổi theo mà không cần sửa.

Với index signature, `keyof` cho kết quả khác. JavaScript chuyển mọi key số thành chuỗi, nên kiểu của key phải phản ánh điều đó:

```ts
type A = keyof { [k: string]: number }; // kiểu: string | number
type B = keyof { [k: number]: string }; // kiểu: number
type C = keyof ({ a: 1; b: 2 } | { b: 3; c: 4 }); // kiểu: "b"
```

`A` có `number` vì object có key chuỗi cũng có thể truy cập bằng số: `obj[1]` tương đương `obj['1']`. `C` là giao các key: `keyof` của union chỉ giữ key có ở mọi thành viên, vì một giá trị của union có thể là thành viên nào trong số đó.

`Object.keys` trả về `string[]`, không phải `(keyof T)[]`, vì object lúc runtime có thể có nhiều key hơn kiểu khai báo. Thuộc tính được thêm vào sau, hoặc từ dữ liệu ngoài, không nằm trong kiểu:

```ts
const pp = { a: 1, b: 2 };
for (const k of Object.keys(pp)) {
  pp[k]; // ❌ TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index
}
```

Cần ép kiểu key có chủ đích, hoặc dùng [type guard](03-interfaces-unions-narrowing.md#7-type-predicate-và-assertion-function) kiểm tra key có thuộc kiểu không.

## 2. typeof

Trong vị trí kiểu, `typeof` lấy kiểu của biến, hàm, thuộc tính. Đây là một toán tử kiểu, khác với `typeof` runtime trả về chuỗi tên kiểu:

```ts
const config = { host: 'localhost', port: 5432 };
type Config = typeof config; // kiểu: { host: string; port: number }

function makeUser() { return { id: 1, name: 'An' }; }
type User = ReturnType<typeof makeUser>; // kiểu: { id: number; name: string }
```

`Config` có `host: string`, không phải `'localhost'`, vì `config` là `const` object và thuộc tính của object vẫn có thể bị gán lại, nên bị widening. Đây là điều sẽ thay đổi khi dùng `as const`, xem mục 8.

`typeof` trong kiểu chỉ áp dụng cho tên biến hoặc thuộc tính. Không áp dụng cho biểu thức bất kỳ: `typeof makeUser()` là cú pháp sai, vì compiler không tính giá trị của lời gọi trong kiểu.

## 3. Indexed access

`T[K]` lấy kiểu của thuộc tính `K` trong `T`. Với `K` là union, kết quả là union các kiểu tương ứng:

```ts
type User = { id: number; profile: { name: string }; tags: string[] };
type Id = User['id'];                 // kiểu: number
type Name = User['profile']['name'];  // kiểu: string
type Tag = User['tags'][number];      // kiểu: string
type V = User[keyof User];            // kiểu: number | { name: string } | string[]
type X = User['missing'];             // ❌ TS2339: Property 'missing' does not exist on type 'User'
```

`User['tags'][number]` dùng `number` làm key để lấy kiểu phần tử của mảng, vì mảng được coi là object có key số. `V` là union của mọi thuộc tính, và đây là cách lấy được kiểu của "mọi giá trị trong object".

Mẫu được dùng nhiều nhất là lấy union từ một mảng hằng, để một nguồn dữ liệu duy nhất sinh ra cả giá trị runtime lẫn kiểu:

```ts
const ROLES = ['admin', 'editor', 'viewer'] as const;
type Role = (typeof ROLES)[number]; // kiểu: "admin" | "editor" | "viewer"

const isRole = (s: string): s is Role => (ROLES as readonly string[]).includes(s);
console.log(isRole('admin'), isRole('root')); // true false

const rr: Role = 'root'; // ❌ TS2322: Type '"root"' is not assignable to type '"admin" | "editor" | "viewer"'
```

`as const` làm `ROLES` thành tuple readonly với các phần tử là literal. `(typeof ROLES)[number]` lấy union của các phần tử, và kết quả là chính xác ba giá trị. Thêm `'owner'` vào mảng, kiểu `Role` tự cập nhật. `as readonly string[]` trong `isRole` là cần thiết vì `includes` nhận kiểu phần tử, nên `string` không gán được vào `Role` khi gọi trực tiếp.

## 4. Mapped type

Mapped type tạo một kiểu mới bằng cách lặp qua một union các key:

```ts
type Flags<T> = { [K in keyof T]: boolean };
type F = Flags<{ a: string; b: number }>; // kiểu: { a: boolean; b: boolean }

type Lang = { [K in 'vi' | 'en']: string }; // kiểu: { vi: string; en: string }
```

Cú pháp `[K in X]` đọc như vòng lặp: với mỗi `K` thuộc `X`, tạo một thuộc tính có key là `K` và kiểu là vế phải. `keyof T` là nguồn key thường gặp nhất, và khi nguồn là `keyof T` với `T` là tham số kiểu, mapped type được gọi là **homomorphic**.

### Modifier: thêm và bỏ readonly, ?

Mapped type có thể thêm hoặc bỏ modifier `readonly` và `?` trên mỗi thuộc tính:

```ts
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Concrete<T> = { [K in keyof T]-?: T[K] };

type M = Mutable<{ readonly a: number }>; // kiểu: { a: number }
type C = Concrete<{ a?: number }>;        // kiểu: { a: number }
```

`-readonly` bỏ `readonly`, và `-?` bỏ `?`. Dấu `-` là thao tác bỏ, còn `+` (hoặc không ghi gì) là thêm. Với `-?`, TypeScript còn gỡ `undefined` mà tính năng optional đã thêm vào kiểu thuộc tính, nên `a` có kiểu `number`. Điều này khiến `const c2: C = { a: undefined }` báo lỗi `TS2322`, như đã kiểm.

Mapped type homomorphic (`[K in keyof T]`) **giữ nguyên** `readonly` và `?` của `T` khi không ghi modifier. Đã kiểm: với `T = { readonly a?: number }`, `Hom<T>` vẫn cho phép bỏ qua `a`:

```ts
type Hom<T> = { [K in keyof T]: T[K] };
const hh: Hom<{ readonly a?: number }> = {}; // hợp lệ: a vẫn tuỳ chọn
```

Đây là lý do `Partial<T>`, `Readonly<T>` và các utility type khác hoạt động: chúng đơn giản là mapped type đặt sẵn modifier, và giữ nguyên các modifier khác của `T`.

### Đổi tên và lọc key bằng as

Mệnh đề `as` trong mapped type đổi key hoặc loại key. Key được ánh xạ thành `never` sẽ biến mất khỏi kết quả:

```ts
type Getters<T> = {
  [K in keyof T & string as `get${Capitalize<K>}`]: () => T[K];
};
type G = Getters<{ name: string; age: number }>;
declare const g: G;
const n = g.getName(); // kiểu: () => string, gọi ra string

type OnlyStrings<T> = { [K in keyof T as T[K] extends string ? K : never]: T[K] };
type S = OnlyStrings<{ a: string; b: number; c: string }>;
type SK = keyof S; // kiểu: "a" | "c"
const sk: SK = 'b'; // ❌ TS2322: Type '"b"' is not assignable to type '"a" | "c"'
```

`keyof T & string` giới hạn key là chuỗi, vì template literal chỉ nhận chuỗi. `Capitalize` viết hoa chữ cái đầu, nên `name` thành `getName`. Trong `OnlyStrings`, `T[K] extends string ? K : never` là conditional type (mục 5), và key có giá trị không phải `string` trở thành `never` nên bị loại.

## 5. Conditional type

Conditional type có dạng `T extends U ? X : Y`: nếu `T` gán được vào `U` thì kết quả là `X`, ngược lại là `Y`. Điều kiện được tính tại thời điểm compile, khi tham số kiểu đã có giá trị cụ thể:

```ts
type IsString<T> = T extends string ? 'yes' : 'no';
type A = IsString<'a'>; // kiểu: "yes"
type B = IsString<42>;  // kiểu: "no"
```

### Distributive

Khi `T` là tham số kiểu **đứng trần** trong vế kiểm tra và được nhận một union, điều kiện được áp cho **từng thành viên** của union, rồi các kết quả được gộp lại bằng union:

```ts
type ToArray<T> = T extends unknown ? T[] : never;
type ToArrayOne<T> = [T] extends [unknown] ? T[] : never;

type A = ToArray<string | number>;    // kiểu: string[] | number[]
type B = ToArrayOne<string | number>; // kiểu: (string | number)[]
```

`ToArray<string | number>` được tính như `ToArray<string> | ToArray<number>`. Vì vậy kết quả là union của hai mảng, không phải mảng của union. Đó là một phép phân phối (distribution) qua union. Muốn kết quả là mảng của union, phải tắt phân phối bằng cách bọc `T` trong tuple, như `ToArrayOne`. Tuple không phải tham số đứng trần, nên điều kiện được áp một lần cho cả union.

Hệ quả khó đoán nhất là `never`. Union rỗng là `never`, và phân phối qua `never` cho `never`, vì không có thành viên nào để áp điều kiện:

```ts
type IsNever<T> = T extends never ? true : false;
type Wrong = IsNever<never>; // kiểu: never

type IsNever2<T> = [T] extends [never] ? true : false;
type Right = IsNever2<never>; // kiểu: true
```

`IsNever<never>` không ra `true` hay `false` mà ra `never`, vì phân phối qua một union rỗng không có nhánh nào được đánh giá. `IsNever2` bọc trong tuple nên được đánh giá một lần, và `[never] extends [never]` là đúng.

> [!note] TS 7.1
> Theo bài thông báo 7.1, trong mỗi nhánh của conditional type được phân phối, tham số kiểu được coi là một kiểu hẹp riêng, không liên hệ với các constraint khác. Code dựa vào quan hệ lỏng trước đây có thể báo lỗi mới. Cách sửa là bỏ constraint không cần thiết, hoặc thêm một điều kiện conditional bổ sung.

## 6. infer

`infer X` khai báo một biến kiểu trong vế `extends`, và compiler gán cho `X` phần kiểu tương ứng khi khớp. Đây là cách bắt một phần của kiểu để dùng ở vế kết quả:

```ts
type ElementOf<T> = T extends readonly (infer E)[] ? E : never;
type Unwrap<T> = T extends Promise<infer V> ? Unwrap<V> : T;
type Args<T> = T extends (...a: infer P) => any ? P : never;
type First<T> = T extends [infer H extends string, ...unknown[]] ? H : never;

type A = ElementOf<number[]>;                       // kiểu: number
type B = Unwrap<Promise<Promise<string>>>;          // kiểu: string
type C = Args<(a: number, b: string) => void>;      // kiểu: [a: number, b: string]
type D = First<['x', 1]>;                           // kiểu: "x"
type E = First<[1, 'x']>;                           // kiểu: never
```

`ElementOf` khớp `number[]` với `readonly (infer E)[]`, nên `E` là `number`. `Unwrap` là recursion: nó bóc `Promise` lặp lại cho đến khi không còn `Promise`. `Args` lấy toàn bộ tham số dưới dạng tuple, và đó là cách `Parameters<F>` được định nghĩa trong thư viện chuẩn. `First` dùng `infer H extends string` để thêm constraint cho biến infer, nên `E` trong `First<[1, 'x']>` không khớp và cho `never`.

`infer` chỉ dùng được trong vế `extends` của conditional type. Ngoài vị trí đó, tên không có nghĩa gì.

## 7. Template literal type

Template literal type ghép chuỗi ở mức kiểu, và mỗi phần có thể là union. Kết quả là tổ hợp của mọi phần:

```ts
type Lang = 'vi' | 'en';
type Page = 'home' | 'about';
type Route = `/${Lang}/${Page}`; // kiểu: "/vi/home" | "/vi/about" | "/en/home" | "/en/about"

const r: Route = '/vi/home';
const bad: Route = '/fr/home'; // ❌ TS2322: Type '"/fr/home"' is not assignable to type ...

type Px = `${number}px`;
const w: Px = '10px';
const h: Px = 'tenpx'; // ❌ TS2322: Type '"tenpx"' is not assignable to type '`${number}px`'
```

`Route` có bốn giá trị vì `Lang` có hai và `Page` có hai, và số tổ hợp là tích của các số này. Với union lớn, tích nhân lên rất nhanh. Một kiểu như `` `${A}-${B}-${C}` `` với mỗi phần có 100 thành viên tạo ra một triệu tổ hợp, làm compiler chậm và báo `TS2590` khi vượt giới hạn.

Có sẵn bốn intrinsic: `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize`. Chúng là kiểu tích hợp, không thể tự viết bằng template literal thông thường.

Kết hợp với `infer`, template literal type có thể phân tích chuỗi ở mức kiểu. Ví dụ dưới lấy tên tham số từ một route:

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
build('/users/:id', {}); // ❌ TS2741: Property 'id' is missing in type '{}'
```

`Params` tách chuỗi bằng cách khớp `:` đầu tiên, rồi recursion trên phần còn lại. Với `/users/:userId/orders/:orderId`, lần đầu lấy `userId` và `Rest` là `/orders/:orderId`, lần sau lấy `orderId`. `build` dùng `Record<Params<S>, string>` nên kiểu của `params` phụ thuộc vào `path` mà người gọi truyền. Cách này không kiểm tra chuỗi đường dẫn lúc runtime, chỉ kiểm tra lúc compile khi `path` là literal.

## 8. as const và satisfies

### as const

`as const` làm biểu thức thành kiểu hẹp nhất: literal không bị widening, object thành `readonly`, và array literal thành `readonly` tuple.

```ts
const a = { method: 'GET', codes: [200, 201] };
const b = { method: 'GET', codes: [200, 201] } as const;
type A = typeof a; // kiểu: { method: string; codes: number[] }
type B = typeof b; // kiểu: { readonly method: "GET"; readonly codes: readonly [200, 201] }
b.method = 'PUT';  // ❌ TS2540: Cannot assign to 'method' because it is a read-only property
```

Mỗi modifier của `as const` có một tác dụng riêng. `"GET"` giữ literal thay vì `string`, `readonly` ngăn gán lại thuộc tính, và `[200, 201]` thành tuple `readonly [200, 201]` thay vì `number[]`, nên độ dài và thứ tự được giữ.

`as const` chỉ có tác dụng lúc compile. Object vẫn sửa được lúc runtime: `(b as any).method = 'PUT'` chạy bình thường và không có lỗi nào. Muốn bất biến lúc runtime, dùng `Object.freeze`, và `freeze` chỉ có tác dụng một tầng.

### satisfies

`expr satisfies T` (TS 4.9) kiểm tra `expr` khớp `T`, nhưng **giữ kiểu suy luận** của `expr`. Đây là chỗ khác với annotation `: T`, vốn làm biến mang kiểu `T` và làm mất chi tiết:

```ts
type Color = string | [number, number, number];

const a: Record<string, Color> = { red: [255, 0, 0], green: '#0f0' };
a.green!.toUpperCase(); // ❌ TS2339: Property 'toUpperCase' does not exist on type 'Color'

const b = { red: [255, 0, 0], green: '#0f0' } satisfies Record<string, Color>;
console.log(b.green.toUpperCase()); // #0F0
console.log(b.red[0]); // 255
b.blue; // ❌ TS2339: Property 'blue' does not exist on type '{ red: ...; green: string; }'

const c = { rde: [1, 2, 3] } satisfies Record<'red', Color>; // ❌ TS2353: 'rde' does not exist in type 'Record<"red", Color>'
```

Với `a` có annotation, kiểu của `a.green` là `Color`, vì `Record<string, Color>` đã xoá thông tin rằng `green` là chuỗi. Với `b` dùng `satisfies`, compiler vẫn kiểm tra `b` khớp `Record<string, Color>`, nhưng kiểu của `b.green` là `string` và `b.red` là tuple `[number, number, number]`. Vì vậy `b.green.toUpperCase()` hợp lệ, còn `a.green!` cần ép kiểu. `satisfies` không đổi runtime: nó chỉ là kiểm tra compile và không sinh code.

Bảng so sánh các cách khai báo:

| Cách viết | Bắt lỗi sai | Kiểu của biến |
|---|---|---|
| `const x: T = v` | Có | `T`, mất chi tiết của `v` |
| `const x = v satisfies T` | Có | Suy luận từ `v`, giữ chi tiết |
| `const x = v as T` | Gần như không | `T`, không kiểm tra gì |
| `const x = v as const satisfies T` | Có | Literal và readonly, giữ chi tiết |

Kết hợp `as const` và `satisfies` cho mảng cấu hình có cả kiểm tra hình dạng lẫn literal:

```ts
type Route = { path: string; auth: boolean };
const routes = [
  { path: '/', auth: false },
  { path: '/me', auth: true },
] as const satisfies readonly Route[];

type Path = (typeof routes)[number]['path']; // kiểu: "/" | "/me"
const pth: Path = '/x'; // ❌ TS2322: Type '"/x"' is not assignable to type '"/" | "/me"'
```

`satisfies readonly Route[]` đảm bảo mọi phần tử đúng hình dạng, còn `as const` giữ `path` là literal. Kết quả: `Path` là union đúng các đường dẫn đã khai báo, và thêm một route mới với `path` khác sẽ cập nhật kiểu. Lợi ích này không có được nếu dùng annotation `Route[]`, vì khi đó `path` là `string`.

## 9. Kiểu recursion

Type alias có thể tự tham chiếu đến chính nó, cho phép mô tả cấu trúc lồng nhau có độ sâu tuỳ ý:

```ts
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

type DeepReadonly<T> = T extends (...a: any[]) => any ? T
  : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

declare const c: DeepReadonly<{ db: { hosts: string[] } }>;
c.db.hosts.push('x'); // ❌ TS2339: Property 'push' does not exist on type 'readonly string[]'

const ok: Json = { a: [1, { b: null }] };
const no: Json = { d: new Date() }; // ❌ TS2322: Date không phải Json
```

`Json` mô tả đúng tập giá trị có thể serialize thành JSON. `Date` bị loại vì nó không có trong union, dù JavaScript có thể gọi `JSON.stringify` trên nó: kiểu chỉ chứa những gì mà `Json` cho phép, và `Date` serialize thành chuỗi chứ không phải chính nó.

`DeepReadonly` recursion qua object. Nhánh đầu loại trừ function, vì mapped type trên một function không có ý nghĩa. Nhánh thứ hai dùng mapped type homomorphic nên giữ nguyên các thuộc tính, và thêm `readonly` vào mọi tầng. Recursion dừng khi gặp kiểu nguyên thuỷ, vì nhánh cuối trả về `T`.

## 10. Lỗi thường gặp

Ép kiểu key để qua compiler là một lỗi thường gặp. Điều này che lỗi thật sự khi key không có trong object:

```ts
const handlers = { a: () => 1, b: () => 2 };
declare const key: string;

// ❌ ép kiểu cho qua: key không nằm trong handlers thì ném TypeError lúc chạy
handlers[key as keyof typeof handlers]();

// ✅ kiểm tra thật
const isKey = (k: string): k is keyof typeof handlers => Object.hasOwn(handlers, k);
if (isKey(key)) handlers[key]();
```

`as keyof typeof handlers` là một lời hứa không được kiểm chứng. `isKey` là type predicate: nó kiểm tra lúc runtime bằng `Object.hasOwn`, và chỉ khi kết quả đúng thì compiler narrow `key`. `Object.hasOwn` dùng thay vì `in` để tránh key inheritance từ prototype như `toString`.

Lỗi khác là viết kiểu quá thông minh. Conditional lồng nhiều tầng làm thông báo lỗi khó đọc, vì compiler báo lỗi tại một điều kiện sâu bên trong thay vì tại chỗ dùng. Type-check cũng chậm hơn, và với tổ hợp lớn compiler từ chối (đã kiểm: template literal với một union 60 thành viên, ghép ba lần, báo `TS2590`). Khi overload hoặc hai kiểu tường minh đủ dùng, chọn chúng: code đơn giản hơn mà kết quả giống hệt.

## 11. Câu hỏi phỏng vấn

> [!question]- `keyof typeof obj` nghĩa là gì?
> `typeof obj` lấy kiểu của giá trị `obj`, rồi `keyof` lấy union tên thuộc tính của kiểu đó. Kết quả là union các literal tên key của `obj`.

> [!question]- Distributive conditional type là gì, tắt thế nào?
> Khi tham số kiểu đứng trần trong vế kiểm tra và nhận union, điều kiện được áp cho từng thành viên rồi gộp lại bằng union. Tắt bằng cách bọc trong tuple: `[T] extends [U]`.

> [!question]- `satisfies` khác annotation ở đâu?
> Cả hai đều kiểm tra kiểu. Annotation làm biến mang kiểu khai báo và mất chi tiết của giá trị. `satisfies` giữ kiểu suy luận của biểu thức, nên vẫn biết chính xác từng thuộc tính là gì.

> [!question]- Tự viết `ReturnType`?
> `type R<T> = T extends (...a: any[]) => infer U ? U : never;`. Điều kiện khớp với mọi hàm, `infer U` bắt kiểu trả về, và các hàm không khớp cho `never`.

## Tham khảo

- [Handbook: Creating Types from Types](https://www.typescriptlang.org/docs/handbook/2/types-from-types.html)
- [Release notes 4.9: satisfies](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html)
- [Release notes 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)

Bài trước: [Generics](06-generics.md) · Bài sau: [Utility types](08-utility-types.md)
