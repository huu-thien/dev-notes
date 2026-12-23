---
title: "RxJS: Observable, Observer, Subscription"
status: done
---

# RxJS: Observable, Observer, Subscription

> [!summary] Tóm tắt 30 giây
> - **Observable** là một *công thức* phát ra 0..n giá trị theo thời gian, rồi có thể kết thúc bằng `complete` hoặc `error`.
> - Observable thường (**cold**) không làm gì cho tới khi có `subscribe`. Mỗi lần subscribe chạy công thức **một lần riêng**.
> - **Observer** là bộ callback `next` / `error` / `complete`. **Subscription** dùng để hủy và dọn tài nguyên.
> - Áp dụng cho **RxJS 7.8.2** (bản `latest` trên npm ngày 2026-12-22). RxJS 9 đang beta, API khác hẳn: xem [RxJS 9 và migration](./09-rxjs-9-and-migration.md).

## Mục lục

- [1. Vì sao cần Observable](#1-vì-sao-cần-observable)
- [2. Cài đặt và import](#2-cài-đặt-và-import)
- [3. Tạo Observable từ đầu](#3-tạo-observable-từ-đầu)
- [4. Observer và hợp đồng phát sự kiện](#4-observer-và-hợp-đồng-phát-sự-kiện)
- [5. Subscription và teardown](#5-subscription-và-teardown)
- [6. Đồng bộ hay bất đồng bộ](#6-đồng-bộ-hay-bất-đồng-bộ)
- [7. Cold và hot](#7-cold-và-hot)
- [8. pipe và operator](#8-pipe-và-operator)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần Observable

RxJS (Reactive Extensions for JavaScript) là thư viện xử lý **luồng dữ liệu theo thời gian**: click chuột, ký tự người dùng gõ, tin nhắn WebSocket, response HTTP, timer. Điểm mạnh không nằm ở việc "chạy bất đồng bộ" (Promise đã làm được) mà ở việc **kết hợp, biến đổi, hủy** nhiều nguồn bằng cùng một bộ operator.

| | Một giá trị | Nhiều giá trị |
|---|---|---|
| **Pull** (người dùng tự lấy) | Hàm | Iterator |
| **Push** (nguồn chủ động đẩy) | Promise | Observable |

| | Promise | Observable |
|---|---|---|
| Số giá trị | đúng 1 | 0, 1 hoặc vô hạn |
| Bắt đầu chạy | ngay khi tạo (eager) | khi `subscribe` (lazy) |
| Hủy | không (chỉ hủy được tác vụ gốc qua `AbortSignal`) | `unsubscribe()` |
| Có thể phát đồng bộ | không, `then` luôn là microtask | có |
| Retry | phải tạo Promise mới | subscribe lại là chạy lại |

Nền tảng về microtask và task: [Event Loop](../../02-languages/javascript/20-event-loop.md).

## 2. Cài đặt và import

```bash
npm install rxjs
```

Từ RxJS 7.2, hầu hết operator import thẳng từ `'rxjs'`. Đường dẫn `'rxjs/operators'` vẫn chạy ở 7.x nhưng là lối viết cũ.

```ts
// ✅ Hiện tại
import { of, map, filter } from 'rxjs';
// ⚠️ Cũ, còn gặp nhiều trong dự án
// import { map, filter } from 'rxjs/operators';
```

## 3. Tạo Observable từ đầu

```ts
import { Observable } from 'rxjs';

const hello$ = new Observable<string>((subscriber) => {
  console.log('producer chạy');
  subscriber.next('Hello');
  subscriber.next('World');
  subscriber.complete();
  subscriber.next('bị bỏ qua'); // sau complete thì không còn gì được phát
});

console.log('trước subscribe');
hello$.subscribe({
  next: (value) => console.log('next:', value),
  complete: () => console.log('complete'),
});
console.log('sau subscribe');
```

```text
trước subscribe
producer chạy
next: Hello
next: World
complete
sau subscribe
```

Hai điều rút ra: producer chỉ chạy khi có `subscribe`, và toàn bộ ví dụ này chạy **đồng bộ**.

Hậu tố `$` (`hello$`) là quy ước đặt tên biến chứa Observable, không phải cú pháp.

## 4. Observer và hợp đồng phát sự kiện

**Observer** là object có ba callback, cái nào cũng tùy chọn. Hợp đồng:

```text
next*  (error | complete)?
```

Nghĩa là: 0 hoặc nhiều `next`, rồi **nhiều nhất một** trong `error` hoặc `complete`. Sau đó Subscription đóng.

```ts
import { Observable } from 'rxjs';

const source$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.error(new Error('hỏng'));
  subscriber.next(2);
  subscriber.complete();
});

source$.subscribe({
  next: (v) => console.log('next', v),
  error: (e: Error) => console.log('error', e.message),
  complete: () => console.log('complete'),
});
```

```text
next 1
error hỏng
```

Truyền một hàm thì đó là `next`: `source$.subscribe(v => ...)`.

> [!warning] Chữ ký ba callback đã deprecated
> `subscribe(next, error, complete)` bị đánh dấu deprecated trong 7.x. Viết `subscribe({ next, error, complete })`.

Nếu lỗi không có callback `error` xử lý, RxJS ném lại nó **bất đồng bộ** (qua `setTimeout`), nên `try/catch` bọc quanh `subscribe` không bắt được.

## 5. Subscription và teardown

Producer có thể trả về hàm **teardown**. Teardown chạy khi: `unsubscribe()`, `complete()`, hoặc `error()`.

```ts
import { Observable } from 'rxjs';

const ticks$ = new Observable<number>((subscriber) => {
  let i = 0;
  const id = setInterval(() => subscriber.next(i++), 100);
  return () => {
    clearInterval(id);
    console.log('teardown');
  };
});

const sub = ticks$.subscribe((v) => console.log('tick', v));

setTimeout(() => {
  sub.unsubscribe();
  console.log('closed =', sub.closed);
}, 350);
```

```text
tick 0
tick 1
tick 2
teardown
closed = true
```

```mermaid
sequenceDiagram
    participant C as Consumer
    participant O as Observable
    participant P as Producer
    C->>O: subscribe(observer)
    O->>P: chạy hàm producer
    P-->>C: next, next, next
    C->>O: unsubscribe()
    O->>P: chạy teardown
```

Nhiều subscription có thể gộp lại để hủy một lần:

```ts
import { Subscription, interval } from 'rxjs';

const all = new Subscription();
all.add(interval(10).subscribe());
all.add(interval(20).subscribe());
all.add(() => console.log('dọn xong'));
all.unsubscribe();
```

```text
dọn xong
```

> [!note] unsubscribe không phát `complete`
> Hủy đăng ký là "tôi không nghe nữa", không phải "nguồn đã xong". Muốn chạy code cho cả ba trường hợp (complete, error, unsubscribe) dùng operator `finalize`.

## 6. Đồng bộ hay bất đồng bộ

Observable không tự làm gì bất đồng bộ. Tính chất đó do **nguồn** quyết định.

```ts
import { of, from, asyncScheduler, observeOn } from 'rxjs';

of('of đồng bộ').subscribe((v) => console.log(v));
from(Promise.resolve('from(promise) là microtask')).subscribe((v) => console.log(v));
of('observeOn đẩy sang task sau').pipe(observeOn(asyncScheduler)).subscribe((v) => console.log(v));
console.log('dòng cuối');
```

```text
of đồng bộ
dòng cuối
from(promise) là microtask
observeOn đẩy sang task sau
```

Hệ quả: với nguồn đồng bộ, callback chạy **trước khi** `subscribe` trả về, nên biến chứa Subscription chưa được gán.

```ts
import { of } from 'rxjs';

// ❌ ReferenceError: sub chưa được khởi tạo khi callback chạy
// const sub = of(1, 2, 3).subscribe(() => sub.unsubscribe());

// ✅ Dùng operator thay vì tự hủy
import { take } from 'rxjs';
of(1, 2, 3).pipe(take(1)).subscribe((v) => console.log(v));
```

```text
1
```

## 7. Cold và hot

- **Cold**: producer được tạo **bên trong** mỗi lần subscribe. Mỗi subscriber nhận chuỗi riêng từ đầu (ví dụ `of`, `interval`, `HttpClient.get`).
- **Hot**: producer tồn tại **bên ngoài** subscription. Subscriber đến muộn lỡ phần đã phát (ví dụ sự kiện DOM, `Subject`).

```ts
import { Observable, Subject } from 'rxjs';

let runs = 0;
const cold$ = new Observable<number>((s) => {
  s.next(++runs);
  s.complete();
});
cold$.subscribe((v) => console.log('A', v));
cold$.subscribe((v) => console.log('B', v));

const hot$ = new Subject<number>();
hot$.subscribe((v) => console.log('C', v));
hot$.next(1);
hot$.subscribe((v) => console.log('D', v));
hot$.next(2);
```

```text
A 1
B 2
C 1
C 2
D 2
```

Biến cold thành hot (chia sẻ một producer) gọi là **multicasting**: xem [Subject và multicasting](./05-subjects-and-multicasting.md).

## 8. pipe và operator

**Operator** là hàm nhận một Observable và trả về Observable **mới**, không sửa nguồn. `pipe` ghép chúng từ trên xuống.

```ts
import { of, filter, map, tap } from 'rxjs';

const source$ = of(1, 2, 3, 4, 5);

const result$ = source$.pipe(
  tap((x) => console.log('thấy', x)),
  filter((x) => x % 2 === 0),
  map((x) => x * 10),
);

result$.subscribe((x) => console.log('nhận', x));
```

```text
thấy 1
thấy 2
nhận 20
thấy 3
thấy 4
nhận 40
thấy 5
```

Giá trị đi **từng cái một** qua cả đường ống, không phải lọc hết mảng rồi mới map như `Array.prototype`.

Tự viết operator bằng cách ghép operator có sẵn:

```ts
import { Observable, of, filter, map, pipe } from 'rxjs';

const evenTimes = (n: number) =>
  pipe(
    filter((x: number) => x % 2 === 0),
    map((x) => x * n),
  );

const result$: Observable<number> = of(1, 2, 3, 4).pipe(evenTimes(100));
result$.subscribe((x) => console.log(x));
```

```text
200
400
```

## 9. Lỗi thường gặp

❌ Gọi hàm trả về Observable nhưng không subscribe, rồi thắc mắc "sao request không chạy".

```ts
import { Observable } from 'rxjs';
const save = () => new Observable<void>((s) => { console.log('đã gửi'); s.complete(); });
save();             // không có gì xảy ra
save().subscribe(); // ✅
```

```text
đã gửi
```

❌ Subscribe lồng trong subscribe: không hủy được luồng trong, không quản lý được thứ tự. ✅ Dùng [flattening operator](./03-flattening-operators.md).

❌ Subscribe nguồn vô hạn mà không hủy: rò rỉ bộ nhớ. Xem [Lỗi và unsubscribe](./06-error-handling-and-unsubscribe.md).

## 10. Câu hỏi phỏng vấn

> [!question]- Observable khác Promise ở đâu?
> Lazy so với eager, 0..n giá trị so với đúng 1, hủy được so với không, có thể đồng bộ so với luôn bất đồng bộ, và Observable ghép được bằng operator.

> [!question]- Cold và hot khác nhau thế nào?
> Ở chỗ producer được tạo trong hay ngoài subscription. Cold: mỗi subscriber một lần chạy riêng. Hot: dùng chung, đến muộn thì lỡ.

> [!question]- unsubscribe có gọi complete không?
> Không. Nó chạy teardown và đóng Subscription. `finalize` chạy trong cả ba trường hợp.

> [!question]- Observable có luôn bất đồng bộ không?
> Không. `of(1, 2, 3)` phát đồng bộ ngay trong lời gọi `subscribe`.

## Tham khảo

- [RxJS: Observable](https://rxjs.dev/guide/observable)
- [RxJS: Subscription](https://rxjs.dev/guide/subscription)
- [ReactiveX/rxjs trên GitHub](https://github.com/ReactiveX/rxjs)

---

Bài sau: [Creation và operator cơ bản](./02-creation-and-basic-operators.md)
