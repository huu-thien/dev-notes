---
title: "Đồng bộ, bất đồng bộ, callback và Promise"
status: done
---

# Đồng bộ, bất đồng bộ, callback và Promise

> [!summary] Tóm tắt
> - Code **đồng bộ** chạy xong dòng này mới sang dòng sau. Code **bất đồng bộ** đăng ký một việc rồi trả quyền điều khiển về call stack.
> - **Promise** là một object giữ trạng thái `pending` → `fulfilled` hoặc `rejected`, và chỉ chuyển một lần. Nó cũng giữ danh sách **reaction**: các callback đã đăng ký bằng `then`.
> - Khi promise settle, mọi reaction được đưa vào **microtask queue**, luôn chạy sau code đồng bộ hiện tại, kể cả khi `then` được gọi sau khi promise đã settle.
> - `then`/`catch`/`finally` trả về **promise mới**, nên nối được chuỗi. Lỗi đi xuống theo chuỗi cho đến khi có `catch`.

## Mục lục

- [1. Đồng bộ và bất đồng bộ](#1-đồng-bộ-và-bất-đồng-bộ)
- [2. Callback và vấn đề của nó](#2-callback-và-vấn-đề-của-nó)
- [3. Promise bên trong](#3-promise-bên-trong)
- [4. then, catch, finally](#4-then-catch-finally)
- [5. Quy tắc nối chuỗi](#5-quy-tắc-nối-chuỗi)
- [6. Kết hợp nhiều promise](#6-kết-hợp-nhiều-promise)
- [7. Chuyển callback thành promise](#7-chuyển-callback-thành-promise)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Đồng bộ và bất đồng bộ

```js
console.log('Bắt đầu');
const result = 10 + 20;
console.log('Kết quả:', result);
console.log('Kết thúc');
// Bắt đầu | Kết quả: 30 | Kết thúc
```

```js
console.log('Bắt đầu');
setTimeout(() => console.log('Tác vụ bất đồng bộ'), 100);
console.log('Kết thúc');
// Bắt đầu | Kết thúc | Tác vụ bất đồng bộ
```

Một thread chạy code JavaScript. Nếu chờ kết quả tại chỗ (như đọc file đồng bộ), thread bị giữ và không làm được việc khác. Vì vậy các API I/O trả về ngay và đăng ký một callback. Khi kết quả sẵn sàng, callback được đưa lên call stack bởi event loop. Chi tiết về thứ tự chạy nằm ở [Event loop](20-event-loop.md).

Từ đó có hai hệ quả cần nhớ: callback **luôn** chạy sau code đồng bộ hiện tại, và lỗi xảy ra trong callback không ở trong `try` bao quanh lúc đăng ký.

## 2. Callback và vấn đề của nó

```js
function doSomethingAsync(callback) {
  setTimeout(() => callback(null, 'Kết quả đã sẵn sàng'), 10);
}
doSomethingAsync((err, result) => console.log(result)); // Kết quả đã sẵn sàng
```

Node quy ước **error-first**: `callback(err, data)`, với `err` là `null` khi thành công.

Khi nhiều bước phụ thuộc nhau, callback lồng vào nhau (*callback hell*):

```js
getUser(id, (err, user) => {
  if (err) return done(err);
  getOrders(user.id, (err, orders) => {
    if (err) return done(err);
    getItems(orders[0].id, (err, items) => {
      if (err) return done(err);
      done(null, items);
    });
  });
});
```

Vấn đề không chỉ là độ dài. Callback gây ba rủi ro khó thấy:

- **Gọi nhiều lần**: API không đảm bảo callback chỉ được gọi một lần. Lỗi xảy ra sau khi callback thành công có thể gọi `done` hai lần.
- **Không bao giờ gọi**: nếu một tầng quên gọi callback, chương trình treo mà không có lỗi.
- **Gọi đồng bộ hay bất đồng bộ tùy trường hợp**: một hàm có lúc gọi callback ngay (từ cache), có lúc gọi sau (từ network). Code phía trên không biết, và có thể lỗi theo thứ tự khó đoán.

Promise được thiết kế để đảm bảo cả ba: resolve hoặc reject đúng một lần, và reaction luôn chạy bất đồng bộ.

## 3. Promise bên trong

Promise có ba trạng thái và chỉ được chuyển một lần:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> fulfilled: resolve(value)
    pending --> rejected: reject(reason) hoặc throw
```

Bên trong, mỗi promise giữ:

- `[[PromiseState]]` và `[[PromiseResult]]`: trạng thái hiện tại và giá trị hoặc lý do.
- Hai danh sách **reaction**: một cho fulfill, một cho reject. Mỗi reaction là callback đã đăng ký qua `then`, cùng promise kết quả của nó.

Khi `then(f, r)` được gọi:

1. Nếu promise còn `pending`: thêm reaction vào danh sách, và không làm gì thêm.
2. Nếu promise đã settle: đưa reaction vào **microtask queue** ngay lập tức, vì kết quả đã có sẵn.

Khi promise chuyển sang settled: đưa toàn bộ reaction của trạng thái đó vào microtask queue.

```js
const p = new Promise((resolve, reject) => {
  console.log('executor chạy ngay');
  resolve('lần 1');
  resolve('lần 2');               // bị bỏ qua: promise đã chuyển một lần
  reject(new Error('bỏ qua'));    // cũng bị bỏ qua
});
console.log('sau new');
p.then((v) => console.log(v));
// executor chạy ngay | sau new | lần 1
```

Executor (hàm truyền vào `new Promise`) chạy đồng bộ. `then` của promise đã fulfilled vẫn không chạy ngay: callback được đưa vào microtask queue và chỉ chạy sau dòng `console.log('sau new')`.

`resolve(value)` với `value` không phải thenable: promise chuyển sang fulfilled ngay. Với thenable (object có `then`, kể cả promise khác), promise chỉ "resolved" và đăng ký theo thenable đó. Nó vẫn `pending` cho đến khi thenable settle:

```js
const inner = new Promise((r) => setTimeout(() => r('muộn'), 10));
const outer = new Promise((r) => r(inner));
// outer đã "resolved" nhưng vẫn pending đến khi inner settle
```

Khi thenable là promise, engine tốn thêm hai nhịp microtask cho việc đăng ký này. Điều đó quyết định thứ tự trong ví dụ dưới đây.

## 4. then, catch, finally

```js
const load = (ok) => new Promise((resolve, reject) => {
  setTimeout(() => ok ? resolve('Dữ liệu đã tải') : reject(new Error('Lỗi tải dữ liệu')), 10);
});

load(true)
  .then((v) => console.log('Thành công:', v))
  .catch((e) => console.log('Lỗi:', e.message))
  .finally(() => console.log('Hoàn tất'));
// Thành công: Dữ liệu đã tải | Hoàn tất
```

| Method | Callback nhận | Ghi chú |
|---|---|---|
| `then(onOk, onErr?)` | value hoặc reason | Trả về promise mới |
| `catch(onErr)` | reason | Tương đương `then(undefined, onErr)` |
| `finally(fn)` | Không có tham số | Không đổi kết quả, trừ khi `fn` ném lỗi hoặc trả về promise bị reject |

`then(a, b)` có hai nhánh **ngang hàng**: `b` không bắt lỗi do `a` ném ra. `.then(a).catch(b)` thì `catch` bắt được lỗi của `a`:

```js
Promise.resolve()
  .then(() => { throw new Error('từ then'); }, () => console.log('không chạy'))
  .catch((e) => console.log(e.message)); // từ then
```

`finally` không nhận giá trị và không thay đổi kết quả, nên thường dùng để dọn dẹp (tắt spinner, đóng connection). Nếu `finally` ném lỗi, lỗi đó thay thế kết quả cũ.

## 5. Quy tắc nối chuỗi

Giá trị trả về từ callback quyết định promise mới:

| Callback | Promise mới |
|---|---|
| `return value` | fulfilled với `value` |
| `return promise` | theo promise đó: chờ và lấy kết quả của nó |
| `throw err` | rejected với `err` |
| Không `return` | fulfilled với `undefined` |

```js
Promise.resolve(1)
  .then((x) => x + 1)                                                   // 2
  .then((x) => new Promise((r) => setTimeout(() => r(x * 10), 10)))     // 20, sau 10 ms
  .then((x) => { console.log(x); throw new Error('giữa chừng'); })
  .then(() => console.log('bị bỏ qua'))                                  // không chạy: đang reject
  .catch((e) => { console.log(e.message); return 'phục hồi'; })
  .then((v) => console.log(v));
// 20 | giữa chừng | phục hồi
```

Lỗi đi xuống chuỗi như một "đường ray": mọi `then` có nhánh reject bỏ qua, cho đến khi gặp `catch` hay `then(_, r)`. `catch` trả về giá trị làm chuỗi trở lại trạng thái fulfilled.

Quên `return` là lỗi phổ biến nhất khi viết chuỗi:

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
Promise.resolve()
  .then(() => { sleep(20).then(() => console.log('bước 1')); })   // không return
  .then(() => console.log('bước 2'));
// bước 2 | bước 1
```

Callback không return promise, nên bước kế tiếp chạy ngay khi callback trả về `undefined`. `sleep` vẫn chạy, nhưng chuỗi không chờ nó.

## 6. Kết hợp nhiều promise

| Hàm | Fulfill khi | Reject khi | Dùng khi |
|---|---|---|---|
| `Promise.all` | Tất cả fulfill; kết quả theo **thứ tự input** | Cái reject **đầu tiên** | Cần đủ mọi kết quả |
| `Promise.allSettled` | Tất cả đã settle | Không bao giờ | Cần biết kết quả từng việc |
| `Promise.race` | Cái settle đầu tiên fulfill | Cái settle đầu tiên reject | Timeout |
| `Promise.any` | Cái fulfill đầu tiên | Tất cả reject (`AggregateError`) | Nhiều nguồn dự phòng |

```js
const after = (ms, v, fail) =>
  new Promise((res, rej) => setTimeout(() => (fail ? rej : res)(v), ms));

(async () => {
  console.log(await Promise.all([3, after(20, 'foo'), after(10, 'bar')])); // [ 3, 'foo', 'bar' ]
  console.log(await Promise.race([after(10, 'Nhanh'), after(50, 'Chậm')])); // Nhanh
  console.log(await Promise.any([after(5, 'x', true), after(10, 'y')])); // y
  console.log(await Promise.all([])); // []
  try {
    await Promise.any([after(5, 'a', true)]);
  } catch (e) {
    console.log(e.constructor.name, e.errors); // AggregateError [ 'a' ]
  }
})();
```

`Promise.all` giữ thứ tự input, không phải thứ tự hoàn thành. Ở ví dụ trên, `'bar'` hoàn thành trước `'foo'` nhưng vẫn đứng sau trong kết quả.

`Promise.all` reject ngay khi một promise reject, nhưng **không hủy** các promise còn lại. Chúng vẫn chạy và vẫn gây side effect (ghi database, gửi email). Muốn dừng thật sự, truyền `AbortSignal` vào các API hỗ trợ nó (xem [async/await và concurrency](21-async-await-concurrency.md)).

## 7. Chuyển callback thành promise

```js
function promisify(fn) {
  return (...args) => new Promise((resolve, reject) => {
    fn(...args, (err, data) => (err ? reject(err) : resolve(data)));
  });
}
const legacy = (x, cb) => setTimeout(() => cb(null, x * 2), 10);
promisify(legacy)(21).then(console.log); // 42
```

Node có sẵn `util.promisify`, và các API promise như `node:fs/promises`, `node:timers/promises`. Dùng bản có sẵn trước khi tự viết.

`Promise.withResolvers` (ES2024) trả về `{ promise, resolve, reject }`, dùng khi cần resolve từ bên ngoài executor, ví dụ khi một event đến từ nơi khác:

```js
const { promise, resolve } = Promise.withResolvers();
setTimeout(() => resolve('xong'), 10);
promise.then(console.log); // xong
```

## 8. Lỗi thường gặp

```js
// ❌ explicit construction: bọc một promise đã có sẵn
const bad = () => new Promise((res, rej) => { fetchData().then(res).catch(rej); });
// ✅ trả về trực tiếp
const good = () => fetchData();

// ❌ executor là async: lỗi ném ra trong executor không làm promise reject
new Promise(async (resolve) => { await step(); resolve(); });
// ✅ executor đồng bộ, và reject khi cần
new Promise((resolve, reject) => { step().then(resolve, reject); });

// ❌ fire-and-forget không có catch: lỗi thành unhandled rejection
save();
// ✅ có catch
save().catch(report);
```

Ví dụ đầu cho thấy `new Promise` không cần thiết khi đã có promise. Nếu `fetchData` reject, `then(res)` bỏ qua, `catch(rej)` nhận lỗi và reject. Kết quả đúng, nhưng dài hơn và dễ thiếu nhánh lỗi. Trường hợp `new Promise` là cần thiết là khi bọc một API callback, như `promisify` ở trên.

Executor `async` là bẫy: `async` trả về promise, và promise đó bị bỏ đi. Lỗi bên trong `await step()` trở thành unhandled rejection, còn promise ngoài không bao giờ settle.

## 9. Câu hỏi phỏng vấn

> [!question]- Promise có những trạng thái nào và chuyển như thế nào?
> `pending`, `fulfilled`, `rejected`. Chỉ chuyển từ `pending` sang một trong hai trạng thái còn lại, và chỉ một lần. Sau đó giá trị cố định.

> [!question]- Vì sao Promise an toàn hơn callback?
> Callback được đảm bảo gọi đúng một lần, luôn bất đồng bộ, và lỗi được truyền xuống theo chuỗi đến `catch`. Chuỗi phẳng hơn và kết hợp được với `Promise.all`, `race`.

> [!question]- Tự viết `Promise.all` thế nào?
> ```js
> const all = (items) => new Promise((resolve, reject) => {
>   const out = new Array(items.length);
>   let left = items.length;
>   if (left === 0) return resolve(out);
>   items.forEach((item, i) => {
>     Promise.resolve(item).then((v) => {
>       out[i] = v;                 // giữ thứ tự input
>       if (--left === 0) resolve(out);
>     }, reject);                   // reject đầu tiên thì thắng
>   });
> });
> all([1, Promise.resolve(2)]).then(console.log); // [ 1, 2 ]
> ```

## Tham khảo

- [MDN: Using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises)
- [MDN: Promise](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise)
- [ECMAScript: PromiseCapability and reaction jobs](https://tc39.es/ecma262/#sec-promise-objects)

---

- Trước đó: [Xử lý lỗi](18-error-handling.md)
- Tiếp theo: [Event loop](20-event-loop.md)
