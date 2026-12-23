---
title: "Angular: HttpClient, interceptor và RxJS interop"
status: done
---

# Angular: HttpClient, interceptor và RxJS interop

> [!summary] Tóm tắt 30 giây
> - `HttpClient` inject được ngay từ v21, dùng `fetch` mặc định. `provideHttpClient(...)` chỉ để cấu hình.
> - Trả về Observable **lazy**: không subscribe thì không gửi.
> - Interceptor là **hàm**. Cầu nối RxJS ↔ signals: `@angular/core/rxjs-interop`.

## Mục lục

- [1. Gọi API](#1-gọi-api)
- [2. Cấu hình](#2-cấu-hình)
- [3. Xử lý lỗi](#3-xử-lý-lỗi)
- [4. Interceptor](#4-interceptor)
- [5. Upload và progress](#5-upload-và-progress)
- [6. RxJS interop](#6-rxjs-interop)
- [7. Cách cũ](#7-cách-cũ)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Gọi API

```ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';

export interface User { id: number; name: string }

@Service()
export class UserApi {
  private readonly http = inject(HttpClient);

  list(page: number) {
    return this.http.get<User[]>('/api/users', { params: new HttpParams().set('page', page) });
  }
  create(body: Omit<User, 'id'>) { return this.http.post<User>('/api/users', body); }
  update(u: User) { return this.http.put<User>(`/api/users/${u.id}`, u); }
  remove(id: number) { return this.http.delete<void>(`/api/users/${id}`); }
}
```

- `get<User[]>` chỉ là khẳng định kiểu, không validate.
- `HttpParams`, `HttpHeaders` **bất biến**: `set` trả object mới.
- `observe: 'response'` để lấy status và header.
- v22.3 thêm `HttpClient.query()` cho method HTTP QUERY.

Đọc dữ liệu cho view thì [`httpResource`](./05-resources.md). Ghi thì:

```ts
save() {
  this.api.create(this.draft()).subscribe({
    next: () => this.users.reload(),
    error: (e: HttpErrorResponse) => this.message.set(e.message),
  });
}
```

## 2. Cấu hình

```ts
provideHttpClient(
  withInterceptors([authInterceptor, errorInterceptor]),
  withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
)
```

- `withFetch()` **deprecated** ở v22: fetch đã là mặc định, xóa được.
- `withXhr()` để quay lại XMLHttpRequest, cần khi muốn **upload progress**. XHR phía server đã deprecated.

## 3. Xử lý lỗi

`HttpErrorResponse.status === 0` là lỗi mạng/CORS/abort, không phải phản hồi của server.

```ts
return this.http.get<User>(url).pipe(
  retry({ count: 2, delay: (e: HttpErrorResponse, n) =>
    e.status === 0 || e.status >= 500 ? timer(n * 500) : throwError(() => e) }),
  catchError((e: HttpErrorResponse) =>
    e.status === 404 ? of(null) : throwError(() => e)),
);
```

## 4. Interceptor

```mermaid
sequenceDiagram
    participant C as Component
    participant A as authInterceptor
    participant E as errorInterceptor
    participant S as Server
    C->>A: request
    A->>E: request đã gắn token
    E->>S: request
    S-->>E: response
    E-->>A: response
    A-->>C: response
```

```ts
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_AUTH)) return next(req);
  const token = inject(AuthStore).token();
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
};

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  return next(req).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === 401) router.navigateByUrl('/login');
      return throwError(() => e);
    }),
  );
};

http.get('/public', { context: new HttpContext().set(SKIP_AUTH, true) });
```

- Request đi theo thứ tự trong mảng, response đi ngược lại.
- `HttpRequest` bất biến: dùng `clone`.
- Chỉ gắn token cho **origin của mình**, đừng gửi sang bên thứ ba.

Refresh token một lần cho nhiều request: xem [Pattern RxJS](../rxjs/08-angular-patterns.md).

## 5. Upload và progress

```ts
// cần provideHttpClient(withXhr()) cho upload progress
this.http.post('/api/files', formData, { reportUploadProgress: true, observe: 'events' })
  .subscribe((event) => {
    if (event.type === HttpEventType.UploadProgress && event.total) {
      this.percent.set(Math.round((100 * event.loaded) / event.total));
    }
  });
```

`reportProgress` đã deprecated ở `HttpClient`, thay bằng `reportUploadProgress` và `reportDownloadProgress`. (`httpResource` vẫn dùng `reportProgress`, chỉ cho download.)

## 6. RxJS interop

| Hàm | Chiều |
|---|---|
| `toSignal(obs$)` | Observable → Signal |
| `toObservable(sig)` | Signal → Observable |
| `rxResource` | Observable theo params |
| `takeUntilDestroyed` | hủy theo vòng đời |
| `outputFromObservable`, `outputToObservable` | output ↔ Observable |
| `pendingUntilEvent` | giữ SSR chờ Observable |

```ts
readonly now = toSignal(interval(1000), { initialValue: 0 });
readonly user = toSignal(this.auth.user$, { requireSync: true }); // BehaviorSubject

readonly query = signal('');
readonly results = toSignal(
  toObservable(this.query).pipe(debounceTime(300), switchMap((q) => this.api.search(q))),
  { initialValue: [] },
);
```

Lưu ý của `toSignal`:

- Subscribe ngay, kể cả khi chưa ai đọc.
- Lỗi của Observable được ném khi **đọc** signal: `catchError` trước.
- Sau complete giữ giá trị cuối.
- Gọi một lần rồi tái sử dụng, không gọi trong method/template.

## 7. Cách cũ

```ts
// v4.3–v17
@NgModule({ imports: [HttpClientModule] })          // deprecated từ v18
export class AppModule {}

@Injectable()
export class LoggingInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<unknown>, next: HttpHandler) { return next.handle(req); }
}
providers: [
  provideHttpClient(withInterceptorsFromDi()),
  { provide: HTTP_INTERCEPTORS, useClass: LoggingInterceptor, multi: true },
]
```

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao HttpClient trả Observable?
> Hủy được, ghép operator, retry, nhận nhiều event (progress).

> [!question]- Interceptor dùng làm gì?
> Token, log, lỗi chung, cache, loading.

> [!question]- Gọi subscribe hai lần thì sao?
> Hai request. Dùng `shareReplay` nếu muốn một.

> [!question]- Có cần unsubscribe HttpClient?
> Tự complete, nhưng nên hủy khi component mất để abort và tránh callback chạy muộn.

## Tham khảo

- [HttpClient setup](https://angular.dev/guide/http/setup)
- [Interceptors](https://angular.dev/guide/http/interceptors)
- [RxJS interop](https://angular.dev/ecosystem/rxjs-interop)

---

Bài trước: [Reactive forms](./11-reactive-and-template-driven-forms.md) · Bài sau: [SSR và hydration](./13-ssr-and-hydration.md)
