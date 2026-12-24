---
title: "Array và các method"
status: done
---

# Array và các method

> [!summary] Tóm tắt
> - Array là object có key là chỉ số (chuỗi `'0'`, `'1'`...) và thuộc tính `length` được cập nhật tự động. Đặc tả không yêu cầu bộ nhớ liền kề; đó là chi tiết của engine.
> - Nhớ method nào **sửa mảng gốc** (`push`, `splice`, `sort`, `reverse`) và method nào trả **mảng mới** (`map`, `filter`, `slice`, `toSorted`).
> - `sort()` mặc định so sánh phần tử như **chuỗi** (code unit UTF-16). Với số, luôn truyền comparator.
> - V8 lưu mảng theo **element kind** (packed hoặc holey, smi, double, object, dictionary). Chuyển đổi kind chỉ đi một chiều, nên một mảng có kiểu rộng hơn sẽ không quay lại kiểu hẹp.

## Mục lục

- [1. Tạo mảng](#1-tạo-mảng)
- [2. Thêm và xóa (sửa mảng gốc)](#2-thêm-và-xóa-sửa-mảng-gốc)
- [3. Trích và nối (không sửa gốc)](#3-trích-và-nối-không-sửa-gốc)
- [4. Tìm kiếm và kiểm tra](#4-tìm-kiếm-và-kiểm-tra)
- [5. map, filter, reduce, forEach](#5-map-filter-reduce-foreach)
- [6. Sắp xếp](#6-sắp-xếp)
- [7. Bản immutable mới](#7-bản-immutable-mới)
- [8. Độ phức tạp](#8-độ-phức-tạp)
- [9. length, hole và cách V8 lưu mảng](#9-length-hole-và-cách-v8-lưu-mảng)
- [10. TypedArray](#10-typedarray)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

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

Hai cách tạo gây nhầm lẫn:

- `Array(3)` (không có `new`, và một đối số là số) tạo mảng có `length` là 3 nhưng **không có phần tử nào**. Các vị trí này là hole (xem mục 9). `Array.of(3)` tạo mảng một phần tử là số 3.
- `Array.from` nhận **iterable** (string, Set, Map, generator) hoặc **array-like** (object có `length`). Đối số thứ hai là hàm map, chạy trên từng phần tử khi tạo mảng.

`Array.fromAsync` (ES2026) làm tương tự nhưng nhận async iterable và trả `Promise`. Theo danh sách proposal đã hoàn thành của TC39, mốc là ES2026.

Lỗi thường gặp khi `fill` với object:

```js
const bad = Array(2).fill([]);
bad[0].push(1);
console.log(bad); // [ [ 1 ], [ 1 ] ]

const good = Array.from({ length: 2 }, () => []);
good[0].push(1);
console.log(good); // [ [ 1 ], [] ]
```

Trace `bad`: `fill` đặt cùng một reference của mảng `[]` vào cả hai vị trí. `bad[0]` và `bad[1]` là cùng một mảng, nên `push(1)` vào `bad[0]` cũng hiện ở `bad[1]`. Trace `good`: callback `() => []` chạy hai lần, mỗi lần tạo một mảng mới, nên hai phần tử độc lập.

## 2. Thêm và xóa (sửa mảng gốc)

| Method | Làm gì | Trả về |
|---|---|---|
| `push(...x)` | Thêm vào cuối | Độ dài mới |
| `pop()` | Xóa phần tử cuối | Phần tử bị xóa |
| `unshift(...x)` | Thêm vào đầu | Độ dài mới |
| `shift()` | Xóa phần tử đầu | Phần tử bị xóa |
| `splice(start, deleteCount, ...items)` | Xóa và/hoặc chèn tại vị trí bất kỳ | Mảng các phần tử bị xóa |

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

Trace `splice(1, 0, 'Rust')` trên `['Go', 'Ruby']`: `start = 1`, `deleteCount = 0` nên không xóa gì, và chèn `'Rust'` trước vị trí 1. Các phần tử từ vị trí 1 trở đi dịch sang phải. Trả về mảng rỗng vì không có gì bị xóa.

`shift` và `unshift` phải dịch toàn bộ phần tử còn lại, nên chi phí là O(n). `push` và `pop` chỉ chạm cuối mảng, nên O(1) amortized.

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

`slice(start, end)` lấy đến `end - 1`, và số âm đếm từ cuối. `slice()` không có đối số là shallow copy: các phần tử object vẫn là reference chung.

`concat` nối mảng và giá trị lẻ thành mảng mới. Nếu đối số là mảng, nó được trải ra một cấp.

```js
console.log([1, [2, [3, [4]]]].flat()); // [ 1, 2, [ 3, [ 4 ] ] ]
console.log([1, [2, [3, [4]]]].flat(Infinity)); // [ 1, 2, 3, 4 ]
console.log(['a b', 'c'].flatMap((s) => s.split(' '))); // [ 'a', 'b', 'c' ]
```

`flat()` mặc định chỉ trải một cấp, nên `[3, [4]]` còn lại là mảng lồng. `flatMap` là `map` rồi `flat(1)`, hữu ích khi callback trả về mảng cho mỗi phần tử.

## 4. Tìm kiếm và kiểm tra

| Method | Trả về | Dừng sớm |
|---|---|---|
| `indexOf(x)`, `lastIndexOf(x)` | Index hoặc `-1` (so sánh bằng `===`) | Có |
| `includes(x)` | boolean (tìm được `NaN`, dùng SameValueZero) | Có |
| `find(fn)`, `findLast(fn)` | Phần tử hoặc `undefined` | Có |
| `findIndex(fn)`, `findLastIndex(fn)` | Index hoặc `-1` | Có |
| `some(fn)` | `true` nếu **ít nhất một** phần tử thỏa | Có |
| `every(fn)` | `true` nếu **tất cả** phần tử thỏa | Có |

```js
const nums = [5, 12, 8, 130];
console.log(nums.find((n) => n > 10)); // 12
console.log(nums.findLast((n) => n > 10)); // 130
console.log(nums.findIndex((n) => n > 100)); // 3
console.log(nums.some((n) => n < 6), nums.every((n) => n > 6)); // true false
console.log([].every(Boolean), [].some(Boolean)); // true false
```

`find` dừng ngay khi gặp phần tử đầu tiên thỏa điều kiện. Trace: `5 > 10` là `false`, `12 > 10` là `true`, trả `12`, không xét `8` và `130`.

`every` và `some` trên mảng rỗng trả giá trị "không có phản chứng" và "không có ví dụ". `every` trên mảng rỗng là `true`, `some` là `false`. Đây là hệ quả của phép lượng từ toàn thể và tồn tại.

`indexOf` không tìm được `NaN`, vì `NaN !== NaN`. `includes` dùng SameValueZero nên tìm được. Xem [Coercion và equality](02-coercion-equality.md#4-so-sánh-bằng).

## 5. map, filter, reduce, forEach

Callback nhận `(item, index, array)`.

| Method | Dùng để | Trả về |
|---|---|---|
| `forEach` | Side effect | `undefined` |
| `map` | Biến đổi từng phần tử, giữ độ dài | Mảng mới cùng độ dài |
| `filter` | Lọc theo điều kiện | Mảng mới, độ dài ngắn hơn hoặc bằng |
| `reduce` | Gộp thành một giá trị bất kỳ | Giá trị accumulator cuối cùng |

`forEach` không sửa mảng. Muốn sửa phải gán `array[index] = ...` trong callback.

```js
const cart = [{ name: 'bút', price: 5, qty: 2 }, { name: 'vở', price: 10, qty: 1 }];
console.log(cart.map((i) => i.name)); // [ 'bút', 'vở' ]
console.log(cart.filter((i) => i.price > 7).length); // 1
console.log(cart.reduce((sum, i) => sum + i.price * i.qty, 0)); // 20
```

Trace `reduce`: `sum` bắt đầu là `0`. Với `bút`: `0 + 5 * 2 = 10`. Với `vở`: `10 + 10 * 1 = 20`. Kết quả là giá trị `sum` sau lần gọi cuối.

`reduce(fn, initial)` dùng giá trị trả về của callback làm `acc` cho lần gọi sau. Nếu không truyền `initial`, phần tử đầu tiên làm `acc` ban đầu, và mảng rỗng ném `TypeError`:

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

Với `reduce` gộp mảng, `concat` tạo mảng mới ở mỗi bước. Với mảng lớn, cách này tốn O(n²) thời gian vì mỗi lần sao chép toàn bộ `acc`. Nên dùng `push` vào accumulator đã tạo sẵn, hoặc `flat()`.

## 6. Sắp xếp

`sort` **sửa mảng gốc**, và khi không có comparator, nó chuyển phần tử thành chuỗi rồi so sánh theo code unit:

```js
console.log([10, 9, 1].sort()); // [ 1, 10, 9 ]
console.log([10, 9, 1].sort((a, b) => a - b)); // [ 1, 9, 10 ]
console.log([10, 9, 1].sort((b, a) => a - b)); // [ 10, 9, 1 ]
```

Trace `[10, 9, 1].sort()`: các phần tử thành chuỗi `'10'`, `'9'`, `'1'`. So sánh từng ký tự: `'1'` đứng trước `'10'` (vì `'1'` là tiền tố), và `'10'` trước `'9'` (vì `'1'` < `'9'`). Kết quả `[1, 10, 9]`. Thuật toán không nhìn giá trị số.

Comparator trả số âm (a đứng trước), `0` (giữ nguyên tương đối), hoặc số dương (b đứng trước). Trong dòng thứ ba, đối số đặt tên `(b, a)` và hiệu `a - b` đảo thứ tự, nên sắp giảm dần.

Từ ES2019, `sort` là **stable sort**: phần tử bằng nhau giữ nguyên thứ tự ban đầu. Điều này giúp sắp xếp theo nhiều tiêu chí bằng cách sắp theo tiêu chí phụ trước:

```js
const people = [{ n: 'Bình', a: 30 }, { n: 'An', a: 30 }, { n: 'Ánh', a: 20 }];
const vi = new Intl.Collator('vi');
people.sort((x, y) => x.a - y.a || vi.compare(x.n, y.n));
console.log(people.map((p) => p.n)); // [ 'Ánh', 'An', 'Bình' ]
```

Comparator dùng `||`: nếu `x.a - y.a` khác 0, dùng nó. Nếu bằng 0 (cùng tuổi), so tên theo collation tiếng Việt. `Intl.Collator` đúng hơn so sánh code unit cho tên có dấu.

Xáo trộn mảng cần thuật toán đều. `sort(() => Math.random() - 0.5)` không cho phân phối đều vì comparator không nhất quán và kết quả phụ thuộc thuật toán sort. Dùng Fisher–Yates:

```js
// ❌ sort ngẫu nhiên không đều
// arr.sort(() => Math.random() - 0.5);
// ✅ Fisher–Yates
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

Mỗi bước chọn ngẫu nhiên một phần tử trong phần chưa xét và đặt vào vị trí `i`, với xác suất như nhau. Đây là lý do thuật toán cho phân phối đều.

## 7. Bản immutable mới

ES2023 thêm các method trả về mảng mới, mảng gốc giữ nguyên:

| Sửa gốc | Bản không sửa gốc |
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

`toSpliced(1, 1, 9, 9)` xóa một phần tử tại vị trí 1 (là `1`) rồi chèn `9, 9` vào đó, trên bản sao. `with(-1, 100)` thay phần tử cuối bằng 100. `a` không đổi.

Các method này hữu ích khi làm việc với React hoặc Redux, nơi cần reference mới để phát hiện thay đổi.

## 8. Độ phức tạp

| Thao tác | Độ phức tạp |
|---|---|
| Đọc, ghi theo index; `push`, `pop` | O(1) (amortized cho `push`) |
| `shift`, `unshift`, `splice` ở giữa | O(n) vì phải dịch phần tử |
| `indexOf`, `includes`, `find`, `map`, `filter`, `reduce` | O(n) |
| `sort` | O(n log n) |

Với bài toán tra cứu lặp đi lặp lại, `includes` trên mảng là O(n) mỗi lần. Chuyển sang `Set` để tra O(1) trung bình:

```js
const ids = [1, 2, 3];
const banned = new Set([2]);
console.log(ids.filter((id) => !banned.has(id))); // [ 1, 3 ]
```

Nếu `banned` là mảng, mỗi lần `filter` sẽ quét `banned`, tổng thời gian là O(n·m). Với `Set`, tổng là O(n + m).

## 9. length, hole và cách V8 lưu mảng

### length và hole

Gán `length` cắt hoặc nới mảng:

```js
const a = [1, 2, 3, 4];
a.length = 2;
console.log(a); // [ 1, 2 ]
a.length = 3;
console.log(2 in a); // false
console.log(a.map((x) => x * 2).length); // 3
```

Sau `a.length = 3`, vị trí 2 là **hole**: không có own property tại index đó. `2 in a` là `false`. `a.map` vẫn trả mảng độ dài 3, nhưng bỏ qua hole khi gọi callback, và giữ hole trong kết quả.

Hole khác `undefined` (đã có giá trị `undefined`). `forEach`, `map`, `filter`, `reduce` bỏ qua hole. `for...of`, `find`, `includes` coi hole như `undefined`. Tránh tạo mảng thưa, vì hành vi khác nhau giữa các method dễ gây lỗi.

### Cách V8 lưu mảng

Đặc tả không quy định bộ nhớ, nhưng V8 chia mảng thành các **element kind** để tối ưu:

| Element kind | Điều kiện | Lưu gì |
|---|---|---|
| PACKED_SMI | Mọi phần tử là số nguyên nhỏ (smi), không có hole | Số nguyên không boxing |
| PACKED_DOUBLE | Có số thực, không có hole | Số float không boxing |
| PACKED_ELEMENTS | Có kiểu khác, không có hole | Pointer tới object |
| HOLEY_* | Có hole ở một vị trí nào đó | Như trên, kèm kiểm tra hole |
| DICTIONARY | Mảng quá thưa | Bảng băm, như object |

Kết quả đo bằng `node --allow-natives-syntax` trên Node 26:

```js
const a = [1, 2, 3]; a.push(1.5);
// smi → double: PACKED_DOUBLE
const b = [1, 2, 3]; b.push('x');
// → object: PACKED_ELEMENTS
const c = [1.5, 2.5]; c.push(1);
// vẫn PACKED_DOUBLE: 1 biểu diễn được dưới dạng double
const d = [1, 2, 3]; d.pop(); d.pop(); d.pop(); d.push(9);
// vẫn PACKED_SMI: phần tử bị xóa nhưng không tạo hole
const e = []; e[1000000] = 1;
// DICTIONARY: khoảng trống quá lớn
```

Kết quả tương ứng khi chạy: `a` có `dbl: true`, `b` có `obj: true`, `c` có `dbl: true`, `d` có `smi: true`, `e` có `dict: true`. Element kind của `a` bị đổi từ smi sang double. Element kind của `b` bị đổi từ double sang object. Không có chiều ngược lại.

Ý nghĩa thực tế của hai điểm trên:

- **Chuyển đổi một chiều**: chỉ cần một phần tử không phù hợp là mảng chuyển kind và không quay lại. Một mảng số bắt đầu bằng `push('x')` sẽ là object array mãi mãi, dù sau đó xóa `'x'`.
- **Hole làm chậm**: HOLEY là kind rộng hơn PACKED vì mỗi lần đọc phải kiểm tra hole và, nếu có, đi lên prototype chain tìm giá trị. Trong `new Array(3)`, mảng đã là HOLEY_SMI ngay từ đầu, dù chưa có phần tử nào.
- **Sparse trở thành dictionary**: khi khoảng trống quá lớn so với số phần tử, V8 dùng bảng băm để tránh cấp phát mảng khổng lồ. Truy cập chậm hơn nhiều so với mảng liền kề.

Các chi tiết trên là hành vi hiện tại của V8, có thể thay đổi giữa các phiên bản. Điều đáng giữ lại là nguyên tắc: một mảng nên chứa một kiểu dữ liệu, không có hole, và không thưa.

Sort mặc định và `Array.from` cũng có các quy tắc riêng về hole và `undefined`. Đặc tả quy định `undefined` luôn được sắp xếp về cuối, còn hole bị loại khỏi kết quả của `sort`.

## 10. TypedArray

TypedArray (`Uint8Array`, `Float64Array`...) là view có kiểu cố định trên một `ArrayBuffer`. Mỗi phần tử có kích thước cố định và giá trị được chuyển đổi theo kiểu khi ghi, dùng cho dữ liệu nhị phân:

```js
const bytes = new Uint8Array([72, 105]);
console.log(bytes.toBase64()); // SGk=
console.log(bytes.toHex()); // 4869
console.log(new Uint8Array([250])[0] + 10, Uint8Array.of(260)[0]); // 260 4
```

`Uint8Array` giữ giá trị trong khoảng 0–255 bằng cách lấy modulo: `260 % 256 = 4`. Đây là lý do `Uint8Array.of(260)[0]` là `4`, còn `[250][0] + 10` là 260 vì đó là phép cộng thông thường trên mảng thường.

`toBase64` và `toHex` là các method của `Uint8Array`. Theo danh sách proposal đã hoàn thành của TC39, `Uint8Array` to/from base64 thuộc ES2026. Danh sách này không nhắc đến hex, nên chưa xác minh được mốc phiên bản cho `toHex`.

## 11. Câu hỏi phỏng vấn

> [!question]- `map` khác `forEach` thế nào?
> `map` trả mảng mới từ giá trị return của callback. `forEach` trả `undefined` và chỉ dùng cho side effect.

> [!question]- `slice` khác `splice` thế nào?
> `slice` trích bản sao, không sửa mảng gốc. `splice` xóa và/hoặc chèn ngay trên mảng gốc, và trả các phần tử đã xóa.

> [!question]- Cách loại phần tử trùng?
> Với primitive, `[...new Set(arr)]`. Với object, gom theo key bằng `Map`:
> ```js
> const list = [{ id: 1 }, { id: 2 }, { id: 1 }];
> console.log([...new Map(list.map((x) => [x.id, x])).values()].length); // 2
> ```

> [!question]- Vì sao `[10, 1, 2].sort()` cho `[1, 10, 2]`?
> Không có comparator, phần tử được chuyển thành chuỗi và so theo code unit. `'10'` đứng trước `'2'` vì `'1'` < `'2'`.

## Tham khảo

- [MDN: Array](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array)
- [ECMAScript: Array objects](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array-objects)
- [TC39: finished proposals](https://github.com/tc39/proposals/blob/main/finished-proposals.md)

---

- Trước đó: [Prototype và class](09-prototypes-classes.md)
- Tiếp theo: [Destructuring và spread](11-destructuring-spread.md)
