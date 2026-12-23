---
title: "Kiểu dữ liệu và giá trị trong JavaScript"
status: done
---

# Kiểu dữ liệu và giá trị trong JavaScript

> [!summary] Tóm tắt 30 giây
> - JavaScript có **8 kiểu**: 7 kiểu **primitive** (`undefined`, `null`, `boolean`, `number`, `bigint`, `string`, `symbol`) và `object`.
> - Primitive **bất biến** và so sánh theo **giá trị**. Object so sánh theo **danh tính** (reference).
> - Biến không có kiểu, **giá trị** mới có kiểu (dynamic typing).
> - JavaScript luôn **truyền tham trị**; với object, giá trị được truyền là reference.

## Mục lục

- [1. Tám kiểu dữ liệu](#1-tám-kiểu-dữ-liệu)
- [2. typeof và cách kiểm tra kiểu](#2-typeof-và-cách-kiểm-tra-kiểu)
- [3. null và undefined](#3-null-và-undefined)
- [4. Primitive và object trong bộ nhớ](#4-primitive-và-object-trong-bộ-nhớ)
- [5. Truyền đối số vào hàm](#5-truyền-đối-số-vào-hàm)
- [6. Truthy và falsy](#6-truthy-và-falsy)
- [7. Wrapper object và autoboxing](#7-wrapper-object-và-autoboxing)
- [8. Symbol](#8-symbol)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Tám kiểu dữ liệu

| Kiểu | Ví dụ | Ghi chú |
|---|---|---|
| `undefined` | `undefined` | Chưa có giá trị |
| `null` | `null` | Cố ý để trống |
| `boolean` | `true`, `false` | |
| `number` | `42`, `3.14`, `NaN`, `Infinity` | Số thực 64-bit IEEE 754, không tách riêng int |
| `bigint` | `10n` | Số nguyên độ lớn tùy ý |
| `string` | `'a'`, `"b"`, `` `c` `` | Dãy code unit UTF-16 |
| `symbol` | `Symbol('id')` | Giá trị duy nhất, hay dùng làm key |
| `object` | `{}`, `[]`, `function(){}`, `new Date()` | Mọi thứ không phải primitive |

Array, function, `Date`, `Map`, `RegExp` đều là **object**, không phải kiểu riêng.

```js
let x = 1;
console.log(typeof x); // number
x = 'một';
console.log(typeof x); // string
```

Biến `x` đổi kiểu được vì kiểu gắn với giá trị. Đây là **dynamic typing**. Nếu muốn kiểm tra kiểu trước khi chạy, xem phần TypeScript.

## 2. typeof và cách kiểm tra kiểu

```js
console.log(typeof undefined); // undefined
console.log(typeof true); // boolean
console.log(typeof 1); // number
console.log(typeof 1n); // bigint
console.log(typeof 'a'); // string
console.log(typeof Symbol()); // symbol
console.log(typeof {}); // object
console.log(typeof []); // object
console.log(typeof null); // object
console.log(typeof function () {}); // function
console.log(typeof class {}); // function
```

Hai điểm bất thường:

- `typeof null === 'object'` là **lỗi từ phiên bản đầu** của JavaScript, không sửa được vì sẽ làm hỏng web cũ. `null` vẫn là một kiểu primitive riêng.
- `typeof` trả `'function'` cho object gọi được, dù function không phải một kiểu dữ liệu riêng trong đặc tả.

| Muốn biết | Dùng |
|---|---|
| Là primitive kiểu gì | `typeof v` |
| Là `null` | `v === null` |
| Là `null` hoặc `undefined` | `v == null` |
| Là mảng | `Array.isArray(v)` |
| Là object (không phải null) | `v !== null && typeof v === 'object'` |
| Là instance của class | `v instanceof Foo` |
| Là Error (kể cả từ realm khác) | `Error.isError(v)` (ES2026) |
| Là số dùng được | `Number.isFinite(v)` |

`instanceof` dò **prototype chain**, nên sai khi object đến từ realm khác (iframe, `node:vm`) vì mỗi realm có `Array`, `Error` riêng. `Array.isArray` không bị lỗi này.

```js
console.log([] instanceof Array); // true
console.log([] instanceof Object); // true
console.log(Array.isArray([])); // true
console.log(Object.prototype.toString.call([])); // [object Array]
console.log(Object.prototype.toString.call(null)); // [object Null]
console.log(Object.prototype.toString.call(new Date())); // [object Date]
```

## 3. null và undefined

| | `undefined` | `null` |
|---|---|---|
| Ý nghĩa | Chưa được gán / không tồn tại | Cố ý "không có giá trị" |
| Ai tạo ra | Ngôn ngữ (và cả bạn, nếu muốn) | Lập trình viên hoặc API (`document.querySelector`) |
| `typeof` | `'undefined'` | `'object'` |
| `Number(v)` | `NaN` | `0` |
| `JSON.stringify` thuộc tính | Bị bỏ | Giữ `null` |
| Kích hoạt default parameter | Có | **Không** |

`undefined` xuất hiện khi: biến khai báo nhưng chưa gán, thuộc tính không có, tham số không truyền, hàm không `return`, `void expr`.

```js
console.log(null == undefined); // true
console.log(null === undefined); // false

function greet(name = 'bạn') { return 'Chào ' + name; }
console.log(greet(undefined)); // Chào bạn
console.log(greet(null)); // Chào null
```

Truy cập thuộc tính trên `null` hoặc `undefined` ném `TypeError`:

```js
const obj = null;
try {
  console.log(obj.prop);
} catch (e) {
  console.log(e.constructor.name + ': ' + e.message); // TypeError: Cannot read properties of null (reading 'prop')
}
console.log(obj?.prop); // undefined
```

Thông điệp lỗi phụ thuộc engine (V8 cũ ghi `Cannot read property 'prop' of null`), nên đừng viết code so khớp chuỗi lỗi.

## 4. Primitive và object trong bộ nhớ

- **Primitive** không sửa được. `s.toUpperCase()` trả chuỗi **mới**.
- **Object** sửa được. Biến giữ **reference** tới object; gán biến chỉ sao chép reference.

```js
let a = 'hi';
a.toUpperCase();
console.log(a); // hi

const u1 = { name: 'John' };
const u2 = u1;          // không tạo object mới
u2.name = 'Jane';
console.log(u1.name); // Jane
console.log(u1 === u2); // true
console.log({} === {}); // false
console.log([1] === [1]); // false
```

```mermaid
flowchart LR
    u1["biến u1"] --> O["object { name }"]
    u2["biến u2"] --> O
```

`const` chỉ cấm **gán lại biến**, không làm object bất biến:

```js
const list = [1];
list.push(2);
console.log(list); // [ 1, 2 ]
try {
  list = [];
} catch (e) {
  console.log(e.message); // Assignment to constant variable.
}
```

Sao chép object (shallow và deep) được trình bày ở [Object](08-objects.md#6-sao-chép-object).

> [!note] Stack hay heap
> Câu "primitive nằm ở stack, object nằm ở heap" là mô hình đơn giản hóa. Đặc tả ECMAScript không quy định chỗ lưu; V8 thực tế cấp phát chuỗi và nhiều số trên heap. Điều cần nhớ là **ngữ nghĩa**: primitive bất biến, object có danh tính.

## 5. Truyền đối số vào hàm

JavaScript **luôn pass-by-value**. Với object, "value" là reference (còn gọi là *call by sharing*):

```js
function mutate(user) { user.age = 30; }        // sửa object chung
function reassign(user) { user = { age: 99 }; } // chỉ đổi biến cục bộ

const me = { age: 20 };
mutate(me);
console.log(me.age); // 30
reassign(me);
console.log(me.age); // 30
```

Nếu JavaScript truyền tham chiếu thật sự (như `ref` của C#), `reassign` đã thay được biến `me`.

## 6. Truthy và falsy

Khi cần boolean (`if`, `&&`, `||`, `!`, `?:`), giá trị được đổi theo `ToBoolean`. Chỉ các giá trị sau là **falsy**:

`false`, `0`, `-0`, `0n`, `''`, `null`, `undefined`, `NaN` (và `document.all` trong browser, tồn tại vì tương thích ngược).

**Mọi giá trị khác là truthy**, kể cả `[]`, `{}`, `'0'`, `'false'`, `function(){}`.

```js
console.log(Boolean([])); // true
console.log(Boolean({})); // true
console.log(Boolean('0')); // true
console.log(Boolean('false')); // true
console.log(Boolean(0n)); // false
console.log(!!NaN); // false
```

## 7. Wrapper object và autoboxing

Primitive không có thuộc tính. Khi viết `'abc'.length`, engine tạm bọc nó thành object `String` (**autoboxing**) rồi bỏ đi.

```js
const s = 'abc';
console.log(s.length); // 3
s.extra = 1;              // gán lên object tạm (strict mode sẽ ném TypeError)
console.log(s.extra); // undefined

console.log(typeof new String('a')); // object
console.log(Boolean(new Boolean(false))); // true
console.log(typeof String(123)); // string
```

❌ Không dùng `new String()`, `new Number()`, `new Boolean()`.
✅ Dùng `String(x)`, `Number(x)`, `Boolean(x)` (không `new`) để chuyển kiểu.

## 8. Symbol

Mỗi `Symbol()` là một giá trị **duy nhất**, dùng làm key không đụng nhau và không bị `Object.keys`, `for...in`, `JSON.stringify` liệt kê.

```js
const ID = Symbol('id');
const user = { [ID]: 1, name: 'An' };
console.log(Object.keys(user)); // [ 'name' ]
console.log(JSON.stringify(user)); // {"name":"An"}
console.log(Object.getOwnPropertySymbols(user).length); // 1
console.log(Symbol('a') === Symbol('a')); // false
console.log(Symbol.for('app') === Symbol.for('app')); // true
```

- `Symbol.for(key)` lấy symbol từ **registry toàn cục**, dùng chung giữa các module và realm.
- **Well-known symbol** cho phép tùy biến hành vi ngôn ngữ: `Symbol.iterator`, `Symbol.asyncIterator`, `Symbol.toPrimitive`, `Symbol.hasInstance`, `Symbol.toStringTag`, `Symbol.dispose`.

Symbol **không phải private**: `Object.getOwnPropertySymbols` vẫn đọc được. Muốn private thật sự dùng `#field` trong class.

## 9. Lỗi thường gặp

```js
// ❌ kiểm tra object mà quên null
const isObjectBad = (v) => typeof v === 'object';
// ✅
const isObject = (v) => v !== null && typeof v === 'object';
console.log(isObjectBad(null)); // true
console.log(isObject(null)); // false
```

```js
// ❌ dùng || cho giá trị mặc định: 0 và '' bị coi là "không có"
console.log(0 || 10); // 10
// ✅ ?? chỉ thay khi null hoặc undefined
console.log(0 ?? 10); // 0
```

## 10. Câu hỏi phỏng vấn

> [!question]- JavaScript có bao nhiêu kiểu dữ liệu?
> Tám: `undefined`, `null`, `boolean`, `number`, `bigint`, `string`, `symbol`, `object`. Function và array là object.

> [!question]- Vì sao `typeof null` là `'object'`?
> Lỗi thiết kế từ bản đầu tiên (giá trị được gắn nhãn kiểu giống object). Đề xuất sửa bị từ chối vì phá vỡ code đã có.

> [!question]- JavaScript truyền tham trị hay tham chiếu?
> Tham trị. Với object, giá trị được sao chép là reference, nên sửa thuộc tính thì bên ngoài thấy, gán lại tham số thì không.

> [!question]- Khi nào dùng `null`, khi nào `undefined`?
> Để ngôn ngữ tạo `undefined`; dùng `null` khi muốn nói rõ "đã xét và không có". Quan trọng là nhất quán trong dự án, và kiểm tra cả hai bằng `== null`.

## Tham khảo

- [ECMAScript: Language Types](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html)
- [MDN: JavaScript data types and data structures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Data_structures)
- [MDN: typeof](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof)

---

- Tiếp theo: [Coercion và equality](02-coercion-equality.md)
