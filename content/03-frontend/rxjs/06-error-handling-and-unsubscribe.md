---
title: "RxJS: Error handling, retry và chống memory leak"
status: done
---

# RxJS: Error handling, retry và chống memory leak

> [!summary] Tóm tắt 30 giây
> - `error` **kết thúc** luồng. `catchError` thay luồng đã chết bằng luồng khác, không "hồi sinh" luồng cũ.
> - Đặt `catchError` ở **inner** để outer sống tiếp.
> - `retry({ count, delay })` subscribe lại nguồn. `retryWhen` đã deprecated.
> - Leak xảy ra khi subscriber sống lâu hơn thứ tạo ra nó: dùng `take`, `takeUntil`, `async` pipe, `takeUntilDestroyed`.

## Mục lục

- [1. Lỗi lan truyền thế nào](#1-lỗi-lan-truyền-thế-nào)
- [2. catchError](#2-catcherror)
- [3. throwError](#3-throwerror)
- [4. retry](#4-retry)
- [5. timeout và finalize](#5-timeout-và-finalize)
- [6. Cách cũ: retryWhen, toPromise](#6-cách-cũ-retrywhen-topromise)
- [7. Memory leak](#7-memory-leak)
- [8. Debug](#8-debug)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lỗi lan truyền thế nào

Lỗi ném ra trong callback của operator được chuyển thành thông báo `error`, chạy xuôi xuống dưới, **bỏ qua** các `map`/`filter`, tới `catchError` gần nhất hoặc callback `error`.

```ts
import { of, map, filter } from 'rxjs';

of(1, 2, 3)
  .pipe(
    map((x) => { if (x === 2) throw new Error('gặp số 2'); return x; }),
    filter(() => true),
  )
  .subscribe({
    next: (v) => console.log(v),
    error: (e: Error) => console.log('error:', e.message),
    complete: () => console.log('không chạy'),
  });
```

```text
1
error: gặp số 2
```

## 2. catchError

`catchError((err, caught) => ObservableInput)`: trả về luồng thay thế.

```ts
import { of, throwError, catchError, EMPTY } from 'rxjs';

const fail$ = throwError(() => new Error('An error occurred!'));

fail$
  .pipe(catchError((e: Error) => { console.log('bắt:', e.message); return of('giá trị mặc định'); }))
  .subscribe((v) => console.log(v));

fail$.pipe(catchError(() => EMPTY)).subscribe({ complete: () => console.log('nuốt lỗi, complete') });

// Chuyển đổi rồi ném tiếp
fail$
  .pipe(catchError((e: Error) => throwError(() => new Error(`Handled: ${e.message}`))))
  .subscribe({ error: (e: Error) => console.log(e.message) });
```

```text
bắt: An error occurred!
giá trị mặc định
nuốt lỗi, complete
Handled: An error occurred!
```

Vị trí quyết định số phận luồng ngoài:

```ts
import { of, switchMap, throwError, catchError } from 'rxjs';

const api = (x: number) => (x === 2 ? throwError(() => new Error('x')) : of(`ok ${x}`));

of(1, 2, 3).pipe(switchMap(api), catchError(() => of('lỗi ngoài')))
  .subscribe((v) => console.log('outer:', v));

of(1, 2, 3).pipe(switchMap((x) => api(x).pipe(catchError(() => of('lỗi trong')))))
  .subscribe((v) => console.log('inner:', v));
```

```text
outer: ok 1
outer: lỗi ngoài
inner: ok 1
inner: lỗi trong
inner: ok 3
```

## 3. throwError

`throwError(() => error)` tạo Observable lỗi ngay khi subscribe. Trong `switchMap`/`mergeMap`/`catchError` có thể `throw` trực tiếp, gọn hơn:

```ts
import { of, mergeMap } from 'rxjs';

of(1).pipe(mergeMap(() => { throw new Error('ném thẳng'); }))
  .subscribe({ error: (e: Error) => console.log(e.message) });
```

```text
ném thẳng
```

## 4. retry

`retry` hủy subscription lỗi và **subscribe lại từ đầu**. Chỉ có tác dụng nếu nguồn cold (subscribe lại = làm lại).

```ts
import { defer, of, throwError, retry, timer } from 'rxjs';

let attempt = 0;
const request$ = defer(() => {
  attempt++;
  console.log('lần gọi', attempt);
  return attempt < 3 ? throwError(() => ({ status: 503 })) : of('thành công');
});

request$
  .pipe(
    retry({
      count: 3,
      delay: (error: { status: number }, retryCount) => {
        if (error.status < 500) return throwError(() => error); // 4xx: không thử lại
        return timer(2 ** retryCount * 5); // backoff: 10ms, 20ms, 40ms
      },
    }),
  )
  .subscribe((v) => console.log(v));
```

```text
lần gọi 1
lần gọi 2
lần gọi 3
thành công
```

- `count` là số lần **thử lại**, tổng số lần gọi tối đa là `count + 1`.
- `resetOnSuccess: true` đặt lại bộ đếm khi nhận được giá trị (hữu ích cho stream dài).
- Chỉ retry thao tác **idempotent**.

## 5. timeout và finalize

```ts
import { timer, timeout, catchError, of, finalize, TimeoutError } from 'rxjs';

timer(50)
  .pipe(
    timeout({ first: 10 }),
    catchError((e) => of(e instanceof TimeoutError ? 'quá hạn' : 'lỗi khác')),
    finalize(() => console.log('tắt spinner')),
  )
  .subscribe((v) => console.log(v));
```

```text
quá hạn
tắt spinner
```

`finalize` chạy sau complete, error **hoặc** unsubscribe.

## 6. Cách cũ: retryWhen, toPromise

| Cũ | Mới |
|---|---|
| `retryWhen(errors$ => ...)` | `retry({ delay })` |
| `repeatWhen(...)` | `repeat({ delay })` |
| `obs$.toPromise()` | `firstValueFrom(obs$)` / `lastValueFrom(obs$)` |
| `throwError(value)` | `throwError(() => value)` |
| `timeoutWith(ms, other$)` | `timeout({ each: ms, with: () => other$ })` |

```ts
import { firstValueFrom, lastValueFrom, of, EMPTY } from 'rxjs';

async function main() {
  console.log(await firstValueFrom(of(1, 2, 3)));
  console.log(await lastValueFrom(of(1, 2, 3)));
  console.log(await firstValueFrom(EMPTY, { defaultValue: 'mặc định' }));
  await firstValueFrom(EMPTY).catch((e: Error) => console.log(e.name));
}
main();
```

```text
1
3
mặc định
EmptyError
```

`lastValueFrom` trên nguồn không complete sẽ treo mãi.

## 7. Memory leak

Subscription giữ tham chiếu tới callback, callback giữ component. Component bị hủy mà subscription còn thì không được GC và code vẫn chạy.

| Nguồn | Cần hủy? |
|---|---|
| `of`, `from(array)` | không, tự complete |
| `HttpClient.get` | tự complete sau response, nhưng nên hủy để **abort** và không chạy callback trên component đã chết |
| `interval`, `fromEvent`, `Subject` trong service, `valueChanges`, store | **bắt buộc** |

```ts
import { interval, Subject, takeUntil, finalize } from 'rxjs';

class Widget {
  private readonly destroy$ = new Subject<void>();

  start() {
    interval(100)
      .pipe(finalize(() => console.log('đã hủy interval')), takeUntil(this.destroy$))
      .subscribe((i) => console.log('tick', i));
  }

  destroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
}

const w = new Widget();
w.start();
setTimeout(() => w.destroy(), 250);
```

```text
tick 0
tick 1
đã hủy interval
```

> [!tip] Vị trí của takeUntil
> Đặt `takeUntil` là operator **cuối** (trước nó có thể là `switchMap`, `share`). Đặt sớm hơn thì inner hoặc subscription do operator phía sau tạo vẫn sống.

Cách xử lý trong Angular (chi tiết: [Pattern trong Angular](./08-angular-patterns.md)): `async` pipe, `toSignal`, `takeUntilDestroyed`.

## 8. Debug

```ts
import { of, tap } from 'rxjs';

of(1)
  .pipe(
    tap({
      subscribe: () => console.log('subscribe'),
      next: (v) => console.log('next', v),
      complete: () => console.log('complete'),
      finalize: () => console.log('finalize'),
    }),
  )
  .subscribe();
```

```text
subscribe
next 1
complete
finalize
```

Phát hiện leak: đếm `subscribe`/`finalize` khi vào ra một màn hình, hoặc chụp heap snapshot trong DevTools và tìm instance component còn sót.

## 9. Câu hỏi phỏng vấn

> [!question]- Sau catchError luồng cũ có chạy tiếp không?
> Không. Nguồn lỗi đã kết thúc, `catchError` chỉ subscribe luồng thay thế (trả `caught` thì subscribe lại nguồn).

> [!question]- retry hoạt động thế nào?
> Subscribe lại nguồn. Nguồn hot hoặc Promise đã tạo thì retry không làm lại tác vụ, cần `defer`.

> [!question]- Liệt kê cách tránh leak?
> `async` pipe, `toSignal`, `takeUntilDestroyed`, `takeUntil`, `take`/`first`, gọi `unsubscribe` thủ công.

## Tham khảo

- [catchError](https://rxjs.dev/api/operators/catchError), [retry](https://rxjs.dev/api/operators/retry)
- [firstValueFrom thay toPromise](https://rxjs.dev/deprecations/to-promise)

---

Bài trước: [Subject và multicasting](./05-subjects-and-multicasting.md) · Bài sau: [Scheduler và marble testing](./07-schedulers-and-testing.md)
