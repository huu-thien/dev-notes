---
title: "Angular: Quản lý state"
status: done
---

# Angular: Quản lý state

> [!summary] Tóm tắt 30 giây
> - Bắt đầu từ nhỏ nhất: signal trong component → service với signal → NgRx SignalStore / NgRx Store.
> - Phân loại: state UI cục bộ, state dùng chung, **server state** (dùng resource), state trên URL, state form.

## Mục lục

- [1. Loại state](#1-loại-state)
- [2. Cục bộ](#2-cục-bộ)
- [3. Service store](#3-service-store)
- [4. NgRx SignalStore](#4-ngrx-signalstore)
- [5. NgRx Store](#5-ngrx-store)
- [6. Chọn gì](#6-chọn-gì)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Loại state

| Loại | Ví dụ | Nơi để |
|---|---|---|
| UI cục bộ | mở/đóng dropdown | `signal` trong component |
| Dùng chung theo tính năng | wizard nhiều bước | service khai ở route/component |
| Toàn cục | user, giỏ hàng | service root hoặc store |
| Server | danh sách sản phẩm | `httpResource` |
| URL | trang, bộ lọc | query params |
| Form | dữ liệu đang nhập | form model |

URL là state bị quên nhiều nhất: bộ lọc nằm trên URL thì refresh và chia sẻ link được.

## 2. Cục bộ

```ts
readonly expanded = signal(false);
readonly selectedId = linkedSignal(() => this.items()[0]?.id);
```

## 3. Service store

```ts
export interface CartItem { id: number; name: string; price: number; qty: number }

@Service()
export class CartStore {
  private readonly _items = signal<CartItem[]>([]);
  readonly items = this._items.asReadonly();
  readonly total = computed(() => this._items().reduce((s, i) => s + i.price * i.qty, 0));

  add(item: Omit<CartItem, 'qty'>) {
    this._items.update((list) =>
      list.some((i) => i.id === item.id)
        ? list.map((i) => (i.id === item.id ? { ...i, qty: i.qty + 1 } : i))
        : [...list, { ...item, qty: 1 }]);
  }
  remove(id: number) { this._items.update((l) => l.filter((i) => i.id !== id)); }
}
```

Quy tắc: state ghi là private, lộ bản readonly, cập nhật bất biến, chỉ sửa qua method. Cách cũ dùng `BehaviorSubject`: xem [Pattern RxJS](../rxjs/08-angular-patterns.md).

Persist ra storage bằng `effect` (lưu ý SSR).

## 4. NgRx SignalStore

`@ngrx/signals` (22.x đi cùng Angular 22).

```ts
import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, switchMap, tap, catchError, EMPTY } from 'rxjs';

export const UserStore = signalStore(
  { providedIn: 'root' },
  withState({ users: [] as User[], loading: false }),
  withComputed(({ users }) => ({ count: computed(() => users().length) })),
  withMethods((store, api = inject(UserApi)) => ({
    load: rxMethod<number>(
      pipe(
        tap(() => patchState(store, { loading: true })),
        switchMap((page) =>
          api.list(page).pipe(
            tap((users) => patchState(store, { users, loading: false })),
            catchError(() => { patchState(store, { loading: false }); return EMPTY; }),
          )),
      )),
  })),
);
```

```ts
readonly store = inject(UserStore);
// this.store.load(1);  template: {{ store.count() }}
```

`withEntities` quản lý collection chuẩn hóa. `withHooks` cho init/destroy.

## 5. NgRx Store

Kiểu Redux: action → reducer → state → selector, side effect trong effects.

```mermaid
flowchart LR
    C["Component"] -- dispatch --> A["Action"]
    A --> R["Reducer"]
    R --> S["Store"]
    S -- selector --> C
    A --> E["Effects"]
    E -- "action mới" --> A
```

```ts
const load = createAction('[Users] Load');
const loaded = createAction('[Users] Loaded', props<{ users: User[] }>());

const reducer = createReducer(
  { users: [] as User[] },
  on(loaded, (state, { users }) => ({ ...state, users })),
);

export const loadUsers$ = createEffect(
  (actions = inject(Actions), api = inject(UserApi)) =>
    actions.pipe(ofType(load), switchMap(() => api.list(1).pipe(map((users) => loaded({ users }))))),
  { functional: true },
);
```

(Ví dụ lược bỏ xử lý lỗi: thực tế cần `catchError` trong inner.) Đọc: `store.selectSignal(selectUsers)`.

**Akita** từng phổ biến nhưng đã ngừng phát triển: dự án cũ nên lên kế hoạch chuyển.

## 6. Chọn gì

| Tình huống | Chọn |
|---|---|
| App nhỏ, vừa | service + signals |
| Cần cấu trúc thống nhất, entity, tái sử dụng feature | SignalStore |
| Team lớn, cần devtools theo action, luồng sự kiện phức tạp | NgRx Store |
| Chỉ là dữ liệu server | `httpResource`, chưa cần store |

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào cần thư viện state?
> Khi nhiều nơi sửa cùng state, luồng async phức tạp, cần truy vết. Không phải mặc định.

> [!question]- Vì sao cập nhật bất biến?
> So sánh theo tham chiếu, dễ truy vết, tránh sửa lén.

> [!question]- Selector/computed lợi gì?
> Suy ra và cache, không lưu dữ liệu trùng.

## Tham khảo

- [Signals](https://angular.dev/guide/signals)
- [NgRx](https://ngrx.io)

---

Bài trước: [SSR](./13-ssr-and-hydration.md) · Bài sau: [Testing](./15-testing.md)
