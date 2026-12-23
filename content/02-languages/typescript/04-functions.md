---
title: "TypeScript: hàm, this và overload"
status: done
---

# TypeScript: hàm, this và overload

> [!summary] Tóm tắt 30 giây
> - Ghi kiểu cho tham số; kiểu trả về thường suy ra được, nhưng nên ghi ở API công khai.
> - `x?: T` là tham số tuỳ chọn; `x = v` là giá trị mặc định.
> - Hàm **ít tham số hơn** gán được vào chỗ cần nhiều tham số hơn.
> - **Overload** là nhiều chữ ký cho một phần cài đặt. Ưu tiên union hoặc generic nếu đủ.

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

## 2. Tham số tuỳ chọn, mặc định, rest

```ts
function greet(name: string, title?: string, punct = '!') {
  return `${title ? title + ' ' : ''}${name}${punct}`;
}
console.log(greet('An')); // An!
console.log(greet('An', 'Mr', '?')); // Mr An?

function sum(...nums: number[]) {
  return nums.reduce((a, b) => a + b, 0);
}
console.log(sum(1, 2, 3)); // 6

function bad(a?: number, b: number) {} // ❌ TS1016
```

`x?: T` cho phép **bỏ qua** đối số; `x: T | undefined` bắt **phải truyền**, dù là `undefined`.

```ts
function a(x?: string) {}
function b(x: string | undefined) {}
a();
b(); // ❌ TS2554
b(undefined);
```

Spread mảng thường vào tham số cố định là lỗi, cần tuple:

```ts
const move = (x: number, y: number) => x + y;
const arr = [1, 2];
move(...arr); // ❌ TS2556
const tup = [1, 2] as const;
move(...tup);
```

### Destructuring tham số

Kiểu viết cho cả object, không viết từng biến (cú pháp `:` trong pattern là đổi tên).

```ts
type Opts = { url: string; retry?: number };
function load({ url, retry = 3 }: Opts) {
  return `${url} x${retry}`;
}
console.log(load({ url: '/a' })); // /a x3
```

## 3. void và never ở giá trị trả về

```ts
function log(m: string): void { console.log(m); }
function die(m: string): never { throw new Error(m); }
```

Hàm trả về `never` chỉ giúp narrowing khi được khai báo tường minh (function declaration, hoặc biến có annotation):

```ts
function die(m: string): never { throw new Error(m); }
const fail = (m: string): never => { throw new Error(m); };

function f(x?: string) {
  if (!x) die('x');
  return x.length;           // x là string
}
function g(x?: string) {
  if (!x) fail('x');
  return x.length; // ❌ TS18048
}
```

## 4. Tương thích giữa các kiểu hàm

### Ít tham số hơn thì được

```ts
// forEach truyền 3 đối số, ta chỉ nhận 1
['a', 'b'].forEach((item) => console.log(item));
// in: a
// in: b
```

Hệ quả cần nhớ:

```ts
console.log(['1', '2', '3'].map(parseInt)); // [ 1, NaN, NaN ]
console.log(['1', '2', '3'].map((s) => parseInt(s, 10))); // [ 1, 2, 3 ]
```

`parseInt` nhận tham số thứ hai là cơ số, và `map` truyền index vào đó. Kiểu hoàn toàn hợp lệ nên compiler không cứu.

### Variance của tham số

Với `strictFunctionTypes`, hàm nhận kiểu **rộng hơn** thay được hàm nhận kiểu hẹp hơn, không ngược lại.

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

let takeDog: (d: Dog) => void = () => {};
let takeAnimal: (a: Animal) => void = () => {};

takeDog = takeAnimal;
takeAnimal = takeDog; // ❌ TS2322
```

Chi tiết ở [variance](06-generics.md#6-variance).

## 5. Kiểu cho this

Khai báo `this` là "tham số giả" đứng đầu, bị xoá khi emit.

```ts
interface Counter { count: number; inc(this: Counter): void }
const c: Counter = {
  count: 0,
  inc() { this.count++; },
};
c.inc();
console.log(c.count); // 1

const loose = c.inc;
loose(); // ❌ TS2684
```

Quy tắc `this` lúc runtime thuộc về [JavaScript](../javascript/07-this-binding.md); TypeScript chỉ giúp bắt lỗi gọi sai ngữ cảnh.

## 6. Overload

Dùng khi **kiểu trả về phụ thuộc vào cách gọi**.

```ts
function parse(input: string): number;
function parse(input: string[]): number[];
function parse(input: string | string[]): number | number[] {   // implementation signature
  return Array.isArray(input) ? input.map(Number) : Number(input);
}

const a = parse('1'); // kiểu: number
const b = parse(['1', '2']); // kiểu: number[]
console.log(b); // [ 1, 2 ]
parse(Math.random() > 0.5 ? '1' : ['1']); // ❌ TS2769
```

Ba quy tắc:

1. Chữ ký cài đặt **không gọi được** từ bên ngoài. Vì thế dòng cuối lỗi dù cài đặt nhận union.
2. Compiler chọn overload **đầu tiên** khớp: đặt chữ ký cụ thể trước, tổng quát sau.
3. Compiler chỉ kiểm tra lỏng rằng cài đặt tương thích với từng chữ ký, không chứng minh từng nhánh trả đúng kiểu.

```ts
// ❌ chữ ký tổng quát đứng trước che mất chữ ký sau
function f(x: unknown): string;
function f(x: number): number;
function f(x: unknown): any { return x; }
const r = f(1); // kiểu: string
```

### Đừng overload khi union đủ dùng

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
| Cùng kiểu trả về | Union |
| Kiểu ra = kiểu vào | [Generic](06-generics.md) |
| Ít trường hợp, kiểu ra khác nhau | Overload |
| Tham số phụ thuộc nhau | Rest tuple union |

```ts
type Args = [event: 'click', x: number, y: number] | [event: 'key', code: string];
function emit(...args: Args) {
  if (args[0] === 'click') return args[1] + args[2];
  return args[1].length;
}
console.log(emit('click', 1, 2)); // 3
emit('key', 1); // ❌ TS2345
```

## 7. Async và generator

```ts
async function load(): Promise<number> { return 1; }
async function bad(): number { return 1; } // ❌ TS1064

function* ids(): Generator<number, void, unknown> {
  let i = 1;
  while (i <= 2) yield i++;
}
console.log([...ids()]); // [ 1, 2 ]
console.log(await load()); // 1
```

TypeScript **không** theo dõi lỗi hàm có thể ném: `Promise<T>` không nói gì về kiểu lỗi. Cần lỗi có kiểu thì trả [Result type](13-patterns-and-anti-patterns.md#3-result-type).

Quên `await` thường bị bắt khi dùng giá trị, nhưng không bị bắt nếu bỏ hẳn kết quả; dùng ESLint `no-floating-promises`.

```ts
declare function isAdmin(): Promise<boolean>;
if (isAdmin()) {} // ❌ TS2801
```

## 8. Lỗi thường gặp

```ts
// ❌ kiểu Function: gọi kiểu gì cũng được, trả any
function run(cb: Function) { return cb(1, 2, 3); }
// ✅ mô tả đúng chữ ký
function run2<T>(cb: () => T): T { return cb(); }
```

```ts
// ❌ tham số boolean khó đọc: createUser('An', true, false)
declare function createUser(name: string, admin: boolean, active: boolean): void;
// ✅ dùng object
declare function createUser2(opts: { name: string; admin?: boolean; active?: boolean }): void;
```

## 9. Câu hỏi phỏng vấn

> [!question]- Overload trong TypeScript khác Java/C# thế nào?
> Chỉ có **một** phần cài đặt; overload tồn tại ở mức kiểu. Phân biệt trường hợp lúc runtime phải tự viết.

> [!question]- Vì sao `['1','2','3'].map(parseInt)` cho `[1, NaN, NaN]`?
> `map` truyền `(value, index, array)`; `parseInt` hiểu index là cơ số. TypeScript cho phép vì chữ ký tương thích.

> [!question]- `x?: string` khác `x: string | undefined`?
> Cái đầu được bỏ qua đối số, cái sau bắt buộc truyền.

## Tham khảo

- [Handbook: More on Functions](https://www.typescriptlang.org/docs/handbook/2/functions.html)
- [FAQ: hàm ít tham số gán được](https://github.com/microsoft/TypeScript/wiki/FAQ)

Bài trước: [Interface, union và narrowing](03-interfaces-unions-narrowing.md) · Bài sau: [Class](05-classes.md)
