---
title: "TypeScript: class"
status: done
---

# TypeScript: class

> [!summary] Tóm tắt 30 giây
> - Class là tính năng của JavaScript (ES2015); TypeScript thêm kiểu, modifier `public`/`protected`/`private`/`readonly`, `abstract`, `implements`, `override`.
> - `private` của TypeScript chỉ chặn lúc compile; `#field` của JavaScript riêng tư thật lúc runtime.
> - `implements` chỉ **kiểm tra**, không cho kế thừa code. Một class chỉ `extends` được một class.
> - Khai báo class tạo ra cả **giá trị** (constructor) lẫn **kiểu** (instance).

## Mục lục

- [1. Field và constructor](#1-field-và-constructor)
- [2. Phạm vi truy cập](#2-phạm-vi-truy-cập)
- [3. Kế thừa và override](#3-kế-thừa-và-override)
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

Với `strictPropertyInitialization`, mỗi field phải được gán ở chỗ khai báo hoặc trong constructor.

```ts
class Service {
  a: string; // ❌ TS2564
  b?: string;          // tuỳ chọn
  c = 0;               // có giá trị đầu
  d!: string;          // "sẽ được framework gán" (DI, ORM), compiler không kiểm tra
}
```

### Parameter properties

Gắn modifier vào tham số constructor để vừa khai báo field vừa gán.

```ts
class Point {
  constructor(public readonly x: number, private y: number = 0) {}
  toString() { return `(${this.x}, ${this.y})`; }
}
console.log(String(new Point(1, 2))); // (1, 2)
```

Đây là cú pháp **sinh code**, nên không chạy được với Node type stripping và bị [`erasableSyntaxOnly`](01-setup-tsconfig.md#8-chạy-typescript-trực-tiếp-bằng-nodejs) cấm. NestJS dùng nó rất nhiều (`constructor(private readonly repo: Repo) {}`).

## 2. Phạm vi truy cập

| Modifier | Trong class | Class con | Bên ngoài | Lúc runtime |
|---|---|---|---|---|
| `public` | Có | Có | Có | Thuộc tính thường |
| `protected` | Có | Có | Không | Thuộc tính thường |
| `private` | Có | Không | Không | Vẫn truy cập được |
| `#name` | Có | Không | Không | **Không** truy cập được |
| `readonly` | Gán ở khai báo hoặc constructor | | Chỉ đọc | Vẫn sửa được |

```ts
class Account {
  private pin = 1234;
  #secret = 'x';
  protected owner = 'An';
}
const a = new Account();
a.pin; // ❌ TS2341
a.owner; // ❌ TS2445
console.log((a as any).pin); // 1234
console.log(JSON.stringify(a)); // {"pin":1234,"owner":"An"}
```

`JSON.stringify` vẫn lộ field `private`. Dữ liệu nhạy cảm dùng `#`.

## 3. Kế thừa và override

```ts override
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

  // getArea được kế thừa
  override toString(): string {
    return `Square[width=${this.width}]`;
  }
}
console.log(new Square(3).getArea()); // 9
console.log(`${new Square(3)}`); // Square[width=3]
```

Nên bật `noImplicitOverride`: ghi đè phải ghi `override`, và đổi tên method ở class cha thì class con báo lỗi thay vì âm thầm thành method mới.

```ts override
class Base { greet() {} hello() {} }
class Child extends Base {
  greet() {} // ❌ TS4114
  override helo() {} // ❌ TS4117
}
```

Class con không được thu hẹp quyền truy cập hay đổi kiểu không tương thích:

```ts
class Base { id(): string { return 'a'; } }
class Child extends Base {
  id(): number { return 1; } // ❌ TS2416
}
```

> [!warning] Thứ tự khởi tạo
> Field của class con được gán **sau** `super()`. Gọi method bị override từ constructor cha sẽ thấy field chưa có giá trị.

```ts
class Base {
  constructor() { this.init(); }
  init() {}
}
class Child extends Base {
  name = 'child';
  override init() { console.log(this.name); }
}
new Child(); // undefined
```

## 4. implements

```ts
interface Shape { getArea(): number }
interface Named { readonly name: string }

class Circle implements Shape, Named {
  readonly name = 'circle';
  constructor(private r: number) {}
  getArea() { return Math.PI * this.r ** 2; }
}

class Bad implements Shape {} // ❌ TS2420
```

`implements` **không** truyền kiểu từ interface xuống tham số:

```ts
interface Checker { check(name: string): boolean }
class NameChecker implements Checker {
  check(s) { return s.length > 0; } // ❌ TS7006
}
```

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
new Repository<string>(); // ❌ TS2511
```

| | `interface` | `abstract class` |
|---|---|---|
| Có code cài đặt, state | Không | Có |
| Số lượng dùng được | Nhiều (`implements A, B`) | Một (`extends`) |
| Tồn tại lúc runtime | Không | Có |
| Làm DI token (NestJS) | Không | Có |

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
t.fahrenheit = 1; // ❌ TS2540
```

Dòng cuối còn ném `TypeError` lúc chạy vì chỉ có getter.

`accessor` tạo cặp get/set tự động, chủ yếu để [decorator](11-decorators.md) bọc lại:

```ts
class User { accessor name = 'An'; }
console.log(new User().name); // An
```

## 7. Class trong hệ thống kiểu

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

Class có `private`/`protected`/`#` thì so sánh theo **khai báo** (nominal), không chỉ theo hình dạng:

```ts
class A { private id = 1; }
class B { private id = 1; }
const x: A = new B(); // ❌ TS2322
```

Nhận class làm tham số:

```ts
type Ctor<T> = new () => T;
function create<T>(C: Ctor<T>): T { return new C(); }
class Logger { log() { return 'ok'; } }
console.log(create(Logger).log()); // ok
```

Trả về `this` cho chuỗi gọi giữ đúng kiểu class con:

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

## 8. Lỗi thường gặp

```ts
// ❌ truyền method làm callback: mất this
class Btn {
  label = 'OK';
  click() { return this.label; }
}
const f = new Btn().click;   // f() sẽ ném TypeError, compiler không báo

// ✅ arrow field giữ this (đổi lại: mỗi instance một bản, không nằm trên prototype)
class Btn2 {
  label = 'OK';
  click = () => this.label;
}
console.log(new Btn2().click()); // OK
```

```ts
// ❌ class chỉ để gom hàm
class MathUtil { static double(x: number) { return x * 2; } }
// ✅ export hàm thường
export const double = (x: number) => x * 2;
```

## 9. Câu hỏi phỏng vấn

> [!question]- `private` và `#` khác nhau thế nào?
> `private` là quy ước được compiler kiểm tra, bị xoá khi emit. `#` là cú pháp JavaScript, engine thực thi.

> [!question]- Khi nào dùng abstract class thay vì interface?
> Khi cần chia sẻ cài đặt hoặc state, hoặc cần một giá trị tồn tại lúc runtime (ví dụ DI token).

> [!question]- `implements` có kế thừa gì không?
> Không. Chỉ kiểm tra class thoả hợp đồng.

## Tham khảo

- [Handbook: Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [MDN: Private elements](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Private_elements)

Bài trước: [Hàm và overload](04-functions.md) · Bài sau: [Generics](06-generics.md)
