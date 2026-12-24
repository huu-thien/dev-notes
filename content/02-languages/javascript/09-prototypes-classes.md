---
title: "Prototype và class"
status: done
---

# Prototype và class

> [!summary] Tóm tắt
> - Mỗi object có một liên kết ẩn `[[Prototype]]`. Khi đọc thuộc tính mà object không có, engine đi tiếp theo **prototype chain** cho tới khi gặp `null`.
> - `F.prototype` là object sẽ trở thành `[[Prototype]]` của instance tạo bởi `new F()`. Đây là thuộc tính của hàm `F`, khác với `[[Prototype]]` của chính `F`.
> - `class` là cú pháp trên nền prototype, nhưng có thêm luật riêng: luôn strict, phải gọi bằng `new`, có TDZ, method không enumerable, và có private `#`.

## Mục lục

- [1. Prototype chain](#1-prototype-chain)
- [2. Constructor function và new](#2-constructor-function-và-new)
- [3. prototype và __proto__](#3-prototype-và-__proto__)
- [4. class](#4-class)
- [5. Inheritance](#5-kế-thừa)
- [6. Private, static, accessor](#6-private-static-accessor)
- [7. instanceof](#7-instanceof)
- [8. Composition hay inheritance](#8-composition-hay-kế-thừa)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Prototype chain

Mỗi object có một `[[Prototype]]`, là một object khác hoặc `null`. Đọc thuộc tính là một vòng lặp đi lên chuỗi này:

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

Trace `rabbit.eats`:

1. Tìm `eats` trong own property của `rabbit`: không có.
2. Đi lên `[[Prototype]]`, là `animal`. Tìm `eats`: có, giá trị `true`. Dừng và trả về.

Trace `rabbit.toString`, nếu gọi: không có trên `rabbit` hay `animal`, nên đi tiếp lên `Object.prototype` và lấy ở đó. Đây là lý do mọi object đều có `toString`.

Đọc khác với ghi. Khi **ghi** `o.k = v`, engine không tạo thuộc tính trên prototype. Nó tạo thuộc tính **own** trên chính `o`, trừ khi chuỗi prototype có setter cho `k` hoặc một thuộc tính `k` là read-only:

```js
const base = { n: 1, list: [] };
const child = Object.create(base);
child.n = 2;
child.list.push('x');
console.log(base.n, base.list); // 1 [ 'x' ]
```

Trạng thái trước và sau:

| | Trước | Sau `child.n = 2` | Sau `child.list.push('x')` |
|---|---|---|---|
| `child` (own) | `{}` | `{ n: 2 }` | `{ n: 2 }` |
| `base` | `{ n: 1, list: [] }` | `{ n: 1, list: [] }` | `{ n: 1, list: ['x'] }` |

`child.n = 2` tìm `n` trên chain và thấy `base.n` là data property có thể ghi, nên tạo `n` mới trên `child`. `base.n` không đổi.

`child.list.push('x')` đọc `child.list`. Không có own property `list`, nên lấy `base.list`, là cùng một mảng. Phương thức `push` sửa mảng đó, nên `base.list` thay đổi. Đây là cạm bẫy phổ biến: thuộc tính kiểu mảng hoặc object trên prototype được chia sẻ giữa mọi instance.

## 2. Constructor function và new

Trước ES2015, class được viết bằng hàm constructor và gán method vào `prototype`:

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

`new F(args)` thực hiện bốn bước theo đặc tả (`[[Construct]]`):

1. Tạo object mới, `[[Prototype]]` của nó là `F.prototype`.
2. Gọi `F` với `this` là object đó và các đối số đã truyền.
3. Nếu `F` return một **object** (kể cả function), kết quả của `new` là object đó.
4. Ngược lại, kết quả là object mới ở bước 1.

Có thể viết lại `new` bằng vài dòng để thấy rõ các bước:

```js
function myNew(F, ...args) {
  const obj = Object.create(F.prototype);
  const result = F.apply(obj, args);
  return (typeof result === 'object' && result !== null) || typeof result === 'function' ? result : obj;
}
function Box(v) { this.v = v; }
console.log(myNew(Box, 5)); // Box { v: 5 }
```

`myNew` đã làm đúng bốn bước: `Object.create(F.prototype)` là bước 1, `F.apply` là bước 2, điều kiện cuối là bước 3 và 4. Bản thật của `new` còn xử lý `new.target` và các ngữ nghĩa khác mà bản minh họa này không có.

Gán method trong constructor (`this.f = function () {}`) tạo một bản function riêng cho **mỗi instance**. Đặt method trên prototype thì mọi instance chia sẻ một bản:

```js
function A() { this.f = function () {}; }
function B() {}
B.prototype.f = function () {};
console.log(new A().f === new A().f); // false
console.log(new B().f === new B().f); // true
```

Với `A`, mỗi lần `new A()` chạy `this.f = function () {}` và tạo một function object mới. Với `B`, `f` nằm trên `B.prototype`, và cả hai instance đọc cùng một function object qua chain.

## 3. prototype và __proto__

| | Là gì |
|---|---|
| `F.prototype` | Thuộc tính của **hàm**, dùng làm `[[Prototype]]` của instance tạo bởi `new F()` |
| `[[Prototype]]` | Liên kết ẩn của **mọi object**, kể cả hàm |
| `Object.getPrototypeOf(o)` | Cách đọc chuẩn của `[[Prototype]]` |
| `o.__proto__` | Accessor cũ (Annex B của đặc tả), nên tránh dùng trong code mới |

```js
function User() {}
const u = new User();
console.log(Object.getPrototypeOf(u) === User.prototype); // true
console.log(User.prototype.constructor === User); // true
console.log(Object.getPrototypeOf(User) === Function.prototype); // true

User.prototype.className = 'F8'; // thêm sau, mọi instance thấy ngay
console.log(u.className, Object.keys(u)); // F8 []
```

Ba dòng đầu cho thấy ba liên kết khác nhau. `u` có `[[Prototype]]` là `User.prototype`. `User.prototype` có `constructor` trỏ ngược lại `User`. `User` (là một function object) có `[[Prototype]]` là `Function.prototype`. `User.prototype` là object thường, không phải hàm.

Dòng `User.prototype.className = 'F8'` thêm property sau khi `u` đã được tạo, và `u.className` vẫn đọc được vì nó đi lên chain. Đây là lý do thuộc tính thêm qua prototype không hiện trong `Object.keys(u)`.

Không sửa prototype built-in như `Array.prototype.x = ...`. Thư viện khác có thể đã định nghĩa `x` với ý nghĩa khác, và xung đột này rất khó gỡ. Không dùng `Object.setPrototypeOf` sau khi tạo object, vì nó làm engine mất các giả định tối ưu về hidden class (xem [Object](08-objects.md#9-hidden-class-trong-v8)). Dùng `Object.create(proto)` ngay khi tạo.

## 4. class

```js
class Cat {
  color = 'trắng'; // field: own property của instance
  constructor(name) { this.name = name; }
  meow() { return `${this.name} meows`; } // nằm trên Cat.prototype
  static from(obj) { return new Cat(obj.name); }
}
const c = Cat.from({ name: 'Alex' });
console.log(c.meow()); // Alex meows
console.log(typeof Cat); // function
console.log(Object.keys(c)); // [ 'color', 'name' ]
console.log(Object.getOwnPropertyNames(Cat.prototype)); // [ 'constructor', 'meow' ]
```

`class Cat` là một function object. Method `meow` nằm trên `Cat.prototype`, còn field `color` là own property của instance, được gán trước khi body constructor chạy (với class gốc). Vì vậy `Object.keys(c)` có `color` trước `name`.

Khác với constructor function, `class` có các luật riêng:

| | `class` | Function |
|---|---|---|
| Gọi không có `new` | `TypeError` | Chạy như hàm thường |
| Hoisting | Có binding, nằm trong TDZ | Function declaration dùng được ngay |
| Strict mode | Luôn bật | Tùy file |
| Method | Non-enumerable | Enumerable khi gán thủ công |
| Private `#` | Có | Không |

```js
class A {}
try { A(); } catch (e) { console.log(e.message); }
// Class constructor A cannot be invoked without 'new'
try { new B(); } catch (e) { console.log(e.constructor.name); } // ReferenceError
class B {}
```

Class có hoisting kiểu `let`: binding được tạo khi vào scope nhưng chưa khởi tạo. Gọi `new B()` trước dòng `class B {}` ném `ReferenceError`, giống như với `let` (xem [Scope và hoisting](04-scope-hoisting.md#5-temporal-dead-zone)).

## 5. Inheritance

```js
class Animal {
  constructor(name) { this.name = name; }
  speak() { return `${this.name} kêu`; }
  toString() { return this.speak(); }
}
class Dog extends Animal {
  constructor(name, breed) {
    super(name); // bắt buộc gọi trước khi dùng this
    this.breed = breed;
  }
  speak() { return `${super.speak()}: gâu`; }
}
const d = new Dog('Mực', 'ta');
console.log(`${d}`); // Mực kêu: gâu
console.log(d instanceof Animal); // true
console.log(Object.getPrototypeOf(Dog) === Animal); // true
```

Trace `new Dog('Mực', 'ta')`:

1. `Dog` là derived class, nên `this` chưa tồn tại cho tới khi `super(name)` chạy. Chạy `super(name)` gọi `Animal` như constructor, tạo object với `[[Prototype]]` là `Dog.prototype`, và gán `name`.
2. Sau `super`, `this` là object đó. `this.breed = 'ta'` chạy.
3. `${d}` gọi `toString` của `Animal`, mà `toString` gọi `this.speak()`. `this` là `d`, nên `speak` tìm thấy là `Dog.prototype.speak` trước.
4. `Dog.prototype.speak` gọi `super.speak()`, tức `Animal.prototype.speak`, và nối thêm `': gâu'`.

Sơ đồ chuỗi prototype:

```mermaid
flowchart LR
    d["d"] --> DP["Dog.prototype"] --> AP["Animal.prototype"] --> OP["Object.prototype"] --> n["null"]
    D["Dog"] --> A["Animal"] --> FP["Function.prototype"]
```

Dòng thứ hai của sơ đồ giải thích vì sao **static** method cũng được inheritance: `Dog.[[Prototype]]` là `Animal`, nên `Dog.someStatic` đi lên `Animal`.

Bẫy quan trọng: field của class con được khởi tạo **sau** khi `super()` trả về. Nếu constructor cha gọi một method bị class con override, method đó chạy trước khi field của con có giá trị:

```js
class P { constructor() { this.init(); } init() {} }
class Q extends P {
  x = 'mặc định';
  init() { this.x = 'từ init'; }
}
console.log(new Q().x); // mặc định
```

Trace: `new Q()` gọi `super()` (constructor của `P`). Trong đó, `this.init()` gọi `Q.prototype.init`, và nó gán `this.x = 'từ init'`. Sau khi `super()` trả về, engine khởi tạo field `x = 'mặc định'`, ghi đè giá trị vừa gán. Kết quả là `'mặc định'`. Tránh gọi method có thể bị override từ constructor của lớp cha.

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

- `#x` là private thật sự. Truy cập `a.#balance` từ ngoài class là **lỗi cú pháp**, không phải `undefined` như với thuộc tính thường.
- `#balance` và `#validate` không xuất hiện trong `Object.keys`, `JSON.stringify` hay `Reflect.ownKeys`.
- `#x in obj` (ES2022) trả `true` nếu `obj` có private field `#x`, được dùng như một kiểm tra "brand" để nhận diện instance của class mà không cần `instanceof`.
- `static #count` là private static, chỉ truy cập được qua `Account.#count` bên trong class.

Trace `new Account().deposit(10).deposit(5)`: constructor tăng `#count` lên 1. `deposit(10)` gọi `#validate(10)` (không ném), `#balance` thành 10, trả `this`. `deposit(5)` tương tự, `#balance` thành 15.

**Static block** cho khởi tạo phức tạp hơn một biểu thức:

```js
class Config {
  static values;
  static {
    this.values = Object.freeze({ env: 'dev' });
  }
}
console.log(Config.values.env); // dev
```

Static block chạy một lần khi class được định nghĩa, với `this` là chính class.

> [!note] Private của TypeScript khác `#`
> `private` của TypeScript chỉ là kiểm tra lúc compile. Khi chạy, thuộc tính vẫn đọc được. `#` là cơ chế của engine, và truy cập từ ngoài là lỗi cú pháp.

## 7. instanceof

`o instanceof F` gọi `F[Symbol.hasInstance](o)`. Mặc định, `Function.prototype[Symbol.hasInstance]` kiểm tra xem `F.prototype` có nằm trên chuỗi prototype của `o` hay không. Class có thể định nghĩa `Symbol.hasInstance` riêng:

```js
class Even {
  static [Symbol.hasInstance](n) { return n % 2 === 0; }
}
console.log(2 instanceof Even); // true
console.log(Object.create(null) instanceof Object); // false
```

`2 instanceof Even` không đi qua prototype chain. Số `2` không phải object, nhưng hàm `hasInstance` vẫn được gọi và trả `true` vì 2 là số chẵn. Đây là cách dùng `instanceof` theo nghĩa rộng; nên hạn chế vì nó làm ngữ nghĩa khó đoán.

`Object.create(null) instanceof Object` là `false` vì chuỗi prototype của object này là rỗng (chỉ có `null`), không chứa `Object.prototype`.

## 8. Composition hay inheritance

Inheritance sâu làm class con phụ thuộc vào chi tiết của cha, và thay đổi ở cha có thể làm vỡ con. Ghép hành vi bằng hàm thường linh hoạt hơn:

```js
const canSwim = (s) => ({ swim: () => `${s.name} bơi` });
const canFly = (s) => ({ fly: () => `${s.name} bay` });
function duck(name) {
  const state = { name };
  return { ...canSwim(state), ...canFly(state) };
}
console.log(duck('Vịt').swim()); // Vịt bơi
```

`duck` không có chuỗi inheritance nào. Mỗi "khả năng" là một hàm nhận `state` và trả về các method. Spread gộp chúng vào một object. Có thể thêm hoặc bỏ khả năng mà không ảnh hưởng đến các khả năng khác.

Mixin với class dùng hàm nhận một class và trả class mới inheritance nó:

```js
const Serializable = (Base) => class extends Base {
  serialize() { return JSON.stringify(this); }
};
class Point { x = 1; }
console.log(new (Serializable(Point))().serialize()); // {"x":1}
```

`Serializable(Point)` tạo một class anonymous inheritance `Point` và thêm `serialize`. Mixin cho phép kết hợp nhiều hành vi, nhưng mỗi lớp mixin thêm một tầng vào chuỗi prototype, và thứ tự áp dụng mixin ảnh hưởng đến method nào được ghi đè.

## 9. Câu hỏi phỏng vấn

> [!question]- Prototype chain là gì?
> Chuỗi liên kết `[[Prototype]]` được duyệt khi đọc thuộc tính mà object không có, kết thúc ở `null`. Ghi thuộc tính luôn tạo own property trên object đích (trừ khi có setter hoặc property read-only trên chuỗi).

> [!question]- class có phải chỉ là syntactic sugar không?
> Phần lớn chạy trên prototype, nhưng có ngữ nghĩa riêng: private field, `super`, phải dùng `new`, TDZ, method non-enumerable, luôn strict. Không thể coi là sugar hoàn toàn.

> [!question]- `new` làm gì?
> Tạo object có `[[Prototype]]` là `F.prototype`, gọi constructor với `this` là object đó, và trả về object mà constructor return nếu có, nếu không thì trả object vừa tạo.

> [!question]- Khác nhau giữa `__proto__` và `prototype`?
> `prototype` là thuộc tính của constructor function, dùng làm `[[Prototype]]` cho instance tương lai. `__proto__` là accessor đọc/ghi `[[Prototype]]` của một object cụ thể. Dùng `Object.getPrototypeOf` để đọc; khi tạo object có prototype riêng, dùng `Object.create` thay vì đổi prototype sau đó.

## Tham khảo

- [MDN: Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain)
- [MDN: Classes](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes)
- [ECMAScript: Function objects, Construct](https://tc39.es/ecma262/multipage/ecmascript-function-objects.html#sec-ecmascript-function-objects-construct-argumentslist-newtarget)

---

- Trước đó: [Object](08-objects.md)
- Tiếp theo: [Array](10-arrays.md)
