---
title: "Number, BigInt và Math"
status: done
---

# Number, BigInt và Math

> [!summary] Tóm tắt
> - `number` là số thực **double 64-bit** theo IEEE 754. Nó không lưu số thập phân, mà lưu một số nhị phân gần nhất với giá trị đó.
> - Số nguyên được biểu diễn chính xác đến `Number.MAX_SAFE_INTEGER` (2⁵³ − 1). Vượt quá ngưỡng đó, hai số nguyên liền kề có thể trùng nhau.
> - `0.1 + 0.2 !== 0.3` vì làm tròn ở từng số và ở kết quả. Phần 3 trace từng bit của phép cộng.
> - Tiền dùng số nguyên đơn vị nhỏ nhất. `BigInt` cho số nguyên tùy ý độ lớn, nhưng không trộn được với `number` và không đi qua `JSON` trực tiếp.

## Mục lục

- [1. Number là gì](#1-number-là-gì)
- [2. Vì sao 0.1 không chính xác](#2-vì-sao-01-không-chính-xác)
- [3. Trace 0.1 + 0.2](#3-trace-01--02)
- [4. Xử lý sai số](#4-xử-lý-sai-số)
- [5. Số nguyên an toàn](#5-số-nguyên-an-toàn)
- [6. Chuyển đổi và định dạng](#6-chuyển-đổi-và-định-dạng)
- [7. Math](#7-math)
- [8. BigInt](#8-bigint)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Number là gì

Mọi số trong JavaScript (kể cả số nguyên) đều là `number`, tức là double 64-bit theo IEEE 754. Mỗi số gồm ba trường:

| Trường | Số bit | Vai trò |
|---|---|---|
| Sign | 1 | Dấu: 0 là dương, 1 là âm |
| Exponent | 11 | Lũy thừa của 2, có độ lệch 1023 |
| Significand (fraction) | 52 | Phần định trị. Bit đứng đầu luôn là 1 nên không lưu |

Giá trị của một số thường (normal) là:

```text
(-1)^sign × 1.fraction × 2^(exponent − 1023)
```

Vì phần định trị có 53 bit có nghĩa (52 lưu + 1 ngầm định), đây là giới hạn độ chính xác của mọi `number`. Hệ quả: số chỉ chính xác nếu nó biểu diễn được đúng dưới dạng $m \times 2^e$ với $m$ là số nguyên có tối đa 53 bit.

Các giá trị đặc biệt:

```js
console.log(1 / 0, -1 / 0, 0 / 0); // Infinity -Infinity NaN
console.log(NaN === NaN, Object.is(NaN, NaN)); // false true
console.log(-0 === 0, Object.is(-0, 0), 1 / -0); // true false -Infinity
console.log(1_000_000, 0b1010, 0o17, 0xff); // 1000000 10 15 255
```

`-0` tồn tại vì sign là một bit riêng. Nó bằng `0` khi so sánh, nhưng `1 / -0` là `-Infinity`.

## 2. Vì sao 0.1 không chính xác

Hệ nhị phân chỉ biểu diễn đúng các số dạng $m \times 2^e$. `0.1 = 1/10` không có dạng đó, và khai triển nhị phân của nó lặp vô hạn:

```text
0.1 = 0.0001100110011001100110011...   (nhị phân, lặp "0011")
```

Với 52 bit phần định trị, khai triển bị cắt và làm tròn. Giá trị thực được lưu là:

```js
console.log((0.1).toPrecision(25)); // 0.1000000000000000055511151
```

Số đó nằm gần 0.1 nhất có thể, nhưng không bằng 0.1. Bit lưu trữ của `0.1`:

```text
0.1 = 0 01111111011 1001100110011001100110011001100110011001100110011010
      │ └─ exponent 1019 → 2^-4
      └─ sign 0
```

Đây là mức sai số mặc định của mọi số không phải dạng $m \times 2^e$, không phải lỗi của engine.

## 3. Trace 0.1 + 0.2

Ba số cần xét:

```text
0.1 = 0 01111111011 1001100110011001100110011001100110011001100110011010
0.2 = 0 01111111100 1001100110011001100110011001100110011001100110011010
0.3 = 0 01111111101 0011001100110011001100110011001100110011001100110011
```

Phép cộng trong CPU diễn ra theo các bước:

| Bước | Việc làm | Kết quả |
|---|---|---|
| 1 | Tách sign, exponent, significand của hai toán hạng | `0.1` có exponent −4, `0.2` có exponent −3 |
| 2 | Căn chỉnh exponent về số lớn hơn: dịch significand của `0.1` sang phải 1 bit | Hai toán hạng cùng lũy thừa 2⁻³ |
| 3 | Cộng hai significand, giữ thêm bit để không mất độ chính xác | Tổng đúng của hai số đã lưu |
| 4 | Chuẩn hóa về dạng 1.xxx × 2^e | Exponent −2 |
| 5 | Làm tròn về 52 bit phần định trị | Xem bên dưới |

Tổng đúng của hai số đã lưu là:

```text
0.3000000000000000166533453693773481063544750213623046875
```

Hai số double liền kề quanh 0.3 là:

```text
0.299999999999999988897769753748...   (bit cuối 1, đây là 0.3 mà bạn gõ)
0.300000000000000044408920985006...   (bit cuối 0)
```

Tổng đúng nằm **chính giữa** hai số này. Quy tắc làm tròn mặc định của IEEE 754 (round-half-to-even) chọn số có bit cuối bằng 0. Đó là `0.30000000000000004`, không phải `0.3`.

```js
console.log(0.1 + 0.2); // 0.30000000000000004
console.log(0.1 + 0.2 === 0.3); // false
console.log((0.1 + 0.2).toPrecision(20)); // 0.30000000000000004441
```

Hai bit cuối khác nhau giữa kết quả và `0.3`:

```text
0.1 + 0.2  …0100   (bit cuối 00)
0.3        …0011   (bit cuối 11)
```

Phép cộng của hai số thập phân "đẹp" vẫn sai vì mỗi toán hạng đã sai sẵn từ bước lưu trữ. Nhân và chia cũng sai theo cách tương tự: `0.3 / 0.1` là `2.9999999999999996`.

## 4. Xử lý sai số

`Number.EPSILON` là khoảng cách giữa 1 và số double kế tiếp (2⁻⁵²). Nó chỉ phù hợp để so sánh số có độ lớn xấp xỉ 1. Với số lớn hơn, khoảng cách giữa các double tăng theo độ lớn, nên dùng dung sai tương đối:

```js
const close = (a, b, rel = 1e-9) =>
  Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
console.log(close(0.1 + 0.2, 0.3)); // true
console.log(close(1e9 + 0.1 + 0.2, 1e9 + 0.3)); // true
```

Làm tròn để hiển thị và làm tròn để tính toán là hai việc khác nhau:

```js
console.log((1.005).toFixed(2)); // 1.00, vì 1.005 thật là 1.00499999999999989...
console.log(1.005 * 100); // 100.49999999999999
console.log(Math.round(1.005 * 100) / 100); // 1
```

`toFixed` làm tròn theo giá trị nhị phân thật, nên `1.005` ra `1.00` dù người đọc mong đợi `1.01`. Muốn làm tròn theo quy tắc thập phân, dùng `Intl.NumberFormat` với `roundingMode` (hoặc bỏ khỏi `number` và dùng thư viện decimal).

**Tiền** không được lưu bằng `number` thập phân. Lưu số nguyên đơn vị nhỏ nhất (đồng, cent), cộng trừ bằng số nguyên, chỉ chia khi hiển thị:

```js
const cents = [1050, 2020, 399];
const total = cents.reduce((a, b) => a + b, 0);  // 3469, luôn chính xác
console.log(total / 100); // 34.69
```

Số nguyên vẫn chính xác khi nằm trong safe integer (xem mục 5). Với tiền lớn hơn ngưỡng đó, dùng `BigInt` hoặc kiểu decimal của database (`NUMERIC`).

## 5. Số nguyên an toàn

Số nguyên được biểu diễn chính xác khi nằm trong dải mà 53 bit có nghĩa đủ chứa. Đến 2⁵³, mọi số nguyên đều biểu diễn được. Từ 2⁵³ trở lên, khoảng cách giữa hai double liền kề là 2, nên số lẻ không lưu được:

```js
console.log(Number.MAX_SAFE_INTEGER); // 9007199254740991, tức 2^53 - 1
console.log(2 ** 53 + 1 === 2 ** 53); // true: 2^53 + 1 không biểu diễn được
console.log(2 ** 53 + 2 === 2 ** 53 + 1); // false: số chẵn vẫn lưu được
console.log(Number.isSafeInteger(2 ** 53)); // false
```

Vì vậy hai số nguyên khác nhau có thể bị gộp thành một:

```js
console.log(9007199254740992 === 9007199254740993); // true
```

Điều này xảy ra ở mọi lúc parse, không chỉ khi tính toán. JSON là ví dụ phổ biến: JSON chuẩn không giới hạn độ lớn số, nhưng `JSON.parse` vẫn tạo `number`:

```js
console.log(JSON.parse('{"id": 12345678901234567}').id); // 12345678901234568
```

ID 64-bit (ví dụ `bigint` của PostgreSQL, Snowflake ID) phải truyền dưới dạng **chuỗi** trong JSON, hoặc parse thành `BigInt` (xem mục 8).

## 6. Chuyển đổi và định dạng

```js
console.log(String(123.456), (123.456).toString()); // 123.456 123.456
console.log((123.456).toFixed(2)); // 123.46
console.log(typeof (123.456).toFixed(2)); // string
console.log((255).toString(16), (5).toString(2)); // ff 101
console.log(Number(' 12 '), Number('12px'), Number('')); // 12 NaN 0
console.log(parseInt('12.5', 10), parseFloat('12.5abc')); // 12 12.5
console.log(parseInt('08'), Number.isInteger(5.0), Number.isFinite('5')); // 8 true false
```

Khác biệt cần nhớ:

| Cách | Khi chuỗi là `'12px'` | Khi chuỗi là `''` |
|---|---|---|
| `Number(s)` | `NaN` | `0` |
| `parseInt(s, 10)` | `12` | `NaN` |

`Number.isFinite` không ép kiểu, còn `isFinite` (toàn cục) có ép kiểu, nên `isFinite('5')` là `true`. Dùng bản `Number.*` để tránh bất ngờ.

Định dạng cho người đọc:

```js
console.log(new Intl.NumberFormat('en-US').format(1234567.891)); // 1,234,567.891
console.log(new Intl.NumberFormat('en-US', { notation: 'compact' }).format(1500000)); // 1.5M
console.log(new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(1234567)); // 1.234.567 ₫
```

## 7. Math

```js
console.log(Math.abs(-5), Math.sign(-5), Math.sqrt(9), Math.cbrt(27)); // 5 -1 3 3
console.log(Math.min(3, 1, 2), Math.max(3, 1, 2)); // 1 3
console.log(Math.min(), Math.max()); // Infinity -Infinity
console.log(Math.hypot(3, 4), Math.log2(8), Math.log10(1000)); // 5 3 3
```

`Math.min()` không có đối số trả `Infinity` vì đó là đơn vị trung tính của phép min. Đây là lý do khi tìm min của mảng rỗng, bạn nhận `Infinity` thay vì lỗi.

`Math.round` làm tròn về phía `+Infinity` khi đúng nửa, nên khác `Math.trunc` và `Math.floor` khi số âm:

| Hàm | `2.5` | `-2.5` | `-2.7` |
|---|---|---|---|
| `Math.round` | 3 | -2 | -3 |
| `Math.floor` | 2 | -3 | -3 |
| `Math.ceil` | 3 | -2 | -2 |
| `Math.trunc` | 2 | -2 | -2 |

`Math.random()` trả số trong `[0, 1)` từ một PRNG, không đủ an toàn cho token, mật khẩu tạm hay ID. Dùng `crypto.getRandomValues` hoặc `crypto.randomUUID`:

```js
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
console.log(crypto.randomUUID().length); // 36
```

`Math.sumPrecise` (ES2026) cộng một iterable với độ chính xác cao hơn, tránh mất bit trung gian. Trên Node v26.15.1 hàm này **chưa có** (`typeof Math.sumPrecise` là `'undefined'`), nên kiểm tra trước khi dùng.

## 8. BigInt

`BigInt` là số nguyên độ lớn tùy ý, viết với hậu tố `n` (ES2020). Không có giới hạn 2⁵³, không có sai số làm tròn cho số nguyên:

```js
const big = 2n ** 64n;
console.log(big); // 18446744073709551616n
console.log(typeof big); // bigint
console.log(7n / 2n, -7n / 2n, 7n % 2n); // 3n -3n 1n
console.log(BigInt('9007199254740993')); // 9007199254740993n
console.log(Number(9007199254740993n)); // 9007199254740992
```

`/` của `BigInt` cắt về 0, không làm tròn lên. `-7n / 2n` là `-3n`.

So sánh và trộn kiểu:

```js
console.log(10n > 9, 10n == 10, 10n === 10); // true true false
const tryIt = (f) => { try { f(); } catch (e) { console.log(e.constructor.name); } };
tryIt(() => 1n + 1);             // TypeError: không tự ép kiểu khi cộng
tryIt(() => Math.max(1n, 2n));   // TypeError: Math chỉ nhận number
tryIt(() => JSON.stringify(1n)); // TypeError: JSON không có kiểu bigint
tryIt(() => BigInt(1.5));        // RangeError: không phải số nguyên
```

`==` ép kiểu nên `10n == 10` là `true`, còn `===` yêu cầu cùng kiểu. Không có phép cộng hỗn hợp vì một `BigInt` có thể lớn hơn `number` rất nhiều, và việc tự chọn kiểu kết quả sẽ mất chính xác âm thầm.

Đưa `BigInt` qua JSON cần replacer:

```js
const text = JSON.stringify({ id: 1n }, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
console.log(text); // {"id":"1"}
```

Khi nào dùng `BigInt`:

- Số nguyên vượt safe integer: ID 64-bit, timestamp nano, số trong mật mã.
- Không dùng cho số thập phân, số đo lường, hay phép tính trong vòng lặp nóng, vì `BigInt` chậm hơn `number` và cấp phát bộ nhớ mỗi phép tính.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao `0.1 + 0.2 !== 0.3`?
> Hai số đầu vào đã bị làm tròn khi lưu. Tổng đúng của hai số đã lưu nằm chính giữa hai double liền kề quanh 0.3, và làm tròn round-half-to-even cho ra số có bit cuối 0, tức `0.30000000000000004`.

> [!question]- Từ số nguyên nào JavaScript bắt đầu mất chính xác?
> Từ 2⁵³ trở lên. Đến 2⁵³ mọi số nguyên đều biểu diễn được, nhưng từ 2⁵³ khoảng cách giữa hai double liền kề là 2, nên `2^53 + 1` không lưu được.

> [!question]- Lưu tiền thế nào?
> Số nguyên đơn vị nhỏ nhất (cent, đồng). Với giá trị vượt safe integer, dùng `BigInt` hoặc kiểu `NUMERIC` của database. Không dùng `number` thập phân cho phép cộng trừ.

## Tham khảo

- [IEEE 754 (Wikipedia, tóm tắt định dạng)](https://en.wikipedia.org/wiki/IEEE_754)
- [MDN: Number](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number)
- [MDN: BigInt](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt)
- [MDN: Math](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math)
- [TC39: Math.sumPrecise (proposal)](https://github.com/tc39/proposal-math-sum)

---

- Trước đó: [String và RegExp](14-strings-regexp.md)
- Tiếp theo: [Date và Temporal](16-date-temporal.md)
