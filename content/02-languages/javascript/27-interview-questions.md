---
title: "Câu hỏi phỏng vấn JavaScript"
status: done
---

# Câu hỏi phỏng vấn JavaScript

> [!summary] Tóm tắt 30 giây
> - Trả lời theo khung: **định nghĩa một câu → cơ chế → ví dụ → cạm bẫy**.
> - Bài này gom câu hỏi trọng tâm, bài tập đoán output và bài viết code. Mỗi chủ đề có câu hỏi riêng ở cuối từng bài.
> - Câu hỏi React, Redux, HTTP client: [bài phỏng vấn React](28-interview-react.md).

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Hàm, scope, this](#2-hàm-scope-this)
- [3. Bất đồng bộ](#3-bất-đồng-bộ)
- [4. Đoán output](#4-đoán-output)
- [5. Bài viết code](#5-bài-viết-code)
- [6. Công cụ: ESLint và Prettier](#6-công-cụ-eslint-và-prettier)

## 1. Nền tảng

> [!question]- Phân biệt `null` và `undefined`
> Cả hai biểu thị "không có giá trị", `==` cho `true`, `===` cho `false`. `undefined` là mặc định của ngôn ngữ (biến chưa gán); `null` do người viết gán. `typeof null` là `'object'` (lỗi lịch sử).

> [!question]- `obj = null; obj.prop` báo lỗi gì?
> `TypeError: Cannot read properties of null (reading 'prop')`. Dùng `obj?.prop` nếu `null` là hợp lệ.

> [!question]- Mutable và immutable là gì?
> Mutable sửa được sau khi tạo (object, array). Immutable thì không; "thay đổi" tạo giá trị mới (primitive, object đã `freeze` ở cấp đầu).
> ```js
> const mutable = [1, 2, 3];
> mutable.push(4);
> console.log(mutable); // [ 1, 2, 3, 4 ]
>
> const source = [1, 2, 3];
> const next = [...source, 4];
> console.log(source, next); // [ 1, 2, 3 ] [ 1, 2, 3, 4 ]
> ```

> [!question]- `var`, `let`, `const`?
> Khác scope (function so với block), khai báo lại, gán lại, hành vi trước dòng khai báo (`undefined` so với TDZ). Xem [hoisting](04-scope-hoisting.md).

> [!question]- `==` và `===`?
> `==` ép kiểu, `===` không. Xem [coercion](02-coercion-equality.md).

> [!question]- Prototypal inheritance?
> Object kế thừa từ object qua `[[Prototype]]`. `class` xây trên đó. Xem [prototype](09-prototypes-classes.md).

## 2. Hàm, scope, this

> [!question]- Closure là gì, dùng khi nào?
> Hàm nhớ lexical environment nơi tạo. Dùng cho state riêng, debounce, memoize, factory.

> [!question]- `this` trong arrow và hàm thường?
> Hàm thường: theo cách gọi. Arrow: theo nơi viết.

> [!question]- Cách thêm sự kiện cho element trong HTML?
> Attribute `onclick="..."`, property `el.onclick`, `el.addEventListener`. Cách cuối được khuyến nghị: nhiều handler, tách HTML khỏi JS, gỡ được. Xem [DOM](25-dom-events.md#6-gắn-sự-kiện).

## 3. Bất đồng bộ

> [!question]- Event loop hoạt động thế nào?
> Chạy hết call stack, chạy hết microtask, (browser) render, lấy một task. Xem [event loop](20-event-loop.md).

> [!question]- JavaScript đơn luồng, sao làm được nhiều việc?
> Việc chờ do browser/Node đảm nhận; code của bạn chỉ chạy khi có kết quả.

> [!question]- `Promise.all` và `allSettled`?
> `all` reject ngay khi một cái reject; `allSettled` chờ tất cả và báo trạng thái từng cái.

> [!question]- Debounce khác throttle?
> Debounce chờ im lặng rồi chạy một lần; throttle chạy đều tối đa một lần mỗi khoảng.

## 4. Đoán output

> [!question]- Bài 1: hoisting
> ```js
> var a = 1;
> (function () {
>   console.log(a); // undefined
>   var a = 2;
> })();
> ```
> `var a` bên trong được hoisting và che biến ngoài.

> [!question]- Bài 2: tiền tố, hậu tố
> ```js
> let n = 5;
> console.log(n++); // 5
> console.log(++n); // 7
> console.log(n-- + --n); // 12
> ```
> `n-- + --n`: vế trái trả 7 (n còn 6), vế phải giảm còn 5.

> [!question]- Bài 3: microtask và task
> ```js
> setTimeout(() => console.log('task'));
> queueMicrotask(() => console.log('micro'));
> console.log('sync');
> // in ra: sync | micro | task
> ```

> [!question]- Bài 4: async
> ```js
> async function f() {
>   console.log(1);
>   await null;
>   console.log(3);
> }
> f();
> console.log(2);
> // in ra: 1 | 2 | 3
> ```

> [!question]- Bài 5: reference
> ```js
> const a = { list: [] };
> const b = { ...a };
> b.list.push(1);
> b.x = 2;
> console.log(a.list.length, a.x); // 1 undefined
> ```

> [!question]- Bài 6: this
> ```js
> const obj = {
>   name: 'obj',
>   regular() { return this?.name; },
>   arrow: () => this?.name,
> };
> console.log(obj.regular(), obj.arrow()); // obj undefined
> ```

> [!question]- Bài 7: ép kiểu
> ```js
> console.log(1 + '1' - 1); // 10
> console.log(null + [], [] + 1); // null 1
> console.log(true == '1', null == false); // true false
> ```

> [!question]- Bài 8: vòng lặp và timer
> ```js
> for (var i = 0; i < 3; i++) setTimeout(() => console.log(i), 0);
> // in ra: 3 | 3 | 3
> ```
> Đổi `var` thành `let` cho `0 1 2`.

## 5. Bài viết code

> [!question]- Deep equal
> ```js
> function deepEqual(a, b) {
>   if (Object.is(a, b)) return true;
>   if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
>   if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
>   const keys = Object.keys(a);
>   return keys.length === Object.keys(b).length &&
>     keys.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
> }
> console.log(deepEqual({ x: [1, { y: 2 }] }, { x: [1, { y: 2 }] })); // true
> console.log(deepEqual([1], { 0: 1 })); // false
> ```
> Bản này không xử lý `Map`, `Set`, `Date`, vòng tham chiếu; nói rõ giới hạn khi trả lời.

> [!question]- Flatten không dùng `flat`
> ```js
> const flatten = (arr) => arr.reduce((out, x) => out.concat(Array.isArray(x) ? flatten(x) : x), []);
> console.log(flatten([1, [2, [3, [4]]]])); // [ 1, 2, 3, 4 ]
> ```

> [!question]- Event emitter
> ```js
> class Emitter {
>   #map = new Map();
>   on(name, fn) {
>     this.#map.getOrInsertComputed(name, () => new Set()).add(fn);
>     return () => this.#map.get(name)?.delete(fn);
>   }
>   emit(name, ...args) {
>     for (const fn of [...(this.#map.get(name) ?? [])]) fn(...args);
>   }
> }
> const e = new Emitter();
> const off = e.on('hi', (n) => console.log('chào', n));
> e.emit('hi', 'An'); // chào An
> off();
> e.emit('hi', 'Bình');
> ```

> [!question]- Đếm tần suất từ
> ```js
> const freq = (s) => s.toLowerCase().match(/\p{L}+/gu)?.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map()) ?? new Map();
> console.log(freq('Ăn gì ăn')); // Map(2) { 'ăn' => 2, 'gì' => 1 }
> ```

Các bài khác có sẵn lời giải: `debounce`/`throttle` ([closure](06-closures.md#5-debounce-và-throttle)), `curry` ([hàm](05-functions.md#6-currying-partial-application-composition)), `bind` ([this](07-this-binding.md#6-tự-viết-bind)), `new` ([prototype](09-prototypes-classes.md#2-constructor-function-và-new)), `Promise.all` ([promise](19-callbacks-promises.md#9-câu-hỏi-phỏng-vấn)), `mapLimit` ([concurrency](21-async-await-concurrency.md#4-giới-hạn-concurrency)), LRU ([Map](12-collections.md#1-map)).

## 6. Công cụ: ESLint và Prettier

| | ESLint | Prettier |
|---|---|---|
| Mục tiêu | Tìm lỗi và ép quy tắc chất lượng | Định dạng code nhất quán |
| Ví dụ | Biến không dùng, `==`, promise không xử lý | Thụt lề, dấu nháy, độ dài dòng |
| Cấu hình | Nhiều rule, plugin | Rất ít tùy chọn (cố ý) |

Dùng cả hai; để Prettier lo format, ESLint lo logic (`eslint-config-prettier` tắt rule xung đột). Cấu hình mặc định của ESLint từ v9 là **flat config** (`eslint.config.js`).

## Tham khảo

- [MDN: JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide)
- [ESLint documentation](https://eslint.org/docs/latest/)
- [Prettier: Prettier vs. Linters](https://prettier.io/docs/comparison)

---

- Trước đó: [Web Storage và cookie](26-web-storage-cookies.md)
- Tiếp theo: [Phỏng vấn React](28-interview-react.md)
