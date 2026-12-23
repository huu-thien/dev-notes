---
title: "RxJS 9 beta và migration từ bản cũ"
status: done
---

# RxJS 9 beta và migration từ bản cũ

> [!summary] Tóm tắt 30 giây
> Trạng thái ngày 2026-12-22 (tra trên npm):
> - `latest` = **7.8.2**: dùng cho production.
> - `next` = **9.0.0-beta.1** (2026-10-09): thử nghiệm, xây trên `Observable` của web platform, **API thay đổi lớn**.
> - **8.x** chỉ có các bản alpha (tới 8.0.0-alpha.14, 2024-01), đã dừng. Không nên dùng.

## Mục lục

- [1. Chuyện gì đã xảy ra với RxJS 8](#1-chuyện-gì-đã-xảy-ra-với-rxjs-8)
- [2. RxJS 9 thay đổi gì](#2-rxjs-9-thay-đổi-gì)
- [3. Có nên nâng cấp](#3-có-nên-nâng-cấp)
- [4. Deprecation trong 7.x cần dọn](#4-deprecation-trong-7x-cần-dọn)
- [5. Migration từ RxJS 5 và 6](#5-migration-từ-rxjs-5-và-6)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Chuyện gì đã xảy ra với RxJS 8

Theo README của dự án, RxJS 8 là công việc thật nhưng bị tạm dừng trong lúc đề xuất `Observable` của web platform được hoàn thiện. Dòng mới đánh số 9 để không nhầm với các bản 8 alpha.

> [!note] Thông tin có thể lệch nhau
> README trên nhánh `master` (đọc ngày 2026-12-22) vẫn ghi 9.0.0-beta.0 chưa phát hành và `next` trỏ tới bản 8. npm registry cho thấy `next` = `9.0.0-beta.1`. Hãy tin `npm view rxjs dist-tags`.

Nhiều thông báo deprecation trong mã 7.x ghi "Will be removed in v8": hiểu là "sẽ bị bỏ ở major sau".

## 2. RxJS 9 thay đổi gì

Phần này tóm tắt từ bài công bố của Ben Lesh. **Chưa chạy thử**, API beta còn có thể đổi.

| | RxJS 7 | RxJS 9 beta |
|---|---|---|
| Class `Observable` | của RxJS | của platform (cài fallback nếu thiếu) |
| Operator | `source.pipe(map(f))` | `source[map](f)`, `map` là Symbol import từ `rxjs/map` |
| `subscribe()` trả về | `Subscription` | `undefined` |
| Hủy | `unsubscribe()` | `AbortController` / `AbortSignal` |
| Teardown | `return () => {}` | `subscriber.addTeardown()` |
| Cold | mặc định | dùng `ColdObservable` (Observable của platform chia sẻ một producer giữa các observer đang hoạt động) |
| Scheduler | nhiều loại | bỏ, dùng timer và clock của host |
| Test | `TestScheduler` | `rxTest` từ `@rxjs/test` |
| Module | ESM và CJS | chỉ ESM |

```ts
// RxJS 9 beta (minh họa)
import { retry } from 'rxjs/retry';
import { scan } from 'rxjs/scan';

const controller = new AbortController();

source[retry]({ count: 3 })
  [scan]((total: number, value: number) => total + value, 0)
  .subscribe({ next: console.log }, { signal: controller.signal });

controller.abort();
```

> [!warning] Khác biệt ngữ nghĩa quan trọng
> Observable của platform **không cold**: nhiều observer đồng thời dùng chung một producer. Code dựa vào "mỗi subscribe là một lần chạy" phải chuyển sang `ColdObservable`.

Dự án có gói `@rxjs/migrate` hỗ trợ chuyển đổi. Yêu cầu Node được nêu trong README cho beta: 22.13+ và 24.

## 3. Có nên nâng cấp

- Dự án Angular 22: **không**, peer dependency là `^6.5.3 || ^7.4.0`.
- Production nói chung: ở lại 7.8.x, dọn deprecation để chuyển đổi sau dễ hơn.
- Thử nghiệm: cài đúng version (`npm install rxjs@9.0.0-beta.1`) trong dự án riêng.

## 4. Deprecation trong 7.x cần dọn

| Deprecated | Thay thế |
|---|---|
| `import ... from 'rxjs/operators'` (không khuyến khích) | `from 'rxjs'` |
| `subscribe(next, error, complete)` | `subscribe({ next, error, complete })` |
| `toPromise()` | `firstValueFrom` / `lastValueFrom` |
| `throwError(err)` | `throwError(() => err)` |
| `publish*`, `multicast`, `refCount` | `share`, `connectable`, `connect` |
| `retryWhen`, `repeatWhen` | `retry({ delay })`, `repeat({ delay })` |
| `flatMap`, `combineAll`, `exhaust` | `mergeMap`, `combineLatestAll`, `exhaustAll` |
| operator `merge`, `concat`, `race`, `zip`, `combineLatest` trong `pipe` | `mergeWith`, `concatWith`, `raceWith`, `zipWith`, `combineLatestWith` |
| `pluck`, `mapTo`, `switchMapTo` | `map`, `switchMap(() => x$)` |
| `timeoutWith` | `timeout({ with })` |
| `combineLatest(a$, b$)` | `combineLatest([a$, b$])` |
| tham số `resultSelector` của flattening | `map` bên trong inner |
| tham số `scheduler` của creation function | `scheduled` |

## 5. Migration từ RxJS 5 và 6

Còn gặp trong dự án cũ.

```ts
// RxJS 5: operator gắn vào prototype
// import 'rxjs/add/operator/map';
// source$.map(f).filter(g);

// RxJS 6+: pipeable operator
// source$.pipe(map(f), filter(g));
```

| RxJS 5 | RxJS 6+ |
|---|---|
| `Observable.of`, `Observable.from` | `of`, `from` |
| `.do()`, `.catch()`, `.switch()`, `.finally()` | `tap`, `catchError`, `switchAll`, `finalize` |

Đường nâng cấp: 5 → 6 có `rxjs-compat` làm lớp đệm, gỡ lớp đệm, rồi mới lên 7. Lưu ý khi lên 7: kiểu TypeScript chặt hơn, `toPromise()` trả `T | undefined`.

## 6. Câu hỏi phỏng vấn

> [!question]- Phiên bản RxJS hiện tại?
> 7.8.2 là `latest`. 9 đang beta trên tag `next`. 8 dừng ở alpha.

> [!question]- RxJS 9 khác gì về bản chất?
> Dựa trên Observable có sẵn của platform, operator gắn bằng Symbol, hủy bằng AbortSignal, không còn scheduler chung.

> [!question]- Pipeable operator giải quyết vấn đề gì so với RxJS 5?
> Không sửa prototype toàn cục, tree-shaking được, dễ tự viết và ghép operator.

## Tham khảo

- [ReactiveX/rxjs](https://github.com/ReactiveX/rxjs)
- [Ben Lesh: RxJS 9, built on the web platform](https://benlesh.com/posts/rxjs-9-built-on-the-web-platform/)
- [RxJS 7 deprecations](https://rxjs.dev/deprecations/breaking-changes)

---

Bài trước: [Pattern trong Angular](./08-angular-patterns.md) · Bài sau: [Câu hỏi phỏng vấn](./10-interview-questions.md)
