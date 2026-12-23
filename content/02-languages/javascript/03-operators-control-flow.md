---
title: "Toán tử và luồng điều khiển"
status: done
---

# Toán tử và luồng điều khiển

> [!summary] Tóm tắt 30 giây
> - `&&`, `||`, `??` **short-circuit** và trả về **một trong hai toán hạng**, không nhất thiết là boolean.
> - `?.` dừng an toàn khi gặp `null`/`undefined`.
> - `for...of` duyệt **giá trị** của iterable; `for...in` duyệt **key** kiểu chuỗi, gồm cả key kế thừa.
> - `switch` so bằng `===` và chạy tiếp xuống case sau nếu thiếu `break`.

## Mục lục

- [1. Nhóm toán tử](#1-nhóm-toán-tử)
- [2. Tăng giảm tiền tố và hậu tố](#2-tăng-giảm-tiền-tố-và-hậu-tố)
- [3. Toán tử logic](#3-toán-tử-logic)
- [4. Optional chaining và nullish](#4-optional-chaining-và-nullish)
- [5. Câu lệnh rẽ nhánh](#5-câu-lệnh-rẽ-nhánh)
- [6. Vòng lặp](#6-vòng-lặp)
- [7. Strict mode](#7-strict-mode)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Nhóm toán tử

| Nhóm | Toán tử |
|---|---|
| Số học | `+` `-` `*` `/` `%` `**` `++` `--` |
| Gán | `=` `+=` `-=` `*=` `/=` `%=` `**=` `<<=` `&=` `&&=` `\|\|=` `??=` |
| So sánh | `==` `===` `!=` `!==` `<` `>` `<=` `>=` |
| Logic | `&&` `\|\|` `!` `??` |
| Bit | `&` `\|` `^` `~` `<<` `>>` `>>>` |
| Khác | `typeof` `instanceof` `in` `delete` `void` `,` `?:` `...` |

```js
console.log(2 ** 3 ** 2); // 512
console.log(-7 % 3); // -1
console.log(7 / 0); // Infinity
console.log((-8) ** 2); // 64
```

- `**` kết hợp từ phải sang trái. `-8 ** 2` là lỗi cú pháp, phải thêm ngoặc.
- `%` là **remainder**: dấu theo số bị chia. Cần modulo dương thì `((a % n) + n) % n`.

`x += y` tương đương `x = x + y`, khác ở chỗ `x` chỉ được tính một lần. Ba toán tử gán logic (ES2021) **chỉ gán khi cần**:

```js
const o = { a: 0, b: null, c: 1 };
o.a ||= 10;   // gán vì a falsy
o.b ??= 20;   // gán vì b nullish
o.c &&= 30;   // gán vì c truthy
console.log(o); // { a: 10, b: 20, c: 30 }
```

Toán tử bit đổi toán hạng về số nguyên **32-bit**:

```js
console.log(5 & 3); // 1
console.log(5 | 3); // 7
console.log(1 << 31); // -2147483648
console.log(-1 >>> 0); // 4294967295
console.log(2 ** 32 + 5 | 0); // 5
```

Vì cắt còn 32-bit, đừng dùng `| 0` để làm tròn số lớn (ví dụ timestamp); dùng `Math.trunc`.

## 2. Tăng giảm tiền tố và hậu tố

- `++a` tăng trước, biểu thức nhận giá trị **mới**.
- `a++` biểu thức nhận giá trị **cũ**, rồi mới tăng. `--` tương tự.

```js
let a = 5;
console.log(a++); // 5
console.log(a); // 6
console.log(++a); // 7
console.log(++a + a++); // 16
console.log(a); // 9

let b = 8;
console.log(++b + ++b); // 19
```

Dòng `++a + a++` với `a = 7`: vế trái tăng thành 8 và trả 8, vế phải trả 8 rồi tăng thành 9. JavaScript tính toán hạng **trái sang phải** nên kết quả xác định, nhưng code như vậy khó đọc, nên tránh.

## 3. Toán tử logic

| Biểu thức | Trả về |
|---|---|
| `a \|\| b` | `a` nếu truthy, ngược lại `b` |
| `a && b` | `a` nếu falsy, ngược lại `b` |
| `a ?? b` | `b` chỉ khi `a` là `null`/`undefined` |

Với chuỗi dài: `||` trả phần tử **truthy đầu tiên** hoặc phần tử cuối; `&&` trả phần tử **falsy đầu tiên** hoặc phần tử cuối.

```js
console.log(0 || '' || 'x' || 'y'); // x
console.log(1 && 'a' && 0 && 'b'); // 0
console.log(0 || null); // null

let called = false;
true || (called = true);
console.log(called); // false
```

`??` không được trộn trực tiếp với `||`/`&&`: `a || b ?? c` là `SyntaxError`, phải viết `(a || b) ?? c`.

## 4. Optional chaining và nullish

```js
const user = { profile: null, tags: ['a'] };
console.log(user.profile?.name); // undefined
console.log(user.greet?.()); // undefined
console.log(user.tags?.[0]); // a
console.log(user.profile?.name ?? 'khách'); // khách
```

Chú ý:

- `?.` chỉ bảo vệ giá trị **ngay trước nó** khỏi nullish. `a?.b.c` vẫn lỗi nếu `a.b` là `undefined`.
- Biến chưa khai báo vẫn ném `ReferenceError`.
- `a?.b = 1` là lỗi cú pháp.
- Lạm dụng `?.` che mất bug: dữ liệu bắt buộc phải có thì để nó lỗi.

## 5. Câu lệnh rẽ nhánh

```js
function kind(x) {
  switch (x) {
    case 0:
      return 'không';
    case 1:
    case 2:
      return 'ít';
    default:
      return 'nhiều';
  }
}
console.log(kind(2)); // ít
console.log(kind('1')); // nhiều
```

`switch` dùng `===`, nên `'1'` không khớp `1`. `case` không tạo scope riêng; khai báo `let` trong case thì bọc bằng `{ }`.

Khi ánh xạ giá trị sang giá trị, object hoặc `Map` gọn hơn:

```js
const LABELS = new Map([['paid', 'Đã trả'], ['new', 'Mới']]);
console.log(LABELS.get('paid') ?? 'Không rõ'); // Đã trả
```

## 6. Vòng lặp

| Vòng lặp | Dùng cho | `break` | `await` chờ tuần tự |
|---|---|---|---|
| `for (;;)` | Cần index, bước nhảy | Có | Có |
| `while` | Chưa biết số lần | Có | Có |
| `do...while` | Chạy ít nhất một lần | Có | Có |
| `for...of` | Giá trị của iterable (array, string, Map, Set) | Có | Có |
| `for...in` | Key chuỗi enumerable của object, **kể cả kế thừa** | Có | Có |
| `arr.forEach` | Side effect trên mảng | **Không** | **Không** |

```js
const info = { name: 'An', age: 18 };
for (const key in info) console.log(key, info[key]);
// in ra: name An | age 18
for (const [k, v] of Object.entries(info)) console.log(`${k}=${v}`);
// in ra: name=An | age=18
for (const ch of 'hi') console.log(ch);
// in ra: h | i
```

`for...of` trên object thường sẽ ném `TypeError` vì object không iterable; dùng `Object.keys/values/entries`.

❌ `for...in` trên mảng:

```js
Array.prototype.extra = 'x';      // chỉ để minh họa, đừng làm
const keys = [];
for (const i in [10, 20]) keys.push(i);
console.log(keys); // [ '0', '1', 'extra' ]
delete Array.prototype.extra;
```

Index là **chuỗi** và lẫn cả thuộc tính kế thừa. ✅ Dùng `for...of` hoặc `entries()`.

`break` và `continue` nhận **label** để điều khiển vòng ngoài:

```js
const found = [];
outer: for (const i of [1, 2, 3]) {
  for (const j of [1, 2, 3]) {
    if (j > i) continue outer;
    if (i === 3) break outer;
    found.push(`${i}${j}`);
  }
}
console.log(found); // [ '11', '21', '22' ]
```

## 7. Strict mode

Bật bằng `'use strict'` ở đầu file hoặc hàm. **ES module và thân class luôn strict**.

| Trường hợp | Sloppy mode | Strict mode |
|---|---|---|
| Gán biến chưa khai báo | Tạo biến global | `ReferenceError` |
| Ghi vào thuộc tính read-only | Im lặng bỏ qua | `TypeError` |
| `this` khi gọi hàm thường | `globalThis` | `undefined` |
| Tên tham số trùng | Cho phép | `SyntaxError` |
| `with` | Cho phép | `SyntaxError` |

```js
'use strict';
try {
  oops = 1;
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
```

## 8. Câu hỏi phỏng vấn

> [!question]- `||` khác `??` ở đâu?
> `||` thay khi vế trái falsy (kể cả `0`, `''`, `false`). `??` chỉ thay khi `null`/`undefined`.

> [!question]- `for...in` khác `for...of`?
> `for...in` liệt kê key (chuỗi), gồm cả prototype chain. `for...of` gọi iterator protocol và nhận giá trị.

> [!question]- Vì sao `forEach` không dừng được?
> Nó gọi callback cho mọi phần tử, không xem giá trị trả về. Cần dừng sớm thì dùng `for...of`, `some`, `every` hoặc `find`.

## Tham khảo

- [MDN: Expressions and operators](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators)
- [MDN: Loops and iteration](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Loops_and_iteration)
- [MDN: Strict mode](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Strict_mode)

---

- Trước đó: [Coercion và equality](02-coercion-equality.md)
- Tiếp theo: [Biến, scope và hoisting](04-scope-hoisting.md)
