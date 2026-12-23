---
title: "Prototype và class"
status: done
---

# Prototype và class

> [!summary] Tóm tắt 30 giây
> - Mỗi object có một liên kết `[[Prototype]]`. Đọc thuộc tính không thấy thì dò tiếp theo **prototype chain**.
> - `F.prototype` là object sẽ làm prototype cho instance tạo bởi `new F()`. Nó **khác** prototype của chính `F`.
> - `class` là cú pháp trên nền prototype, thêm luật riêng: luôn strict, phải gọi bằng `new`, có TDZ, private `#`.

## Mục lục

- [1. Prototype chain](#1-prototype-chain)
- [2. Constructor function và new](#2-constructor-function-và-new)
- [3. prototype và `__proto__`](#3-prototype-và-__proto__)
- [4. class](#4-class)
- [5. Kế thừa](#5-kế-thừa)
- [6. Private, static, accessor](#6-private-static-accessor)
- [7. instanceof](#7-instanceof)
- [8. Composition hay kế thừa](#8-composition-hay-kế-thừa)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Prototype chain

```js
const animal = { eats: true, walk() { return 'đi'; } };
const rabbit = Object.create(animal);
rabbit.jumps = true;

console.log(rabbit.eats, rabbit.walk()); // true đi
console.log(Object.hasOwn(rabbit, 'eats')); // false
console.log(Object.getPrototypeOf(rabbit) === animal); // true
```

```mermaid
flowchart LR
    R["rabbit { jumps }"] --> A["animal { eats, walk }"] --> O["Object.prototype"] --> N["null"]
```

- **Đọc**: dò dần lên chain.
- **Ghi**: tạo thuộc tính **own** trên chính object (trừ khi chain có setter hoặc thuộc tính read-only).

```js
const base = { n: 1, list: [] };
const child = Object.create(base);
child.n = 2;               // thuộc tính mới trên child
child.list.push('x');      // không gán, mà sửa mảng dùng chung
console.log(base.n, base.list); // 1 [ 'x' ]
```

## 2. Constructor function và new

Cách trước ES2015:

```js
function Cat(name, color) {
  this.name = name;
  this.color = color;
}
Cat.prototype.meow = function () {
  console.log(`${this.name} meows`);
};
const alex = new Cat('Alex', 'Yellow');
alex.meow(); // Alex meows
```

`new F(args)` làm 4 việc:

1. Tạo object mới có `[[Prototype]] = F.prototype`.
2. Gọi `F` với `this` là object đó.
3. Nếu `F` return một **object**, kết quả là object ấy.
4. Ngược lại kết quả là object mới.

```js
function myNew(F, ...args) {
  const obj = Object.create(F.prototype);
  const result = F.apply(obj, args);
  return (typeof result === 'object' && result !== null) || typeof result === 'function' ? result : obj;
}
function Box(v) { this.v = v; }
console.log(myNew(Box, 5)); // Box { v: 5 }
```

Gán method trong constructor tạo **bản riêng mỗi instance**, tốn bộ nhớ hơn đặt trên prototype:

```js
function A() { this.f = function () {}; }
function B() {}
B.prototype.f = function () {};
console.log(new A().f === new A().f); // false
console.log(new B().f === new B().f); // true
```

## 3. prototype và `__proto__`

| | Là gì |
|---|---|
| `F.prototype` | Thuộc tính của **hàm**, dùng làm prototype cho instance |
| `[[Prototype]]` | Liên kết ẩn của **mọi object** |
| `Object.getPrototypeOf(o)` | Cách đọc chuẩn của `[[Prototype]]` |
| `o.__proto__` | Accessor cũ (Annex B), tránh dùng |

```js
function User() {}
const u = new User();
console.log(Object.getPrototypeOf(u) === User.prototype); // true
console.log(User.prototype.constructor === User); // true
console.log(Object.getPrototypeOf(User) === Function.prototype); // true

User.prototype.className = 'F8';   // thêm sau, mọi instance thấy ngay
console.log(u.className, Object.keys(u)); // F8 []
```

Thuộc tính thêm qua prototype không nằm trên instance; DevTools hiển thị nó dưới `[[Prototype]]`.

❌ Sửa prototype built-in (`Array.prototype.x = ...`) gây xung đột thư viện. ❌ `Object.setPrototypeOf` sau khi tạo làm engine bỏ tối ưu; dùng `Object.create`.

## 4. class

```js
class Cat {
  color = 'trắng';                    // field: own property của instance

  constructor(name) { this.name = name; }

  meow() { return `${this.name} meows`; }   // nằm trên Cat.prototype

  static from(obj) { return new Cat(obj.name); }
}
const c = Cat.from({ name: 'Alex' });
console.log(c.meow()); // Alex meows
console.log(typeof Cat); // function
console.log(Object.keys(c)); // [ 'color', 'name' ]
console.log(Object.getOwnPropertyNames(Cat.prototype)); // [ 'constructor', 'meow' ]
```

Khác constructor function:

| | `class` | Function |
|---|---|---|
| Gọi không `new` | `TypeError` | Chạy như hàm thường |
| Hoisting | TDZ | Dùng được trước khai báo |
| Strict mode | Luôn | Tùy |
| Method | Non-enumerable | Enumerable khi gán |
| Private `#` | Có | Không |

```js
class A {}
try { A(); } catch (e) { console.log(e.message); } // Class constructor A cannot be invoked without 'new'
try { new B(); } catch (e) { console.log(e.constructor.name); } // ReferenceError
class B {}
```

Class **có** hoisting theo kiểu `let`: binding tồn tại nhưng nằm trong TDZ.

## 5. Kế thừa

```js
class Animal {
  constructor(name) { this.name = name; }
  speak() { return `${this.name} kêu`; }
  toString() { return this.speak(); }
}
class Dog extends Animal {
  constructor(name, breed) {
    super(name);              // bắt buộc trước khi dùng this
    this.breed = breed;
  }
  speak() { return `${super.speak()}: gâu`; }
}
const d = new Dog('Mực', 'ta');
console.log(`${d}`); // Mực kêu: gâu
console.log(d instanceof Animal); // true
console.log(Object.getPrototypeOf(Dog) === Animal); // true
```

```mermaid
flowchart LR
    d["d"] --> DP["Dog.prototype"] --> AP["Animal.prototype"] --> OP["Object.prototype"] --> n["null"]
    D["Dog"] --> A["Animal"] --> FP["Function.prototype"]
```

Dòng cuối giải thích vì sao **static** cũng được kế thừa.

Bẫy: constructor cha gọi method bị override khi field của con **chưa** được gán.

```js
class P { constructor() { this.init(); } init() {} }
class Q extends P {
  x = 'mặc định';
  init() { this.x = 'từ init'; }
}
console.log(new Q().x); // mặc định
```

Field của `Q` được khởi tạo **sau** khi `super()` trả về, ghi đè giá trị từ `init`.

## 6. Private, static, accessor

```js
class Account {
  static #count = 0;
  #balance = 0;

  constructor() { Account.#count++; }

  get balance() { return this.#balance; }

  deposit(x) {
    this.#validate(x);
    this.#balance += x;
    return this;
  }

  #validate(x) { if (!(x > 0)) throw new RangeError('x > 0'); }

  static get count() { return Account.#count; }
  static isAccount(o) { return #balance in o; }
}

const a = new Account().deposit(10).deposit(5);
console.log(a.balance, Account.count); // 15 1
console.log(Account.isAccount(a), Account.isAccount({})); // true false
console.log(Object.keys(a), JSON.stringify(a)); // [] {}
```

- `#x` là private thật sự, truy cập từ ngoài là **lỗi cú pháp**.
- `#x in obj` (ES2022) kiểm tra "brand".
- **Static block** `static { ... }` để khởi tạo phức tạp:

```js
class Config {
  static values;
  static {
    this.values = Object.freeze({ env: 'dev' });
  }
}
console.log(Config.values.env); // dev
```

> [!note] TypeScript `private` khác `#`
> `private` của TypeScript chỉ kiểm tra lúc compile; lúc chạy vẫn đọc được.

## 7. instanceof

`o instanceof F` kiểm tra `F.prototype` có nằm trên prototype chain của `o`, trừ khi `F` định nghĩa `Symbol.hasInstance`.

```js
class Even {
  static [Symbol.hasInstance](n) { return n % 2 === 0; }
}
console.log(2 instanceof Even); // true
console.log(Object.create(null) instanceof Object); // false
```

## 8. Composition hay kế thừa

Kế thừa sâu khiến class con phụ thuộc chi tiết của cha. Ghép hành vi thường linh hoạt hơn:

```js
const canSwim = (s) => ({ swim: () => `${s.name} bơi` });
const canFly = (s) => ({ fly: () => `${s.name} bay` });
function duck(name) {
  const state = { name };
  return { ...canSwim(state), ...canFly(state) };
}
console.log(duck('Vịt').swim()); // Vịt bơi
```

Mixin với class:

```js
const Serializable = (Base) => class extends Base {
  serialize() { return JSON.stringify(this); }
};
class Point { x = 1; }
console.log(new (Serializable(Point))().serialize()); // {"x":1}
```

## 9. Câu hỏi phỏng vấn

> [!question]- Prototype chain là gì?
> Chuỗi liên kết `[[Prototype]]` được dò khi đọc thuộc tính, kết thúc ở `null`.

> [!question]- `class` có phải chỉ là syntactic sugar?
> Phần lớn chạy trên prototype, nhưng có ngữ nghĩa riêng: private field, `super`, phải dùng `new`, TDZ, method non-enumerable.

> [!question]- `new` làm gì?
> Tạo object với prototype đúng, gọi constructor với `this` đó, trả object (hoặc object mà constructor return).

> [!question]- Khác nhau giữa `__proto__` và `prototype`?
> `prototype` là thuộc tính của constructor. `__proto__` (nên dùng `Object.getPrototypeOf`) là prototype của một object cụ thể.

## Tham khảo

- [MDN: Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain)
- [MDN: Classes](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes)

---

- Trước đó: [Object](08-objects.md)
- Tiếp theo: [Array](10-arrays.md)
