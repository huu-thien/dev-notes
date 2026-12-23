---
title: "TypeScript: generics, constraint và variance"
status: done
---

# TypeScript: generics, constraint và variance

> [!summary] Tóm tắt 30 giây
> - Generic là **tham số kiểu**: viết một lần, dùng cho nhiều kiểu mà vẫn giữ quan hệ giữa đầu vào và đầu ra (khác `any`).
> - `<T extends X>` giới hạn `T` và cho phép dùng thành viên của `X`.
> - Một tham số kiểu chỉ xuất hiện một lần thường là thừa.
> - **Variance**: output thì covariant, input thì contravariant, vừa vào vừa ra thì invariant.

## Mục lục

- [1. Vì sao cần generics](#1-vì-sao-cần-generics)
- [2. Hàm generic và inference](#2-hàm-generic-và-inference)
- [3. Constraint](#3-constraint)
- [4. Interface, type, class generic](#4-interface-type-class-generic)
- [5. Default, const, NoInfer](#5-default-const-noinfer)
- [6. Variance](#6-variance)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần generics

```ts
const firstAny = (xs: any[]): any => xs[0];        // mất kiểu
const first = <T>(xs: T[]): T | undefined => xs[0]; // giữ kiểu

const a = firstAny([1, 2]); // kiểu: any
const b = first([1, 2]); // kiểu: number | undefined
```

## 2. Hàm generic và inference

```ts
// <T> là tham số kiểu; mỗi lần gọi, T được thay bằng kiểu cụ thể
function wrap<T>(value: T): T[] {
  const result: T[] = [];
  result.push(value);
  return result;
}

const s = wrap<string>('beep');   // chỉ định tường minh
const n = wrap(42);               // suy ra T = number
console.log(s[0], typeof s[0]); // beep string
console.log(n[0], typeof n[0]); // 42 number
```

Nhiều tham số kiểu:

```ts
function mapAll<T, U>(xs: T[], fn: (x: T) => U): U[] {
  return xs.map(fn);
}
const r = mapAll([1, 2], (x) => x.toFixed()); // kiểu: string[]

function pair<A, B>(a: A, b: B): [A, B] { return [a, b]; }
pair<string>('a', 1); // ❌ TS2558
```

Chỉ định tường minh thì phải ghi **đủ** (trừ tham số có default).

Trong thân hàm, `T` là kiểu **chưa biết**:

```ts
function f<T>(x: T) {
  x.length; // ❌ TS2339
}
function g<T extends string>(): T {
  return 'abc'; // ❌ TS2322
}
```

Lỗi thứ hai: người gọi chọn `T`, có thể là `'xyz'`, nên trả `'abc'` không an toàn.

## 3. Constraint

```ts
function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
console.log(longest('ab', 'abc')); // abc
console.log(longest([1, 2], [3])); // [ 1, 2 ]
longest(1, 2); // ❌ TS2345
```

Ràng buộc theo tham số kiểu khác:

```ts
function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const user = { name: 'John', age: 30 };
const age = getProperty(user, 'age'); // kiểu: number
getProperty(user, 'address'); // ❌ TS2345
```

`extends` ở đây nghĩa là "gán được vào", không phải kế thừa class.

> [!warning] Constraint không phải là kiểu của T
> ```ts
> function reset<T extends { id: number }>(x: T): T {
>   return { id: 0 }; // ❌ TS2322
> }
> ```
> `T` có thể có nhiều thuộc tính hơn constraint.

## 4. Interface, type, class generic

```ts
interface Page<T> { items: T[]; total: number }
type Nullable<T> = T | null;

class Stack<T> {
  #items: T[] = [];
  push(x: T) { this.#items.push(x); return this; }
  pop(): T | undefined { return this.#items.pop(); }
  get size() { return this.#items.length; }
}

const st = new Stack<number>().push(1).push(2);
console.log(st.pop(), st.size); // 2 1
st.push('a'); // ❌ TS2345

const p: Page<string> = { items: ['a'], total: 1 };
```

Vị trí đặt `<T>` quyết định ai chọn `T`:

```ts
type GenericFn = <T>(x: T) => T;       // mỗi LẦN GỌI chọn T
type Fn<T> = (x: T) => T;              // chọn T khi DÙNG KIỂU
const id: GenericFn = (x) => x;
const idNum: Fn<number> = (x) => x;
id('a');
idNum('a'); // ❌ TS2345
```

`static` không dùng được tham số kiểu của class:

```ts
class Box<T> {
  static empty: T; // ❌ TS2302
}
```

## 5. Default, const, NoInfer

```ts
interface ApiResponse<TData = unknown, TError = string> {
  data?: TData;
  error?: TError;
}
const r: ApiResponse<number> = { data: 1, error: 'x' };
```

**`const` type parameter** (TS 5.0) suy literal như `as const`:

```ts
function loose<T extends readonly string[]>(x: T) { return x; }
function strict<const T extends readonly string[]>(x: T) { return x; }

const a = loose(['a', 'b']); // kiểu: string[]
const b = strict(['a', 'b']); // kiểu: readonly ["a", "b"]
```

**`NoInfer<T>`** (TS 5.4) chặn một vị trí tham gia suy luận:

```ts
declare function light<C extends string>(colors: C[], initial: C): void;
declare function light2<C extends string>(colors: C[], initial: NoInfer<C>): void;

light(['red', 'green'], 'blue');      // C bị nới thành cả 'blue'
light2(['red', 'green'], 'blue'); // ❌ TS2345
```

## 6. Variance

Nếu `Dog` là con của `Animal`, thì `F<Dog>` quan hệ thế nào với `F<Animal>`?

| Loại | Quan hệ | `T` nằm ở | Ví dụ |
|---|---|---|---|
| **Covariant** | `F<Dog>` gán được vào `F<Animal>` | Output | `() => T`, `Promise<T>`, `readonly T[]` |
| **Contravariant** | `F<Animal>` gán được vào `F<Dog>` | Input | `(x: T) => void` |
| **Invariant** | Không chiều nào | Cả hai | `{ get(): T; set: (x: T) => void }` |
| **Bivariant** | Cả hai chiều | Tham số của **method** | Không an toàn |

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

type Producer<T> = () => T;
type Consumer<T> = (x: T) => void;

declare let pa: Producer<Animal>, pd: Producer<Dog>;
pa = pd;
pd = pa; // ❌ TS2322

declare let ca: Consumer<Animal>, cd: Consumer<Dog>;
cd = ca;
ca = cd; // ❌ TS2322
```

### Hai lỗ hổng cần biết

Array mutable được coi là covariant:

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }
class Cat extends Animal { meow() {} }

const dogs: Dog[] = [new Dog()];
const animals: Animal[] = dogs;   // được phép
animals.push(new Cat());          // không báo lỗi
console.log(dogs.length); // 2
console.log(typeof dogs[1]!.bark); // undefined
```

Cú pháp **method** bivariant, cú pháp **property** thì chặt:

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

interface M { handle(x: Dog): void }          // method
interface P { handle: (x: Dog) => void }      // property

const m: { handle(x: Animal): void } = { handle() {} };
const loose: M = m;
const narrow = { handle: (x: Dog) => x.bark() };
const okM: { handle(x: Animal): void } = narrow;       // lọt
const okP: { handle: (x: Animal) => void } = narrow; // ❌ TS2322
```

### Ghi rõ variance: in / out

```ts
interface Source<out T> { get(): T }
interface Sink<in T> { put: (x: T) => void }
interface Cell<in out T> { value: T }
interface Wrong<in T> { get(): T } // ❌ TS2636
```

Chỉ cần khi kiểu đệ quy phức tạp làm compiler suy sai hoặc chậm.

## 7. Lỗi thường gặp

```ts
// ❌ T chỉ xuất hiện một lần: không nối được gì, chỉ là any trá hình
declare function parse<T>(json: string): T;
const u = parse<{ name: string }>('{}');   // ép kiểu ngầm

// ✅ trả unknown, hoặc nhận hàm kiểm tra
function parse2<T>(json: string, check: (v: unknown) => v is T): T {
  const v: unknown = JSON.parse(json);
  if (!check(v)) throw new Error('sai dữ liệu');
  return v;
}
```

```ts
// ❌ generic thừa
function len<T extends string>(s: T) { return s.length; }
// ✅
function len2(s: string) { return s.length; }
```

## 8. Câu hỏi phỏng vấn

> [!question]- Generic khác `any` ở đâu?
> Generic giữ được liên hệ giữa kiểu vào và kiểu ra; `any` xoá mất và tắt kiểm tra.

> [!question]- `K extends keyof T` để làm gì?
> Đảm bảo `key` tồn tại trong object và cho kiểu trả về chính xác `T[K]`.

> [!question]- Covariance và contravariance là gì?
> Covariant giữ chiều quan hệ cha con (vị trí output), contravariant đảo chiều (vị trí input). Handler nhận `Animal` dùng được cho nơi chỉ đưa `Dog`.

> [!question]- TypeScript có sound không?
> Không hoàn toàn, có chủ đích: `any`, assertion, array covariance, method bivariance, index access đều là lỗ hổng.

## Tham khảo

- [Handbook: Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [Release notes 4.7: variance annotations](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html)
- [Release notes 5.4: NoInfer](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html)

Bài trước: [Class](05-classes.md) · Bài sau: [Toán tử kiểu](07-type-operators.md)
