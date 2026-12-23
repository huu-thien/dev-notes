---
title: "Angular: Migration từ lối viết cũ và nâng cấp phiên bản"
status: done
---

# Angular: Migration từ lối viết cũ và nâng cấp phiên bản

> [!summary] Tóm tắt 30 giây
> - Nâng từng major một bằng `ng update`, chạy test giữa các bước.
> - NgModule, `*ngIf`, constructor DI, `@Input` vẫn gặp ở dự án thật: biết đọc và biết chuyển.
> - Schematic `ng generate @angular/core:<tên>` làm phần lớn việc cơ học.

## Mục lục

- [1. Bảng đối chiếu cũ và mới](#1-bảng-đối-chiếu-cũ-và-mới)
- [2. NgModule](#2-ngmodule)
- [3. Nâng cấp phiên bản](#3-nâng-cấp-phiên-bản)
- [4. Schematic](#4-schematic)
- [5. Checklist lên v22](#5-checklist-lên-v22)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Bảng đối chiếu cũ và mới

| Cũ | Mới | Trạng thái của cách cũ |
|---|---|---|
| `NgModule` | standalone component | còn hỗ trợ |
| `*ngIf`, `*ngFor`, `*ngSwitch` | `@if`, `@for`, `@switch` | deprecated (v20) |
| `@Input`, `@Output`, `@ViewChild` | `input`, `output`, `viewChild` | còn hỗ trợ |
| constructor DI | `inject()` | còn hỗ trợ |
| `@Injectable({providedIn:'root'})` | `@Service()` | còn hỗ trợ |
| Zone.js | zoneless | còn hỗ trợ |
| `ChangeDetectionStrategy.Default` | `Eager` / `OnPush` | đổi tên |
| `HttpClientModule` | `provideHttpClient` | deprecated (v18) |
| class guard/interceptor | hàm | class interceptor còn qua `withInterceptorsFromDi` |
| `@angular/animations` | `animate.enter/leave` | deprecated (v20.2) |
| Angular Universal | `@angular/ssr` | đã ngừng |
| Karma, Protractor | Vitest, Playwright | Protractor đã ngừng |

## 2. NgModule

```ts
// Cách cũ
@NgModule({
  declarations: [AppComponent, UserListComponent],
  imports: [BrowserModule, CommonModule, FormsModule, ReactiveFormsModule,
            HttpClientModule, RouterModule.forRoot(routes)],
  providers: [UserService],
  bootstrap: [AppComponent],
})
export class AppModule {}

platformBrowserDynamic().bootstrapModule(AppModule);
```

| Module | Cho gì |
|---|---|
| `BrowserModule` | chạy trong browser |
| `CommonModule` | `ngIf`, `ngFor`, pipe chung |
| `FormsModule` | `ngModel` |
| `ReactiveFormsModule` | `formGroup` |
| `RouterModule` | routing |

`declarations` là component **không standalone** (từ v19 phải ghi `standalone: false`). Module lazy load bằng `loadChildren` trỏ tới module.

Trộn được: standalone component import NgModule, NgModule import standalone component. Nhờ vậy chuyển dần được.

## 3. Nâng cấp phiên bản

```bash
ng update                               # xem có gì cần nâng
ng update @angular/core@21 @angular/cli@21
ng update @angular/core@22 @angular/cli@22
```

- Đi **từng major**, không nhảy cóc.
- Commit sạch trước mỗi bước, đọc output migration.
- Kiểm tra thư viện bên thứ ba và [update guide](https://angular.dev/update-guide).

## 4. Schematic

```bash
ng generate @angular/core:standalone              # chạy nhiều lượt theo từng mode
ng generate @angular/core:control-flow
ng generate @angular/core:inject
ng generate @angular/core:signal-input-migration
ng generate @angular/core:output-migration
ng generate @angular/core:signal-queries-migration
ng generate @angular/core:route-lazy-loading
ng generate @angular/core:self-closing-tag
ng generate @angular/core:ngclass-to-class
ng generate @angular/core:ngstyle-to-style
ng generate @angular/core:common-to-standalone
ng generate @angular/core:cleanup-unused-imports
ng generate @angular/core:service                 # @Injectable sang @Service
```

Tên lệnh có thể đổi giữa các bản: đối chiếu [trang migrations](https://angular.dev/reference/migrations) trước khi chạy.

Thứ tự gợi ý: standalone → control flow → inject → input/output/query → zoneless và OnPush → test runner.

`@Service` migration bỏ qua class có constructor injection: chạy `inject` trước.

Sau migration signal input vẫn phải xem lại chỗ có **ghi** vào input (dùng `model` hoặc `linkedSignal`) và `ngOnChanges`.

## 5. Checklist lên v22

- [ ] Node `^22.22.3 || ^24.15.0 || ^26`, TypeScript 6.0.
- [ ] Component không khai `changeDetection` giờ là OnPush: `ng update` thêm `Eager`, rà lại dần.
- [ ] Template dựa vào `?.` trả `null`: bỏ `$safeNavigationMigration` sau khi sửa.
- [ ] `paramsInheritanceStrategy` mặc định `'always'`.
- [ ] `ComponentFactoryResolver`, `ComponentFactory`, `createNgModuleRef`, `provideRoutes`, tích hợp Hammer.js đã bị xóa.
- [ ] Bỏ `withFetch()`. Cần upload progress thì `withXhr()`.
- [ ] `reportProgress` → `reportUploadProgress` / `reportDownloadProgress`.
- [ ] `min`/`max` validator không nhận chuỗi.
- [ ] Thuộc tính `data-*` không còn bind vào input/output.
- [ ] Builder webpack deprecated: chuyển sang `@angular/build`.

## 6. Câu hỏi phỏng vấn

> [!question]- Chuyển một app NgModule lớn sang standalone thế nào?
> Theo từng bước, dùng schematic, chạy test sau mỗi bước, cho phép hai kiểu cùng tồn tại.

> [!question]- Chuyển sang zoneless cần để ý gì?
> Mọi thay đổi view phải qua signal/`markForCheck`, bỏ `NgZone.onStable`, kiểm tra reactive forms và thư viện thứ ba.

> [!question]- Deprecated khác removed?
> Còn chạy nhưng sẽ bị bỏ, so với đã không còn.

## Tham khảo

- [Update guide](https://angular.dev/update-guide)
- [Migrations](https://angular.dev/reference/migrations)
- [Changelog](https://github.com/angular/angular/blob/main/CHANGELOG.md)

---

Bài trước: [Hiệu năng và bảo mật](./16-performance-and-security.md) · Bài sau: [Câu hỏi phỏng vấn](./18-interview-questions.md)
