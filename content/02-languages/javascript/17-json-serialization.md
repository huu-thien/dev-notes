---
title: "JSON và serialization"
status: done
---

# JSON và serialization

> [!summary] Tóm tắt 30 giây
> - JSON là **định dạng văn bản**, không phải object JavaScript.
> - Kiểu hợp lệ: object, array, string, number, `true`, `false`, `null`.
> - `JSON.stringify` bỏ `undefined`/function/symbol, đổi `NaN` thành `null`, gọi `toJSON`.
> - Dữ liệu từ ngoài vào phải **validate** sau khi parse.

## Mục lục

- [1. Cú pháp JSON](#1-cú-pháp-json)
- [2. stringify](#2-stringify)
- [3. parse](#3-parse)
- [4. Giữ kiểu dữ liệu](#4-giữ-kiểu-dữ-liệu)
- [5. An toàn](#5-an-toàn)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Cú pháp JSON

So với object literal: key **bắt buộc** nháy kép, chuỗi nháy kép, không trailing comma, không comment, không `undefined`.

```js
const tryParse = (s) => { try { return JSON.parse(s); } catch (e) { return e.name; } };
console.log(tryParse('1')); // 1
console.log(tryParse('"a"')); // a
console.log(tryParse('null')); // null
console.log(tryParse("{'a':1}")); // SyntaxError
console.log(tryParse('{"a":1,}')); // SyntaxError
```

## 2. stringify

`JSON.stringify(value, replacer, space)`.

```js
console.log(JSON.stringify(null)); // null
console.log(JSON.stringify({ a: undefined, b: () => 1, c: Symbol(), d: NaN, e: -0 })); // {"d":null,"e":0}
console.log(JSON.stringify([undefined, () => 1, Infinity])); // [null,null,null]
console.log(JSON.stringify(undefined)); // undefined
console.log(JSON.stringify(new Date(0))); // "1970-01-01T00:00:00.000Z"
console.log(JSON.stringify(new Map([[1, 2]]))); // {}
```

`toJSON` cho object tự quyết định cách serialize:

```js
class Money {
  constructor(cents) { this.cents = cents; }
  toJSON() { return { amount: (this.cents / 100).toFixed(2), currency: 'USD' }; }
}
console.log(JSON.stringify({ total: new Money(1050) })); // {"total":{"amount":"10.50","currency":"USD"}}
```

`replacer` (hàm hoặc danh sách key) và `space`:

```js
const user = { id: 1, password: 'x', name: 'An' };
console.log(JSON.stringify(user, ['id', 'name'])); // {"id":1,"name":"An"}
console.log(JSON.stringify(user, (k, v) => (k === 'password' ? undefined : v))); // {"id":1,"name":"An"}
console.log(JSON.stringify({ a: [1] }, null, 2).split('\n').length); // 5
```

Lỗi: vòng tham chiếu và BigInt ném `TypeError`.

```js
const a = {};
a.self = a;
try { JSON.stringify(a); } catch (e) { console.log(e.constructor.name); } // TypeError
```

## 3. parse

`JSON.parse(text, reviver)`. Reviver chạy từ lá lên gốc; trả `undefined` thì xóa key.

```js
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const data = JSON.parse('{"at":"2026-12-22T00:00:00Z","n":1}', (key, value) =>
  typeof value === 'string' && iso.test(value) ? new Date(value) : value);
console.log(data.at instanceof Date, data.n); // true 1
```

**ES2026 — source text access**: reviver nhận tham số thứ ba chứa văn bản gốc, giữ được số lớn:

```js
const big = JSON.parse('{"id":12345678901234567}', (key, value, ctx) =>
  key === 'id' ? BigInt(ctx.source) : value);
console.log(big.id); // 12345678901234567n
console.log(JSON.stringify({ id: JSON.rawJSON('12345678901234567') })); // {"id":12345678901234567}
```

`JSON.rawJSON` ghi nguyên văn một giá trị primitive khi stringify.

## 4. Giữ kiểu dữ liệu

| Kiểu | Cách truyền thường dùng |
|---|---|
| `Date` | Chuỗi ISO 8601 |
| `BigInt`, ID 64-bit | Chuỗi |
| `Map` | `Object.fromEntries` hoặc mảng cặp |
| `Set` | Mảng |
| Binary | Base64 |

```js
const replacer = (k, v) => (v instanceof Map ? { $map: [...v] } : v);
const reviver = (k, v) => (v?.$map ? new Map(v.$map) : v);
const text = JSON.stringify({ m: new Map([['a', 1]]) }, replacer);
console.log(text); // {"m":{"$map":[["a",1]]}}
console.log(JSON.parse(text, reviver).m.get('a')); // 1
```

Cần sao chép trong cùng tiến trình: dùng `structuredClone`, không đi qua JSON.

**JSON module** (ES2025): `import config from './config.json' with { type: 'json' };`

## 5. An toàn

- ❌ Không dùng `eval` để đọc JSON.
- `JSON.parse` ném lỗi với input hỏng: luôn `try/catch` ở biên.
- Parse thành công **không** có nghĩa dữ liệu đúng hình dạng. Validate bằng schema (Zod, Valibot, JSON Schema).
- `"__proto__"` trong JSON tạo thuộc tính own; nguy hiểm khi sau đó deep merge (xem [prototype pollution](08-objects.md#9-lỗi-thường-gặp)).
- JSON rất lớn chặn event loop; dùng streaming parser hoặc phân trang.
- Nhúng JSON vào `<script>` phải escape `<` thành `\u003c`.

```js
function parseUser(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON hỏng' };
  }
  if (typeof data?.id !== 'number') return { ok: false, error: 'thiếu id' };
  return { ok: true, data };
}
console.log(parseUser('{').error); // JSON hỏng
console.log(parseUser('{"id":"1"}').error); // thiếu id
console.log(parseUser('{"id":1}').ok); // true
console.log(JSON.stringify('</script>').replace(/</g, '\\u003c')); // "\u003c/script>"
```

## 6. Câu hỏi phỏng vấn

> [!question]- JSON khác object literal thế nào?
> JSON là chuỗi theo cú pháp chặt: key nháy kép, ít kiểu hơn, không comment.

> [!question]- Vì sao deep copy bằng JSON nguy hiểm?
> Mất `undefined`, function, symbol; `Date` thành chuỗi; `Map`/`Set` thành `{}`; lỗi với vòng tham chiếu và BigInt.

> [!question]- Xử lý ID lớn thế nào?
> Server trả chuỗi; hoặc dùng reviver với `context.source` (ES2026) để tạo BigInt.

## Tham khảo

- [MDN: JSON](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON)
- [RFC 8259: JSON](https://www.rfc-editor.org/rfc/rfc8259)
- [TC39: JSON.parse source text access](https://github.com/tc39/proposal-json-parse-with-source)

---

- Trước đó: [Date và Temporal](16-date-temporal.md)
- Tiếp theo: [Xử lý lỗi](18-error-handling.md)
