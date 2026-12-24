---
title: "TypeScript: hàm, this và overload"
status: done
---

# TypeScript: hàm, this và overload

> [!summary] Tóm tắt
> - Tham số nên có kiểu tường minh vì compiler không có nguồn nào khác để suy ra. Kiểu trả về suy được từ thân hàm, nhưng nên ghi ở API công khai để hợp đồng không đổi khi thân hàm đổi.
> - `x?: T` là tham số tuỳ chọn, có kiểu `T | undefined` bên trong thân hàm; `x: T | undefined` là tham số bắt buộc phải truyền.
> - Kiểu hàm được so sánh theo **parameter contravariance** khi `strictFunctionTypes` bật, nhưng method được so sánh **bivariant**. Số tham số là một chiều riêng: hàm ít tham số hơn được gán vào chỗ cần nhiều hơn.
> - **Overload** là nhiều chữ ký cho một phần cài đặt. Compiler chọn chữ ký đầu tiên khớp, và chữ ký cài đặt không bao giờ gọi được từ bên ngoài.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict`. Riêng các hành vi runtime (`this`, `map(parseInt)`) đã chạy thật bằng Node.js.

## Mục lục

- [1. Khai báo kiểu hàm](#1-khai-báo-kiểu-hàm)
- [2. Tham số tuỳ chọn, mặc định, rest](#2-tham-số-tuỳ-chọn-mặc-định-rest)
- [3. void và never ở giá trị trả về](#3-void-và-never-ở-giá-trị-trả-về)
- [4. Tương thích giữa các kiểu hàm](#4-tương-thích-giữa-các-kiểu-hàm)
- [5. Kiểu cho this](#5-kiểu-cho-this)
- [6. Overload](#6-overload)
- [7. Async và generator](#7-async-và-generator)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Khai báo kiểu hàm

```ts
function add(a: number, b: number): number { return a + b; }
const sub = (a: number, b: number): number => a - b;

type BinaryOp = (a: number, b: number) => number;   // function type expression
const mul: BinaryOp = (a, b) => a * b;

interface Formatter {                                // call signature kèm thuộc tính
  (value: number): string;
  locale: string;
}
const fmt: Formatter = Object.assign((v: number) => v.toFixed(1), { locale: 'vi' });
console.log(fmt(2)); // 2.0

type Ctor = new (name: string) => { name: string };  // construct signature
```

Có ba cách viết kiểu hàm và mỗi cách mô tả một thứ khác nhau. **Function type expression** `(a: number) => number` mô tả thứ có thể gọi được. **Call signature** trong `interface` cho phép một object vừa gọi được vừa có thuộc tính, như `Formatter` ở trên (một hàm JavaScript thông thường có thể gắn thêm thuộc tính như `locale`). **Construct signature** `new (...) => T` mô tả thứ có thể dùng với `new`, tức là một class hoặc constructor function.

Khi viết `const mul: BinaryOp = (a, b) => a * b`, các tham số `a`, `b` không có annotation nhưng vẫn có kiểu `number`. Đó là contextual typing: kiểu của hàm được gán vào `BinaryOp` cung cấp kiểu cho tham số của hàm literal. Nếu bỏ annotation trong `function` khai báo trực tiếp, không có nguồn nào để suy nên `noImplicitAny` báo lỗi.

## 2. Tham số tuỳ chọn, mặc định, rest

```ts
function greet(name: string, title?: string, punct = '!') {
  return `${title ? title + ' ' : ''}${name}${punct}`;
}
console.log(greet('An'));           // An!
console.log(greet('An', 'Mr', '?')); // Mr An?

function sum(...nums: number[]) {
  return nums.reduce((a, b) => a + b, 0);
}
console.log(sum(1, 2, 3)); // 6

function bad(a?: number, b: number) {} // ❌ TS1016: A required parameter cannot follow an optional parameter
```

Ba cú pháp này có quy tắc khác nhau về cả kiểu lẫn runtime. `title?: string` có kiểu `string | undefined` trong thân hàm, và người gọi được bỏ qua tham số. `punct = '!'` có kiểu suy ra là `string`, và khi đối số là `undefined` hoặc vắng mặt, giá trị mặc định được dùng; nó không chấp nhận `null`. `...nums: number[]` nhận số lượng đối số không giới hạn, và bên trong thân hàm nó là một mảng thật.

Sự khác nhau giữa `x?: T` và `x: T | undefined` là chỗ hay gây nhầm:

```ts
function a(x?: string) {}
function b(x: string | undefined) {}
a();
b();          // ❌ TS2554: Expected 1 arguments, but got 0
b(undefined); // hợp lệ
```

`x?: T` là chuyện **số lượng đối số**: tham số có thể vắng mặt. `x: T | undefined` là chuyện **kiểu**: tham số phải có mặt, nhưng giá trị có thể là `undefined`. Với `exactOptionalPropertyTypes` (xem [strict](01-setup-tsconfig.md#6-các-cờ-quan-trọng-ngoài-strict)), sự khác biệt này cũng áp dụng cho thuộc tính object.

Spread một mảng vào tham số cố định là lỗi, vì compiler không biết độ dài mảng:

```ts
const move = (x: number, y: number) => x + y;
const arr = [1, 2];
move(...arr); // ❌ TS2556: A spread argument must either have a tuple type or be passed to a rest parameter

const tup = [1, 2] as const;
move(...tup); // hợp lệ: tuple có độ dài cố định
```

`as const` làm `[1, 2]` thành tuple `readonly [1, 2]`, và độ dài đó được compiler biết. Với `arr` không có `as const`, kiểu là `number[]` và độ dài không xác định.

### Destructuring tham số

Kiểu được viết cho cả object, không viết riêng cho từng biến. Cú pháp `:` bên trong pattern là đổi tên, không phải kiểu:

```ts
type Opts = { url: string; retry?: number };
function load({ url, retry = 3 }: Opts) {
  return `${url} x${retry}`;
}
console.log(load({ url: '/a' })); // /a x3
```

Trong `{ url, retry = 3 }: Opts`, phần sau `:` là kiểu của toàn bộ đối số, còn `url` và `retry` là hai biến cục bộ. Giá trị mặc định `= 3` áp dụng khi `retry` là `undefined`, không áp dụng khi là `null`.

## 3. void và never ở giá trị trả về

```ts
function log(m: string): void { console.log(m); }
function die(m: string): never { throw new Error(m); }
```

`void` và `never` đều là kiểu trả về, nhưng `void` nghĩa là hàm trả về bình thường và giá trị không được dùng, còn `never` nghĩa là hàm không bao giờ trả về bình thường. Điểm quan trọng là `never` ảnh hưởng đến luồng điều khiển: nếu compiler biết một lời gọi không bao giờ trả về, các lệnh sau nó được coi là không đến được và điều kiện phía trước được thu hẹp.

Nhưng compiler chỉ làm điều này khi lời gọi được phân tích như một **assertion** về luồng điều khiển, và điều đó đòi hỏi hàm được khai báo tường minh:

```ts
function die(m: string): never { throw new Error(m); }
const fail = (m: string): never => { throw new Error(m); };

function f(x?: string) {
  if (!x) die('x');
  return x.length;           // OK: x là string sau khi die không trả về
}
function g(x?: string) {
  if (!x) fail('x');
  return x.length; // ❌ TS18048: 'x' is possibly 'undefined'
}
```

`die` là function declaration, nên compiler biết chữ ký của nó ngay từ đầu. `fail` là biến hàm không có annotation kiểu trên biến, nên lời gọi `fail('x')` không được coi là điểm kết thúc luồng. Để narrowing hoạt động với biến hàm, phải khai báo kiểu tường minh cho biến đó, ví dụ `const fail: (m: string) => never = ...`.

## 4. Tương thích giữa các kiểu hàm

Khi gán hàm `A` vào biến kiểu `B`, compiler so sánh hai chiều của tham số và giá trị trả về. Có hai quy tắc nền tảng, và chúng tương tác với nhau.

### Ít tham số hơn thì được

Một hàm nhận ít tham số hơn có thể được gán vào chỗ cần hàm nhận nhiều hơn. Lời gọi thực tế truyền thừa đối số, và hàm bỏ qua chúng:

```ts
// forEach truyền 3 đối số (item, index, array), ta chỉ nhận 1
['a', 'b'].forEach((item) => console.log(item));
// in: a
// in: b
```

Hệ quả là một kiểu hợp lệ vẫn có thể cho kết quả sai, vì compiler không biết đối số thừa mang ý nghĩa gì:

```ts
console.log(['1', '2', '3'].map(parseInt));           // [ 1, NaN, NaN ]
console.log(['1', '2', '3'].map((s) => parseInt(s, 10))); // [ 1, 2, 3 ]
```

`parseInt` có chữ ký `(string, radix?)`. `map` truyền `(value, index, array)`, nên `parseInt` nhận index làm cơ số: `parseInt('2', 1)` và `parseInt('3', 2)` đều là `NaN`. Compiler chấp nhận vì `parseInt` vẫn tương thích với kiểu `(value: string, index: number, array: string[]) => number`. Lỗi chỉ được phát hiện khi viết wrapper rõ ràng như dòng thứ hai.

### Variance của tham số

Với `strictFunctionTypes`, tham số của **function type** được so sánh theo kiểu **contravariant**: hàm nhận kiểu rộng hơn được gán vào chỗ cần hàm nhận kiểu hẹp hơn, còn chiều ngược lại bị cấm.

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

let takeDog: (d: Dog) => void = () => {};
let takeAnimal: (a: Animal) => void = () => {};

takeDog = takeAnimal;   // hợp lệ: hàm nhận Animal xử lý được cả Dog
takeAnimal = takeDog;   // ❌ TS2322: không an toàn, vì takeDog có thể bị gọi với Animal không phải Dog
```

Lý do cho chiều này: người gọi kiểu `(a: Animal) => void` sẽ đưa vào bất kỳ `Animal` nào. Nếu hàm thực sự là `takeDog`, nó sẽ được gọi với một `Animal` không có `bark`, và lỗi xảy ra lúc chạy. Contravariance ngăn đúng tình huống đó.

Quy tắc này không áp dụng cho **method** khai báo bằng cú pháp method. Tham số của method được so sánh **bivariant**, tức là chấp nhận cả hai chiều. Đây là một lỗ hổng có chủ đích để tương thích với các API cũ như `Array` (ví dụ `Array<Dog>` gán được vào `Array<Animal>`, xem [variance](06-generics.md#6-variance)).

```ts
interface M { handle(x: Dog): void }     // method: bivariant
interface P { handle: (x: Dog) => void } // property có kiểu function: contravariant
```

Cùng một hàm, nếu gán qua method, lỗi sẽ không xuất hiện. Gán qua property có kiểu hàm, lỗi xuất hiện. Chi tiết variance của generic ở [variance](06-generics.md#6-variance).

## 5. Kiểu cho this

Khai báo `this` là một **tham số giả** đứng đầu danh sách tham số. Nó chỉ tồn tại trong kiểu, và bị xoá khi emit:

```ts
interface Counter { count: number; inc(this: Counter): void }
const c: Counter = {
  count: 0,
  inc() { this.count++; },
};
c.inc();
console.log(c.count); // 1

const loose = c.inc;
loose(); // ❌ TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type 'Counter'
```

`loose` là cùng một hàm, nhưng khi gọi trực tiếp không qua `c.`, `this` là `undefined` trong strict mode (class và module luôn ở strict mode). Compiler nhận ra điều này vì `this` của `inc` được khai báo là `Counter`. Nếu không có khai báo `this: Counter`, compiler không kiểm tra được và lỗi chỉ xuất hiện lúc chạy với `TypeError`.

Quy tắc `this` lúc runtime (ai là `this` trong từng loại lời gọi) thuộc về [JavaScript](../javascript/07-this-binding.md). TypeScript chỉ thêm việc kiểm tra lời gọi có đúng `this` hay không, và không thay đổi cách nó hoạt động. Cách thường gặp nhất để tránh lỗi này là dùng arrow function ở field của class, xem [class](05-classes.md#8-lỗi-thường-gặp).

## 6. Overload

Overload dùng khi **kiểu trả về phụ thuộc vào kiểu đối số**. Nhiều chữ ký công khai được khai báo, rồi một chữ ký cài đặt bao quát tất cả:

```ts
function parse(input: string): number;
function parse(input: string[]): number[];
function parse(input: string | string[]): number | number[] {   // implementation signature
  return Array.isArray(input) ? input.map(Number) : Number(input);
}

const a = parse('1');          // kiểu: number
const b = parse(['1', '2']);   // kiểu: number[]
console.log(b); // [ 1, 2 ]
parse(Math.random() > 0.5 ? '1' : ['1']); // ❌ TS2769: No overload matches this call
```

Ba quy tắc chi phối overload:

1. **Chữ ký cài đặt không gọi được từ bên ngoài.** Chỉ các chữ ký khai báo phía trên mới là công khai. Vì vậy dòng cuối lỗi, dù cài đặt nhận `string | string[]`: không chữ ký nào chấp nhận một union của hai kiểu đó.
2. **Compiler chọn overload đầu tiên khớp.** Đặt chữ ký cụ thể trước, chữ ký tổng quát sau. Nếu đảo ngược, chữ ký tổng quát bắt hết mọi lời gọi.
3. **Compiler chỉ kiểm tra lỏng rằng cài đặt tương thích với từng chữ ký.** Nó không chứng minh được từng nhánh trả về đúng kiểu. Trong `parse`, nếu viết nhầm nhánh trả về `'1'` thay vì số, TypeScript không phát hiện.

```ts
// ❌ chữ ký tổng quát đứng trước che mất chữ ký sau
function f(x: unknown): string;
function f(x: number): number;
function f(x: unknown): any { return x; }
const r = f(1); // kiểu: string, không phải number
```

Do quy tắc thứ hai, `f(1)` khớp với chữ ký đầu tiên `unknown` và trả về `string` dù runtime trả về số. Đổi thứ tự hai chữ ký sẽ cho `number`.

### Đừng overload khi union đủ dùng

Overload là công cụ đắt về đọc hiểu. Khi các chữ ký chỉ khác nhau ở tham số và có cùng kiểu trả về, union là lựa chọn tốt hơn:

```ts
// ❌ thừa
declare function len1(s: string): number;
declare function len1(a: unknown[]): number;

// ✅
declare function len2(x: string | unknown[]): number;
```

### Lựa chọn thay thế

| Tình huống | Cách tốt |
|---|---|
| Cùng kiểu trả về, khác kiểu đối số | Union |
| Kiểu ra phụ thuộc kiểu vào, theo cùng một quan hệ | [Generic](06-generics.md) |
| Ít trường hợp, kiểu ra khác nhau | Overload |
| Tham số phụ thuộc nhau theo vị trí | Rest parameter với tuple union |

Ví dụ cuối là trường hợp các tham số đi theo cặp: sự kiện `click` cần toạ độ, sự kiện `key` cần mã phím. Tuple union mô tả đúng quan hệ này, trong khi overload không làm được:

```ts
type Args = [event: 'click', x: number, y: number] | [event: 'key', code: string];
function emit(...args: Args) {
  if (args[0] === 'click') return args[1] + args[2];
  return args[1].length;
}
console.log(emit('click', 1, 2)); // 3
emit('key', 1); // ❌ TS2345: '["key", 1]' is not assignable to parameter of type 'Args'
```

Với `args[0] === 'click'`, compiler narrow tuple theo phần tử đầu tiên, vì `event` là literal type và là discriminant. Đây là discriminated union áp dụng cho tuple.

## 7. Async và generator

```ts
async function load(): Promise<number> { return 1; }
async function bad(): number { return 1; } // ❌ TS1064: The return type of an async function must be the global Promise<T> type

function* ids(): Generator<number, void, unknown> {
  let i = 1;
  while (i <= 2) yield i++;
}
console.log([...ids()]); // [ 1, 2 ]
console.log(await load()); // 1
```

Hàm `async` luôn trả về `Promise`, nên kiểu trả về phải là `Promise<T>` và `T` là kiểu giá trị sau khi resolve. Viết `: number` là sai vì giá trị trả về lúc chạy là `Promise`, không phải `number`.

`Generator<Y, R, N>` có ba tham số: `Y` là kiểu giá trị `yield`, `R` là kiểu `return`, `N` là kiểu giá trị nhận từ `next(value)`. Với hàm trên, `yield` trả về số và không dùng giá trị đầu vào, nên `N` là `unknown`.

TypeScript **không** theo dõi lỗi mà hàm có thể ném. `Promise<T>` không nói gì về kiểu lỗi, và `catch` nhận `unknown`. Nếu cần lỗi có kiểu rõ ràng, trả về [Result type](13-patterns-and-anti-patterns.md#3-result-type) thay vì ném.

Quên `await` là lỗi phổ biến. Khi kết quả được dùng như giá trị, compiler bắt được. Khi Promise bị bỏ hẳn, compiler không báo gì:

```ts
declare function isAdmin(): Promise<boolean>;
if (isAdmin()) {} // ❌ TS2801: This condition will always return true since this 'Promise<boolean>' is always defined
```

Trường hợp Promise bị bỏ hoàn toàn (không gán, không `await`) không được bắt bởi kiểu. Dùng ESLint `@typescript-eslint/no-floating-promises` để bắt.

## 8. Lỗi thường gặp

Kiểu `Function` là kiểu của mọi hàm, nhưng không mô tả chữ ký nào cả. Gọi nó với bất kỳ đối số nào đều hợp lệ và kết quả là `any`:

```ts
// ❌ kiểu Function: gọi kiểu gì cũng được, trả any
function run(cb: Function) { return cb(1, 2, 3); }

// ✅ mô tả đúng chữ ký, kết quả được giữ kiểu
function run2<T>(cb: () => T): T { return cb(); }
```

Tham số boolean liên tiếp làm lời gọi khó đọc và dễ truyền sai thứ tự. Đọc `createUser('An', true, false)` không cho biết `true` là gì:

```ts
// ❌ tham số boolean khó đọc
declare function createUser(name: string, admin: boolean, active: boolean): void;

// ✅ dùng object, tên thuộc tính tự mô tả
declare function createUser2(opts: { name: string; admin?: boolean; active?: boolean }): void;
createUser2({ name: 'An', admin: true });
```

Object tham số còn cho phép thêm tuỳ chọn mới mà không làm vỡ các lời gọi cũ, vì chúng không phụ thuộc vị trí.

## 9. Câu hỏi phỏng vấn

> [!question]- Overload trong TypeScript khác Java/C# thế nào?
> Chỉ có **một** phần cài đặt; overload chỉ tồn tại ở mức kiểu và bị xoá khi emit. Runtime không có dispatch theo kiểu, nên việc phân biệt trường hợp phải được viết trong thân hàm.

> [!question]- Vì sao `['1','2','3'].map(parseInt)` cho `[1, NaN, NaN]`?
> `map` truyền `(value, index, array)`, và `parseInt` nhận tham số thứ hai là cơ số, nên index trở thành cơ số: `parseInt('2', 1)` và `parseInt('3', 2)` đều là `NaN`. TypeScript cho phép vì chữ ký vẫn tương thích.

> [!question]- `x?: string` khác `x: string | undefined` thế nào?
> `x?: string` cho phép bỏ qua đối số. `x: string | undefined` bắt buộc truyền, nhưng cho phép truyền `undefined`.

> [!question]- Vì sao method và property có kiểu hàm được kiểm tra khác nhau?
> Với `strictFunctionTypes`, tham số của property có kiểu hàm được so sánh contravariant. Method được so sánh bivariant để tương thích với các API cũ. Vì vậy cùng một hàm có thể lọt qua khi gán vào method nhưng bị chặn khi gán vào property.

## Tham khảo

- [Handbook: More on Functions](https://www.typescriptlang.org/docs/handbook/2/functions.html)
- [Handbook: Function Type Compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html#function-parameter-bivariance)

Bài trước: [Interface, union và narrowing](03-interfaces-unions-narrowing.md) · Bài sau: [Class](05-classes.md)
