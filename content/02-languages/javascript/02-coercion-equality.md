---
title: "Ép kiểu (coercion) và so sánh bằng"
status: done
---

# Ép kiểu (coercion) và so sánh bằng

> [!summary] Tóm tắt
> - **Coercion** là đổi kiểu. Tường minh khi viết `Number(x)`; ngầm khi viết `x * 2` với `x` là chuỗi. Mọi ép kiểu ngầm đều quy về ba abstract operation: `ToString`, `ToNumber`, `ToBoolean`, cùng `ToPrimitive` cho object.
> - Toán tử `+` nối chuỗi nếu **một** vế sau `ToPrimitive` là string. Các toán tử `- * / %` luôn đổi về số.
> - `===` không ép kiểu. `==` ép kiểu theo `IsLooselyEqual`, có mười bước theo đúng thứ tự trong đặc tả. Mặc định dùng `===`; ngoại lệ có chủ đích là `x == null`.
> - `Object.is` giống `===` nhưng coi `NaN` bằng `NaN` và phân biệt `+0` với `-0`.

## Mục lục

- [1. Ba phép chuyển cơ bản](#1-ba-phép-chuyển-cơ-bản)
- [2. Object thành primitive](#2-object-thành-primitive)
- [3. Toán tử + và các toán tử số học](#3-toán-tử--và-các-toán-tử-số-học)
- [4. So sánh bằng](#4-so-sánh-bằng)
- [5. So sánh lớn nhỏ](#5-so-sánh-lớn-nhỏ)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Ba phép chuyển cơ bản

Đặc tả ECMAScript định nghĩa các abstract operation để chuyển kiểu. Chúng không phải hàm mà engine gọi được trực tiếp; chúng mô tả hành vi mà `String(x)`, `Number(x)`, `Boolean(x)` và các phép ngầm đều phải tuân theo.

`ToNumber` với string là phần khó nhất. Đặc tả gọi `StringToNumber` theo các bước: bỏ khoảng trắng hai đầu; chuỗi rỗng (sau khi bỏ khoảng trắng) thành `+0`; nếu có tiền tố `0x`, `0o`, `0b` thì đọc theo cơ số đó; nếu không thì chuỗi phải khớp đúng một `StrDecimalLiteral` (có thể có `Infinity`). Chuỗi không khớp hoàn toàn thành `NaN`. Đây là lý do `'42px'` thành `NaN` chứ không thành `42`: bước "khớp toàn bộ chuỗi" thất bại.

```js
console.log(Number('')); // 0
console.log(Number('  42 ')); // 42
console.log(Number('42px')); // NaN
console.log(parseInt('42px', 10)); // 42
console.log(Number(null)); // 0
console.log(Number(undefined)); // NaN
console.log(Number([7])); // 7
console.log(Number('0x1F')); // 31
```

`parseInt` và `Number` khác nhau ở đúng chỗ này. `parseInt` không đòi khớp toàn bộ: nó đọc các ký tự hợp lệ từ đầu chuỗi và dừng ở ký tự không hợp lệ đầu tiên.

| Cách | Hành vi |
|---|---|
| `Number(s)`, `+s` | Toàn bộ chuỗi phải là số hợp lệ; rỗng thành `0` |
| `parseInt(s, 10)` | Đọc tiền tố số nguyên; không có tiền tố hợp lệ thành `NaN` |
| `parseFloat(s)` | Như `parseInt` nhưng đọc cả phần thập phân |

Bảng dưới là kết quả của ba phép chuyển với các giá trị hay gặp. Cột `ToBoolean` không bao giờ là một chuỗi hay số, chỉ là `true` hoặc `false`.

| Giá trị | `String(v)` | `Number(v)` | `Boolean(v)` |
|---|---|---|---|
| `undefined` | `'undefined'` | `NaN` | `false` |
| `null` | `'null'` | `0` | `false` |
| `true` | `'true'` | `1` | `true` |
| `''` | `''` | `0` | `false` |
| `'  42 '` | `'  42 '` | `42` | `true` |
| `'42px'` | `'42px'` | `NaN` | `true` |
| `[]` | `''` | `0` | `true` |
| `[7]` | `'7'` | `7` | `true` |
| `[1, 2]` | `'1,2'` | `NaN` | `true` |
| `{}` | `'[object Object]'` | `NaN` | `true` |
| `Symbol()` | `'Symbol()'` | ném `TypeError` | `true` |

Ô `Symbol()` cần lưu ý: `String(sym)` không ném lỗi vì hàm `String` có nhánh đặc biệt cho symbol. Nhưng ép kiểu ngầm như `` `${sym}` `` hay `+sym` đều ném `TypeError`.

Một lỗi thường gặp với `parseInt` khi dùng trong `map`:

```js
console.log(['1', '2', '3'].map(parseInt)); // [ 1, NaN, NaN ]
console.log(['1', '2', '3'].map(Number)); // [ 1, 2, 3 ]
```

`map` gọi callback với ba đối số `(item, index, array)`. `parseInt` nhận `index` làm đối số thứ hai, tức là `radix`. Lần gọi thứ hai là `parseInt('2', 1)`: cơ số 1 không hợp lệ, kết quả `NaN`. `Number` chỉ dùng đối số đầu tiên nên không bị ảnh hưởng.

## 2. Object thành primitive

Khi một object đứng ở vị trí cần primitive (toán tử số học, `+`, so sánh, template literal), engine gọi `ToPrimitive(obj, hint)` với `hint` là `'string'`, `'number'` hoặc `'default'`. Các bước của đặc tả:

1. Lấy `obj[Symbol.toPrimitive]`. Nếu có, gọi nó với `hint`. Kết quả phải là primitive, nếu không thì ném `TypeError`.
2. Nếu không có, `hint` `'string'` thử `toString` trước rồi `valueOf`. `hint` `'number'` và `'default'` thử `valueOf` trước rồi `toString`.
3. Nếu cả hai đều trả object, ném `TypeError`.

Trace với object có `Symbol.toPrimitive`:

```js
const money = {
  [Symbol.toPrimitive](hint) {
    return hint === 'string' ? '100 VND' : 100;
  },
};
console.log(`${money}`); // 100 VND
console.log(money * 2); // 200
console.log(money + 1); // 101
```

- `` `${money}` ``: template literal gọi `ToString`, nên `hint` là `'string'`. Trả `'100 VND'`.
- `money * 2`: phép nhân gọi `ToNumeric`, nên `hint` là `'number'`. Trả `100`, rồi `100 * 2 = 200`.
- `money + 1`: phép `+` dùng `hint` `'default'`. Hàm trả `100`, rồi `100 + 1 = 101`.

`Date` là ngoại lệ có chủ đích. `Date.prototype[Symbol.toPrimitive]` coi `'default'` như `'string'`, nên `+` nối chuỗi:

```js
const d = new Date(0);
console.log(typeof (d + 1)); // string
console.log(typeof (d - 1)); // number
```

`d - 1` dùng `ToNumeric` với hint `'number'`, nên lấy `valueOf` (mili-giây). `d + 1` dùng `'default'`, nên lấy chuỗi.

## 3. Toán tử + và các toán tử số học

Phép `a + b` thực hiện theo các bước sau:

1. `lprim = ToPrimitive(a)`, `rprim = ToPrimitive(b)`, cả hai với hint `'default'`.
2. Nếu `lprim` hoặc `rprim` là string, kết quả là nối chuỗi: `ToString(lprim)` ghép với `ToString(rprim)`.
3. Ngược lại, cả hai đổi thành số (`ToNumeric`) rồi cộng.

Trace `1 + 2 + '3'`: toán tử kết hợp trái sang phải, nên tính `(1 + 2) + '3'`. Bước một là `1 + 2`, cả hai là number, kết quả `3`. Bước hai là `3 + '3'`, có string, nên nối thành `'33'`. Trace `'1' + 2 + 3` tương tự: `'1' + 2` thành `'12'`, rồi `'12' + 3` thành `'123'`.

```js
console.log(1 + '2'); // 12
console.log('5' - 2); // 3
console.log('5' * '2'); // 10
console.log(1 + 2 + '3'); // 33
console.log('1' + 2 + 3); // 123
console.log([] + {}); // [object Object]
console.log(true + true); // 2
console.log(null + 1); // 1
console.log(undefined + 1); // NaN
console.log(+'3.5'); // 3.5
```

Trace `[] + {}`: `ToPrimitive([])` với `'default'` gọi `valueOf` trước, `Array.prototype.valueOf` trả chính mảng (không phải primitive), nên gọi `toString`, cho `''`. `ToPrimitive({})` tương tự, cho `'[object Object]'`. Vì có string, nối thành `'[object Object]'`.

Trace `null + 1`: `null` không phải string, `ToNumeric(null)` là `0`, `0 + 1 = 1`. Trace `undefined + 1`: `ToNumeric(undefined)` là `NaN`, `NaN + 1 = NaN`.

`bigint` không trộn được với `number` trong số học, vì đặc tả không định nghĩa phép chuyển ngầm giữa hai kiểu:

```js
try {
  1n + 1;
} catch (e) {
  console.log(e.constructor.name + ': ' + e.message);
  // TypeError: Cannot mix BigInt and other types, use explicit conversions
}
console.log(1n + '1'); // 11
```

`1n + '1'` vẫn chạy vì có string: nhánh nối chuỗi đi trước nhánh số học, nên `1n` được `ToString` thành `'1'`.

## 4. So sánh bằng

Đặc tả có bốn thuật toán so sánh bằng. Chọn đúng thuật toán quyết định kết quả của `NaN`, `+0`, `-0` và việc có ép kiểu hay không.

| Thuật toán | Dùng ở đâu | `NaN` và `NaN` | `+0` và `-0` | Ép kiểu |
|---|---|---|---|---|
| IsLooselyEqual | `==`, `!=` | Không bằng | Bằng | Có |
| IsStrictlyEqual | `===`, `!==`, `indexOf`, `switch` | Không bằng | Bằng | Không |
| SameValueZero | `includes`, `Map`, `Set` | Bằng | Bằng | Không |
| SameValue | `Object.is` | Bằng | Không bằng | Không |

```js
console.log(NaN === NaN); // false
console.log(Object.is(NaN, NaN)); // true
console.log(0 === -0); // true
console.log(Object.is(0, -0)); // false
console.log([NaN].indexOf(NaN)); // -1
console.log([NaN].includes(NaN)); // true
console.log(Number.isNaN('abc')); // false
console.log(isNaN('abc')); // true
```

`isNaN` toàn cục gọi `ToNumber` trước rồi kiểm tra, nên `isNaN('abc')` là `true`. `Number.isNaN` không ép kiểu, chỉ trả `true` khi giá trị đúng là số `NaN`.

### Thuật toán của ==

`IsLooselyEqual(x, y)` xét các bước theo đúng thứ tự sau, và dừng ở bước đầu tiên áp dụng được:

1. Nếu `x` và `y` cùng kiểu, dùng `IsStrictlyEqual`.
2. `null` và `undefined` bằng nhau, và không bằng bất kỳ giá trị nào khác.
3. Number và String: đổi string thành số rồi so.
4. BigInt và String: đổi string thành BigInt rồi so (nếu chuỗi không hợp lệ thì không bằng).
5. Boolean ở một vế: đổi boolean thành số, rồi so lại từ đầu.
6. Object ở một vế, primitive (string, number, bigint, symbol) ở vế kia: đổi object bằng `ToPrimitive`, rồi so lại.
7. BigInt và Number: so theo giá trị toán học.
8. Còn lại: `false`.

```mermaid
flowchart TD
    A["x == y"] --> B{"Cùng kiểu?"}
    B -- có --> C["So như ==="]
    B -- không --> D{"null / undefined?"}
    D -- "cả hai đều nullish" --> T["true"]
    D -- "chỉ một bên nullish" --> F["false"]
    D -- không --> E{"Number và String?"}
    E -- có --> J["String → Number, so lại"]
    E -- không --> K{"Có Boolean?"}
    K -- có --> H["Boolean → Number, so lại"]
    K -- không --> L{"Object với primitive?"}
    L -- có --> M["Object → primitive, so lại"]
    L -- không --> N["BigInt với Number: so theo toán học"]
```

Trace `[] == ![]`:

1. `![]`: `[]` là truthy, nên `![]` là `false`. Biểu thức thành `[] == false`.
2. Hai vế khác kiểu. Vế phải là Boolean: bước 5 đổi `false` thành `0`. Biểu thức thành `[] == 0`.
3. Vế trái là object, vế phải là number: bước 6 gọi `ToPrimitive([])`, cho `''`. Biểu thức thành `'' == 0`.
4. String và Number: bước 3 đổi `''` thành `0`. Biểu thức thành `0 == 0`, kết quả `true`.

```js
console.log(null == 0); // false
console.log(null == undefined); // true
console.log(0 == ''); // true
console.log(0 == '0'); // true
console.log('' == '0'); // false
console.log(false == 'false'); // false
console.log(false == '0'); // true
console.log([] == false); // true
console.log([] == ![]); // true
console.log(1n == 1); // true
console.log(1n === 1); // false
```

`null == 0` là `false` vì bước 2 chỉ xét `null` với `undefined`. Không có bước nào đổi `null` thành `0` trong `==`. Phép so sánh lớn nhỏ mới làm việc đó (mục 5).

`==` **không** bắc cầu: `0 == ''` và `0 == '0'` đều đúng, nhưng `'' == '0'` sai. Khi đọc code có `==` với giá trị không phải nullish, coi đó là dấu hiệu cần kiểm tra lại.

### So sánh object

Hai object bằng nhau chỉ khi là cùng một object (cùng reference). Ngôn ngữ không có so sánh sâu. Có ba lựa chọn thực tế: so các trường cần thiết, dùng `util.isDeepStrictEqual` của Node, hoặc dùng thư viện.

```js
const a = { id: 1 };
const b = { id: 1 };
console.log(a === b); // false
console.log(JSON.stringify(a) === JSON.stringify(b)); // true
console.log(JSON.stringify({ x: 1, y: 2 }) === JSON.stringify({ y: 2, x: 1 })); // false
```

Dòng cuối cho thấy so bằng `JSON.stringify` phụ thuộc thứ tự key được thêm vào object, vì `JSON.stringify` đi theo thứ tự key chứ không chuẩn hóa. Cách này không đáng tin cho dữ liệu có thứ tự key khác nhau.

## 5. So sánh lớn nhỏ

Các toán tử `<`, `>`, `<=`, `>=` dùng `IsLessThan(x, y, LeftFirst)`:

1. `px = ToPrimitive(x, 'number')`, `py = ToPrimitive(y, 'number')`.
2. Nếu cả hai là string, so theo code unit UTF-16, từng đơn vị một.
3. Nếu có BigInt và string, đổi string thành BigInt rồi so.
4. Ngược lại, `ToNumeric` cả hai rồi so. Nếu một vế là `NaN`, kết quả là `undefined`.

`a > b` là `IsLessThan(b, a)`. `a >= b` là `!IsLessThan(a, b)`, nhưng nếu kết quả là `undefined` (có `NaN`) thì trả `false`. Vì vậy mọi phép so sánh có `NaN` đều `false`, kể cả `NaN >= NaN`.

```js
console.log('10' < '9'); // true
console.log('10' < 9); // false
console.log('a' < 'B'); // false
console.log(null >= 0); // true
console.log(null > 0); // false
console.log(null == 0); // false
console.log(undefined >= 0); // false
```

Trace `null >= 0`: đặc tả tính `!IsLessThan(null, 0)`. `ToNumeric(null)` là `0`, so `0 < 0` là `false`, phủ định thành `true`. Trace `null > 0`: `IsLessThan(0, null)`, tức `0 < 0`, `false`. Trace `null == 0`: không dùng `IsLessThan`, mà bước 2 của `IsLooselyEqual` trả `false`. Ba dòng này cùng dùng `null` với `0` nhưng đi qua ba đường khác nhau.

`'a' < 'B'` là `false` vì so code unit: `'a'` là 97, `'B'` là 66. Đây là thứ tự theo mã, không phải thứ tự từ điển. Với chuỗi có tiếng Việt, dùng `localeCompare` hoặc `Intl.Collator` để có thứ tự đúng ngôn ngữ:

```js
const vi = new Intl.Collator('vi');
console.log(['Đ', 'C', 'A'].sort(vi.compare)); // [ 'A', 'C', 'Đ' ]
```

## 6. Lỗi thường gặp

Dữ liệu từ form luôn là string. Phép `+` nối chuỗi thay vì cộng số:

```js
// ❌ input của form là chuỗi
const total = '10' + 5;
console.log(total); // 105
// ✅ đổi kiểu ngay ở biên, rồi kiểm tra
const n = Number('10');
if (!Number.isFinite(n)) throw new Error('không phải số');
console.log(n + 5); // 15
```

Kiểm tra truthy làm mất `0`. Giá trị `0` là số hợp lệ nhưng là falsy:

```js
// ❌ 0 là số hợp lệ nhưng bị coi là thiếu
const qty = 0;
console.log(qty ? 'có' : 'thiếu'); // thiếu
// ✅ so sánh với null, không dùng truthy
console.log(qty != null ? 'có' : 'thiếu'); // có
```

Dòng `qty != null` dùng `==` đúng chỗ có chủ đích: vì bước 2 của `IsLooselyEqual`, `qty != null` đúng khi `qty` là bất kỳ giá trị nào khác `null` và `undefined`.

## 7. Câu hỏi phỏng vấn

> [!question]- `==` khác `===` ở đâu?
> `===` trả `false` ngay khi khác kiểu. `==` chạy `IsLooselyEqual`: đổi boolean về number, đổi string về number khi so với number, đổi object về primitive khi so với primitive. `null` và `undefined` chỉ `==` với nhau.

> [!question]- `Object.is` dùng khi nào?
> Khi cần phân biệt `+0` và `-0`, hoặc cần coi `NaN` bằng chính nó. React dùng thuật toán giống `Object.is` khi so sánh dependency và state.

> [!question]- Làm sao viết `a == 1 && a == 2 && a == 3` cho đúng?
> Gán cho `a` một object có `valueOf` trả giá trị tăng dần. Mỗi lần `==` gọi `ToPrimitive` lại gọi `valueOf` một lần. Đây là minh họa cho bước 6 của `IsLooselyEqual`, không phải code nên viết.

> [!question]- Vì sao `0.1 + 0.2 === 0.3` là `false`?
> Số dấu phẩy động nhị phân không biểu diễn chính xác `0.1` và `0.2`. Xem [Number và BigInt](15-numbers-bigint.md).

## Tham khảo

- [ECMAScript: Type Conversion](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-type-conversion)
- [ECMAScript: IsLooselyEqual](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-islooselyequal)
- [MDN: Equality comparisons and sameness](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness)

---

- Trước đó: [Kiểu dữ liệu](01-types-values.md)
- Tiếp theo: [Toán tử và luồng điều khiển](03-operators-control-flow.md)
