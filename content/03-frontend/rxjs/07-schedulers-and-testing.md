---
title: "RxJS: Scheduler và marble testing"
status: done
---

# RxJS: Scheduler và marble testing

> [!summary] Tóm tắt 30 giây
> - **Scheduler** quyết định **khi nào** công việc chạy và "đồng hồ" nào được dùng.
> - `queueScheduler` (đồng bộ), `asapScheduler` (microtask), `asyncScheduler` (`setInterval`), `animationFrameScheduler` (trước khi vẽ).
> - `TestScheduler.run` dùng **thời gian ảo**: test `debounceTime(1000)` không phải đợi 1 giây.

## Mục lục

- [1. Các scheduler](#1-các-scheduler)
- [2. observeOn và subscribeOn](#2-observeon-và-subscribeon)
- [3. Cú pháp marble](#3-cú-pháp-marble)
- [4. Viết test](#4-viết-test)
- [5. Kiểm tra subscription và lỗi](#5-kiểm-tra-subscription-và-lỗi)
- [6. Giới hạn](#6-giới-hạn)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Các scheduler

| Scheduler | Cơ chế | Dùng khi |
|---|---|---|
| không chỉ định | đồng bộ, gọi trực tiếp | mặc định |
| `queueScheduler` | hàng đợi đồng bộ (trampoline) | đệ quy sâu |
| `asapScheduler` | microtask | chạy ngay sau code hiện tại |
| `asyncScheduler` | `setInterval` | timer (mặc định của `delay`, `debounceTime`) |
| `animationFrameScheduler` | `requestAnimationFrame` | animation (browser) |

```ts
import { of, scheduled, asyncScheduler, asapScheduler, queueScheduler } from 'rxjs';

scheduled(of('async'), asyncScheduler).subscribe((v) => console.log(v));
scheduled(of('asap'), asapScheduler).subscribe((v) => console.log(v));
scheduled(of('queue'), queueScheduler).subscribe((v) => console.log(v));
console.log('code đồng bộ');
```

```text
queue
code đồng bộ
asap
async
```

Tham số `scheduler` của `of`, `from`, `merge`, `startWith`… đã deprecated: dùng `scheduled(input, scheduler)`.

## 2. observeOn và subscribeOn

- `subscribeOn(s)`: lên lịch **việc subscribe** (đặt ở đâu trong pipe cũng vậy).
- `observeOn(s)`: lên lịch **các thông báo** từ vị trí đó trở xuống.

```ts
import { Observable, subscribeOn, observeOn, asapScheduler, tap } from 'rxjs';

new Observable<number>((s) => { console.log('producer'); s.next(1); s.complete(); })
  .pipe(
    subscribeOn(asapScheduler),
    tap(() => console.log('trước observeOn')),
    observeOn(asapScheduler),
    tap(() => console.log('sau observeOn')),
  )
  .subscribe();
console.log('subscribe đã trả về');
```

```text
subscribe đã trả về
producer
trước observeOn
sau observeOn
```

Scheduler không tạo thread mới. Muốn chạy song song thật phải dùng Web Worker.

## 3. Cú pháp marble

Trong `testScheduler.run`:

| Ký hiệu | Nghĩa |
|---|---|
| `-` | 1 ms ảo (một frame) |
| `10ms`, `2s` | tiến thời gian (cần khoảng trắng hai bên) |
| `a`, `b` | `next`, giá trị tra trong object `values` |
| `\|` | complete |
| `#` | error |
| `( )` | nhiều sự kiện cùng một frame (các ký tự trong ngoặc vẫn chiếm cột thời gian) |
| `^` | điểm subscribe (hot) |
| `!` | điểm unsubscribe |
| khoảng trắng | bị bỏ qua, dùng để căn cột |

## 4. Viết test

```ts
import assert from 'node:assert/strict';
import { TestScheduler } from 'rxjs/testing';
import { map, concatMap, debounceTime, timer } from 'rxjs';

const scheduler = new TestScheduler((actual, expected) => assert.deepStrictEqual(actual, expected));

scheduler.run(({ cold, hot, expectObservable }) => {
  const source$ = cold('--a--b--|', { a: 1, b: 2 });
  expectObservable(source$.pipe(map((x) => x * 10))).toBe('--a--b--|', { a: 10, b: 20 });

  const typing$ = hot('a-b-c 20ms |');
  expectObservable(typing$.pipe(debounceTime(10))).toBe('14ms c 10ms |');

  const queued$ = cold('ab|').pipe(concatMap((v) => timer(3).pipe(map(() => v))));
  expectObservable(queued$).toBe('---a--(b|)');
});

console.log('tất cả khớp');
```

```text
tất cả khớp
```

Hàm so sánh trong constructor nối vào assertion của test runner (Vitest, Jest, `node:assert`).

## 5. Kiểm tra subscription và lỗi

```ts
import assert from 'node:assert/strict';
import { TestScheduler } from 'rxjs/testing';
import { switchMap, catchError, of } from 'rxjs';

const scheduler = new TestScheduler((a, e) => assert.deepStrictEqual(a, e));

scheduler.run(({ cold, hot, expectObservable, expectSubscriptions }) => {
  const first = cold('-----x|');
  const second = cold('-----y|');
  const outer$ = hot('-a-b------|', { a: first, b: second });

  expectObservable(outer$.pipe(switchMap((inner) => inner))).toBe('--------y-|');
  expectSubscriptions(first.subscriptions).toBe('-^-!');        // bị switchMap hủy
  expectSubscriptions(second.subscriptions).toBe('---^-----!'); // tự complete

  const failing$ = cold('-a-#', { a: 1 }, new Error('boom'));
  expectObservable(failing$.pipe(catchError(() => of(9)))).toBe('-a-(b|)', { a: 1, b: 9 });
});

console.log('tất cả khớp');
```

```text
tất cả khớp
```

## 6. Giới hạn

- Thời gian ảo chỉ áp dụng cho thứ đi qua scheduler của RxJS. **Promise thật** (`from(fetch())`) không điều khiển được: thay bằng `cold(...)` hoặc test bằng `await firstValueFrom(...)`.
- Code tự tạo `new Date()` không theo đồng hồ ảo. Dùng operator `timestamp` / `timeInterval`.
- `flatMap` kiểu Promise bên trong inner cũng vướng giới hạn trên.

Thiết kế dễ test: nhận nguồn từ tham số hoặc DI thay vì tạo cứng bên trong.

## 7. Câu hỏi phỏng vấn

> [!question]- Scheduler dùng để làm gì?
> Điều khiển thời điểm thực thi và đồng hồ, cho phép thay bằng thời gian ảo khi test.

> [!question]- observeOn và subscribeOn khác gì?
> `subscribeOn` ảnh hưởng lúc bắt đầu producer, `observeOn` ảnh hưởng việc phát thông báo phía sau nó.

> [!question]- Test một luồng có debounceTime thế nào?
> `TestScheduler.run` với marble, không dùng `setTimeout` thật.

## Tham khảo

- [RxJS: Scheduler](https://rxjs.dev/guide/scheduler)
- [Marble testing](https://rxjs.dev/guide/testing/marble-testing)

---

Bài trước: [Error handling](./06-error-handling-and-unsubscribe.md) · Bài sau: [Pattern trong Angular](./08-angular-patterns.md)
