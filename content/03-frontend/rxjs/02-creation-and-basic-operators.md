---
title: "RxJS: Creation và các operator biến đổi, lọc"
status: done
---

# RxJS: Creation và các operator biến đổi, lọc

> [!summary] Tóm tắt 30 giây
> - **Creation function** (`of`, `from`, `interval`, `timer`, `fromEvent`, `defer`) tạo Observable mới.
> - **Pipeable operator** (`map`, `filter`, `scan`, `take`, `debounceTime`) biến đổi luồng có sẵn.
> - `of([1,2])` phát **một mảng**, `from([1,2])` phát **hai số**.
> - Áp dụng cho RxJS 7.8.2.

## Mục lục

- [1. Cách đọc marble diagram](#1-cách-đọc-marble-diagram)
- [2. of và from](#2-of-và-from)
- [3. Các creation function khác](#3-các-creation-function-khác)
- [4. Operator biến đổi](#4-operator-biến-đổi)
- [5. Operator lọc](#5-operator-lọc)
- [6. Operator theo thời gian](#6-operator-theo-thời-gian)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Cách đọc marble diagram

```text
--a--b--c--|      thời gian chạy sang phải, mỗi - là một đơn vị
--a--#            # là error
  map(x => X)
--A--B--C--|      | là complete
```

## 2. of và from

`of` phát **đúng các tham số** đã truyền. `from` **mở** một thứ "giống luồng" (array, iterable, Promise, async iterable, Observable khác).

```ts
import { of, from } from 'rxjs';

of([1, 2, 3]).subscribe((v) => console.log('of mảng:', JSON.stringify(v)));
from([1, 2]).subscribe((v) => console.log('from mảng:', v));
from('ab').subscribe((v) => console.log('from chuỗi:', v));
of('ab').subscribe((v) => console.log('of chuỗi:', v));
```

```text
of mảng: [1,2,3]
from mảng: 1
from mảng: 2
from chuỗi: a
from chuỗi: b
of chuỗi: ab
```

Với Promise:

```ts
import { of, from } from 'rxjs';

const p = Promise.resolve(123);
of(p).subscribe((v) => console.log('of:', v instanceof Promise));
from(p).subscribe((v) => console.log('from:', v));

// Mảng Promise: from chỉ mở MỘT lớp, mỗi phần tử vẫn là Promise
from([p]).subscribe((v) => console.log('from([p]):', v instanceof Promise));
```

```text
of: true
from([p]): true
from: 123
```

> [!warning] Promise là eager
> `from(fetch(url))` đã gửi request **trước** khi bạn subscribe, và subscribe lại không gửi request mới. Muốn lazy, bọc bằng `defer`.

## 3. Các creation function khác

| Hàm | Phát gì | Complete? |
|---|---|---|
| `of(a, b)` | a, b đồng bộ | có |
| `from(x)` | phần tử của x | khi x xong |
| `interval(ms)` | 0, 1, 2… mỗi `ms` | không |
| `timer(delay)` | `0` sau `delay` | có |
| `timer(delay, period)` | 0, 1, 2… | không |
| `fromEvent(target, name)` | sự kiện | không |
| `defer(factory)` | gọi factory **lúc subscribe** | theo Observable trả về |
| `range(start, count)` | dãy số | có |
| `EMPTY` | chỉ `complete` | có |
| `NEVER` | không gì cả | không |
| `throwError(() => err)` | chỉ `error` | lỗi |

```ts
import { defer, from, timer, take, interval, EMPTY, throwError } from 'rxjs';

let calls = 0;
const api = () => Promise.resolve(++calls);

const lazy$ = defer(() => from(api()));
console.log('trước subscribe, calls =', calls);

lazy$.subscribe((v) => console.log('lần 1:', v));
lazy$.subscribe((v) => console.log('lần 2:', v));

timer(10).subscribe((v) => console.log('timer:', v));
interval(5).pipe(take(2)).subscribe({ next: (v) => console.log('interval:', v) });
EMPTY.subscribe({ complete: () => console.log('EMPTY complete') });
throwError(() => new Error('boom')).subscribe({ error: (e: Error) => console.log(e.message) });
```

```text
trước subscribe, calls = 0
EMPTY complete
boom
lần 1: 1
lần 2: 2
interval: 0
timer: 0
interval: 1
```

`throwError` nhận **factory** để mỗi subscriber có stack trace riêng. `throwError('chuỗi')` (truyền thẳng giá trị) đã deprecated.

`fromEvent` (chỉ chạy trong browser hoặc với `EventTarget`):

```ts
import { fromEvent, map } from 'rxjs';

const target = new EventTarget();
const sub = fromEvent(target, 'ping').pipe(map((e) => e.type)).subscribe((t) => console.log(t));
target.dispatchEvent(new Event('ping'));
sub.unsubscribe(); // gọi removeEventListener
target.dispatchEvent(new Event('ping'));
```

```text
ping
```

## 4. Operator biến đổi

| Operator | Việc làm |
|---|---|
| `map(fn)` | biến đổi từng giá trị |
| `scan(fn, seed)` | tích lũy, phát **mỗi bước** |
| `reduce(fn, seed)` | tích lũy, phát **một lần khi complete** |
| `toArray()` | gom hết thành mảng khi complete |
| `pairwise()` | phát `[trước, hiện tại]` |
| `buffer*`, `window*` | gom theo nhóm (mảng hoặc Observable con) |
| `groupBy(key)` | tách thành nhiều luồng con theo khóa |

```ts
import { of, map, scan, reduce, toArray, pairwise, bufferCount } from 'rxjs';

const n$ = of(1, 2, 3);
const log = (label: string) => (v: unknown) => console.log(label, JSON.stringify(v));

n$.pipe(map((x) => x * x), toArray()).subscribe(log('map'));
n$.pipe(scan((acc, x) => acc + x, 0), toArray()).subscribe(log('scan'));
n$.pipe(reduce((acc, x) => acc + x, 0)).subscribe(log('reduce'));
n$.pipe(pairwise()).subscribe(log('pairwise'));
n$.pipe(bufferCount(2)).subscribe(log('buffer'));
```

```text
map [1,4,9]
scan [1,3,6]
reduce 6
pairwise [1,2]
pairwise [2,3]
buffer [1,2]
buffer [3]
```

`scan` là nền tảng của state kiểu Redux: `actions$.pipe(scan(reducer, initialState))`.

`mapTo`, `pluck`, `concatMapTo` và họ hàng đã deprecated: dùng `map(() => x)`, `map(u => u?.name)`, `concatMap(() => inner$)`.

## 5. Operator lọc

```ts
import { of, filter, take, takeWhile, skip, first, last, distinctUntilChanged, distinctUntilKeyChanged, distinct, toArray } from 'rxjs';

const n$ = of(1, 1, 2, 2, 1, 3);
const show = (label: string) => (v: unknown) => console.log(label, JSON.stringify(v));

n$.pipe(filter((x) => x > 1), toArray()).subscribe(show('filter'));
n$.pipe(take(3), toArray()).subscribe(show('take'));
n$.pipe(takeWhile((x) => x < 2), toArray()).subscribe(show('takeWhile'));
n$.pipe(skip(4), toArray()).subscribe(show('skip'));
n$.pipe(distinctUntilChanged(), toArray()).subscribe(show('distinctUntilChanged'));
n$.pipe(distinct(), toArray()).subscribe(show('distinct'));
n$.pipe(first((x) => x === 2)).subscribe(show('first'));
n$.pipe(last()).subscribe(show('last'));

of({ id: 1 }, { id: 1 }, { id: 2 })
  .pipe(distinctUntilKeyChanged('id'), toArray())
  .subscribe(show('byKey'));
```

```text
filter [2,2,3]
take [1,1,2]
takeWhile [1,1]
skip [1,3]
distinctUntilChanged [1,2,1,3]
distinct [1,2,3]
first 2
last 3
byKey [{"id":1},{"id":2}]
```

- `distinctUntilChanged` chỉ so với giá trị **liền trước** (bằng `===` mặc định). `distinct` nhớ mọi khóa đã thấy, coi chừng tốn bộ nhớ với luồng dài.
- `first()` phát `EmptyError` nếu nguồn complete mà không có giá trị khớp. `take(1)` thì chỉ complete.

## 6. Operator theo thời gian

| Operator | Hành vi | Dùng cho |
|---|---|---|
| `debounceTime(ms)` | chờ **im lặng** `ms` rồi phát giá trị cuối | ô tìm kiếm |
| `throttleTime(ms)` | phát ngay, khóa `ms` | scroll, chống double click |
| `auditTime(ms)` | bắt đầu đếm khi có giá trị, hết giờ phát giá trị **mới nhất** | resize |
| `sampleTime(ms)` | lấy mẫu theo nhịp cố định | cảm biến |
| `delay(ms)` | dời cả luồng | demo, retry |

```text
source        a-b-c------d----|
debounce(3)   -------c------d-|
throttle(3)   a---c------d----|
```

Ví dụ chạy được với virtual time, không phải đợi thật:

```ts
import { TestScheduler } from 'rxjs/testing';
import { debounceTime, throttleTime } from 'rxjs';

const scheduler = new TestScheduler((actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('marble khác nhau');
});

scheduler.run(({ cold, expectObservable }) => {
  const a$ = cold('abc 10ms d|');
  expectObservable(a$.pipe(debounceTime(3))).toBe('5ms c 8ms (d|)');
  expectObservable(a$.pipe(throttleTime(3))).toBe('a 12ms d|');
});
console.log('marble khớp');
```

```text
marble khớp
```

`throttleTime` nhận config `{ leading, trailing }` (tham số thứ ba) nếu cần cả giá trị đầu lẫn cuối.

## 7. Lỗi thường gặp

❌ `debounceTime` đặt **sau** request: request vẫn bị bắn mỗi phím. ✅ Đặt trước `switchMap`.

❌ Dùng `map` cho hàm trả Observable, kết quả là Observable lồng Observable. ✅ Dùng [flattening](./03-flattening-operators.md).

❌ `toArray()` / `reduce` / `last()` trên nguồn không bao giờ complete (`fromEvent`, `Subject`): không bao giờ phát.

## 8. Câu hỏi phỏng vấn

> [!question]- of và from khác gì?
> `of` phát tham số nguyên vẹn. `from` chuyển array/iterable/Promise thành luồng các phần tử.

> [!question]- scan và reduce khác gì?
> `scan` phát giá trị tích lũy sau mỗi `next`. `reduce` chỉ phát khi nguồn complete.

> [!question]- debounceTime, throttleTime, auditTime chọn cái nào?
> Chờ người dùng ngừng gõ: debounce. Phản hồi ngay rồi hạn chế tần suất: throttle. Lấy giá trị mới nhất theo chu kỳ có kích hoạt: audit.

> [!question]- defer dùng khi nào?
> Khi muốn trì hoãn việc tạo nguồn tới lúc subscribe: bọc Promise, đọc thời gian hoặc config hiện tại, và để `retry` tạo lại tác vụ mới.

## Tham khảo

- [RxJS: Operators](https://rxjs.dev/guide/operators)
- [Operator Decision Tree](https://rxjs.dev/operator-decision-tree)

---

Bài trước: [Observable cơ bản](./01-observable-basics.md) · Bài sau: [Flattening operators](./03-flattening-operators.md)
