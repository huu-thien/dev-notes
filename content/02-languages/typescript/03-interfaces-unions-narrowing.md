---
title: "TypeScript: interface, type alias, union và narrowing"
status: done
---

# TypeScript: interface, type alias, union và narrowing

> [!summary] Tóm tắt
> - `interface` và `type` đều đặt tên cho kiểu object. `interface` có **declaration merging** và `extends`; `type` viết được union, tuple, mapped type và conditional type.
> - `A | B` là tập hợp hợp: giá trị thuộc A **hoặc** B, và chỉ truy cập được thành viên chung. `A & B` là giao: giá trị thoả cả hai.
> - **Narrowing** là TypeScript thu hẹp kiểu theo luồng điều khiển của code. Compiler đi qua từng nhánh `if`, `switch`, `&&`, `?:` và tính kiểu của biến tại mỗi điểm.
> - **Discriminated union** kết hợp với **exhaustive check** bằng `never` để compiler báo khi quên một trường hợp.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict`.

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

**Type alias** đặt tên mới cho một kiểu bất kỳ bằng cú pháp `type Ten = <kiểu>`. Vế phải có thể là bất cứ thứ gì: primitive, union, tuple, hàm, object.

```ts
type Primitive = string | number | boolean;
type Id = string;
type Point = [number, number];
type Handler = (e: string) => void;

const result: Primitive = '123';
```

Alias không tạo kiểu mới. `Id` và `string` là cùng một kiểu, nên thay thế cho nhau được. Điều này khác với một class hay interface, vốn tạo ra một kiểu có tên riêng trong hệ thống kiểu.

**Interface** khai báo hình dạng của object, và có thể inheritance qua `extends`:

```ts
interface Animal { name: string }
interface Dog extends Animal { bark(): void }

const rex: Dog = { name: 'Rex', bark() { console.log('gâu'); } };
rex.bark(); // gâu
```

`extends` ở đây là kiểm tra: `Dog` phải có tất cả thành viên của `Animal` và thêm `bark`. Khi kiểm tra, TypeScript so sánh cấu trúc, không so tên, nên `rex` gán được vào `Animal` mà không cần khai báo quan hệ inheritance nào ở runtime.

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

Hai khai báo `interface` cùng tên được gộp thành một. Đây là cơ chế để bổ sung kiểu vào một khai báo đã có, ví dụ khi thư viện công bố một interface và người dùng muốn thêm thuộc tính:

```ts
interface Box { w: number }
interface Box { h: number }
const b: Box = { w: 1, h: 2 }; // Box có cả w và h
```

Với `type`, cùng tên là lỗi `TS2300: Duplicate identifier`:

```ts
type T = { a: number };
type T = { b: number }; // ❌ TS2300
```

Merging là lý do chính để chọn `interface` cho API công khai mà người khác cần mở rộng. Module augmentation ([chi tiết](10-modules-declarations.md#5-augmentation)) dựa trên cơ chế này.

### extends báo xung đột, & thì không

Khi `extends` gặp thuộc tính cùng tên nhưng kiểu không tương thích, compiler báo lỗi tại khai báo con. Khi dùng `&`, cùng thuộc tính đó **không** báo lỗi tại chỗ khai báo, mà kiểu của thuộc tính thành giao của hai kiểu, và giao của `string` với `number` là `never`:

```ts
interface A { id: string }
interface B extends A { id: number } // ❌ TS2430: Types of property 'id' are incompatible

type C = { id: string } & { id: number };
declare const c: C;
type CId = C['id']; // kiểu: never
```

Điều này khiến lỗi xuất hiện muộn hơn: `C` không báo lỗi gì, nhưng không có giá trị nào thoả nó, nên mọi object gán vào `C` đều thất bại tại chỗ gán. Vì vậy `extends` tốt hơn cho việc mở rộng có kiểm soát.

### Index signature ngầm

```ts
interface IUser { name: string }
type TUser = { name: string };
declare const i: IUser;
declare const t: TUser;

const x: Record<string, unknown> = i; // ❌ TS2322
const y: Record<string, unknown> = t; // hợp lệ
```

`type` alias được coi là có **implicit index signature**: một object literal type có thể gán vào `Record<string, ...>`. Interface không được coi như vậy, vì interface có thể được mở rộng ở nơi khác (merging), và TypeScript không đảm bảo mọi thuộc tính tương lai đều tương thích với index signature. Đây là lý do `Record<string, unknown>` nhận `type` nhưng không nhận `interface`.

> [!tip] Chọn cái nào
> Hợp đồng object và API công khai của thư viện: `interface`. Union, biến đổi kiểu, đặt tên cho kiểu không phải object: `type`. Quan trọng nhất là **nhất quán** trong dự án.

## 3. Union và intersection

Union là tập hợp hợp của các kiểu. Một giá trị thuộc `A | B` khi nó thuộc A hoặc thuộc B:

```ts
let id: number | string | boolean = 1;
id = 'a';
id = true;
id = {}; // ❌ TS2322
```

Với union, compiler chỉ cho truy cập thành viên có trong **mọi** thành viên của union, vì không biết giá trị thuộc nhánh nào:

```ts
type Cat = { name: string; meow(): void };
type Dog = { name: string; bark(): void };

function f(pet: Cat | Dog) {
  pet.name;   // được: cả Cat và Dog đều có name
  pet.bark(); // ❌ TS2339: Property 'bark' does not exist on type 'Cat | Dog'
}
```

Muốn gọi `bark`, phải biết `pet` là `Dog`. Đó là việc của narrowing ở mục 4.

Intersection là giao của các kiểu. Một giá trị thuộc `A & B` khi nó thoả cả A lẫn B, nên có đủ mọi thành viên của cả hai:

```ts
type Timestamps = { createdAt: Date; updatedAt: Date };
type User = { id: string; name: string };
type UserRecord = User & Timestamps;
const u: UserRecord = { id: '1', name: 'An' }; // ❌ TS2322: missing createdAt, updatedAt
```

| | `A \| B` | `A & B` |
|---|---|---|
| Tập giá trị | Hợp | Giao |
| Thuộc tính truy cập được | Phần chung | Tất cả |
| Giá trị phải thoả | Ít nhất một | Cả hai |

## 4. Narrowing

TypeScript phân tích **control flow** và tính kiểu của biến tại mỗi điểm trong code. Mỗi điều kiện kiểm tra thêm thông tin cho nhánh đi qua nó, và kết quả của các nhánh được hợp lại sau khi chúng kết thúc. Ví dụ dưới đây là một hàm có năm kiểu đầu vào và được xử lý từng bước:

```ts
function format(v: string | number | string[] | null | Date) {
  if (v === null) return 'trống';
  // tại đây v: string | number | string[] | Date
  if (typeof v === 'string') return v.toUpperCase();
  // tại đây v: number | string[] | Date
  if (typeof v === 'number') return v.toFixed(2);
  // tại đây v: string[] | Date
  if (Array.isArray(v)) return v.join(',');
  // tại đây v: Date
  return v.toISOString();
}
console.log(format('a')); // A
console.log(format(1)); // 1.00
console.log(format(['x', 'y'])); // x,y
console.log(format(null)); // trống
console.log(format(new Date(0))); // 1970-01-01T00:00:00.000Z
```

Đi theo trace: dòng `v === null` đưa `null` ra khỏi tập của `v` trong nhánh còn lại, vì nhánh `return` đã thoát khỏi hàm. Sau dòng đó, `v` không còn `null`. `typeof v === 'string'` tách `string` ra khỏi phần còn lại, và `Array.isArray` tách `string[]`. Dòng cuối chỉ còn `Date`, nên `toISOString` có thể gọi. Nếu thêm một kiểu mới vào union mà quên nhánh xử lý, dòng cuối sẽ báo lỗi khi gọi `toISOString` lên kiểu không phải `Date`.

Các kỹ thuật narrowing có khả năng khác nhau:

| Kỹ thuật | Dùng cho | Lưu ý |
|---|---|---|
| `typeof x === '...'` | Primitive, function | `typeof null === 'object'`, nên phải kiểm tra `null` riêng |
| `x instanceof C` | Class | Không dùng được với interface, vì interface không tồn tại lúc runtime |
| `'k' in x` | Phân biệt theo thuộc tính | Thu hẹp theo sự tồn tại của thuộc tính khai báo ở một nhánh của union |
| `===`, `!==`, `== null` | Literal, null | `== null` bắt cả `undefined` |
| Truthiness `if (x)` | Loại `null`, `undefined` | Loại luôn `0`, `''`, `NaN`, `false` |
| `Array.isArray` | Mảng | Là type predicate, xem mục 7 |

Hai ví dụ cho `instanceof` và `in`:

```ts
class MyErr extends Error { code = 1; }
declare const e: Error | string | null;
if (e instanceof MyErr) {
  const c: number = e.code; // e: MyErr
}

type A = { a: number } | { b: string };
declare const p: A;
if ('a' in p) {
  const n: number = p.a; // p: { a: number }
} else {
  const t: string = p.b; // p: { b: string }
}
```

`in` không kiểm tra giá trị lúc runtime, chỉ kiểm tra thuộc tính có tồn tại hay không, nên nó chỉ đáng tin khi các nhánh của union khai báo các thuộc tính khác nhau. Kiểm tra đúng thuộc tính đó trong code mới là điều quan trọng.

Ví dụ `speak` dùng `in` để chọn nhánh:

```ts
type Cat = { meow(): string };
type Dog = { bark(): string };
const speak = (p: Cat | Dog) => ('meow' in p ? p.meow() : p.bark());
console.log(speak({ bark: () => 'gâu' })); // gâu
```

Truthiness có một bẫy phổ biến: nó coi `0` và chuỗi rỗng là falsy, nên làm mất giá trị hợp lệ:

```ts
// ❌ truthiness làm mất số 0
function bad(limit?: number) { return limit || 10; }
// ✅ chỉ thay khi thật sự là null hoặc undefined
function good(limit?: number) { return limit ?? 10; }
console.log(bad(0));  // 10
console.log(good(0)); // 0
```

### Khi nào narrowing bị mất

Narrowing là kết luận từ luồng điều khiển đang đi qua, nên nó chỉ có hiệu lực trên các đường đi mà compiler thấy. Có hai trường hợp đáng nhớ.

Thứ nhất, **callback**. Một hàm được khai báo bên trong nhánh đã narrow có thể chạy vào lúc khác, sau khi trạng thái đã đổi. Compiler không biết thời điểm chạy của callback, nên xoá narrowing của biến `let` hoặc thuộc tính mutable khi đi vào callback:

```ts
declare const state: { user: string | null };
if (state.user !== null) {
  [1].forEach(() => state.user.toUpperCase()); // ❌ TS18047: 'state.user' is possibly 'null'
}

const user = state.user;       // ✅ đưa vào const
if (user !== null) {
  [1].forEach(() => user.toUpperCase());
}
```

`forEach` gọi callback ngay, nên an toàn trong thực tế, nhưng compiler không suy được điều đó từ kiểu của `forEach`. Biến `const` không bị gán lại nên narrowing được giữ trong callback.

Thứ hai, **lời gọi hàm không xoá narrowing**. Đây là điểm ngược với kỳ vọng của nhiều người, và là một chủ đích có tính đánh đổi: nếu xoá mọi narrowing sau mỗi lời gọi hàm, code bình thường sẽ không kiểm tra được:

```ts
let k: 'x' | 'y' = 'x';   // narrowed: 'x'
function g() { k = 'y'; } // g thay đổi k
g();
const kk: 'x' = k;        // không báo lỗi, dù k đã là 'y' lúc chạy
```

Sau `k = 'x'`, TypeScript giữ kiểu hẹp `'x'` xuyên qua lời gọi `g()`, dù `g` đã gán `'y'`. Đây là lỗ hổng có chủ đích trong thiết kế narrowing, nên đừng dựa vào narrowing của `let` qua lời gọi hàm có thể sửa biến đó.

## 5. Discriminated union

Discriminated union là union trong đó mỗi thành viên có một thuộc tính **literal** chung tên (thường là `kind`, `type`, `status`). Kiểm tra thuộc tính đó thì compiler biết thành viên nào đang được dùng, và narrow phần còn lại:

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

Trong nhánh `case 'circle'`, compiler biết `s` là thành viên có `kind: 'circle'`, nên `s.radius` hợp lệ. Discriminant phải là literal type ở **từng thành viên** của union. Nếu mỗi thành viên khai báo `ok: boolean` thay vì `ok: true` và `ok: false`, không có thành viên nào được loại bỏ khi kiểm tra, xem lỗi ở mục 8.

Lợi ích lớn nhất là **không biểu diễn được trạng thái vô lý**. Một kiểu object với các thuộc tính tuỳ chọn cho phép kết hợp không hợp lệ, trong khi discriminated union loại bỏ chúng ngay từ kiểu:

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
  s.data; // ❌ TS2339: Property 'data' does not exist on type '{ status: "loading" } | { status: "error"; error: Error }'
}
```

Với `Loose`, một giá trị có thể có `loading: true` và `data: 'x'` cùng lúc, và compiler không có cách nào phát hiện. Với `State`, mỗi trạng thái mang đúng dữ liệu của nó, và `data` chỉ tồn tại trên nhánh `ok`.

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> ok: có data
    loading --> error: có error
    error --> loading: thử lại
```

## 6. Exhaustive check

Khi đã loại hết mọi trường hợp của một union, biến còn lại có kiểu `never`. Nếu sau này thêm thành viên mới mà không xử lý, phép gán vào `never` sẽ báo lỗi ngay tại điểm thiếu:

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
    default: return assertNever(s); // ❌ TS2345: '{ kind: "rect"; ... }' is not assignable to 'never'
  }
}
```

Trong nhánh `default`, `s` đã bị narrow qua hai `case`, chỉ còn thành viên `rect`. Truyền `s` vào `assertNever` yêu cầu `s` là `never`, nên lỗi `TS2345` xuất hiện và chỉ rõ thành viên chưa được xử lý. Hàm `assertNever` còn bảo vệ lúc runtime: nếu dữ liệu ngoài gửi một `kind` lạ, đi qua `default` sẽ ném lỗi thay vì trả về `undefined` âm thầm.

Cách khác là dùng `Record` với key là tập giá trị, vì `Record` bắt buộc mọi key có mặt:

```ts
type Status = 'new' | 'paid' | 'shipped';
const label: Record<Status, string> = { new: 'Mới', paid: 'Đã trả' }; // ❌ TS2741: Property 'shipped' is missing
```

## 7. Type predicate và assertion function

Khi logic kiểm tra nằm trong một hàm riêng, khai báo cho compiler biết kết quả của hàm nghĩa là gì. Type predicate `v is User` nói rằng nếu hàm trả về `true`, `v` là `User`:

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

`assertUser` dùng dạng `asserts v is User`: nếu hàm trả về bình thường, mọi lệnh sau nó được coi như `v` là `User`. Nếu không, hàm ném lỗi và luồng không đi tiếp. Cả hai dạng đều thu hẹp kiểu trên đường đi, nhưng không có dạng nào kiểm tra gì ngoài thân hàm.

> [!warning] Compiler tin bạn tuyệt đối
> Thân hàm `v is User` viết sai thì TypeScript không phát hiện. Ví dụ nếu `isUser` chỉ kiểm tra `typeof v === 'object'`, nó vẫn được coi là predicate đúng. Cần test cho chính hàm predicate, hoặc dùng [schema validator](12-runtime-validation.md) để sinh predicate từ schema.

Từ TS 5.5, TypeScript tự suy predicate cho một số hàm đơn giản, khi thân hàm là một biểu thức kiểm tra và không có nhánh nào làm khác đi:

```ts
const xs = [1, undefined, 2];
const ys = xs.filter((x) => x !== undefined); // kiểu: number[]
const zs = [0, 1, null].filter(Boolean);      // kiểu: (number | null)[]
```

`filter(x => x !== undefined)` được suy là predicate, nên kết quả là `number[]`. `filter(Boolean)` không được suy, vì `Boolean` là hàm chung không mô tả việc loại bỏ kiểu nào, nên kiểu vẫn còn `null`. Muốn đúng, viết predicate tường minh: `filter((x): x is number => x !== null)`.

## 8. Lỗi thường gặp

Lỗi đầu tiên là discriminant bị widening, vì literal trong object chưa có ngữ cảnh kiểu:

```ts
type Action = { type: 'add'; n: number } | { type: 'reset' };
declare function dispatch(a: Action): void;

const bad = { type: 'reset' }; // kiểu: { type: string }, đã widening
dispatch(bad); // ❌ TS2345: Type '{ type: string; }' is not assignable to parameter of type 'Action'

const good: Action = { type: 'reset' }; // ngữ cảnh kiểu giữ literal 'reset'
dispatch(good);
```

Lỗi thứ hai là dùng `boolean` làm discriminant. `Loose` là một object type đơn, không phải union, nên `if (r.ok)` chỉ thu hẹp kiểu của chính thuộc tính `ok` chứ không tách `r` thành các nhánh. `value` vẫn là `string | undefined`, và kiểm tra không loại được `undefined`:

```ts
// ❌ ok là boolean, không phải literal; r không được tách thành nhánh, value vẫn có thể undefined
type Loose = { ok: boolean; value?: string };
function bad(r: Loose) {
  if (r.ok) return r.value.length; // ❌ TS18048: 'r.value' is possibly 'undefined'
  return 0;
}

// ✅ dùng literal true / false làm discriminant
type Result = { ok: true; value: string } | { ok: false; error: string };
function good(r: Result) {
  return r.ok ? r.value.length : r.error.length;
}
```

Với `Result`, nhánh `ok: true` có `value` bắt buộc, nên `r.value.length` hợp lệ. Đây là discriminated union áp dụng đúng.

## 9. Câu hỏi phỏng vấn

> [!question]- Khi nào dùng `interface`, khi nào dùng `type`?
> Cả hai mô tả object được. `type` bắt buộc cho union, tuple, mapped, conditional. `interface` hợp khi cần `extends`, merging, hoặc công bố API cho người khác mở rộng.

> [!question]- Discriminated union là gì?
> Union các object có chung một thuộc tính literal. Kiểm tra thuộc tính đó thì compiler biết chính xác thành viên nào và narrow phần còn lại.

> [!question]- Làm sao để compiler nhắc khi thêm một case mới?
> Ở nhánh `default`, truyền biến vào tham số kiểu `never`. Khi thêm thành viên mới, biến không còn là `never` nữa và lời gọi báo lỗi tại đúng chỗ thiếu.

> [!question]- Type predicate khác type assertion thế nào?
> Predicate là hàm kiểm tra chạy thật, và kết quả của nó thu hẹp kiểu theo đúng kết quả đó. Type assertion `as` không kiểm tra gì và chỉ đổi cách compiler nhìn.

> [!question]- Narrowing có bị xoá khi gọi một hàm không?
> Không. Với biến `let`, TypeScript giữ narrowing qua lời gọi hàm dù hàm có thể đã đổi biến đó. Với callback, narrowing bị xoá vì compiler không biết khi nào callback chạy. Dùng `const` để tránh cả hai.

## Tham khảo

- [Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [Handbook: Differences Between Type Aliases and Interfaces](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#differences-between-type-aliases-and-interfaces)
- [Handbook: Declaration Merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html)

Bài trước: [Kiểu cơ bản](02-basic-types.md) · Bài sau: [Hàm và overload](04-functions.md)
