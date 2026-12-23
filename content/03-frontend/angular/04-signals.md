---
title: "Angular Signals: signal, computed, linkedSignal, effect"
status: done
---

# Angular Signals: signal, computed, linkedSignal, effect

> [!summary] Tóm tắt 30 giây
> - **Signal** là giá trị biết ai đang đọc nó, đổi thì báo đúng những nơi đó.
> - `signal` (ghi được), `computed` (suy ra, chỉ đọc), `linkedSignal` (suy ra **nhưng** ghi đè được), `effect` (side effect ra ngoài thế giới signal).
> - `signal`, `computed`, `linkedSignal`, `effect` stable từ v20. `debounced` experimental.

## Mục lục

- [1. Vì sao cần signals](#1-vì-sao-cần-signals)
- [2. signal](#2-signal)
- [3. computed](#3-computed)
- [4. Reactive context và untracked](#4-reactive-context-và-untracked)
- [5. linkedSignal](#5-linkedsignal)
- [6. effect](#6-effect)
- [7. afterRenderEffect](#7-afterrendereffect)
- [8. debounced](#8-debounced)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần signals

Với Zone.js, Angular chỉ biết "có gì đó vừa xảy ra" rồi kiểm tra cả cây. Signal cho Angular biết **chính xác** template nào đọc dữ liệu nào, nên zoneless và OnPush hoạt động tự nhiên.

```mermaid
flowchart LR
    Q["quantity signal"] --> T["total computed"]
    P["price signal"] --> T
    T --> V["template"]
    T --> E["effect"]
```

Mô hình **push/pull**: khi nguồn đổi, thông báo "dirty" được đẩy xuống ngay. Giá trị chỉ được **tính lại khi có người đọc**.

## 2. signal

```ts
import { signal } from '@angular/core';

const count = signal(0);
count();                      // đọc: 0
count.set(5);                 // thay giá trị
count.update((v) => v + 1);   // tính từ giá trị cũ
const readonlyCount = count.asReadonly(); // không có set/update
```

So sánh mặc định là `Object.is`. Mutate mảng/object rồi `set` lại cùng tham chiếu thì **không ai được báo**.

```ts
const todos = signal<string[]>([]);
todos().push('a');                       // ❌ không báo
todos.update((list) => [...list, 'a']);  // ✅

const user = signal({ id: 1, name: 'An' }, { equal: (a, b) => a.id === b.id });
```

`asReadonly` không ngăn mutate sâu vào object bên trong.

## 3. computed

```ts
import { computed, signal } from '@angular/core';

const showAll = signal(false);
const items = signal([1, 2, 3, 4]);
const visible = computed(() => (showAll() ? items() : items().slice(0, 2)));
```

- **Lazy**: không ai đọc thì không tính.
- **Memoized**: dependency chưa đổi thì trả giá trị cache.
- **Dependency động**: chỉ theo dõi những signal thực sự được đọc ở lần tính gần nhất.
- Hàm phải thuần: không ghi signal, không gọi HTTP.

## 4. Reactive context và untracked

Signal được đọc trong `computed`, `effect`, `linkedSignal`, `params` của resource và template thì thành dependency.

> [!warning] Ranh giới async
> Chỉ phần **đồng bộ** được theo dõi. Đọc signal sau `await` không tạo dependency.

```ts
effect(async () => {
  const id = userId();          // ✅ được theo dõi
  const data = await load(id);
  console.log(data, theme());   // ❌ theme không được theo dõi
});
```

`untracked` đọc mà không tạo dependency:

```ts
effect(() => {
  const user = currentUser();               // đổi user thì log
  console.log(user, untracked(counter));    // counter đổi thì không
});
```

## 5. linkedSignal

Bài toán: chọn một phương thức giao hàng từ danh sách, danh sách đổi thì reset, nhưng người dùng vẫn đổi lựa chọn được.

```ts
import { linkedSignal, signal } from '@angular/core';

interface Option { id: number; name: string }

const options = signal<Option[]>([{ id: 1, name: 'Bộ' }, { id: 2, name: 'Bay' }]);

// Dạng ngắn
const selectedShort = linkedSignal(() => options()[0]);

// Dạng đầy đủ: giữ lựa chọn cũ nếu vẫn còn trong danh sách mới
const selected = linkedSignal<Option[], Option>({
  source: options,
  computation: (list, previous) =>
    list.find((o) => o.id === previous?.value.id) ?? list[0],
});

selected.set(options()[1]); // ghi được
```

Khi dùng `previous`, phải khai generic rõ. Tùy chọn `equal` quyết định khi nào coi là đổi. Tùy chọn `set(value, rawSet)` cho phép ghi ngược về nguồn:

```ts
const celsius = signal(0);
const fahrenheit = linkedSignal(() => (celsius() * 9) / 5 + 32, {
  set: (f) => celsius.set(((f - 32) * 5) / 9),
});
```

> [!note]
> Tùy chọn `set` có trong tài liệu API hiện tại (22.x) nhưng tài liệu không ghi nó xuất hiện từ minor nào: kiểm tra bản bạn đang dùng.

## 6. effect

Dùng để **đồng bộ ra ngoài** hệ signal: log, `localStorage`, thư viện chart, analytics.

```ts
export class ThemeSwitcher {
  readonly theme = signal<'light' | 'dark'>('light');

  constructor() {
    effect((onCleanup) => {
      const value = this.theme();
      const timer = setTimeout(() => localStorage.setItem('theme', value), 300);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
```

- Chạy ít nhất một lần, **bất đồng bộ** trong quá trình change detection. Nhiều lần `set` liên tiếp chỉ chạy một lần với giá trị cuối.
- View effect (trong component) chạy trước khi component được check. Root effect (trong service) chạy trước mọi component.
- Cần injection context, hoặc truyền `{ injector }`.
- Tự hủy theo component. `effect()` trả `EffectRef` để `destroy()` thủ công.
- `localStorage` không có trên server: xem [SSR](./13-ssr-and-hydration.md).

**Đừng dùng effect để lan truyền state**:

```ts
// ❌ thêm một vòng cập nhật, dễ lặp vô tận và ExpressionChanged
effect(() => this.fullName.set(`${this.first()} ${this.last()}`));
// ✅
readonly fullName = computed(() => `${this.first()} ${this.last()}`);
```

| Nhu cầu | Công cụ |
|---|---|
| Suy ra giá trị | `computed` |
| Suy ra nhưng ghi đè được | `linkedSignal` |
| Dữ liệu async theo signal | [`resource`](./05-resources.md) |
| Đẩy ra hệ ngoài | `effect` |
| Đọc/ghi DOM sau render | `afterRenderEffect` |

## 7. afterRenderEffect

Giống `effect` nhưng chạy **sau khi DOM đã cập nhật**, chỉ trên client.

```ts
afterRenderEffect({
  earlyRead: () => this.box().nativeElement.offsetHeight,
  write: (height) => {
    // height là signal chứa kết quả phase trước
    this.side().nativeElement.style.height = `${height()}px`;
  },
});
```

Phase: `earlyRead`, `write`, `mixedReadWrite`, `read`. Cân nhắc `ResizeObserver`, `IntersectionObserver` trước.

## 8. debounced

> [!warning] Experimental.

```ts
import { debounced, resource, signal } from '@angular/core';

export class Weather {
  readonly city = signal('');
  private readonly debouncedCity = debounced(this.city, 250); // trả về Resource

  readonly weather = resource({
    params: () => this.debouncedCity.value(),
    loader: ({ params }) => fetchWeather(params),
  });
}
```

Cho production ổn định: dùng RxJS (`toObservable` + `debounceTime`) hoặc `debounce()` của Signal Forms.

## 9. Lỗi thường gặp

❌ `if (count > 0)` thay vì `count() > 0`.

❌ Ghi signal trong `computed`: ném lỗi.

❌ Tạo `computed`/`effect` trong method được gọi nhiều lần: sinh ra liên tục. ✅ Khai ở field hoặc constructor.

❌ Kỳ vọng effect chạy ngay dòng sau `set`. ✅ Nó chạy sau, trong test dùng `TestBed.tick()` hoặc `await fixture.whenStable()`.

## 10. Câu hỏi phỏng vấn

> [!question]- Signal khác BehaviorSubject?
> Đọc đồng bộ không cần subscribe, tự theo dõi dependency, không cần hủy, không có khái niệm error/complete hay operator thời gian.

> [!question]- computed khác effect?
> `computed` trả giá trị, lazy, thuần. `effect` chạy side effect, được lên lịch.

> [!question]- Khi nào linkedSignal?
> State suy từ nguồn nhưng người dùng được sửa tạm, và reset khi nguồn đổi.

> [!question]- Glitch-free nghĩa là gì?
> Không ai thấy trạng thái trung gian không nhất quán: `computed` chỉ tính khi được đọc, sau khi mọi nguồn đã đổi.

## Tham khảo

- [Signals](https://angular.dev/guide/signals)
- [linkedSignal](https://angular.dev/guide/signals/linked-signal)
- [effect](https://angular.dev/guide/signals/effect)
- [debounced](https://angular.dev/guide/signals/debounced)

---

Bài trước: [Component](./03-components.md) · Bài sau: [Resource](./05-resources.md)
