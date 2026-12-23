---
title: "Xử lý lỗi"
status: done
---

# Xử lý lỗi

> [!summary] Tóm tắt 30 giây
> - `throw` được mọi giá trị, nhưng hãy luôn ném **`Error`** để có stack trace.
> - `try/catch` chỉ bắt lỗi **đồng bộ** hoặc promise được **`await`**.
> - Bọc lỗi kèm `{ cause }` để không mất nguyên nhân.
> - Chỉ `catch` khi **làm được gì đó** với lỗi; còn lại để nó đi lên.

## Mục lục

- [1. try, catch, finally](#1-try-catch-finally)
- [2. Đối tượng Error](#2-đối-tượng-error)
- [3. Lỗi tùy chỉnh và cause](#3-lỗi-tùy-chỉnh-và-cause)
- [4. Lỗi bất đồng bộ](#4-lỗi-bất-đồng-bộ)
- [5. Bắt lỗi toàn cục](#5-bắt-lỗi-toàn-cục)
- [6. Trả lỗi như giá trị](#6-trả-lỗi-như-giá-trị)
- [7. Nguyên tắc và lỗi thường gặp](#7-nguyên-tắc-và-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. try, catch, finally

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
console.log(run(false));
console.log(run(true));
// in ra: finally | ok | finally | hỏng
```

`finally` chạy kể cả khi `return`. ❌ `return` trong `finally` **nuốt** lỗi và ghi đè kết quả:

```js
function bad() {
  try { throw new Error('mất'); }
  finally { return 'nuốt'; }
}
console.log(bad()); // nuốt
```

`catch` không cần biến (ES2019): `catch { ... }`.

## 2. Đối tượng Error

| Loại | Khi nào |
|---|---|
| `Error` | Chung |
| `TypeError` | Sai kiểu, gọi thứ không phải hàm |
| `RangeError` | Ngoài phạm vi, tràn stack |
| `ReferenceError` | Tên không tồn tại, TDZ |
| `SyntaxError` | Parse hỏng (`JSON.parse`) |
| `URIError` | `decodeURIComponent` sai |
| `AggregateError` | Gom nhiều lỗi (`Promise.any`) |
| `DOMException` | API web: `AbortError`, `TimeoutError`, `DataCloneError` |

```js
const e = new RangeError('quá lớn');
console.log(e.name, e.message); // RangeError quá lớn
console.log(e instanceof Error, typeof e.stack); // true string
console.log(Error.isError(e), Error.isError({ message: 'giả' })); // true false
```

`Error.isError` (ES2026) đúng cả với error từ realm khác, nơi `instanceof` sai.

```js
try {
  throw 'chuỗi';           // ❌ không stack, không name
} catch (e) {
  console.log(e.message, typeof e); // undefined string
}
```

Vì có thể nhận bất kỳ giá trị nào, chuẩn hóa ở biên:

```js
const toError = (x) => (Error.isError(x) ? x : new Error(String(x), { cause: x }));
console.log(toError('oops').message); // oops
```

## 3. Lỗi tùy chỉnh và cause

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
console.log(`${err.name}: ${err.status}`); // NotFoundError: 404
```

**Error cause** (ES2022):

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

Bắt đúng loại, ném lại loại khác:

```js
function handle(e) {
  if (e instanceof TypeError) return 'bug';
  throw e;
}
try { handle(new RangeError('x')); } catch (e) { console.log(e.name); } // RangeError
```

## 4. Lỗi bất đồng bộ

```js
const fail = async () => { throw new Error('async'); };

(async () => {
  try {
    await fail();                 // ✅ có await
  } catch (e) {
    console.log('bắt được', e.message);
  }

  await fail().catch((e) => console.log('catch', e.message));
})();
// in ra: bắt được async | catch async
```

| Tình huống | `try/catch` bọc ngoài bắt được? |
|---|---|
| Hàm đồng bộ ném | ✓ |
| `await promise` bị reject | ✓ |
| `return promise` (không await) trong `try` | ✗ |
| Callback của `setTimeout`, event | ✗ |
| Promise quên `await` | ✗ (unhandled rejection) |

Chạy nhiều việc và gom lỗi:

```js
(async () => {
  const results = await Promise.allSettled([Promise.resolve(1), Promise.reject(new Error('b'))]);
  console.log(results.map((r) => r.status)); // [ 'fulfilled', 'rejected' ]
  const errors = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
  const agg = new AggregateError(errors, 'một số việc hỏng');
  console.log(agg.errors.length); // 1
})();
```

**Promise.try** (ES2025) đưa cả lỗi đồng bộ vào chuỗi promise:

```js
Promise.try(() => JSON.parse('{')).catch((e) => console.log(e.name)); // SyntaxError
```

## 5. Bắt lỗi toàn cục

Chỉ để **ghi log và kết thúc gọn**, không để tiếp tục chạy như chưa có gì.

```js
// Node.js
process.on('uncaughtException', (err) => {
  console.error(err);
  process.exit(1);            // trạng thái không còn đáng tin
});
process.on('unhandledRejection', (reason) => { throw reason; });
```

```js
// Browser
window.addEventListener('error', (e) => report(e.error));
window.addEventListener('unhandledrejection', (e) => report(e.reason));
```

Từ Node 15, unhandled rejection làm process thoát theo mặc định. React dùng **Error Boundary** cho lỗi khi render (không bắt lỗi trong event handler hay async).

## 6. Trả lỗi như giá trị

Lỗi **dự kiến được** (validate, không tìm thấy) có thể trả về thay vì ném:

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

| | `throw` | Trả kết quả |
|---|---|---|
| Hợp với | Lỗi bất ngờ, không xử lý tại chỗ | Nhánh nghiệp vụ bình thường |
| Người gọi quên xử lý | Lỗi nổi lên | Dễ bị bỏ qua |
| TypeScript mô tả được | Không | Có (union) |

## 7. Nguyên tắc và lỗi thường gặp

```js
// ❌ nuốt lỗi
try { save(); } catch (e) {}

// ❌ log rồi đi tiếp như thành công
try { await pay(); } catch (e) { console.log(e); }
sendReceipt();

// ✅ xử lý hoặc ném lại kèm ngữ cảnh
try {
  await pay();
} catch (e) {
  throw new Error(`Thanh toán đơn ${orderId} thất bại`, { cause: e });
}
```

- Phân biệt lỗi **vận hành** (mạng, timeout: retry, báo người dùng) và lỗi **lập trình** (bug: sửa code).
- Không gửi stack trace cho client.
- Dọn tài nguyên trong `finally` (hoặc `using` khi runtime hỗ trợ).

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao `try/catch` không bắt lỗi trong `setTimeout`?
> Callback chạy sau, trên call stack mới, khi khối `try` đã kết thúc.

> [!question]- Khác nhau giữa `return p` và `return await p` trong `try`?
> `return p` trả promise ra ngoài trước khi nó reject nên `catch` không bắt. `return await p` chờ tại chỗ.

> [!question]- Tạo custom error đúng cách?
> `class X extends Error`, đặt `name`, truyền `options` cho `super` để giữ `cause`.

## Tham khảo

- [MDN: Error](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error)
- [MDN: Control flow and error handling](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Control_flow_and_error_handling)
- [Node.js: Errors](https://nodejs.org/api/errors.html)

---

- Trước đó: [JSON](17-json-serialization.md)
- Tiếp theo: [Callback và Promise](19-callbacks-promises.md)
