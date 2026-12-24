---
title: "Map, Set, WeakMap, WeakSet"
status: done
---

# Map, Set, WeakMap, WeakSet

> [!summary] Tóm tắt
> - `Map`: key **kiểu bất kỳ**, giữ thứ tự thêm, có `size`. `Set`: tập giá trị không trùng.
> - So khớp key theo **SameValueZero**: `NaN` bằng `NaN`, `-0` bằng `0`, object so theo **reference**.
> - `WeakMap`/`WeakSet` giữ key **yếu**: không ngăn GC thu key, nên **không có `size` và không duyệt được**.
> - Phép toán tập hợp của `Set` là ES2025. `getOrInsert` và `getOrInsertComputed` của `Map` là ES2026.

## Mục lục

- [1. Map](#1-map)
- [2. Cách Map lưu dữ liệu](#2-cách-map-lưu-dữ-liệu)
- [3. Map hay object](#3-map-hay-object)
- [4. Set](#4-set)
- [5. Phép toán tập hợp](#5-phép-toán-tập-hợp)
- [6. WeakMap và WeakSet](#6-weakmap-và-weakset)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Map

```js
const m = new Map([['a', 1]]);
const objKey = { id: 1 };
m.set(objKey, 'object').set(NaN, 'nan');

console.log(m.size); // 3
console.log(m.get('a'), m.get(objKey), m.get(NaN)); // 1 object nan
console.log(m.get({ id: 1 })); // undefined: object khác reference
console.log(m.has('a'), m.delete('a'), m.has('a')); // true true false
```

`m['a'] = 1` là thuộc tính thường gắn vào object `Map`, không đi qua bảng dữ liệu của `Map`. `get`, `size` và `for...of` không thấy nó:

```js
const bad = new Map();
bad['a'] = 1;
console.log(bad.size, bad.get('a')); // 0 undefined
```

**Upsert** (ES2026): lấy giá trị, nếu chưa có thì chèn. `getOrInsertComputed` chỉ gọi hàm tạo giá trị khi key thiếu:

```js
const groups = new Map();
for (const word of ['an', 'ba', 'ăn', 'am']) {
  groups.getOrInsertComputed(word[0], () => []).push(word);
}
console.log([...groups.keys()]); // [ 'a', 'b', 'ă' ]
console.log(groups.get('a')); // [ 'an', 'am' ]
```

Nếu dùng `getOrInsert(key, value)`, giá trị được tạo **trước** mỗi lần gọi, dù key đã tồn tại. Với mảng hay object, điều này cấp phát thừa mỗi vòng lặp.

`Map.groupBy` (ES2024) làm việc tương tự nhưng cho cả mảng:

```js
const byLen = Map.groupBy(['a', 'bb', 'c'], (s) => s.length);
console.log(byLen.get(1)); // [ 'a', 'c' ]
```

## 2. Cách Map lưu dữ liệu

Map giữ hai cấu trúc song song:

- Một **bảng băm** (hash table) để tìm entry theo key trung bình O(1).
- Một **danh sách entry có thứ tự** để duyệt đúng thứ tự thêm vào.

Khi `delete`, entry được đánh dấu đã xóa thay vì dịch chuyển mảng, nên `delete` cũng là O(1). Engine dọn các entry đã xóa khi bảng được tổ chức lại.

Hệ quả khi sửa Map trong lúc duyệt:

```js
const m = new Map([['a', 1], ['b', 2]]);
for (const [k] of m) {
  console.log(k);            // in ra: a, c
  if (k === 'a') { m.delete('b'); m.set('c', 3); }
}
```

`b` bị xóa trước khi tới nên không được duyệt. `c` được thêm vào cuối và **được duyệt**. Đừng xóa và thêm trong lúc duyệt nếu logic không chịu được điều này; duyệt một bản sao `[...m]` nếu cần.

Bảng băm dùng **SameValueZero** để so key: giống `===`, nhưng `NaN` bằng `NaN`. `-0` và `0` cùng là một key:

```js
const m2 = new Map([[NaN, 'x']]);
console.log(m2.get(NaN)); // x
const m3 = new Map([[0, 'zero']]);
console.log(m3.get(-0)); // zero
```

LRU cache khai thác thứ tự của Map: đưa phần tử vừa dùng về cuối, và xóa phần tử đầu khi vượt giới hạn:

```js
class LRU {
  #map = new Map();
  constructor(limit) { this.limit = limit; }
  get(k) {
    if (!this.#map.has(k)) return undefined;
    const v = this.#map.get(k);
    this.#map.delete(k);
    this.#map.set(k, v);                    // đưa về cuối: mới dùng nhất
    return v;
  }
  set(k, v) {
    this.#map.delete(k);
    this.#map.set(k, v);
    if (this.#map.size > this.limit) {
      this.#map.delete(this.#map.keys().next().value); // xóa phần tử cũ nhất (đầu)
    }
  }
  keys() { return [...this.#map.keys()]; }
}
const c = new LRU(2);
c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
console.log(c.keys()); // [ 'a', 'c' ]
```

Cache này có O(1) cho mỗi thao tác mà không cần danh sách liên kết tự viết.

## 3. Map hay object

| | `Map` | Object |
|---|---|---|
| Kiểu key | Bất kỳ | String, symbol |
| Key từ prototype | Không | Có (trừ `Object.create(null)`) |
| Đếm phần tử | `size`, O(1) | `Object.keys(o).length`, tạo mảng |
| Thứ tự | Theo thêm vào | Key số tăng dần trước, rồi chuỗi theo thêm vào |
| Serialize JSON | Không tự động | Có |
| Thêm, xóa thường xuyên | Tối ưu | Chậm hơn, đặc biệt khi xóa |

Object hợp với **record**: tập trường biết trước, đọc bằng `obj.field`. Map hợp với **từ điển** động: key đến từ dữ liệu, số lượng không biết trước.

```js
const m = new Map([['a', 1]]);
console.log(JSON.stringify(m)); // {}
console.log(JSON.stringify(Object.fromEntries(m))); // {"a":1}
console.log(new Map(Object.entries({ b: 2 })).get('b')); // 2
```

Object có một rủi ro thực tế: key như `__proto__`, `constructor` có thể xung đột với thuộc tính có sẵn. Map không có vấn đề này vì không có prototype để đụng vào.

## 4. Set

```js
const s = new Set([1, 2, 2, NaN, NaN]);
console.log(s.size); // 3
s.add(3).delete(1);
console.log([...s]); // [ 2, NaN, 3 ]
console.log(new Set([{}, {}]).size); // 2: hai object khác reference
```

`has` trung bình O(1). Dùng Set thay vì `array.includes` (O(n)) khi cần kiểm tra thành viên nhiều lần:

```js
const blocked = ['a', 'b', 'c'];
const blockedSet = new Set(blocked);
console.log(blocked.includes('c'), blockedSet.has('c')); // true true
```

Chi phí tạo Set là O(n). Chỉ đáng dùng khi số lần tra cứu đủ lớn để bù chi phí tạo.

## 5. Phép toán tập hợp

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

Tất cả đều trả về Set **mới**, không sửa `a` hay `b`. `union` và các phép khác nhận đối số là **set-like** (có `size`, `has`, `keys`), không cần là `Set`.

Trước ES2025, cùng kết quả cần viết tay:

```js
const a = new Set([1, 2, 3]);
const b = new Set([3, 4]);
const diff = [...a].filter((x) => !b.has(x)); // a \ b
console.log(diff); // [ 1, 2 ]
```

## 6. WeakMap và WeakSet

Key của WeakMap phải là **object** hoặc symbol không đăng ký (ES2023). Tham chiếu đến key là **yếu**: nếu không còn đường nào khác đến key, GC có thể thu key và entry biến mất.

Cơ chế dựa trên **ephemeron**: value chỉ được giữ sống khi key còn sống. Vì vậy value không tạo ra tham chiếu gián tiếp giữ key lại. Đây là điểm khác với `Map`, vốn giữ key và value vĩnh viễn cho đến khi bị xóa.

Vì thời điểm GC không xác định, WeakMap không có `size`, không có `keys()`, và không duyệt được. Đó là cái giá để đổi lấy việc không rò rỉ bộ nhớ.

Dùng khi cần gắn dữ liệu phụ vào object không sở hữu, với vòng đời theo object:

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
// tính lại | 6 6
```

Khi `data` không còn được tham chiếu, cache không giữ nó lại. Dùng `Map` ở đây sẽ giữ lại mọi mảng từng được truyền vào, dù không còn ai dùng chúng.

WeakSet đánh dấu "đã xử lý" mà không giữ node lại. Ví dụ phát hiện vòng lặp trong đồ thị:

```js
const visited = new WeakSet();
function walk(node) {
  if (visited.has(node)) return 0;       // đã thấy: dừng, tránh lặp vô hạn
  visited.add(node);
  return 1 + (node.next ? walk(node.next) : 0);
}
const n1 = {};
n1.next = { next: n1 };
console.log(walk(n1)); // 2
```

Key không phải object là lỗi:

```js
try {
  new WeakMap().set('chuỗi', 1);
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

`WeakRef` và `FinalizationRegistry` (ES2021) cho phép tham chiếu yếu trực tiếp và callback sau khi object bị thu. Thời điểm callback chạy không được đảm bảo, nên chỉ dùng cho tối ưu (ví dụ cache lớn), không dùng cho logic bắt buộc như đóng file.

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn Map thay object?
> Khi key động hoặc không phải chuỗi, khi thêm và xóa thường xuyên, khi cần `size` và thứ tự ổn định, hoặc khi key đến từ người dùng (tránh xung đột với prototype).

> [!question]- WeakMap khác Map thế nào?
> Key chỉ là object hoặc symbol, và được giữ yếu. Value không giữ key sống (ephemeron). Không có `size`, không duyệt được. Dùng để gắn metadata vào object có vòng đời riêng.

> [!question]- Vì sao `new Set([{a:1}, {a:1}]).size` là 2?
> Set so khớp theo SameValueZero, với object thì là so reference. Hai literal là hai object khác nhau.

## Tham khảo

- [MDN: Keyed collections](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Keyed_collections)
- [MDN: Set composition methods](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set)
- [TC39: Upsert (đã finished, ES2026)](https://github.com/tc39/proposal-upsert)

---

- Trước đó: [Destructuring và spread](11-destructuring-spread.md)
- Tiếp theo: [Iterator và generator](13-iterators-generators.md)
