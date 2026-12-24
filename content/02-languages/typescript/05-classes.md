---
title: "TypeScript: class"
status: done
---

# TypeScript: class

> [!summary] Tóm tắt
> - Class là tính năng của JavaScript (ES2015). TypeScript thêm kiểu cho field, modifier `public`, `protected`, `private`, `readonly`, cùng `abstract`, `implements`, `override`. Các modifier này chỉ tồn tại lúc compile, trừ `#name` là private thật lúc runtime.
> - `private` của TypeScript chỉ chặn lúc compile; `#field` được engine thực thi và không truy cập được từ bên ngoài class, kể cả bằng `obj['field']`.
> - `implements` chỉ **kiểm tra** class thoả hợp đồng, không inheritance code. Một class chỉ `extends` được một class, nhưng `implements` nhiều interface.
> - Khai báo `class` tạo ra cả **giá trị** (constructor, tồn tại lúc runtime) lẫn **kiểu** (instance type). Tên class vì vậy được dùng ở cả hai vị trí.

Các ví dụ đã được kiểm bằng `tsc` 7.1.2 với `--strict` và `--noImplicitOverride`. Hành vi runtime đã chạy thật bằng Node.js.

## Mục lục

- [1. Field và constructor](#1-field-và-constructor)
- [2. Phạm vi truy cập](#2-phạm-vi-truy-cập)
- [3. Inheritance và override](#3-kế-thừa-và-override)
- [4. implements](#4-implements)
- [5. abstract](#5-abstract)
- [6. Getter, setter, static](#6-getter-setter-static)
- [7. Class trong hệ thống kiểu](#7-class-trong-hệ-thống-kiểu)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Field và constructor

```ts
class Menu {
  items: string[];          // mặc định là public
  pages: number;

  constructor(items: string[], pages: number) {
    this.items = items;     // phải viết this.
    this.pages = pages;
  }

  list(): void {
    console.log('Thực đơn:');
    for (const item of this.items) console.log('- ' + item);
  }
}

const sunday = new Menu(['pancakes', 'waffles'], 1);
sunday.list();
// in: Thực đơn:
// in: - pancakes
// in: - waffles
```

Khai báo `items: string[]` trong class không tự gán giá trị. Field chỉ có giá trị khi được gán trong constructor hoặc có initializer. Với `strictPropertyInitialization`, compiler kiểm tra điều này, vì một field chưa gán có giá trị `undefined` lúc chạy dù kiểu khai báo không cho phép:

```ts
class Service {
  a: string;           // ❌ TS2564: Property 'a' has no initializer and is not definitely assigned in the constructor
  b?: string;          // tuỳ chọn, kiểu là string | undefined
  c = 0;               // có giá trị đầu
  d!: string;          // "sẽ được framework gán" (DI, ORM), compiler không kiểm tra
}
```

`d!` là definite assignment assertion. Nó tắt kiểm tra cho field cụ thể, nên là lựa chọn phải trả giá: nếu không ai gán `d`, lỗi xuất hiện lúc chạy. Dùng khi có một cơ chế bên ngoài chắc chắn gán giá trị, như DI container hoặc ORM hydrate entity.

### Parameter properties

Gắn modifier vào tham số constructor để khai báo field và gán nó trong cùng một chỗ:

```ts
class Point {
  constructor(public readonly x: number, private y: number = 0) {}
  toString() { return `(${this.x}, ${this.y})`; }
}
console.log(String(new Point(1, 2))); // (1, 2)
```

Đây là cú pháp **sinh code**. Compiler hạ nó thành field declaration và câu lệnh `this.x = x` trong constructor. Vì có code sinh ra, Node type stripping không chạy được và cờ `erasableSyntaxOnly` cấm (lỗi `TS1294`). NestJS dùng nó rất nhiều (`constructor(private readonly repo: Repo) {}`), và điều đó chỉ hoạt động khi đi qua `tsc` hoặc một công cụ hỗ trợ parameter properties.

## 2. Phạm vi truy cập

| Modifier | Trong class | Class con | Bên ngoài | Lúc runtime |
|---|---|---|---|---|
| `public` | Có | Có | Có | Thuộc tính thường |
| `protected` | Có | Có | Không | Thuộc tính thường |
| `private` | Có | Không | Không | Thuộc tính thường, truy cập được |
| `#name` | Có | Không | Không | **Không** truy cập được từ ngoài |
| `readonly` | Gán ở khai báo hoặc constructor | | Chỉ đọc | Vẫn sửa được nếu bỏ qua kiểm tra |

```ts
class Account {
  private pin = 1234;
  #secret = 'x';
  protected owner = 'An';
}
const a = new Account();
a.pin;   // ❌ TS2341: Property 'pin' is private and only accessible within class 'Account'
a.owner; // ❌ TS2445: Property 'owner' is protected and only accessible within class 'Account' and its subclasses
console.log((a as any).pin); // 1234
console.log(JSON.stringify(a)); // {"pin":1234,"owner":"An"}
```

Đã chạy thật: `JSON.stringify` lộ `pin` và `owner`, còn `#secret` không xuất hiện. Điều này cho thấy `private` là thông tin cho compiler, không phải cơ chế đóng gói. Hai dòng `TS2341` và `TS2445` là lỗi compile; `(a as any).pin` chạy được vì `as any` tắt kiểm tra, và trong output JavaScript `pin` là một thuộc tính thường.

`#secret` khác hẳn ở chỗ engine lưu nó trong một slot riêng không thể truy cập từ bên ngoài, kể cả qua `obj['secret']`, `Reflect`, hay `as any`. Khi `tsc` hạ về target cũ hơn ES2022, `#field` được biểu diễn bằng `WeakMap` (đã kiểm với target `es2019`, xem [target trong bài cài đặt](01-setup-tsconfig.md#4-tsconfigjson)). Dữ liệu nhạy cảm như token hay mật khẩu nên dùng `#`, không dùng `private`.

`readonly` cũng chỉ là thông tin cho compiler. Gán được trong khai báo hoặc constructor. Ngoài hai chỗ đó, `obj.field = ...` báo lỗi, nhưng vẫn có thể sửa qua `as any` hoặc `Object.assign`.

## 3. Inheritance và override

```ts
class Rectangle {
  constructor(
    protected readonly width: number,
    protected readonly height: number,
  ) {}

  getArea(): number { return this.width * this.height; }

  toString(): string {
    return `Rectangle[width=${this.width}, height=${this.height}]`;
  }
}

class Square extends Rectangle {
  constructor(width: number) {
    super(width, width);          // phải gọi trước khi dùng this
  }

  // getArea được inheritance
  override toString(): string {
    return `Square[width=${this.width}]`;
  }
}
console.log(new Square(3).getArea()); // 9
console.log(`${new Square(3)}`); // Square[width=3]
```

Lời gọi `super(width, width)` là bắt buộc trong constructor của class con và phải đứng trước mọi truy cập `this`. Lý do nằm ở cơ chế runtime: object được tạo bởi constructor của class cha, nên `this` chưa có giá trị trước khi `super()` chạy. Vi phạm thứ tự này bị compiler báo lỗi, và nếu lọt tới runtime thì ném `ReferenceError`.

`getArea` không khai báo lại, nên `Square` dùng bản của `Rectangle`. Chỉ `toString` được override, và thân `toString` của `Square` gọi `this.width` là thuộc tính inheritance với kiểu `protected`.

### override và noImplicitOverride

Cờ `noImplicitOverride` yêu cầu ghi `override` khi một method ghi đè method của class cha. Lý do là đổi tên method ở class cha mà không có `override` ở class con sẽ không báo gì: method cũ không còn được gọi, còn method mới thành một method độc lập và không ai biết.

```ts
class Base { greet() {} hello() {} }
class Child extends Base {
  greet() {}        // ❌ TS4114: This member must have an 'override' modifier
  override helo() {} // ❌ TS4117: This member cannot have an 'override' modifier because it is not declared in the base class
}
```

`helo` là lỗi gõ nhầm của `hello`. Khi có `override`, compiler kiểm tra tên có tồn tại ở class cha không, nên lỗi được bắt ngay.

Class con cũng không được thu hẹp quyền truy cập hay đổi kiểu không tương thích với class cha:

```ts
class Base { id(): string { return 'a'; } }
class Child extends Base {
  id(): number { return 1; } // ❌ TS2416: Property 'id' in type 'Child' is not assignable to the same property in base type 'Base'
}
```

Quy tắc này đến từ việc class con phải thay thế được class cha ở mọi nơi: code nhận `Base` và gọi `id()` kỳ vọng `string`. Trả về `number` phá vỡ kỳ vọng đó.

> [!warning] Thứ tự khởi tạo
> Field của class con được gán **sau** `super()`. Gọi method bị override từ constructor cha sẽ thấy field của class con chưa có giá trị, vì lúc đó constructor con chưa chạy phần gán field.

```ts
class Base {
  constructor() { this.init(); }
  init() {}
}
class Child extends Base {
  name = 'child';
  override init() { console.log(this.name); }
}
new Child(); // in: undefined
```

Đây là hành vi đã chạy thật trên Node.js: `init` của `Child` chạy từ constructor của `Base`, trước khi `name = 'child'` được gán. Quy tắc tổng quát là tránh gọi method có thể bị override từ constructor cha.

## 4. implements

```ts
interface Shape { getArea(): number }
interface Named { readonly name: string }

class Circle implements Shape, Named {
  readonly name = 'circle';
  constructor(private r: number) {}
  getArea() { return Math.PI * this.r ** 2; }
}

class Bad implements Shape {} // ❌ TS2420: Class 'Bad' incorrectly implements interface 'Shape'
```

`implements` là kiểm tra compile. Nó không đưa thành viên nào từ interface vào class, và không tạo quan hệ kiểu runtime. Class `Circle` thoả `Shape` vì có đủ `getArea`, và cũng thoả `Named` vì có `readonly name`. Compiler không tạo bất kỳ dấu vết nào của `implements` trong output.

`implements` cũng không truyền kiểu từ interface xuống tham số của method. Tham số phải tự có kiểu hoặc được suy từ nơi khác:

```ts
interface Checker { check(name: string): boolean }
class NameChecker implements Checker {
  check(s) { return s.length > 0; } // ❌ TS7006: Parameter 's' implicitly has an 'any' type
}
```

Lỗi `TS7006` cho thấy điều này: `implements` kiểm tra kiểu của method sau khi method đã có kiểu, nhưng không lấy kiểu tham số từ interface để điền vào. Sửa bằng `check(s: string)`.

## 5. abstract

```ts
abstract class Repository<T> {
  protected items: T[] = [];
  abstract validate(item: T): boolean;      // class con bắt buộc cài đặt

  add(item: T) {                            // template method
    if (!this.validate(item)) throw new Error('không hợp lệ');
    this.items.push(item);
    return this.items.length;
  }
}

class NameRepo extends Repository<string> {
  validate(n: string) { return n.length > 0; }
}

console.log(new NameRepo().add('An')); // 1
new Repository<string>(); // ❌ TS2511: Cannot create an instance of an abstract class
```

`abstract` đặt một ràng buộc: class con phải cài đặt method abstract, và không ai tạo instance từ class cha trực tiếp. Phần `add` có sẵn là **template method**: thuật toán chung nằm ở class cha, và bước thay đổi (`validate`) được chuyển cho class con. Class cha quyết định thứ tự các bước, class con quyết định nội dung của một bước.

| | `interface` | `abstract class` |
|---|---|---|
| Có code cài đặt, state | Không | Có |
| Số lượng dùng được | Nhiều (`implements A, B`) | Một (`extends`) |
| Tồn tại lúc runtime | Không | Có, là một constructor |
| Làm DI token (NestJS) | Không | Có |

Dòng cuối của bảng quan trọng: interface biến mất khi emit, nên không thể dùng làm giá trị để inject hay để kiểm tra `instanceof`. Abstract class là một giá trị thật, nên có thể đặt nó làm key của container DI.

## 6. Getter, setter, static

```ts
class Temperature {
  #c = 0;
  static readonly ZERO_K = -273.15;
  static count = 0;
  static { Temperature.count = 1; }          // static block

  get celsius() { return this.#c; }
  set celsius(v: number) {
    if (v < Temperature.ZERO_K) throw new RangeError('dưới 0 K');
    this.#c = v;
  }
  get fahrenheit() { return this.#c * 9 / 5 + 32; }
}

const t = new Temperature();
t.celsius = 100;
console.log(t.fahrenheit); // 212
t.fahrenheit = 1; // ❌ TS2540: Cannot assign to 'fahrenheit' because it is a read-only property
```

Getter và setter là hai method được JavaScript gọi khi đọc và gán thuộc tính. Kiểu của `celsius` là `number`, và setter có thể kiểm tra giá trị trước khi lưu vào `#c`. Với `fahrenheit` chỉ có getter, TypeScript suy được thuộc tính là `readonly` và báo lỗi khi gán. Lỗi này chỉ là kiểu. Ở runtime, trong một module (strict mode), gán `t.fahrenheit = 1` ném `TypeError` vì không có setter. Trong script không strict, gán bị bỏ qua âm thầm.

`static` thuộc về class, không thuộc về instance. `static { ... }` là static block, chạy một lần khi class được định nghĩa, dùng để khởi tạo giá trị phức tạp hơn một initializer. Các static member không thể dùng tham số kiểu của class (xem [generic](06-generics.md#4-interface-type-class-generic)), vì mỗi instance có kiểu riêng nhưng static dùng chung.

`accessor` tạo cặp get/set tự động cho một field. Đây là cú pháp của ES decorator proposal, và chủ yếu có ích khi [decorator](11-decorators.md) cần bọc lại việc đọc và gán field:

```ts
class User { accessor name = 'An'; }
console.log(new User().name); // An
```

## 7. Class trong hệ thống kiểu

Một khai báo class đưa vào hai thứ. `User` là **instance type**, kiểu của object được tạo bằng `new User`. `typeof User` là **constructor type**, kiểu của chính class như một giá trị:

```ts
class User {
  constructor(public name: string) {}
  static create() { return new User('An'); }
}

const u: User = User.create();                  // User = kiểu instance
const C: typeof User = User;                    // typeof User = kiểu của constructor
const fake: User = { name: 'x' };               // structural: hợp lệ
console.log(fake instanceof User); // false
```

`fake` gán được vào `User` vì structural typing: `User` chỉ yêu cầu có `name`, và `fake` có `name`. Nhưng `fake instanceof User` là `false` lúc runtime, vì `fake` không được tạo bởi `User` và không có `User.prototype` trong chuỗi prototype. Đây là khoảng cách giữa kiểu và runtime mà [type guard](03-interfaces-unions-narrowing.md#7-type-predicate-và-assertion-function) hay validation phải xử lý.

Class có `private`, `protected` hoặc `#` thì phép so sánh kiểu được thực hiện **theo khai báo** (nominal), không chỉ theo hình dạng. Lý do là thành viên private được khai báo bởi một class cụ thể, nên hai class khác nhau có thành viên private cùng tên không thể thay thế cho nhau:

```ts
class A { private id = 1; }
class B { private id = 1; }
const x: A = new B(); // ❌ TS2322: Type 'B' is not assignable to type 'A'
```

Nếu bỏ `private` ở cả hai, `const x: A = new B()` hợp lệ, vì chỉ còn hình dạng. Đây là lý do thiết kế kiểu theo structural có thể mất tính phân biệt khi cần, và `private` hay `#` là cách để lấy lại điều đó.

Nhận class làm tham số dùng kiểu constructor:

```ts
type Ctor<T> = new () => T;
function create<T>(C: Ctor<T>): T { return new C(); }
class Logger { log() { return 'ok'; } }
console.log(create(Logger).log()); // ok
```

`Ctor<T>` mô tả thứ có thể gọi với `new` và trả về `T`. Đây là cách viết factory hoặc DI đúng kiểu, nhận class và trả về instance của kiểu đó.

Trả về `this` cho phép chuỗi gọi giữ đúng kiểu class con:

```ts
class Query {
  parts: string[] = [];
  where(c: string): this { this.parts.push(c); return this; }
}
class UserQuery extends Query {
  active() { return this.where('active'); }
}
console.log(new UserQuery().where('a').active().parts.join(' AND ')); // a AND active
```

Nếu `where` trả về `Query` thay vì `this`, sau `.where('a')` kiểu là `Query` và `.active()` không tồn tại trên đó. Kiểu `this` là **polymorphic this**: trong `UserQuery`, nó là `UserQuery`, và trong `Query`, nó là kiểu của instance đang được gọi.

## 8. Lỗi thường gặp

Truyền method làm callback làm mất `this`. Method được gọi không qua object, nên `this` là `undefined` trong class code (strict):

```ts
class Btn {
  label = 'OK';
  click() { return this.label; }
}
const f = new Btn().click;   // f() ném TypeError: Cannot read properties of undefined (reading 'label')
```

Đã kiểm trên Node.js: `f()` ném `TypeError` đúng như trên. TypeScript không báo lỗi ở dòng gán, vì kiểu của `click` không chứa thông tin về `this` trừ khi khai báo `this` tường minh (xem [this trong hàm](04-functions.md#5-kiểu-cho-this)).

Cách sửa là dùng arrow function làm field, vì arrow function bắt `this` từ nơi nó được định nghĩa, tức là instance:

```ts
class Btn2 {
  label = 'OK';
  click = () => this.label;
}
console.log(new Btn2().click()); // OK
```

Đổi lại, mỗi instance có một bản riêng của `click` trong object, không nằm trên prototype, nên tốn bộ nhớ hơn và không thể override bằng `extends` một cách bình thường.

Một lỗi thiết kế hay gặp là class chỉ để chứa hàm, không có state:

```ts
// ❌ class chỉ để gom hàm
class MathUtil { static double(x: number) { return x * 2; } }

// ✅ export hàm thường
export const double = (x: number) => x * 2;
```

Class không có state và không cần instance thì nên là module với các hàm export. Class như vậy thêm một lớp gọi không cần thiết và khiến việc tree-shaking kém hơn, vì bundler khó loại bỏ thành viên static không dùng.

## 9. Câu hỏi phỏng vấn

> [!question]- `private` và `#` khác nhau thế nào?
> `private` là quy ước được compiler kiểm tra, sau khi emit vẫn là thuộc tính thường và đọc được qua `as any` hoặc `JSON.stringify`. `#` là cú pháp JavaScript: engine lưu nó riêng, không truy cập được từ ngoài class kể cả bằng chuỗi.

> [!question]- Khi nào dùng abstract class thay vì interface?
> Khi cần chia sẻ cài đặt hoặc state, hoặc cần một giá trị tồn tại lúc runtime (ví dụ DI token). Interface biến mất khi emit nên không làm được những việc đó.

> [!question]- `implements` có inheritance gì không?
> Không. Nó chỉ kiểm tra class thoả hợp đồng. Không có code, không có state, và không truyền kiểu tham số từ interface xuống.

> [!question]- Vì sao gọi method từ constructor cha có thể thấy field con là `undefined`?
> Vì constructor cha chạy trước, và field của class con chỉ được gán sau `super()` trả về. Method được override sẽ chạy trong khoảng đó.

## Tham khảo

- [Handbook: Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [MDN: Private elements](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Private_elements)

Bài trước: [Hàm và overload](04-functions.md) · Bài sau: [Generics](06-generics.md)
