---
title: "Iterator và generator"
status: done
---

# Iterator và generator

> [!summary] Tóm tắt
> - **Iterable** có `[Symbol.iterator]()` trả về một **iterator**. **Iterator** có `next()` trả `{ value, done }`. Hai vai trò tách biệt để một iterable có thể duyệt nhiều lần.
> - `for...of`, spread, destructuring, `new Map/Set`, `Promise.all` đều dùng protocol này. Chúng đều gọi `return()` khi dừng sớm.
> - **Generator** (`function*`) là iterator do engine tự viết trạng thái: mỗi `yield` lưu lại vị trí và biến cục bộ.
> - Iterator helpers (ES2025) như `map`, `filter`, `take` chạy **lười**: một phần tử đi qua toàn bộ chuỗi trước khi phần tử tiếp theo được lấy.

## Mục lục

- [1. Iteration protocol](#1-iteration-protocol)
- [2. Tự viết iterable](#2-tự-viết-iterable)
- [3. Generator và trạng thái](#3-generator-và-trạng-thái)
- [4. Giao tiếp hai chiều](#4-giao-tiếp-hai-chiều)
- [5. yield*](#5-yield)
- [6. Iterator helpers và tính lười](#6-iterator-helpers-và-tính-lười)
- [7. Async iterator](#7-async-iterator)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Iteration protocol

Iterator là object có `next()`. Mỗi lần gọi, nó trả về `{ value, done }`:

```js
const it = ['a', 'b'][Symbol.iterator]();
console.log(it.next()); // { value: 'a', done: false }
console.log(it.next()); // { value: 'b', done: false }
console.log(it.next()); // { value: undefined, done: true }
```

`for (const x of obj)` tương đương với:

1. Gọi `obj[Symbol.iterator]()` để lấy iterator. Đây là bước `GetIterator`.
2. Gọi `next()` liên tục. Nếu `done` là `true` thì dừng.
3. Nếu vòng lặp thoát sớm (`break`, `return`, `throw`), gọi `iterator.return()` nếu có. Đây là bước `IteratorClose`.

Bước 3 là lý do generator có thể dọn tài nguyên khi bị dừng giữa chừng, và là lý do `break` không làm rò rỉ file handle trong các iterable tự viết.

Iterable có sẵn: `Array`, `String` (theo code point, không theo code unit), `Map`, `Set`, typed array, `arguments`, `NodeList`. Object thường **không** iterable.

## 2. Tự viết iterable

```js
const range = {
  from: 1,
  to: 3,
  [Symbol.iterator]() {
    let current = this.from;
    const last = this.to;
    return {
      next: () => current <= last
        ? { value: current++, done: false }
        : { value: undefined, done: true },
      return() {
        console.log('dọn dẹp');
        return { done: true };
      },
      [Symbol.iterator]() { return this; },
    };
  },
};
console.log([...range]); // [ 1, 2, 3 ]
for (const x of range) { if (x === 2) break; }
// in ra: dọn dẹp
```

Mỗi lần gọi `[Symbol.iterator]()` tạo một iterator mới với trạng thái riêng, nên `range` duyệt lại được. Ngược lại, **chính iterator chỉ duyệt được một lần**, vì trạng thái nằm trong nó:

```js
const it = [1, 2].values();
console.log([...it]); // [ 1, 2 ]
console.log([...it]); // []: iterator đã done
```

Đây là lý do một `Map.prototype.values()` không dùng lại được sau khi đã duyệt. Nếu cần duyệt hai lần, gọi lại hàm trả iterator, hoặc lưu kết quả vào mảng.

## 3. Generator và trạng thái

Viết iterator tay cần giữ biến trạng thái thủ công. Generator để engine làm việc đó:

```js
function* gen() {
  console.log('bắt đầu');
  yield 1;
  console.log('tiếp');
  yield 2;
  return 3;
}
const g = gen();                  // chưa chạy dòng nào
console.log(g.next());            // bắt đầu | { value: 1, done: false }
console.log(g.next());            // tiếp | { value: 2, done: false }
console.log(g.next());            // { value: 3, done: true }
console.log([...gen()]);          // bắt đầu | tiếp | [ 1, 2 ]
```

Gọi `gen()` không chạy thân hàm; nó chỉ tạo generator object ở trạng thái **suspended start**. Mỗi `yield` lưu lại execution context (biến cục bộ, vị trí dòng) vào generator object và trả quyền về cho người gọi. `next()` khôi phục context đó và chạy tiếp.

```mermaid
stateDiagram-v2
    [*] --> SuspendedStart
    SuspendedStart --> Executing: next()
    Executing --> SuspendedYield: yield v
    SuspendedYield --> Executing: next(x) hoặc throw(e)
    SuspendedYield --> Completed: return(v)
    Executing --> Completed: return hoặc throw
    Completed --> [*]
```

Giá trị `return` của generator xuất hiện trong `next()` cuối cùng, nhưng `for...of` và spread bỏ qua nó. Đây là chỗ hay gây nhầm lẫn khi generator trả về kết quả quan trọng.

**Dãy vô hạn** là ứng dụng trực tiếp của tính lười. Chỉ phần tử được hỏi mới được tính:

```js
function* naturals() {
  let n = 1;
  while (true) yield n++;
}
const [a, b, c] = naturals();
console.log(a, b, c); // 1 2 3
```

## 4. Giao tiếp hai chiều

`next(x)` làm biểu thức `yield` đang chờ nhận giá trị `x`. Lần gọi `next` đầu tiên không có `yield` nào đang chờ, nên đối số của nó bị bỏ qua:

```js
function* chat() {
  const name = yield 'Tên gì?';
  const age = yield `Chào ${name}, bao nhiêu tuổi?`;
  return `${name} - ${age}`;
}
const g = chat();
console.log(g.next('bị bỏ').value); // Tên gì?
console.log(g.next('An').value);    // Chào An, bao nhiêu tuổi?
console.log(g.next(20).value);      // An - 20
```

`g.throw(err)` đưa lỗi vào đúng điểm đang dừng, nên `try` quanh `yield` có thể bắt được. `g.return(v)` kết thúc generator từ bên ngoài, và các khối `finally` đang mở vẫn chạy:

```js
function* guarded() {
  try {
    yield 1;
  } finally {
    console.log('finally');
  }
}
const g = guarded();
g.next();
console.log(g.return(9)); // finally | { value: 9, done: true }
```

Hai khả năng này là nền của các thư viện điều phối side effect (ví dụ redux-saga dùng `yield` để mô tả việc cần làm, không tự làm).

## 5. yield*

`yield*` ủy quyền cho một iterable khác. Nó chuyển tiếp mọi giá trị và nhận giá trị `return` của generator con:

```js
function* inner() { yield 'a'; return 'xong'; }
function* outer() {
  const r = yield* inner();
  yield r;
  yield* [1, 2];
}
console.log([...outer()]); // [ 'a', 'xong', 1, 2 ]
```

`yield*` thay thế cho vòng lặp lồng nhau kiểu `for (const x of inner()) yield x;`. Khác biệt là `yield*` truyền được `return` của generator con và chuyển tiếp `throw`/`return` xuống dưới.

Duyệt cây recursion:

```js
function* walk(node) {
  yield node.v;
  for (const child of node.children ?? []) yield* walk(child);
}
console.log([...walk({ v: 1, children: [{ v: 2, children: [{ v: 3 }] }, { v: 4 }] })]);
// [ 1, 2, 3, 4 ]
```

Với cây sâu, recursion có thể làm stack vượt giới hạn. Khi đó chuyển sang stack tự quản lý.

## 6. Iterator helpers và tính lười

ES2025 thêm các method lên iterator. Mỗi method trả về iterator mới, không tạo mảng trung gian:

```js
function* naturals() { let n = 1; while (true) yield n++; }
const out = naturals()
  .map((x) => x * x)
  .filter((x) => x % 2 === 1)
  .take(3)
  .toArray();
console.log(out); // [ 1, 9, 25 ]
```

So sánh với array. Với mảng, mọi bước chạy trên **toàn bộ** mảng trước khi bước sau bắt đầu:

```js
[1, 2, 3].map((x) => (console.log('map', x), x))
         .filter((x) => (console.log('filter', x), x > 1));
// map 1, map 2, map 3, filter 1, filter 2, filter 3
```

Với iterator, mỗi phần tử đi qua cả chuỗi trước khi phần tử kế tiếp được lấy:

```js
[1, 2, 3].values()
  .map((x) => (console.log('map', x), x))
  .filter((x) => (console.log('filter', x), x > 1))
  .toArray();
// map 1, filter 1, map 2, filter 2, map 3, filter 3
```

Hệ quả thực tế: với `take(3)` trên dãy vô hạn, chuỗi dừng đúng sau 3 phần tử. Chuỗi array tương đương không thể bắt đầu vì mảng vô hạn không tồn tại.

| Helper | Trả về |
|---|---|
| `map`, `filter`, `flatMap`, `take`, `drop` | Iterator mới (lười) |
| `reduce`, `toArray`, `forEach`, `some`, `every`, `find` | Giá trị (tiêu thụ iterator) |

Nếu một helper dừng sớm (ví dụ `take`, `find`), nó gọi `return()` lên iterator gốc. Generator bên dưới chạy `finally` của nó.

`Iterator.from` và `Iterator.concat` (ES2026, thuộc proposal Iterator Sequencing) biến iterable thành iterator có đầy đủ helper:

```js
console.log(Iterator.from({ next: () => ({ done: true }) }).toArray()); // []
console.log(Iterator.concat([1], new Set([2])).toArray()); // [ 1, 2 ]
```

## 7. Async iterator

Async iterator có `[Symbol.asyncIterator]()`, và `next()` trả về **promise** của `{ value, done }`. `for await...of` chờ từng bước:

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function* ticker(n) {
  for (let i = 1; i <= n; i++) {
    await sleep(10);
    yield i;
  }
}
(async () => {
  for await (const t of ticker(3)) console.log('tick', t);
  console.log(await Array.fromAsync(ticker(2))); // [ 1, 2 ]
})();
```

Trong `ticker`, `await` và `yield` đều tạm dừng generator. Lần `next()` của `for await` gọi generator; khi `yield` xong thì promise của lần đó settle.

Ứng dụng điển hình là phân trang API. Vòng lặp không cần biết có bao nhiêu trang:

```js
const pages = { 1: { items: ['a', 'b'], next: 2 }, 2: { items: ['c'], next: null } };
const fetchPage = async (p) => pages[p];

async function* allItems() {
  let page = 1;
  while (page) {
    const { items, next } = await fetchPage(page);
    yield* items;
    page = next;
  }
}
(async () => console.log(await Array.fromAsync(allItems())))(); // [ 'a', 'b', 'c' ]
```

Stream của Node.js và `ReadableStream` của browser cũng là async iterable, nên `for await` đọc được từng chunk mà không cần tải toàn bộ vào bộ nhớ.

## 8. Câu hỏi phỏng vấn

> [!question]- Iterable khác iterator thế nào?
> Iterable tạo ra iterator qua `Symbol.iterator`. Iterator giữ vị trí duyệt và có `next()`. Iterable duyệt lại được; iterator thì không.

> [!question]- Generator có chạy ngay khi gọi không?
> Không. Gọi generator function chỉ tạo generator object ở trạng thái suspended start. Thân hàm chỉ chạy khi `next()` được gọi lần đầu.

> [!question]- Vì sao `map` của iterator nhanh hơn `map` của mảng trong một số trường hợp?
> Không hẳn nhanh hơn. Iterator không tạo mảng trung gian và dừng sớm khi đủ kết quả (`take`, `find`). Với mảng nhỏ và không cần dừng sớm, `Array.prototype.map` thường đơn giản và đủ nhanh hơn.

> [!question]- Làm sao cho object dùng được `for...of`?
> Cài `[Symbol.iterator]`. Cách gọn nhất là generator method: `*[Symbol.iterator]() { yield* Object.values(this); }`.

## Tham khảo

- [MDN: Iteration protocols](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Iteration_protocols)
- [MDN: Iterator (helpers)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Iterator)
- [MDN: Generator](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/function*)

---

- Trước đó: [Map, Set, WeakMap](12-collections.md)
- Tiếp theo: [String và RegExp](14-strings-regexp.md)
