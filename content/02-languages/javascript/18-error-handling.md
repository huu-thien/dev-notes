---
title: "Xử lý lỗi"
status: done
---

# Xử lý lỗi

> [!summary] Tóm tắt
> - `throw` ném được mọi giá trị, nhưng luôn ném **`Error`** (hoặc lớp con) vì chỉ `Error` mang `stack`, `name`, `message`.
> - `try/catch` chỉ bắt lỗi xảy ra **trong lúc khối try đang chạy**. Callback chạy sau, và promise chưa được `await`, đều nằm ngoài phạm vi đó.
> - Bọc lỗi kèm `{ cause }` để giữ nguyên nhân gốc, không mất stack trace của lỗi bên dưới.
> - Chỉ `catch` khi có việc để làm với lỗi (retry, fallback, thêm ngữ cảnh, báo người dùng). Nếu không, để lỗi đi tiếp.

## Mục lục

- [1. try, catch, finally](#1-try-catch-finally)
- [2. Error và stack trace](#2-error-và-stack-trace)
- [3. Lỗi tùy chỉnh và cause](#3-lỗi-tùy-chỉnh-và-cause)
- [4. Lỗi bất đồng bộ](#4-lỗi-bất-đồng-bộ)
- [5. Lỗi không được bắt](#5-lỗi-không-được-bắt)
- [6. Trả lỗi như giá trị](#6-trả-lỗi-như-giá-trị)
- [7. Nguyên tắc và lỗi thường gặp](#7-nguyên-tắc-và-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. try, catch, finally

Khi `throw` chạy, engine rời các khối đang mở theo thứ tự từ trong ra ngoài. Mỗi khối `finally` trên đường đi được chạy, rồi lỗi đi tới `catch` gần nhất. Nếu không có `catch` nào, lỗi thoát khỏi hàm và đi lên call stack.

```js
function run(fail) {
  try {
    if (fail) throw new Error('hỏng');
    return 'ok';
  } catch (e) {
    return e.message;
  } finally {
    console.log('finally');
  }
}
console.log(run(false)); // finally | ok
console.log(run(true));  // finally | hỏng
```

`finally` chạy cả khi có `return`, vì `return` cũng là một lần thoát khỏi khối. Giá trị trả về được ghi nhận trước, rồi `finally` chạy, rồi hàm thực sự trả về.

`return` trong `finally` ghi đè mọi thứ, kể cả lỗi đang bay. Đây là cách nuốt lỗi âm thầm:

```js
function bad() {
  try { throw new Error('mất'); }
  finally { return 'nuốt'; }
}
console.log(bad()); // nuốt: lỗi không còn tồn tại
```

Không đặt `return` trong `finally`. Dùng `finally` chỉ để dọn tài nguyên.

`catch` không cần biến (ES2019), khi không dùng đến lỗi: `catch { ... }`.

## 2. Error và stack trace

`new Error(message)` ghi lại **stack trace** ngay lúc object được tạo, không phải lúc bị ném. Đó là lý do lỗi tạo ở một hàm được ném từ hàm khác vẫn có vị trí đúng của chỗ `new Error`.

```js
function parse(text) { return new Error('chỗ tạo lỗi'); }
const e = parse('x');
console.log(e.stack.split('\n')[1].includes('parse')); // true
```

Các lớp lỗi chuẩn:

| Loại | Khi nào |
|---|---|
| `Error` | Lỗi chung, dùng làm lớp cha |
| `TypeError` | Sai kiểu: gọi thứ không phải hàm, đọc property của `undefined` |
| `RangeError` | Ngoài phạm vi: số quá lớn, tràn stack (`Maximum call stack size exceeded`) |
| `ReferenceError` | Tên không tồn tại, hoặc truy cập `let` trước khi khai báo (TDZ) |
| `SyntaxError` | Cú pháp hỏng, ví dụ khi `JSON.parse` |
| `URIError` | `decodeURIComponent` với chuỗi `%` không hợp lệ |
| `AggregateError` | Gom nhiều lỗi (`Promise.any`) vào thuộc tính `errors` |
| `DOMException` | Lỗi của Web API: `AbortError`, `TimeoutError`, `DataCloneError` |

```js
const e = new RangeError('quá lớn');
console.log(e.name, e.message); // RangeError quá lớn
console.log(e instanceof Error, typeof e.stack); // true string
```

`instanceof` dựa trên prototype chain của **một realm** (một global environment). Lỗi tạo từ iframe hay `vm` khác realm sẽ không thỏa `instanceof Error`. `Error.isError` (ES2026) kiểm tra đúng điều đó:

```js
const e = new RangeError('quá lớn');
console.log(Error.isError(e), Error.isError({ message: 'giả' })); // true false
```

Khi `throw` một giá trị không phải Error, không có stack và `name`:

```js
try {
  throw 'chuỗi';
} catch (e) {
  console.log(e.message, typeof e); // undefined string
}
```

Vì lỗi có thể là bất kỳ giá trị nào, chuẩn hóa ở biên (nơi nhận lỗi từ thư viện, từ `catch` chung):

```js
const toError = (x) => (Error.isError(x) ? x : new Error(String(x), { cause: x }));
console.log(toError('oops').message); // oops
```

## 3. Lỗi tùy chỉnh và cause

Lớp con của `Error` giúp `catch` phân biệt được lỗi nghiệp vụ với lỗi bug:

```js
class NotFoundError extends Error {
  name = 'NotFoundError';
  constructor(resource, id, options) {
    super(`${resource} ${id} không tồn tại`, options);
    this.resource = resource;
    this.status = 404;
  }
}

const err = new NotFoundError('User', 7);
console.log(err.message); // User 7 không tồn tại
console.log(err instanceof NotFoundError, err instanceof Error); // true true
```

Trường `name` cần đặt thủ công, vì `Error.prototype.name` mặc định là `'Error'`. Trên V8 (Node, Chrome), dòng đầu của `stack` đọc `name` khi stack được format, nên `NotFoundError: User 7 ...` hiển thị đúng dù field được gán sau `super()` (đã kiểm trên Node v26.15.1). Đặt `name` rõ ràng là cách không phụ thuộc chi tiết engine.

**Error cause** (ES2022) nối lỗi cấp thấp vào lỗi cấp cao, không làm mất thông tin gốc:

```js
function loadConfig(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('Cấu hình không đọc được', { cause: e });
  }
}
try {
  loadConfig('{');
} catch (e) {
  console.log(e.message, '|', e.cause.name); // Cấu hình không đọc được | SyntaxError
}
```

Nếu viết `throw new Error(e.message)`, stack trace gốc và loại lỗi bị mất. Với `cause`, log đầy đủ vẫn đi kèm chuỗi nguyên nhân.

Bắt có chọn lọc: bắt đúng loại mình xử lý được, còn lại ném lại nguyên vẹn:

```js
function handle(e) {
  if (e instanceof TypeError) return 'bug';
  throw e;
}
try { handle(new RangeError('x')); } catch (e) { console.log(e.name); } // RangeError
```

## 4. Lỗi bất đồng bộ

Callback và promise chạy sau, khi khối `try` đã kết thúc. Muốn bắt lỗi, phải `await` trong khối `try`, hoặc gắn `catch` vào promise:

```js
const fail = async () => { throw new Error('async'); };

(async () => {
  try {
    await fail();                       // ✅ await nằm trong try
  } catch (e) {
    console.log('bắt được', e.message); // bắt được async
  }
  await fail().catch((e) => console.log('catch', e.message)); // catch async
})();
```

| Tình huống | `try/catch` bao quanh có bắt được? |
|---|---|
| Hàm đồng bộ ném lỗi | Có |
| `await promise` bị reject | Có |
| `return promise` (không `await`) trong `try` | Không: promise trả ra ngoài trước khi reject |
| Callback của `setTimeout`, event listener | Không: chạy trên stack khác, sau khi `try` đã kết thúc |
| Promise bị reject mà không `await` và không `catch` | Không: đó là unhandled rejection |

Gom lỗi từ nhiều việc độc lập:

```js
(async () => {
  const results = await Promise.allSettled([Promise.resolve(1), Promise.reject(new Error('b'))]);
  console.log(results.map((r) => r.status)); // [ 'fulfilled', 'rejected' ]
  const errors = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
  const agg = new AggregateError(errors, 'một số việc hỏng');
  console.log(agg.errors.length); // 1
})();
```

`Promise.try` (ES2025) đưa lỗi đồng bộ của một hàm vào chuỗi promise, để không cần viết hai nhánh xử lý:

```js
Promise.try(() => JSON.parse('{')).catch((e) => console.log(e.name)); // SyntaxError
```

## 5. Lỗi không được bắt

Một lỗi không được bắt sẽ làm hỏng trạng thái của chương trình nếu chương trình tiếp tục. Các hook toàn cục chỉ để **ghi log và kết thúc gọn**, không để tiếp tục như chưa có chuyện gì:

```js
// Node.js
process.on('uncaughtException', (err) => {
  console.error(err);
  process.exit(1);     // trạng thái bên trong không còn đáng tin
});
process.on('unhandledRejection', (reason) => { throw reason; });
```

Node phát hiện unhandled rejection khi một promise bị reject mà chưa có handler, và kiểm tra việc này sau khi microtask queue của lượt đó rỗng. Từ Node 15, lỗi này làm process thoát theo mặc định. Điều này là chủ ý: một promise bị bỏ rơi có thể là bug làm dữ liệu sai âm thầm.

```js
// Browser
window.addEventListener('error', (e) => report(e.error));
window.addEventListener('unhandledrejection', (e) => report(e.reason));
```

Trong React, **Error Boundary** bắt lỗi khi render và trong lifecycle, nhưng không bắt lỗi trong event handler hay trong code async. Những chỗ đó phải tự `try/catch`.

## 6. Trả lỗi như giá trị

Lỗi **dự kiến được** (input sai, không tìm thấy bản ghi) là một nhánh nghiệp vụ, không phải bất thường. Trả kết quả có cấu trúc thay vì ném:

```js
function parseAge(s) {
  const n = Number(s);
  return Number.isInteger(n) && n >= 0
    ? { ok: true, value: n }
    : { ok: false, error: 'tuổi không hợp lệ' };
}
const r = parseAge('-1');
console.log(r.ok ? r.value : r.error); // tuổi không hợp lệ
```

| | `throw` | Trả kết quả có cấu trúc |
|---|---|---|
| Phù hợp với | Bug, lỗi hệ thống, lỗi không xử lý tại chỗ | Nhánh nghiệp vụ bình thường |
| Người gọi quên xử lý | Lỗi nổi lên và được log | Dễ bị bỏ qua, giá trị sai đi tiếp |
| TypeScript mô tả được | Không | Có (union type, bắt buộc kiểm tra) |

Chọn kiểu nào thì nhất quán trong một module. Trộn cả hai kiểu trong cùng một API là nguồn gây nhầm lẫn.

## 7. Nguyên tắc và lỗi thường gặp

```js
// ❌ nuốt lỗi: không ai biết việc lưu đã hỏng
try { save(); } catch (e) {}

// ❌ log rồi đi tiếp như thành công: người dùng nhận biên lai cho đơn chưa thanh toán
try { await pay(); } catch (e) { console.log(e); }
sendReceipt();

// ✅ thêm ngữ cảnh và ném lại, giữ nguyên nhân
try {
  await pay();
} catch (e) {
  throw new Error(`Thanh toán đơn ${orderId} thất bại`, { cause: e });
}
```

- Phân biệt lỗi **vận hành** (mạng chập chờn, timeout: retry có giới hạn, báo người dùng) và lỗi **lập trình** (bug: sửa code, không retry).
- Retry lỗi lập trình chỉ làm tăng số lần lỗi. Retry lỗi mạng mà không có backoff sẽ làm quá tải service đang chậm.
- Không gửi stack trace và chi tiết nội bộ cho client. Log đầy đủ ở server, trả thông điệp chung ra ngoài.
- Dọn tài nguyên trong `finally` (đóng connection, hủy timer). Với object có vòng đời rõ, dùng `using` khi runtime hỗ trợ.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao `try/catch` không bắt lỗi trong `setTimeout`?
> Callback chạy sau, trên một call stack mới, khi khối `try` đã kết thúc và không còn trên stack. Chỉ có cách đặt `try/catch` bên trong callback.

> [!question]- `return p` khác `return await p` trong `try` thế nào?
> `return p` trả promise ra ngoài ngay lập tức, nên khi `p` reject, khối `catch` đã kết thúc và không bắt được. `return await p` giữ hàm lại đến khi `p` xong, nên lỗi rơi vào `catch`.

> [!question]- Tạo custom error đúng cách?
> `class X extends Error`, đặt `name`, và truyền `options` cho `super` để có `cause`. Thêm trường dữ liệu nghiệp vụ (ví dụ `status`) để nơi bắt quyết định được mà không cần parse message.

## Tham khảo

- [MDN: Error](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error)
- [MDN: Control flow and error handling](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Control_flow_and_error_handling)
- [Node.js: Errors](https://nodejs.org/api/errors.html)

---

- Trước đó: [JSON](17-json-serialization.md)
- Tiếp theo: [Callback và Promise](19-callbacks-promises.md)
