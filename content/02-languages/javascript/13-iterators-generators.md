---
title: "Iterator và generator"
status: done
---

# Iterator và generator

> [!summary] Tóm tắt 30 giây
> - **Iterable**: có `[Symbol.iterator]()` trả về **iterator**. **Iterator**: có `next()` trả `{ value, done }`.
> - `for...of`, spread, destructuring, `new Map/Set`, `Promise.all` đều dùng protocol này.
> - **Generator** (`function*`) là cách viết iterator ngắn gọn, có thể tạm dừng.
> - ES2025 thêm **iterator helpers** (`map`, `filter`, `take`) chạy **lười**.

## Mục lục

- [1. Iteration protocol](#1-iteration-protocol)
- [2. Tự viết iterable](#2-tự-viết-iterable)
- [3. Generator](#3-generator)
- [4. Giao tiếp hai chiều](#4-giao-tiếp-hai-chiều)
- [5. yield sao](#5-yield-sao)
- [6. Iterator helpers](#6-iterator-helpers)
- [7. Async iterator](#7-async-iterator)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Iteration protocol

```js
const it = ['a', 'b'][Symbol.iterator]();
console.log(it.next()); // { value: 'a', done: false }
console.log(it.next()); // { value: 'b', done: false }
console.log(it.next()); // { value: undefined, done: true }
```

`for (const x of obj)` tương đương gọi `obj[Symbol.iterator]()` rồi `next()` đến khi `done: true`.

Iterable có sẵn: `Array`, `String` (theo code point), `Map`, `Set`, `TypedArray`, `arguments`, `NodeList`. **Object thường không** iterable.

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

`return()` được gọi khi vòng lặp thoát sớm (`break`, `return`, `throw`, destructuring một phần), để giải phóng tài nguyên.

Mỗi lần gọi `[Symbol.iterator]()` tạo trạng thái mới nên duyệt lại được. Ngược lại **iterator chỉ duyệt một lần**:

```js
const it = [1, 2].values();
console.log([...it]); // [ 1, 2 ]
console.log([...it]); // []
```

## 3. Generator

```js
function* gen() {
  console.log('bắt đầu');
  yield 1;
  console.log('tiếp');
  yield 2;
  return 3;
}
const g = gen();                  // chưa chạy dòng nào
console.log(g.next());
console.log(g.next());
console.log(g.next());
// in ra: bắt đầu | { value: 1, done: false } | tiếp | { value: 2, done: false } | { value: 3, done: true }
console.log([...gen()]);
// in ra: bắt đầu | tiếp | [ 1, 2 ]
```

Giá trị `return` không xuất hiện trong `for...of` hay spread.

```mermaid
stateDiagram-v2
    [*] --> Suspended_start
    Suspended_start --> Executing: next()
    Executing --> Suspended_yield: yield
    Suspended_yield --> Executing: next(v) / throw(e)
    Executing --> Completed: return hoặc throw
```

Generator viết lại `range` rất ngắn, và sinh được dãy **vô hạn** vì chỉ tính khi được hỏi:

```js
function* naturals() {
  let n = 1;
  while (true) yield n++;
}
const [a, b, c] = naturals();
console.log(a, b, c); // 1 2 3
```

Duyệt cây:

```js
function* walk(node) {
  yield node.v;
  for (const child of node.children ?? []) yield* walk(child);
}
console.log([...walk({ v: 1, children: [{ v: 2, children: [{ v: 3 }] }, { v: 4 }] })]); // [ 1, 2, 3, 4 ]
```

## 4. Giao tiếp hai chiều

`next(v)` làm biểu thức `yield` đang chờ nhận giá trị `v`. Lần `next` đầu tiên không nhận được gì.

```js
function* chat() {
  const name = yield 'Tên gì?';
  const age = yield `Chào ${name}, bao nhiêu tuổi?`;
  return `${name} - ${age}`;
}
const g = chat();
console.log(g.next('bị bỏ').value); // Tên gì?
console.log(g.next('An').value); // Chào An, bao nhiêu tuổi?
console.log(g.next(20).value); // An - 20
```

`g.throw(err)` ném lỗi vào điểm đang dừng; `g.return(v)` kết thúc và chạy `finally`.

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
console.log(g.return(9));
// in ra: finally | { value: 9, done: true }
```

Cơ chế này là nền của **redux-saga** (yield mô tả side effect) và từng được dùng để mô phỏng `async/await`.

## 5. yield sao

`yield*` ủy quyền cho iterable khác và nhận giá trị `return` của generator con.

```js
function* inner() { yield 'a'; return 'xong'; }
function* outer() {
  const r = yield* inner();
  yield r;
  yield* [1, 2];
}
console.log([...outer()]); // [ 'a', 'xong', 1, 2 ]
```

## 6. Iterator helpers

ES2025: method trên iterator, xử lý **từng phần tử** khi cần, không tạo mảng trung gian.

```js
function* naturals() { let n = 1; while (true) yield n++; }

const out = naturals()
  .map((x) => x * x)
  .filter((x) => x % 2 === 1)
  .take(3)
  .toArray();
console.log(out); // [ 1, 9, 25 ]
```

| Helper | Trả về |
|---|---|
| `map`, `filter`, `flatMap`, `take`, `drop` | Iterator mới (lười) |
| `reduce`, `toArray`, `forEach`, `some`, `every`, `find` | Giá trị (tiêu thụ iterator) |

```js
const m = new Map([['a', 1], ['b', 2]]);
console.log(m.values().map((v) => v * 10).toArray()); // [ 10, 20 ]
console.log(Iterator.from({ next: () => ({ done: true }) }).toArray()); // []
```

ES2026 thêm `Iterator.concat` để nối iterable một cách lười:

```js
console.log(Iterator.concat([1], new Set([2])).toArray()); // [ 1, 2 ]
```

So với method của array: `arr.map().filter().slice(0, 3)` duyệt cả mảng; iterator dừng ngay khi đủ 3.

## 7. Async iterator

`[Symbol.asyncIterator]`, `next()` trả **promise**; duyệt bằng `for await...of`.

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
  console.log(await Array.fromAsync(ticker(2)));
})();
// in ra: tick 1 | tick 2 | tick 3 | [ 1, 2 ]
```

Phân trang API là ứng dụng điển hình:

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

Stream của Node và `ReadableStream` cũng là async iterable.

## 8. Câu hỏi phỏng vấn

> [!question]- Iterable khác iterator?
> Iterable tạo ra iterator qua `Symbol.iterator`. Iterator giữ vị trí và có `next()`.

> [!question]- Generator dùng làm gì?
> Viết iterator tùy biến, dãy lười/vô hạn, duyệt cây, pipeline, điều khiển luồng (redux-saga).

> [!question]- Làm sao cho object dùng được `for...of`?
> Cài `[Symbol.iterator]`, gọn nhất là generator method: `*[Symbol.iterator]() { yield* Object.values(this); }`

## Tham khảo

- [MDN: Iteration protocols](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Iteration_protocols)
- [MDN: Iterator](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Iterator)

---

- Trước đó: [Map, Set, WeakMap](12-collections.md)
- Tiếp theo: [String và RegExp](14-strings-regexp.md)
