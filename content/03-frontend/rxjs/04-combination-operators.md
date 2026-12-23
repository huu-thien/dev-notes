---
title: "RxJS: Kết hợp nhiều luồng"
status: done
---

# RxJS: Kết hợp nhiều luồng

> [!summary] Tóm tắt 30 giây
> - `forkJoin`: chờ **tất cả complete**, lấy giá trị cuối (giống `Promise.all`).
> - `combineLatest`: mỗi khi **bất kỳ** nguồn phát, ghép giá trị mới nhất (sau khi nguồn nào cũng đã phát).
> - `withLatestFrom`: nguồn chính kích hoạt, nguồn phụ chỉ cung cấp giá trị.
> - `merge` trộn theo thời gian, `concat` nối tiếp, `zip` ghép theo cặp chỉ số, `race` lấy nguồn nhanh nhất.

## Mục lục

- [1. Bảng so sánh](#1-bảng-so-sánh)
- [2. forkJoin](#2-forkjoin)
- [3. combineLatest](#3-combinelatest)
- [4. withLatestFrom](#4-withlatestfrom)
- [5. merge, concat, zip, race](#5-merge-concat-zip-race)
- [6. startWith, takeUntil và điều phối](#6-startwith-takeuntil-và-điều-phối)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bảng so sánh

| Hàm | Phát khi nào | Complete khi nào |
|---|---|---|
| `forkJoin` | một lần, khi mọi nguồn complete | ngay sau đó |
| `combineLatest` | mỗi `next`, sau khi mọi nguồn đã phát ít nhất một lần | mọi nguồn complete |
| `zip` | khi đủ bộ phần tử thứ i | một nguồn complete và đã dùng hết |
| `merge` | mỗi `next` của bất kỳ nguồn | mọi nguồn complete |
| `concat` | nguồn i+1 chỉ subscribe sau khi nguồn i complete | nguồn cuối complete |
| `race` | chỉ nguồn phát **đầu tiên**, hủy các nguồn còn lại | theo nguồn thắng |

Bất kỳ nguồn nào `error` thì kết quả `error` ngay và các nguồn còn lại bị hủy.

## 2. forkJoin

```ts
import { forkJoin, timer, map } from 'rxjs';

const user$ = timer(20).pipe(map(() => 'An'));
const orders$ = timer(10).pipe(map(() => 3));

forkJoin({ user: user$, orders: orders$ }).subscribe((r) => console.log(JSON.stringify(r)));
```

```text
{"user":"An","orders":3}
```

Truyền object cho kết quả có tên, truyền mảng cho tuple. Chữ ký rest `forkJoin(a$, b$)` đã deprecated.

Một nguồn complete mà **không phát gì** thì `forkJoin` complete và không phát:

```ts
import { forkJoin, of, EMPTY } from 'rxjs';

forkJoin([of(1), EMPTY]).subscribe({
  next: () => console.log('không bao giờ in'),
  complete: () => console.log('chỉ complete'),
});
```

```text
chỉ complete
```

Muốn một request lỗi không làm hỏng cả nhóm, `catchError` **từng nguồn**:

```ts
import { forkJoin, of, throwError, catchError } from 'rxjs';

forkJoin({
  a: of('ok'),
  b: throwError(() => new Error('500')).pipe(catchError(() => of(null))),
}).subscribe((r) => console.log(JSON.stringify(r)));
```

```text
{"a":"ok","b":null}
```

## 3. combineLatest

Dùng cho view model ghép nhiều state.

```ts
import { combineLatest, BehaviorSubject, Subject, map } from 'rxjs';

const products$ = new Subject<string[]>();
const keyword$ = new BehaviorSubject('');

combineLatest([products$, keyword$])
  .pipe(map(([list, k]) => list.filter((p) => p.includes(k))))
  .subscribe((r) => console.log(JSON.stringify(r)));

keyword$.next('a');                  // chưa in: products$ chưa phát
products$.next(['táo', 'banana']);   // in lần đầu
keyword$.next('nan');
```

```text
["banana"]
["banana"]
```

Hai dòng giống nhau vì `combineLatest` không tự loại trùng. Thêm `distinctUntilChanged` với comparator nếu cần.

`startWith` là cách phổ biến để một nguồn không chặn những nguồn còn lại.

## 4. withLatestFrom

"Khi bấm Lưu, lấy giá trị form hiện tại." Form thay đổi **không** kích hoạt.

```ts
import { Subject, BehaviorSubject, withLatestFrom } from 'rxjs';

const save$ = new Subject<void>();
const form$ = new BehaviorSubject({ name: '' });

save$.pipe(withLatestFrom(form$)).subscribe(([, form]) => console.log('lưu', form.name));

form$.next({ name: 'A' });
form$.next({ name: 'An' });
save$.next();
```

```text
lưu An
```

Nếu nguồn phụ chưa phát lần nào, giá trị của nguồn chính **bị bỏ**.

## 5. merge, concat, zip, race

```ts
import { merge, concat, zip, race, timer, map, of, toArray } from 'rxjs';

const after = (ms: number, v: string) => timer(ms).pipe(map(() => v));
const show = (label: string) => (v: unknown) => console.log(label, JSON.stringify(v));

concat(after(20, 'x'), after(5, 'y')).pipe(toArray()).subscribe(show('concat'));
merge(after(20, 'x'), after(5, 'y')).pipe(toArray()).subscribe(show('merge'));
race(after(20, 'chậm'), after(5, 'nhanh')).subscribe(show('race'));
zip(of(1, 2, 3), of('a', 'b')).pipe(toArray()).subscribe(show('zip'));
```

```text
zip [[1,"a"],[2,"b"]]
race "nhanh"
merge ["y","x"]
concat ["x","y"]
```

Dạng operator tương ứng: `mergeWith`, `concatWith`, `combineLatestWith`, `zipWith`, `raceWith`. Các operator tên cũ `merge`, `concat`, `combineLatest`, `zip`, `race` bên trong `pipe` đã deprecated.

`zip` giữ phần tử thừa của nguồn nhanh trong bộ nhớ: cẩn thận khi hai nguồn lệch tốc độ.

## 6. startWith, takeUntil và điều phối

```ts
import { interval, timer, takeUntil, startWith, endWith, toArray } from 'rxjs';

interval(100)
  .pipe(takeUntil(timer(350)), startWith(-1), endWith(99), toArray())
  .subscribe((v) => console.log(v.join(',')));
```

```text
-1,0,1,2,99
```

`takeUntil(notifier$)` complete luồng khi notifier **phát giá trị** (notifier chỉ complete thì không tính). `defaultIfEmpty` và `endWith` bổ sung giá trị quanh thời điểm complete.

Mẫu loading hay gặp:

```ts
import { timer, map, startWith, catchError, of, throwError, switchMap } from 'rxjs';

type State = { loading: boolean; data?: string; error?: string };

const load = (fail: boolean) =>
  timer(5).pipe(
    switchMap(() => (fail ? throwError(() => new Error('mất mạng')) : of('data'))),
    map((data): State => ({ loading: false, data })),
    catchError((e: Error) => of<State>({ loading: false, error: e.message })),
    startWith<State>({ loading: true }),
  );

load(true).subscribe((s) => console.log(JSON.stringify(s)));
```

```text
{"loading":true}
{"loading":false,"error":"mất mạng"}
```

## 7. Lỗi thường gặp

❌ `forkJoin` với nguồn không complete (`valueChanges`, `ActivatedRoute.params`, `BehaviorSubject`): treo mãi. ✅ Thêm `take(1)` hoặc dùng `combineLatest`.

❌ `combineLatest` với một `Subject` chưa phát: im lặng hoàn toàn. ✅ `startWith` hoặc `BehaviorSubject`.

❌ `combineLatest` hai nguồn cùng gốc (kim cương) phát hai lần liên tiếp với trạng thái trung gian. ✅ Ghép ở gốc bằng `map`, hoặc `debounceTime(0)` / `auditTime(0)` khi chấp nhận trễ.

## 8. Câu hỏi phỏng vấn

> [!question]- forkJoin và combineLatest khác gì?
> `forkJoin` phát một lần khi mọi nguồn complete. `combineLatest` phát liên tục mỗi khi một nguồn đổi.

> [!question]- combineLatest và withLatestFrom?
> `combineLatest`: nguồn nào đổi cũng kích hoạt. `withLatestFrom`: chỉ nguồn chính kích hoạt.

> [!question]- merge và concat?
> `merge` subscribe tất cả cùng lúc. `concat` subscribe lần lượt.

## Tham khảo

- [combineLatest](https://rxjs.dev/api/index/function/combineLatest), [forkJoin](https://rxjs.dev/api/index/function/forkJoin)
- [Array argument deprecation](https://rxjs.dev/deprecations/array-argument)

---

Bài trước: [Flattening operators](./03-flattening-operators.md) · Bài sau: [Subject và multicasting](./05-subjects-and-multicasting.md)
