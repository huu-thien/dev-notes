---
title: "Object: thuộc tính, bất biến và sao chép"
status: done
---

# Object: thuộc tính, bất biến và sao chép

> [!summary] Tóm tắt
> - Object là tập **thuộc tính**. Key là `string` hoặc `symbol`. Mỗi thuộc tính có **property descriptor** (`value`, `writable`, `enumerable`, `configurable`, hoặc `get`/`set` cho accessor).
> - `Object.keys`, `values`, `entries` và spread chỉ lấy thuộc tính **own, enumerable**. Symbol key không xuất hiện trong các phép này.
> - `{...obj}` và `Object.assign` là **shallow copy**: object con vẫn được dùng chung. `structuredClone` là deep copy cho dữ liệu thuần, và `Object.freeze` cũng chỉ khóa một cấp.
> - Engine (V8) gom các object có cùng "hình dạng" vào một **hidden class** (còn gọi là map hoặc shape). Thứ tự thêm thuộc tính quyết định hình dạng, và hình dạng quyết định tốc độ truy cập.

## Mục lục

- [1. Tạo object và cú pháp literal](#1-tạo-object-và-cú-pháp-literal)
- [2. Thao tác thuộc tính](#2-thao-tác-thuộc-tính)
- [3. Thứ tự key](#3-thứ-tự-key)
- [4. Property descriptor, getter và setter](#4-property-descriptor-getter-và-setter)
- [5. Đóng băng object](#5-đóng-băng-object)
- [6. Sao chép object](#6-sao-chép-object)
- [7. Gộp và gom nhóm](#7-gộp-và-gom-nhóm)
- [8. Proxy và Reflect](#8-proxy-và-reflect)
- [9. Hidden class trong V8](#9-hidden-class-trong-v8)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Tạo object và cú pháp literal

```js
const name = 'An';
const key = 'role';
const user = {
  name, // shorthand: tương đương name: name
  [key + 'Name']: 'admin', // computed key: tên property được tính lúc chạy
  hello() { return 'hi ' + this.name; },
};
console.log(user.roleName, user.hello()); // admin hi An
```

Ba cú pháp trên cùng tạo ra thuộc tính thông thường. Shorthand chỉ là đường tắt. Computed key `[expr]` cho phép tên property là kết quả của một biểu thức, và biểu thức đó được tính đúng một lần khi tạo object.

Cách khác để tạo object: `new ClassName()`, `Object.create(proto)` (gán prototype trực tiếp, xem [Prototype và class](09-prototypes-classes.md)), và `Object.fromEntries(pairs)` (tạo object từ mảng cặp `[key, value]`).

## 2. Thao tác thuộc tính

```js
const u = { a: 1, b: undefined };
console.log('b' in u, u.b === undefined); // true true
console.log('toString' in u); // true
console.log(Object.hasOwn(u, 'toString')); // false
delete u.a;
console.log(Object.hasOwn(u, 'a')); // false
console.log(Object.keys(u)); // [ 'b' ]
```

Ba cách kiểm tra "có thuộc tính không" khác nhau về phạm vi tìm kiếm:

| Kiểm tra | Tìm trên prototype chain | Ghi chú |
|---|---|---|
| `'k' in o` | Có | Trả `true` dù giá trị là `undefined` |
| `Object.hasOwn(o, 'k')` | Không, chỉ own property | Thay thế cho `o.hasOwnProperty('k')` (ES2022) |
| `o.k !== undefined` | Có | Sai khi giá trị thật sự là `undefined` |

Trong ví dụ, `'toString' in u` là `true` vì `toString` có trên `Object.prototype`. Trace `in`: engine không thấy `toString` trên `u`, đi lên `[[Prototype]]` là `Object.prototype`, thấy ở đó, trả `true`. `Object.hasOwn` chỉ nhìn `u`, nên trả `false`.

Có nhiều cách liệt kê key, và mỗi cách bỏ qua các loại thuộc tính khác nhau:

| Cách liệt kê | Inheritance | Non-enumerable | Symbol |
|---|---|---|---|
| `Object.keys`, `values`, `entries` | Không | Không | Không |
| `for...in` | Có | Không | Không |
| `Object.getOwnPropertyNames` | Không | Có | Không |
| `Reflect.ownKeys` | Không | Có | Có |

`Reflect.ownKeys` là cách liệt kê đầy đủ nhất cho own property.

## 3. Thứ tự key

Đặc tả quy định thứ tự key của `OrdinaryOwnPropertyKeys`: trước tiên là key dạng **số nguyên không âm** theo thứ tự tăng dần, rồi đến key chuỗi theo thứ tự thêm vào, cuối cùng là symbol.

```js
const o = { b: 1, 10: 1, 2: 1, a: 1 };
console.log(Object.keys(o)); // [ '2', '10', 'b', 'a' ]
```

Trace: `'10'` và `'2'` là chỉ số nguyên, nên đứng trước và được sắp tăng dần: `'2'` rồi `'10'`. `'b'` và `'a'` là chuỗi không phải chỉ số, đứng sau theo thứ tự chúng được thêm vào: `b` trước, `a` sau. Thứ tự không phụ thuộc vào thứ tự viết chuỗi trong literal theo cách trực quan.

Vì vậy đừng dùng object làm danh sách có thứ tự khi key có thể là số. Dùng `Map` (giữ thứ tự thêm vào cho mọi loại key) hoặc mảng.

## 4. Property descriptor, getter và setter

Mỗi thuộc tính có một descriptor gồm các cờ. Khi tạo bằng `Object.defineProperty`, mọi cờ mặc định là `false`:

```js
const o = {};
Object.defineProperty(o, 'id', { value: 1 });
console.log(Object.getOwnPropertyDescriptor(o, 'id'));
// { value: 1, writable: false, enumerable: false, configurable: false }
console.log(Object.keys(o)); // []
```

Thuộc tính `id` vừa được tạo không thể gán lại (vì `writable: false`), không hiện trong `Object.keys` (vì `enumerable: false`), và không thể xóa hay đổi descriptor (vì `configurable: false`).

| Cờ | `false` nghĩa là |
|---|---|
| `writable` | Gán giá trị mới bị bỏ qua (strict mode: `TypeError`) |
| `enumerable` | Thuộc tính ẩn khỏi `keys`, `for...in`, spread, `JSON.stringify` |
| `configurable` | Không xóa được, không đổi được descriptor |

Khi viết `{ a: 1 }` trong literal, mọi cờ là `true`. Object literal và `defineProperty` khác nhau ở giá trị mặc định này.

**Accessor property** không lưu giá trị. Nó có `get` và `set`, và giá trị được tính khi đọc hoặc ghi:

```js
const temp = {
  c: 25,
  get f() { return this.c * 9 / 5 + 32; },
  set f(v) { this.c = (v - 32) * 5 / 9; },
};
console.log(temp.f); // 77
temp.f = 212;
console.log(temp.c); // 100
```

Đọc `temp.f` gọi getter với `this = temp`, và getter tính `25 * 9 / 5 + 32 = 77`. Ghi `temp.f = 212` gọi setter với `v = 212`, và setter cập nhật `c` thành 100.

Spread **gọi getter** và chép giá trị kết quả vào object mới. Object mới không có accessor:

```js
let reads = 0;
const src = { get x() { return ++reads; } };
const copy = { ...src };
console.log(copy.x, copy.x, reads); // 1 1 1
```

Trace: `{ ...src }` gọi getter `x` một lần, `reads` thành 1, `copy.x` là giá trị số `1` cố định. Hai lần đọc `copy.x` sau đó không gọi getter nào, nên `reads` vẫn là 1.

## 5. Đóng băng object

Ba cấp độ khóa, từ nhẹ đến mạnh:

| | Thêm thuộc tính | Xóa thuộc tính | Sửa giá trị |
|---|---|---|---|
| `Object.preventExtensions` | Không | Được | Được |
| `Object.seal` | Không | Không | Được |
| `Object.freeze` | Không | Không | Không |

Ba hàm này tác động lên **một cấp**: chúng đặt cờ trên các thuộc tính của chính object đó, không đi vào object con. Muốn khóa sâu, phải recursion:

```js
function deepFreeze(obj) {
  for (const v of Object.values(obj)) {
    if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  }
  return Object.freeze(obj);
}
const cfg = deepFreeze({ db: { port: 5432 } });
console.log(Object.isFrozen(cfg.db)); // true
```

Hàm `deepFreeze` duyệt giá trị của từng thuộc tính. Với object con chưa bị freeze, nó recursion vào trước, rồi mới freeze object hiện tại. Kiểm tra `!Object.isFrozen(v)` giúp tránh vòng lặp vô hạn khi có tham chiếu vòng.

## 6. Sao chép object

### Shallow copy

Shallow copy chỉ tạo object ngoài cùng mới. Các object con vẫn là reference chung:

```js
const original = { key: { nested: 'value' }, list: ['HN'] };
const s1 = { ...original };
const s2 = Object.assign({}, original);

console.log(s1 === original, s1.key === original.key); // false true
s2.key.nested = 'new value';
console.log(original.key.nested); // new value
```

`s1` và `s2` là hai object mới, nhưng `key` là cùng một object. Sửa `s2.key.nested` cũng sửa `original.key.nested`.

Mảng có các cách tương đương: `arr.slice()`, `[...arr]`, `Array.from(arr)`.

Copy bằng vòng lặp chỉ nên dùng để hiểu cơ chế. `for...in` lấy cả key inheritance, nên phải lọc bằng `Object.hasOwn`:

```js
const user = { name: 'John', age: 30 };
const clone = {};
for (const k in user) {
  if (Object.hasOwn(user, k)) clone[k] = user[k];
}
console.log(clone); // { name: 'John', age: 30 }
```

### Deep copy

`structuredClone` là hàm có trong môi trường (trình duyệt và Node 17 trở lên), được định nghĩa bởi đặc tả HTML chứ không phải ECMAScript. Nó dùng thuật toán structured clone: duyệt recursion, giữ nguyên các kiểu built-in và xử lý tham chiếu vòng:

```js
const src = { name: 'John', city: ['HN', 'DN'], at: new Date(0), tags: new Set([1]) };
src.self = src; // vòng tham chiếu
const copy = structuredClone(src);
console.log(copy.city === src.city); // false
console.log(copy.at instanceof Date, copy.tags instanceof Set); // true true
console.log(copy.self === copy); // true
```

Dòng cuối cho thấy tham chiếu vòng được giữ đúng: `copy.self` trỏ về chính `copy`, không phải về `src`.

Cách hay gặp là `JSON.parse(JSON.stringify(x))`, nhưng nó làm mất hoặc đổi kiểu dữ liệu:

```js
const lost = JSON.parse(JSON.stringify({
  a: undefined, b: () => 1, c: new Date(0), d: NaN, e: new Map([[1, 2]]),
}));
console.log(lost); // { c: '1970-01-01T00:00:00.000Z', d: null, e: {} }
```

Từng mất mát: `undefined` và function bị bỏ hẳn; `Date` thành chuỗi ISO (vì `JSON.stringify` gọi `toJSON`), không còn là Date; `NaN` thành `null`; `Map` thành object rỗng vì nó không có own enumerable property nào.

| | `structuredClone` | JSON round-trip | `lodash.cloneDeep` |
|---|---|---|---|
| `Date`, `Map`, `Set`, `RegExp` | Giữ đúng kiểu | Mất | Giữ đúng kiểu |
| `undefined`, `NaN`, `BigInt` | Giữ | Mất, hoặc ném lỗi với `BigInt` | Giữ |
| Vòng tham chiếu | Giữ | Ném lỗi | Giữ |
| Function | Ném `DataCloneError` | Bỏ mất | Giữ reference |
| Prototype của class | Mất, thành object thường | Mất | Giữ |

```js
class P { hi() {} }
console.log(structuredClone(new P()) instanceof P); // false
try {
  structuredClone({ f() {} });
} catch (e) {
  console.log(e.name); // DataCloneError
}
```

`structuredClone(new P())` không giữ prototype. Kết quả là object thường, nên `instanceof P` là `false`. Function không thể clone vì nó không có dạng dữ liệu để truyền đi.

### Cập nhật bất biến

Với state trong React hoặc Redux, thường không cần deep copy. Chỉ cần tạo bản mới của **đường đi** dẫn tới chỗ thay đổi, còn các nhánh khác được chia sẻ. Đây là structural sharing:

```js
const state = { user: { name: 'An', prefs: { dark: false } }, posts: [1, 2] };
const next = {
  ...state,
  user: { ...state.user, prefs: { ...state.user.prefs, dark: true } },
};
console.log(next.posts === state.posts, state.user.prefs.dark); // true false
```

Trace: `next` là object mới. `posts` không đổi nên `next.posts` vẫn trỏ tới cùng mảng. `user` đổi, nên được tạo mới, và `prefs` cũng đổi nên được tạo mới. `state` vẫn nguyên vẹn, `state.user.prefs.dark` là `false`.

Thư viện Immer cho phép viết kiểu "sửa trực tiếp" trên một bản nháp (draft), rồi tự tạo bản mới bằng structural sharing. Redux Toolkit dùng Immer bên trong.

## 7. Gộp và gom nhóm

```js
const merged = { ...{ a: 1, b: 1 }, ...{ b: 2 } };
console.log(merged); // { a: 1, b: 2 }

const prices = { pen: 2, book: 10 };
const doubled = Object.fromEntries(
  Object.entries(prices).map(([k, v]) => [k, v * 2]),
);
console.log(doubled); // { pen: 4, book: 20 }

const g = Object.groupBy([1, 2, 3, 4], (n) => (n % 2 ? 'le' : 'chan'));
console.log(g.le, g.chan); // [ 1, 3 ] [ 2, 4 ]
```

Khi spread hai object có key trùng, key đứng sau ghi đè key đứng trước. Trong ví dụ, `b` từ object thứ hai thắng.

`Object.groupBy` là ES2024. Nó trả về object có prototype là `null`, nên không có `toString` hay `hasOwnProperty` và `g.constructor` là `undefined`. Key của kết quả luôn là chuỗi (hoặc symbol), vì `Object.groupBy` ép key thành property key. Khi cần giữ key nguyên kiểu, ví dụ số và chuỗi khác nhau, hoặc key là object, dùng `Map.groupBy`.

## 8. Proxy và Reflect

`Proxy` bọc một object và chặn các thao tác trên nó (get, set, has, deleteProperty, apply...) qua **trap**. `Reflect` cung cấp hành vi mặc định cho từng thao tác, và trap thường gọi `Reflect` để chuyển tiếp:

```js
const validated = new Proxy({}, {
  set(target, prop, value, receiver) {
    if (prop === 'age' && !Number.isInteger(value)) throw new TypeError('age phải là số nguyên');
    return Reflect.set(target, prop, value, receiver);
  },
});
validated.age = 20;
console.log(validated.age); // 20
try { validated.age = 'x'; } catch (e) { console.log(e.message); } // age phải là số nguyên
```

Trace `validated.age = 'x'`:

1. Engine gọi trap `set` với `target = {}`, `prop = 'age'`, `value = 'x'`.
2. Điều kiện `prop === 'age'` đúng, `Number.isInteger('x')` là `false`, nên trap ném `TypeError`.
3. Gán không xảy ra. Object đích vẫn không có `age` đến khi lệnh gán hợp lệ được chạy.

Nếu trap không gọi `Reflect.set` mà trả về `true`, engine coi như thành công và không ghi gì. Đây là lý do trap cần chuyển tiếp rõ ràng.

Vue 3 dùng Proxy cho reactivity. Immer dùng Proxy để ghi nhận thay đổi trên draft. Proxy có chi phí: mỗi thao tác đi qua trap, và `#private` field không đi qua được Proxy vì private field gắn với instance thật, không phải với Proxy bọc nó.

## 9. Hidden class trong V8

Đặc tả chỉ quy định ngữ nghĩa của object, không quy định cách lưu. V8 lưu thuộc tính theo **hidden class** (còn gọi là map hoặc shape): mô tả hình dạng gồm tên và thứ tự thuộc tính, cùng descriptor của chúng. Các object có cùng hidden class chia sẻ mô tả này, và giá trị lưu riêng ở từng object.

Thứ tự thêm thuộc tính tạo ra hidden class khác nhau:

```js
const p1 = { x: 1, y: 2 };
const p2 = { x: 3, y: 4 };
const p3 = { y: 1, x: 2 };
console.log(%HaveSameMap(p1, p2)); // true
console.log(%HaveSameMap(p1, p3)); // false
```

`p1` và `p2` được tạo cùng thứ tự `x` rồi `y`, nên dùng chung hidden class. `p3` thêm `y` trước, nên có hidden class khác dù cùng key. Cần chạy với `node --allow-natives-syntax` để dùng `%HaveSameMap`.

Khi code truy cập `p.x` ở nhiều chỗ, V8 dùng **inline cache** để ghi nhớ hidden class đã gặp tại vị trí đó và vị trí của `x` trong hidden class. Nếu các object đi qua vị trí đó có cùng hidden class, truy cập rất nhanh. Nếu hidden class đa dạng, cache bị trượt (miss) và tốc độ giảm.

Từ đây có các khuyến nghị thực tế, và chúng không phải quy tắc của ngôn ngữ:

- Tạo object có cùng cấu trúc theo cùng thứ tự, ví dụ đều khởi tạo đủ các key trong constructor hoặc literal.
- Tránh `delete` thuộc tính trên object đang dùng nhiều, vì nó có thể chuyển object sang chế độ dictionary (chậm hơn).
- Thêm thuộc tính không đồng nhất giữa các object cùng loại làm tăng số hidden class.

Chi tiết này phụ thuộc phiên bản V8. Không nên viết code dựa vào nó để đúng về ngữ nghĩa.

## 10. Lỗi thường gặp

Dùng object thường làm từ điển với key từ người dùng sẽ gặp các key inheritance từ `Object.prototype`:

```js
const counts = {};
console.log(typeof counts['constructor']); // function
// ✅ Map, hoặc object không có prototype
const safe = Object.create(null);
console.log(safe.constructor); // undefined
```

Với `counts`, `counts['constructor']` không `undefined` mà là hàm `Object`, nên code kiểm tra "key có tồn tại chưa" sẽ sai. `Object.create(null)` tạo object không có prototype, nên không có key inheritance nào. `Map` là lựa chọn rõ ràng hơn.

**Prototype pollution** xảy ra khi một hàm merge recursion dữ liệu không đáng tin cậy mà không chặn key `__proto__`, `constructor` hay `prototype`. Truy cập `obj.__proto__` trả về prototype thật của `obj`. Nếu hàm merge gán thuộc tính vào đó, nó sửa một object dùng chung. Khi đích là `Object.prototype`, mọi object trong ứng dụng bị ảnh hưởng:

```js
const payload = JSON.parse('{"__proto__": {"isAdmin": true}}');
const unsafeMerge = (t, s) => {
  for (const k in s) {
    if (typeof s[k] === 'object') unsafeMerge((t[k] ??= {}), s[k]);
    else t[k] = s[k];
  }
};
unsafeMerge({}, payload);
console.log({}.isAdmin); // true
delete Object.prototype.isAdmin;
```

Trace: `JSON.parse` tạo một object có own property tên `__proto__` (JSON.parse không gán prototype, chỉ tạo property). Khi `unsafeMerge` gặp key `__proto__` với giá trị object, nó lấy `t['__proto__']`, là `Object.prototype` của `{}`, rồi recursion vào và gán `isAdmin = true` lên đó. Mọi object khác giờ có `isAdmin`. Dòng `delete` ở cuối dọn lại để không ảnh hưởng các phần sau của file.

Cách phòng: dùng `Object.create(null)` cho đích, bỏ qua key `__proto__`, `constructor`, `prototype`, hoặc dùng `Map`.

## 11. Câu hỏi phỏng vấn

> [!question]- Shallow copy và deep copy khác gì?
> Shallow chỉ sao chép cấp đầu, object con được dùng chung. Deep sao chép recursion để không còn chia sẻ reference nào.

> [!question]- Cách deep copy tốt nhất?
> `structuredClone` cho dữ liệu thuần, gồm các kiểu built-in và tham chiếu vòng. Nếu có function hoặc class instance cần giữ prototype, viết logic riêng hoặc dùng thư viện. Với state, ưu tiên cập nhật theo đường đi (structural sharing) thay vì clone toàn bộ.

> [!question]- `Object.freeze` khác `const` thế nào?
> `const` cấm gán lại binding. `Object.freeze` cấm thêm, xóa và sửa thuộc tính của object, nhưng chỉ ở một cấp.

> [!question]- Vì sao thứ tự thêm thuộc tính quan trọng với hiệu năng?
> Vì V8 gắn hidden class theo thứ tự và tập key. Các object có cùng hình dạng chia sẻ inline cache, nên truy cập nhanh hơn. Đây là chi tiết của V8, không phải quy định của ngôn ngữ.

## Tham khảo

- [MDN: Working with objects](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Working_with_objects)
- [MDN: structuredClone](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
- [HTML: Structured data](https://html.spec.whatwg.org/multipage/structured-data.html)
- [ECMAScript: OrdinaryOwnPropertyKeys](https://tc39.es/ecma262/multipage/ordinary-and-exotic-objects-behaviours.html#sec-ordinaryownpropertykeys)

---

- Trước đó: [this, call, apply, bind](07-this-binding.md)
- Tiếp theo: [Prototype và class](09-prototypes-classes.md)
