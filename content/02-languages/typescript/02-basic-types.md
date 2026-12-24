---
title: "TypeScript: kiểu cơ bản và type inference"
status: done
---

# TypeScript: kiểu cơ bản và type inference

> [!summary] Tóm tắt
> - Type là **tập hợp giá trị**. Ghi kiểu bằng `: Type` sau tên; không ghi thì TypeScript **suy ra** (inference) từ giá trị khởi tạo và vị trí sử dụng.
> - Kiểu khai báo của biến là ranh giới. Trong phạm vi ranh giới đó, kiểu **hiện tại** của biến được thu hẹp (narrowing) theo phép gán và phép kiểm tra.
> - `any` tắt kiểm tra và lan truyền; `unknown` nhận mọi giá trị nhưng bắt phải thu hẹp trước khi dùng; `never` là tập rỗng.
> - `const` giữ **literal type** (`'GET'`); `let` và thuộc tính object bị **widening** thành kiểu rộng (`string`).
> - TypeScript dùng **structural typing**: hai kiểu tương thích khi có đủ thành viên cần thiết, không cần cùng tên.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict`. Các mã lỗi ghi trong bài là mã mà compiler này báo.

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

Kiểu gắn với **biến**, không gắn với giá trị. Khi khai báo `let age: number`, tập giá trị cho phép của `age` là mọi `number`. Phép gán `age = 'ba mươi'` được kiểm tra theo tập đó, nên báo lỗi ngay, không chờ đến lúc chạy.

Có hai khái niệm cần tách ra. **Declared type** là kiểu viết trong annotation hoặc suy ra từ khởi tạo, và nó không đổi suốt phạm vi của biến. **Narrowed type** là kiểu tại một vị trí cụ thể trong code, do TypeScript tính từ luồng điều khiển (xem [narrowing](03-interfaces-unions-narrowing.md#4-narrowing)). Ví dụ sau cho thấy narrowed type thay đổi theo phép gán, còn declared type thì không:

```ts
let w: string | number = 'x';
const wl: 'x' = w; // ❌ TS2322: 'string' is not assignable to '"x"'
```

Tại dòng thứ hai, TypeScript đã biết `w` vừa được gán `'x'`, nên kiểu hiện tại của `w` thu hẹp còn `string`. `string` không gán được vào `'x'` vì `'x'` là một giá trị cụ thể. Declared type `string | number` vẫn không đổi, chỉ có kiểu tại vị trí này là hẹp lại.

## 2. Kiểu nguyên thuỷ

| Kiểu | Giá trị | Ghi chú |
|---|---|---|
| `number` | `42`, `3.14`, `0xff`, `NaN`, `Infinity` | Là số IEEE 754 double, không tách int/float |
| `bigint` | `9007199254740993n` | Số nguyên có độ chính xác tuỳ ý, không trộn với `number` |
| `string` | `'a'`, `"b"`, `` `c ${d}` `` | Chuỗi UTF-16 |
| `boolean` | `true`, `false` | |
| `symbol` | `Symbol('id')` | `const` symbol có kiểu `unique symbol`, mỗi khai báo là một kiểu riêng |
| `null`, `undefined` | chính nó | Là kiểu riêng khi bật `strictNullChecks` (xem [strict](01-setup-tsconfig.md#5-họ-cờ-strict)) |

`bigint` và `number` không trộn được vì JavaScript coi chúng là hai kiểu khác nhau lúc chạy: `1n + 1` ném `TypeError`. TypeScript chặn từ bước compile:

```ts
const big: bigint = 9007199254740993n;
const mix = () => big + 1; // ❌ TS2365: Operator '+' cannot be applied to types 'bigint' and '1'
console.log(big + 1n); // 9007199254740994n
console.log(typeof NaN); // number
```

`NaN` có kiểu `number` vì IEEE 754 quy định nó là một giá trị của kiểu số. Vì vậy `typeof NaN` là `'number'`, và kiểm tra `NaN` phải dùng `Number.isNaN` hoặc `Object.is`, không dùng `=== NaN`.

> [!warning] Viết thường, không viết hoa
> `String`, `Number`, `Boolean`, `Object` là kiểu của wrapper object, tức object được tạo bằng `new String('x')`. Chúng gần như không dùng được trong thực tế và luôn có lỗi khi gán chuỗi nguyên thuỷ vào. Luôn dùng `string`, `number`, `boolean`, `object`.

```ts
const a: String = 'x';
const b: string = a; // ❌ TS2322: 'string' is a primitive, but 'String' is a wrapper object
```

## 3. Object

```ts
let data: { id: number; name: string } = { id: 1, name: 'thien' };
data = { id: 2 }; // ❌ TS2741: Property 'name' is missing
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

`port?: number` có nghĩa là thuộc tính có thể vắng mặt, và khi vắng mặt, đọc ra là `undefined`. Khi đọc, kiểu luôn là `number | undefined`. `readonly` chỉ là ràng buộc lúc type-check và chỉ áp dụng ở **một tầng**: `c.host` không gán được, nhưng `c.nested.x` vẫn gán được nếu `nested` là object khác. Muốn đóng băng lúc runtime phải dùng `Object.freeze`, và cũng chỉ có tác dụng một tầng.

### Ba kiểu dễ nhầm: `object`, `{}`, `Object`

Ba kiểu này có tập giá trị khác nhau:

| Kiểu | Nhận | Không nhận |
|---|---|---|
| `object` | Object, array, function (mọi giá trị không phải primitive) | Mọi primitive, gồm cả `null` |
| `{}` | Mọi thứ trừ `null`, `undefined` (gồm cả số và chuỗi) | `null`, `undefined` |
| `Object` | Gần như `{}` | `null`, `undefined` |

```ts
const a: object = 1; // ❌ TS2322
const b: {} = 1;     // hợp lệ: 1 thuộc tập {}
const c: {} = null;  // ❌ TS2322
```

`{}` nghe giống "object rỗng" nhưng thực tế là "mọi giá trị không null hay undefined", vì TypeScript chỉ kiểm tra các thành viên được khai báo và `{}` không khai báo thành viên nào. Muốn nói "một object bất kỳ với key chuỗi", dùng `Record<string, unknown>`.

### Index signature

Khi không biết trước tên key nhưng biết kiểu value, khai báo index signature. Quy tắc là **mọi** thuộc tính có tên chuỗi đều phải có kiểu tương thích với value:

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

Dòng `stock.grape` là rủi ro thật. Kiểu được khai báo là `number`, nhưng lúc chạy giá trị là `undefined`, và không có gì báo lỗi. Index signature nói dối về việc key có tồn tại. Có hai cách xử lý: bật [`noUncheckedIndexedAccess`](01-setup-tsconfig.md#nouncheckedindexedaccess) để kiểu trả về thành `number | undefined`, hoặc dùng `Map` để `get` trả về `undefined` một cách tường minh.

Một thuộc tính có tên cụ thể cũng phải tương thích với index signature, vì nó cũng là một key chuỗi:

```ts
interface Bad {
  [key: string]: number;
  label: string; // ❌ TS2411
}
```

## 4. Array và tuple

```ts
const a: number[] = [1, 2];
const b: Array<number> = [1, 2];              // giống hệt cách trên
const users: (string | number)[] = ['thien', 123];
const ro: readonly number[] = [1, 2];         // = ReadonlyArray<number>
ro.push(3); // ❌ TS2339
```

`string | number[]` nghĩa là "một chuỗi, hoặc một mảng số". Mảng chứa cả chuỗi và số phải viết `(string | number)[]`. Dấu ngoặc là thứ phân biệt hai nghĩa này, vì `[]` gắn chặt với kiểu đứng trước nó.

### Tuple

Tuple là mảng có **độ dài và kiểu từng vị trí** cố định. Thứ tự có ý nghĩa, và kiểu của phần tử phụ thuộc vào chỉ số:

```ts
const pair: [string, number] = ['a', 1];
const wrong: [string, number] = [1, 'a']; // ❌ TS2322 TS2322 (hai phần tử sai, hai lỗi)
pair[2]; // ❌ TS2493: Tuple type '[string, number]' of length '2' has no element at index '2'

let skill: [string, number, boolean?] = ['ts', 3];   // phần tử cuối tuỳ chọn
type Named = [name: string, ...scores: number[]];    // nhãn và rest
const s: Named = ['An', 9, 8];
type Len = (typeof skill)['length']; // kiểu: 2 | 3
```

`Len` là `2 | 3` vì phần tử thứ ba là tuỳ chọn. Đây là kiểu literal được tính từ cấu trúc của tuple, không phải số ngẫu nhiên.

> [!warning] Tuple vẫn là array
> Tuple có `push` tại runtime, và TypeScript không chặn `push` trừ khi khai báo `readonly`. Vì tuple vẫn là array, `length` lúc runtime có thể lớn hơn số phần tử khai báo.

```ts
const t: [number, number] = [1, 2];
t.push(3);
console.log(t.length); // 3

const r: readonly [number, number] = [1, 2];
r.push(3); // ❌ TS2339: Property 'push' does not exist on type 'readonly [number, number]'
```

| | Array | Tuple |
|---|---|---|
| Độ dài | Tuỳ ý | Cố định (trừ phần tử tuỳ chọn và rest) |
| Kiểu phần tử | Một kiểu chung | Riêng cho từng vị trí |
| Dùng khi | Danh sách có số phần tử không biết trước | Cặp giá trị có thứ tự, ví dụ `[value, setValue]` |

## 5. any, unknown, never, void

Bốn kiểu này đứng ở bốn đầu của phổ kiểu, và việc hiểu chúng là hiểu cách TypeScript kiểm tra một giá trị có được phép đi đâu.

### any: tắt kiểm tra

```ts
let fullName: any = 'thien';
fullName = 123;             // được
fullName.foo.bar();         // không báo lỗi, chạy sẽ ném TypeError
const n: string = fullName; // any lan sang biến đã có kiểu
```

`any` không phải là "kiểu chưa biết". Nó là lệnh tắt kiểm tra. Thao tác trên `any` trả về `any`, nên `any` lan qua mọi phép gọi, phép truy cập và phép gán. `fullName.foo.bar()` không báo gì vì compiler không kiểm tra gì cả, và lỗi xảy ra lúc chạy. Dùng `any` tạm thời khi chuyển đổi code cũ là chấp nhận được. ESLint có `@typescript-eslint/no-explicit-any` và họ `no-unsafe-*` để theo dõi việc `any` lan ra.

### unknown: nhận mọi thứ, dùng phải kiểm tra

`unknown` là kiểu đại diện cho mọi giá trị, nhưng không có thao tác nào được phép trên nó cho đến khi thu hẹp:

```ts
const raw: unknown = JSON.parse('"xin chao"');
raw.toUpperCase(); // ❌ TS18046: 'raw' is of type 'unknown'
if (typeof raw === 'string') {
  console.log(raw.toUpperCase()); // XIN CHAO
}
```

`JSON.parse` trả về `any`. Gán nó vào biến `unknown` như trên là cách chặn `any` lan ra: từ điểm đó trở đi, mọi thao tác phải đi qua kiểm tra. Quy tắc gán cũng khác với `any`: giá trị `unknown` không gán được vào `number`, dù là `const n: number = raw` cũng báo `TS2322`.

### never: không bao giờ có giá trị

`never` là tập rỗng: không có giá trị nào thuộc kiểu này.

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

`never` xuất hiện khi hàm không bao giờ trả về (luôn ném lỗi hoặc vòng lặp vô hạn), khi mọi nhánh đã bị loại, hoặc khi giao của hai kiểu không có phần chung. Trong `id`, vế phải của `??` có kiểu `never`, nên kiểu của biểu thức chỉ còn `string`. Điều này cũng là nền tảng của [exhaustive check](03-interfaces-unions-narrowing.md#6-exhaustive-check).

### void: giá trị trả về bị bỏ qua

```ts
function log(m: string): void {
  console.log(m);
}
const r = log('hi');   // in: hi
console.log(r); // undefined
```

`void` là một kiểu trả về nghĩa là "đừng dùng giá trị này". Khác với `undefined`, một hàm khai báo `void` không được trả về giá trị nào cả:

```ts
function f(): void {
  return 42; // ❌ TS2322
}
```

Kiểu **hàm** có trả về `void` lại cho phép gán một hàm có giá trị trả về vào nó, vì người viết kiểu đã nói rằng họ không dùng giá trị đó:

```ts
const out: number[] = [];
[1, 2].forEach((x) => out.push(x)); // push trả number, vẫn hợp lệ
type Cb = () => void;
const cb: Cb = () => 42; // hợp lệ
const v = cb(); // kiểu: void
```

Khi `cb` được gọi qua kiểu `Cb`, kết quả có kiểu `void`, nên `v` không thể dùng được. Nếu cần giá trị `42`, khai báo `cb` với kiểu `() => number`.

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

Nhìn kiểu như **tập hợp giá trị**: `A` gán được vào `B` khi tập của `A` nằm trong tập của `B`. `unknown` là tập lớn nhất và `never` là tập rỗng, nên `never` gán được vào mọi kiểu còn `unknown` không gán được vào kiểu nào ngoài chính nó và `any`. `any` đứng ngoài quy tắc này vì nó tắt phép kiểm tra.

## 6. Type inference

Compiler suy kiểu từ giá trị khởi tạo, và kết quả suy luận được dùng làm declared type:

```ts
const a = 1; // kiểu: 1
let b = 1; // kiểu: number
const c = [1, null]; // kiểu: (number | null)[]
const d = { id: 1, tags: ['x'] }; // kiểu: { id: number; tags: string[] }
function half(n: number) { return n / 2; }
type H = ReturnType<typeof half>; // kiểu: number
```

Với `let`, khởi tạo bằng `null` hoặc mảng rỗng, TypeScript dùng **evolving type**: kiểu được cập nhật theo các phép gán sau đó, thay vì cố định ngay từ khởi tạo:

```ts
let v = null;   // kiểu tại đây: null
v = 'a';        // kiểu sau phép gán: string
const n1: number = v; // ❌ TS2322: 'string' is not assignable to 'number'

let arr = [];   // evolving array
arr.push(1);    // kiểu: number[]
const s1: string[] = arr; // ❌ TS2322: 'number[]' is not assignable to 'string[]'
```

Vì vậy `let selected = null; selected = 'a';` không lỗi, nhưng nếu muốn ý định rõ ràng thì ghi kiểu tường minh. Mảng rỗng cũng cần annotation nếu không có phép gán nào đi trước đó để compiler học được kiểu phần tử.

**Contextual typing** là một chiều khác của suy luận: kiểu đến từ vị trí sử dụng, không đến từ giá trị. Tham số của callback được suy từ kiểu của hàm được gọi:

```ts
[1, 2].map((n) => n.toFixed(1)); // n là number, vì map trên number[]
type Cmp = (a: number, b: number) => number;
const asc: Cmp = (a, b) => a - b; // a, b là number, lấy từ Cmp
```

Hai chiều này hoạt động cùng nhau: `(a, b)` trong `asc` không có annotation, nhưng kiểu của nó được suy từ `Cmp` ở vị trí gán. Nếu bỏ annotation của `Cmp` và của `a`, `b`, các tham số thành `any` ngầm và `noImplicitAny` báo lỗi.

| Nên ghi kiểu | Nên để suy luận |
|---|---|
| Tham số hàm (không có nguồn nào khác để suy) | Biến cục bộ có giá trị khởi tạo |
| Giá trị trả về của API công khai, để hợp đồng không đổi khi thân hàm đổi | Tham số callback đã có ngữ cảnh |
| Object dự định khớp một hợp đồng (dùng `satisfies` nếu muốn giữ chi tiết) | Kết quả hiển nhiên |
| Mảng rỗng, biến khởi tạo `null` | |

```ts
const list: number[] = [];
list.push('a'); // ❌ TS2345: 'string' is not assignable to 'number'
```

## 7. Literal type và widening

Literal type là kiểu chỉ gồm một giá trị: `'GET'`, `200`, `true`. Chúng hữu ích khi kết hợp thành union để mô tả tập giá trị hợp lệ:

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

Quy tắc **widening**: khi một literal được gán vào vị trí **có thể thay đổi** (biến `let`, thuộc tính object, phần tử mảng), kiểu của vị trí đó được nới thành kiểu cha `string`, `number` hay `boolean`. Lý do là nếu không nới, `opts.method = 'POST'` sau đó sẽ bị coi là sai, mặc dù người viết không có ý đó. `const` không gán lại được nên giữ nguyên literal.

Ba cách sửa, và mỗi cách giữ hoặc không giữ literal theo cách khác nhau:

```ts
type Method = 'GET' | 'POST';
const a: { method: Method } = { method: 'GET' };   // ghi kiểu, object có kiểu tường minh
const b = { method: 'GET' as const };              // as const một thuộc tính
const c = { method: 'GET' } as const;              // cả object thành readonly
type C = typeof c; // kiểu: { readonly method: "GET" }
```

Cách `a` là lựa chọn an toàn nhất khi có hợp đồng rõ ràng. `as const` giữ literal và thêm `readonly` vào mọi tầng của literal, nên nó hợp với dữ liệu cố định như bảng tra cứu. Chi tiết và cách `satisfies` kết hợp với `as const` ở [bài toán tử kiểu](07-type-operators.md#8-as-const-và-satisfies).

## 8. Structural typing

TypeScript kiểm tra tương thích giữa hai kiểu bằng cách so từng thành viên. Kiểu `A` gán được vào kiểu `B` khi `A` có đủ mọi thành viên mà `B` yêu cầu, và kiểu của từng thành viên đó tương thích. Tên kiểu không tham gia vào phép kiểm tra:

```ts
type Point = { x: number; y: number };
const p3 = { x: 1, y: 2, z: 3 };
const p: Point = p3; // được: p3 có đủ x và y, z thừa không sao
const q: Point = { x: 1, y: 2, z: 3 }; // ❌ TS2353: 'z' does not exist in type 'Point'
```

`p3` là một biến, và kiểu của nó được suy là `{ x: number; y: number; z: number }`. Phép gán `p3` vào `Point` chỉ kiểm tra `x` và `y`, nên thành viên thừa `z` không bị coi là lỗi. Với object literal viết trực tiếp, TypeScript áp dụng thêm **excess property check**: một literal "tươi" (fresh object literal) không được có thuộc tính ngoài kiểu đích. Kiểm tra này chỉ áp dụng cho literal viết tại chỗ, vì một biến trung gian có thể mang thuộc tính thêm vì lý do khác và không có ý nghĩa là lỗi. Nó bắt được lỗi gõ sai tên như `{ nmae: 'An' }`, vốn là lỗi phổ biến nhất mà structural typing không bắt được.

Hệ quả của structural typing là hai kiểu cùng hình dạng thì lẫn được vào nhau:

```ts
type UserId = string;
type OrderId = string;
const getUser = (id: UserId) => id;
const orderId: OrderId = 'o-1';
getUser(orderId); // không báo lỗi: UserId và OrderId đều là string
```

`type UserId = string` là alias, không tạo kiểu mới. Muốn phân biệt, dùng [branded type](13-patterns-and-anti-patterns.md#2-branded-type): gắn một thuộc tính phantom chỉ tồn tại trong kiểu, không tồn tại lúc runtime.

## 9. Type assertion

`value as T` bảo compiler "coi giá trị này là `T`". Nó **không chuyển đổi và không kiểm tra gì lúc runtime**. Phép `as` chỉ được chấp nhận khi hai kiểu có quan hệ comparability, tức là một trong hai phải gán được vào kiểu kia:

```ts
type One = string;
type Two = string | number;
type Three = 'hello';

let a: One = 'hello';
let b = a as Two;    // sang kiểu rộng hơn: hợp lệ
let c = a as Three;  // sang kiểu hẹp hơn: hợp lệ vì 'hello' gán được vào string
console.log(typeof b); // string
console.log(typeof c); // string
```

Khi hai kiểu không có quan hệ, `as` bị từ chối và phải đi qua `unknown`:

```ts
10 as string; // ❌ TS2352: Conversion of type 'number' to type 'string' may be a mistake
10 as unknown as string; // compiler im lặng, giá trị vẫn là số
```

`as unknown as string` là cách nói dối hoàn toàn: hai bước đều hợp lệ, không có kiểm tra nào ở giữa, và giá trị vẫn là số. Ví dụ dưới đây cho thấy hậu quả: hàm trả về một union, và `as` chọn một nhánh mà không có gì đảm bảo nhánh đó đúng.

```ts
const addOrConcat = (a: number, b: number, mode: 'add' | 'concat'): number | string =>
  mode === 'add' ? a + b : '' + a + b;

const s = addOrConcat(2, 2, 'concat') as string; // đúng, lúc chạy là '22'
const n = addOrConcat(2, 2, 'concat') as number; // nói dối compiler
console.log(typeof n, n); // string 22
```

Ở dòng cuối, `n` có kiểu `number` nhưng giá trị là chuỗi `'22'`. Mọi thao tác số trên `n` sau đó sẽ sai mà không báo lỗi. Đây là lý do `as` nên là lựa chọn cuối, và cần thu hẹp bằng [type guard](03-interfaces-unions-narrowing.md#7-type-predicate-và-assertion-function) khi có thể.

Non-null assertion `!` bỏ `null` và `undefined` khỏi kiểu tại vị trí đó, cũng không kiểm tra gì lúc runtime:

```ts
const el = document.getElementById('avatar') as HTMLImageElement | null;
if (el) el.src = '';

const img = document.querySelector('img')!; // "chắc chắn không null"
const old = <HTMLImageElement>document.getElementById('avatar'); // cú pháp cũ
```

Cú pháp `<T>value` không dùng được trong file `.tsx` (vì `<` là đầu của JSX) và bị `erasableSyntaxOnly` cấm; luôn dùng `as`. `getElementById` nhận **id**, không nhận selector: viết `'avatar'`, không viết `'#avatar'`, vì nếu sai thì kết quả là `null` lúc runtime mà kiểu `as ... | null` vẫn cho qua.

| Cách | Kiểm tra lúc compile | Kiểm tra lúc runtime |
|---|---|---|
| Annotation `: T` | Đầy đủ, mọi giá trị gán vào phải thuộc T | Không |
| `satisfies T` | Đầy đủ, giữ kiểu suy luận của biểu thức | Không |
| `as T` | Rất lỏng, chỉ cần comparability | Không |
| Type guard / validator | Thu hẹp theo kết quả kiểm tra | **Có**, vì kiểm tra thật |

## 10. Lỗi thường gặp

Dữ liệu từ ngoài (HTTP, file, localStorage) không có kiểu thật. `await res.json()` trả về `any`, và `as User` chỉ đổi cách compiler nhìn chứ không kiểm tra hình dạng dữ liệu:

```ts
declare const res: Response;
type User = { name: string };

// ❌ tin tưởng dữ liệu ngoài: nếu server trả về thiếu name, lỗi xuất hiện sau đó rất xa
const u1 = (await res.json()) as User;

// ✅ nhận unknown rồi validate
const body: unknown = await res.json();
```

Dấu `!` che đi một trường hợp mà code thật sự có thể gặp. Với `Map`, `get` trả về `undefined` khi key thiếu, nên cần xử lý trường hợp đó:

```ts
declare const map: Map<string, number>;

// ❌ dấu ! che lỗi: nếu 'k' không có, a là NaN và không có gì báo lỗi
const a = map.get('k')! + 1;

// ✅ xử lý trường hợp thiếu
const v = map.get('k');
if (v === undefined) throw new Error('thiếu k');
const b = v + 1;
```

## 11. Câu hỏi phỏng vấn

> [!question]- `any` khác `unknown` thế nào?
> Cả hai nhận mọi giá trị. `any` cho thao tác tuỳ ý và lan sang nơi khác vì nó tắt kiểm tra; `unknown` không cho làm gì tới khi đã thu hẹp, và không gán được vào kiểu cụ thể. Dữ liệu chưa biết thì dùng `unknown`.

> [!question]- `void`, `undefined`, `never` khác nhau ra sao?
> `undefined` là một giá trị. `void` là kiểu trả về nghĩa là "đừng dùng giá trị trả về". `never` là tập rỗng, dùng cho hàm không bao giờ trả về.

> [!question]- Vì sao `let x = 'a'` có kiểu `string` còn `const x = 'a'` có kiểu `'a'`?
> `let` có thể gán lại nên bị widening sang kiểu rộng để gán các giá trị khác sau này không bị báo lỗi giả. `const` không gán lại được, nên kiểu hẹp nhất là an toàn.

> [!question]- `as` có đổi được kiểu dữ liệu lúc chạy không?
> Không. Nó chỉ đổi cách compiler nhìn. Muốn đổi giá trị dùng `Number()`, `String()`, hoặc hàm parse có kiểm tra.

> [!question]- Structural typing nghĩa là gì, và excess property check áp dụng khi nào?
> Tương thích được kiểm bằng hình dạng: đủ thành viên cần thiết là gán được, tên kiểu không quan trọng. Excess property check chỉ áp dụng cho object literal viết trực tiếp tại vị trí gán, để bắt lỗi gõ sai tên; biến trung gian không bị kiểm tra này.

## Tham khảo

- [Handbook: Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [Handbook: Object Types](https://www.typescriptlang.org/docs/handbook/2/objects.html)
- [Handbook: Type Compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)

Bài trước: [Cài đặt và tsconfig](01-setup-tsconfig.md) · Bài sau: [Interface, union và narrowing](03-interfaces-unions-narrowing.md)
