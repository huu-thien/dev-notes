---
title: "Câu hỏi phỏng vấn JavaScript"
status: done
---

# Câu hỏi phỏng vấn JavaScript

> [!summary] Tóm tắt
> - Trả lời theo khung: **định nghĩa một câu → cơ chế → ví dụ → cạm bẫy**. Người phỏng vấn thường hỏi tiếp "vì sao", nên cơ chế quan trọng hơn định nghĩa.
> - Bài này gom câu hỏi trọng tâm, bài tập đoán output và bài viết code. Mỗi đáp án nêu lý do output ra như vậy, không chỉ đưa kết quả.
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
> Cả hai biểu thị "không có giá trị". `undefined` là giá trị mặc định của engine: biến khai báo nhưng chưa gán, tham số thiếu, thuộc tính không tồn tại, hàm không `return`. `null` là giá trị do lập trình viên gán có chủ đích. `null == undefined` là `true` vì spec quy định riêng cặp này; `null === undefined` là `false`. `typeof null` trả về `'object'` do lỗi từ JavaScript đầu tiên, và lỗi đó được giữ lại vì sửa sẽ phá code cũ.

> [!question]- `obj = null; obj.prop` báo lỗi gì?
> `TypeError: Cannot read properties of null (reading 'prop')`. Engine không tìm thấy thuộc tính trên `null` vì `null` không phải object. Dùng `obj?.prop` nếu `null` là giá trị hợp lệ; `?.` trả `undefined` khi vế trái là `null` hoặc `undefined`, và không che lỗi nào khác.

> [!question]- Mutable và immutable là gì, và vì sao quan trọng?
> Mutable là giá trị sửa được sau khi tạo (object, array). Immutable là giá trị không đổi được; primitive (số, chuỗi, boolean) là immutable, và "thay đổi" một chuỗi thực chất là tạo chuỗi mới. Object đã `Object.freeze` chỉ khóa cấp đầu; object con vẫn sửa được. Quan trọng vì so sánh bằng reference: sửa tại chỗ thì reference không đổi, nên code phát hiện thay đổi bằng `===` (như React) sẽ không thấy gì.
> ```js
> const mutable = [1, 2, 3];
> mutable.push(4);
> console.log(mutable); // [ 1, 2, 3, 4 ]
>
> const source = [1, 2, 3];
> const next = [...source, 4];
> console.log(source, next); // [ 1, 2, 3 ] [ 1, 2, 3, 4 ]
> ```

> [!question]- `var`, `let`, `const` khác nhau thế nào?
> Ba khác biệt chính: phạm vi (`var` theo function, `let`/`const` theo block), khai báo lại (`var` được, `let`/`const` báo lỗi trong cùng scope), và hành vi trước dòng khai báo. `var` được hoisting và có giá trị `undefined`; `let`/`const` cũng được hoisting nhưng nằm trong **TDZ** (temporal dead zone) cho tới dòng khai báo, đọc sớm ném `ReferenceError`. `const` chỉ khóa binding, không khóa object. Xem [hoisting](04-scope-hoisting.md).

> [!question]- `==` và `===` khác nhau thế nào?
> `==` ép kiểu hai vế về cùng kiểu trước khi so sánh theo bảng quy tắc của spec; `===` so sánh không ép kiểu. Vì vậy `'1' == 1` là `true` còn `'1' === 1` là `false`. Điểm nguy hiểm là bảng quy tắc không bắc cầu: `null == 0` là `false`, nhưng `null >= 0` là `true`. Xem [coercion](02-coercion-equality.md).

> [!question]- Prototypal inheritance hoạt động ra sao?
> Mỗi object có một liên kết nội bộ `[[Prototype]]` (đọc qua `Object.getPrototypeOf`). Khi đọc thuộc tính, engine tìm trên object, rồi đi theo chuỗi prototype cho tới `null`. Không tìm thấy thì trả `undefined`. `class` là cú pháp trên cơ chế này, không phải hệ thống inheritance khác. Xem [prototype](09-prototypes-classes.md).

## 2. Hàm, scope, this

> [!question]- Closure là gì, và khi nào dùng?
> Closure là hàm kết hợp với lexical environment nơi nó được tạo, nên vẫn truy cập được biến của scope đó sau khi hàm ngoài đã return. Dùng để tạo state riêng (bộ đếm, cache), debounce, memoize, và factory. Cạm bẫy: các closure cùng scope chung một context, nên giữ một closure có thể giữ luôn biến lớn của closure khác (xem [bộ nhớ và GC](23-memory-gc.md#4-các-kiểu-memory-leak)).

> [!question]- `this` trong arrow function và hàm thường khác nhau thế nào?
> Hàm thường nhận `this` lúc gọi, theo quy tắc: gọi qua object thì `this` là object đó; gọi trơ thì `undefined` trong strict mode, hoặc global object trong sloppy mode; `new` tạo object mới; `call`/`apply`/`bind` chỉ định rõ. Arrow không có `this` riêng: nó lấy `this` của scope bao quanh tại lúc được tạo, và không đổi được bằng `call` hay `bind`. Vì vậy arrow dùng tốt làm callback bên trong method, nhưng sai khi định nghĩa làm method của object.

> [!question]- Cách thêm sự kiện cho element trong HTML?
> Attribute `onclick="..."`, property `el.onclick`, `el.addEventListener`. Cách cuối được khuyến nghị: nhiều handler, tách HTML khỏi JS, gỡ được và bị CSP chặn ít hơn. Xem [DOM](25-dom-events.md#6-gắn-sự-kiện).

## 3. Bất đồng bộ

> [!question]- Event loop hoạt động thế nào?
> Chạy hết call stack; chạy hết microtask queue (Promise callback, `queueMicrotask`); rồi tới bước của browser như render nếu cần; sau đó lấy một task từ task queue (timer, I/O, sự kiện) và lặp lại. Vì microtask chạy hết trước task tiếp theo, Promise callback luôn chạy trước `setTimeout(fn, 0)` đã lên lịch cùng lúc. Xem [event loop](20-event-loop.md).

> [!question]- JavaScript đơn luồng, sao làm được nhiều việc cùng lúc?
> Luồng JavaScript chỉ chạy code của bạn. Việc chờ như mạng, timer, đọc file được giao cho browser hoặc libuv của Node; khi xong, kết quả được đưa vào queue và callback được gọi lại trên luồng chính. Vì vậy "bất đồng bộ" không có nghĩa là song song: code CPU nặng vẫn chặn luồng chính.

> [!question]- `Promise.all` khác `allSettled` thế nào?
> `all` đợi tất cả fulfill, và reject ngay khi một cái reject (các Promise khác vẫn chạy, chỉ kết quả bị bỏ). `allSettled` đợi tất cả settle, không bao giờ reject, và trả mảng gồm `{status, value}` hoặc `{status, reason}` cho từng cái. Chọn `all` khi một lỗi làm cả nhóm vô nghĩa; chọn `allSettled` khi cần kết quả từng phần.

> [!question]- Debounce khác throttle ở đâu?
> Debounce gom chuỗi sự kiện: mỗi lần có sự kiện thì hủy timer cũ và đặt timer mới, nên hàm chỉ chạy sau khi im lặng đủ lâu (ví dụ ô tìm kiếm). Throttle giới hạn tần suất: chạy tối đa một lần mỗi khoảng thời gian, bất kể sự kiện đến dày thế nào (ví dụ xử lý scroll). Debounce có thể không chạy trong lúc liên tục có sự kiện; throttle đảm bảo chạy định kỳ.

## 4. Đoán output

> [!question]- Bài 1: hoisting
> ```js
> var a = 1;
> (function () {
>   console.log(a); // undefined
>   var a = 2;
> })();
> ```
> `var a` bên trong được hoisting lên đầu function, nên `a` trong function đã tồn tại với giá trị `undefined` khi `console.log` chạy. Biến `a` bên ngoài bị che bởi `a` cục bộ, nên không được đọc.

> [!question]- Bài 2: tiền tố, hậu tố
> ```js
> let n = 5;
> console.log(n++); // 5
> console.log(++n); // 7
> console.log(n-- + --n); // 12
> ```
> `n++` trả giá trị cũ (5) rồi tăng n lên 6. `++n` tăng n lên 7 rồi trả 7. Với `n-- + --n`: vế trái trả 7 và n thành 6; vế phải giảm n xuống 5 và trả 5. Tổng 12.

> [!question]- Bài 3: microtask và task
> ```js
> setTimeout(() => console.log('task'));
> queueMicrotask(() => console.log('micro'));
> console.log('sync');
> // in ra: sync | micro | task
> ```
> Code đồng bộ chạy trước. Sau đó microtask queue được xử lý hết, rồi mới tới task của timer, dù timer đã được lên lịch trước.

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
> Phần trước `await` chạy đồng bộ, in `1`. `await` đưa phần còn lại thành microtask, nên `2` in trước `3`.

> [!question]- Bài 5: reference
> ```js
> const a = { list: [] };
> const b = { ...a };
> b.list.push(1);
> b.x = 2;
> console.log(a.list.length, a.x); // 1 undefined
> ```
> Spread chỉ sao chép cấp đầu (shallow copy). `b.list` và `a.list` cùng trỏ tới một mảng, nên `push` thấy ở cả hai. `b.x = 2` thêm thuộc tính vào `b` mà không ảnh hưởng `a`. Muốn tách sâu hơn cần `structuredClone` hoặc copy recursion.

> [!question]- Bài 6: this
> ```js
> const obj = {
>   name: 'obj',
>   regular() { return this?.name; },
>   arrow: () => this?.name,
> };
> console.log(obj.regular(), obj.arrow()); // obj undefined
> ```
> `regular` được gọi như `obj.regular()`, nên `this` là `obj`. `arrow` lấy `this` của scope nơi nó được viết, là top-level của module ESM, nơi `this` là `undefined`, nên `this?.name` là `undefined`. Lưu ý: trong script cổ điển (không phải module) chạy trên trình duyệt, top-level `this` là `window`, và `window.name` thường là chuỗi rỗng `''` chứ không phải `undefined`. Kết quả phụ thuộc môi trường chạy.

> [!question]- Bài 7: ép kiểu
> ```js
> console.log(1 + '1' - 1); // 10
> console.log(null + [], [] + 1); // null 1
> console.log(true == '1', null == false); // true false
> ```
> `1 + '1'` là phép cộng chuỗi nên được `'11'`; `'11' - 1` ép chuỗi thành số và được `10`. `[]` được chuyển thành chuỗi rỗng, nên `null + ''` là `'null'`, còn `[] + 1` là `'1'`. `true` thành `1` và `'1'` thành `1`, nên `==` cho `true`; `null == false` là `false` theo bảng riêng của spec.

> [!question]- Bài 8: vòng lặp và timer
> ```js
> for (var i = 0; i < 3; i++) setTimeout(() => console.log(i), 0);
> // in ra: 3 | 3 | 3
> ```
> `var` có một binding duy nhất cho cả vòng lặp. Khi các callback chạy sau, vòng lặp đã kết thúc và `i` là `3`. Đổi `var` thành `let` tạo binding mới cho mỗi vòng, nên ra `0 1 2`.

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
> `Object.is` xử lý `NaN` đúng và phân biệt `+0`/`-0`. Kiểm tra prototype loại trừ `[1]` so với `{0: 1}`. Bản này không xử lý `Map`, `Set`, `Date`, và vòng tham chiếu (sẽ recursion vô hạn); cần nói rõ giới hạn khi trả lời.

> [!question]- Flatten không dùng `flat`
> ```js
> const flatten = (arr) => arr.reduce((out, x) => out.concat(Array.isArray(x) ? flatten(x) : x), []);
> console.log(flatten([1, [2, [3, [4]]]])); // [ 1, 2, 3, 4 ]
> ```
> Mỗi lần recursion trả về một mảng mới, và `concat` sao chép. Với mảng lớn và lồng sâu, chi phí tăng nhanh; bản dùng `push` trong một vòng `for` tránh được điều này.

> [!question]- Event emitter
> ```js
> class Emitter {
>   #map = new Map();
>   on(name, fn) {
>     if (!this.#map.has(name)) this.#map.set(name, new Set());
>     this.#map.get(name).add(fn);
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
> `Set` tự loại trùng nên một hàm đăng ký hai lần chỉ chạy một lần. `emit` sao chép danh sách trước khi lặp, để listener gỡ chính nó hoặc thêm listener mới khi đang chạy không làm hỏng vòng lặp. Hàm trả về là cơ chế hủy đăng ký, tránh phải giữ lại tham chiếu hàm. Có thể viết gọn hơn bằng `Map.prototype.getOrInsertComputed` (ES2026) khi runtime hỗ trợ.

> [!question]- Đếm tần suất từ
> ```js
> const freq = (s) => s.toLowerCase().match(/\p{L}+/gu)?.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map()) ?? new Map();
> console.log(freq('Ăn gì ăn')); // Map(2) { 'ăn' => 2, 'gì' => 1 }
> ```
> `\p{L}` khớp mọi chữ cái Unicode, nên tiếng Việt có dấu được tách đúng; cờ `u` là bắt buộc để `\p{}` hoạt động. `match` trả `null` khi không có chữ cái nào, nên `?.` và `?? new Map()` xử lý chuỗi rỗng.

Các bài khác có sẵn lời giải: `debounce`/`throttle` ([closure](06-closures.md#5-debounce-và-throttle)), `curry` ([hàm](05-functions.md#6-currying-partial-application-composition)), `bind` ([this](07-this-binding.md#6-tự-viết-bind)), `new` ([prototype](09-prototypes-classes.md#2-constructor-function-và-new)), `Promise.all` ([promise](19-callbacks-promises.md#9-câu-hỏi-phỏng-vấn)), `mapLimit` ([concurrency](21-async-await-concurrency.md#4-giới-hạn-concurrency)), LRU ([Map](12-collections.md#1-map)).

## 6. Công cụ: ESLint và Prettier

| | ESLint | Prettier |
|---|---|---|
| Mục tiêu | Tìm lỗi và ép quy tắc chất lượng | Định dạng code nhất quán |
| Ví dụ | Biến không dùng, `==`, promise không xử lý | Thụt lề, dấu nháy, độ dài dòng |
| Cấu hình | Nhiều rule, plugin | Rất ít tùy chọn (cố ý) |

Hai công cụ giải hai bài toán khác nhau. ESLint phân tích logic và có thể phát hiện lỗi thật, ví dụ `no-unused-vars` hay `no-floating-promises`. Prettier chỉ thay đổi hình thức, không đổi ngữ nghĩa, nên không bao giờ tranh luận về dấu chấm phẩy trong code review.

Dùng cả hai: để Prettier lo format, ESLint lo logic. Rule của ESLint về định dạng xung đột với Prettier, nên `eslint-config-prettier` tắt các rule đó. Cấu hình mặc định của ESLint từ v9 là **flat config** (`eslint.config.js`), thay cho `.eslintrc` cũ.

## Tham khảo

- [MDN: JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide)
- [ESLint documentation](https://eslint.org/docs/latest/)
- [Prettier: Prettier vs. Linters](https://prettier.io/docs/comparison)

---

- Trước đó: [Web Storage và cookie](26-web-storage-cookies.md)
- Tiếp theo: [Phỏng vấn React](28-interview-react.md)
