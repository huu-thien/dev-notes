---
title: "Biến, scope, hoisting và TDZ"
status: done
---

# Biến, scope, hoisting và TDZ

> [!summary] Tóm tắt
> - Scope quyết định bởi **vị trí viết code** (lexical scope), không phải nơi hàm được gọi.
> - `var` có **function scope**; `let`, `const`, `class` có **block scope**.
> - **Mọi** khai báo đều được đăng ký trong creation phase, trước khi code của scope đó chạy. Khác nhau ở giá trị ban đầu: `var` là `undefined`, function declaration dùng được ngay, còn `let`, `const`, `class` nằm trong **TDZ** cho tới dòng khai báo.
> - Scope là một **environment record** (bảng tên → giá trị) có pointer tới environment bao ngoài. Tra một tên là đi theo chuỗi pointer đó.

## Mục lục

- [1. var, let, const](#1-var-let-const)
- [2. Các loại scope](#2-các-loại-scope)
- [3. Lexical scope và shadowing](#3-lexical-scope-và-shadowing)
- [4. Hoisting và creation phase](#4-hoisting-và-creation-phase)
- [5. Temporal Dead Zone](#5-temporal-dead-zone)
- [6. Execution context và environment record](#6-execution-context-và-environment-record)
- [7. let trong vòng lặp](#7-let-trong-vòng-lặp)
- [8. IIFE](#8-iife)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. var, let, const

| | `var` | `let` | `const` |
|---|---|---|---|
| Scope | Function hoặc global | Block | Block |
| Khai báo lại trong cùng scope | Được | `SyntaxError` | `SyntaxError` |
| Gán lại | Được | Được | Không |
| Bắt buộc gán khi khai báo | Không | Không | Có |
| Giá trị trước dòng khai báo | `undefined` | TDZ | TDZ |
| Top-level của script tạo thuộc tính trên `globalThis` | Có | Không | Không |

`const` khóa **binding** (liên kết tên → giá trị), không khóa giá trị. Một object vẫn sửa được thuộc tính:

```js
const cfg = { retry: 1 };
cfg.retry = 3;
console.log(cfg.retry); // 3

const frozen = Object.freeze({ retry: 1, nested: { n: 1 } });
frozen.retry = 9; // im lặng bỏ qua (strict mode: TypeError)
frozen.nested.n = 9; // freeze chỉ khóa một cấp
console.log(frozen.retry, frozen.nested.n); // 1 9
```

Dòng `frozen.nested.n = 9` thay đổi được vì `Object.freeze` chỉ đặt cờ `writable: false` và `configurable: false` lên các thuộc tính của object ngoài. Object con là một object khác, không bị ảnh hưởng.

Ghi chú về phiên bản: Explicit Resource Management (`using`, `await using`) giúp tự giải phóng tài nguyên khi ra khỏi block. TC39 xếp tính năng này vào ES2027 trong danh sách proposal đã hoàn thành; xem [Tính năng theo phiên bản](24-es2015-es2026.md).

## 2. Các loại scope

Mỗi scope là một environment record. Chúng được tạo ở các thời điểm khác nhau:

| Scope | Được tạo khi | Chứa |
|---|---|---|
| Global | Script bắt đầu chạy | Khai báo top-level của script, cộng với thuộc tính của global object |
| Module | Module được nạp | Khai báo top-level của module; không lên `globalThis` |
| Function | Mỗi lần gọi hàm | Tham số, `var`, function declaration và `let`/`const`/`class` trong thân hàm |
| Block | Vào `{}`, `for`, `if`, `switch`, `catch` | `let`, `const`, `class` khai báo trong block đó |

```js
function demo() {
  if (true) {
    var a = 1;
    let b = 2;
    const c = 3;
  }
  console.log(a); // 1
  console.log(typeof b); // undefined
  console.log(typeof c); // undefined
}
demo();
```

`var a` nằm trong function scope của `demo`, nên tồn tại sau `if`. `let b` và `const c` nằm trong block của `if`. Khi đọc `typeof b` ở ngoài block, engine không tìm thấy binding nào tên `b` trong chuỗi scope, nên `typeof` trả `'undefined'` mà không ném lỗi. Trường hợp này khác với truy cập trực tiếp `b`, sẽ ném `ReferenceError`.

## 3. Lexical scope và shadowing

Khi tra một tên, engine tìm trong environment hiện tại, rồi đi lên environment bao ngoài theo chuỗi **đã được xác định lúc viết code**. Hàm không mang theo "nơi được gọi" của mình.

```js
const name = 'global';
function show() { console.log(name); }
function run() {
  const name = 'local';
  show();
}
run(); // global
```

Trace dòng `show()` trong `run`:

1. `show` là function object được tạo ở module scope. Pointer `[[Environment]]` của nó trỏ tới module environment, không trỏ tới environment của `run`.
2. Khi `show` chạy, environment mới của nó có outer là module environment.
3. `console.log(name)` tìm `name` trong environment của `show`: không có. Đi lên module environment: thấy `'global'`.

`name` trong `run` không được tra vì `show` không được viết bên trong `run`. Đây là điểm phân biệt với `this`, vốn phụ thuộc cách gọi (xem [this, call, apply, bind](07-this-binding.md)).

```mermaid
flowchart LR
    S["environment của show()"] --> G["module environment<br/>name = 'global'"]
    R["environment của run()<br/>name = 'local'"] --> G
```

Sơ đồ cho thấy chỉ có chuỗi `S → G` được dùng để tra `name` khi `show` chạy. Environment của `run` không nằm trên chuỗi này.

**Shadowing** là khi binding trong scope con có cùng tên với binding ở scope cha. Binding con che binding cha trong phạm vi của nó:

```js
let x = 1;
{
  let x = 2;
  console.log(x); // 2
}
console.log(x); // 1
```

Block tạo environment mới với `x = 2`. Khi tra `x` trong block, engine dừng ở environment đầu tiên tìm thấy. Ra khỏi block, environment đó biến mất, và `x` quay về binding ở module.

## 4. Hoisting và creation phase

Mỗi khi vào một scope, engine chạy **creation phase** trước khi thực thi dòng code đầu tiên. Trong phase này, mọi khai báo của scope được đăng ký vào environment record:

- Function declaration được tạo function object đầy đủ và gán ngay.
- `var` được tạo binding và gán `undefined`.
- `let`, `const`, `class` được tạo binding nhưng để ở trạng thái chưa khởi tạo (TDZ).
- `import` của module được liên kết trước khi thân module chạy, nên đã có giá trị (trừ khi có vòng import, trường hợp đó phức tạp hơn).

"Hoisting" là tên gọi cho hệ quả này: tên được đăng ký từ đầu scope. Code không bị di chuyển trong file.

```js
console.log(add(1, 2)); // 3
console.log(v); // undefined
console.log(typeof g); // undefined

function add(a, b) { return a + b; }
var v = 10;
var g = function () {};
```

Trace creation phase của đoạn trên ở module scope:

1. `add` là function declaration: binding `add` được tạo và gán function object.
2. `v` là `var`: binding được tạo và gán `undefined`.
3. `g` là `var`: binding được tạo và gán `undefined`. Function expression chưa được tạo vì nó chỉ là một biểu thức.
4. Thực thi: `console.log(add(1, 2))` gọi hàm đã có sẵn, in `3`. `v` vẫn `undefined`, nên in `undefined`. `typeof g` là `'undefined'`.
5. `v = 10` và `g = function () {}` chạy đúng dòng của chúng.

Function declaration được hoisting cả thân hàm. Function expression và arrow function chỉ hoisting **binding** chứa nó, theo quy tắc của `var`, `let` hay `const` tương ứng:

```js
try {
  speak();
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
const speak = function () { console.log('Hello'); };
```

Với `const`, binding `speak` nằm trong TDZ, nên `ReferenceError`. Nếu đổi `const` thành `var`, binding tồn tại với giá trị `undefined`, và lỗi đổi thành `TypeError: speak is not a function`. Hai lỗi khác nhau vì engine đang gặp hai trạng thái khác nhau của cùng một binding.

## 5. Temporal Dead Zone

TDZ là khoảng **thời gian** từ lúc vào scope đến lúc dòng khai báo `let`, `const` hoặc `class` được thực thi. Trong khoảng này, binding đã tồn tại và đã che binding ngoài cùng tên, nhưng chưa có giá trị. Đọc hoặc ghi vào binding đó ném `ReferenceError`.

```js
let val = 'ngoài';
{
  try {
    console.log(val);
  } catch (e) {
    console.log(e.message); // Cannot access 'val' before initialization
  }
  let val = 'trong';
}
```

Trace block:

1. Vào block. Creation phase tạo binding `val` (block) ở trạng thái chưa khởi tạo. Binding này che `val` ngoài.
2. `console.log(val)` tra `val`, tìm thấy binding trong block, nhưng nó chưa khởi tạo. Ném `ReferenceError`.
3. Dòng `let val = 'trong'` khởi tạo binding. Từ đây trở đi, `val` trong block là `'trong'`.

Nếu `let` không có hoisting, bước 2 sẽ tìm thấy `val` ngoài và in `'ngoài'`. Lỗi này chứng minh `let` có binding được tạo sớm.

TDZ tính theo **thời gian chạy**, không theo vị trí trong file. Một hàm có thể tham chiếu binding khai báo sau, miễn là hàm đó được gọi sau khi dòng khai báo đã chạy:

```js
function read() { return later; }
const later = 5;
console.log(read()); // 5
```

Khi `read()` được gọi, `later` đã được khởi tạo, nên không có lỗi. Nếu gọi `read()` trước dòng `const later = 5`, sẽ có `ReferenceError`.

`typeof` không an toàn trong TDZ. Với các binding không khai báo, `typeof` trả `'undefined'`. Với binding trong TDZ, `typeof` vẫn ném lỗi, vì binding tồn tại:

```js
try {
  typeof z;
  let z;
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
```

Tham số default cũng có TDZ. Tham số được khởi tạo lần lượt từ trái sang phải, nên `b` chưa có giá trị khi `a` cần:

```js
function f(a = b, b = 1) { return [a, b]; }
try {
  f();
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
console.log(f(5)); // [ 5, 1 ]
```

## 6. Execution context và environment record

Mỗi lần chạy một script, module hoặc hàm, engine tạo một **execution context**. Context gồm:

- **LexicalEnvironment**: environment record hiện tại, kèm pointer `outer` tới environment bao ngoài.
- **VariableEnvironment**: nơi chứa binding của `var` (trong thực tế thường trùng với LexicalEnvironment).
- **ThisBinding** và các thông tin thực thi (đang ở dòng nào, hàm nào).

Environment record là bảng tên → binding, và có hai loại chính: **declarative record** chứa `let`, `const`, `class`, tham số và `var` của hàm; **object record** trỏ tới một object (global object đối với global scope). Global environment là kết hợp của cả hai.

Context được xếp trên **call stack**. Khi hàm return, context của nó bị gỡ khỏi stack, nhưng environment record của nó có thể sống tiếp nếu còn hàm nào giữ tham chiếu tới nó. Đó là cơ chế của [closure](06-closures.md).

Trace một chương trình nhỏ:

```js
let g = 'G';
function f(p) {
  let q = p + 1;
  return q + g;
}
console.log(f(1)); // 2G
```

1. Global context được tạo. Global environment có `g` (TDZ rồi khởi tạo thành `'G'`) và `f` (function object, `[[Environment]]` trỏ tới global environment).
2. `f(1)` tạo context mới. Environment `E_f` có `p = 1`, `q` ở TDZ, outer là global environment.
3. `let q = p + 1` tính `p + 1 = 2`, khởi tạo `q = 2` trong `E_f`.
4. `return q + g`: `q` tìm thấy ở `E_f` (2). `g` không có ở `E_f`, đi lên global environment, lấy `'G'`. Kết quả `2 + 'G' = '2G'`.
5. Context của `f` được gỡ khỏi call stack. `E_f` không còn được tham chiếu, nên có thể được GC thu hồi.

Bước 5 là điểm đáng chú ý: environment không phải lúc nào cũng bị hủy cùng lúc với context. Nếu bước 4 tạo một closure tham chiếu `E_f`, thì `E_f` sống tiếp.

## 7. let trong vòng lặp

`for (let ...)` tạo một binding mới cho mỗi vòng lặp. `for (var ...)` chỉ có một binding dùng chung cho cả vòng lặp:

```js
const a = [];
for (var i = 0; i < 3; i++) a.push(() => i);
console.log(a.map((f) => f())); // [ 3, 3, 3 ]

const b = [];
for (let j = 0; j < 3; j++) b.push(() => j);
console.log(b.map((f) => f())); // [ 0, 1, 2 ]
```

Trong vòng `var`, các hàm trong `a` đều trỏ tới cùng binding `i`. Khi vòng kết thúc, `i` là 3, nên cả ba hàm trả 3.

Trong vòng `let`, đặc tả tạo một environment mới cho mỗi vòng lặp và sao chép giá trị `j` sang environment của vòng kế tiếp trước khi tăng. Hàm ở vòng 0 trỏ tới environment có `j = 0`, hàm ở vòng 1 trỏ tới environment có `j = 1`, và cứ thế. Mỗi hàm giữ đúng giá trị của vòng nó được tạo.

## 8. IIFE

**IIFE** (Immediately Invoked Function Expression) là một function expression được gọi ngay. Trước ES2015, đây là cách tạo function scope riêng để không làm bẩn global:

```js
(function () {
  var message = 'Hello from IIFE';
  console.log(message);
})(); // Hello from IIFE
console.log(typeof message); // undefined
```

Ngày nay block `{ let ... }` và ES module làm được việc đó. IIFE vẫn hữu ích trong một số trường hợp, ví dụ cần `await` ở đầu file CommonJS:

```js
(async () => {
  const v = await Promise.resolve(42);
  console.log(v); // 42
})();
```

> [!warning] Dấu chấm phẩy trước IIFE
> Nếu dòng trước không kết thúc bằng `;`, dấu `(` mở IIFE bị hiểu là lời gọi hàm trên biểu thức của dòng trước. Viết `;(function () { ... })()` khi dự án không dùng dấu chấm phẩy.

## 9. Câu hỏi phỏng vấn

> [!question]- `let` và `const` có được hoisting không?
> Có. Binding được tạo ngay khi vào scope nhưng chưa khởi tạo. Truy cập trước dòng khai báo ném `ReferenceError` (TDZ).

> [!question]- Lexical scope là gì?
> Phạm vi của một tên được xác định bởi vị trí trong mã nguồn. Hàm tra biến theo nơi nó được viết, không theo nơi nó được gọi. `this` thì ngược lại.

> [!question]- Vì sao nên tránh `var`?
> Function scope dễ làm biến rò ra khỏi block, cho phép khai báo lại, đọc trước khi gán không báo lỗi, và tạo thuộc tính trên `globalThis` ở top-level script.

> [!question]- Đoán output
> ```js
> var x = 1;
> function f() {
>   console.log(x);
>   var x = 2;
> }
> f();
> ```
> **undefined.** Creation phase của `f` đăng ký `var x` với giá trị `undefined`, nên binding cục bộ che `x` global. Dòng `console.log(x)` đọc binding cục bộ trước khi `x = 2` chạy.

## Tham khảo

- [MDN: let](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let)
- [MDN: Hoisting](https://developer.mozilla.org/en-US/docs/Glossary/Hoisting)
- [ECMAScript: Executable Code and Execution Contexts](https://tc39.es/ecma262/multipage/executable-code-and-execution-contexts.html)
- [ECMAScript: Environment Records](https://tc39.es/ecma262/multipage/executable-code-and-execution-contexts.html#sec-environment-records)

---

- Trước đó: [Toán tử và luồng điều khiển](03-operators-control-flow.md)
- Tiếp theo: [Hàm](05-functions.md)
