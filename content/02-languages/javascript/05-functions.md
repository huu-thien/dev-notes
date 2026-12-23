---
title: "Hàm: khai báo, tham số, arrow, higher-order"
status: done
---

# Hàm: khai báo, tham số, arrow, higher-order

> [!summary] Tóm tắt 30 giây
> - Hàm là **object gọi được**, có thể gán, truyền, trả về (**first-class**).
> - **Declaration** được hoisting; **expression** và **arrow** thì không.
> - Arrow function **không có** `this`, `arguments`, `prototype`; không dùng được với `new`.
> - **Higher-order function** nhận hoặc trả về hàm. **Callback** là hàm được truyền đi để gọi lại.

## Mục lục

- [1. Các cách viết hàm](#1-các-cách-viết-hàm)
- [2. Tham số](#2-tham-số)
- [3. Arrow function](#3-arrow-function)
- [4. First-class và higher-order](#4-first-class-và-higher-order)
- [5. Callback](#5-callback)
- [6. Currying, partial application, composition](#6-currying-partial-application-composition)
- [7. Đệ quy](#7-đệ-quy)
- [8. Pure function](#8-pure-function)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Các cách viết hàm

```js
function a() { return 'declaration'; }
const b = function () { return 'expression'; };
const c = function fact(n) { return n <= 1 ? 1 : n * fact(n - 1); }; // named expression
const d = () => 'arrow';
const obj = { e() { return 'method'; } };

console.log(a(), b(), c(4), d(), obj.e()); // declaration expression 24 arrow method
console.log(b.name, c.name, d.name, obj.e.name); // b fact d e
```

| | Hoisting | `this` | `new` được | `super` |
|---|---|---|---|---|
| Declaration | Cả hàm | Theo cách gọi | Có | Không |
| Expression | Theo biến | Theo cách gọi | Có | Không |
| Arrow | Theo biến | Lexical | Không | Lexical |
| Method `e(){}` | Theo object | Theo cách gọi | Không | Có |

Còn có `async function`, `function*` (generator) và `async function*`, xem [Iterator và generator](13-iterators-generators.md).

## 2. Tham số

JavaScript không kiểm tra số lượng đối số: thiếu thì `undefined`, thừa thì bị bỏ qua.

```js
function f(a, b) { return [a, b]; }
console.log(f(1)); // [ 1, undefined ]
console.log(f(1, 2, 3)); // [ 1, 2 ]
```

### Default parameter

Áp dụng khi đối số là `undefined`, được tính **mỗi lần gọi**, và thấy được tham số đứng trước.

```js
let n = 0;
const next = () => ++n;
function g(x, y = x * 2, id = next()) { return [x, y, id]; }
console.log(g(1)); // [ 1, 2, 1 ]
console.log(g(1, 0)); // [ 1, 0, 2 ]
console.log(g(1, undefined, 9)); // [ 1, 2, 9 ]
console.log(g.length); // 1
```

`length` đếm số tham số đứng trước default hoặc rest đầu tiên.

### Rest parameter

Gom phần còn lại thành **mảng thật**, phải đứng cuối.

```js
const handle = (a, b, ...rest) => rest;
console.log(handle(1, 2, 3, 4, 5, 6)); // [ 3, 4, 5, 6 ]
```

### Object tham số

Khi hàm có nhiều tham số tùy chọn, nhận một object để gọi bằng tên:

```js
function createUser({ name, role = 'user', active = true } = {}) {
  return `${name}/${role}/${active}`;
}
console.log(createUser({ name: 'An', active: false })); // An/user/false
console.log(createUser()); // undefined/user/true
```

`= {}` giúp gọi không đối số mà không lỗi destructuring.

### arguments

Object giống mảng, chỉ có trong hàm thường. Code mới nên dùng rest.

```js
function old() {
  return [arguments.length, Array.isArray(arguments)];
}
console.log(old(1, 2)); // [ 2, false ]
```

## 3. Arrow function

```js
const double = (x) => x * 2;               // một biểu thức: tự return
const make = () => ({ ok: true });         // trả object phải bọc ()
const bad = () => { ok: true };            // {} là thân hàm, ok: là label
console.log(double(4)); // 8
console.log(make()); // { ok: true }
console.log(bad()); // undefined
```

`this` trong arrow là `this` của scope bao ngoài nơi nó được viết:

```js
const timer = {
  seconds: 0,
  start() {
    [1, 2].forEach(() => this.seconds++);
  },
};
timer.start();
console.log(timer.seconds); // 2
```

Không dùng arrow làm method khi cần `this` là object:

```js
const user = {
  name: 'An',
  hi: () => typeof this?.name,
  hello() { return this.name; },
};
console.log(user.hi()); // undefined
console.log(user.hello()); // An
```

Chi tiết về `this`: [this, call, apply, bind](07-this-binding.md).

## 4. First-class và higher-order

```js
const ops = { add: (a, b) => a + b, mul: (a, b) => a * b };
const apply = (name, a, b) => ops[name](a, b);
console.log(apply('mul', 3, 4)); // 12

const withLog = (fn) => (...args) => {
  const result = fn(...args);
  console.log(`${fn.name}(${args}) = ${result}`);
  return result;
};
function sum(a, b) { return a + b; }
withLog(sum)(1, 2); // sum(1,2) = 3
```

`map`, `filter`, `reduce`, `setTimeout`, `addEventListener` đều là higher-order function.

Wrapper dùng chung nên giữ `this` bằng `fn.apply(this, args)` và dùng `function` thay vì arrow.

```js
function once(fn) {
  let done = false, value;
  return function (...args) {
    if (!done) { done = true; value = fn.apply(this, args); }
    return value;
  };
}
const init = once(() => { console.log('khởi tạo'); return 1; });
init(); init(); // khởi tạo
```

## 5. Callback

Callback có thể **đồng bộ** (`map`, `sort`) hoặc **bất đồng bộ** (`setTimeout`, event). Một API không nên lúc thế này lúc thế kia.

```js
const nums = [1, 2, 3];
nums.forEach((item, index) => console.log(`STT ${index} là ${item}`));
// in ra: STT 0 là 1 | STT 1 là 2 | STT 2 là 3
```

Callback bất đồng bộ lồng nhau dẫn đến *callback hell*; cách giải quyết ở [Callback và Promise](19-callbacks-promises.md).

## 6. Currying, partial application, composition

- **Currying**: đổi `f(a, b, c)` thành `f(a)(b)(c)`.
- **Partial application**: cố định trước một số đối số, nhận phần còn lại sau.

Không phải mọi "hàm trả về hàm" đều là currying, nhưng đây là nền tảng của cả hai.

```js
const findNumber = (max) => (predicate) => {
  const result = [];
  for (let i = 0; i <= max; i++) {
    if (predicate(i)) result.push(i);
  }
  return result;
};
const upTo10 = findNumber(10);
console.log(upTo10((n) => n % 2 === 0)); // [ 0, 2, 4, 6, 8, 10 ]
console.log(upTo10((n) => n % 2 !== 0)); // [ 1, 3, 5, 7, 9 ]
```

Hàm `curry` tổng quát:

```js
function curry(fn) {
  return function curried(...args) {
    if (args.length >= fn.length) return fn.apply(this, args);
    return (...more) => curried.apply(this, [...args, ...more]);
  };
}
const add3 = curry((a, b, c) => a + b + c);
console.log(add3(1)(2)(3)); // 6
console.log(add3(1, 2)(3)); // 6
```

Composition nối các hàm một tham số:

```js
const pipe = (...fns) => (x) => fns.reduce((v, f) => f(v), x);
const slug = pipe(
  (s) => s.trim(),
  (s) => s.toLowerCase(),
  (s) => s.replaceAll(' ', '-'),
);
console.log(slug('  Hello JS World ')); // hello-js-world
```

## 7. Đệ quy

```js
const depth = (node) =>
  1 + Math.max(0, ...(node.children ?? []).map(depth));
console.log(depth({ children: [{ children: [{}] }, {}] })); // 3
```

Engine phổ biến (V8, SpiderMonkey) **không** tối ưu tail call (chỉ JavaScriptCore làm). Đệ quy quá sâu ném `RangeError`; dữ liệu sâu thì dùng stack tự quản:

```js
function sumTree(root) {
  let total = 0;
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    total += node.v;
    stack.push(...(node.children ?? []));
  }
  return total;
}
console.log(sumTree({ v: 1, children: [{ v: 2 }, { v: 3 }] })); // 6
```

## 8. Pure function

Hàm **pure**: cùng input cho cùng output, không side effect. Dễ test, dễ cache, là yêu cầu của reducer trong Redux.

```js
// ❌ sửa đối số
const addBad = (list, x) => { list.push(x); return list; };
// ✅ trả bản mới
const add = (list, x) => [...list, x];

const src = [1];
console.log(add(src, 2), src); // [ 1, 2 ] [ 1 ]
console.log(addBad(src, 2) === src); // true
```

**Memoization** chỉ đúng với hàm pure:

```js
function memo(fn) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key));
    return cache.get(key);
  };
}
const slow = memo((n) => { console.log('tính', n); return n * n; });
slow(3); slow(3); // tính 3
```

## 9. Câu hỏi phỏng vấn

> [!question]- Arrow function khác hàm thường thế nào?
> Không có `this`, `arguments`, `super` riêng (lấy lexical), không có `prototype`, không gọi được bằng `new`, không làm generator.

> [!question]- Currying dùng để làm gì?
> Tạo hàm chuyên biệt từ hàm tổng quát (cấu hình trước, dùng sau), ghép vào pipeline. Không nên dùng nếu chỉ làm code khó đọc.

> [!question]- Higher-order function là gì?
> Hàm nhận hàm làm đối số hoặc trả về hàm.

## Tham khảo

- [MDN: Functions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions)
- [MDN: Arrow function expressions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/Arrow_functions)

---

- Trước đó: [Scope và hoisting](04-scope-hoisting.md)
- Tiếp theo: [Closure](06-closures.md)
