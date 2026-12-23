---
title: "Angular: Câu hỏi phỏng vấn"
status: done
---

# Angular: Câu hỏi phỏng vấn

> [!summary] Tóm tắt 30 giây
> Người phỏng vấn thường hỏi: change detection, signals so với RxJS, DI, lifecycle, router, forms, SSR, hiệu năng. Trả lời theo Angular 22 và nói được cách cũ khi được hỏi. Câu hỏi chi tiết nằm cuối mỗi bài.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Signals và change detection](#2-signals-và-change-detection)
- [3. Component và DI](#3-component-và-di)
- [4. Router, form, HTTP](#4-router-form-http)
- [5. SSR và hiệu năng](#5-ssr-và-hiệu-năng)
- [6. Đọc code](#6-đọc-code)
- [7. Tình huống](#7-tình-huống)

## 1. Nền tảng

> [!question]- Angular là gì, có những khối chính nào?
> Framework TypeScript theo component: template, DI, router, forms, HTTP, SSR, testing, CLI.

> [!question]- Angular hiện đại khác AngularJS và Angular cũ?
> AngularJS (1.x) là framework khác, đã hết hỗ trợ. So với Angular 2–15: standalone, signals, control flow mới, zoneless.

> [!question]- Decorator dùng làm gì?
> Gắn metadata để compiler hiểu class là component, directive, pipe, service.

> [!question]- Các kiểu data binding?
> Interpolation, property, event, two-way.

## 2. Signals và change detection

> [!question]- Signal là gì, vì sao thêm vào Angular?
> Giá trị theo dõi được, cho cập nhật chính xác và bỏ Zone.js.

> [!question]- Signal hay RxJS?
> State đồng bộ: signal. Sự kiện theo thời gian: RxJS. Nối bằng `toSignal`/`toObservable`.

> [!question]- OnPush mặc định từ khi nào?
> v22. `Default` cũ tên là `Eager`.

> [!question]- Zoneless là gì?
> CD được lên lịch bởi thông báo từ Angular API, không nhờ Zone.js. Mặc định từ v21.

> [!question]- effect dùng khi nào, không dùng khi nào?
> Đồng bộ ra ngoài. Không dùng để suy ra state.

## 3. Component và DI

> [!question]- Lifecycle hooks chính và thứ tự?
> constructor, ngOnChanges, ngOnInit, ngDoCheck, content init, view init, checked, ngOnDestroy.

> [!question]- Service singleton trở thành nhiều instance khi nào?
> Khi khai `providers` ở component hoặc route (lazy).

> [!question]- @Service khác @Injectable?
> `@Service` mặc định root, chỉ `inject()`, cấu hình bằng `factory`.

> [!question]- Content projection là gì?
> Cha truyền nội dung template vào con qua `<ng-content>`.

## 4. Router, form, HTTP

> [!question]- Guard nào có, dùng gì?
> canActivate, canActivateChild, canDeactivate, canMatch.

> [!question]- Ba loại form?
> Signal, Reactive, Template-driven.

> [!question]- Xử lý lỗi HTTP toàn cục?
> Interceptor với `catchError`, ném tiếp lỗi cho nơi gọi.

> [!question]- Tránh memory leak?
> `async`, `toSignal`, `takeUntilDestroyed`, `DestroyRef.onDestroy`.

## 5. SSR và hiệu năng

> [!question]- Hydration là gì?
> Tái sử dụng DOM từ server và gắn tương tác.

> [!question]- Khi nào CSR, SSR, SSG?
> Sau đăng nhập: CSR. Động cần SEO: SSR. Nội dung ít đổi: SSG.

> [!question]- Lazy loading và @defer?
> Theo route và theo khối template.

## 6. Đọc code

```ts
const a = signal(1);
const b = computed(() => { console.log('tính'); return a() * 2; });
a.set(2);
a.set(3);
console.log(b(), b());
```

> [!question]- In ra gì?
> `tính` một lần rồi `6 6`. `computed` lazy và memoized.

```ts
const list = signal([1]);
const size = computed(() => list().length);
console.log(size());
list().push(2);
list.set(list());
console.log(size());
```

> [!question]- In ra gì?
> `1` rồi `1`: cùng tham chiếu nên không ai được báo.

```ts
export class Page {
  name = 'A';
  constructor() { setTimeout(() => (this.name = 'B'), 100); }
}
```

> [!question]- App zoneless, template {{ name }} hiển thị gì sau 100 ms?
> Vẫn `A` (cho tới khi có lý do khác khiến component được check lại). Sửa bằng signal.

## 7. Tình huống

> [!question]- Danh sách 10.000 dòng bị giật?
> Virtual scroll hoặc phân trang, `track` theo id, tránh tính toán trong template, đo bằng DevTools.

> [!question]- Autocomplete gọi API?
> debounce, distinct, `switchMap`, `catchError` trong inner, hoặc `rxResource` với giá trị đã debounce.

> [!question]- Refresh token khi nhiều request cùng 401?
> Một Observable refresh dùng chung, các request chờ rồi thử lại.

> [!question]- Trang sản phẩm cần SEO và giỏ hàng cá nhân?
> SSR/prerender phần sản phẩm, phần cá nhân tải ở client, incremental hydration cho review.

## Tham khảo

- [angular.dev](https://angular.dev)
- [RxJS: Câu hỏi phỏng vấn](../rxjs/10-interview-questions.md)

---

Bài trước: [Migration](./17-migration.md)
