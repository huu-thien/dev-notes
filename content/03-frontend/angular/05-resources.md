---
title: "Angular: resource, rxResource và httpResource"
status: done
---

# Angular: resource, rxResource và httpResource

> [!summary] Tóm tắt 30 giây
> - Resource là **dữ liệu bất đồng bộ đọc bằng signal**: `value()`, `status()`, `error()`, `isLoading()`.
> - `params` đổi thì load lại và **hủy** lần load cũ.
> - `resource` (Promise), `rxResource` (Observable), `httpResource` (qua `HttpClient`). Stable ở v22.
> - Chỉ dùng để **đọc**. Ghi dữ liệu dùng `HttpClient`.

## Mục lục

- [1. Vấn đề cần giải](#1-vấn-đề-cần-giải)
- [2. resource](#2-resource)
- [3. Status](#3-status)
- [4. Sửa giá trị cục bộ và reload](#4-sửa-giá-trị-cục-bộ-và-reload)
- [5. stream](#5-stream)
- [6. rxResource](#6-rxresource)
- [7. httpResource](#7-httpresource)
- [8. Phụ thuộc giữa các resource](#8-phụ-thuộc-giữa-các-resource)
- [9. SSR](#9-ssr)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Vấn đề cần giải

Tự viết "loading, error, data, hủy request cũ" bằng `subscribe` rất dễ sai (race condition, quên hủy). Resource đóng gói đúng những việc đó.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> loading: params có giá trị
    loading --> resolved: thành công
    loading --> error: thất bại
    resolved --> reloading: reload
    reloading --> resolved
    resolved --> loading: params đổi
    resolved --> local: set hoặc update
    error --> loading: params đổi
```

## 2. resource

```ts
import { Component, input, resource } from '@angular/core';

@Component({
  selector: 'app-user',
  template: `
    @if (user.hasValue()) {
      <h2>{{ user.value().name }}</h2>
    } @else if (user.error()) {
      <p>Không tải được</p>
      <button type="button" (click)="user.reload()">Thử lại</button>
    } @else if (user.isLoading()) {
      <p>Đang tải…</p>
    }
  `,
})
export class UserView {
  readonly userId = input.required<string>();

  readonly user = resource({
    params: () => ({ id: this.userId() }),
    loader: async ({ params, abortSignal }) => {
      const res = await fetch(`/api/users/${params.id}`, { signal: abortSignal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { name: string };
    },
  });
}
```

- `params` là reactive. Trả `undefined` thì loader không chạy, status `idle`.
- `loader` **không** reactive: signal đọc trong đó không kích hoạt tải lại. Mọi thứ ảnh hưởng request phải nằm trong `params`.
- Luôn truyền `abortSignal`.
- `defaultValue` để `value()` không bao giờ `undefined`.

## 3. Status

| `status()` | Nghĩa | `value()` |
|---|---|---|
| `idle` | chưa có request | `undefined` (hoặc default) |
| `loading` | đang tải vì `params` đổi | `undefined` (hoặc default) |
| `reloading` | đang tải vì `reload()` | giữ giá trị cũ |
| `resolved` | xong | kết quả |
| `error` | lỗi | **đọc sẽ ném** |
| `local` | bạn đã `set`/`update` | giá trị vừa đặt |

`hasValue()` vừa là type guard vừa tránh ném khi lỗi. Còn có `snapshot()` mô tả trạng thái trong một object.

## 4. Sửa giá trị cục bộ và reload

```ts
this.todos.update((list = []) => [...list, newTodo]); // optimistic, status = 'local'
this.http.post('/api/todos', newTodo).subscribe({
  next: () => this.todos.reload(),
  error: () => this.todos.reload(), // lấy lại dữ liệu thật
});
```

## 5. stream

Cho nguồn phát nhiều giá trị (WebSocket, SSE): dùng `stream` thay `loader`, trả về (Promise của) một signal chứa `{ value }` hoặc `{ error }`.

```ts
readonly price = resource({
  params: () => this.symbol(),
  stream: async ({ params, abortSignal }) => {
    const out = signal<{ value: number } | { error: Error }>({ value: 0 });
    const source = new EventSource(`/prices/${params}`);
    source.onmessage = (e) => out.set({ value: Number(e.data) });
    source.onerror = () => out.set({ error: new Error('mất kết nối') });
    abortSignal.addEventListener('abort', () => source.close());
    return out;
  },
});
```

## 6. rxResource

```ts
import { rxResource } from '@angular/core/rxjs-interop';

readonly results = rxResource({
  params: () => this.query(),
  stream: ({ params }) => this.api.search(params), // Observable
  defaultValue: [],
});
```

Observable phải phát giá trị hoặc lỗi trước khi complete, nếu không sẽ có lỗi NG0991.

## 7. httpResource

```ts
import { httpResource } from '@angular/common/http';

readonly id = input.required<string>();
readonly user = httpResource<User>(() => `/api/users/${this.id()}`);

readonly list = httpResource<User[]>(
  () => ({ url: '/api/users', params: { page: this.page(), q: this.q() } }),
  { defaultValue: [] },
);
```

- Đi qua `HttpClient` nên **interceptor** áp dụng được.
- Gửi **ngay** (eager), request mới hủy request đang chờ.
- Biến thể: `httpResource.text`, `.blob`, `.arrayBuffer`.
- Kiểm dữ liệu lúc chạy bằng `parse` (Zod, Valibot):

```ts
const User = z.object({ id: z.number(), name: z.string() });
readonly user = httpResource(() => `/api/users/${this.id()}`, { parse: User.parse });
```

Kiểu generic `httpResource<User>` chỉ là lời hứa với TypeScript, không kiểm tra gì lúc chạy.

## 8. Phụ thuộc giữa các resource

`chain` lan truyền trạng thái của resource phía trên:

```ts
readonly user = resource({ params: () => this.userId(), loader: ({ params }) => getUser(params) });

readonly company = resource({
  params: ({ chain }) => chain(this.user)?.companyId,
  loader: ({ params }) => getCompany(params),
});
```

| Upstream | Downstream |
|---|---|
| `idle` | `idle` |
| `loading`, `reloading` | `loading`, loader chưa chạy |
| `error` | `error` |
| `resolved`, `local` | chạy với giá trị đó |

Đọc `this.user.value()` trực tiếp trong `params` sẽ che mất trạng thái loading và error. Truyền thẳng giá trị làm params: `{ companyId: undefined }` vẫn là "có giá trị" nên loader sẽ chạy.

`resourceFromSnapshots` (experimental) dựng resource mới từ snapshot, ví dụ để giữ dữ liệu cũ khi đang tải.

## 9. SSR

Mặc định loader chạy trên server rồi chạy lại khi hydrate. Đặt `id` (duy nhất, giống nhau hai phía) để lưu kết quả vào `TransferState` và client bắt đầu ở `resolved`. Không đặt cho dữ liệu riêng của người dùng trên HTML có thể bị cache chung. `httpResource` hưởng [HTTP transfer cache](./13-ssr-and-hydration.md).

## 10. Lỗi thường gặp

❌ Dùng `resource` để POST: đổi `params` sẽ abort giữa chừng. ✅ `HttpClient`.

❌ Đọc `value()` không kiểm tra khi có thể lỗi. ✅ `hasValue()`.

❌ Đọc signal trong `loader` rồi chờ nó tự tải lại. ✅ Đưa vào `params`.

❌ Gọi `resource()` ngoài injection context mà không truyền `injector`.

## 11. Câu hỏi phỏng vấn

> [!question]- resource khác gọi HTTP trong effect?
> Có trạng thái sẵn, hủy request cũ, chống race, hỗ trợ SSR. Effect phải tự làm tất cả.

> [!question]- httpResource khác HttpClient?
> `httpResource` khai báo, eager, reactive, để đọc. `HttpClient` trả Observable lazy, dùng cho ghi và pipeline phức tạp.

> [!question]- reloading khác loading?
> `reloading` giữ giá trị cũ để UI không nhấp nháy.

## Tham khảo

- [resource](https://angular.dev/guide/signals/resource)
- [httpResource](https://angular.dev/guide/http/http-resource)
- [rxResource](https://angular.dev/ecosystem/rxjs-interop)

---

Bài trước: [Signals](./04-signals.md) · Bài sau: [Dependency Injection](./06-dependency-injection.md)
