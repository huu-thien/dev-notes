---
title: "RxJS: Subject và multicasting"
status: done
---

# RxJS: Subject và multicasting

> [!summary] Tóm tắt 30 giây
> - **Subject** vừa là Observable vừa là Observer: phát một lần tới nhiều subscriber (**multicast**).
> - `BehaviorSubject` nhớ giá trị hiện tại, `ReplaySubject` phát lại N giá trị, `AsyncSubject` chỉ phát giá trị cuối khi complete.
> - Chia sẻ một nguồn cold: `share` / `shareReplay({ bufferSize: 1, refCount: true })`.
> - `publish`, `multicast`, `refCount` đã **deprecated**.

## Mục lục

- [1. Subject](#1-subject)
- [2. BehaviorSubject](#2-behaviorsubject)
- [3. ReplaySubject](#3-replaysubject)
- [4. AsyncSubject](#4-asyncsubject)
- [5. share](#5-share)
- [6. shareReplay](#6-sharereplay)
- [7. connectable và connect](#7-connectable-và-connect)
- [8. Cách cũ: publish và refCount](#8-cách-cũ-publish-và-refcount)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Subject

```ts
import { Subject, from } from 'rxjs';

const subject = new Subject<string>();

subject.subscribe((v) => console.log('S1:', v));
subject.next('Data 1');
subject.subscribe((v) => console.log('S2:', v));
subject.next('Data 2');

// Subject làm Observer cho một Observable: biến unicast thành multicast
from(['Data 3']).subscribe(subject);
```

```text
S1: Data 1
S1: Data 2
S2: Data 2
S1: Data 3
S2: Data 3
```

`S2` không nhận `Data 1`: Subject không lưu gì.

Khi Subject đã `complete` hoặc `error`, subscriber mới chỉ nhận thông báo kết thúc, `next` sau đó bị bỏ qua.

Trong service, chỉ lộ phần đọc:

```ts
import { Subject } from 'rxjs';

class Notifier {
  private readonly _messages = new Subject<string>();
  readonly messages$ = this._messages.asObservable(); // bên ngoài không gọi next được
  notify(m: string) { this._messages.next(m); }
}

const n = new Notifier();
n.messages$.subscribe((m) => console.log(m));
n.notify('xin chào');
```

```text
xin chào
```

## 2. BehaviorSubject

Bắt buộc có giá trị khởi tạo. Subscriber mới nhận ngay giá trị hiện tại. Đọc đồng bộ bằng `.value` / `getValue()`.

```ts
import { BehaviorSubject } from 'rxjs';

const state$ = new BehaviorSubject('Initial');
state$.subscribe((v) => console.log('S1:', v));
state$.next('New 1');
state$.subscribe((v) => console.log('S2:', v));
state$.next('New 2');
console.log('value =', state$.value);
```

```text
S1: Initial
S1: New 1
S2: New 1
S1: New 2
S2: New 2
value = New 2
```

## 3. ReplaySubject

```ts
import { ReplaySubject } from 'rxjs';

const replay$ = new ReplaySubject<string>(2); // giữ 2 giá trị cuối
replay$.subscribe((v) => console.log('O1:', v));
replay$.next('V1');
replay$.next('V2');
replay$.next('V3');
replay$.subscribe((v) => console.log('O2:', v));
replay$.next('V4');
```

```text
O1: V1
O1: V2
O1: V3
O2: V2
O2: V3
O1: V4
O2: V4
```

Không truyền `bufferSize` thì buffer **vô hạn**. Tham số thứ hai `windowTime` bỏ giá trị quá cũ.

`ReplaySubject(1)` khác `BehaviorSubject`: không cần giá trị đầu, không có `.value`, và **sau complete vẫn replay** giá trị cuối cho subscriber mới (BehaviorSubject chỉ gửi `complete`).

## 4. AsyncSubject

```ts
import { AsyncSubject } from 'rxjs';

const last$ = new AsyncSubject<string>();
last$.subscribe({
  next: (v) => console.log('Observer:', v),
  complete: () => console.log('Completed!'),
});
last$.next('V1');
last$.next('V2');
last$.next('V3');
console.log('chưa có gì');
last$.complete();
```

```text
chưa có gì
Observer: V3
Completed!
```

| Loại | Cần giá trị đầu | Người đến muộn nhận | Dùng cho |
|---|---|---|---|
| `Subject` | không | không gì | event bus, action |
| `BehaviorSubject` | có | giá trị hiện tại | state |
| `ReplaySubject(n)` | không | n giá trị cuối | cache, lịch sử |
| `AsyncSubject` | không | giá trị cuối sau complete | kết quả một lần |

## 5. share

`share` dùng một Subject ở giữa: subscriber đầu tiên khởi động nguồn, subscriber cuối rời đi thì hủy nguồn.

```ts
import { interval, share, take, tap } from 'rxjs';

const source$ = interval(100).pipe(
  take(4),
  tap((x) => console.log('nguồn phát', x)),
  share(),
);

source$.subscribe((x) => console.log('S1:', x));
setTimeout(() => source$.subscribe((x) => console.log('S2:', x)), 250);
```

```text
nguồn phát 0
S1: 0
nguồn phát 1
S1: 1
nguồn phát 2
S1: 2
S2: 2
nguồn phát 3
S1: 3
S2: 3
```

Cấu hình reset (mặc định cả ba đều `true`):

```ts
import { interval, share, ReplaySubject, timer } from 'rxjs';

interval(1000).pipe(
  share({
    connector: () => new ReplaySubject<number>(1),
    resetOnError: true,
    resetOnComplete: false,
    resetOnRefCountZero: () => timer(5000), // giữ kết nối thêm 5s sau khi hết người nghe
  }),
);
console.log('chỉ khai báo, chưa subscribe');
```

```text
chỉ khai báo, chưa subscribe
```

## 6. shareReplay

```ts
import { defer, of, shareReplay, delay } from 'rxjs';

let requests = 0;
const config$ = defer(() => of({ id: ++requests }).pipe(delay(5))).pipe(
  shareReplay({ bufferSize: 1, refCount: false }),
);

config$.subscribe((c) => console.log('A', c.id));
config$.subscribe((c) => console.log('B', c.id));
setTimeout(() => config$.subscribe((c) => console.log('C', c.id)), 20);
```

```text
A 1
B 1
C 1
```

| Cấu hình | Khi hết subscriber |
|---|---|
| `shareReplay(1)` (refCount `false`) | nguồn **vẫn chạy**, giá trị giữ mãi |
| `shareReplay({ bufferSize: 1, refCount: true })` | hủy nguồn, lần sau chạy lại |

Quy tắc: nguồn **kết thúc được** và muốn cache (một request HTTP): `refCount: false` chấp nhận được. Nguồn **vô hạn** (interval, WebSocket): luôn `refCount: true`, nếu không sẽ rò rỉ. Source lỗi thì cache được reset, lần sau thử lại.

## 7. connectable và connect

Khi muốn tự quyết thời điểm bắt đầu:

```ts
import { connectable, of, Subject, connect, merge, map, filter } from 'rxjs';

const c$ = connectable(of(1, 2), { connector: () => new Subject<number>() });
c$.subscribe((v) => console.log('a', v));
c$.subscribe((v) => console.log('b', v));
c$.connect();

of(1, 2, 3)
  .pipe(
    connect((shared$) =>
      merge(
        shared$.pipe(filter((x) => x % 2 === 0), map((x) => `chẵn ${x}`)),
        shared$.pipe(filter((x) => x % 2 === 1), map((x) => `lẻ ${x}`)),
      ),
    ),
  )
  .subscribe((v) => console.log(v));
```

```text
a 1
b 1
a 2
b 2
lẻ 1
chẵn 2
lẻ 3
```

## 8. Cách cũ: publish và refCount

> [!warning] Deprecated
> `publish`, `publishBehavior`, `publishReplay`, `publishLast`, `multicast`, `refCount` được đánh dấu deprecated trong RxJS 7 và không nên viết mới.

| Cũ | Thay bằng |
|---|---|
| `publish(), refCount()` | `share({ resetOnError: false, resetOnComplete: false, resetOnRefCountZero: false })` hoặc đơn giản `share()` |
| `publishReplay(1), refCount()` | `shareReplay({ bufferSize: 1, refCount: true })` (gần đúng) |
| `publish()` rồi `.connect()` | `connectable(source, { connector: () => new Subject() })` |
| `publish(selector)` | `connect(selector)` |

`share()` không giống hệt `publish(), refCount()`: `share` **reset** Subject sau khi complete hoặc hết người nghe, `publish` thì không. Kiểm tra lại hành vi khi migrate.

## 9. Lỗi thường gặp

❌ Lộ Subject `public` để mọi nơi gọi `next`. ✅ `asObservable()` và phương thức rõ nghĩa.

❌ `shareReplay(1)` trên `interval` / WebSocket. ✅ `refCount: true`.

❌ Đặt `share` **trước** `map` nặng: mỗi subscriber vẫn chạy `map` riêng. ✅ Đặt `share` sau phần muốn chạy một lần.

## 10. Câu hỏi phỏng vấn

> [!question]- Subject khác Observable thường?
> Subject là multicast và có `next/error/complete` để đẩy từ ngoài. Observable thường unicast, producer nằm trong.

> [!question]- BehaviorSubject và ReplaySubject(1)?
> BehaviorSubject cần giá trị đầu, có `.value`, không replay sau complete. ReplaySubject(1) ngược lại cả ba.

> [!question]- shareReplay(1) có thể gây leak thế nào?
> `refCount` mặc định `false` nên subscription tới nguồn không bao giờ bị hủy nếu nguồn không complete.

> [!question]- share khác shareReplay?
> `share` dùng Subject, người đến muộn lỡ giá trị. `shareReplay` dùng ReplaySubject và không reset khi complete.

## Tham khảo

- [RxJS: Subject](https://rxjs.dev/guide/subject)
- [Multicasting deprecations](https://rxjs.dev/deprecations/multicasting)

---

Bài trước: [Kết hợp nhiều luồng](./04-combination-operators.md) · Bài sau: [Error handling và unsubscribe](./06-error-handling-and-unsubscribe.md)
