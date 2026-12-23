---
title: "this, call, apply và bind"
status: done
---

# this, call, apply và bind

> [!summary] Tóm tắt 30 giây
> - Với hàm thường, `this` được quyết định bởi **cách gọi**, không phải nơi viết.
> - Ưu tiên: `new` > `bind` > `call`/`apply` > `obj.method()` > gọi trần.
> - Arrow function không có `this` riêng, không đổi được bằng `call`/`bind`.
> - Truyền method đi làm callback sẽ **mất** `this`.

## Mục lục

- [1. Các quy tắc xác định this](#1-các-quy-tắc-xác-định-this)
- [2. this ở top-level](#2-this-ở-top-level)
- [3. call, apply, bind](#3-call-apply-bind)
- [4. Mất this](#4-mất-this)
- [5. this trong class và event](#5-this-trong-class-và-event)
- [6. Tự viết bind](#6-tự-viết-bind)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Các quy tắc xác định this

| Cách gọi | `this` |
|---|---|
| `new F()` | Object mới được tạo |
| `f.call(x)`, `f.apply(x)`, hàm đã `bind(x)` | `x` |
| `obj.f()` | `obj` (object đứng ngay trước dấu chấm) |
| `f()` trong strict mode | `undefined` |
| `f()` trong sloppy mode | `globalThis` |
| Arrow | `this` của scope bao ngoài |

```mermaid
flowchart TD
    A{"Arrow?"} -- có --> B["this lexical"]
    A -- không --> C{"Gọi bằng new?"}
    C -- có --> D["object mới"]
    C -- không --> E{"bind / call / apply?"}
    E -- có --> F["đối số chỉ định"]
    E -- không --> G{"obj.f()?"}
    G -- có --> H["obj"]
    G -- không --> I["undefined (strict) / globalThis"]
```

Chỉ object **gần nhất** trước dấu chấm được tính:

```js
'use strict';
function who() { return this?.name; }
const a = { name: 'a', b: { name: 'b', who } };
console.log(a.b.who()); // b
console.log(who()); // undefined
```

`this` không phải là "object chứa hàm": cùng một hàm, gọi từ object nào thì nhận object đó.

## 2. this ở top-level

| Môi trường | `this` ngoài mọi hàm |
|---|---|
| Script trong browser | `window` |
| ES module | `undefined` |
| File CommonJS của Node | `module.exports` |

Muốn lấy global object ở mọi môi trường, dùng `globalThis`.

```js
console.log(this === module.exports); // true
console.log(typeof globalThis); // object
```

## 3. call, apply, bind

| | Gọi ngay | Đối số | Trả về |
|---|---|---|---|
| `call(thisArg, a, b)` | Có | Rời | Kết quả |
| `apply(thisArg, [a, b])` | Có | Mảng | Kết quả |
| `bind(thisArg, a)` | Không | Cố định trước | **Hàm mới** |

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

`bind` cố định vĩnh viễn: `call` hay `bind` lần nữa không đổi được.

**Mượn method** từ prototype khác:

```js
const arrayLike = { 0: 'a', 1: 'b', length: 2 };
console.log(Array.prototype.map.call(arrayLike, (x) => x.toUpperCase())); // [ 'A', 'B' ]
console.log(Array.from(arrayLike)); // [ 'a', 'b' ]
```

`Math.max.apply(null, arr)` là cách cũ; nay viết `Math.max(...arr)`. Cả hai đều có thể tràn stack khi mảng rất lớn; dùng `reduce`.

## 4. Mất this

```js
'use strict';
const counter = {
  n: 0,
  inc() { this.n++; return this.n; },
};
const inc = counter.inc;       // tách khỏi object
try {
  inc();
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

Các cách giữ `this`:

```js
const counter = { n: 0, inc() { return ++this.n; } };
const run = (cb) => cb();

console.log(run(() => counter.inc())); // 1
console.log(run(counter.inc.bind(counter))); // 2
```

`setTimeout(obj.method, 100)` và `el.addEventListener('click', obj.method)` đều mắc lỗi này. `map`, `forEach`, `filter` nhận thêm `thisArg`.

## 5. this trong class và event

Trong class, `this` vẫn theo cách gọi. Method **không** tự bind. Class field chứa arrow thì giữ instance:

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

Đánh đổi: arrow field tạo một hàm **mỗi instance** và không nằm trên prototype (subclass không gọi `super.arrow()` được).

Trong static method, `this` là class (hoặc subclass gọi nó):

```js
class Base { static create() { return new this(); } }
class Child extends Base {}
console.log(Child.create().constructor.name); // Child
```

Trong **DOM event listener** viết bằng `function`, `this` là `event.currentTarget` (element được gắn listener), không nhất thiết là element bị click (`event.target`).

```js
const el = new EventTarget();
el.addEventListener('ping', function (e) {
  console.log(this === e.currentTarget); // true
});
el.dispatchEvent(new Event('ping'));
```

## 6. Tự viết bind

Câu hỏi phỏng vấn thường gặp. Phải xử lý: đối số cố định trước và gọi bằng `new`.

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

(Đây là bản minh họa; `bind` thật còn đặt `name`, `length` và `instanceof` hoạt động khác đôi chút.)

## 7. Câu hỏi phỏng vấn

> [!question]- `this` được quyết định thế nào?
> Theo cách gọi: `new`, explicit binding, method call, gọi trần. Arrow lấy theo lexical scope.

> [!question]- `call`, `apply`, `bind` khác nhau?
> `call` nhận đối số rời, `apply` nhận mảng, cả hai gọi ngay. `bind` trả hàm mới đã cố định `this`.

> [!question]- Đoán output
> ```js
> const o = {
>   x: 1,
>   f() { return () => this.x; },
> };
> const g = o.f();
> console.log(g.call({ x: 2 })); // 1
> ```
> **1.** Arrow lấy `this` của lời gọi `o.f()`; `call` không đổi được.

## Tham khảo

- [MDN: this](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this)
- [MDN: Function.prototype.bind](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_objects/Function/bind)

---

- Trước đó: [Closure](06-closures.md)
- Tiếp theo: [Object](08-objects.md)
