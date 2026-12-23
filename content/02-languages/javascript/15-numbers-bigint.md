---
title: "Number, BigInt và Math"
status: done
---

# Number, BigInt và Math

> [!summary] Tóm tắt 30 giây
> - `number` là **double 64-bit** (IEEE 754): `0.1 + 0.2 !== 0.3`.
> - Số nguyên chỉ chính xác đến `Number.MAX_SAFE_INTEGER` (2⁵³ − 1). Lớn hơn dùng `BigInt` hoặc chuỗi.
> - Tiền: tính bằng **số nguyên đơn vị nhỏ nhất**, không dùng số thực.
> - `toFixed` trả **chuỗi** và làm tròn theo giá trị nhị phân thật.

## Mục lục

- [1. Cách viết số](#1-cách-viết-số)
- [2. Sai số dấu phẩy động](#2-sai-số-dấu-phẩy-động)
- [3. Giới hạn](#3-giới-hạn)
- [4. Chuyển đổi và định dạng](#4-chuyển-đổi-và-định-dạng)
- [5. Math](#5-math)
- [6. BigInt](#6-bigint)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Cách viết số

```js
console.log(1_000_000); // 1000000
console.log(0b1010, 0o17, 0xff); // 10 15 255
console.log(1.5e3); // 1500
console.log(1 / 0, -1 / 0, 0 / 0); // Infinity -Infinity NaN
console.log(typeof NaN); // number
```

## 2. Sai số dấu phẩy động

64 bit gồm 1 bit dấu, 11 bit mũ, 52 bit phần định trị. `0.1` trong nhị phân là số vô hạn tuần hoàn nên bị làm tròn.

```js
console.log(0.1 + 0.2); // 0.30000000000000004
console.log(0.1 + 0.2 === 0.3); // false
console.log(Math.abs(0.1 + 0.2 - 0.3) < Number.EPSILON); // true
console.log((1.005).toFixed(2)); // 1.00
console.log(1.005 * 100); // 100.49999999999999
```

`Number.EPSILON` chỉ phù hợp để so số cỡ 1; số lớn cần dung sai tương đối.

```js
const close = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
console.log(close(1e9 + 0.1 + 0.2, 1e9 + 0.3)); // true
```

❌ Tiền bằng số thực. ✅ Số nguyên (đồng, cent), chỉ chia khi hiển thị:

```js
const cents = [10, 20];
console.log(cents.reduce((a, b) => a + b) / 100); // 0.3
```

`Math.sumPrecise` (ES2026) cộng một iterable mà không tích lũy sai số trung gian:

```js
console.log([1e20, 0.1, -1e20].reduce((a, b) => a + b)); // 0
// runtime đã hỗ trợ sumPrecise cho kết quả 0.1
Math.sumPrecise?.([1e20, 0.1, -1e20]);
```

> [!warning] Chưa phải runtime nào cũng có
> Node 26.15 chưa có `Math.sumPrecise` (`typeof` là `'undefined'`); kiểm tra trước khi dùng hoặc polyfill.

Nó không làm `0.1` trở nên chính xác hơn; nó chỉ tránh mất mát khi cộng.

## 3. Giới hạn

```js
console.log(Number.MAX_SAFE_INTEGER); // 9007199254740991
console.log(9007199254740992 === 9007199254740993); // true
console.log(Number.isSafeInteger(2 ** 53)); // false
console.log(Number.MAX_VALUE * 2); // Infinity
console.log(JSON.parse('{"id": 12345678901234567}').id); // 12345678901234568
```

ID 64-bit từ database (ví dụ `bigint` của PostgreSQL) phải truyền dưới dạng **chuỗi** trong JSON.

## 4. Chuyển đổi và định dạng

```js
const a = 123.456;
console.log(String(a), a.toString()); // 123.456 123.456
console.log(a.toFixed(2)); // 123.46
console.log(typeof a.toFixed(2)); // string
console.log(a.toPrecision(4)); // 123.5
console.log((255).toString(16), (5).toString(2)); // ff 101
console.log(Number('12.5'), parseInt('12.5', 10), parseFloat('12.5abc')); // 12.5 12 12.5
console.log(Number.isInteger(5.0), Number.isFinite('5')); // true false
console.log(new Intl.NumberFormat('en-US').format(1234567.891)); // 1,234,567.891
console.log(new Intl.NumberFormat('en-US', { notation: 'compact' }).format(1500000)); // 1.5M
```

Muốn gọi method trên literal nguyên phải viết `(5).toString()` hoặc `5..toString()`.

## 5. Math

```js
console.log(Math.PI.toFixed(4)); // 3.1416
console.log(Math.abs(-5), Math.sign(-5), Math.sqrt(9), Math.cbrt(27)); // 5 -1 3 3
console.log(Math.min(3, 1, 2), Math.max(3, 1, 2)); // 1 3
console.log(Math.min(), Math.max()); // Infinity -Infinity
console.log(Math.hypot(3, 4), Math.log2(8), Math.log10(1000)); // 5 3 3
```

| Hàm | `2.5` | `-2.5` | `-2.7` |
|---|---|---|---|
| `Math.round` | 3 | -2 | -3 |
| `Math.floor` | 2 | -3 | -3 |
| `Math.ceil` | 3 | -2 | -2 |
| `Math.trunc` | 2 | -2 | -2 |

```js
console.log(Math.round(2.5), Math.round(-2.5), Math.floor(-2.5), Math.ceil(-2.7), Math.trunc(-2.7)); // 3 -2 -3 -2 -2
```

`Math.random()` trả số trong `[0, 1)`, **không** dùng cho bảo mật.

```js
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const n = randInt(0, 99);
console.log(n >= 0 && n <= 99); // true
console.log(crypto.randomUUID().length); // 36
```

Token, mật khẩu tạm: `crypto.getRandomValues` hoặc `crypto.randomUUID`.

`Math.clz32`, `Math.imul`, `Math.fround`, `Math.f16round` (ES2025) phục vụ tính toán cấp thấp.

## 6. BigInt

Số nguyên độ lớn tùy ý, hậu tố `n` (ES2020).

```js
const big = 2n ** 64n;
console.log(big); // 18446744073709551616n
console.log(typeof big); // bigint
console.log(7n / 2n, -7n / 2n, 7n % 2n); // 3n -3n 1n
console.log(10n > 9, 10n == 10, 10n === 10); // true true false
console.log(BigInt('9007199254740993')); // 9007199254740993n
console.log(Number(9007199254740993n)); // 9007199254740992
```

Giới hạn:

```js
const tryIt = (f) => { try { f(); } catch (e) { console.log(e.constructor.name); } };
tryIt(() => 1n + 1);            // TypeError
tryIt(() => Math.max(1n, 2n));  // TypeError
tryIt(() => JSON.stringify(1n)); // TypeError
tryIt(() => BigInt(1.5));       // RangeError
```

Serialize BigInt:

```js
console.log(JSON.stringify({ id: 1n }, (k, v) => (typeof v === 'bigint' ? v.toString() : v))); // {"id":"1"}
```

`BigInt` chậm hơn `number` và không hợp cho mật mã đòi hỏi thời gian hằng.

## 7. Câu hỏi phỏng vấn

> [!question]- Vì sao `0.1 + 0.2 !== 0.3`?
> Hệ nhị phân không biểu diễn chính xác các phân số thập phân này; sai số làm tròn cộng dồn.

> [!question]- Lưu tiền thế nào?
> Số nguyên đơn vị nhỏ nhất (hoặc `BigInt`/thư viện decimal), `NUMERIC` trong database, truyền dạng chuỗi khi có thể vượt safe integer.

> [!question]- `Number.isNaN` khác `isNaN`?
> `isNaN` ép sang số trước nên `isNaN('abc')` là `true`; `Number.isNaN` chỉ `true` với đúng `NaN`.

## Tham khảo

- [MDN: Number](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number)
- [MDN: BigInt](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt)
- [MDN: Math](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math)

---

- Trước đó: [String và RegExp](14-strings-regexp.md)
- Tiếp theo: [Date và Temporal](16-date-temporal.md)
