---
title: "Hàm: khai báo, tham số, arrow, higher-order"
status: done
---

# Hàm: khai báo, tham số, arrow, higher-order

> [!summary] Tóm tắt
> - Hàm là **object** có thêm slot `[[Call]]`, nên gán được vào biến, truyền đi, trả về (first-class).
> - **Declaration** được hoisting cả thân; **expression** và **arrow** chỉ hoisting binding chứa nó theo quy tắc của biến.
> - Arrow function không có `this`, `arguments`, `super`, `new.target` riêng và không có `prototype`; các giá trị đó lấy từ scope bao ngoài. Vì không có `[[Construct]]`, arrow không dùng được với `new`.
> - Tham số default được tính mỗi lần gọi và thấy được các tham số đứng trước. Engine không kiểm tra số đối số: thiếu thì `undefined`, thừa thì bỏ.
> - Recursion sâu bị giới hạn bởi call stack. V8 không tối ưu tail call, nên recursion quá sâu ném `RangeError`.

## Mục lục

- [1. Các cách viết hàm](#1-các-cách-viết-hàm)
- [2. Tham số](#2-tham-số)
- [3. Arrow function](#3-arrow-function)
- [4. First-class và higher-order](#4-first-class-và-higher-order)
- [5. Callback](#5-callback)
- [6. Currying, partial application, composition](#6-currying-partial-application-composition)
- [7. Recursion và call stack](#7-đệ-quy-và-call-stack)
- [8. Pure function và memoization](#8-pure-function-và-memoization)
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

Bốn cách viết hàm khác nhau ở ba điểm: cách được hoisting, `this` lấy từ đâu, và có dùng được với `new` hay không.

| | Hoisting | `this` | `new` được | `super` |
|---|---|---|---|---|
| Declaration | Cả hàm | Theo cách gọi | Có | Không |
| Expression | Theo binding (`var`, `let`, `const`) | Theo cách gọi | Có | Không |
| Arrow | Theo binding | Lấy từ scope bao ngoài | Không | Lấy từ scope bao ngoài |
| Method `e() {}` | Theo object | Theo cách gọi | Không | Có |

Một điểm hay bị bỏ qua: `c.name` là `'fact'`, tên được gắn vào named function expression. Bên trong thân `c`, binding `fact` tồn tại và trỏ tới chính hàm đó. Bên ngoài, binding `fact` không tồn tại, nên `fact(4)` ở ngoài sẽ là `ReferenceError`. Với `b`, `d`, `obj.e`, engine gán `name` theo tên binding hoặc tên property lúc tạo hàm (NamedEvaluation).

Ngoài các dạng trên còn có `async function`, `function*` (generator) và `async function*`; xem [Iterator và generator](13-iterators-generators.md).

## 2. Tham số

JavaScript không kiểm tra số đối số lúc gọi. Tham số thiếu nhận `undefined`, đối số thừa bị bỏ qua (trừ khi dùng `arguments` hoặc rest).

```js
function f(a, b) { return [a, b]; }
console.log(f(1)); // [ 1, undefined ]
console.log(f(1, 2, 3)); // [ 1, 2 ]
```

### Default parameter

Giá trị default được dùng khi đối số là `undefined` (không phải `null`). Biểu thức default được tính **mỗi lần gọi** và được phép tham chiếu các tham số đứng trước:

```js
let n = 0;
const next = () => ++n;
function g(x, y = x * 2, id = next()) { return [x, y, id]; }
console.log(g(1)); // [ 1, 2, 1 ]
console.log(g(1, 0)); // [ 1, 0, 2 ]
console.log(g(1, undefined, 9)); // [ 1, 2, 9 ]
console.log(g.length); // 1
```

Trace `g(1)`: `x = 1`. `y` là `undefined` nên tính `x * 2 = 2`. `id` là `undefined` nên gọi `next()`, `n` từ 0 thành 1, trả 1. Kết quả `[1, 2, 1]`.

Trace `g(1, 0)`: `y = 0` không phải `undefined`, nên default không chạy và `next()` không được gọi lần này. `id` là `undefined`, `next()` chạy lần thứ hai, `n` thành 2. Kết quả `[1, 0, 2]`. Điều này cho thấy default chỉ chạy khi cần.

`g.length` là 1: thuộc tính `length` đếm số tham số đứng trước tham số đầu tiên có default hoặc rest.

### Rest parameter

Rest gom phần còn lại thành một **mảng thật** (không phải object giống mảng như `arguments`). Rest phải đứng cuối danh sách tham số:

```js
const handle = (a, b, ...rest) => rest;
console.log(handle(1, 2, 3, 4, 5, 6)); // [ 3, 4, 5, 6 ]
```

### Tham số là object

Khi hàm có nhiều tham số tùy chọn, nhận một object và destructure để gọi bằng tên:

```js
function createUser({ name, role = 'user', active = true } = {}) {
  return `${name}/${role}/${active}`;
}
console.log(createUser({ name: 'An', active: false })); // An/user/false
console.log(createUser()); // undefined/user/true
```

`= {}` ở cuối giúp gọi `createUser()` không có đối số mà không lỗi. Không có `= {}`, đối số là `undefined` và destructuring ném `TypeError`.

### arguments

`arguments` là object giống mảng, chỉ có trong hàm thường (không có trong arrow, nơi nó lấy từ scope bao ngoài). Code mới nên dùng rest.

```js
function old() {
  return [arguments.length, Array.isArray(arguments)];
}
console.log(old(1, 2)); // [ 2, false ]
```

## 3. Arrow function

```js
const double = (x) => x * 2; // một biểu thức: giá trị được return ngầm
const make = () => ({ ok: true }); // trả object phải bọc trong ()
const bad = () => { ok: true }; // {} là thân hàm, ok: là label
console.log(double(4)); // 8
console.log(make()); // { ok: true }
console.log(bad()); // undefined
```

Dòng `bad` là lỗi hay gặp. Parser coi `{` sau `=>` là bắt đầu thân hàm, nên `ok: true` là một labeled statement và hàm không return gì.

Arrow không có `this` riêng. `this` trong arrow là `this` của scope bao ngoài, tại thời điểm arrow được **tạo**:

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

Trong `start()`, `this` là `timer` (method được gọi qua `timer.start()`). Arrow trong `forEach` không có `this` riêng nên dùng `this` của `start`, tức `timer`. Nếu dùng `function () { this.seconds++ }`, `this` sẽ là `undefined` ở strict mode, hoặc `globalThis` ở sloppy mode.

Không dùng arrow làm method khi cần `this` trỏ tới object:

```js
const user = {
  name: 'An',
  hi: () => typeof this?.name,
  hello() { return this.name; },
};
console.log(user.hi()); // undefined
console.log(user.hello()); // An
```

Với `hi`, arrow lấy `this` của module (hoặc `module.exports` trong CommonJS, không phải `user`). Object `user` không có `this` của chính nó, nên `this.name` không có nghĩa. Chi tiết xem [this, call, apply, bind](07-this-binding.md).

## 4. First-class và higher-order

Hàm là giá trị bình thường: gán vào biến, đặt vào object, truyền làm đối số, và trả về từ hàm khác.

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

Trace `withLog(sum)(1, 2)`:

1. `withLog(sum)` trả về một arrow mới, closure giữ `fn = sum`.
2. Arrow mới nhận `args = [1, 2]`, gọi `sum(1, 2) = 3`.
3. In `sum(1,2) = 3` (`${args}` nối mảng thành `'1,2'`), rồi trả 3.

Hàm nhận hoặc trả về hàm gọi là **higher-order function**. `map`, `filter`, `reduce`, `setTimeout` và `addEventListener` đều thuộc loại này.

Wrapper dùng chung nên giữ đúng `this` của lời gọi. Điều này làm wrapper phải là `function` và chuyển tiếp `this` bằng `apply`:

```js
function once(fn) {
  let done = false, value;
  return function (...args) {
    if (!done) { done = true; value = fn.apply(this, args); }
    return value;
  };
}
const init = once(() => { console.log('khởi tạo'); return 1; });
console.log(init()); // khởi tạo, rồi 1
console.log(init()); // 1
```

Nếu viết `once` bằng arrow, `this` bên trong sẽ là `this` của module, không phải của người gọi.

## 5. Callback

Callback là hàm được truyền đi để bên nhận gọi lại. Callback có thể **đồng bộ** (chạy xong trước khi hàm nhận trả về, như `map` hay `sort`) hoặc **bất đồng bộ** (chạy sau, như `setTimeout` hay event listener). Một API tốt không nên lúc đồng bộ lúc bất đồng bộ, vì code gọi sẽ khó suy luận về thứ tự chạy.

```js
const nums = [1, 2, 3];
nums.forEach((item, index) => console.log(`STT ${index} là ${item}`));
// in ra: STT 0 là 1 | STT 1 là 2 | STT 2 là 3
```

Callback bất đồng bộ lồng nhau tạo ra "callback hell": mỗi bước phụ thuộc kết quả bước trước, nên các hàm lồng sâu dần và xử lý lỗi khó theo dõi. Cách giải quyết bằng Promise và `async`/`await` nằm ở [Callback và Promise](19-callbacks-promises.md).

## 6. Currying, partial application, composition

- **Currying** biến `f(a, b, c)` thành chuỗi các hàm một đối số: `f(a)(b)(c)`.
- **Partial application** cố định trước một số đối số, và nhận phần còn lại khi gọi sau.

Hai khái niệm gần nhau nhưng không giống nhau. Không phải mọi hàm trả về hàm đều là currying; currying đòi hỏi mỗi lần chỉ nhận một đối số.

Ví dụ partial application với closure:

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

`findNumber(10)` cố định `max = 10` và trả về một hàm mới. Hàm mới giữ `max` trong closure của nó (xem [Closure](06-closures.md)).

Hàm `curry` tổng quát dựa trên `fn.length`, tức số tham số không có default hoặc rest:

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

`curry` phụ thuộc `fn.length`. Nếu hàm có tham số default đứng đầu, `length` sẽ nhỏ hơn số đối số thực tế, và `curry` sẽ gọi hàm sớm hơn mong đợi. Đây là lý do nên cẩn thận khi kết hợp curry với default.

**Composition** nối các hàm một tham số thành một pipeline. Đầu ra của hàm này là đầu vào của hàm kế tiếp:

```js
const pipe = (...fns) => (x) => fns.reduce((v, f) => f(v), x);
const slug = pipe(
  (s) => s.trim(),
  (s) => s.toLowerCase(),
  (s) => s.replaceAll(' ', '-'),
);
console.log(slug('  Hello JS World ')); // hello-js-world
```

Trace `slug('  Hello JS World ')`: `trim` cho `'Hello JS World'`, `toLowerCase` cho `'hello js world'`, `replaceAll` cho `'hello-js-world'`. `reduce` đảm bảo thứ tự từ trái sang phải. `replaceAll` có từ ES2021.

## 7. Recursion và call stack

Recursion là hàm gọi chính nó, với điều kiện dừng (base case) để không đi mãi:

```js
const depth = (node) =>
  1 + Math.max(0, ...(node.children ?? []).map(depth));
console.log(depth({ children: [{ children: [{}] }, {}] })); // 3
```

Mỗi lời gọi recursion thêm một frame vào call stack. Stack có giới hạn kích thước, phụ thuộc engine và bộ nhớ. Khi vượt, engine ném `RangeError`:

```js
function down(n) { return n === 0 ? 0 : 1 + down(n - 1); }
console.log(down(1000)); // 1000
try {
  down(1e6);
} catch (e) {
  console.log(e.constructor.name + ': ' + e.message);
  // RangeError: Maximum call stack size exceeded
}
```

Tail call optimization (TCO) là kỹ thuật tái sử dụng frame khi lời gọi nằm ở vị trí return cuối cùng. Đặc tả ECMAScript có yêu cầu TCO, nhưng V8 (Node, Chrome) và SpiderMonkey (Firefox) không triển khai. JavaScriptCore (Safari) có triển khai. Vì vậy recursion sâu trên Node không dựa vào TCO được.

Dữ liệu lồng sâu thì dùng stack tự quản (một mảng), thay cho call stack:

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

Mảng `stack` nằm trên heap, nên giới hạn là bộ nhớ, không phải kích thước call stack. Lưu ý `stack.push(...children)` có giới hạn số đối số, nên với node có hàng trăm nghìn con, dùng vòng lặp `for` để push từng phần tử.

## 8. Pure function và memoization

Hàm **pure** cho cùng output với cùng input và không có side effect (không sửa biến ngoài, không ghi I/O, không sửa đối số). Hàm pure dễ test, dễ cache và là yêu cầu của reducer trong Redux.

```js
// ❌ sửa đối số
const addBad = (list, x) => { list.push(x); return list; };
// ✅ trả mảng mới
const add = (list, x) => [...list, x];

const src = [1];
console.log(add(src, 2), src); // [ 1, 2 ] [ 1 ]
console.log(addBad(src, 2) === src); // true
```

`addBad` không phải pure. Nó sửa `src` nên lần gọi sau thấy dữ liệu khác, và mọi code giữ tham chiếu tới `src` cũng thay đổi theo.

**Memoization** là cache kết quả theo input. Nó chỉ đúng với hàm pure, vì nếu hàm có side effect hoặc đọc trạng thái ngoài, kết quả đã cache có thể sai:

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

`memo` dùng `Map` để cache. Lần gọi thứ hai chỉ tra cache, không chạy `fn`. Cache không có giới hạn kích thước, nên với key đa dạng sẽ tăng bộ nhớ mãi. Trong thực tế cần chính sách loại bỏ (LRU, TTL) khi số key không bị giới hạn.

## 9. Câu hỏi phỏng vấn

> [!question]- Arrow function khác hàm thường thế nào?
> Không có `this`, `arguments`, `super`, `new.target` riêng: các giá trị này lấy từ scope bao ngoài nơi arrow được tạo. Không có `prototype`, không gọi được bằng `new`, không làm generator.

> [!question]- Currying dùng để làm gì?
> Tạo hàm chuyên biệt từ hàm tổng quát bằng cách cố định trước một số đối số, rồi ghép các hàm vào pipeline. Không nên dùng nếu chỉ làm code khó đọc hơn.

> [!question]- Higher-order function là gì?
> Hàm nhận hàm làm đối số hoặc trả về hàm.

> [!question]- Vì sao recursion sâu trên Node có thể ném `RangeError`?
> Mỗi lời gọi thêm một frame vào call stack, mà stack có giới hạn. V8 không tối ưu tail call, nên frame không được tái sử dụng. Viết lại thành vòng lặp hoặc dùng stack trên heap.

## Tham khảo

- [MDN: Functions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions)
- [MDN: Arrow function expressions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/Arrow_functions)
- [ECMAScript: Function Definitions](https://tc39.es/ecma262/multipage/ecmascript-language-functions-and-classes.html)

---

- Trước đó: [Scope và hoisting](04-scope-hoisting.md)
- Tiếp theo: [Closure](06-closures.md)
