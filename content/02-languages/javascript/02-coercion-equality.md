---
title: "Ép kiểu (coercion) và so sánh bằng"
status: done
---

# Ép kiểu (coercion) và so sánh bằng

> [!summary] Tóm tắt 30 giây
> - **Coercion** là đổi kiểu: tường minh (`Number(x)`) hoặc ngầm (`x * 2`).
> - `+` nối chuỗi nếu **một** vế là chuỗi; `- * / %` luôn đổi về số.
> - `===` không ép kiểu. `==` ép kiểu theo một thuật toán khó nhớ. Mặc định dùng `===`, ngoại lệ hay chấp nhận là `x == null`.
> - `Object.is` giống `===` trừ `NaN` và `-0`.

## Mục lục

- [1. Ba phép chuyển cơ bản](#1-ba-phép-chuyển-cơ-bản)
- [2. Object thành primitive](#2-object-thành-primitive)
- [3. Toán tử cộng và các toán tử số học](#3-toán-tử-cộng-và-các-toán-tử-số-học)
- [4. So sánh bằng](#4-so-sánh-bằng)
- [5. So sánh lớn nhỏ](#5-so-sánh-lớn-nhỏ)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Ba phép chuyển cơ bản

Đặc tả định nghĩa `ToString`, `ToNumber`, `ToBoolean`. Mọi ép kiểu ngầm đều quy về chúng.

| Giá trị | `String(v)` | `Number(v)` | `Boolean(v)` |
|---|---|---|---|
| `undefined` | `'undefined'` | `NaN` | `false` |
| `null` | `'null'` | `0` | `false` |
| `true` | `'true'` | `1` | `true` |
| `''` | `''` | `0` | `false` |
| `'  42 '` | giữ nguyên | `42` | `true` |
| `'42px'` | giữ nguyên | `NaN` | `true` |
| `[]` | `''` | `0` | `true` |
| `[7]` | `'7'` | `7` | `true` |
| `[1,2]` | `'1,2'` | `NaN` | `true` |
| `{}` | `'[object Object]'` | `NaN` | `true` |
| `Symbol()` | `'Symbol()'` | ném `TypeError` | `true` |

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

| Cách | Hành vi |
|---|---|
| `Number(s)`, `+s` | Cả chuỗi phải là số, rỗng thành `0` |
| `parseInt(s, 10)` | Đọc đến ký tự không hợp lệ đầu tiên; rỗng thành `NaN` |
| `parseFloat(s)` | Như `parseInt` nhưng hiểu phần thập phân |

Luôn truyền radix cho `parseInt`. Và đừng truyền thẳng nó vào `map`:

```js
console.log(['1', '2', '3'].map(parseInt)); // [ 1, NaN, NaN ]
console.log(['1', '2', '3'].map(Number)); // [ 1, 2, 3 ]
```

`map` gọi `parseInt(item, index)`, nên index bị hiểu là radix.

## 2. Object thành primitive

Khi object đứng ở chỗ cần primitive, engine gọi `ToPrimitive(obj, hint)`:

1. Nếu có `obj[Symbol.toPrimitive]`, gọi nó với hint `'number'`, `'string'` hoặc `'default'`.
2. Không thì: hint `string` thử `toString` rồi `valueOf`; hint `number`/`default` thử `valueOf` rồi `toString`.
3. Nếu không nhận được primitive, ném `TypeError`.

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

`Date` là ngoại lệ: hint `default` của nó xử lý như `string`.

```js
const d = new Date(0);
console.log(typeof (d + 1)); // string
console.log(typeof (d - 1)); // number
```

## 3. Toán tử cộng và các toán tử số học

`a + b`: đổi cả hai về primitive; nếu **một trong hai là string** thì nối chuỗi, ngược lại cộng số.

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

`bigint` không trộn được với `number`:

```js
try {
  1n + 1;
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
console.log(1n + '1'); // 11
```

## 4. So sánh bằng

Có 4 thuật toán trong đặc tả:

| Thuật toán | Dùng ở đâu | `NaN` bằng `NaN`? | `+0` bằng `-0`? | Ép kiểu? |
|---|---|---|---|---|
| IsLooselyEqual | `==`, `!=` | Không | Có | Có |
| IsStrictlyEqual | `===`, `!==`, `indexOf`, `switch` | Không | Có | Không |
| SameValueZero | `includes`, `Map`, `Set` | Có | Có | Không |
| SameValue | `Object.is` | Có | Không | Không |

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

`isNaN` toàn cục ép về số trước; `Number.isNaN` thì không.

### Thuật toán của ==

```mermaid
flowchart TD
    A["x == y"] --> B{"Cùng kiểu?"}
    B -- có --> C["So như ==="]
    B -- không --> D{"Một null, một undefined?"}
    D -- có --> T["true"]
    D -- không --> E{"Có null hoặc undefined?"}
    E -- có --> F["false"]
    E -- không --> G{"Có boolean?"}
    G -- có --> H["boolean → number, so lại"]
    G -- không --> I{"string và number?"}
    I -- có --> J["string → number, so lại"]
    I -- không --> K{"object và primitive?"}
    K -- có --> L["object → primitive, so lại"]
    K -- không --> M["bigint so với số/chuỗi theo giá trị toán học"]
```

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

`[] == ![]`: `![]` là `false` (mảng truthy), rồi `[] == false` → `'' == 0` → `0 == 0`.

`==` **không** bắc cầu: `0 == ''` và `0 == '0'` nhưng `'' != '0'`.

### So sánh object

Hai object chỉ bằng khi **cùng một** object. Ngôn ngữ chưa có phép so sánh sâu; dùng thư viện, `node:util` (`isDeepStrictEqual`) hoặc so các trường cần thiết.

```js
const a = { id: 1 };
const b = { id: 1 };
console.log(a === b); // false
console.log(JSON.stringify(a) === JSON.stringify(b)); // true
console.log(JSON.stringify({ x: 1, y: 2 }) === JSON.stringify({ y: 2, x: 1 })); // false
```

Dòng cuối cho thấy so bằng `JSON.stringify` phụ thuộc thứ tự key, không đáng tin.

## 5. So sánh lớn nhỏ

`<`, `>`, `<=`, `>=`: nếu cả hai (sau ToPrimitive) là string thì so theo **code unit UTF-16**, ngược lại đổi về số. Kết quả liên quan `NaN` luôn `false`.

```js
console.log('10' < '9'); // true
console.log('10' < 9); // false
console.log('a' < 'B'); // false
console.log(null >= 0); // true
console.log(null > 0); // false
console.log(null == 0); // false
console.log(undefined >= 0); // false
```

`null >= 0` là `true` vì so sánh lớn nhỏ đổi `null` thành `0`, còn `==` thì không đổi.

Sắp xếp chuỗi có tiếng Việt: dùng `localeCompare` hoặc `Intl.Collator`, không dùng `<`.

## 6. Lỗi thường gặp

```js
// ❌ input của form luôn là chuỗi
const total = '10' + 5;
console.log(total); // 105
// ✅ đổi kiểu ngay ở biên, rồi kiểm tra
const n = Number('10');
if (!Number.isFinite(n)) throw new Error('không phải số');
console.log(n + 5); // 15
```

```js
// ❌ 0 là số hợp lệ nhưng bị coi là thiếu
const qty = 0;
console.log(qty ? 'có' : 'thiếu'); // thiếu
// ✅
console.log(qty != null ? 'có' : 'thiếu'); // có
```

## 7. Câu hỏi phỏng vấn

> [!question]- `==` khác `===` thế nào?
> `===` trả `false` ngay khi khác kiểu. `==` ép kiểu trước (boolean và string về number, object về primitive). `null` và `undefined` chỉ `==` với nhau.

> [!question]- `Object.is` dùng khi nào?
> Khi cần phân biệt `-0` hoặc coi `NaN` bằng chính nó. React dùng nó để so dependency và state.

> [!question]- Làm sao viết `a == 1 && a == 2 && a == 3` đúng?
> Cho `a` là object có `valueOf` tăng dần. Đây là minh họa cho `ToPrimitive`, không phải code nên viết.

> [!question]- `0.1 + 0.2 === 0.3`?
> `false`, do số nhị phân không biểu diễn chính xác các phân số này. Xem [Number và BigInt](15-numbers-bigint.md).

## Tham khảo

- [ECMAScript: Type Conversion](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-type-conversion)
- [MDN: Equality comparisons and sameness](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness)

---

- Trước đó: [Kiểu dữ liệu](01-types-values.md)
- Tiếp theo: [Toán tử và luồng điều khiển](03-operators-control-flow.md)
