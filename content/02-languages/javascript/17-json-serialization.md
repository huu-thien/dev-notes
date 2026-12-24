---
title: "JSON và serialization"
status: done
---

# JSON và serialization

> [!summary] Tóm tắt
> - JSON là **định dạng văn bản** (RFC 8259), không phải object JavaScript. `JSON.parse` tạo object mới từ chuỗi; `JSON.stringify` tạo chuỗi từ giá trị.
> - Kiểu hợp lệ trong JSON: object, array, string, number hữu hạn, `true`, `false`, `null`. Mọi kiểu khác phải chuyển đổi trước khi lưu.
> - `JSON.stringify` **bỏ** `undefined`, function, symbol trong object; đổi `NaN` và `Infinity` thành `null`; gọi `toJSON` nếu có.
> - Dữ liệu từ bên ngoài phải **validate** sau khi parse. Parse thành công không có nghĩa dữ liệu đúng hình dạng.

## Mục lục

- [1. Cú pháp JSON](#1-cú-pháp-json)
- [2. stringify: các bước bên trong](#2-stringify-các-bước-bên-trong)
- [3. parse và reviver](#3-parse-và-reviver)
- [4. Giữ kiểu dữ liệu](#4-giữ-kiểu-dữ-liệu)
- [5. An toàn](#5-an-toàn)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Cú pháp JSON

JSON chặt hơn object literal của JavaScript: key phải có nháy kép, chuỗi phải nháy kép, không có trailing comma, không có comment, không có `undefined`.

```js
const tryParse = (s) => { try { return JSON.parse(s); } catch (e) { return e.name; } };
console.log(tryParse('1')); // 1
console.log(tryParse('"a"')); // a
console.log(tryParse('null')); // null
console.log(tryParse("{'a':1}")); // SyntaxError: nháy đơn
console.log(tryParse('{"a":1,}')); // SyntaxError: trailing comma
```

Lý do JSON chặt là để bộ parse đơn giản, nhanh, và cho kết quả giống nhau ở mọi ngôn ngữ. Một parser cho phép comment hay nháy đơn sẽ khác nhau giữa các thư viện, và cùng một payload có thể được hiểu khác nhau ở hai đầu.

## 2. stringify: các bước bên trong

`JSON.stringify(value, replacer, space)` làm việc theo từng property, với thứ tự cố định:

1. Nếu giá trị có `toJSON`, gọi nó. `Date` có `toJSON` trả về chuỗi ISO.
2. Nếu có `replacer` là hàm, gọi `replacer(key, value)` và dùng kết quả.
3. Theo kiểu của kết quả:
   - `null`, `boolean`, `string`, `number` hữu hạn: ghi ra.
   - `NaN`, `Infinity`: ghi `null`.
   - `BigInt`: ném `TypeError`.
   - Object, array: recursion.
   - `undefined`, function, symbol: **bỏ qua** trong object, ghi `null` trong array, và trả về `undefined` nếu là giá trị gốc.

```js
console.log(JSON.stringify({ a: undefined, b: () => 1, c: Symbol(), d: NaN, e: -0 })); // {"d":null,"e":0}
console.log(JSON.stringify([undefined, () => 1, Infinity])); // [null,null,null]
console.log(JSON.stringify(undefined)); // undefined: không phải chuỗi
console.log(JSON.stringify(new Date(0))); // "1970-01-01T00:00:00.000Z"
console.log(JSON.stringify(new Map([[1, 2]]))); // {}: Map không có own property nào
```

Hai điều dễ bị bỏ sót:

- `-0` ghi thành `0`, vì JSON không phân biệt `-0`.
- Thứ tự key: các key kiểu số nguyên (theo thứ tự tăng dần) đứng trước, rồi các key chuỗi theo thứ tự thêm vào. Đừng dựa vào thứ tự key cho logic, nhưng biết điều này giúp đọc diff của payload.

`toJSON` cho phép object tự quyết định dạng serialize, ví dụ để làm tròn tiền hoặc ẩn trường:

```js
class Money {
  constructor(cents) { this.cents = cents; }
  toJSON() { return { amount: (this.cents / 100).toFixed(2), currency: 'USD' }; }
}
console.log(JSON.stringify({ total: new Money(1050) })); // {"total":{"amount":"10.50","currency":"USD"}}
```

`replacer` nhận danh sách key (lọc theo key) hoặc hàm (tùy biến từng giá trị), và `space` định dạng đầu ra:

```js
const user = { id: 1, password: 'x', name: 'An' };
console.log(JSON.stringify(user, ['id', 'name'])); // {"id":1,"name":"An"}
console.log(JSON.stringify(user, (k, v) => (k === 'password' ? undefined : v))); // {"id":1,"name":"An"}
console.log(JSON.stringify({ a: [1] }, null, 2).split('\n').length); // 5
```

Hai lỗi được ném ra, và cả hai cần biết trước khi serialize dữ liệu từ bên ngoài:

```js
const cyclic = {};
cyclic.self = cyclic;
try { JSON.stringify(cyclic); } catch (e) { console.log(e.constructor.name); } // TypeError: circular
```

Vòng tham chiếu làm `stringify` đi vô hạn, nên engine phát hiện và ném lỗi. `BigInt` cũng ném lỗi, vì JSON không có kiểu số nguyên không giới hạn (xem [Number và BigInt](15-numbers-bigint.md)).

## 3. parse và reviver

`JSON.parse(text, reviver)` tạo object từ dưới lên: các giá trị lá được xử lý trước, rồi đến object cha. Reviver nhận `(key, value)`. Trả về `undefined` thì xóa key đó:

```js
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const data = JSON.parse('{"at":"2026-12-22T00:00:00Z","n":1}', (key, value) =>
  typeof value === 'string' && iso.test(value) ? new Date(value) : value);
console.log(data.at instanceof Date, data.n); // true 1
```

Reviver chạy trên **mọi** giá trị, kể cả phần tử mảng, nên điều kiện kiểm tra `key` và kiểu giá trị phải cẩn thận. Với dữ liệu lớn, reviver tốn thêm một lượt duyệt.

**ES2026, source text access**: reviver nhận tham số thứ ba `context.source`, là văn bản gốc của primitive. Nhờ đó parse được số vượt safe integer mà không mất chính xác:

```js
const big = JSON.parse('{"id":12345678901234567}', (key, value, ctx) =>
  key === 'id' ? BigInt(ctx.source) : value);
console.log(big.id); // 12345678901234567n
```

Chiều ngược lại, `JSON.rawJSON` (cùng proposal) ghi nguyên văn một chuỗi số vào đầu ra mà không đi qua `Number`:

```js
console.log(JSON.stringify({ id: JSON.rawJSON('12345678901234567') })); // {"id":12345678901234567}
```

Dùng `rawJSON` chỉ với chuỗi đã biết là JSON hợp lệ. Nó không kiểm tra nội dung.

## 4. Giữ kiểu dữ liệu

JSON chỉ có một bộ kiểu nhỏ. Mọi kiểu khác phải được quy ước thành một dạng trước khi gửi:

| Kiểu | Cách truyền thường dùng |
|---|---|
| `Date` | Chuỗi ISO 8601 (mặc định qua `toJSON`) |
| `BigInt`, ID 64-bit | Chuỗi, hoặc parse bằng reviver với `context.source` |
| `Map` | Mảng cặp `[key, value]`, hoặc `Object.fromEntries` nếu key là chuỗi |
| `Set` | Mảng |
| Dữ liệu nhị phân | Base64 |

Quy ước tự định nghĩa cần một marker để reviver nhận ra:

```js
const replacer = (k, v) => (v instanceof Map ? { $map: [...v] } : v);
const reviver = (k, v) => (v?.$map ? new Map(v.$map) : v);
const text = JSON.stringify({ m: new Map([['a', 1]]) }, replacer);
console.log(text); // {"m":{"$map":[["a",1]]}}
console.log(JSON.parse(text, reviver).m.get('a')); // 1
```

Marker `$map` có thể xung đột với object người dùng tự đặt tên như vậy. Chọn tên khó đụng, hoặc dùng schema rõ ràng.

Sao chép trong cùng một tiến trình, nên dùng `structuredClone`. Nó giữ được `Date`, `Map`, `Set` và vòng tham chiếu, và không đi qua chuỗi. Nó cũng không sao chép được function, và ném lỗi nếu gặp:

```js
const copy = structuredClone({ d: new Date(0), m: new Map([[1, 2]]) });
console.log(copy.d instanceof Date, copy.m.get(1)); // true 2
```

**JSON module** (ES2025): `import config from './config.json' with { type: 'json' };`. Import attribute bắt buộc, để không nạp nhầm file không phải JSON như JavaScript.

## 5. An toàn

- Không dùng `eval` để đọc JSON. `eval` thực thi mọi thứ trong chuỗi, còn `JSON.parse` chỉ đọc dữ liệu.
- `JSON.parse` ném `SyntaxError` với input hỏng. Luôn bọc trong `try/catch` ở biên (request body, file, message queue).
- Parse thành công **không** có nghĩa dữ liệu đúng hình dạng. Validate bằng schema (Zod, Valibot, Ajv với JSON Schema).
- Key `__proto__` trong JSON tạo một property thường (own). Khi sau đó deep merge bằng gán thuộc tính, property đó có thể ghi đè prototype (**prototype pollution**). Khi merge dữ liệu không tin cậy, bỏ qua `__proto__`, `constructor`, `prototype`.
- JSON lớn chặn event loop vì `parse` và `stringify` là đồng bộ. Với payload hàng chục MB, dùng streaming parser hoặc phân trang.
- Nhúng JSON vào HTML `<script>` phải escape `<`, nếu không chuỗi `</script>` trong dữ liệu sẽ đóng thẻ sớm.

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

Hàm `parseUser` chỉ kiểm tra `id`. Trong thực tế, schema phải kiểm tra đầy đủ mọi trường mà code dùng, và kiểu của từng trường.

## 6. Câu hỏi phỏng vấn

> [!question]- JSON khác object literal thế nào?
> JSON là chuỗi văn bản với cú pháp chặt: key và chuỗi phải nháy kép, không comment, không `undefined`, không trailing comma. Ít kiểu hơn: không có `Date`, `Map`, `BigInt`, function.

> [!question]- Vì sao deep copy bằng `JSON.parse(JSON.stringify(x))` nguy hiểm?
> Mất `undefined`, function, symbol; `Date` thành chuỗi; `Map` và `Set` đều thành `{}`; `NaN` thành `null`; vòng tham chiếu và `BigInt` ném lỗi. Dùng `structuredClone` trong cùng tiến trình.

> [!question]- Xử lý ID 64-bit thế nào?
> Server trả về dạng chuỗi. Phía client giữ là chuỗi, hoặc parse bằng reviver dùng `context.source` (ES2026) để tạo `BigInt`. Không để `number` làm tròn âm thầm.

## Tham khảo

- [MDN: JSON](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON)
- [RFC 8259: The JavaScript Object Notation (JSON) Data Interchange Format](https://www.rfc-editor.org/rfc/rfc8259)
- [TC39: JSON.parse source text access (finished, ES2026)](https://github.com/tc39/proposal-json-parse-with-source)

---

- Trước đó: [Date và Temporal](16-date-temporal.md)
- Tiếp theo: [Xử lý lỗi](18-error-handling.md)
