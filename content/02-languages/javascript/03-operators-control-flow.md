---
title: "Toán tử và luồng điều khiển"
status: done
---

# Toán tử và luồng điều khiển

> [!summary] Tóm tắt
> - `&&`, `||`, `??` **short-circuit**: chỉ tính vế thứ hai khi cần, và trả về **một trong hai toán hạng**, không nhất thiết là boolean.
> - `?.` dừng và trả `undefined` khi gặp `null` hoặc `undefined` ngay trước nó. Không che được lỗi ở các tầng phía sau.
> - Toán tử gán kép như `x += y` chỉ tính tham chiếu `x` một lần. Các toán tử gán logic (`||=`, `&&=`, `??=`) chỉ ghi khi cần.
> - `for...of` duyệt **giá trị** của iterable; `for...in` duyệt **key** kiểu chuỗi, gồm cả key inheritance qua prototype chain.
> - `switch` so bằng `===` và chạy tiếp xuống các case sau nếu thiếu `break`.

## Mục lục

- [1. Nhóm toán tử](#1-nhóm-toán-tử)
- [2. Tăng giảm tiền tố và hậu tố](#2-tăng-giảm-tiền-tố-và-hậu-tố)
- [3. Toán tử logic và short-circuit](#3-toán-tử-logic-và-short-circuit)
- [4. Optional chaining và nullish](#4-optional-chaining-và-nullish)
- [5. Câu lệnh rẽ nhánh](#5-câu-lệnh-rẽ-nhánh)
- [6. Vòng lặp](#6-vòng-lặp)
- [7. Strict mode](#7-strict-mode)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Nhóm toán tử

| Nhóm | Toán tử |
|---|---|
| Số học | `+` `-` `*` `/` `%` `**` |
| Tăng giảm | `++` `--` |
| Gán | `=` `+=` `-=` `*=` `/=` `%=` `**=` `<<=` `&=` `&&=` `\|\|=` `??=` |
| So sánh | `==` `===` `!=` `!==` `<` `>` `<=` `>=` |
| Logic | `&&` `\|\|` `!` `??` |
| Bit | `&` `\|` `^` `~` `<<` `>>` `>>>` |
| Khác | `typeof` `instanceof` `in` `delete` `void` `,` `?:` `...` |

Phần lớn toán tử nhị phân có độ ưu tiên và tính kết hợp cố định. Hai điểm hay gây nhầm:

```js
console.log(2 ** 3 ** 2); // 512
console.log(-7 % 3); // -1
console.log(7 / 0); // Infinity
console.log((-8) ** 2); // 64
```

- `**` kết hợp từ phải sang trái: `2 ** 3 ** 2` là `2 ** (3 ** 2)` = `2 ** 9` = 512. Đặc tả cũng cấm viết `-8 ** 2` không có ngoặc, vì nó mơ hồ giữa `-(8 ** 2)` và `(-8) ** 2`; ví dụ này là `SyntaxError`.
- `%` là phép lấy dư (remainder), không phải modulo toán học. Dấu của kết quả theo số bị chia: `-7 % 3` là `-1`. Khi cần modulo dương, viết `((a % n) + n) % n`.

Toán tử gán kép `x op= y` có ngữ nghĩa khác `x = x op y` ở một điểm: tham chiếu bên trái chỉ được tính một lần. Điều này quan trọng khi vế trái có lời gọi hàm:

```js
let calls = 0;
const arr = [1];
const idx = () => { calls++; return 0; };
arr[idx()] += 1;
console.log(calls, arr); // 1 [ 2 ]
```

Đặc tả tính `idx()` một lần để lấy tham chiếu `arr[0]`, rồi đọc, cộng, ghi vào đúng tham chiếu đó. Nếu viết `arr[idx()] = arr[idx()] + 1`, hàm sẽ chạy hai lần.

Ba toán tử gán logic (ES2021) không luôn ghi. Chúng chỉ gán khi điều kiện thỏa:

```js
const o = { a: 0, b: null, c: 1 };
o.a ||= 10; // ghi vì a là falsy
o.b ??= 20; // ghi vì b là nullish
o.c &&= 30; // ghi vì c là truthy
console.log(o); // { a: 10, b: 20, c: 30 }
```

Khác biệt với `o.a = o.a || 10`: `o.a ||= 10` chỉ gọi setter khi `o.a` là falsy, còn `o.a = o.a || 10` luôn gọi setter, kể cả khi không đổi giá trị.

Toán tử bit đổi toán hạng sang số nguyên 32-bit có dấu bằng `ToInt32`, rồi thực hiện phép toán trên 32 bit đó:

```js
console.log(5 & 3); // 1
console.log(5 | 3); // 7
console.log(1 << 31); // -2147483648
console.log(-1 >>> 0); // 4294967295
console.log(2 ** 32 + 5 | 0); // 5
```

Dòng cuối: `2 ** 32 + 5` cắt lấy 32 bit thấp, còn `5`. Vì cắt như vậy, đừng dùng `| 0` để làm tròn số lớn như timestamp, vì giá trị vượt 2^31 sẽ bị đổi dấu. Dùng `Math.trunc`.

## 2. Tăng giảm tiền tố và hậu tố

`++a` tăng `a` trước, rồi biểu thức nhận giá trị mới. `a++` lấy giá trị cũ làm kết quả biểu thức, rồi mới tăng. `--` tương tự.

```js
let a = 5;
console.log(a++); // 5
console.log(a); // 6
console.log(++a); // 7
console.log(++a + a++); // 16
console.log(a); // 9
```

Trace từng dòng với `a = 7` trước dòng `++a + a++`:

1. `++a`: `a` thành 8, biểu thức nhận 8.
2. `a++`: biểu thức nhận giá trị cũ là 8, rồi `a` thành 9.
3. Cộng: `8 + 8 = 16`. Sau đó `a` là 9.

JavaScript tính các toán hạng từ trái sang phải, nên kết quả xác định. Vẫn nên tránh viết như vậy, vì người đọc phải trace như trên mới hiểu.

```js
let b = 8;
console.log(++b + ++b); // 19
```

`++b` thứ nhất làm `b` thành 9 và nhận 9. `++b` thứ hai làm `b` thành 10 và nhận 10. Tổng 19.

## 3. Toán tử logic và short-circuit

| Biểu thức | Trả về |
|---|---|
| `a \|\| b` | `a` nếu `a` truthy; ngược lại `b` |
| `a && b` | `a` nếu `a` falsy; ngược lại `b` |
| `a ?? b` | `b` chỉ khi `a` là `null` hoặc `undefined` |

Cả ba đều đánh giá vế trái trước. Vế phải chỉ được tính khi vế trái không quyết định được kết quả. Đây là short-circuit:

```js
let called = false;
true || (called = true);
console.log(called); // false

console.log(0 || '' || 'x' || 'y'); // x
console.log(1 && 'a' && 0 && 'b'); // 0
console.log(0 || null); // null
```

Trace `0 || '' || 'x' || 'y'`: phép `||` đọc từ trái, `0` là falsy nên trả vế phải, tức `''`. `''` cũng falsy, nên trả `'x'`. `'x'` truthy, nên dừng và trả `'x'`. Vế `'y'` không bao giờ được tính.

Trace `1 && 'a' && 0 && 'b'`: `1` truthy, trả `'a'`; `'a'` truthy, trả `0`; `0` falsy, dừng và trả `0`. Kết quả là số `0`, không phải `false`.

Với chuỗi nhiều vế, `||` trả vế truthy đầu tiên hoặc vế cuối nếu không có. `&&` trả vế falsy đầu tiên hoặc vế cuối nếu tất cả truthy.

`??` không được trộn trực tiếp với `||` hoặc `&&` mà không có ngoặc. `a || b ?? c` là `SyntaxError`, vì đặc tả không định nghĩa thứ tự ưu tiên giữa chúng, và thứ tự sai dễ gây bug. Viết `(a || b) ?? c` hoặc `a ?? (b || c)` tùy ý muốn.

## 4. Optional chaining và nullish

```js
const user = { profile: null, tags: ['a'] };
console.log(user.profile?.name); // undefined
console.log(user.greet?.()); // undefined
console.log(user.tags?.[0]); // a
console.log(user.profile?.name ?? 'khách'); // khách
```

Với `user.profile?.name`: vì `user.profile` là `null`, engine dừng toàn bộ chuỗi truy cập và trả `undefined`. Không có lỗi `TypeError` vì phần `.name` không bao giờ được đọc. Với `user.greet?.()`, `?.` kiểm tra trước khi gọi, nên thiếu hàm cũng không lỗi.

Có ba điều cần nhớ:

- `?.` chỉ bảo vệ tại đúng vị trí nó đứng. Trong `a?.b.c`, nếu `a` là object và `a.b` là `undefined`, thì `.c` vẫn ném `TypeError`. Phải viết `a?.b?.c`.
- Biến chưa khai báo vẫn ném `ReferenceError`. `?.` chỉ kiểm tra giá trị `null` và `undefined`, không kiểm tra sự tồn tại của binding.
- `a?.b = 1` là `SyntaxError`. Optional chaining không dùng được ở vế trái của phép gán.

Lạm dụng `?.` có thể che lỗi thật. Dữ liệu bắt buộc phải có thì nên để nó ném lỗi ngay tại chỗ thiếu, thay vì lan sang `undefined` và hiện bug ở một màn hình khác.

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

`switch` đánh giá biểu thức một lần, rồi so với từng `case` bằng `===` theo thứ tự xuất hiện. Vì dùng `===`, chuỗi `'1'` không khớp với `case 1`. Nếu khớp, engine chạy từ đó trở đi, kể cả các `case` sau, cho tới khi gặp `break` hoặc `return`. Đó là lý do `case 1:` không có lệnh nào và rơi xuống `case 2:`.

`case` không tạo scope riêng. Khai báo `let` hoặc `const` trong một `case` thì cả `switch` cùng thấy binding đó, và truy cập từ `case` khác sẽ ở trong TDZ. Bọc từng `case` có khai báo bằng `{ }`:

```js
function label(type) {
  switch (type) {
    case 'a': {
      const text = 'chữ a';
      return text;
    }
    case 'b': {
      const text = 'chữ b';
      return text;
    }
    default:
      return 'khác';
  }
}
console.log(label('a')); // chữ a
console.log(label('x')); // khác
```

Khi việc là ánh xạ giá trị sang giá trị, dùng `Map` hoặc object tra cứu gọn hơn `switch` dài:

```js
const LABELS = new Map([['paid', 'Đã trả'], ['new', 'Mới']]);
console.log(LABELS.get('paid') ?? 'Không rõ'); // Đã trả
```

`Map.get` trả `undefined` khi key không có, nên `??` cung cấp giá trị mặc định. Dùng `??` thay cho `||` vì nếu một key được ánh xạ tới chuỗi rỗng `''`, `||` sẽ thay nó bằng mặc định, còn `??` thì giữ nguyên.

## 6. Vòng lặp

| Vòng lặp | Dùng cho | `break` | `await` tuần tự |
|---|---|---|---|
| `for (;;)` | Cần index hoặc bước nhảy | Có | Có |
| `while` | Chưa biết trước số lần | Có | Có |
| `do...while` | Chạy ít nhất một lần | Có | Có |
| `for...of` | Giá trị của iterable (array, string, Map, Set) | Có | Có |
| `for...in` | Key kiểu chuỗi, enumerable, **kể cả inheritance** | Có | Có |
| `arr.forEach` | Side effect trên từng phần tử | **Không** | **Không** |

`for...of` gọi `iterator` lấy từ `Symbol.iterator` và nhận giá trị mỗi vòng. `for...in` lấy danh sách key kiểu chuỗi, bao gồm cả key inheritance, theo thứ tự đặc tả (xem [Object](08-objects.md#3-thứ-tự-key)).

```js
const info = { name: 'An', age: 18 };
for (const key in info) console.log(key, info[key]);
// in ra: name An | age 18
for (const [k, v] of Object.entries(info)) console.log(`${k}=${v}`);
// in ra: name=An | age=18
for (const ch of 'hi') console.log(ch);
// in ra: h | i
```

`for...of` trên một object thường ném `TypeError` vì object không có `Symbol.iterator`. Khi cần duyệt object, dùng `Object.keys`, `Object.values` hoặc `Object.entries` rồi `for...of` trên mảng đó.

`for...in` trên mảng là bẫy kinh điển. Key là chuỗi (`'0'`, `'1'`), và nếu có thuộc tính enumerable trên prototype thì nó cũng xuất hiện:

```js
Array.prototype.extra = 'x'; // chỉ để minh họa, đừng làm
const keys = [];
for (const i in [10, 20]) keys.push(i);
console.log(keys); // [ '0', '1', 'extra' ]
delete Array.prototype.extra;
```

`for...in` đi lên prototype chain. Dùng `for...of` hoặc `entries()` để tránh cả hai vấn đề: key là số và không lẫn key inheritance.

`break` và `continue` nhận label để điều khiển vòng ngoài:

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

Trace: `i = 1` chỉ ghi `'11'`, vì `j = 2` lớn hơn `i` nên `continue outer` bỏ qua phần còn lại và chuyển sang `i = 2`. `i = 2` ghi `'21'` và `'22'`, rồi `j = 3` vượt `i` và chuyển sang `i = 3`. `i = 3` gặp `break outer` ở `j = 1` và thoát toàn bộ vòng ngoài.

`forEach` không dừng được bằng `break`, vì nó là một hàm gọi callback cho mọi phần tử. Muốn dừng sớm, dùng `for...of` với `break`, hoặc `some`, `every`, `find`.

## 7. Strict mode

Bật bằng `'use strict'` ở đầu file hoặc hàm. **ES module và thân class luôn chạy strict mode**, nên code viết trong module đã có các hành vi dưới đây.

| Trường hợp | Sloppy mode | Strict mode |
|---|---|---|
| Gán biến chưa khai báo | Tạo thuộc tính trên global | `ReferenceError` |
| Ghi vào thuộc tính read-only | Im lặng bỏ qua | `TypeError` |
| Giá trị `this` khi gọi hàm thường không có receiver | `globalThis` | `undefined` |
| Tên tham số trùng nhau | Cho phép | `SyntaxError` |
| Câu lệnh `with` | Cho phép | `SyntaxError` |

Ví dụ gán biến chưa khai báo:

```js
'use strict';
try {
  oops = 1;
} catch (e) {
  console.log(e.constructor.name); // ReferenceError
}
```

Ở sloppy mode, cùng dòng `oops = 1` sẽ tạo một thuộc tính trên global object. Lỗi này khó thấy vì chương trình vẫn chạy. Strict mode chuyển nó thành lỗi ngay lập tức. Đây là lý do mọi dự án hiện đại đều nên chạy ở strict mode.

## 8. Câu hỏi phỏng vấn

> [!question]- `||` khác `??` ở đâu?
> `||` thay thế khi vế trái là bất kỳ falsy nào, kể cả `0`, `''`, `false`. `??` chỉ thay thế khi vế trái là `null` hoặc `undefined`.

> [!question]- `for...in` khác `for...of` thế nào?
> `for...in` liệt kê key kiểu chuỗi, gồm cả key inheritance qua prototype chain. `for...of` gọi iterator protocol và nhận giá trị.

> [!question]- Vì sao `forEach` không dừng sớm được?
> `forEach` gọi callback cho mọi phần tử và bỏ qua giá trị trả về. Muốn dừng, dùng `for...of`, `some`, `every` hoặc `find`.

> [!question]- Đoán output
> ```js
> let x = 1;
> x += x++ + ++x;
> console.log(x);
> ```
> **5.** Đặc tả đọc giá trị cũ của `x` (là 1) trước khi tính vế phải. Vế phải: `x++` trả 1 và làm `x` thành 2; `++x` làm `x` thành 3 và trả 3; tổng là 4. Kết quả gán là `1 + 4 = 5`, ghi đè giá trị 3 hiện tại của `x`. Đã kiểm bằng node.

## Tham khảo

- [MDN: Expressions and operators](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators)
- [MDN: Loops and iteration](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Loops_and_iteration)
- [MDN: Strict mode](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Strict_mode)

---

- Trước đó: [Coercion và equality](02-coercion-equality.md)
- Tiếp theo: [Biến, scope và hoisting](04-scope-hoisting.md)
