---
title: "Biến, scope, hoisting và TDZ"
status: done
---

# Biến, scope, hoisting và TDZ

> [!summary] Tóm tắt 30 giây
> - `const` mặc định, `let` khi cần gán lại, tránh `var`.
> - `var` có **function scope**; `let`/`const`/`class` có **block scope**.
> - **Mọi** khai báo đều được hoisting. Khác nhau ở giá trị khởi đầu: `var` là `undefined`, `let`/`const`/`class` nằm trong **TDZ**, function declaration dùng được ngay.
> - Scope được quyết định bởi **vị trí viết code** (lexical scope).

## Mục lục

- [1. var, let, const](#1-var-let-const)
- [2. Các loại scope](#2-các-loại-scope)
- [3. Scope chain và shadowing](#3-scope-chain-và-shadowing)
- [4. Hoisting](#4-hoisting)
- [5. Temporal Dead Zone](#5-temporal-dead-zone)
- [6. Execution context](#6-execution-context)
- [7. let trong vòng lặp](#7-let-trong-vòng-lặp)
- [8. IIFE](#8-iife)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. var, let, const

| | `var` | `let` | `const` |
|---|---|---|---|
| Scope | Function hoặc global | Block | Block |
| Khai báo lại cùng scope | Được | `SyntaxError` | `SyntaxError` |
| Gán lại | Được | Được | **Không** |
| Bắt buộc gán khi khai báo | Không | Không | Có |
| Hoisting | Khởi tạo `undefined` | TDZ | TDZ |
| Ở script top-level tạo thuộc tính của `globalThis` | Có | Không | Không |

`const` khóa **binding**, không khóa **giá trị**:

```js
const cfg = { retry: 1 };
cfg.retry = 3;
console.log(cfg.retry); // 3

const frozen = Object.freeze({ retry: 1, nested: { n: 1 } });
frozen.retry = 9;          // im lặng bỏ qua (strict mode: TypeError)
frozen.nested.n = 9;       // freeze chỉ nông
console.log(frozen.retry, frozen.nested.n); // 1 9
```

Ngoài ra ES2027 sẽ có `using`/`await using` (Explicit Resource Management) để tự giải phóng tài nguyên khi ra khỏi block; xem [Tính năng theo phiên bản](24-es2015-es2026.md).

## 2. Các loại scope

| Scope | Tạo bởi | Chứa |
|---|---|---|
| Global | Script | Biến top-level của script |
| Module | File ES module | Biến top-level của module (không lên `globalThis`) |
| Function | Mỗi lần gọi hàm | Tham số, `var`, mọi khai báo ở thân hàm |
| Block | `{}`, `for`, `if`, `switch`, `catch` | `let`, `const`, `class` |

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

`b`, `c` không tồn tại ngoài block; `typeof` trên tên chưa khai báo trả `'undefined'`.

## 3. Scope chain và shadowing

Khi tra một tên, engine tìm ở scope hiện tại, rồi lần lượt ra scope bao ngoài **theo nơi hàm được viết**, không theo nơi được gọi.

```js
const name = 'global';
function show() { console.log(name); }
function run() {
  const name = 'local';
  show();
}
run(); // global
```

```mermaid
flowchart LR
    S["scope của show"] --> G["module scope (name = 'global')"]
    R["scope của run (name = 'local')"] --> G
```

**Shadowing**: biến trong che biến ngoài cùng tên.

```js
let x = 1;
{
  let x = 2;
  console.log(x); // 2
}
console.log(x); // 1
```

## 4. Hoisting

Trước khi chạy một scope, engine đã đăng ký mọi khai báo trong đó (**creation phase**). "Hoisting" là tên gọi cho hệ quả này; code không bị di chuyển.

| Khai báo | Trước dòng khai báo |
|---|---|
| `function f(){}` | Gọi được |
| `var v` | `undefined` |
| `let`, `const`, `class` | `ReferenceError` (TDZ) |
| `import` | Đã có giá trị (được nạp trước) |

```js
console.log(add(1, 2)); // 3
console.log(v); // undefined
console.log(typeof g); // undefined

function add(a, b) { return a + b; }
var v = 10;
var g = function () {};
```

Function **declaration** được hoisting cả thân. Function **expression** và arrow chỉ hoisting **biến** chứa nó theo quy tắc của `var`/`let`/`const`:

```js
try {
  speak();
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
const speak = function () { console.log('Hello'); };
```

Nếu đổi `const` thành `var`, lỗi là `TypeError: speak is not a function` vì lúc đó `speak` là `undefined`.

## 5. Temporal Dead Zone

TDZ là khoảng **thời gian** từ lúc vào scope đến lúc dòng khai báo được thực thi. Binding đã tồn tại (và đã shadow biến ngoài) nhưng chưa được khởi tạo.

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

Lỗi chứng tỏ `let` có hoisting: nếu không, dòng log đã đọc được `'ngoài'`.

TDZ tính theo thời gian chạy, không theo vị trí trong file:

```js
function read() { return later; }
const later = 5;
console.log(read()); // 5
```

`typeof` không an toàn trong TDZ:

```js
try {
  typeof z;
  let z;
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
```

Default parameter cũng có TDZ: `function f(a = b, b = 1) {}` lỗi khi gọi `f()`.

## 6. Execution context

Mỗi lần chạy script, module hoặc hàm, engine tạo một **execution context** gồm:

- **Lexical environment**: bảng tên → giá trị, kèm con trỏ tới môi trường ngoài.
- **`this` binding**.
- Trạng thái thực thi (đang ở dòng nào).

Context được xếp trên **call stack**. Lexical environment có thể **sống lâu hơn** context nếu còn hàm trỏ tới nó; đó là [closure](06-closures.md).

## 7. let trong vòng lặp

`for (let ...)` tạo **binding mới cho mỗi vòng**, còn `var` chỉ có một binding.

```js
const a = [];
for (var i = 0; i < 3; i++) a.push(() => i);
console.log(a.map((f) => f())); // [ 3, 3, 3 ]

const b = [];
for (let j = 0; j < 3; j++) b.push(() => j);
console.log(b.map((f) => f())); // [ 0, 1, 2 ]
```

## 8. IIFE

**IIFE** (Immediately Invoked Function Expression) là function expression được gọi ngay. Trước ES2015 đây là cách tạo scope riêng để không làm bẩn global.

```js
(function () {
  var message = 'Hello from IIFE';
  console.log(message);
})(); // Hello from IIFE
console.log(typeof message); // undefined
```

Ngày nay block `{ let ... }` và ES module làm được việc đó. IIFE còn hữu ích khi cần `await` trong file CommonJS:

```js
(async () => {
  const v = await Promise.resolve(42);
  console.log(v); // 42
})();
```

> [!warning] Chấm phẩy trước IIFE
> Nếu dòng trước không kết thúc bằng `;`, dấu `(` bị nối vào nó thành lời gọi hàm. Viết `;(function(){})()` nếu dự án không dùng chấm phẩy.

## 9. Câu hỏi phỏng vấn

> [!question]- `let` và `const` có được hoisting không?
> Có. Binding được tạo khi vào scope nhưng chưa khởi tạo, truy cập trước dòng khai báo ném `ReferenceError` (TDZ).

> [!question]- Lexical scope là gì?
> Phạm vi của một tên được quyết định bởi vị trí trong mã nguồn. Hàm tra biến theo nơi nó được định nghĩa, không theo nơi được gọi (khác với `this`).

> [!question]- Vì sao nên tránh `var`?
> Function scope dễ gây rò biến khỏi block, cho phép khai báo lại, đọc trước khi gán không báo lỗi, và tạo thuộc tính trên `globalThis`.

> [!question]- Đoán output
> ```js
> var x = 1;
> function f() {
>   console.log(x);
>   var x = 2;
> }
> f();
> ```
> **undefined.** `var x` trong `f` được hoisting và che `x` global.

## Tham khảo

- [MDN: let](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let)
- [MDN: Hoisting](https://developer.mozilla.org/en-US/docs/Glossary/Hoisting)
- [ECMAScript: Executable Code and Execution Contexts](https://tc39.es/ecma262/multipage/executable-code-and-execution-contexts.html)

---

- Trước đó: [Toán tử và luồng điều khiển](03-operators-control-flow.md)
- Tiếp theo: [Hàm](05-functions.md)
