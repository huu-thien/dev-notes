---
title: "Closure"
status: done
---

# Closure

> [!summary] Tóm tắt 30 giây
> - **Closure** = hàm + tham chiếu tới lexical environment nơi nó được tạo.
> - Nhờ đó hàm vẫn đọc/ghi được biến ngoài **sau khi** hàm ngoài đã `return`.
> - Closure giữ **biến**, không chụp **giá trị**.
> - Dùng cho: state riêng tư, factory, memoize, callback. Rủi ro: giữ bộ nhớ lâu, đọc giá trị cũ (stale closure).

## Mục lục

- [1. Ví dụ đầu tiên](#1-ví-dụ-đầu-tiên)
- [2. Cơ chế](#2-cơ-chế)
- [3. Giữ biến, không giữ giá trị](#3-giữ-biến-không-giữ-giá-trị)
- [4. Ứng dụng](#4-ứng-dụng)
- [5. Debounce và throttle](#5-debounce-và-throttle)
- [6. Stale closure](#6-stale-closure)
- [7. Closure và bộ nhớ](#7-closure-và-bộ-nhớ)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ví dụ đầu tiên

```js
function outer(outerValue) {
  return function inner(innerValue) {
    console.log(outerValue + innerValue);
  };
}
const addTen = outer(10);
addTen(5); // 15
addTen(20); // 30
```

`outer(10)` đã chạy xong, nhưng `inner` vẫn thấy `outerValue`.

## 2. Cơ chế

Mỗi hàm khi được tạo có slot nội bộ `[[Environment]]` trỏ tới lexical environment hiện tại. Khi được gọi, environment mới của nó nối tới đó.

```mermaid
flowchart LR
    F["addTen (function)"] -- "[[Environment]]" --> E["env của outer(10)<br/>outerValue = 10"]
    E --> G["env của module"]
    C["env của addTen(5)<br/>innerValue = 5"] --> E
```

Environment của `outer` còn được tham chiếu nên GC không thu hồi. Về lý thuyết **mọi** hàm đều là closure; người ta thường gọi như vậy khi nó dùng biến của scope ngoài.

Mỗi lần gọi hàm ngoài tạo environment **mới**, nên các closure độc lập:

```js
function counter() {
  let n = 0;
  return () => ++n;
}
const a = counter();
const b = counter();
console.log(a(), a(), b()); // 1 2 1
```

## 3. Giữ biến, không giữ giá trị

```js
let greeting = 'chào';
const say = () => greeting;
greeting = 'hello';
console.log(say()); // hello
```

Đó là lý do vòng lặp `var` in cùng một số (xem [hoisting](04-scope-hoisting.md#7-let-trong-vòng-lặp)). Trước ES2015 phải dùng IIFE để tạo biến mới mỗi vòng:

```js
const fns = [];
for (var i = 0; i < 3; i++) {
  (function (j) { fns.push(() => j); })(i);
}
console.log(fns.map((f) => f())); // [ 0, 1, 2 ]
```

## 4. Ứng dụng

### State riêng tư (module pattern)

```js
function createAccount(balance = 0) {
  return {
    deposit(x) {
      if (x <= 0) throw new RangeError('số tiền phải dương');
      balance += x;
      return balance;
    },
    getBalance: () => balance,
  };
}
const acc = createAccount(100);
acc.deposit(50);
console.log(acc.getBalance()); // 150
console.log(acc.balance); // undefined
```

So với `#field` trong class:

| | Closure | Private field `#x` |
|---|---|---|
| Truy cập từ ngoài | Không thể | Không thể |
| Method | Tạo mới mỗi instance | Dùng chung trên prototype |
| Kế thừa, `instanceof` | Không tự nhiên | Có |

### Hàm cấu hình sẵn

```js
const makeUrl = (base) => (path) => new URL(path, base).href;
const api = makeUrl('https://api.example.com');
console.log(api('/users')); // https://api.example.com/users
```

### ID tự tăng, cache, once

```js
const nextId = (() => { let id = 0; return () => `id-${++id}`; })();
console.log(nextId(), nextId()); // id-1 id-2
```

## 5. Debounce và throttle

Cả hai lưu `timer` trong closure.

- **Debounce**: chỉ chạy sau khi đã im lặng `ms`. Dùng cho ô tìm kiếm.
- **Throttle**: chạy nhiều nhất một lần mỗi `ms`. Dùng cho scroll, resize.

```js
function debounce(fn, ms) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}

function throttle(fn, ms) {
  let last = -Infinity;
  return function (...args) {
    const now = Date.now();
    if (now - last >= ms) {
      last = now;
      return fn.apply(this, args);
    }
  };
}

const search = debounce((q) => console.log('tìm', q), 20);
search('j'); search('js'); search('jsx');
const log = throttle((v) => console.log('throttle', v), 1000);
log(1); log(2);
// in ra: throttle 1 | tìm jsx
```

Bản thư viện (lodash) có thêm `leading`, `trailing`, `cancel`, `flush`.

## 6. Stale closure

Closure được tạo ở lần chạy cũ sẽ thấy biến của lần chạy đó. Hay gặp trong React:

```js
function render(count) {
  return { onClick: () => console.log(count) };
}
const first = render(0);
render(1);
first.onClick(); // 0
```

Trong React, mỗi render là một lần gọi hàm component. `setInterval` đăng ký ở render đầu sẽ mãi thấy `count` cũ; dùng updater `setCount(c => c + 1)`, khai báo dependency đúng, hoặc `useRef`.

## 7. Closure và bộ nhớ

Biến được closure dùng sẽ sống cùng closure. Listener không gỡ, cache không giới hạn là nguồn leak phổ biến.

```js
function attach(el) {
  const big = new Array(1e6).fill('x');
  const onClick = () => console.log(big.length);
  el.addEventListener('click', onClick);
  return () => el.removeEventListener('click', onClick); // ✅ có đường gỡ
}
const el = new EventTarget();
const detach = attach(el);
el.dispatchEvent(new Event('click')); // 1000000
detach();
el.dispatchEvent(new Event('click'));
```

V8 có thể giữ cả những biến mà chỉ **một closure anh em** dùng, vì các closure cùng scope chia sẻ một context. Xem [Bộ nhớ và GC](23-memory-gc.md).

## 8. Câu hỏi phỏng vấn

> [!question]- Closure là gì?
> Hàm kèm môi trường lexical nơi nó được định nghĩa; truy cập được biến của scope ngoài cả khi scope đó đã kết thúc.

> [!question]- Ứng dụng thực tế?
> Đóng gói state, factory, debounce/throttle, memoize, callback giữ tham số, hooks của React.

> [!question]- Closure có gây memory leak không?
> Bản thân không. Leak xảy ra khi closure còn được tham chiếu lâu hơn cần thiết và kéo theo dữ liệu lớn.

> [!question]- Viết `sum(1)(2)(3)()` 
> ```js
> const sum = (a) => (b) => b === undefined ? a : sum(a + b);
> console.log(sum(1)(2)(3)()); // 6
> ```

## Tham khảo

- [MDN: Closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
- [V8 blog: context và closure](https://v8.dev/blog/preparser)

---

- Trước đó: [Hàm](05-functions.md)
- Tiếp theo: [this, call, apply, bind](07-this-binding.md)
