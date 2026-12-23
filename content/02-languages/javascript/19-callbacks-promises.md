---
title: "Đồng bộ, bất đồng bộ, callback và Promise"
status: done
---

# Đồng bộ, bất đồng bộ, callback và Promise

> [!summary] Tóm tắt 30 giây
> - Code **đồng bộ** chạy xong dòng này mới sang dòng sau. Code **bất đồng bộ** đăng ký việc rồi đi tiếp.
> - **Promise** đại diện kết quả tương lai: `pending` → `fulfilled` hoặc `rejected`, chỉ đổi **một lần**.
> - `then`/`catch`/`finally` trả **promise mới**, nên nối chuỗi được.
> - `all`, `allSettled`, `race`, `any` để kết hợp nhiều promise.

## Mục lục

- [1. Đồng bộ và bất đồng bộ](#1-đồng-bộ-và-bất-đồng-bộ)
- [2. Callback](#2-callback)
- [3. Promise và ba trạng thái](#3-promise-và-ba-trạng-thái)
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
// in ra: Bắt đầu | Kết quả: 30 | Kết thúc
```

```js
console.log('Bắt đầu');
setTimeout(() => console.log('Tác vụ bất đồng bộ'), 100);
console.log('Kết thúc');
// in ra: Bắt đầu | Kết thúc | Tác vụ bất đồng bộ
```

Code JavaScript chạy trên **một call stack**. Nếu gọi API hay đọc file theo kiểu chờ tại chỗ, cả chương trình đứng và giao diện đóng băng. Vì vậy việc chờ được giao cho môi trường; xong thì callback được xếp hàng và **event loop** đưa lên stack. Cơ chế đầy đủ: [Event loop](20-event-loop.md).

## 2. Callback

```js
function doSomethingAsync(callback) {
  setTimeout(() => callback(null, 'Kết quả đã sẵn sàng'), 10);
}
doSomethingAsync((err, result) => console.log(result)); // Kết quả đã sẵn sàng
```

Quy ước Node: **error-first** `(err, data)`.

Vấn đề khi lồng nhau (*callback hell*):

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

Khó đọc, lỗi phải xử lý ở từng tầng, và bạn trao quyền gọi cho bên khác (gọi hai lần? không gọi?). Promise giải quyết cả ba.

## 3. Promise và ba trạng thái

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> fulfilled: resolve(value)
    pending --> rejected: reject(reason) hoặc throw
```

| Trạng thái | Ý nghĩa |
|---|---|
| **pending** | Chưa có kết quả |
| **fulfilled** | Thành công, có `value` |
| **rejected** | Thất bại, có `reason` (nên là `Error`) |

Đã **settled** (fulfilled hoặc rejected) thì không đổi nữa.

```js
const p = new Promise((resolve, reject) => {
  console.log('executor chạy ngay');
  resolve('lần 1');
  resolve('lần 2');               // bị bỏ qua
  reject(new Error('bỏ qua'));
});
console.log('sau new');
p.then((v) => console.log(v));
// in ra: executor chạy ngay | sau new | lần 1
```

```js
console.log(new Promise(() => {})); // Promise { <pending> }
console.log(Promise.resolve(1)); // Promise { 1 }
```

> [!note] resolved không đồng nghĩa fulfilled
> `resolve(otherPromise)` khóa promise theo promise kia. Nó đã "resolved" nhưng có thể vẫn pending, và có thể kết thúc bằng reject.

## 4. then, catch, finally

```js
const load = (ok) => new Promise((resolve, reject) => {
  setTimeout(() => ok ? resolve('Dữ liệu đã tải') : reject(new Error('Lỗi tải dữ liệu')), 10);
});

load(true)
  .then((v) => console.log('Thành công:', v))
  .catch((e) => console.log('Lỗi:', e.message))
  .finally(() => console.log('Hoàn tất'));
// in ra: Thành công: Dữ liệu đã tải | Hoàn tất
```

| Method | Callback nhận | Ghi chú |
|---|---|---|
| `then(onOk, onErr?)` | value hoặc reason | |
| `catch(onErr)` | reason | Bằng `then(undefined, onErr)` |
| `finally(fn)` | không gì | Giữ nguyên kết quả, trừ khi `fn` ném lỗi |

`then(a, b)`: `b` **không** bắt lỗi do `a` ném ra; `.then(a).catch(b)` thì có.

```js
Promise.resolve()
  .then(() => { throw new Error('từ then'); }, () => console.log('không chạy'))
  .catch((e) => console.log(e.message)); // từ then
```

## 5. Quy tắc nối chuỗi

Trong `then`/`catch`:

| Callback | Promise mới |
|---|---|
| `return value` | fulfilled với `value` |
| `return promise` | theo promise đó |
| `throw err` | rejected với `err` |
| Không return | fulfilled với `undefined` |

```js
Promise.resolve(1)
  .then((x) => x + 1)
  .then((x) => new Promise((r) => setTimeout(() => r(x * 10), 10)))
  .then((x) => { console.log(x); throw new Error('giữa chừng'); })
  .then(() => console.log('bị bỏ qua'))
  .catch((e) => { console.log(e.message); return 'phục hồi'; })
  .then((v) => console.log(v));
// in ra: 20 | giữa chừng | phục hồi
```

❌ Quên `return` làm chuỗi không chờ:

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
Promise.resolve()
  .then(() => { sleep(20).then(() => console.log('bước 1')); })
  .then(() => console.log('bước 2'));
// in ra: bước 2 | bước 1
```

## 6. Kết hợp nhiều promise

| Hàm | Fulfill khi | Reject khi | Dùng khi |
|---|---|---|---|
| `Promise.all` | Tất cả fulfill (mảng theo thứ tự input) | Cái reject **đầu tiên** | Cần đủ mọi kết quả |
| `Promise.allSettled` | Tất cả xong | Không | Muốn biết từng kết quả |
| `Promise.race` | Cái settle đầu tiên fulfill | Cái settle đầu tiên reject | Cạnh tranh, timeout |
| `Promise.any` | Cái fulfill đầu tiên | Tất cả reject (`AggregateError`) | Nguồn dự phòng |

```js
const after = (ms, v, fail) => new Promise((res, rej) => setTimeout(() => (fail ? rej : res)(v), ms));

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

Promise **không tự hủy**: khi `all` reject hay `race` xong, các việc còn lại vẫn chạy. Muốn dừng dùng [AbortController](21-async-await-concurrency.md#5-hủy-bằng-abortcontroller).

## 7. Chuyển callback thành promise

```js
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function promisify(fn) {
  return (...args) => new Promise((resolve, reject) => {
    fn(...args, (err, data) => (err ? reject(err) : resolve(data)));
  });
}
const legacy = (x, cb) => setTimeout(() => cb(null, x * 2), 10);
promisify(legacy)(21).then(console.log); // 42
```

Node có sẵn `util.promisify` và `node:fs/promises`, `node:timers/promises`.

**Promise.withResolvers** (ES2024) khi cần resolve từ bên ngoài executor:

```js
const { promise, resolve } = Promise.withResolvers();
setTimeout(() => resolve('xong'), 10);
promise.then(console.log); // xong
```

## 8. Lỗi thường gặp

```js
// ❌ bọc promise trong new Promise (explicit construction antipattern)
const bad = () => new Promise((res, rej) => { fetchData().then(res).catch(rej); });
// ✅
const good = () => fetchData();

// ❌ executor async: lỗi ném ra không làm promise reject
new Promise(async (resolve) => { await step(); resolve(); });

// ❌ quên bắt lỗi
save();
// ✅
save().catch(report);
```

## 9. Câu hỏi phỏng vấn

> [!question]- Promise có những trạng thái nào?
> pending, fulfilled, rejected. Chỉ chuyển một lần từ pending.

> [!question]- Vì sao Promise tốt hơn callback?
> Nối chuỗi phẳng, lỗi lan tự động tới `catch`, đảm bảo callback gọi một lần và luôn bất đồng bộ, kết hợp được.

> [!question]- Tự viết `Promise.all`
> ```js
> const all = (items) => new Promise((resolve, reject) => {
>   const out = [];
>   let left = 0;
>   let index = 0;
>   for (const item of items) {
>     const i = index++;
>     left++;
>     Promise.resolve(item).then((v) => {
>       out[i] = v;
>       if (--left === 0) resolve(out);
>     }, reject);
>   }
>   if (index === 0) resolve(out);
> });
> all([1, Promise.resolve(2)]).then(console.log); // [ 1, 2 ]
> ```

## Tham khảo

- [MDN: Using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises)
- [MDN: Promise](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise)

---

- Trước đó: [Xử lý lỗi](18-error-handling.md)
- Tiếp theo: [Event loop](20-event-loop.md)
