---
title: "TypeScript: generics, constraint và variance"
status: done
---

# TypeScript: generics, constraint và variance

> [!summary] Tóm tắt
> - Generic là **tham số kiểu**: một định nghĩa dùng được cho nhiều kiểu, và quan hệ giữa đầu vào và đầu ra được giữ nguyên. `any` cũng nhận nhiều kiểu nhưng làm mất quan hệ đó.
> - Tham số kiểu được **suy ra** từ đối số khi gọi hàm. `<T extends X>` giới hạn `T` là kiểu gán được vào `X`, và từ đó cho phép dùng thành viên của `X` trong thân hàm.
> - Generic không tồn tại lúc runtime. Mọi `<T>` bị xoá khi emit, nên không thể kiểm tra `T` bằng `instanceof` hay `typeof`.
> - **Variance** mô tả quan hệ `F<A>` với `F<B>` khi `A` là con của `B`: output thì covariant, input thì contravariant, vừa vào vừa ra thì invariant.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict`. `NoInfer` và `const` type parameter cần TS 5.4 và TS 5.0 trở lên; bản 7.1.2 đã hỗ trợ cả hai.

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

Vấn đề cần giải quyết là: một hàm như `first` làm việc với mảng bất kỳ, và muốn kiểu trả về phụ thuộc vào kiểu của mảng đầu vào.

```ts
const firstAny = (xs: any[]): any => xs[0];        // mất kiểu
const first = <T,>(xs: T[]): T | undefined => xs[0]; // giữ kiểu

const a = firstAny([1, 2]); // kiểu: any
const b = first([1, 2]);    // kiểu: number | undefined
```

Với `any`, compiler không biết `a` là số, nên mọi thao tác trên `a` không được kiểm tra. Với `T`, đầu vào là `number[]` thì `T` được suy là `number`, và đầu ra là `number | undefined`. Quan hệ "đầu ra có cùng kiểu phần tử với đầu vào" được giữ lại trong kiểu, còn `any` xoá nó.

`<T,>` có dấu phẩy để parser không nhầm `<T>` với JSX khi file là `.tsx`. Trong file `.ts`, `<T>` là đủ.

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

Khi không chỉ định, compiler suy `T` từ đối số. Quá trình này lấy các **candidate** của `T` từ mọi vị trí mà `T` xuất hiện trong tham số, rồi chọn kiểu phù hợp nhất. Với `wrap(42)`, candidate là `42` (literal), và vì `T` không bị ràng buộc gì, nó được widening thành `number`. Với `const`, xem thêm mục 5.

Nhiều tham số kiểu, và trường hợp tham số kiểu xuất hiện ở callback:

```ts
function mapAll<T, U>(xs: T[], fn: (x: T) => U): U[] {
  return xs.map(fn);
}
const r = mapAll([1, 2], (x) => x.toFixed()); // kiểu: string[]

function pair<A, B>(a: A, b: B): [A, B] { return [a, b]; }
pair<string>('a', 1); // ❌ TS2558: Expected 2 type arguments, but got 1
```

Trong `mapAll`, `T` được suy từ `xs` trước, nên `x` trong callback có kiểu `number`. Sau đó `U` được suy từ kiểu trả về của callback. Thứ tự này hoạt động vì TypeScript suy các tham số không phải callback trước, rồi dùng kết quả đó làm ngữ cảnh cho callback. Đó là lý do `x.toFixed()` không cần annotation.

Chỉ định tường minh thì phải ghi **đủ** tất cả tham số kiểu, trừ những tham số có default. Đó là lý do `pair<string>` lỗi: compiler không cho phép chỉ định một phần danh sách tham số kiểu.

Trong thân hàm, `T` là kiểu **chưa biết**. Compiler chỉ cho phép những thao tác đúng với mọi kiểu có thể thay vào `T`:

```ts
function f<T>(x: T) {
  x.length; // ❌ TS2339: Property 'length' does not exist on type 'T'
}
function g<T extends string>(): T {
  return 'abc'; // ❌ TS2322: 'string' is not assignable to 'T'
}
```

Lỗi của `f`: `T` có thể là `number`, và `number` không có `length`. Lỗi của `g` ở tầng khác: `T` được quyết định bởi **người gọi**, không phải bởi hàm. Người gọi có thể viết `g<'xyz'>()`, và khi đó `'abc'` không phải `'xyz'`. Hàm không có quyền chọn `T`, nên không được trả về một giá trị cụ thể cho `T` tuỳ ý.

## 3. Constraint

Constraint `T extends X` nói `T` phải là kiểu gán được vào `X`. Trong thân hàm, compiler cho phép dùng mọi thành viên của `X` vì chúng luôn có trên `T`:

```ts
function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
console.log(longest('ab', 'abc')); // abc
console.log(longest([1, 2], [3])); // [ 1, 2 ]
longest(1, 2); // ❌ TS2345: Argument of type 'number' is not assignable to parameter of type '{ length: number; }'
```

`longest` vẫn trả về đúng kiểu đầu vào: với chuỗi thì kết quả là `string`, với mảng thì là `number[]`. Constraint cho phép thân hàm dùng `length`, còn generic giữ kiểu cụ thể cho người gọi.

Ràng buộc theo tham số kiểu khác là một mẫu quan trọng. `K extends keyof T` nói `K` phải là một key của `T`, và `T[K]` là kiểu của giá trị tại key đó:

```ts
function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const user = { name: 'John', age: 30 };
const age = getProperty(user, 'age'); // kiểu: number
getProperty(user, 'address'); // ❌ TS2345: Argument of type '"address"' is not assignable to parameter of type '"age" | "name"'
```

`K` được suy là literal `'age'` vì nó có constraint là union các literal. Kết quả là `T[K]` cho đúng `number`, không phải `string | number`. Đây là lý do mẫu này được dùng rộng rãi trong các hàm như `pluck` hay `get`.

`extends` ở đây nghĩa là "gán được vào", không phải inheritance class. `string` thoả `{ length: number }` vì `string` có thuộc tính `length`, dù không khai báo `implements`.

> [!warning] Constraint không phải là kiểu của T
> Constraint chỉ là cận trên. Giá trị thực của `T` có thể có nhiều thuộc tính hơn, và compiler không khoá điều đó lại:
>
> ```ts
> function reset<T extends { id: number }>(x: T): T {
>   return { id: 0 }; // ❌ TS2322: '{ id: number; }' is not assignable to 'T'
> }
> ```
>
> Lỗi nằm ở chỗ `{ id: 0 }` không phải `T`. Dù `T` có thể là `{ id: number; name: string }`, `{ id: 0 }` không có `name`. Để sửa, phải trả về `{ ...x, id: 0 }`, và kiểu trả về là `T & { id: number }` hoặc vẫn `T`, tuỳ ý định.

## 4. Interface, type, class generic

Generic áp dụng được cho interface, type alias và class:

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
st.push('a'); // ❌ TS2345: Argument of type 'string' is not assignable to parameter of type 'number'

const p: Page<string> = { items: ['a'], total: 1 };
```

Ở `Stack<T>`, `T` được cố định khi instance được tạo: `new Stack<number>()` có `push` nhận `number`. Mỗi instance có một kiểu cụ thể, và kiểu đó được dùng cho mọi method. Không có gì tồn tại lúc runtime về `T`, nên `Stack<number>` và `Stack<string>` là cùng một class JavaScript.

Vị trí đặt `<T>` quyết định ai chọn `T`. Điều này khác nhau rõ ràng giữa hai dạng:

```ts
type GenericFn = <T>(x: T) => T;       // mỗi LẦN GỌI chọn T
type Fn<T> = (x: T) => T;              // chọn T khi DÙNG KIỂU
const id: GenericFn = (x) => x;
const idNum: Fn<number> = (x) => x;
id('a');
idNum('a'); // ❌ TS2345: Argument of type 'string' is not assignable to parameter of type 'number'
```

`GenericFn` là kiểu của một hàm đa hình: hàm nhận mọi `T` và người gọi chọn `T` mỗi lần. `Fn<number>` là một hàm không đa hình, `T` đã là `number` khi khai báo kiểu. Lỗi đến từ `idNum`, vì kiểu của nó đã cố định.

`static` không dùng được tham số kiểu của class, vì static member thuộc về class chứ không thuộc về một instance cụ thể, và `T` thì thuộc về instance:

```ts
class Box<T> {
  static empty: T; // ❌ TS2302: Static members cannot reference class type parameters
}
```

Nếu cần static generic, khai báo tham số kiểu riêng cho method static: `static make<U>(): Box<U>`.

## 5. Default, const, NoInfer

**Default type parameter** cho phép bỏ qua tham số kiểu khi có giá trị mặc định hợp lý:

```ts
interface ApiResponse<TData = unknown, TError = string> {
  data?: TData;
  error?: TError;
}
const r: ApiResponse<number> = { data: 1, error: 'x' };
```

`ApiResponse<number>` là `ApiResponse<number, string>`, vì `TError` có default là `string`. Default giúp API không bắt người dùng điền mọi tham số khi các giá trị thường gặp là đủ.

**`const` type parameter** (TS 5.0) làm compiler suy literal như `as const`, thay vì widening. Điều này hữu ích khi hàm nhận một mảng hoặc object và cần giữ chi tiết của nó:

```ts
function loose<T extends readonly string[]>(x: T) { return x; }
function strict<const T extends readonly string[]>(x: T) { return x; }

const a = loose(['a', 'b']);  // kiểu: string[]
const b = strict(['a', 'b']); // kiểu: readonly ["a", "b"]
```

Với `loose`, `T` được suy từ literal `['a', 'b']` nhưng vì `T` là generic trên mảng không có ngữ cảnh literal, mảng được widening thành `string[]`. Với `strict`, modifier `const` đặt ngữ cảnh literal vào vị trí suy luận, nên `'a'` và `'b'` giữ kiểu hẹp và mảng là `readonly` tuple.

**`NoInfer<T>`** (TS 5.4) chặn một vị trí tham gia suy luận của `T`. Điều này cần khi một tham số có kiểu `T` nên được kiểm tra theo kiểu được suy từ tham số khác, chứ không phải đóng góp candidate mới:

```ts
declare function light<C extends string>(colors: C[], initial: C): void;
declare function light2<C extends string>(colors: C[], initial: NoInfer<C>): void;

light(['red', 'green'], 'blue');      // hợp lệ: C bị nới thành 'red' | 'green' | 'blue'
light2(['red', 'green'], 'blue'); // ❌ TS2345: 'blue' is not assignable to '"green" | "red"'
```

Trong `light`, `initial` đóng góp candidate `'blue'` cho `C`, nên `C` được mở rộng để chứa `'blue'`. Điều đó che lỗi: `'blue'` không nằm trong danh sách `colors`, nhưng compiler coi `C` là hợp của mọi literal. Với `NoInfer`, `initial` không đóng góp candidate, `C` chỉ được suy từ `colors`, và `'blue'` bị từ chối.

## 6. Variance

Variance trả lời câu hỏi: nếu `Dog` là con của `Animal`, thì `F<Dog>` quan hệ thế nào với `F<Animal>`? Có bốn trường hợp:

| Loại | Quan hệ | `T` nằm ở | Ví dụ |
|---|---|---|---|
| **Covariant** | `F<Dog>` gán được vào `F<Animal>` | Output | `() => T`, `Promise<T>`, `readonly T[]` |
| **Contravariant** | `F<Animal>` gán được vào `F<Dog>` | Input | `(x: T) => void` |
| **Invariant** | Không chiều nào | Cả hai | `{ get(): T; set: (x: T) => void }` |
| **Bivariant** | Cả hai chiều | Tham số của **method** | Không an toàn |

Lý do covariant với output là đơn giản: một `Dog` là một `Animal`, nên người nhận `Animal` ra từ nơi trả `Dog` không bị sai. Với input, chiều ngược lại: hàm nhận `Animal` xử lý được mọi `Dog`, nên thay một hàm nhận `Animal` vào chỗ cần hàm nhận `Dog` là an toàn. Đây là lý do của contravariance, xem [tham số hàm](04-functions.md#4-tương-thích-giữa-các-kiểu-hàm).

Với `Producer` và `Consumer`:

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

type Producer<T> = () => T;
type Consumer<T> = (x: T) => void;

declare let pa: Producer<Animal>, pd: Producer<Dog>;
pa = pd;
pd = pa; // ❌ TS2322: Producer<Animal> is not assignable to Producer<Dog>

declare let ca: Consumer<Animal>, cd: Consumer<Dog>;
cd = ca;
ca = cd; // ❌ TS2322: Consumer<Dog> is not assignable to Consumer<Animal>
```

`pa = pd` hợp lệ vì `Producer<Dog>` trả về `Dog`, và `Dog` là `Animal`. `pd = pa` sai vì `Producer<Animal>` có thể trả về `Animal` không có `bark`. `cd = ca` hợp lệ vì `Consumer<Animal>` xử lý được `Dog`. `ca = cd` sai vì `Consumer<Dog>` không xử lý được một `Animal` tuỳ ý.

Compiler tính variance của một generic bằng cách so sánh hai instantiation với các kiểu đánh dấu (marker type) có quan hệ cha-con, nên variance là suy ra từ cách `T` xuất hiện trong định nghĩa, không cần khai báo. Điều này cũng có nghĩa variance có thể bị suy sai khi định nghĩa recursion phức tạp, và đó là lý do có các annotation `in`/`out` ở dưới.

### Hai lỗ hổng cần biết

TypeScript có chủ đích không sound về variance, vì các lỗ hổng này làm nhiều code thông dụng hoạt động. Lỗ hổng quan trọng nhất là array mutable được coi là covariant:

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }
class Cat extends Animal { meow() {} }

const dogs: Dog[] = [new Dog()];
const animals: Animal[] = dogs;   // được phép: array là covariant
animals.push(new Cat());          // không báo lỗi, nhưng dogs giờ chứa một Cat
console.log(dogs.length); // 2
console.log(typeof dogs[1]!.bark); // undefined
```

Mảng vừa đọc vừa ghi. Đọc cần covariance, ghi cần contravariance, nên đúng ra phải invariant. TypeScript chọn covariant để code như `function print(xs: Animal[])` nhận được `Dog[]`, và chấp nhận rủi ro `push` sai kiểu. Muốn tránh, dùng `readonly Animal[]` cho tham số chỉ đọc.

Lỗ hổng thứ hai là method bivariant. Cú pháp method cho phép cả hai chiều cho tham số, còn cú pháp property có kiểu hàm thì chặt:

```ts
class Animal { name = 'a'; }
class Dog extends Animal { bark() {} }

interface M { handle(x: Dog): void }          // method: bivariant
interface P { handle: (x: Dog) => void }      // property: contravariant

const m: { handle(x: Animal): void } = { handle() {} };
const loose: M = m;                           // hợp lệ
const narrow = { handle: (x: Dog) => x.bark() };
const okM: { handle(x: Animal): void } = narrow;       // lọt: method bivariant
const okP: { handle: (x: Animal) => void } = narrow;   // ❌ TS2322: property chặt
```

Cùng một hàm `narrow` nhận `Dog`. Gán nó vào kiểu có method nhận `Animal` thì lọt, vì method được so sánh bivariant. Gán vào kiểu có property nhận `Animal` thì bị chặn. Chỗ này khác với hành vi của `strictFunctionTypes` vì nó chỉ áp dụng cho function type, không áp dụng cho method (xem [function type](04-functions.md#4-tương-thích-giữa-các-kiểu-hàm)).

### Ghi rõ variance: in / out

TypeScript 4.7 cho phép ghi variance tường minh trên interface và type alias. `out T` nghĩa là `T` chỉ xuất hiện ở output (covariant), `in T` nghĩa là chỉ ở input (contravariant), và `in out T` là invariant:

```ts
interface Source<out T> { get(): T }
interface Sink<in T> { put: (x: T) => void }
interface Cell<in out T> { value: T }
interface Wrong<in T> { get(): T } // ❌ TS2636: Type 'Wrong<super-T>' is not assignable to 'Wrong<sub-T>' as implied by variance annotation
```

`Wrong` khai báo `in T` nhưng `get(): T` đặt `T` ở output. Compiler kiểm tra annotation có khớp với cách `T` xuất hiện không, và báo lỗi khi không khớp. Annotation có ích khi kiểu recursion phức tạp làm compiler suy variance sai hoặc chậm; trong code thông thường không cần.

## 7. Lỗi thường gặp

Generic chỉ xuất hiện một lần trong tham số, và không ở đâu khác, là một dấu hiệu của kiểu bị làm giả. Compiler không có thông tin để suy `T`, nên người gọi phải tự khẳng định, và khi đó `T` chỉ là `any` với tên khác:

```ts
// ❌ T chỉ xuất hiện ở kiểu trả về: không có gì ràng buộc, người gọi tự khai báo
declare function parse<T>(json: string): T;
const u = parse<{ name: string }>('{}'); // không báo lỗi, nhưng '{}' không có name

// ✅ trả unknown, hoặc nhận hàm kiểm tra để có kiểu đúng
function parse2<T>(json: string, check: (v: unknown) => v is T): T {
  const v: unknown = JSON.parse(json);
  if (!check(v)) throw new Error('sai dữ liệu');
  return v;
}
```

`parse<T>` lừa được compiler vì không có cách nào để kiểm chứng `T`. Bản `parse2` đưa kiểm tra vào hàm, nên `T` là kiểu được chứng minh lúc runtime. Đây là cùng ý tưởng với [type predicate](03-interfaces-unions-narrowing.md#7-type-predicate-và-assertion-function).

Generic thừa là lỗi ngược lại: tham số kiểu không làm được gì mà kiểu cụ thể không làm được:

```ts
// ❌ generic thừa: T chỉ dùng để nói s là string
function len<T extends string>(s: T) { return s.length; }
// ✅
function len2(s: string) { return s.length; }
```

Quy tắc đơn giản: nếu tham số kiểu không xuất hiện ở hai nơi trở lên (tham số và kết quả, hoặc hai tham số), thường không cần nó.

## 8. Câu hỏi phỏng vấn

> [!question]- Generic khác `any` ở đâu?
> Generic giữ được liên hệ giữa kiểu vào và kiểu ra. `any` xoá mất liên hệ đó và tắt kiểm tra cho mọi thao tác sau.

> [!question]- `K extends keyof T` để làm gì?
> Đảm bảo `key` là một key thật của `T`, và cho kiểu trả về chính xác `T[K]`, thay vì một union rộng.

> [!question]- Covariance và contravariance là gì?
> Covariant giữ chiều quan hệ cha con ở vị trí output, contravariant đảo chiều ở vị trí input. Một hàm nhận `Animal` dùng được ở chỗ người gọi chỉ đưa `Dog`, vì tham số là contravariant.

> [!question]- TypeScript có sound không?
> Không hoàn toàn, có chủ đích. `any`, assertion, array covariance, method bivariance và index access đều là lỗ hổng được chấp nhận để code thông thường vẫn viết được.

## Tham khảo

- [Handbook: Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [Release notes 4.7: variance annotations](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html)
- [Release notes 5.4: NoInfer](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html)

Bài trước: [Class](05-classes.md) · Bài sau: [Toán tử kiểu](07-type-operators.md)
