---
title: "Kiểu dữ liệu và giá trị trong JavaScript"
status: done
---

# Kiểu dữ liệu và giá trị trong JavaScript

> [!summary] Tóm tắt
> - Đặc tả ECMAScript định nghĩa **8 kiểu ngôn ngữ**: 7 kiểu **primitive** (`undefined`, `null`, `boolean`, `number`, `bigint`, `string`, `symbol`) và `object`.
> - Kiểu gắn với **giá trị**, không gắn với biến. Đây là dynamic typing: cùng một biến có thể giữ `number` rồi `string`.
> - Primitive **bất biến** và so sánh theo giá trị. Object có **danh tính** (identity): hai object chỉ bằng nhau khi cùng một reference.
> - Mọi tham số đều được truyền theo **giá trị** (pass-by-value). Với object, "giá trị" được truyền là reference, nên thường gọi là *call by sharing*.

## Mục lục

- [1. Tám kiểu ngôn ngữ](#1-tám-kiểu-ngôn-ngữ)
- [2. typeof và cách kiểm tra kiểu](#2-typeof-và-cách-kiểm-tra-kiểu)
- [3. null và undefined](#3-null-và-undefined)
- [4. Primitive và object: bất biến, danh tính](#4-primitive-và-object-bất-biến-danh-tính)
- [5. Truyền đối số vào hàm](#5-truyền-đối-số-vào-hàm)
- [6. ToBoolean: truthy và falsy](#6-toboolean-truthy-và-falsy)
- [7. Wrapper object và autoboxing](#7-wrapper-object-và-autoboxing)
- [8. Symbol](#8-symbol)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Tám kiểu ngôn ngữ

Đặc tả gọi các kiểu này là *Language Types*. Mỗi giá trị JavaScript thuộc đúng một kiểu trong danh sách sau:

| Kiểu | Ví dụ | Ghi chú |
|---|---|---|
| `undefined` | `undefined` | Giá trị duy nhất của kiểu này |
| `null` | `null` | Giá trị duy nhất của kiểu này |
| `boolean` | `true`, `false` | |
| `number` | `42`, `3.14`, `NaN`, `Infinity` | Số dấu phẩy động IEEE 754 64-bit; không có kiểu int riêng |
| `bigint` | `10n` | Số nguyên có độ lớn tùy ý |
| `string` | `'a'`, `"b"`, `` `c` `` | Dãy code unit UTF-16 |
| `symbol` | `Symbol('id')` | Định danh duy nhất |
| `object` | `{}`, `[]`, `function(){}`, `new Date()` | Mọi giá trị không phải primitive |

Array, function, `Date`, `Map`, `RegExp` đều thuộc `object`. Trong đặc tả, function là object có slot `[[Call]]`; `typeof` trả `'function'` chỉ là một quy ước hiển thị, không phải kiểu riêng.

Vì kiểu gắn với giá trị, biến không cần khai báo kiểu:

```js
let x = 1;
console.log(typeof x); // number
x = 'một';
console.log(typeof x); // string
```

Ở dòng thứ hai, biến `x` vẫn là cùng một binding; chỉ có giá trị bên trong nó đổi, và `typeof` đọc kiểu từ giá trị đó. Kiểm tra kiểu lúc compile là việc của TypeScript, không phải của engine.

## 2. typeof và cách kiểm tra kiểu

`typeof` là toán tử đọc kiểu của giá trị tại thời điểm chạy:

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

Có hai kết quả bất thường cần nhớ:

- `typeof null === 'object'` là lỗi từ bản JavaScript đầu tiên. Theo tài liệu lịch sử được trích dẫn rộng rãi, engine khi đó gắn tag kiểu "object" cho mọi giá trị có tag 000, và pointer `null` (0x00) rơi vào nhóm đó. Khi đã có web dựa vào hành vi này, việc sửa sẽ phá code cũ, nên `null` vẫn là một kiểu primitive riêng.
- `typeof` trả `'function'` cho mọi object có thể gọi, kể cả class. Class vẫn là object.

Không có toán tử nào trả lời hết mọi câu hỏi về kiểu. Bảng dưới đây là lựa chọn đúng cho từng nhu cầu:

| Muốn biết | Dùng | Lý do |
|---|---|---|
| Primitive kiểu gì | `typeof v` | Đủ cho primitive |
| Có phải `null` | `v === null` | Không ép kiểu |
| Là `null` hoặc `undefined` | `v == null` | Ngoại lệ có chủ đích của `==` |
| Là mảng | `Array.isArray(v)` | Không phụ thuộc prototype chain |
| Là object và không phải `null` | `v !== null && typeof v === 'object'` | Tránh bẫy `typeof null` |
| Là instance của class | `v instanceof Foo` | Dò prototype chain (xem bên dưới) |
| Là Error | `Error.isError(v)` | Xem ghi chú dưới bảng |
| Là số hữu hạn | `Number.isFinite(v)` | Không ép kiểu như `isFinite` toàn cục |

`instanceof` đi lên prototype chain tìm `Foo.prototype`. Mỗi realm (một global environment, ví dụ một iframe hoặc một context của `node:vm`) có bộ `Array`, `Error` riêng, nên mảng tạo trong iframe không `instanceof Array` của cửa sổ chính. `Array.isArray` kiểm tra slot nội bộ của object nên không bị ảnh hưởng.

```js
console.log([] instanceof Array); // true
console.log([] instanceof Object); // true
console.log(Array.isArray([])); // true
console.log(Object.prototype.toString.call([])); // [object Array]
console.log(Object.prototype.toString.call(null)); // [object Null]
console.log(Object.prototype.toString.call(new Date())); // [object Date]
```

> [!note] Error.isError
> TC39 liệt kê `Error.isError` trong danh sách proposal đã hoàn thành dưới mốc ES2026, nhưng trang MDN lại trích spec ES2027 cho cùng hàm này. Chưa thống nhất được phiên bản, nên tài liệu này không khẳng định. Trước khi dùng trong dự án, kiểm tra compatibility table của runtime đích.

## 3. null và undefined

| | `undefined` | `null` |
|---|---|---|
| Ý nghĩa | Chưa có giá trị, hoặc không tồn tại | Lập trình viên hoặc API cố ý ghi "không có giá trị" |
| Ai tạo ra | Engine (biến chưa gán, thuộc tính không có, hàm không `return`) | Code hoặc API (`document.querySelector` trả `null` khi không tìm thấy) |
| `typeof` | `'undefined'` | `'object'` (lỗi lịch sử, xem mục 2) |
| `Number(v)` | `NaN` | `0` |
| `JSON.stringify` với thuộc tính | Bỏ thuộc tính | Giữ `null` |
| Kích hoạt default parameter | Có | Không |

Quy tắc default parameter khác nhau vì nó kiểm tra đúng một điều: đối số có phải `undefined` không.

```js
console.log(null == undefined); // true
console.log(null === undefined); // false

function greet(name = 'bạn') { return 'Chào ' + name; }
console.log(greet(undefined)); // Chào bạn
console.log(greet(null)); // Chào null
```

Truy cập thuộc tính trên `null` hoặc `undefined` ném `TypeError`. Optional chaining `?.` chỉ dừng ở đúng vị trí đứng trước nó:

```js
const obj = null;
try {
  console.log(obj.prop);
} catch (e) {
  console.log(e.constructor.name + ': ' + e.message);
  // TypeError: Cannot read properties of null (reading 'prop')
}
console.log(obj?.prop); // undefined
```

Thông điệp lỗi do engine quyết định. V8 cũ ghi `Cannot read property 'prop' of null`, nên đừng viết code so khớp chuỗi thông điệp; so sánh `e.constructor` hoặc `e.name` thay thế.

## 4. Primitive và object: bất biến, danh tính

Primitive không sửa được tại chỗ. Gọi `s.toUpperCase()` không đổi `s`; nó trả về một string mới.

Object sửa được. Biến giữ một reference tới object, và phép gán `=` chỉ sao chép reference. Hai biến trỏ tới cùng object là hai cách đi tới cùng một vùng dữ liệu:

```js
let a = 'hi';
a.toUpperCase();
console.log(a); // hi

const u1 = { name: 'John' };
const u2 = u1; // không tạo object mới, chỉ sao chép reference
u2.name = 'Jane';
console.log(u1.name); // Jane
console.log(u1 === u2); // true
console.log({} === {}); // false
console.log([1] === [1]); // false
```

Trace cho ba dòng cuối đoạn trên:

1. `const u1 = {...}`: tạo object O1, binding `u1` trỏ tới O1.
2. `const u2 = u1`: đọc giá trị của `u1` (là reference tới O1), ghi vào `u2`. Không có object mới.
3. `u2.name = 'Jane'`: đi theo reference tới O1 rồi ghi thuộc tính. `u1.name` đọc từ cùng O1, nên thấy `'Jane'`.

```mermaid
flowchart LR
    u1["biến u1"] --> O["object { name: 'Jane' }"]
    u2["biến u2"] --> O
```

`const` chỉ cấm gán lại binding. Nó không làm object bất biến:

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

Muốn khóa object, dùng `Object.freeze` và nhớ rằng nó chỉ khóa một cấp (xem [Object](08-objects.md#5-đóng-băng-object)).

> [!note] Stack và heap
> Mô hình "primitive nằm trên stack, object nằm trên heap" chỉ là gợi ý. Đặc tả ECMAScript không quy định bộ nhớ lưu ở đâu. V8 có thể cấp phát string và nhiều số trên heap, và có những số được biểu diễn trực tiếp (Smi) không cần cấp phát. Điều cần nhớ là hai ngữ nghĩa: primitive so sánh theo giá trị và không đổi, object so sánh theo danh tính và đổi được.

## 5. Truyền đối số vào hàm

Khi gọi hàm, đặc tả (ArgumentListEvaluation rồi `OrdinaryCallBindThis`/`FunctionDeclarationInstantiation`) tạo binding tham số và gán vào đó **giá trị** của đối số. Với object, giá trị đó là reference. Vì vậy:

```js
function mutate(user) { user.age = 30; }        // đi theo reference, sửa object chung
function reassign(user) { user = { age: 99 }; } // gán lại binding cục bộ của user

const me = { age: 20 };
mutate(me);
console.log(me.age); // 30
reassign(me);
console.log(me.age); // 30
```

Trace `reassign(me)`:

1. Binding `user` trong hàm nhận giá trị là reference tới object O (đang là `me`).
2. `user = { age: 99 }` tạo object O2 và gán reference của O2 vào binding `user`. Binding `me` ngoài hàm vẫn trỏ tới O.
3. Khi hàm kết thúc, binding `user` biến mất. O không đổi, `me.age` vẫn `30`.

Nếu JavaScript truyền theo tham chiếu thật (như tham số `ref` của C#), dòng `reassign(me)` sẽ làm binding `me` trỏ tới O2 và `me.age` thành `99`. Ngôn ngữ không làm như vậy.

## 6. ToBoolean: truthy và falsy

Khi một biểu thức cần boolean (`if`, `while`, `!`, `&&`, `||`, `?:`), engine gọi `ToBoolean`. Đặc tả liệt kê các giá trị trả về `false`:

`false`, `+0`, `-0`, `0n`, `''`, `null`, `undefined`, `NaN`. Ngoài ra, trong browser, `document.all` cũng là falsy vì lý do tương thích ngược.

Mọi giá trị khác là truthy, kể cả `[]`, `{}`, `'0'`, `'false'`, `function () {}`. Đây là lý do `[]` là truthy dù rỗng: `ToBoolean` chỉ nhìn kiểu và giá trị primitive, không kiểm tra nội dung object.

```js
console.log(Boolean([])); // true
console.log(Boolean({})); // true
console.log(Boolean('0')); // true
console.log(Boolean('false')); // true
console.log(Boolean(0n)); // false
console.log(!!NaN); // false
```

## 7. Wrapper object và autoboxing

Primitive không có thuộc tính riêng. Khi viết `'abc'.length`, đặc tả thực hiện bước `ToObject` tạm thời (GetValue trên primitive): engine tạo một object `String` bọc giá trị, đọc thuộc tính `length` từ object đó, rồi bỏ object tạm. Đây là **autoboxing**.

```js
const s = 'abc';
console.log(s.length); // 3
s.extra = 1; // gán lên object tạm, rồi bỏ đi
console.log(s.extra); // undefined

console.log(typeof new String('a')); // object
console.log(Boolean(new Boolean(false))); // true, vì object luôn truthy
console.log(typeof String(123)); // string
```

Dòng `s.extra = 1` không lỗi ở sloppy mode nhưng cũng không có tác dụng, vì object tạm đã bị bỏ. Ở strict mode, gán thuộc tính lên primitive ném `TypeError`.

`new Boolean(false)` là object, nên truthy. Đây là lý do không dùng `new String`, `new Number`, `new Boolean`:

- ❌ `new Boolean(false)` tạo object, luôn truthy.
- ✅ `Boolean(x)`, `Number(x)`, `String(x)` không có `new` là phép chuyển kiểu (xem [Coercion và equality](02-coercion-equality.md)).

## 8. Symbol

Mỗi lần gọi `Symbol()` cho một giá trị mới, khác mọi symbol khác. Vì vậy symbol phù hợp làm key không đụng nhau:

```js
const ID = Symbol('id');
const user = { [ID]: 1, name: 'An' };
console.log(Object.keys(user)); // [ 'name' ]
console.log(JSON.stringify(user)); // {"name":"An"}
console.log(Object.getOwnPropertySymbols(user).length); // 1
console.log(Symbol('a') === Symbol('a')); // false
console.log(Symbol.for('app') === Symbol.for('app')); // true
```

`Object.keys`, `for...in` và `JSON.stringify` bỏ qua symbol key. Đây là hệ quả của đặc tả: các phép duyệt key kiểu chuỗi không nhìn thấy symbol.

Hai điểm cần phân biệt:

- `Symbol.for(key)` tra một **registry toàn cục** trong runtime. Hai module ở hai nơi khác nhau gọi `Symbol.for('app')` vẫn nhận cùng một symbol. `Symbol()` thì không.
- **Well-known symbol** là symbol do đặc tả định nghĩa để tùy biến hành vi ngôn ngữ: `Symbol.iterator` (for...of và spread gọi), `Symbol.asyncIterator`, `Symbol.toPrimitive` (ép kiểu, xem [Coercion](02-coercion-equality.md#2-object-thành-primitive)), `Symbol.hasInstance` (instanceof), `Symbol.toStringTag`. `Symbol.dispose` thuộc Explicit Resource Management, xem mục phiên bản bên dưới.

Symbol không phải cơ chế private. `Object.getOwnPropertySymbols` vẫn liệt kê được chúng. Muốn dữ liệu thật sự riêng tư trong class, dùng `#field` (xem [Prototype và class](09-prototypes-classes.md#6-private-static-accessor)).

> [!note] Phiên bản
> `Object.hasOwn` thuộc ES2022. Explicit Resource Management (`using`, `await using`, `Symbol.dispose`) được TC39 xếp vào ES2027 trong danh sách proposal đã hoàn thành. Chưa đối chiếu được các runtime nào đã có, nên không khẳng định hỗ trợ.

## 9. Lỗi thường gặp

Kiểm tra "là object" mà quên `null`. `typeof null` trả `'object'` nên hàm này trả `true` cho `null`:

```js
// ❌ quên null
const isObjectBad = (v) => typeof v === 'object';
// ✅
const isObject = (v) => v !== null && typeof v === 'object';
console.log(isObjectBad(null)); // true
console.log(isObject(null)); // false
```

Dùng `||` cho giá trị mặc định làm mất `0` và `''`, vì `||` thay khi vế trái là bất kỳ falsy nào. `??` chỉ thay khi vế trái là `null` hoặc `undefined`:

```js
// ❌
console.log(0 || 10); // 10
// ✅
console.log(0 ?? 10); // 0
```

## 10. Câu hỏi phỏng vấn

> [!question]- JavaScript có bao nhiêu kiểu dữ liệu?
> Tám kiểu ngôn ngữ: `undefined`, `null`, `boolean`, `number`, `bigint`, `string`, `symbol`, `object`. Function và array đều thuộc `object`.

> [!question]- Vì sao `typeof null` là `'object'`?
> Lỗi từ bản đầu tiên của JavaScript. Đề xuất sửa bị từ chối vì sẽ làm hỏng code đã dựa vào hành vi này.

> [!question]- JavaScript truyền tham số theo giá trị hay tham chiếu?
> Theo giá trị. Với object, giá trị được sao chép là reference: sửa thuộc tính thì bên ngoài thấy thay đổi, còn gán lại tham số chỉ thay binding cục bộ.

> [!question]- Khi nào dùng `null`, khi nào `undefined`?
> Để engine tự tạo `undefined`. Dùng `null` khi muốn ghi rõ "đã xét và không có". Điều quan trọng là nhất quán trong dự án. Khi cần kiểm tra cả hai, viết `v == null`.

## Tham khảo

- [ECMAScript: ECMAScript Language Types](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html)
- [MDN: JavaScript data types and data structures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Data_structures)
- [MDN: typeof](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof)
- [TC39: finished proposals](https://github.com/tc39/proposals/blob/main/finished-proposals.md)

---

- Tiếp theo: [Coercion và equality](02-coercion-equality.md)
