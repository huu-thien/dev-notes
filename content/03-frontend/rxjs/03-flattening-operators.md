---
title: "RxJS: switchMap, mergeMap, concatMap, exhaustMap"
status: done
---

# RxJS: switchMap, mergeMap, concatMap, exhaustMap

> [!summary] Tóm tắt 30 giây
> Cả bốn đều biến mỗi giá trị nguồn thành một **inner Observable** rồi gộp kết quả. Chúng chỉ khác ở câu hỏi: **giá trị mới đến khi inner cũ chưa xong thì làm gì?**
> - `switchMap`: **hủy** cái cũ, chạy cái mới.
> - `mergeMap`: chạy **song song**.
> - `concatMap`: **xếp hàng**.
> - `exhaustMap`: **bỏ qua** giá trị mới.

## Mục lục

- [1. Vì sao cần flattening](#1-vì-sao-cần-flattening)
- [2. So sánh bằng marble](#2-so-sánh-bằng-marble)
- [3. So sánh bằng code chạy được](#3-so-sánh-bằng-code-chạy-được)
- [4. switchMap](#4-switchmap)
- [5. mergeMap](#5-mergemap)
- [6. concatMap](#6-concatmap)
- [7. exhaustMap](#7-exhaustmap)
- [8. Chọn operator nào](#8-chọn-operator-nào)
- [9. Các biến thể](#9-các-biến-thể)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần flattening

```ts
import { of, map, Observable } from 'rxjs';

const getUser = (id: number) => of(`user ${id}`);

of(1).pipe(map(getUser)).subscribe((v) => console.log(v instanceof Observable));
```

```text
true
```

`map` cho ra Observable **của** Observable. Flattening operator subscribe inner giúp bạn, chuyển tiếp giá trị và **hủy inner khi outer bị hủy**.

## 2. So sánh bằng marble

```text
nguồn          --a---b---c------|
inner(x)       x---x|            (phát x ngay và sau 4 đơn vị)

mergeMap       --a---(ab)(bc)...  mọi inner chạy cùng lúc
concatMap      inner b chỉ bắt đầu khi inner a complete
switchMap      b đến thì inner a bị hủy
exhaustMap     b đến lúc inner a đang chạy thì b bị vứt
```

```mermaid
flowchart TD
    N["Giá trị mới đến khi inner đang chạy"] --> Q{"Operator"}
    Q -- switchMap --> S["Hủy inner cũ, subscribe inner mới"]
    Q -- mergeMap --> M["Subscribe thêm, chạy song song"]
    Q -- concatMap --> C["Đưa vào hàng đợi"]
    Q -- exhaustMap --> E["Vứt giá trị mới"]
```

## 3. So sánh bằng code chạy được

Ba giá trị đến tại 0, 100, 200 ms. Mỗi request mất 250 ms.

```ts
import { switchMap, mergeMap, concatMap, exhaustMap, timer, map, toArray, merge, type OperatorFunction } from 'rxjs';

const source$ = () => merge(
  timer(0).pipe(map(() => 'a')),
  timer(100).pipe(map(() => 'b')),
  timer(200).pipe(map(() => 'c')),
);
const request = (x: string) => timer(250).pipe(map(() => x));

const run = (name: string, op: OperatorFunction<string, string>) =>
  source$().pipe(op, toArray()).subscribe((r) => console.log(name, r.join(',')));

run('exhaustMap', exhaustMap(request)); // xong tại ~250
run('switchMap', switchMap(request));   // xong tại ~450
run('mergeMap', mergeMap(request));     // xong tại ~450 (sau switchMap vì inner c được tạo sau)
run('concatMap', concatMap(request));   // xong tại ~750
```

```text
exhaustMap a
switchMap c
mergeMap a,b,c
concatMap a,b,c
```

## 4. switchMap

Chỉ quan tâm kết quả của **giá trị mới nhất**: tìm kiếm gợi ý, đổi route param, đổi filter.

```ts
import { Subject, debounceTime, distinctUntilChanged, switchMap, timer, map, catchError, of } from 'rxjs';

const search = (q: string) => timer(q === 'an' ? 50 : 5).pipe(map(() => `kết quả cho "${q}"`));
const input$ = new Subject<string>();

input$
  .pipe(
    debounceTime(10),
    distinctUntilChanged(),
    switchMap((q) => search(q).pipe(catchError(() => of('lỗi')))),
  )
  .subscribe((r) => console.log(r));

input$.next('an');                            // request chậm
setTimeout(() => input$.next('angular'), 30); // request cũ bị hủy trước khi trả về
```

```text
kết quả cho "angular"
```

Không có `switchMap`, response chậm của `"an"` có thể về **sau** và ghi đè kết quả mới (race condition).

Với `HttpClient`, hủy subscription sẽ **abort** request ở client. Server có thể vẫn xử lý xong, nên không dùng `switchMap` cho thao tác ghi.

## 5. mergeMap

Chạy song song, **không giữ thứ tự**. Tham số thứ hai giới hạn số inner chạy cùng lúc.

```ts
import { from, mergeMap, timer, map } from 'rxjs';

const upload = (ms: number) => timer(ms).pipe(map(() => ms));

from([300, 100, 400])
  .pipe(mergeMap(upload, 2)) // tối đa 2 upload cùng lúc
  .subscribe((v) => console.log('xong', v));
```

```text
xong 100
xong 300
xong 400
```

Giải thích: 300 và 100 chạy trước. 100 xong tại t=100 ms thì 400 mới bắt đầu, nên nó xong tại t=500 ms.

Tên cũ `flatMap` là alias deprecated của `mergeMap`.

## 6. concatMap

Tương đương `mergeMap(fn, 1)`: giữ thứ tự, không mất giá trị. Dùng cho **ghi dữ liệu có thứ tự** (lưu form tự động, gửi chuỗi lệnh).

```ts
import { from, concatMap, timer, map } from 'rxjs';

from([30, 10])
  .pipe(concatMap((ms) => timer(ms).pipe(map(() => ms))))
  .subscribe((v) => console.log('đã lưu', v));
```

```text
đã lưu 30
đã lưu 10
```

> [!warning] Hàng đợi không giới hạn
> Nguồn nhanh hơn inner thì hàng đợi phình mãi. Inner không bao giờ complete thì mọi giá trị sau bị kẹt vĩnh viễn.

## 7. exhaustMap

Đang bận thì bỏ qua: nút Submit, Login, refresh token.

```ts
import { Subject, exhaustMap, timer, map } from 'rxjs';

const click$ = new Subject<number>();
click$
  .pipe(exhaustMap((n) => timer(20).pipe(map(() => `đơn hàng từ click ${n}`))))
  .subscribe((v) => console.log(v));

click$.next(1);
click$.next(2); // bị bỏ
click$.next(3); // bị bỏ
setTimeout(() => click$.next(4), 40);
```

```text
đơn hàng từ click 1
đơn hàng từ click 4
```

Đây là chống double submit ở UI, không thay thế idempotency ở server.

## 8. Chọn operator nào

| Câu hỏi | Trả lời "có" thì dùng |
|---|---|
| Kết quả cũ trở nên vô nghĩa khi có input mới? | `switchMap` |
| Mọi việc đều phải làm, đúng thứ tự? | `concatMap` |
| Mọi việc đều phải làm, thứ tự không quan trọng? | `mergeMap` |
| Đang làm thì không nhận thêm? | `exhaustMap` |

| Operator | Mất giá trị? | Giữ thứ tự? | Song song? |
|---|---|---|---|
| `switchMap` | có (inner cũ) | có | không |
| `mergeMap` | không | không | có |
| `concatMap` | không | có | không |
| `exhaustMap` | có (giá trị mới) | có | không |

## 9. Các biến thể

- `concatAll`, `mergeAll`, `switchAll`, `exhaustAll`: làm phẳng luồng đã là "Observable của Observable".
- `expand`: đệ quy, hợp với phân trang theo cursor.
- `mergeScan`, `switchScan`: tích lũy bất đồng bộ.

```ts
import { of, expand, EMPTY, map, reduce, delay } from 'rxjs';

const fetchPage = (cursor: number) =>
  of({ items: [cursor], next: cursor < 3 ? cursor + 1 : null }).pipe(delay(1));

fetchPage(1)
  .pipe(
    expand((page) => (page.next ? fetchPage(page.next) : EMPTY)),
    map((page) => page.items),
    reduce((all, items) => all.concat(items), [] as number[]),
  )
  .subscribe((all) => console.log(all.join(',')));
```

```text
1,2,3
```

Inner có thể là Promise hoặc array, không cần bọc `from`:

```ts
import { of, switchMap } from 'rxjs';

of(1).pipe(switchMap(async (x) => x + 1)).subscribe((v) => console.log(v));
```

```text
2
```

Lưu ý: hủy một inner từ Promise chỉ bỏ qua kết quả, **không** hủy được tác vụ. Dùng `fromFetch` từ `'rxjs/fetch'` hoặc `HttpClient` để abort thật.

## 10. Lỗi thường gặp

❌ `switchMap` cho lệnh ghi: click nhanh hai lần, request đầu bị abort, không biết server đã lưu chưa. ✅ `concatMap` hoặc `exhaustMap`.

❌ `catchError` đặt ở outer pipe: một request lỗi là **cả luồng chết**, gõ tiếp không tìm nữa. ✅ Đặt trong inner (xem [Error handling](./06-error-handling-and-unsubscribe.md)).

❌ `takeUntil` đặt **trước** flattening operator: inner đang chạy không bị hủy. ✅ Đặt sau.

## 11. Câu hỏi phỏng vấn

> [!question]- Phân biệt switchMap, mergeMap, concatMap, exhaustMap?
> Chính sách khi giá trị mới đến lúc inner chưa xong: hủy cũ, song song, xếp hàng, bỏ mới.

> [!question]- Vì sao autocomplete dùng switchMap?
> Để hủy request cũ, tránh response về trễ ghi đè kết quả mới.

> [!question]- Login button dùng gì?
> `exhaustMap`: bỏ qua click trong lúc request đang chạy.

> [!question]- concatMap khác mergeMap với concurrent = 1?
> Không khác, `concatMap` chính là `mergeMap(project, 1)`.

## Tham khảo

- [switchMap](https://rxjs.dev/api/operators/switchMap), [mergeMap](https://rxjs.dev/api/operators/mergeMap), [concatMap](https://rxjs.dev/api/operators/concatMap), [exhaustMap](https://rxjs.dev/api/operators/exhaustMap)

---

Bài trước: [Creation và operator cơ bản](./02-creation-and-basic-operators.md) · Bài sau: [Kết hợp nhiều luồng](./04-combination-operators.md)
