---
title: "Destructuring, spread và rest"
status: done
---

# Destructuring, spread và rest

> [!summary] Tóm tắt
> - **Destructuring** lấy giá trị từ object theo **key** (qua `[[Get]]`) hoặc từ iterable theo **thứ tự** (qua **iterator protocol**).
> - `...` ở vế **nhận** là **rest** (gom lại); ở vế **cho** là **spread** (trải ra). Cùng một cú pháp, hai ngữ nghĩa.
> - Default chỉ áp dụng khi giá trị là `undefined`, và chỉ được tính khi cần.
> - Spread và rest của object tạo **bản sao nông** (shallow copy) bằng cách định nghĩa property, không gọi setter.

## Mục lục

- [1. Destructuring object](#1-destructuring-object)
- [2. Destructuring array](#2-destructuring-array)
- [3. Cơ chế bên dưới](#3-cơ-chế-bên-dưới)
- [4. Rest](#4-rest)
- [5. Spread và shallow copy](#5-spread-và-shallow-copy)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Destructuring object

```js
const user = { name: 'John', age: 36 };
const { name, age: userAge, role = 'user' } = user;
console.log(name, userAge, role); // John 36 user
```

Cú pháp `age: userAge` nghĩa là **lấy property `age`, gán vào biến `userAge`**. Tên bên trái dấu `:` là key, không phải biến. Đây là chỗ hay nhầm nhất.

Default xuất hiện khi giá trị là `undefined`, không phải khi là `null` hay falsy:

```js
const { a = 1, b = 2 } = { a: null, b: undefined };
console.log(a, b); // null 2
```

Lồng nhau và key được tính lúc chạy:

```js
const res = { data: { items: [{ id: 7 }] } };
const { data: { items: [first] } } = res;
console.log(first.id); // 7

const field = 'id';
const { [field]: value } = first;
console.log(value); // 7
```

Gán vào biến đã khai báo từ trước phải bọc trong ngoặc, nếu không `{` ở đầu câu được hiểu là block:

```js
let x, y;
({ x, y } = { x: 1, y: 2 });
console.log(x + y); // 3
```

## 2. Destructuring array

Destructuring mảng không đọc theo index. Nó gọi `[Symbol.iterator]()` và gọi `next()` từng lần, nên hoạt động với mọi iterable: string, `Map`, `Set`, generator.

```js
const [value, sum, third = 0] = [1, (a, b) => a + b, undefined];
console.log(value, sum(2, 3), third); // 1 5 0

const [c1, c2] = 'hi';
console.log(c1, c2); // h i
```

Hoán đổi và trả về nhiều giá trị:

```js
let p = 1, q = 2;
[p, q] = [q, p];
console.log(p, q); // 2 1

const minMax = (a) => [Math.min(...a), Math.max(...a)];
const [lo, hi] = minMax([3, 1, 9]);
console.log(lo, hi); // 1 9
```

Hàm trả về mảng dùng để trả nhiều giá trị có tên, nhưng nó không có kiểu rõ ràng ở vị trí gọi. Nếu có hơn ba giá trị, trả về object sẽ dễ đọc hơn.

## 3. Cơ chế bên dưới

Hiểu cơ chế giúp đoán đúng các trường hợp hiếm.

**Destructuring object** tương đương với truy cập property lần lượt, từ trái sang phải:

```js
const obj = { a: 1 };
const f = () => 'mặc định';
const { a, b = f() } = obj;
// tương đương:
const a2 = obj.a;
const b2 = obj.b !== undefined ? obj.b : f();
```

Hai hệ quả:

- Getter được gọi đúng một lần, theo thứ tự xuất hiện.
- `f()` chỉ chạy khi `obj.b` là `undefined`. Default không được tính trước.

**Destructuring mảng** gọi iterator. Nếu vòng lặp bị dừng sớm (phần tử còn lại không được lấy), engine gọi `return()` của iterator để dọn dẹp:

```js
function* gen() {
  try {
    yield 1;
    yield 2;
  } finally {
    console.log('dọn dẹp');
  }
}
const [first] = gen();
console.log(first); // dọn dẹp, rồi 1
```

Generator đang dừng ở `yield 1` vẫn còn ở trạng thái chờ. Khi destructuring lấy đủ một phần tử và đóng iterator, `finally` được chạy. Đây là lý do cùng một cú pháp có thể gây side effect khi áp dụng lên iterable có tài nguyên.

## 4. Rest

Rest gom phần còn lại vào một mảng hoặc object mới. Nó phải đứng **cuối** pattern:

```js
const [head, ...tail] = [1, 2, 3];
console.log(head, tail); // 1 [ 2, 3 ]

const pick = ({ a, b, ...others }) => others;
console.log(pick({ a: 1, b: 2, c: 3, d: 4 })); // { c: 3, d: 4 }
```

Rest của object chỉ lấy **own enumerable property** không nằm trong danh sách đã loại. Mẫu thường gặp: bỏ một trường nhạy cảm mà không sửa object gốc:

```js
const account = { id: 1, password: 'x' };
const { password, ...safe } = account;
console.log(safe); // { id: 1 }
console.log(account.password); // x, gốc không đổi
```

`password` là biến không dùng đến. Linter thường cảnh báo, nhưng đây là cách đúng.

## 5. Spread và shallow copy

Spread trong array literal và lời gọi hàm yêu cầu **iterable**. Spread trong object literal chấp nhận mọi giá trị và bỏ qua `null`, `undefined`:

```js
console.log([0, ...[1, 2], 3]); // [ 0, 1, 2, 3 ]
console.log(Math.max(...[4, 9, 2])); // 9
console.log([...new Set([1, 1, 2])]); // [ 1, 2 ]
console.log({ ...null, ...undefined, ...'ab' }); // { '0': 'a', '1': 'b' }
```

Thứ tự quyết định property nào thắng:

```js
const defaults = { theme: 'light', size: 'm' };
const opts = { size: 'l' };
console.log({ ...defaults, ...opts }); // { theme: 'light', size: 'l' }
console.log({ ...opts, ...defaults }); // { size: 'm', theme: 'light' }
```

Spread object **định nghĩa** property trên object mới (`CreateDataProperty`), không gọi `set`. Điều này khác `Object.assign`, vốn gọi `[[Set]]` và chạy setter của đích:

```js
const src = { a: 1 };
const target = { set a(v) { console.log('setter', v); } };
Object.assign(target, src);       // in ra: setter 1
const copy = { set a(v) {}, ...src }; // không in gì: spread định nghĩa lại property
```

Shallow copy có nghĩa là chỉ sao chép cấp đầu. Object lồng bên trong vẫn được chia sẻ:

```js
const user = { name: 'John', tags: ['admin'] };
const cloned = { ...user };
console.log(cloned === user, cloned.tags === user.tags); // false true

cloned.tags.push('dev');
console.log(user.tags); // [ 'admin', 'dev' ]: sửa cả bản gốc
```

Spread object chỉ lấy own enumerable property, nên prototype bị mất:

```js
class P { hi() { return 'hi'; } }
console.log(typeof { ...new P() }.hi); // undefined
```

**Chi phí khi lặp:** `[...acc, x]` trong `reduce` tạo mảng mới ở mỗi vòng, nên tổng việc sao chép là O(n²). Với n lớn, dùng `push` trên một mảng duy nhất:

```js
const bad = Array.from({ length: 20_000 }).reduce((acc, x) => [...acc, x], []); // chậm
const good = Array.from({ length: 20_000 }).map((_, i) => i);                // O(n)
```

## 6. Lỗi thường gặp

```js
try {
  const { a } = null;
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
const { a: safeA } = null ?? {};
console.log(safeA); // undefined
```

Destructuring từ `null` hoặc `undefined` ném `TypeError`, vì không có property để đọc. Dùng `?? {}` ở vế phải nếu giá trị có thể thiếu.

`undefined` được tính là "không có giá trị" nên default áp dụng. Nhưng spread **không** dùng default:

```js
console.log({ ...{ size: 'm' }, ...{ size: undefined } }); // { size: undefined }
```

Spread ghi đè bằng `undefined` và không quay lại default. Nếu cần, lọc `undefined` trước hoặc gộp có điều kiện.

`f(...hugeArray)` đưa từng phần tử làm đối số. Mảng có hàng trăm nghìn phần tử có thể vượt giới hạn đối số của engine và ném `RangeError`. Với mảng lớn, truyền mảng nguyên và xử lý bên trong hàm.

## 7. Câu hỏi phỏng vấn

> [!question]- Rest và spread khác nhau thế nào?
> Cùng cú pháp `...`. Rest nằm ở vế nhận (tham số, pattern) và gom các giá trị thành một mảng hoặc object. Spread nằm ở vế cho (lời gọi, literal) và trải một iterable hoặc object ra.

> [!question]- Spread có deep copy không?
> Không. Nó chỉ sao chép cấp đầu. Với object có cấu trúc lồng, dùng `structuredClone` (không sao chép hàm, không giữ prototype).

> [!question]- Vì sao `const [a, b] = { a: 1 }` ném lỗi?
> Destructuring mảng cần iterable, mà object thường không có `[Symbol.iterator]`. Lỗi xảy ra khi engine gọi `GetIterator`.

## Tham khảo

- [MDN: Destructuring assignment](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring)
- [MDN: Spread syntax](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax)
- [MDN: Object.assign vs spread](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/assign)

---

- Trước đó: [Array](10-arrays.md)
- Tiếp theo: [Map, Set, WeakMap](12-collections.md)
