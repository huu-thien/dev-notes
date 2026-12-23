---
title: "Destructuring, spread và rest"
status: done
---

# Destructuring, spread và rest

> [!summary] Tóm tắt 30 giây
> - **Destructuring** lấy phần tử từ object (theo **key**) hoặc từ iterable (theo **thứ tự**).
> - `...` bên **nhận** là **rest** (gom lại); bên **cho** là **spread** (trải ra).
> - Default chỉ áp dụng khi giá trị là `undefined`.
> - Spread object/array chỉ **shallow copy**.

## Mục lục

- [1. Destructuring object](#1-destructuring-object)
- [2. Destructuring array](#2-destructuring-array)
- [3. Trong tham số hàm](#3-trong-tham-số-hàm)
- [4. Rest](#4-rest)
- [5. Spread](#5-spread)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Destructuring object

```js
const user = { name: 'John', age: 36, email: 'john@example.com' };
const { name, age: userAge, role = 'user' } = user;
console.log(name, userAge, role); // John 36 user
```

- Tên phải trùng **key**; muốn đổi tên dùng `key: tênMới`.
- `= giáTrị` là mặc định khi `undefined`.

```js
const { a = 1, b = 2 } = { a: null, b: undefined };
console.log(a, b); // null 2
```

Lồng nhau và key động:

```js
const res = { data: { items: [{ id: 7 }] } };
const { data: { items: [first] } } = res;
console.log(first.id); // 7

const field = 'id';
const { [field]: value } = first;
console.log(value); // 7
```

Gán vào biến đã khai báo phải bọc ngoặc, nếu không `{` bị hiểu là block:

```js
let x, y;
({ x, y } = { x: 1, y: 2 });
console.log(x + y); // 3
```

## 2. Destructuring array

Dùng **iterator protocol**, nên áp dụng được cho string, `Map`, `Set`, generator.

```js
const list = [1, (a, b) => a + b, 3];
const [value, sum, third = 0] = list;
console.log(value, sum(2, 3), third); // 1 5 3

const [, second] = [10, 20];
console.log(second); // 20

const [c1, c2] = 'hi';
console.log(c1, c2); // h i
```

Hoán đổi và trả nhiều giá trị:

```js
let p = 1, q = 2;
[p, q] = [q, p];
console.log(p, q); // 2 1

const minMax = (a) => [Math.min(...a), Math.max(...a)];
const [lo, hi] = minMax([3, 1, 9]);
console.log(lo, hi); // 1 9
```

## 3. Trong tham số hàm

```js
function connect({ host = 'localhost', port = 5432 } = {}) {
  return `${host}:${port}`;
}
console.log(connect()); // localhost:5432
console.log(connect({ port: 1 })); // localhost:1

Object.entries({ a: 1 }).forEach(([k, v]) => console.log(k, v)); // a 1
```

## 4. Rest

Gom phần còn lại; phải đứng **cuối**.

```js
const [head, ...tail] = [1, 2, 3];
console.log(head, tail); // 1 [ 2, 3 ]

const pick = ({ a, b, ...others }) => others;
console.log(pick({ a: 1, b: 2, c: 3, d: 4, e: 5 })); // { c: 3, d: 4, e: 5 }

const handle = (a, b, ...c) => c;
console.log(handle(1, 2, 3, 4, 5, 6)); // [ 3, 4, 5, 6 ]
```

Mẹo bỏ một thuộc tính mà không sửa gốc:

```js
const account = { id: 1, password: 'x' };
const { password, ...safe } = account;
console.log(safe); // { id: 1 }
```

## 5. Spread

| Vị trí | Yêu cầu | Ví dụ |
|---|---|---|
| Trong `[...]` và lời gọi hàm | **Iterable** | `[...set]`, `f(...args)` |
| Trong `{...}` | Object bất kỳ (kể cả `null`) | `{ ...a, ...b }` |

```js
console.log([0, ...[1, 2], 3]); // [ 0, 1, 2, 3 ]
console.log(Math.max(...[4, 9, 2])); // 9
console.log([...new Set([1, 1, 2])]); // [ 1, 2 ]
console.log({ ...null, ...undefined, ...'ab' }); // { '0': 'a', '1': 'b' }
```

Thứ tự quyết định ai ghi đè:

```js
const defaults = { theme: 'light', size: 'm' };
const opts = { size: 'l' };
console.log({ ...defaults, ...opts }); // { theme: 'light', size: 'l' }
console.log({ ...opts, ...defaults }); // { size: 'm', theme: 'light' }
```

Shallow:

```js
const user = { name: 'John', city: ['San Francisco'] };
const cloned = { ...user };
console.log(cloned === user, cloned.city === user.city); // false true
```

Spread object chỉ chép thuộc tính **own enumerable**, nên mất prototype:

```js
class P { hi() { return 'hi'; } }
console.log(typeof { ...new P() }.hi); // undefined
```

## 6. Lỗi thường gặp

```js
// ❌ destructure từ null/undefined
try {
  const { a } = null;
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
// ✅
const { a } = null ?? {};
console.log(a); // undefined
```

- `undefined` override: `{ ...defaults, ...{ size: undefined } }` cho `size: undefined`, không lấy lại default.

```js
console.log({ ...{ size: 'm' }, ...{ size: undefined } }); // { size: undefined }
```

- `f(...hugeArray)` có thể ném `RangeError` do quá nhiều đối số.

## 7. Câu hỏi phỏng vấn

> [!question]- Rest và spread khác nhau?
> Cùng cú pháp `...`. Rest gom nhiều giá trị thành một mảng/object (vế nhận, tham số). Spread trải một iterable/object thành nhiều phần tử.

> [!question]- Spread có deep copy không?
> Không, chỉ cấp đầu. Dùng `structuredClone` cho deep copy.

> [!question]- Vì sao `const [a, b] = { a: 1 }` lỗi?
> Destructuring mảng cần iterable; object thường không có `Symbol.iterator`.

## Tham khảo

- [MDN: Destructuring](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring)
- [MDN: Spread syntax](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax)

---

- Trước đó: [Array](10-arrays.md)
- Tiếp theo: [Map, Set, WeakMap](12-collections.md)
