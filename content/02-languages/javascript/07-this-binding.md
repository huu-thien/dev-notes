---
title: "this, call, apply và bind"
status: done
---

# this, call, apply và bind

> [!summary] Tóm tắt
> - Với hàm thường, `this` được quyết định bởi **cách gọi**, không phải nơi hàm được viết. Cùng một hàm có thể có `this` khác nhau ở mỗi lần gọi.
> - Thứ tự ưu tiên: `new` > `bind` > `call`/`apply` > `obj.method()` > gọi trần.
> - Arrow function không có `this` riêng; `this` của nó là `this` của scope bao ngoài tại lúc arrow được tạo. `call`, `apply`, `bind` không đổi được nó.
> - Lấy method ra khỏi object (`const f = obj.method`) rồi gọi `f()` làm mất `this`. Đây là nguồn bug phổ biến nhất liên quan đến `this`.

## Mục lục

- [1. Các quy tắc xác định this](#1-các-quy-tắc-xác-định-this)
- [2. this ở top-level](#2-this-ở-top-level)
- [3. call, apply, bind](#3-call-apply-bind)
- [4. Mất this](#4-mất-this)
- [5. this trong class và event](#5-this-trong-class-và-event)
- [6. Tự viết bind](#6-tự-viết-bind)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Các quy tắc xác định this

Khi một function được gọi, đặc tả chạy `OrdinaryCallBindThis` để gán giá trị cho `this` trong environment của lời gọi. Giá trị này lấy từ cách gọi, theo các quy tắc sau:

| Cách gọi | `this` |
|---|---|
| `new F()` | Object mới được tạo, có prototype là `F.prototype` |
| `f.call(x)`, `f.apply(x)`, hoặc hàm đã `bind(x)` | `x` |
| `obj.f()` | `obj`, tức object đứng ngay trước dấu chấm |
| `f()` ở strict mode | `undefined` |
| `f()` ở sloppy mode | `globalThis` |
| Arrow function | `this` của scope bao ngoài, cố định tại lúc tạo |

Sơ đồ dưới đây thể hiện thứ tự kiểm tra. Mỗi nhánh là một lời gọi cụ thể, và nhánh trên được ưu tiên hơn nhánh dưới:

```mermaid
flowchart TD
    A{"Arrow?"} -- có --> B["this lấy từ scope bao ngoài"]
    A -- không --> C{"Gọi bằng new?"}
    C -- có --> D["object mới"]
    C -- không --> E{"bind / call / apply?"}
    E -- có --> F["đối số được chỉ định"]
    E -- không --> G{"obj.f()?"}
    G -- có --> H["obj"]
    G -- không --> I["undefined (strict) / globalThis (sloppy)"]
```

Chỉ object **gần nhất** trước dấu chấm được tính. Trong chuỗi `a.b.who()`, `this` là `a.b`, không phải `a`:

```js
'use strict';
function who() { return this?.name; }
const a = { name: 'a', b: { name: 'b', who } };
console.log(a.b.who()); // b
console.log(who()); // undefined
```

`who` không "thuộc về" object nào. Cùng một hàm, gọi qua `a.b` thì `this` là `a.b`, gọi trần thì `this` là `undefined`. `this` không phải là object chứa hàm.

## 2. this ở top-level

`this` ở top-level (ngoài mọi hàm) phụ thuộc môi trường chạy:

| Môi trường | `this` ngoài mọi hàm |
|---|---|
| Script trong browser | `window` |
| ES module | `undefined` |
| File CommonJS của Node | `module.exports` (ban đầu là `{}`) |

Để lấy global object ở mọi môi trường, dùng `globalThis`:

```js
console.log(this === module.exports); // true (file CommonJS)
console.log(typeof globalThis); // object
```

Dòng đầu chạy đúng trong file CommonJS của Node. Trong ES module, `this` là `undefined`, còn biến `module` không tồn tại, nên dòng `this === module.exports` ném `ReferenceError`. Đây là lý do không nên dựa vào `this` ở top-level.

## 3. call, apply, bind

| | Gọi ngay | Đối số | Trả về |
|---|---|---|---|
| `call(thisArg, a, b)` | Có | Truyền rời | Kết quả của hàm |
| `apply(thisArg, [a, b])` | Có | Truyền dạng mảng | Kết quả của hàm |
| `bind(thisArg, a)` | Không | Cố định trước một số đối số | **Hàm mới** |

```js
function intro(greeting, punct) { return `${greeting}, ${this.name}${punct}`; }
const user = { name: 'An' };

console.log(intro.call(user, 'Chào', '!')); // Chào, An!
console.log(intro.apply(user, ['Hi', '.'])); // Hi, An.
const bound = intro.bind(user, 'Hey');
console.log(bound('?')); // Hey, An?
console.log(bound.name); // bound intro
console.log(bound.call({ name: 'Khác' }, '?')); // Hey, An?
```

Trace `bound.call({ name: 'Khác' }, '?')`:

1. `bound` là hàm được tạo bởi `bind`. Bên trong nó gọi `intro` với `this` đã cố định là `user`, và `greeting` đã cố định là `'Hey'`.
2. `call` truyền `this` mới là `{ name: 'Khác' }`. Đặc tả của hàm bound bỏ qua `this` mới, vì `this` của bound function đã bị ghim.
3. Đối số `'?'` được nối vào sau `'Hey'`. Kết quả `Hey, An?`.

`bind` ghim `this` vĩnh viễn. Không có `call` hay `bind` nào sau đó đổi được `this` của hàm đã bind. Riêng `new` vẫn đổi được, như mục 6 sẽ thấy.

**Mượn method** từ prototype khác, vì nhiều method của `Array.prototype` chỉ cần một object có `length` và các index:

```js
const arrayLike = { 0: 'a', 1: 'b', length: 2 };
console.log(Array.prototype.map.call(arrayLike, (x) => x.toUpperCase())); // [ 'A', 'B' ]
console.log(Array.from(arrayLike)); // [ 'a', 'b' ]
```

`map` đọc `length` và các index từ `this`, nên `call` đưa `arrayLike` vào làm `this`. `Array.from` đơn giản hơn và là cách nên dùng.

`Math.max.apply(null, arr)` là cách cũ để truyền mảng làm đối số. Hiện nay viết `Math.max(...arr)`. Cả hai đều có thể làm tràn stack khi mảng rất lớn, vì danh sách đối số được đẩy lên call stack. Với mảng lớn, dùng `reduce`.

## 4. Mất this

Lấy một method ra khỏi object rồi gọi nó là lỗi phổ biến nhất:

```js
'use strict';
const counter = {
  n: 0,
  inc() { this.n++; return this.n; },
};
const inc = counter.inc; // tách hàm khỏi object
try {
  inc();
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

Trace `inc()`:

1. `counter.inc` lấy function object của `inc`. Phép gán `const inc = ...` chỉ sao chép reference của hàm, không lưu `counter`.
2. `inc()` là gọi trần (không có object trước dấu chấm). Ở strict mode, `this` là `undefined`.
3. `this.n++` đọc thuộc tính `n` của `undefined`: ném `TypeError`.

Có ba cách giữ `this` đúng:

```js
const counter = { n: 0, inc() { return ++this.n; } };
const run = (cb) => cb();

console.log(run(() => counter.inc())); // 1
console.log(run(counter.inc.bind(counter))); // 2
```

Cách thứ nhất là bọc trong arrow: `() => counter.inc()` gọi `counter.inc()` như method call, nên `this` là `counter`. Cách thứ hai là `bind` một lần, nên `this` được ghim. Với class, có thêm cách dùng arrow làm class field, xem mục 5.

`setTimeout(obj.method, 100)` và `el.addEventListener('click', obj.method)` đều mắc lỗi này: engine nhận hàm, không nhận `obj.method` như một lời gọi. Các hàm như `map`, `forEach`, `filter` có tham số `thisArg` thứ hai để truyền `this` cho callback, nhưng cách này ít được dùng hơn `bind` hoặc arrow.

## 5. this trong class và event

Trong class, `this` vẫn theo cách gọi. Method viết theo cú pháp class **không** tự bind:

```js
class Button {
  label = 'Lưu';
  method() { return this?.label; }
  arrow = () => this.label;
}
const b = new Button();
const { method, arrow } = b;
console.log(method()); // undefined
console.log(arrow()); // Lưu
```

`method` bị tách ra và gọi trần, nên `this` là `undefined` (class luôn strict), và `this?.label` trả `undefined`. `arrow` là class field có giá trị là arrow function. Arrow được tạo trong lúc khởi tạo instance, khi `this` là instance, nên `arrow()` vẫn đọc được `label`.

Đánh đổi: arrow field tạo một function object **cho mỗi instance** và nằm trên instance, không nằm trên prototype. Subclass không gọi được `super.arrow()`, vì không có method trên prototype để tra.

Trong **static method**, `this` là class (hoặc subclass nếu được gọi qua subclass):

```js
class Base { static create() { return new this(); } }
class Child extends Base {}
console.log(Child.create().constructor.name); // Child
```

`Child.create()` gọi `create` với `this = Child`, nên `new this()` tạo instance của `Child`. Đây là cách viết factory có thể được inheritance.

Trong **DOM event listener** viết bằng `function`, `this` là `event.currentTarget` (element gắn listener), không phải `event.target` (element thực sự bị tác động):

```js
const el = new EventTarget();
el.addEventListener('ping', function (e) {
  console.log(this === e.currentTarget); // true
});
el.dispatchEvent(new Event('ping'));
```

Ở đây `EventTarget` của Node đóng vai trò DOM element. Trong trình duyệt, cùng quy tắc áp dụng. Nếu listener là arrow, `this` là `this` của scope bao ngoài, không phải element.

## 6. Tự viết bind

Viết lại `bind` là câu hỏi phỏng vấn thường gặp. Phải xử lý hai điều: đối số cố định trước, và việc hàm bound có thể được gọi bằng `new`:

```js
Function.prototype.myBind = function (ctx, ...preset) {
  const target = this;
  function bound(...args) {
    return target.apply(new.target ? this : ctx, [...preset, ...args]);
  }
  if (target.prototype) bound.prototype = Object.create(target.prototype);
  return bound;
};

function Point(x, y) { this.x = x; this.y = y; }
const P1 = Point.myBind({ ignored: true }, 1);
const p = new P1(2);
console.log(p.x, p.y, p instanceof Point); // 1 2 true
```

Trace `new P1(2)`:

1. `new` tạo object `o` có prototype là `P1.prototype`. `P1` là `bound`, nên `P1.prototype` được gán từ `Object.create(Point.prototype)`, và `o instanceof Point` là `true`.
2. `new` gọi `bound` với `this = o` và `args = [2]`. Bên trong `bound`, `new.target` khác `undefined`, nên `target.apply` nhận `this = o` làm `this`, bỏ qua `ctx`.
3. `Point.apply(o, [1, 2])` gán `o.x = 1`, `o.y = 2`.

Đây là lý do `new` có ưu tiên cao nhất: nó bỏ qua `bind`. `ignored: true` không xuất hiện trong kết quả.

Bản minh họa này không hoàn chỉnh. `bind` thật còn đặt thuộc tính `name` là `'bound ' + tên gốc` và `length` là số tham số còn lại, còn bản trên không làm điều đó.

## 7. Câu hỏi phỏng vấn

> [!question]- `this` được quyết định thế nào?
> Theo cách gọi: `new`, `bind` hoặc `call`/`apply`, method call, rồi gọi trần. Arrow function lấy `this` từ scope bao ngoài nơi nó được tạo.

> [!question]- `call`, `apply`, `bind` khác nhau thế nào?
> `call` nhận đối số rời và gọi ngay. `apply` nhận mảng đối số và gọi ngay. `bind` không gọi, mà trả về hàm mới đã ghim `this`.

> [!question]- Đoán output
> ```js
> const o = {
>   x: 1,
>   f() { return () => this.x; },
> };
> const g = o.f();
> console.log(g.call({ x: 2 })); // 1
> ```
> **1.** `g` là arrow được tạo trong `f`, nên `this` của nó là `o` (vì `o.f()` là method call). `g.call({ x: 2 })` không đổi được `this` của arrow, nên `this.x` vẫn là `o.x = 1`.

## Tham khảo

- [MDN: this](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this)
- [MDN: Function.prototype.bind](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/bind)
- [ECMAScript: OrdinaryCallBindThis](https://tc39.es/ecma262/multipage/ecmascript-function-objects.html#sec-ordinarycallbindthis)

---

- Trước đó: [Closure](06-closures.md)
- Tiếp theo: [Object](08-objects.md)
