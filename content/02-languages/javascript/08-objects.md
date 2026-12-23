---
title: "Object: thuộc tính, bất biến và sao chép"
status: done
---

# Object: thuộc tính, bất biến và sao chép

> [!summary] Tóm tắt 30 giây
> - Object là tập **thuộc tính**: key là `string` hoặc `symbol`, kèm **descriptor** (`writable`, `enumerable`, `configurable`, hoặc `get`/`set`).
> - `Object.keys/values/entries` chỉ lấy thuộc tính **own, enumerable, key chuỗi**.
> - `{...obj}` và `Object.assign` là **shallow copy**. Deep copy dùng `structuredClone`.
> - `Object.freeze` cũng chỉ **nông**.

## Mục lục

- [1. Tạo object và cú pháp literal](#1-tạo-object-và-cú-pháp-literal)
- [2. Thao tác thuộc tính](#2-thao-tác-thuộc-tính)
- [3. Thứ tự key](#3-thứ-tự-key)
- [4. Property descriptor, getter và setter](#4-property-descriptor-getter-và-setter)
- [5. Đóng băng object](#5-đóng-băng-object)
- [6. Sao chép object](#6-sao-chép-object)
- [7. Gộp và gom nhóm](#7-gộp-và-gom-nhóm)
- [8. Proxy và Reflect](#8-proxy-và-reflect)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Tạo object và cú pháp literal

```js
const name = 'An';
const key = 'role';
const user = {
  name,                      // shorthand
  [key + 'Name']: 'admin',   // computed key
  hello() { return 'hi ' + this.name; },
};
console.log(user.roleName, user.hello()); // admin hi An
```

Cách khác: `new ClassName()`, `Object.create(proto)`, `Object.fromEntries(pairs)`.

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

| Kiểm tra | Thấy thuộc tính kế thừa | Ghi chú |
|---|---|---|
| `'k' in o` | Có | |
| `Object.hasOwn(o, 'k')` | Không | Thay cho `o.hasOwnProperty` (ES2022) |
| `o.k !== undefined` | Có | Sai khi giá trị là `undefined` |

| Liệt kê | Kế thừa | Non-enumerable | Symbol |
|---|---|---|---|
| `Object.keys` / `values` / `entries` | ✗ | ✗ | ✗ |
| `for...in` | ✓ | ✗ | ✗ |
| `Object.getOwnPropertyNames` | ✗ | ✓ | ✗ |
| `Reflect.ownKeys` | ✗ | ✓ | ✓ |

## 3. Thứ tự key

Thứ tự được đặc tả: key dạng **số nguyên không âm** theo thứ tự tăng dần, rồi key chuỗi theo thứ tự thêm vào, rồi symbol.

```js
const o = { b: 1, 10: 1, 2: 1, a: 1 };
console.log(Object.keys(o)); // [ '2', '10', 'b', 'a' ]
```

Đừng dùng object làm danh sách có thứ tự khi key giống số; dùng `Map` hoặc mảng.

## 4. Property descriptor, getter và setter

```js
const o = {};
Object.defineProperty(o, 'id', { value: 1 });   // mặc định cả 3 cờ là false
console.log(Object.getOwnPropertyDescriptor(o, 'id'));
console.log(Object.keys(o)); // []
```

Kết quả dòng đầu là `{ value: 1, writable: false, enumerable: false, configurable: false }`.

| Cờ | `false` nghĩa là |
|---|---|
| `writable` | Không gán giá trị mới được |
| `enumerable` | Ẩn khỏi `keys`, `for...in`, spread, JSON |
| `configurable` | Không xóa, không đổi cấu hình được |

**Accessor property** tính giá trị khi đọc:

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

Spread **gọi getter** và chép giá trị, không chép getter:

```js
let reads = 0;
const src = { get x() { return ++reads; } };
const copy = { ...src };
console.log(copy.x, copy.x, reads); // 1 1 1
```

## 5. Đóng băng object

| | Thêm thuộc tính | Xóa | Sửa giá trị |
|---|---|---|---|
| `Object.preventExtensions` | ✗ | ✓ | ✓ |
| `Object.seal` | ✗ | ✗ | ✓ |
| `Object.freeze` | ✗ | ✗ | ✗ |

Tất cả chỉ tác dụng **một cấp**. Muốn đóng băng sâu:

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

## 6. Sao chép object

### Shallow copy

Chỉ tạo object ngoài cùng mới; object lồng bên trong vẫn dùng chung.

```js
const original = { key: { nested: 'value' }, list: ['HN'] };
const s1 = { ...original };
const s2 = Object.assign({}, original);

console.log(s1 === original, s1.key === original.key); // false true
s2.key.nested = 'new value';
console.log(original.key.nested); // new value
```

Mảng: `arr.slice()`, `[...arr]`, `Array.from(arr)`.

Copy bằng vòng lặp (chỉ để hiểu cơ chế; `for...in` lấy cả thuộc tính kế thừa nên cần `Object.hasOwn`):

```js
const user = { name: 'John', age: 30 };
const clone = {};
for (const k in user) {
  if (Object.hasOwn(user, k)) clone[k] = user[k];
}
console.log(clone); // { name: 'John', age: 30 }
```

### Deep copy

```js
const src = { name: 'John', city: ['HN', 'DN'], at: new Date(0), tags: new Set([1]) };
src.self = src;                    // vòng tham chiếu
const copy = structuredClone(src);
console.log(copy.city === src.city); // false
console.log(copy.at instanceof Date, copy.tags instanceof Set); // true true
console.log(copy.self === copy); // true
```

`JSON.parse(JSON.stringify(x))` làm mất hoặc đổi kiểu dữ liệu:

```js
const lost = JSON.parse(JSON.stringify({
  a: undefined, b: () => 1, c: new Date(0), d: NaN, e: new Map([[1, 2]]),
}));
console.log(lost); // { c: '1970-01-01T00:00:00.000Z', d: null, e: {} }
```

| | `structuredClone` | JSON round-trip | `lodash.cloneDeep` |
|---|---|---|---|
| `Date`, `Map`, `Set`, `RegExp` | ✓ | ✗ | ✓ |
| `undefined`, `NaN`, `BigInt` | ✓ | ✗ (`BigInt` ném lỗi) | ✓ |
| Vòng tham chiếu | ✓ | ✗ ném lỗi | ✓ |
| Function | ✗ ném `DataCloneError` | Bỏ mất | Giữ reference |
| Prototype của class | ✗ thành object thường | ✗ | ✓ |

```js
class P { hi() {} }
console.log(structuredClone(new P()) instanceof P); // false
try {
  structuredClone({ f() {} });
} catch (e) {
  console.log(e.name); // DataCloneError
}
```

### Cập nhật bất biến

Thường không cần deep copy: chỉ sao chép **đường đi** tới chỗ thay đổi (structural sharing).

```js
const state = { user: { name: 'An', prefs: { dark: false } }, posts: [1, 2] };
const next = { ...state, user: { ...state.user, prefs: { ...state.user.prefs, dark: true } } };
console.log(next.posts === state.posts, state.user.prefs.dark); // true false
```

Thư viện **Immer** cho viết kiểu "sửa trực tiếp" trên bản nháp rồi tự tạo bản mới với structural sharing; Redux Toolkit dùng nó bên trong.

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

`Object.groupBy` (ES2024) trả object có prototype `null`; `Map.groupBy` dùng khi key là object.

## 8. Proxy và Reflect

`Proxy` chặn thao tác trên object (get, set, has, delete, apply...). `Reflect` cung cấp hành vi mặc định tương ứng.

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

Vue 3 dùng Proxy cho reactivity; Immer dùng cho draft. Proxy không trong suốt với private field (`#x`) và làm chậm truy cập.

## 9. Lỗi thường gặp

```js
// ❌ dùng object thường làm từ điển với key từ người dùng
const counts = {};
console.log(typeof counts['constructor']); // function
// ✅ Map, hoặc object không prototype
const safe = Object.create(null);
console.log(safe.constructor); // undefined
```

**Prototype pollution**: deep merge dữ liệu lạ mà không chặn key `__proto__`, `constructor`, `prototype` có thể sửa `Object.prototype` cho cả ứng dụng.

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

## 10. Câu hỏi phỏng vấn

> [!question]- Shallow copy và deep copy khác gì?
> Shallow chỉ sao chép cấp đầu, object con dùng chung. Deep sao chép đệ quy, không chia sẻ reference.

> [!question]- Cách deep copy tốt nhất?
> `structuredClone` cho dữ liệu thuần. Có function hoặc class instance thì viết logic riêng hoặc dùng lodash. Với state, ưu tiên cập nhật theo đường đi.

> [!question]- `Object.freeze` khác `const`?
> `const` cấm gán lại biến; `freeze` cấm sửa thuộc tính của object (nông).

## Tham khảo

- [MDN: Working with objects](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Working_with_objects)
- [MDN: structuredClone](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
- [HTML: Structured data](https://html.spec.whatwg.org/multipage/structured-data.html)

---

- Trước đó: [this, call, apply, bind](07-this-binding.md)
- Tiếp theo: [Prototype và class](09-prototypes-classes.md)
