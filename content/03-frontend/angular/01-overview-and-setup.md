---
title: "Angular 22: Tổng quan, cài đặt và cấu trúc dự án"
status: done
---

# Angular 22: Tổng quan, cài đặt và cấu trúc dự án

> [!summary] Tóm tắt 30 giây
> - Angular là framework đầy đủ của Google viết bằng TypeScript: component, router, forms, HTTP, SSR, testing, CLI.
> - Bộ tài liệu này áp dụng cho **Angular 22** (22.3.4 ngày 2026-12-22).
> - Mặc định hiện nay: **standalone**, **signals**, **zoneless** (từ v21), **OnPush** (từ v22), control flow `@if/@for`, `HttpClient` có sẵn (từ v21), test bằng **Vitest**.
> - `NgModule`, `*ngIf`, Zone.js, `@Input()` là lối cũ: xem [Migration](./17-migration.md).

## Mục lục

- [1. Angular giải quyết gì](#1-angular-giải-quyết-gì)
- [2. Phiên bản và hỗ trợ](#2-phiên-bản-và-hỗ-trợ)
- [3. Cài đặt](#3-cài-đặt)
- [4. Cấu trúc dự án và đặt tên](#4-cấu-trúc-dự-án-và-đặt-tên)
- [5. Ứng dụng khởi động thế nào](#5-ứng-dụng-khởi-động-thế-nào)
- [6. Component đầu tiên](#6-component-đầu-tiên)
- [7. Điểm mới đáng chú ý của v22](#7-điểm-mới-đáng-chú-ý-của-v22)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Angular giải quyết gì

Angular xây **SPA** và ứng dụng render phía server theo kiến trúc **component**. Khác với thư viện chỉ lo view, Angular đi kèm sẵn những phần thường phải tự ghép.

| Mảng | Gói |
|---|---|
| Component, template, DI, signals | `@angular/core` |
| Pipe, directive dùng chung | `@angular/common` |
| HTTP | `@angular/common/http` |
| Định tuyến | `@angular/router` |
| Form | `@angular/forms`, `@angular/forms/signals` |
| SSR | `@angular/ssr`, `@angular/platform-server` |
| UI | `@angular/material`, `@angular/cdk`, `@angular/aria` |

```mermaid
flowchart TD
    A["bootstrapApplication"] --> B["Root component"]
    B --> C["router-outlet"]
    C --> D["Page component"]
    D --> E["Child component"]
    F["Service qua DI"] -.-> D
    F -.-> E
    D -- "input" --> E
    E -- "output" --> D
```

**Template** được compiler biên dịch trước (AOT, mặc định) thành lệnh JavaScript thao tác DOM. Không có virtual DOM: compiler biết phần nào là động nên chỉ cập nhật phần đó.

## 2. Phiên bản và hỗ trợ

Từ v22, Angular phát hành major khoảng **12 tháng một lần** (trước đó 6 tháng), kèm 4–6 minor. Mỗi major được hỗ trợ khoảng 24 tháng: 12 tháng active, 12 tháng LTS.

| Phiên bản | Phát hành | Trạng thái (2026-12-22) |
|---|---|---|
| 22 | 2026-06-03 | Active (đến khoảng 2027-06), LTS đến 2028-06 |
| 21 | 2025-11-19 | LTS đến 2027-06 |
| 20 trở về trước | | Hết hỗ trợ |

Yêu cầu của 22.x:

| Công cụ | Phiên bản |
|---|---|
| Node.js | `^22.22.3 \|\| ^24.15.0 \|\| ^26.0.0` |
| TypeScript | `>=6.0.0 <6.1.0` (TypeScript 7 **chưa** được hỗ trợ) |
| RxJS | `^6.5.3 \|\| ^7.4.0` |

## 3. Cài đặt

```bash
npm install -g @angular/cli
ng new my-app          # hỏi về stylesheet, SSR...
cd my-app
ng serve --open        # http://localhost:4200
```

| Lệnh | Việc |
|---|---|
| `ng generate component user-profile` (`ng g c`) | tạo component |
| `ng g s user-store` | tạo service |
| `ng build` | build production vào `dist/` |
| `ng test` | chạy unit test (Vitest) |
| `ng add @angular/ssr` | thêm SSR |
| `ng update @angular/core @angular/cli` | nâng cấp kèm migration |

Builder mặc định dùng esbuild và Vite. Webpack và `@angular-devkit/build-angular` đã bị deprecated ở v22.

## 4. Cấu trúc dự án và đặt tên

```text
my-app/
├── angular.json
├── src/
│   ├── main.ts              # điểm vào
│   ├── index.html
│   ├── styles.css
│   └── app/
│       ├── app.ts           # root component
│       ├── app.config.ts    # providers toàn ứng dụng
│       ├── app.routes.ts
│       └── users/           # tổ chức theo tính năng
│           ├── user-list.ts
│           ├── user-list.html
│           ├── user-list.css
│           ├── user-list.spec.ts
│           └── user-store.ts
```

Style guide hiện tại (từ v20):

- Tên file kebab-case, khớp class chính: `user-profile.ts` chứa `UserProfile`. CLI không còn thêm hậu tố `.component`, `.service` theo mặc định. Dự án cũ dùng `user.component.ts` vẫn hợp lệ, quan trọng là nhất quán.
- Tổ chức theo **tính năng**, tránh thư mục gom theo loại (`components/`, `services/`) và tên chung chung (`utils.ts`).
- Ưu tiên `inject()` hơn constructor injection.
- `protected` cho thành viên chỉ template dùng, `readonly` cho thứ Angular khởi tạo (`input`, `model`, `output`, query).
- `[class.x]`, `[style.x]` thay `NgClass`, `NgStyle`.

## 5. Ứng dụng khởi động thế nào

```ts
// main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
```

```ts
// app.config.ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])), // chỉ cần khi muốn cấu hình
  ],
};
```

Không có `AppModule`. Mỗi tính năng bật bằng một hàm `provide*`, phần không dùng bị tree-shake.

## 6. Component đầu tiên

Component gồm **class TypeScript** (logic), **template** (HTML mở rộng), **style** (mặc định bị giới hạn trong component) và **metadata** `@Component`.

```ts
import { Component, computed, signal } from '@angular/core';

@Component({
  selector: 'app-counter',
  template: `
    <button type="button" (click)="increment()">Bấm: {{ count() }}</button>
    @if (isEven()) { <p>Số chẵn</p> }
  `,
  styles: `button { font-weight: 600; }`,
})
export class Counter {
  protected readonly count = signal(0);
  protected readonly isEven = computed(() => this.count() % 2 === 0);

  protected increment() {
    this.count.update((c) => c + 1);
  }
}
```

`standalone: true` là mặc định (từ v19), không cần ghi. Component dùng thứ gì trong template thì khai trong `imports`:

```ts
@Component({
  selector: 'app-root',
  imports: [Counter],
  template: `<app-counter />`,
})
export class App {}
```

## 7. Điểm mới đáng chú ý của v22

| Thay đổi | Trạng thái |
|---|---|
| `OnPush` là mặc định, `Default` đổi tên thành `Eager` | mặc định mới |
| Signal Forms | stable |
| `resource`, `rxResource`, `httpResource` | stable |
| `@Service`, `injectAsync` | stable |
| Angular Aria | stable |
| `?.` trong template trả `undefined` (trước là `null`) | breaking |
| `paramsInheritanceStrategy` mặc định `'always'` | breaking |
| Yêu cầu TypeScript 6.0 | breaking |
| `withFetch()` deprecated (fetch đã là mặc định) | deprecated |
| `@boundary` (22.2) | developer preview |
| Route resources | developer preview |
| `debounced()` | experimental |

Bảng nhãn: **stable** dùng production được. **Developer preview** / **experimental** có thể đổi API giữa các bản.

## 8. Câu hỏi phỏng vấn

> [!question]- Angular khác React ở điểm cốt lõi nào?
> Angular là framework đầy đủ (router, forms, HTTP, DI, CLI chính chủ), template được compile sẵn, cập nhật chính xác nhờ signals. React là thư viện view, phần còn lại chọn ngoài.

> [!question]- Standalone component là gì, giải quyết gì?
> Component tự khai `imports` của mình, không cần NgModule. Bớt tầng gián tiếp, lazy load và tree-shake dễ hơn.

> [!question]- AOT và JIT?
> AOT biên dịch template lúc build: nhanh hơn khi chạy, lỗi template bắt sớm, không cần gửi compiler xuống browser. JIT biên dịch lúc chạy, hầu như chỉ còn dùng cho tình huống đặc biệt.

## Tham khảo

- [angular.dev](https://angular.dev)
- [Versioning and releases](https://angular.dev/reference/releases)
- [Version compatibility](https://angular.dev/reference/versions)
- [Style guide](https://angular.dev/style-guide)

---

Bài sau: [Template và control flow](./02-templates-and-control-flow.md)
