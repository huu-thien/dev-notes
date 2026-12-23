---
title: "Map, Set, WeakMap, WeakSet"
status: done
---

# Map, Set, WeakMap, WeakSet

> [!summary] Tóm tắt 30 giây
> - `Map`: key **kiểu bất kỳ**, giữ thứ tự thêm, có `size`. `Set`: tập giá trị không trùng.
> - So key theo **SameValueZero**: `NaN` bằng `NaN`, object so theo reference.
> - `WeakMap`/`WeakSet` không ngăn GC thu key, **không duyệt được**.
> - ES2025 thêm phép toán tập hợp; ES2026 thêm `getOrInsert`.

## Mục lục

- [1. Map](#1-map)
- [2. Map hay object](#2-map-hay-object)
- [3. Set](#3-set)
- [4. Phép toán tập hợp](#4-phép-toán-tập-hợp)
- [5. WeakMap và WeakSet](#5-weakmap-và-weakset)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Map

```js
const m = new Map([['a', 1]]);
const objKey = { id: 1 };
m.set(objKey, 'object').set(NaN, 'nan');

console.log(m.size); // 3
console.log(m.get('a'), m.get(objKey), m.get(NaN)); // 1 object nan
console.log(m.get({ id: 1 })); // undefined
console.log(m.has('a'), m.delete('a'), m.has('a')); // true true false
for (const [k, v] of m) console.log(typeof k, v);
// in ra: object object | number nan
```

❌ `m['a'] = 1` chỉ tạo thuộc tính thường, `get`/`size` không thấy.

```js
const m = new Map();
m['a'] = 1;
console.log(m.size, m.get('a')); // 0 undefined
```

**Upsert (ES2026)**: lấy giá trị, chưa có thì chèn.

```js
const groups = new Map();
for (const word of ['an', 'ba', 'ăn', 'am']) {
  groups.getOrInsertComputed(word[0], () => []).push(word);
}
console.log([...groups.keys()]); // [ 'a', 'b', 'ă' ]
console.log(groups.get('a')); // [ 'an', 'am' ]

const count = new Map();
for (const c of 'aab') count.set(c, count.getOrInsert(c, 0) + 1);
console.log(count); // Map(2) { 'a' => 2, 'b' => 1 }
```

`getOrInsertComputed` chỉ gọi hàm khi thiếu key, nên không tạo mảng thừa.

`Map.groupBy` (ES2024):

```js
const byLen = Map.groupBy(['a', 'bb', 'c'], (s) => s.length);
console.log(byLen.get(1)); // [ 'a', 'c' ]
```

**LRU cache** tận dụng thứ tự chèn của Map:

```js
class LRU {
  #map = new Map();
  constructor(limit) { this.limit = limit; }
  get(k) {
    if (!this.#map.has(k)) return undefined;
    const v = this.#map.get(k);
    this.#map.delete(k);
    this.#map.set(k, v);          // đưa về cuối = mới dùng nhất
    return v;
  }
  set(k, v) {
    this.#map.delete(k);
    this.#map.set(k, v);
    if (this.#map.size > this.limit) this.#map.delete(this.#map.keys().next().value);
  }
  keys() { return [...this.#map.keys()]; }
}
const c = new LRU(2);
c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
console.log(c.keys()); // [ 'a', 'c' ]
```

## 2. Map hay object

| | `Map` | Object |
|---|---|---|
| Kiểu key | Bất kỳ | String, symbol |
| Key mặc định từ prototype | Không | Có (trừ `Object.create(null)`) |
| Đếm phần tử | `size` | `Object.keys(o).length` |
| Thứ tự | Theo thêm vào | Key số đứng trước |
| JSON | Không tự động | Có |
| Thêm/xóa thường xuyên | Tối ưu cho việc này | Kém hơn |

Object hợp với **record** có các trường biết trước. Map hợp với **từ điển** động.

```js
const m = new Map([['a', 1]]);
console.log(JSON.stringify(m)); // {}
console.log(JSON.stringify(Object.fromEntries(m))); // {"a":1}
console.log(new Map(Object.entries({ b: 2 })).get('b')); // 2
```

## 3. Set

```js
const s = new Set([1, 2, 2, NaN, NaN]);
console.log(s.size); // 3
s.add(3).delete(1);
console.log([...s]); // [ 2, NaN, 3 ]
console.log(s.has(NaN)); // true
console.log(new Set([{}, {}]).size); // 2
```

`has` trung bình O(1), thay cho `array.includes` O(n) khi tra nhiều lần.

## 4. Phép toán tập hợp

ES2025:

```js
const a = new Set([1, 2, 3]);
const b = new Set([3, 4]);
console.log([...a.union(b)]); // [ 1, 2, 3, 4 ]
console.log([...a.intersection(b)]); // [ 3 ]
console.log([...a.difference(b)]); // [ 1, 2 ]
console.log([...a.symmetricDifference(b)]); // [ 1, 2, 4 ]
console.log(new Set([1]).isSubsetOf(a)); // true
console.log(a.isSupersetOf(b), a.isDisjointFrom(b)); // false false
```

Tất cả trả Set **mới**, không sửa `a`.

## 5. WeakMap và WeakSet

Key phải là **object** hoặc symbol không đăng ký (ES2023). Tham chiếu tới key là **yếu**: nếu không còn nơi nào khác giữ key, entry được GC dọn. Vì thời điểm dọn không xác định nên không có `size` và không duyệt được.

Dùng để gắn dữ liệu phụ vào object **không sở hữu**, và cache theo object:

```js
const cache = new WeakMap();
function stats(arr) {
  if (!cache.has(arr)) {
    console.log('tính lại');
    cache.set(arr, arr.reduce((a, b) => a + b, 0));
  }
  return cache.get(arr);
}
const data = [1, 2, 3];
console.log(stats(data), stats(data));
// in ra: tính lại | 6 6
```

```js
const visited = new WeakSet();
function walk(node) {
  if (visited.has(node)) return 0;       // tránh lặp vô hạn
  visited.add(node);
  return 1 + (node.next ? walk(node.next) : 0);
}
const n1 = {};
n1.next = { next: n1 };
console.log(walk(n1)); // 2
```

```js
try {
  new WeakMap().set('chuỗi', 1);
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

`WeakRef` và `FinalizationRegistry` (ES2021) cho tham chiếu yếu trực tiếp và callback sau khi thu hồi. Hành vi phụ thuộc GC, chỉ dùng cho tối ưu, không dùng cho logic bắt buộc.

## 6. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn Map thay object?
> Key động hoặc không phải chuỗi, thêm/xóa nhiều, cần `size` và thứ tự, key đến từ người dùng.

> [!question]- WeakMap khác Map?
> Key chỉ là object/symbol, giữ yếu, không duyệt được, không có `size`. Tránh leak khi gắn metadata vào object có vòng đời riêng.

> [!question]- Vì sao `new Set([{a:1},{a:1}]).size` là 2?
> Set so theo reference, hai literal là hai object.

## Tham khảo

- [MDN: Keyed collections](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Keyed_collections)
- [MDN: Set composition methods](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set)
- [TC39: Upsert](https://github.com/tc39/proposal-upsert)

---

- Trước đó: [Destructuring và spread](11-destructuring-spread.md)
- Tiếp theo: [Iterator và generator](13-iterators-generators.md)
