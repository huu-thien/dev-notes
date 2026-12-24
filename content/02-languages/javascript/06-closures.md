---
title: "Closure"
status: done
---

# Closure

> [!summary] Tóm tắt
> - **Closure** là một function object cùng với pointer `[[Environment]]` tới environment nơi nó được tạo. Nhờ pointer này, hàm vẫn đọc và ghi được biến của scope ngoài sau khi hàm ngoài đã `return`.
> - Closure giữ **binding** (biến), không chụp **giá trị** tại thời điểm tạo. Hai closure cùng scope nhìn thấy cùng một binding.
> - Mỗi lần gọi hàm ngoài tạo một environment **mới**, nên các closure được tạo từ các lần gọi khác nhau độc lập nhau.
> - Dùng cho state riêng tư, factory, debounce/throttle, callback. Rủi ro: giữ bộ nhớ lâu hơn cần thiết và đọc giá trị cũ (stale closure).

## Mục lục

- [1. Ví dụ đầu tiên và trace environment](#1-ví-dụ-đầu-tiên-và-trace-environment)
- [2. Cơ chế: slot Environment và environment record](#2-cơ-chế-slot-environment-và-environment-record)
- [3. Giữ binding, không giữ giá trị](#3-giữ-binding-không-giữ-giá-trị)
- [4. Ứng dụng](#4-ứng-dụng)
- [5. Debounce và throttle](#5-debounce-và-throttle)
- [6. Stale closure](#6-stale-closure)
- [7. Closure và bộ nhớ](#7-closure-và-bộ-nhớ)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ví dụ đầu tiên và trace environment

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

`outer(10)` đã chạy xong và đã return, nhưng `inner` vẫn đọc được `outerValue`. Trace từng bước:

1. Module environment (`M`) chứa `outer`. Không có `addTen` cho đến khi gán.
2. Gọi `outer(10)`: tạo environment `E1` với `outerValue = 10`, outer trỏ tới `M`.
3. Trong `E1`, tạo function object `inner`. Slot `[[Environment]]` của `inner` được gán bằng `E1`, không phải bằng `M`.
4. `outer` return `inner`. Context của `outer` bị gỡ khỏi call stack. `E1` vẫn có một tham chiếu từ `inner`, nên chưa bị GC.
5. Gọi `addTen(5)`: tạo environment `E2` với `innerValue = 5`, outer trỏ tới `E1` (vì `[[Environment]]` của `inner` là `E1`).
6. `outerValue + innerValue`: tra `outerValue` trong `E2`, không có. Đi lên `E1`, thấy `10`. Tra `innerValue` trong `E2`, thấy `5`. Kết quả `15`.

Lần gọi `addTen(20)` tạo `E3` mới với `innerValue = 20`, vẫn trỏ tới cùng `E1`, nên `outerValue` vẫn là 10 và kết quả là 30.

## 2. Cơ chế: slot Environment và environment record

Đặc tả gán cho mỗi function object một slot nội bộ `[[Environment]]`, được gán lúc hàm được **tạo** (không phải lúc được gọi). Giá trị của slot là environment đang hoạt động tại điểm tạo.

Khi hàm được gọi, engine tạo environment mới có `outer` là `[[Environment]]` của hàm. Đây là cách chuỗi tra cứu biến đi từ scope trong ra scope ngoài theo vị trí viết code (xem [Scope và hoisting](04-scope-hoisting.md)).

```mermaid
flowchart LR
    F["addTen (function)<br/>[[Environment]]"] --> E1["E1 của outer(10)<br/>outerValue = 10"]
    E1 --> M["module environment"]
    C["E2 của addTen(5)<br/>innerValue = 5"] --> E1
```

Sơ đồ thể hiện chuỗi outer. `E1` vẫn sống vì `addTen` trỏ tới nó qua `[[Environment]]`. Khi không còn hàm nào trỏ tới `E1`, GC có thể thu hồi `E1`.

Một điểm hay bị hiểu nhầm: về mặt lý thuyết **mọi** hàm đều là closure, vì mọi hàm đều có `[[Environment]]`. Người ta thường chỉ gọi là closure khi hàm đó thực sự dùng biến của scope ngoài, và environment ngoài đó đã kết thúc hoặc vẫn được dùng chung.

Mỗi lần gọi hàm ngoài tạo environment **mới**, nên các closure được tạo từ các lần gọi khác nhau độc lập:

```js
function counter() {
  let n = 0;
  return () => ++n;
}
const a = counter();
const b = counter();
console.log(a(), a(), b()); // 1 2 1
```

`counter()` gọi lần đầu tạo `E_a` có `n = 0`, còn lần thứ hai tạo `E_b` có `n = 0` riêng. `a` và `b` trỏ tới hai environment khác nhau, nên `a()` không ảnh hưởng `b()`.

Khi hai closure được tạo **trong cùng một lần gọi** hàm ngoài, chúng dùng chung environment. Đó là cơ chế của state riêng tư ở mục 4:

```js
function pair() {
  let n = 0;
  return { inc: () => ++n, get: () => n };
}
const p = pair();
p.inc(); p.inc();
console.log(p.get()); // 2
```

`inc` và `get` có cùng `[[Environment]]` (chính là environment của `pair`). `inc` ghi `n`, `get` đọc `n`, và cả hai đều thấy cùng một binding.

## 3. Giữ binding, không giữ giá trị

Closure giữ **binding**, tức liên kết tên → vị trí lưu. Nó không chụp giá trị tại thời điểm tạo. Nếu biến đổi sau khi closure được tạo, closure thấy giá trị mới:

```js
let greeting = 'chào';
const say = () => greeting;
greeting = 'hello';
console.log(say()); // hello
```

`say` được tạo khi `greeting` là `'chào'`, nhưng khi `say()` chạy, nó tra binding `greeting` và thấy `'hello'`.

Hệ quả này giải thích vòng lặp `var` in cùng một số (xem [Scope và hoisting](04-scope-hoisting.md#7-let-trong-vòng-lặp)). Mọi hàm trong vòng lặp `var` giữ cùng binding `i`. Trước ES2015, cách để mỗi hàm giữ một giá trị riêng là đưa giá trị vào tham số của một hàm gọi ngay, vì tham số là binding mới mỗi lần gọi:

```js
const fns = [];
for (var i = 0; i < 3; i++) {
  (function (j) { fns.push(() => j); })(i);
}
console.log(fns.map((f) => f())); // [ 0, 1, 2 ]
```

Mỗi lần gọi IIFE tạo environment mới với `j` là binding riêng, được gán bằng giá trị `i` lúc đó. Khi `i` tăng về sau, `j` không đổi.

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

`balance` là binding trong environment của `createAccount`. Không có đường nào từ ngoài tới binding này ngoài các hàm được trả về, nên code bên ngoài không thể đọc hay ghi trực tiếp.

So với private field `#x` trong class:

| | Closure | Private field `#x` |
|---|---|---|
| Truy cập từ ngoài | Không thể | Không thể (lỗi cú pháp) |
| Method | Mỗi instance tạo một bản hàm riêng | Method dùng chung trên prototype |
| Inheritance, `instanceof` | Không tự nhiên | Có |
| Kiểm tra "có phải instance không" | Không có cách chuẩn | `#x in obj` |

Closure tốn bộ nhớ hơn cho mỗi instance vì mỗi lần gọi hàm tạo lại các function object. Đổi lại, closure không cần `this`, nên method không bị mất khi được truyền đi làm callback.

### Hàm cấu hình sẵn

```js
const makeUrl = (base) => (path) => new URL(path, base).href;
const api = makeUrl('https://api.example.com');
console.log(api('/users')); // https://api.example.com/users
```

`makeUrl` cố định `base` trong closure, trả về hàm chỉ cần `path`. Đây là partial application dạng đơn giản (xem [Hàm](05-functions.md#6-currying-partial-application-composition)).

### ID tự tăng bằng IIFE

```js
const nextId = (() => { let id = 0; return () => `id-${++id}`; })();
console.log(nextId(), nextId()); // id-1 id-2
```

IIFE chạy một lần, tạo environment có `id = 0`, và trả về closure. Binding `id` chỉ được thay đổi qua closure này.

## 5. Debounce và throttle

Cả hai hàm giữ `timer` (hoặc `last`) trong closure. Trạng thái này tồn tại giữa các lần gọi mà không cần biến toàn cục.

- **Debounce**: chỉ chạy sau khi đã không có lời gọi mới trong `ms`. Dùng cho ô tìm kiếm.
- **Throttle**: chạy nhiều nhất một lần trong mỗi khoảng `ms`. Dùng cho scroll và resize.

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

Trace `debounce`: mỗi lần gọi `search` xóa timer cũ và đặt timer mới. Sau ba lần gọi đồng bộ, chỉ timer của lần cuối còn tồn tại. Sau 20 ms không có lời gọi mới, timer đó chạy với `q = 'jsx'`.

Trace `throttle`: `last` là `-Infinity` nên `now - last` luôn lớn hơn `ms` lần đầu. `log(1)` chạy ngay, đặt `last = now`. `log(2)` cùng một tick có `now - last = 0`, không đủ `1000`, nên bị bỏ.

Bản thư viện như lodash có thêm `leading`, `trailing`, `cancel`, `flush`. Khi tự viết, cần nhớ rằng `debounce` không trả giá trị về ngay (vì chạy trễ), còn `throttle` trả giá trị khi chạy và `undefined` khi bị bỏ.

## 6. Stale closure

Closure được tạo ở một lần chạy cũ giữ binding của lần chạy đó. Nếu giá trị thay đổi sau đó, closure cũ vẫn đọc binding cũ:

```js
function render(count) {
  return { onClick: () => console.log(count) };
}
const first = render(0);
render(1);
first.onClick(); // 0
```

Mỗi lần gọi `render` tạo một environment mới với `count` riêng. `first.onClick` giữ environment của lần gọi đầu, nên thấy `0`, dù lần gọi thứ hai đã tạo environment với `count = 1`.

Trong React, mỗi lần render là một lần gọi hàm component, nên mỗi lần render tạo closure mới. Cái hay gặp là `setInterval` hoặc event listener đăng ký một lần ở render đầu:

```js
function Counter() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setCount(count + 1), 1000);
    return () => clearInterval(id);
  }, []); // ❌ dependency thiếu: count luôn là 0 trong closure này
}
```

Đây là minh họa, không chạy được ngoài React. Interval giữ closure của lần render đầu, với `count = 0`. Mỗi tick gọi `setCount(0 + 1)`, nên sau tick đầu tiên giá trị luôn là 1, không tăng tiếp. Cách sửa: dùng updater `setCount((c) => c + 1)`, nhờ đó closure không cần biết giá trị hiện tại; hoặc khai báo đúng dependency; hoặc lưu giá trị mới nhất trong `useRef`.

## 7. Closure và bộ nhớ

Closure giữ environment, và environment giữ mọi binding trong đó. Vì vậy một closure có thể giữ dữ liệu lớn lâu hơn cần thiết. Nguồn leak phổ biến là:

- event listener không gỡ, vì DOM giữ tham chiếu tới hàm, hàm giữ environment;
- cache không giới hạn (xem [Pure function và memoization](05-functions.md#8-pure-function-và-memoization));
- timer và interval không hủy, vì engine giữ callback còn chạy.

Ví dụ có đường gỡ rõ ràng:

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
el.dispatchEvent(new Event('click')); // không in gì
```

`onClick` giữ `big`. Khi `detach()` gỡ listener, DOM không còn tham chiếu `onClick`, nên `onClick` và `big` có thể được GC khi không còn chỗ nào khác giữ chúng.

Một hành vi cần biết: đặc tả không quy định environment được cấp phát thế nào. V8 cấp phát một context chung cho các biến mà một hoặc nhiều closure trong cùng scope bắt được. Vì vậy, một closure chỉ dùng `small` vẫn có thể giữ `big` nếu một closure anh em trong cùng scope dùng `big`, ngay cả khi closure anh em đó đã bị bỏ. Đây là chi tiết của engine, không phải đảm bảo của ngôn ngữ; xem [Bộ nhớ và GC](23-memory-gc.md) để biết cách đo.

## 8. Câu hỏi phỏng vấn

> [!question]- Closure là gì?
> Một function object cùng với `[[Environment]]` của nó, tức environment nơi hàm được tạo. Nhờ vậy hàm truy cập được binding của scope ngoài kể cả khi scope đó đã kết thúc.

> [!question]- Ứng dụng thực tế?
> Đóng gói state riêng, factory, debounce và throttle, memoize, callback giữ tham số, và hook của React như `useState` (được triển khai theo cách khác, nhưng dựa trên ý tưởng tương tự).

> [!question]- Closure có gây memory leak không?
> Bản thân closure không gây leak. Leak xảy ra khi closure còn được tham chiếu lâu hơn cần thiết và kéo theo dữ liệu lớn trong environment của nó.

> [!question]- Viết `sum(1)(2)(3)()`
> ```js
> const sum = (a) => (b) => b === undefined ? a : sum(a + b);
> console.log(sum(1)(2)(3)()); // 6
> ```

## Tham khảo

- [MDN: Closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
- [ECMAScript: Function Objects](https://tc39.es/ecma262/multipage/ecmascript-function-objects.html)
- [V8 blog: Context và closure](https://v8.dev/blog/preparser)

---

- Trước đó: [Hàm](05-functions.md)
- Tiếp theo: [this, call, apply, bind](07-this-binding.md)
