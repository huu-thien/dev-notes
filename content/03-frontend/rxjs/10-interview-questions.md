---
title: "RxJS: Câu hỏi phỏng vấn"
status: done
---

# RxJS: Câu hỏi phỏng vấn

> [!summary] Tóm tắt 30 giây
> Trọng tâm hay bị hỏi: Observable so với Promise, cold/hot, bốn flattening operator, Subject, xử lý lỗi và memory leak. Áp dụng RxJS 7.8.2.

## Mục lục

- [1. Cơ bản](#1-cơ-bản)
- [2. Operator](#2-operator)
- [3. Subject và chia sẻ](#3-subject-và-chia-sẻ)
- [4. Lỗi và leak](#4-lỗi-và-leak)
- [5. Đoán output](#5-đoán-output)
- [6. Tình huống](#6-tình-huống)

## 1. Cơ bản

> [!question]- Reactive programming là gì?
> Mô tả chương trình bằng các luồng dữ liệu theo thời gian và cách biến đổi chúng. Kết quả tự cập nhật khi nguồn phát giá trị.

> [!question]- Observable, Observer, Subscription, Operator, Subject, Scheduler là gì?
> Nguồn phát, bộ callback, phiên đăng ký có thể hủy, hàm biến đổi luồng, nguồn kiêm người nhận dùng để multicast, bộ quyết định thời điểm chạy. Xem [bài 1](./01-observable-basics.md).

> [!question]- Observable và Promise?
> Lazy và eager, nhiều giá trị và một, hủy được và không, có thể đồng bộ và luôn bất đồng bộ.

> [!question]- Cold và hot, cho ví dụ?
> Cold: `HttpClient.get`, `interval`. Hot: sự kiện DOM, `Subject`.

> [!question]- Vì sao phải subscribe thì HttpClient mới gọi?
> Observable lazy: producer (gửi request) chỉ chạy khi subscribe. Subscribe hai lần gửi hai request.

## 2. Operator

> [!question]- Bốn flattening operator?
> `switchMap` hủy cũ, `mergeMap` song song, `concatMap` xếp hàng, `exhaustMap` bỏ mới. Xem [bài 3](./03-flattening-operators.md).

> [!question]- map và mergeMap?
> `map` biến giá trị thành giá trị. `mergeMap` biến giá trị thành luồng rồi làm phẳng.

> [!question]- tap dùng làm gì?
> Side effect quan sát (log, debug) mà không đổi giá trị. Lỗi ném trong `tap` vẫn làm luồng lỗi.

> [!question]- forkJoin, combineLatest, zip, withLatestFrom?
> Chờ tất cả complete; phát khi bất kỳ đổi; ghép theo chỉ số; nguồn chính kích hoạt và lấy giá trị mới nhất của nguồn phụ.

> [!question]- Pure operator nghĩa là gì?
> Operator không sửa nguồn, trả Observable mới. Gọi `pipe` không kích hoạt gì.

## 3. Subject và chia sẻ

> [!question]- Bốn loại Subject?
> `Subject`, `BehaviorSubject`, `ReplaySubject`, `AsyncSubject`: khác nhau ở thứ người đến muộn nhận được.

> [!question]- Làm sao để hai subscriber chỉ tạo một HTTP request?
> `share()` nếu cả hai subscribe trước khi response về, `shareReplay` nếu có người đến sau.

> [!question]- publish/refCount còn dùng không?
> Đã deprecated, thay bằng `share`, `connectable`, `connect`.

## 4. Lỗi và leak

> [!question]- catchError đặt ở đâu?
> Trong inner nếu muốn luồng ngoài sống tiếp.

> [!question]- Retry với exponential backoff viết sao?
> `retry({ count: 3, delay: (_, n) => timer(2 ** n * 500) })`.

> [!question]- Dấu hiệu leak và cách chữa?
> Log chạy lặp nhiều lần sau khi điều hướng qua lại, request trùng tăng dần. Hủy bằng `takeUntilDestroyed`, `async`, `toSignal`.

> [!question]- take(1) có đủ chống leak không?
> Không nếu nguồn chưa bao giờ phát: subscription vẫn treo. Cần thêm hủy theo vòng đời.

## 5. Đoán output

```ts
import { of, concat, defer, BehaviorSubject } from 'rxjs';

console.log('A');
of('B').subscribe((v) => console.log(v));
concat(defer(() => Promise.resolve('D')), of('E')).subscribe((v) => console.log(v));
const s$ = new BehaviorSubject('C');
s$.subscribe((v) => console.log(v));
s$.next('C2');
console.log('F');
```

> [!question]- Kết quả?
> `A B C C2 F D E`. `of` và `BehaviorSubject` đồng bộ, Promise là microtask, `E` phải chờ `concat` xong nguồn đầu.

```text
A
B
C
C2
F
D
E
```

```ts
import { Subject, ReplaySubject, AsyncSubject } from 'rxjs';

for (const s of [new Subject<number>(), new ReplaySubject<number>(), new AsyncSubject<number>()]) {
  const got: number[] = [];
  s.next(1);
  s.next(2);
  s.complete();
  s.subscribe((v) => got.push(v));
  console.log(s.constructor.name, JSON.stringify(got));
}
```

> [!question]- Subscribe sau complete thì nhận gì?
> `Subject` không gì, `ReplaySubject` mọi giá trị trong buffer, `AsyncSubject` giá trị cuối.

```text
Subject []
ReplaySubject [1,2]
AsyncSubject [2]
```

## 6. Tình huống

> [!question]- Ô tìm kiếm: thiết kế pipeline?
> `valueChanges` → `debounceTime` → `distinctUntilChanged` → `switchMap(api.pipe(catchError))` → `toSignal`.

> [!question]- Upload 100 file, tối đa 3 cùng lúc?
> `from(files).pipe(mergeMap(upload, 3))`.

> [!question]- Bấm Lưu liên tục?
> `exhaustMap` nếu bỏ click thừa, `concatMap` nếu mỗi lần lưu mang dữ liệu khác và phải giữ thứ tự.

> [!question]- Gọi API B cần id từ API A, rồi C song song với B?
> `a$.pipe(switchMap(a => forkJoin({ b: getB(a.id), c: getC(a.id) })))`.

> [!question]- Cache danh mục, có nút làm mới?
> `refresh$.pipe(startWith(undefined), switchMap(() => api.list()), shareReplay({ bufferSize: 1, refCount: true }))`.

## Tham khảo

- [RxJS Guide](https://rxjs.dev/guide/overview)

---

Bài trước: [RxJS 9 và migration](./09-rxjs-9-and-migration.md)
