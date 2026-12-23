---
title: "RxJS: Pattern trong Angular"
status: done
---

# RxJS: Pattern trong Angular

> [!summary] Tóm tắt 30 giây
> Angular 22 dùng **signals cho state và template**, **RxJS cho sự kiện theo thời gian** (debounce, hủy, retry, WebSocket). Cầu nối là `@angular/core/rxjs-interop`. Angular 22 hỗ trợ RxJS `^6.5.3 || ^7.4.0`, chưa phải RxJS 9.
>
> Các đoạn code Angular trong bài **chưa được biên dịch** (repo không cài Angular).

## Mục lục

- [1. Signal hay RxJS](#1-signal-hay-rxjs)
- [2. toSignal và toObservable](#2-tosignal-và-toobservable)
- [3. Tìm kiếm có debounce](#3-tìm-kiếm-có-debounce)
- [4. takeUntilDestroyed](#4-takeuntildestroyed)
- [5. async pipe](#5-async-pipe)
- [6. State service](#6-state-service)
- [7. rxResource](#7-rxresource)
- [8. Cache và refresh token](#8-cache-và-refresh-token)
- [9. Polling và WebSocket](#9-polling-và-websocket)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Signal hay RxJS

| Nhu cầu | Chọn |
|---|---|
| Giữ giá trị hiện tại, suy ra giá trị khác | `signal`, `computed` |
| Tải dữ liệu theo tham số | `httpResource`, `resource`, `rxResource` |
| Debounce, throttle, hủy, retry, ghép nhiều sự kiện | RxJS |
| Lệnh ghi một lần (POST) | `HttpClient` (Observable) |

## 2. toSignal và toObservable

```ts
import { Component, inject, signal } from '@angular/core';
import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map, switchMap } from 'rxjs';

@Component({ selector: 'app-user', template: `{{ name() }}` })
export class UserPage {
  private route = inject(ActivatedRoute);
  private api = inject(UserApi);

  readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id')!)), {
    requireSync: true, // paramMap phát ngay khi subscribe
  });
  readonly name = toSignal(
    toObservable(this.id).pipe(switchMap((id) => this.api.name(id))),
    { initialValue: '' },
  );
}
```

- `toSignal` subscribe **ngay**, tự hủy theo injection context. Không có `initialValue` thì kiểu là `T | undefined`.
- Observable lỗi thì **đọc signal sẽ ném**.
- `toObservable` dựa trên effect: giá trị phát **bất đồng bộ**, nhiều lần `set` liên tiếp chỉ thấy giá trị cuối.

## 3. Tìm kiếm có debounce

```ts
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';

type State = { loading: boolean; items: string[]; error?: string };

@Component({
  selector: 'app-search',
  imports: [ReactiveFormsModule],
  template: `
    <input [formControl]="query" />
    @if (state().loading) { <p>Đang tìm…</p> }
    @if (state().error; as error) { <p>{{ error }}</p> }
    @for (item of state().items; track item) { <li>{{ item }}</li> }
  `,
})
export class Search {
  private api = inject(SearchApi);
  readonly query = new FormControl('', { nonNullable: true });

  readonly state = toSignal(
    this.query.valueChanges.pipe(
      debounceTime(300),
      map((q) => q.trim()),
      distinctUntilChanged(),
      filter((q) => q.length >= 2),
      switchMap((q) =>
        this.api.search(q).pipe(
          map((items): State => ({ loading: false, items })),
          catchError(() => of<State>({ loading: false, items: [], error: 'Không tải được' })),
          startWith<State>({ loading: true, items: [] }),
        ),
      ),
    ),
    { initialValue: { loading: false, items: [] } as State },
  );
}
```

## 4. takeUntilDestroyed

```ts
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';

@Component({ selector: 'app-clock', template: '' })
export class Clock {
  private destroyRef = inject(DestroyRef);

  constructor() {
    interval(1000).pipe(takeUntilDestroyed()).subscribe(); // trong injection context
  }

  start() {
    interval(1000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(); // ngoài context
  }
}
```

Cách cũ (trước Angular 16): `destroy$ = new Subject<void>()`, `takeUntil(this.destroy$)`, gọi `next()` trong `ngOnDestroy`. Vẫn chạy, chỉ dài hơn.

## 5. async pipe

```ts
@Component({
  selector: 'app-users',
  imports: [AsyncPipe],
  template: `
    @if (users$ | async; as users) {
      @for (u of users; track u.id) { <p>{{ u.name }}</p> }
    }
  `,
})
export class Users {
  readonly users$ = inject(UserApi).list();
}
```

`async` tự subscribe, tự hủy và gọi `markForCheck()` (quan trọng với OnPush và zoneless). Mỗi chỗ dùng `| async` là **một subscription**: với HTTP thì gọi nhiều request, hãy gom bằng `@if ... as` hoặc `shareReplay`.

## 6. State service

Cách cũ, còn rất phổ biến:

```ts
@Injectable({ providedIn: 'root' })
export class TodoStore {
  private readonly state$ = new BehaviorSubject<Todo[]>([]);
  readonly todos$ = this.state$.asObservable();
  readonly count$ = this.todos$.pipe(map((t) => t.length), distinctUntilChanged());

  add(todo: Todo) {
    this.state$.next([...this.state$.value, todo]); // luôn tạo mảng mới
  }
}
```

Cách hiện tại cho state đồng bộ:

```ts
@Service()
export class TodoStore {
  private readonly _todos = signal<Todo[]>([]);
  readonly todos = this._todos.asReadonly();
  readonly count = computed(() => this._todos().length);

  add(todo: Todo) {
    this._todos.update((list) => [...list, todo]);
  }
}
```

## 7. rxResource

```ts
import { rxResource } from '@angular/core/rxjs-interop';

export class ProductPage {
  private http = inject(HttpClient);
  readonly id = input.required<string>();

  readonly product = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) => this.http.get<Product>(`/api/products/${id}`),
  });
}
```

`id` đổi thì subscription cũ bị hủy (giống `switchMap`). Xem [Resource](../angular/05-resources.md).

## 8. Cache và refresh token

```ts
@Service()
export class ConfigService {
  private http = inject(HttpClient);
  readonly config$ = this.http.get<Config>('/api/config').pipe(
    shareReplay({ bufferSize: 1, refCount: false }),
  );
}
```

Interceptor refresh token, nhiều request 401 đồng thời chỉ refresh **một lần**:

```ts
@Service()
export class TokenRefresher {
  private auth = inject(AuthApi);
  private inFlight$?: Observable<string>;

  refresh(): Observable<string> {
    this.inFlight$ ??= this.auth.refresh().pipe(
      finalize(() => (this.inFlight$ = undefined)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.inFlight$;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  const refresher = inject(TokenRefresher);
  const withToken = (token: string) =>
    req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

  if (req.url.includes('/auth/')) return next(req);

  return next(withToken(auth.token())).pipe(
    catchError((error: HttpErrorResponse) =>
      error.status !== 401
        ? throwError(() => error)
        : refresher.refresh().pipe(switchMap((token) => next(withToken(token)))),
    ),
  );
};
```

## 9. Polling và WebSocket

```ts
// Poll mỗi 5s, không chồng request, dừng khi tab ẩn
const visible$ = fromEvent(document, 'visibilitychange').pipe(
  map(() => !document.hidden),
  startWith(!document.hidden),
);

const jobs$ = visible$.pipe(
  switchMap((visible) => (visible ? timer(0, 5000) : EMPTY)),
  exhaustMap(() => api.jobs().pipe(catchError(() => EMPTY))),
);
```

```ts
import { webSocket } from 'rxjs/webSocket';

const messages$ = webSocket<Message>('wss://example.com/ws').pipe(
  retry({ delay: (_, n) => timer(Math.min(30_000, 2 ** n * 500)) }),
  share({ resetOnRefCountZero: true }),
);
```

Đoạn này chỉ chạy trong browser: với SSR, đặt sau `afterNextRender` hoặc kiểm tra platform.

## 10. Câu hỏi phỏng vấn

> [!question]- Khi nào vẫn cần RxJS khi đã có signals?
> Khi thời gian và sự kiện là trọng tâm: debounce, hủy, retry, phối hợp nhiều nguồn, stream server.

> [!question]- async pipe làm gì?
> Subscribe, trả giá trị mới nhất, `markForCheck`, unsubscribe khi view bị hủy.

> [!question]- toSignal và async pipe?
> `toSignal` cho một subscription dùng nhiều nơi, dùng được trong `computed`. `async` subscribe theo từng chỗ trong template.

> [!question]- Vì sao không subscribe rồi gán vào field?
> Phải tự hủy, và ở OnPush/zoneless việc gán field thường không làm view cập nhật. Dùng signal hoặc `async`.

## Tham khảo

- [RxJS interop](https://angular.dev/ecosystem/rxjs-interop)
- [takeUntilDestroyed](https://angular.dev/ecosystem/rxjs-interop/take-until-destroyed)

---

Bài trước: [Scheduler và testing](./07-schedulers-and-testing.md) · Bài sau: [RxJS 9 và migration](./09-rxjs-9-and-migration.md)
