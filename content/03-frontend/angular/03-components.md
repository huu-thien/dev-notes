---
title: "Angular: Component, input, output, model, query và lifecycle"
status: done
---

# Angular: Component, input, output, model, query và lifecycle

> [!summary] Tóm tắt 30 giây
> - Dữ liệu đi **xuống** bằng `input()`, sự kiện đi **lên** bằng `output()`, hai chiều bằng `model()`.
> - `viewChild`, `contentChild` trả về **signal**.
> - `ngOnInit`, `ngOnDestroy` vẫn dùng, nhưng `computed`/`effect`/`DestroyRef`/`afterNextRender` thay được nhiều trường hợp.
> - Angular 22.

## Mục lục

- [1. input](#1-input)
- [2. output](#2-output)
- [3. model và two-way binding](#3-model-và-two-way-binding)
- [4. Content projection](#4-content-projection)
- [5. Query](#5-query)
- [6. Host binding và style](#6-host-binding-và-style)
- [7. Lifecycle](#7-lifecycle)
- [8. Thao tác DOM sau render](#8-thao-tác-dom-sau-render)
- [9. Component động](#9-component-động)
- [10. Cách cũ: decorator](#10-cách-cũ-decorator)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. input

```ts
import { Component, booleanAttribute, computed, input, numberAttribute } from '@angular/core';

@Component({
  selector: 'app-badge',
  template: `<span [class.big]="big()">{{ label() }} ({{ size() }})</span>`,
})
export class Badge {
  readonly name = input.required<string>();          // bắt buộc, thiếu là lỗi build
  readonly size = input(12, { transform: numberAttribute });
  readonly big = input(false, { transform: booleanAttribute }); // <app-badge big />
  readonly tone = input('info', { alias: 'color' });
  readonly label = computed(() => this.name().toUpperCase());
}
```

```html
<app-badge name="new" size="14" big color="warn" />
<app-badge [name]="title()" />
```

- Input là signal **chỉ đọc**. Muốn sửa cục bộ: `linkedSignal(() => this.name())`.
- `input.required` chưa có giá trị trong constructor: đọc trong `computed`, `effect` hoặc từ `ngOnInit`.
- `transform` phải là hàm thuần.

## 2. output

```ts
import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-user-card',
  template: `<button type="button" (click)="remove.emit(userId())">Xóa</button>`,
})
export class UserCard {
  readonly userId = input.required<number>();
  readonly remove = output<number>();
}
```

```html
<app-user-card [userId]="u.id" (remove)="onRemove($event)" />
```

`output()` không phải signal và không phải `Subject`. Cần nối với RxJS: `outputFromObservable`, `outputToObservable`. Output không nổi bọt (bubble) như sự kiện DOM.

Mẫu **container / presentational**: component cha lấy dữ liệu từ service, component con chỉ nhận input và phát output, dễ test và tái sử dụng.

## 3. model và two-way binding

```ts
import { Component, model } from '@angular/core';

@Component({
  selector: 'app-rating',
  template: `
    @for (s of stars; track s) {
      <button type="button" (click)="value.set(s)">{{ s <= value() ? '★' : '☆' }}</button>
    }
  `,
})
export class Rating {
  readonly stars = [1, 2, 3, 4, 5];
  readonly value = model(0); // tự tạo output valueChange
}
```

```html
<!-- truyền CHÍNH signal, không gọi () -->
<app-rating [(value)]="score" />
```

`model()` không hỗ trợ `transform`.

## 4. Content projection

```ts
@Component({
  selector: 'app-card',
  template: `
    <header><ng-content select="[card-title]" /></header>
    <section><ng-content /></section>
    <footer><ng-content select="app-card-actions">Không có hành động</ng-content></footer>
  `,
})
export class Card {}
```

```html
<app-card>
  <h2 card-title>Đơn hàng</h2>
  <p>Nội dung</p>
</app-card>
```

Nội dung được project thuộc về **cha** (binding, DI theo nơi khai báo), chỉ hiển thị ở vị trí của con. `<ng-content>` đặt trong `@if` không hoãn việc tạo component được project: muốn lười thì nhận `<ng-template>` qua `contentChild`.

## 5. Query

```ts
import { Component, ElementRef, contentChildren, viewChild, viewChildren } from '@angular/core';

@Component({
  selector: 'app-tabs',
  template: `<input #search /><ng-content />`,
})
export class Tabs {
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('search');
  private readonly rows = viewChildren(Row);      // trong template của mình
  readonly tabs = contentChildren(Tab);           // do cha project vào

  focus() {
    this.search().nativeElement.focus();
  }
}
```

| | Tìm ở đâu |
|---|---|
| `viewChild`/`viewChildren` | template của chính component |
| `contentChild`/`contentChildren` | nội dung được project vào |

Kết quả là signal, dùng trực tiếp trong `computed`/`effect`. Query không nhìn xuyên vào template của component con.

## 6. Host binding và style

Host là chính thẻ `<app-x>`. Khai trong `host` (ưu tiên hơn `@HostBinding`/`@HostListener`):

```ts
@Component({
  selector: 'app-toggle',
  template: `<ng-content />`,
  host: {
    role: 'switch',
    '[attr.aria-checked]': 'on()',
    '[class.on]': 'on()',
    '(click)': 'toggle()',
    '(keydown.space)': 'toggle()',
  },
  styles: `
    :host { display: inline-block; }
    :host(.on) { color: green; }
  `,
})
export class Toggle {
  readonly on = model(false);
  toggle() { this.on.update((v) => !v); }
}
```

`ViewEncapsulation`: `Emulated` (mặc định, thêm attribute để cô lập CSS), `ShadowDom`, `None` (global). `::ng-deep` xuyên cô lập, nên tránh, ưu tiên CSS variables.

## 7. Lifecycle

```mermaid
flowchart TD
    A["constructor"] --> B["ngOnChanges"]
    B --> C["ngOnInit"]
    C --> D["ngDoCheck"]
    D --> E["ngAfterContentInit"]
    E --> F["ngAfterViewInit"]
    F --> G["ngAfterContentChecked, ngAfterViewChecked"]
    G --> H["afterNextRender"]
    H --> I["cập nhật lặp lại"]
    I --> J["ngOnDestroy"]
```

| Hook | Khi nào | Dùng cho |
|---|---|---|
| `constructor` | tạo instance | `inject`, khai báo effect |
| `ngOnChanges` | input đổi (chạy trước `ngOnInit` lần đầu) | hiếm, thường thay bằng `computed` |
| `ngOnInit` | một lần, input đã có giá trị | khởi tạo phụ thuộc input |
| `ngDoCheck` | mỗi lần check | tránh, rất tốn |
| `ngAfterContentInit/Checked` | nội dung project | |
| `ngAfterViewInit/Checked` | view đã tạo | thư viện DOM (xem mục 8) |
| `ngOnDestroy` | trước khi hủy | dọn dẹp |

```ts
export class Ticker {
  constructor() {
    const id = setInterval(() => {}, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id)); // setup và cleanup nằm cạnh nhau
  }
}
```

> [!warning] NG0100 ExpressionChangedAfterItHasBeenChecked
> Đổi giá trị **không phải signal** mà view đã render trong cùng lượt check (hay gặp trong `ngAfterViewInit`). Sửa bằng signal, hoặc tính sớm hơn.

## 8. Thao tác DOM sau render

```ts
export class Chart {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c');

  constructor() {
    afterNextRender({
      write: () => this.draw(this.canvas().nativeElement),
    });
  }
}
```

`afterNextRender` chạy một lần, `afterEveryRender` chạy sau mỗi lần render. Cả hai **không chạy trên server**, nên an toàn với SSR. Các phase theo thứ tự `earlyRead`, `write`, `mixedReadWrite` (mặc định), `read`: tách đọc và ghi để tránh layout thrashing. Nếu DOM cần chạy lại khi signal đổi, dùng `afterRenderEffect`.

## 9. Component động

```html
<ng-container *ngComponentOutlet="widget(); inputs: { title: 'Doanh thu' }" />
```

```ts
import { ViewContainerRef, inputBinding, outputBinding, signal } from '@angular/core';

const title = signal('Doanh thu');
viewContainerRef.createComponent(Widget, {
  bindings: [
    inputBinding('title', title),
    outputBinding('closed', () => console.log('đóng')),
  ],
});
```

`ComponentFactoryResolver` đã bị **xóa** ở v22: truyền thẳng class.

## 10. Cách cũ: decorator

| Cũ | Mới |
|---|---|
| `@Input() name!: string` | `name = input.required<string>()` |
| `@Output() save = new EventEmitter<User>()` | `save = output<User>()` |
| `@Input() x` + `@Output() xChange` | `x = model()` |
| `@ViewChild('r') r!: ElementRef` | `r = viewChild.required<ElementRef>('r')` |
| `@HostBinding`, `@HostListener` | `host: {}` |

API decorator **vẫn được hỗ trợ**. Chuyển tự động: xem [Migration](./17-migration.md).

## 11. Câu hỏi phỏng vấn

> [!question]- Các cách giao tiếp giữa component?
> input/output/model, template reference, query, service chung qua DI (signal hoặc RxJS), router (params, state), thư viện state.

> [!question]- input() khác @Input()?
> Signal chỉ đọc, có `required` kiểm tra ở compile time, dùng được trong `computed`, không cần `ngOnChanges`.

> [!question]- ngOnInit khác constructor?
> Constructor dành cho DI, input chưa gán. `ngOnInit` chạy sau khi input có giá trị lần đầu.

> [!question]- ViewChild và ContentChild?
> View là template của mình, content là phần cha chèn vào.

## Tham khảo

- [Inputs](https://angular.dev/guide/components/inputs)
- [Lifecycle](https://angular.dev/guide/components/lifecycle)
- [Components](https://angular.dev/guide/components)

---

Bài trước: [Template](./02-templates-and-control-flow.md) · Bài sau: [Signals](./04-signals.md)
