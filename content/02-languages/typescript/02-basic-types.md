---
title: "TypeScript: kiểu cơ bản và type inference"
status: done
---

# TypeScript: kiểu cơ bản và type inference

> [!summary] Tóm tắt 30 giây
> - Ghi kiểu bằng `: Type` sau tên. Không ghi thì TypeScript **suy ra** (inference).
> - Kiểu của biến được cố định lúc khai báo; gán giá trị khác kiểu là lỗi.
> - `any` tắt kiểm tra, `unknown` bắt kiểm tra trước khi dùng, `never` là kiểu không có giá trị nào.
> - `const` giữ **literal type** (`'GET'`), `let` bị **widening** thành `string`.
> - TypeScript dùng **structural typing**: khớp hình dạng là được, không cần cùng tên.

## Mục lục

- [1. Type annotation](#1-type-annotation)
- [2. Kiểu nguyên thuỷ](#2-kiểu-nguyên-thuỷ)
- [3. Object](#3-object)
- [4. Array và tuple](#4-array-và-tuple)
- [5. any, unknown, never, void](#5-any-unknown-never-void)
- [6. Type inference](#6-type-inference)
- [7. Literal type và widening](#7-literal-type-và-widening)
- [8. Structural typing](#8-structural-typing)
- [9. Type assertion](#9-type-assertion)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Type annotation

```ts
let age: number = 30;
let names: string[] = ['1', '2'];
function add(a: number, b: number): number {
  return a + b;
}
age = 'ba mươi'; // ❌ TS2322
```

Kiểu gắn với **biến**, không gắn với giá trị, và không đổi trong suốt phạm vi của biến. Cái có thể thay đổi là kiểu **đã thu hẹp** ở từng vị trí trong code ([narrowing](03-interfaces-unions-narrowing.md)).

## 2. Kiểu nguyên thuỷ

| Kiểu | Giá trị | Ghi chú |
|---|---|---|
| `number` | `42`, `3.14`, `0xff`, `NaN`, `Infinity` | Không tách int/float |
| `bigint` | `9007199254740993n` | Không trộn với `number` |
| `string` | `'a'`, `"b"`, `` `c ${d}` `` | |
| `boolean` | `true`, `false` | |
| `symbol` | `Symbol('id')` | `const` symbol có kiểu `unique symbol` |
| `null`, `undefined` | chính nó | Kiểu riêng khi `strictNullChecks` |

```ts
const big: bigint = 9007199254740993n;
const mix = () => big + 1; // ❌ TS2365
console.log(big + 1n); // 9007199254740994n
console.log(typeof NaN); // number
```

> [!warning] Viết thường, không viết hoa
> `String`, `Number`, `Boolean`, `Object` là kiểu của wrapper object. Luôn dùng `string`, `number`, `boolean`, `object`.

```ts
const a: String = 'x';
const b: string = a; // ❌ TS2322
```

## 3. Object

```ts
let data: { id: number; name: string } = { id: 1, name: 'thien' };
data = { id: 2 }; // ❌ TS2741
data.age = 30; // ❌ TS2339
```

Thuộc tính tuỳ chọn và chỉ đọc:

```ts
type Config = { readonly host: string; port?: number };
const c: Config = { host: 'localhost' };
c.host = 'x'; // ❌ TS2540
const port = c.port; // kiểu: number | undefined
console.log(c.port ?? 3000); // 3000
```

`readonly` chỉ chặn lúc type-check và chỉ ở **một tầng**. Muốn đóng băng lúc runtime phải dùng `Object.freeze`.

### Ba kiểu dễ nhầm: `object`, `{}`, `Object`

| Kiểu | Nhận | Không nhận |
|---|---|---|
| `object` | Object, array, function | Mọi primitive |
| `{}` | **Mọi thứ** trừ `null`, `undefined` | `null`, `undefined` |
| `Object` | Gần như `{}` | `null`, `undefined` |

```ts
const a: object = 1; // ❌ TS2322
const b: {} = 1;
const c: {} = null; // ❌ TS2322
```

Muốn nói "object bất kỳ với key chuỗi", dùng `Record<string, unknown>`.

### Index signature

Khi không biết trước tên key nhưng biết kiểu value:

```ts
interface StockByName {
  [name: string]: number;
}
const stock: StockByName = { apple: 5, banana: 10, orange: 7 };
stock.mango = 1;
stock.kiwi = 'nhiều'; // ❌ TS2322
console.log(stock.apple); // 5
console.log(stock.grape); // undefined
```

Value của mọi key phải đúng kiểu đã khai báo (có thể là union). Thuộc tính đặt tên cụ thể cũng phải tương thích:

```ts
interface Bad {
  [key: string]: number;
  label: string; // ❌ TS2411
}
```

Dòng `stock.grape` cho thấy rủi ro: kiểu nói là `number`, thực tế là `undefined`. Bật [`noUncheckedIndexedAccess`](01-setup-tsconfig.md#nouncheckedindexedaccess), hoặc dùng `Map`.

## 4. Array và tuple

```ts
const a: number[] = [1, 2];
const b: Array<number> = [1, 2];              // giống hệt cách trên
const users: (string | number)[] = ['thien', 123];
const ro: readonly number[] = [1, 2];         // = ReadonlyArray<number>
ro.push(3); // ❌ TS2339
```

`string | number[]` nghĩa là "một chuỗi, hoặc mảng số". Mảng chứa cả hai phải viết `(string | number)[]`.

### Tuple

Mảng có **độ dài và kiểu từng vị trí** xác định trước; thứ tự có ý nghĩa.

```ts
const pair: [string, number] = ['a', 1];
const wrong: [string, number] = [1, 'a']; // ❌ TS2322 TS2322
pair[2]; // ❌ TS2493

let skill: [string, number, boolean?] = ['ts', 3];   // phần tử cuối tuỳ chọn
type Named = [name: string, ...scores: number[]];    // nhãn và rest
const s: Named = ['An', 9, 8];
type Len = (typeof skill)['length']; // kiểu: 2 | 3
```

> [!warning] Tuple vẫn là array
> `push` không bị chặn, trừ khi khai báo `readonly`.

```ts
const t: [number, number] = [1, 2];
t.push(3);
console.log(t.length); // 3

const r: readonly [number, number] = [1, 2];
r.push(3); // ❌ TS2339
```

| | Array | Tuple |
|---|---|---|
| Độ dài | Tuỳ ý | Cố định (trừ optional, rest) |
| Kiểu phần tử | Một kiểu chung | Riêng cho từng vị trí |
| Dùng khi | Danh sách | Cặp giá trị, ví dụ `[value, setValue]` |

## 5. any, unknown, never, void

### any: tắt kiểm tra

```ts
let fullName: any = 'thien';
fullName = 123;             // được
fullName.foo.bar();         // không báo lỗi, chạy sẽ ném TypeError
const n: string = fullName; // any lan sang biến đã có kiểu
```

`any` **lây lan**: kết quả của mọi thao tác trên nó cũng là `any`. Chỉ dùng tạm khi chuyển đổi code cũ. ESLint: `@typescript-eslint/no-explicit-any` và họ `no-unsafe-*`.

### unknown: nhận mọi thứ, dùng phải kiểm tra

```ts
const raw: unknown = JSON.parse('"xin chao"');
raw.toUpperCase(); // ❌ TS18046
if (typeof raw === 'string') {
  console.log(raw.toUpperCase()); // XIN CHAO
}
```

`JSON.parse` trả về `any`; gán vào `unknown` như trên là cách chặn `any` lan ra.

### never: không bao giờ có giá trị

```ts
function fail(msg: string): never {
  throw new Error(msg);
}
function forever(): never {
  while (true) {}
}
function id(x?: string) {
  return x ?? fail('thiếu id');
}
type R = ReturnType<typeof id>; // kiểu: string
type Impossible = string & number; // kiểu: never
```

`never` xuất hiện khi: hàm luôn ném lỗi hoặc không kết thúc, mọi nhánh đã được loại hết, giao của hai kiểu không trùng nhau. Ứng dụng chính là [exhaustive check](03-interfaces-unions-narrowing.md#6-exhaustive-check).

### void: giá trị trả về bị bỏ qua

```ts
function log(m: string): void {
  console.log(m);
}
const r = log('hi');   // in: hi
console.log(r); // undefined
```

Kiểu **hàm** trả về `void` cho phép gán hàm có trả giá trị, vì người gọi đã hứa không dùng nó:

```ts
const out: number[] = [];
[1, 2].forEach((x) => out.push(x)); // push trả number, vẫn hợp lệ
type Cb = () => void;
const cb: Cb = () => 42;
const v = cb(); // kiểu: void

function f(): void {
  return 42; // ❌ TS2322
}
```

### So sánh

| | Gán **vào** nó | Gán **nó** cho kiểu khác | Dùng trực tiếp |
|---|---|---|---|
| `any` | Mọi thứ | Mọi kiểu (trừ `never`) | Tuỳ ý, không kiểm tra |
| `unknown` | Mọi thứ | Chỉ `unknown`, `any` | Không, phải narrow |
| `never` | Chỉ `never` | Mọi kiểu | Không tồn tại giá trị |
| `void` | `undefined` | `void`, `unknown`, `any` | Không |

```mermaid
flowchart TB
    U["unknown: tập mọi giá trị"] --> P["string, number, object, ..."]
    P --> L["'a', 42, ..."]
    L --> N["never: tập rỗng"]
```

Nhìn kiểu như **tập hợp giá trị**: `unknown` là tập lớn nhất, `never` là tập rỗng. `any` đứng ngoài quy tắc này.

## 6. Type inference

```ts
const a = 1; // kiểu: 1
let b = 1; // kiểu: number
const c = [1, null]; // kiểu: (number | null)[]
const d = { id: 1, tags: ['x'] }; // kiểu: { id: number; tags: string[] }
function half(n: number) { return n / 2; }
type H = ReturnType<typeof half>; // kiểu: number
```

**Contextual typing**: kiểu đến từ vị trí sử dụng.

```ts
[1, 2].map((n) => n.toFixed(1)); // n là number
type Cmp = (a: number, b: number) => number;
const asc: Cmp = (a, b) => a - b;
```

| Nên ghi kiểu | Nên để suy luận |
|---|---|
| Tham số hàm (bắt buộc) | Biến cục bộ có giá trị khởi tạo |
| Giá trị trả về của API công khai | Tham số callback đã có ngữ cảnh |
| Object dự định khớp một hợp đồng | Kết quả hiển nhiên |
| Mảng rỗng, giá trị khởi tạo `null` | |

```ts
let selected = null;           // không đủ thông tin
selected = 'a';
let ok: string | null = null;  // rõ ý định
const list: number[] = [];
list.push('a'); // ❌ TS2345
```

## 7. Literal type và widening

Literal type là kiểu chỉ gồm một giá trị: `'GET'`, `200`, `true`.

```ts
type Method = 'GET' | 'POST';
declare function request(url: string, method: Method): void;

const m1 = 'GET'; // kiểu: "GET"
let m2 = 'GET'; // kiểu: string
request('/a', m1);
request('/a', m2); // ❌ TS2345

const opts = { method: 'GET' }; // kiểu: { method: string }
request('/a', opts.method); // ❌ TS2345
```

`let` và **thuộc tính của object** có thể bị gán lại nên TypeScript nới rộng (widening) literal thành kiểu cha.

Ba cách sửa:

```ts
type Method = 'GET' | 'POST';
const a: { method: Method } = { method: 'GET' };   // ghi kiểu
const b = { method: 'GET' as const };              // as const một thuộc tính
const c = { method: 'GET' } as const;              // cả object thành readonly
type C = typeof c; // kiểu: { readonly method: "GET" }
```

Chi tiết `as const` và `satisfies` ở [bài toán tử kiểu](07-type-operators.md#8-as-const-và-satisfies).

## 8. Structural typing

```ts
type Point = { x: number; y: number };
const p3 = { x: 1, y: 2, z: 3 };
const p: Point = p3;                        // được: có đủ x, y
const q: Point = { x: 1, y: 2, z: 3 }; // ❌ TS2353
```

Object literal viết **trực tiếp** bị thêm **excess property check** để bắt lỗi gõ sai tên. Đi qua biến trung gian thì không.

Hệ quả: hai kiểu cùng hình dạng thì lẫn được vào nhau.

```ts
type UserId = string;
type OrderId = string;
const getUser = (id: UserId) => id;
const orderId: OrderId = 'o-1';
getUser(orderId); // không báo lỗi
```

Muốn phân biệt dùng [branded type](13-patterns-and-anti-patterns.md#2-branded-type).

## 9. Type assertion

`value as T` bảo compiler "coi giá trị này là `T`". **Không chuyển đổi và không kiểm tra gì lúc runtime.**

```ts
type One = string;
type Two = string | number;
type Three = 'hello';

let a: One = 'hello';
let b = a as Two;    // sang kiểu rộng hơn
let c = a as Three;  // sang kiểu hẹp hơn
console.log(typeof b); // string
console.log(typeof c); // string
```

Chỉ được ép khi hai kiểu có quan hệ; nếu không phải đi qua `unknown`:

```ts
10 as string; // ❌ TS2352
10 as unknown as string; // compiler im lặng, giá trị vẫn là số

const addOrConcat = (a: number, b: number, mode: 'add' | 'concat'): number | string =>
  mode === 'add' ? a + b : '' + a + b;

const s = addOrConcat(2, 2, 'concat') as string;
const n = addOrConcat(2, 2, 'concat') as number; // nói dối compiler
console.log(typeof n, n); // string 22
```

DOM và non-null assertion `!`:

```ts
const el = document.getElementById('avatar') as HTMLImageElement | null;
if (el) el.src = '';

const img = document.querySelector('img')!; // "chắc chắn không null"
const old = <HTMLImageElement>document.getElementById('avatar'); // cú pháp cũ
```

Cú pháp `<T>value` không dùng được trong file `.tsx` và bị `erasableSyntaxOnly` cấm; luôn dùng `as`. Lưu ý `getElementById` nhận **id**, không nhận selector: viết `'avatar'`, không viết `'#avatar'`.

| Cách | Kiểm tra lúc compile | Kiểm tra lúc runtime |
|---|---|---|
| Annotation `: T` | Đầy đủ | Không |
| `satisfies T` | Đầy đủ, giữ kiểu suy luận | Không |
| `as T` | Rất lỏng | Không |
| Type guard / validator | Narrow theo kết quả | **Có** |

## 10. Lỗi thường gặp

```ts
declare const res: Response;
type User = { name: string };

// ❌ tin tưởng dữ liệu ngoài
const u1 = (await res.json()) as User;

// ✅ nhận unknown rồi validate
const body: unknown = await res.json();
```

```ts
declare const map: Map<string, number>;

// ❌ dấu ! che lỗi
const a = map.get('k')! + 1;

// ✅ xử lý trường hợp thiếu
const v = map.get('k');
if (v === undefined) throw new Error('thiếu k');
const b = v + 1;
```

## 11. Câu hỏi phỏng vấn

> [!question]- `any` khác `unknown` thế nào?
> Cả hai nhận mọi giá trị. `any` cho dùng tuỳ ý và lan sang nơi khác; `unknown` không cho làm gì tới khi đã narrow. Dữ liệu chưa biết thì dùng `unknown`.

> [!question]- `void`, `undefined`, `never` khác nhau ra sao?
> `undefined` là một giá trị. `void` nghĩa là "đừng dùng giá trị trả về". `never` nghĩa là không bao giờ trả về.

> [!question]- Vì sao `let x = 'a'` có kiểu `string` còn `const x = 'a'` có kiểu `'a'`?
> `let` có thể gán lại nên bị widening; `const` không thể nên giữ literal type.

> [!question]- `as` có đổi được kiểu dữ liệu lúc chạy không?
> Không. Nó chỉ đổi cách compiler nhìn. Muốn đổi giá trị dùng `Number()`, `String()`…

## Tham khảo

- [Handbook: Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [Handbook: Object Types](https://www.typescriptlang.org/docs/handbook/2/objects.html)
- [Handbook: Type Compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)

Bài trước: [Cài đặt và tsconfig](01-setup-tsconfig.md) · Bài sau: [Interface, union và narrowing](03-interfaces-unions-narrowing.md)
