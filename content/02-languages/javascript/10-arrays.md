---
title: "Array và các method"
status: done
---

# Array và các method

> [!summary] Tóm tắt 30 giây
> - Array là object với key số và `length` tự cập nhật.
> - Nhớ method nào **sửa mảng gốc** (`push`, `splice`, `sort`, `reverse`) và method nào trả **bản mới** (`map`, `filter`, `slice`, `toSorted`).
> - `sort()` mặc định so theo **chuỗi**: luôn truyền comparator cho số.
> - ES2023 thêm `toSorted`, `toReversed`, `toSpliced`, `with`, `findLast`.

## Mục lục

- [1. Tạo mảng](#1-tạo-mảng)
- [2. Thêm và xóa (sửa mảng gốc)](#2-thêm-và-xóa-sửa-mảng-gốc)
- [3. Trích và nối (không sửa gốc)](#3-trích-và-nối-không-sửa-gốc)
- [4. Tìm kiếm và kiểm tra](#4-tìm-kiếm-và-kiểm-tra)
- [5. map, filter, reduce, forEach](#5-map-filter-reduce-foreach)
- [6. Sắp xếp](#6-sắp-xếp)
- [7. Bản immutable mới](#7-bản-immutable-mới)
- [8. Bảng tổng hợp và độ phức tạp](#8-bảng-tổng-hợp-và-độ-phức-tạp)
- [9. length, lỗ hổng và TypedArray](#9-length-lỗ-hổng-và-typedarray)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Tạo mảng

```js
console.log([1, 2, 3]); // [ 1, 2, 3 ]
console.log(Array.of(3)); // [ 3 ]
console.log(Array(3).length); // 3
console.log(Array.from('abc')); // [ 'a', 'b', 'c' ]
console.log(Array.from({ length: 3 }, (_, i) => i * 2)); // [ 0, 2, 4 ]
console.log(Array(3).fill(0)); // [ 0, 0, 0 ]
console.log(Array.isArray([])); // true
```

`Array.from` nhận **iterable** hoặc **array-like** (có `length`). `Array.fromAsync` (ES2026) làm tương tự với async iterable.

❌ `fill` với object dùng chung một reference:

```js
const bad = Array(2).fill([]);
bad[0].push(1);
console.log(bad); // [ [ 1 ], [ 1 ] ]
const good = Array.from({ length: 2 }, () => []);
good[0].push(1);
console.log(good); // [ [ 1 ], [] ]
```

## 2. Thêm và xóa (sửa mảng gốc)

| Method | Làm gì | Trả về |
|---|---|---|
| `push(...x)` | Thêm cuối | Độ dài mới |
| `pop()` | Xóa cuối | Phần tử bị xóa |
| `unshift(...x)` | Thêm đầu | Độ dài mới |
| `shift()` | Xóa đầu | Phần tử bị xóa |
| `splice(start, deleteCount, ...items)` | Xóa và/hoặc chèn tại vị trí bất kỳ | Mảng phần tử bị xóa |

```js
const langs = ['JS', 'Java', 'C#'];
console.log(langs.pop()); // C#
console.log(langs.push('Ruby')); // 3
console.log(langs.shift()); // JS
console.log(langs.unshift('Go')); // 3
console.log(langs); // [ 'Go', 'Java', 'Ruby' ]
console.log(langs.splice(1, 1)); // [ 'Java' ]
console.log(langs.splice(1, 0, 'Rust')); // []
console.log(langs); // [ 'Go', 'Rust', 'Ruby' ]
```

## 3. Trích và nối (không sửa gốc)

```js
const animals = ['ant', 'bison', 'camel', 'duck', 'elephant'];
console.log(animals.slice(2)); // [ 'camel', 'duck', 'elephant' ]
console.log(animals.slice(2, 4)); // [ 'camel', 'duck' ]
console.log(animals.slice(-2)); // [ 'duck', 'elephant' ]
console.log(animals.slice(2, -1)); // [ 'camel', 'duck' ]
console.log(animals.at(-1)); // elephant
console.log([1, 2].concat([3], 4)); // [ 1, 2, 3, 4 ]
console.log(['JS', 'C#'].join(' / ')); // JS / C#
console.log(['JS', 'C#'].join('')); // JSC#
console.log(['JS', 'C#'].toString()); // JS,C#
```

`slice(start, end)` lấy đến `end - 1`. `slice()` không đối số là shallow copy.

```js
console.log([1, [2, [3, [4]]]].flat()); // [ 1, 2, [ 3, [ 4 ] ] ]
console.log([1, [2, [3, [4]]]].flat(Infinity)); // [ 1, 2, 3, 4 ]
console.log(['a b', 'c'].flatMap((s) => s.split(' '))); // [ 'a', 'b', 'c' ]
```

## 4. Tìm kiếm và kiểm tra

| Method | Trả về | Dừng sớm |
|---|---|---|
| `indexOf(x)`, `lastIndexOf(x)` | Index hoặc `-1` (dùng `===`) | ✓ |
| `includes(x)` | boolean (tìm được `NaN`) | ✓ |
| `find(fn)`, `findLast(fn)` | Phần tử hoặc `undefined` | ✓ |
| `findIndex(fn)`, `findLastIndex(fn)` | Index hoặc `-1` | ✓ |
| `some(fn)` | Có **ít nhất một** thỏa | ✓ |
| `every(fn)` | **Tất cả** thỏa | ✓ |

```js
const nums = [5, 12, 8, 130];
console.log(nums.find((n) => n > 10)); // 12
console.log(nums.findLast((n) => n > 10)); // 130
console.log(nums.findIndex((n) => n > 100)); // 3
console.log(nums.some((n) => n < 6), nums.every((n) => n > 6)); // true false
console.log([].every(Boolean), [].some(Boolean)); // true false
```

## 5. map, filter, reduce, forEach

Callback nhận `(item, index, array)`.

| Method | Dùng để | Trả về |
|---|---|---|
| `forEach` | Side effect | `undefined` |
| `map` | Biến đổi 1-1 | Mảng mới cùng độ dài |
| `filter` | Lọc | Mảng mới ngắn hơn hoặc bằng |
| `reduce` | Gộp thành một giá trị bất kỳ | Accumulator cuối |

`forEach` không tự sửa mảng; muốn sửa phải gán `array[index] = ...` trong callback.

```js
const cart = [{ name: 'bút', price: 5, qty: 2 }, { name: 'vở', price: 10, qty: 1 }];
console.log(cart.map((i) => i.name)); // [ 'bút', 'vở' ]
console.log(cart.filter((i) => i.price > 7).length); // 1
console.log(cart.reduce((sum, i) => sum + i.price * i.qty, 0)); // 20
```

`reduce(fn, initial)`: giá trị `return` lần này là `acc` lần sau. Không truyền `initial` thì phần tử đầu làm `acc`, và mảng rỗng ném `TypeError`.

```js
try {
  [].reduce((a, b) => a + b);
} catch (e) {
  console.log(e.message); // Reduce of empty array with no initial value
}
const flat = [1, 2, [3, 4], [5, 6]].reduce((out, item) => out.concat(item), []);
console.log(flat); // [ 1, 2, 3, 4, 5, 6 ]

const byId = [{ id: 'a' }, { id: 'b' }].reduce((m, x) => m.set(x.id, x), new Map());
console.log(byId.size); // 2
```

Mảng lớn mà spread trong `reduce` (`[...acc, x]`) thành O(n²); hãy `push` vào accumulator.

## 6. Sắp xếp

`sort` **sửa mảng gốc** và mặc định đổi phần tử thành chuỗi.

```js
console.log([10, 9, 1].sort()); // [ 1, 10, 9 ]
console.log([10, 9, 1].sort((a, b) => a - b)); // [ 1, 9, 10 ]
console.log([10, 9, 1].sort((a, b) => b - a)); // [ 10, 9, 1 ]
```

Comparator trả số âm (a trước), `0`, hoặc dương (b trước). Từ ES2019 sort **ổn định**, nên sắp xếp nhiều tiêu chí được:

```js
const people = [{ n: 'Bình', a: 30 }, { n: 'An', a: 30 }, { n: 'Ánh', a: 20 }];
const vi = new Intl.Collator('vi');
people.sort((x, y) => x.a - y.a || vi.compare(x.n, y.n));
console.log(people.map((p) => p.n)); // [ 'Ánh', 'An', 'Bình' ]
```

❌ `sort(() => Math.random() - 0.5)` không xáo đều. ✅ Fisher–Yates:

```js
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
console.log(shuffle([1, 2, 3]).length); // 3
```

## 7. Bản immutable mới

ES2023, trả mảng mới, mảng gốc giữ nguyên:

| Sửa gốc | Bản không sửa |
|---|---|
| `sort` | `toSorted` |
| `reverse` | `toReversed` |
| `splice` | `toSpliced` |
| `a[i] = v` | `a.with(i, v)` |

```js
const a = [3, 1, 2];
console.log(a.toSorted()); // [ 1, 2, 3 ]
console.log(a.toReversed()); // [ 2, 1, 3 ]
console.log(a.toSpliced(1, 1, 9, 9)); // [ 3, 9, 9, 2 ]
console.log(a.with(-1, 100)); // [ 3, 1, 100 ]
console.log(a); // [ 3, 1, 2 ]
```

Hữu ích cho React/Redux, nơi cần reference mới để phát hiện thay đổi.

## 8. Bảng tổng hợp và độ phức tạp

| Thao tác | Độ phức tạp |
|---|---|
| Đọc/ghi theo index, `push`, `pop` | O(1) (amortized) |
| `shift`, `unshift`, `splice` ở giữa | O(n) |
| `indexOf`, `includes`, `find`, `map`, `filter`, `reduce` | O(n) |
| `sort` | O(n log n) |

Tra cứu lặp nhiều lần: đổi sang `Set` hoặc `Map`.

```js
const ids = [1, 2, 3];
const banned = new Set([2]);
console.log(ids.filter((id) => !banned.has(id))); // [ 1, 3 ]
```

## 9. length, lỗ hổng và TypedArray

Gán `length` cắt hoặc nới mảng:

```js
const a = [1, 2, 3, 4];
a.length = 2;
console.log(a); // [ 1, 2 ]
a.length = 3;
console.log(2 in a); // false
console.log(a.map((x) => x * 2).length); // 3
```

**Hole** khác `undefined`: `forEach`, `map`, `filter` bỏ qua hole; `for...of`, `find` coi là `undefined`. Tránh tạo mảng thưa.

**TypedArray** (`Uint8Array`, `Float64Array`...) là view có kiểu cố định trên `ArrayBuffer`, dùng cho dữ liệu nhị phân. ES2026 thêm chuyển đổi base64/hex:

```js
const bytes = new Uint8Array([72, 105]);
console.log(bytes.toBase64()); // SGk=
console.log(bytes.toHex()); // 4869
console.log(new Uint8Array([250])[0] + 10, Uint8Array.of(260)[0]); // 260 4
```

## 10. Câu hỏi phỏng vấn

> [!question]- `map` khác `forEach`?
> `map` trả mảng mới từ giá trị return; `forEach` trả `undefined`, dùng cho side effect.

> [!question]- `slice` khác `splice`?
> `slice` trích bản sao, không sửa gốc. `splice` xóa/chèn ngay trên mảng gốc.

> [!question]- Loại phần tử trùng?
> `[...new Set(arr)]` cho primitive. Với object, gom theo key bằng `Map`:
> ```js
> const list = [{ id: 1 }, { id: 2 }, { id: 1 }];
> console.log([...new Map(list.map((x) => [x.id, x])).values()].length); // 2
> ```

> [!question]- Vì sao `[10, 1, 2].sort()` cho `[1, 10, 2]`?
> Không có comparator thì phần tử được so như chuỗi.

## Tham khảo

- [MDN: Array](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array)
- [ECMAScript: Array objects](https://tc39.es/ecma262/multipage/indexed-collections.html)

---

- Trước đó: [Prototype và class](09-prototypes-classes.md)
- Tiếp theo: [Destructuring và spread](11-destructuring-spread.md)
