---
title: "Angular Router"
status: done
---

# Angular Router

> [!summary] Tóm tắt 30 giây
> - Router ánh xạ URL → cây component. Khai bằng mảng `Routes` và `provideRouter`.
> - Lazy load bằng `loadComponent` / `loadChildren`.
> - Guard và resolver là **hàm**. `withComponentInputBinding()` đưa param thành input.
> - v22: `paramsInheritanceStrategy` mặc định `'always'`.

## Mục lục

- [1. Cấu hình](#1-cấu-hình)
- [2. Điều hướng](#2-điều-hướng)
- [3. Đọc tham số](#3-đọc-tham-số)
- [4. Route con và lazy loading](#4-route-con-và-lazy-loading)
- [5. Guard](#5-guard)
- [6. Resolver](#6-resolver)
- [7. Route resources](#7-route-resources)
- [8. Tính năng khác](#8-tính-năng-khác)
- [9. Cách cũ](#9-cách-cũ)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cấu hình

```ts
import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', component: Home, title: 'Trang chủ' },
  { path: 'about', loadComponent: () => import('./about').then((m) => m.About) },
  { path: 'users/:id', component: UserDetail },
  { path: 'old', redirectTo: 'about', pathMatch: 'full' },
  { path: '**', component: NotFound },   // luôn để cuối
];
```

Router lấy route **khớp đầu tiên**: cụ thể trước, wildcard cuối.

```ts
providers: [provideRouter(routes, withComponentInputBinding())]
```

```ts
@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-root',
  template: `
    <nav>
      <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Home</a>
      <a [routerLink]="['/users', 7]" [queryParams]="{ tab: 'orders' }">User 7</a>
    </nav>
    <router-outlet />
  `,
})
export class App {}
```

Dùng `routerLink`, không dùng `href` thường (sẽ tải lại cả trang).

## 2. Điều hướng

```ts
private readonly router = inject(Router);

this.router.navigate(['/users', id], { queryParams: { tab: 'profile' }, replaceUrl: true });
this.router.navigateByUrl('/login');
```

Cả hai trả `Promise<boolean>`: `false` khi bị guard chặn.

```mermaid
flowchart TD
    A["URL đổi"] --> B["Nhận diện route, canMatch"]
    B --> C["canDeactivate, canActivateChild, canActivate"]
    C --> D["resolve"]
    D --> E["Kích hoạt component vào router-outlet"]
```

## 3. Đọc tham số

Với `withComponentInputBinding()`, path param, query param, `data` và kết quả resolver thành input trùng tên:

```ts
export class UserDetail {
  readonly id = input.required<string>();   // /users/:id
  readonly tab = input<string>();           // ?tab=
  readonly user = httpResource<User>(() => `/api/users/${this.id()}`);
}
```

Cách dùng `ActivatedRoute`:

```ts
private readonly route = inject(ActivatedRoute);
readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id'))));
```

> [!warning] snapshot
> Điều hướng `/users/1` → `/users/2` **tái sử dụng** component. `route.snapshot.paramMap` đọc một lần sẽ giữ giá trị cũ.

Từ v22, route con nhận param của cha theo mặc định (`paramsInheritanceStrategy: 'always'`).

## 4. Route con và lazy loading

```ts
{
  path: 'admin',
  component: AdminLayout,        // có <router-outlet /> riêng
  providers: [AdminApi],         // injector riêng cho nhánh
  children: [
    { path: '', component: Dashboard },
    { path: 'users', component: AdminUsers },
  ],
},
{ path: 'shop', loadChildren: () => import('./shop/shop.routes').then((m) => m.SHOP_ROUTES) },
```

File có `export default` thì viết gọn `loadComponent: () => import('./about')`.

Preload chunk lười trong nền: `provideRouter(routes, withPreloading(PreloadAllModules))`.

## 5. Guard

| Guard | Câu hỏi |
|---|---|
| `canActivate` | được vào không? |
| `canActivateChild` | được vào route con không? |
| `canDeactivate` | được rời không? |
| `canMatch` | route này có được xét không? (`false` thì thử route sau) |

```ts
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  return auth.isLoggedIn()
    ? true
    : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const unsavedGuard: CanDeactivateFn<EditPage> = (component) =>
  !component.dirty() || confirm('Bỏ thay đổi?');

export const routes: Routes = [
  { path: 'admin', component: Admin, canActivate: [authGuard] },
  { path: 'edit', component: EditPage, canDeactivate: [unsavedGuard] },
  { path: 'beta', component: Beta, canMatch: [() => inject(Flags).beta()] },
  { path: 'beta', component: ComingSoon },
];
```

- Trả `boolean`, `UrlTree`/`RedirectCommand`, hoặc `Promise`/`Observable` của chúng. Nên trả redirect thay vì `false` rồi tự `navigate`.
- Guard trong cùng mảng **chạy đồng thời**: đừng để cái này phụ thuộc kết quả cái kia.
- Observable complete không phát gì thì lỗi `EmptyError`.

> [!warning] Guard không phải bảo mật
> Code client sửa được. Server phải tự kiểm tra quyền.

## 6. Resolver

Lấy dữ liệu **trước** khi vào trang.

```ts
export const userResolver: ResolveFn<User | RedirectCommand> = (route) => {
  const router = inject(Router);
  return inject(UserApi)
    .get(route.paramMap.get('id')!)
    .pipe(catchError(() => of(new RedirectCommand(router.parseUrl('/users')))));
};

{ path: 'users/:id', component: UserDetail, resolve: { user: userResolver } }
```

```ts
export class UserDetail {
  readonly user = input.required<User>();
}
```

Resolver **chặn** điều hướng: nên có chỉ báo tiến trình (`router.currentNavigation()`), và nhớ rằng resolver cha chạy trước con (waterfall). Xử lý lỗi tập trung: `withNavigationErrorHandler`.

## 7. Route resources

> [!warning] Developer preview.

```ts
provideRouter(routes, withRouterResources(), withComponentInputBinding())

{
  path: 'user/:id',
  component: UserProfile,
  resources: (ctx) => ({
    user: resource({
      params: () => ctx.params()['id'],
      loader: ({ params: id, abortSignal }) =>
        fetch(`/api/users/${id}`, { signal: abortSignal }).then((r) => r.json()),
    }),
  }),
}
```

Mặc định chặn điều hướng và component nhận **giá trị**. Bọc `nonBlocking()` thì vào trang ngay và nhận `Resource<T>`. Resource của các route khớp được tải song song.

## 8. Tính năng khác

- `title` (string hoặc resolver) và `TitleStrategy` cho tiêu đề trang.
- View transitions: `withViewTransitions()` (stable từ 22.3).
- Scroll: `withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })`.
- `withHashLocation()` cho host không cấu hình được fallback. Với URL thường, server phải trả `index.html` cho mọi đường dẫn.
- Named outlet: `<router-outlet name="side" />`.
- Route error boundaries (22.3): tính năng mới, đọc tài liệu router trước khi dùng.

## 9. Cách cũ

```ts
@NgModule({ imports: [RouterModule.forRoot(routes)], exports: [RouterModule] })
export class AppRoutingModule {}
// RouterModule.forChild(childRoutes) trong feature module
// loadChildren: () => import('./x.module').then(m => m.XModule)
// class AuthGuard implements CanActivate
```

`RouterTestingModule` thay bằng `provideRouter` + `RouterTestingHarness`. `provideRoutes()` đã bị xóa ở v22.

## 10. Câu hỏi phỏng vấn

> [!question]- Lazy loading hoạt động thế nào?
> `import()` động tạo chunk riêng, tải khi route được khớp.

> [!question]- canActivate khác canMatch?
> `canMatch` quyết định route có tham gia khớp, cho phép cùng path dẫn tới component khác, và chặn cả việc tải chunk lazy.

> [!question]- Vì sao /users/1 sang /users/2 không tạo lại component?
> Cùng route config nên được tái sử dụng: phải phản ứng với param như một luồng hoặc input.

> [!question]- pathMatch 'full' dùng khi nào?
> Redirect từ `''`, nếu không mọi URL đều khớp tiền tố rỗng.

## Tham khảo

- [Routing](https://angular.dev/guide/routing)
- [Guards](https://angular.dev/guide/routing/route-guards)
- [Resolvers](https://angular.dev/guide/routing/data-resolvers)
- [Route resources](https://angular.dev/guide/routing/data-fetching-with-resources)

---

Bài trước: [Change detection](./08-change-detection.md) · Bài sau: [Signal Forms](./10-signal-forms.md)
