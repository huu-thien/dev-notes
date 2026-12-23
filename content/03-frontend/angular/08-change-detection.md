---
title: "Angular: Change detection, zoneless và OnPush"
status: done
---

# Angular: Change detection, zoneless và OnPush

> [!summary] Tóm tắt 30 giây
> - Change detection (CD) đồng bộ state ra DOM.
> - **Zoneless** mặc định từ v21: CD chạy khi Angular được **thông báo** (signal đổi, event trong template, `markForCheck`...), không vá API của browser.
> - **OnPush** mặc định từ v22. Chiến lược cũ `Default` đổi tên thành `Eager`.

## Mục lục

- [1. CD làm gì](#1-cd-làm-gì)
- [2. Zone.js: cách cũ](#2-zonejs-cách-cũ)
- [3. Zoneless](#3-zoneless)
- [4. OnPush và Eager](#4-onpush-và-eager)
- [5. ChangeDetectorRef](#5-changedetectorref)
- [6. PendingTasks](#6-pendingtasks)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. CD làm gì

Angular duyệt cây view từ trên xuống, so sánh giá trị binding với lần trước, khác thì ghi DOM. Dữ liệu chảy **một chiều**. Ở dev mode có lượt kiểm tra lại để phát hiện `NG0100`.

## 2. Zone.js: cách cũ

Zone.js vá `setTimeout`, promise, event listener… để biết "có thể state đã đổi" rồi chạy CD toàn cây. Đơn giản cho người viết, nhưng chạy thừa, tăng bundle, làm stack trace rối.

```ts
// Chỉ khi còn phụ thuộc Zone
providers: [provideZoneChangeDetection({ eventCoalescing: true })]
```

## 3. Zoneless

```mermaid
flowchart LR
    A["Signal được template đọc đổi"] --> S["Lên lịch CD"]
    B["Event listener trong template hoặc host"] --> S
    C["markForCheck hoặc async pipe"] --> S
    D["ComponentRef.setInput"] --> S
    E["Gắn view đã dirty"] --> S
```

Hai component, template của cả hai là `{{ value }}` hoặc `{{ value() }}`:

```ts
export class Broken {
  value = 'a';
  constructor() {
    setTimeout(() => (this.value = 'b'), 1000); // ❌ không ai được báo, màn hình vẫn 'a'
  }
}

export class Works {
  readonly value = signal('a');
  constructor() {
    setTimeout(() => this.value.set('b'), 1000); // ✅ signal báo, CD được lên lịch
  }
}
```

Bật/kiểm tra:

| Phiên bản | Việc cần làm |
|---|---|
| v21+ | mặc định, đảm bảo không có `provideZoneChangeDetection` |
| v20 | thêm `provideZonelessChangeDetection()` |

Bỏ Zone.js: xóa `zone.js`, `zone.js/testing` khỏi `polyfills` trong `angular.json` (cả build và test), rồi `npm uninstall zone.js`.

`NgZone.onStable`, `onMicrotaskEmpty`, `isStable` không còn ý nghĩa: thay bằng `afterNextRender` / `afterEveryRender`. `NgZone.run` và `runOutsideAngular` cứ để, nhất là trong thư viện còn phục vụ app dùng Zone.

Reactive forms: `setValue`, `patchValue`, `FormArray.push` **không** tự lên lịch CD. Nối `valueChanges` với `markForCheck()` hoặc đưa qua `toSignal`.

Debug: `provideCheckNoChangesConfig({ exhaustive: true, interval: 1000 })` (developer preview) phát hiện binding đổi mà không thông báo.

## 4. OnPush và Eager

Với **OnPush**, subtree chỉ được check khi:

1. Input từ template binding nhận **giá trị mới** (so bằng `Object.is`).
2. Có event trong component hoặc con của nó.
3. Được đánh dấu: `markForCheck()`, `async` pipe.
4. Signal mà template đọc thay đổi (chỉ component đọc signal đó được refresh).

```mermaid
flowchart TD
    R["App"] --> A["Header OnPush - bỏ qua"]
    R --> B["Page"]
    B --> C["List - đọc signal vừa đổi - refresh"]
    B --> D["Sidebar OnPush - bỏ qua"]
```

```ts
// ❌ OnPush không thấy: cùng tham chiếu
this.user.name = 'B';
// ✅ tham chiếu mới
this.user = { ...this.user, name: 'B' };
// ✅ tốt nhất
this.user.update((u) => ({ ...u, name: 'B' }));
```

`Eager` (được check mỗi lượt CD đi qua):

```ts
@Component({ changeDetection: ChangeDetectionStrategy.Eager, /* ... */ })
```

Khi nâng lên v22, `ng update` thêm `Eager` cho component cũ không khai gì để giữ hành vi. Dọn dần khi đã chuyển sang signals.

`OnPush` và zoneless là hai chuyện độc lập: zoneless quyết định **khi nào** chạy CD, OnPush quyết định **bỏ qua phần nào**.

## 5. ChangeDetectorRef

| Method | Tác dụng |
|---|---|
| `markForCheck()` | đánh dấu từ view hiện tại lên gốc, check ở lượt tới |
| `detectChanges()` | check ngay view này và con |
| `detach()` / `reattach()` | tách/gắn khỏi cây CD |

`checkNoChanges` đã bị xóa ở v22.

## 6. PendingTasks

SSR cần biết khi nào app "ổn định" để serialize HTML. Không còn Zone, hãy đăng ký việc async của riêng bạn:

```ts
export class Page {
  private readonly tasks = inject(PendingTasks);
  readonly data = signal<Data | null>(null);

  constructor() {
    this.tasks.run(async () => {
      this.data.set(await loadData());
    });
  }
}
```

Router và `HttpClient` đã tự đăng ký. Với Observable: `pendingUntilEvent()` từ `rxjs-interop`.

## 7. Lỗi thường gặp

❌ Gán field thường trong `subscribe`/`setTimeout` rồi view không đổi. ✅ Signal.

❌ Rải `detectChanges()` để "chữa". ✅ Tìm chỗ state không reactive.

❌ Mutate input object ở cha, con OnPush không cập nhật.

❌ Chờ `NgZone.onStable` trong app zoneless: không bao giờ phát.

## 8. Câu hỏi phỏng vấn

> [!question]- Angular biết khi nào cần render lại?
> Zoneless: qua thông báo từ signal, event listener, `markForCheck`, `setInput`. Cách cũ: Zone.js chặn API async.

> [!question]- OnPush kiểm tra khi nào?
> Input đổi tham chiếu, event trong subtree, mark for check, signal trong template đổi.

> [!question]- markForCheck khác detectChanges?
> Một cái hẹn check, một cái check đồng bộ ngay.

> [!question]- ExpressionChangedAfterItHasBeenChecked là gì?
> Binding đổi giữa lượt check và lượt xác minh, vi phạm luồng một chiều.

## Tham khảo

- [Zoneless](https://angular.dev/guide/zoneless)
- [Skipping subtrees](https://angular.dev/best-practices/skipping-subtrees)

---

Bài trước: [Directive và pipe](./07-directives-and-pipes.md) · Bài sau: [Router](./09-router.md)
