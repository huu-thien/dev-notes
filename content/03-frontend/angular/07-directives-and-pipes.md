---
title: "Angular: Directive và pipe"
status: done
---

# Angular: Directive và pipe

> [!summary] Tóm tắt 30 giây
> - 3 loại directive: **component** (có template), **attribute** (đổi hành vi/diện mạo), **structural** (thêm/bớt DOM, cú pháp `*`).
> - `hostDirectives` ghép hành vi vào component.
> - Pipe biến đổi giá trị để **hiển thị**, mặc định là **pure**.

## Mục lục

- [1. Attribute directive](#1-attribute-directive)
- [2. Structural directive](#2-structural-directive)
- [3. Directive composition](#3-directive-composition)
- [4. Pipe](#4-pipe)
- [5. Pure và impure](#5-pure-và-impure)
- [6. Cách cũ](#6-cách-cũ)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Attribute directive

```ts
import { Directive, ElementRef, inject, input } from '@angular/core';

@Directive({
  selector: '[appHighlight]',
  host: {
    '(mouseenter)': 'set(appHighlight())',
    '(mouseleave)': 'set("")',
  },
})
export class Highlight {
  readonly appHighlight = input('yellow');
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  set(color: string) { this.el.nativeElement.style.backgroundColor = color; }
}
```

```html
<p appHighlight="lightblue">Rê chuột vào</p>
```

Nhớ thêm `Highlight` vào `imports` của component dùng nó.

Thao tác DOM trực tiếp: ưu tiên host binding. Nếu cần DOM API thì dùng trong `afterNextRender` để an toàn với SSR.

## 2. Structural directive

`*x="expr"` là viết gọn của `<ng-template [x]="expr">`.

```ts
import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';

@Directive({ selector: '[appHasRole]' })
export class HasRole {
  readonly appHasRole = input.required<string>();
  private readonly template = inject(TemplateRef);
  private readonly view = inject(ViewContainerRef);
  private readonly auth = inject(AuthStore);

  constructor() {
    effect(() => {
      this.view.clear();
      if (this.auth.roles().includes(this.appHasRole())) {
        this.view.createEmbeddedView(this.template);
      }
    });
  }
}
```

```html
<button *appHasRole="'admin'" type="button">Xóa</button>
```

Chỉ viết structural directive khi control flow dựng sẵn không đủ. Ẩn nút ở client **không phải** phân quyền: server phải kiểm tra.

## 3. Directive composition

```ts
@Component({
  selector: 'app-menu-item',
  hostDirectives: [
    { directive: Highlight, inputs: ['appHighlight: color'] },
    FocusRing,
  ],
  template: `<ng-content />`,
})
export class MenuItem {}
```

Directive được áp vào host lúc biên dịch, chỉ input/output được khai mới lộ ra ngoài.

## 4. Pipe

```html
{{ price | currency: 'VND' }}
{{ createdAt | date: 'dd/MM/yyyy HH:mm' }}
{{ ratio | percent: '1.0-2' }}
{{ user | json }}
{{ name | uppercase }}
{{ items$ | async }}
```

Ký tự `|` có độ ưu tiên thấp hơn toán tử số học và `??`, cao hơn toán tử ba ngôi: thêm ngoặc khi dễ nhầm.

```ts
import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'fileSize' })
export class FileSizePipe implements PipeTransform {
  transform(bytes: number, digits = 1): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
    return `${bytes.toFixed(i ? digits : 0)} ${units[i]}`;
  }
}
```

```html
{{ file.size | fileSize: 2 }}
```

Trong TypeScript, đừng inject pipe class để format: dùng hàm (`formatDate`, `formatNumber`) hoặc tách logic ra hàm thuần.

## 5. Pure và impure

| | Pure (mặc định) | `pure: false` |
|---|---|---|
| Chạy lại khi | tham số primitive hoặc **tham chiếu** đổi | mỗi lần check view |
| Chi phí | thấp | cao |

❌ `items.push(x)` rồi mong pipe lọc chạy lại. ✅ Tạo mảng mới, hoặc lọc bằng `computed`.

`async` là pipe impure: subscribe, trả giá trị mới nhất, đánh dấu cần check, tự hủy.

## 6. Cách cũ

| Directive cũ | Trạng thái | Thay |
|---|---|---|
| `*ngIf`, `*ngFor`, `*ngSwitch` | deprecated từ v20 | `@if`, `@for`, `@switch` |
| `ngClass` | không deprecated, không khuyến khích | `[class]`, `[class.x]` |
| `ngStyle` | không khuyến khích | `[style]`, `[style.x]` |

```html
<!-- cách cũ, còn gặp nhiều -->
<li *ngFor="let p of products; trackBy: trackById; let i = index">{{ p.name }}</li>
<div *ngIf="user$ | async as user; else loading">{{ user.name }}</div>
<ng-template #loading>Đang tải</ng-template>
```

## 7. Câu hỏi phỏng vấn

> [!question]- Component và directive khác gì?
> Component là directive có template. Một element chỉ có một component nhưng nhiều directive.

> [!question]- Dấu * nghĩa là gì?
> Đường viết gọn để bọc element trong `ng-template`.

> [!question]- Pure pipe là gì?
> Chỉ tính lại khi input đổi tham chiếu, nên rẻ hơn gọi method trong template.

## Tham khảo

- [Attribute directives](https://angular.dev/guide/directives/attribute-directives)
- [Structural directives](https://angular.dev/guide/directives/structural-directives)
- [Pipes](https://angular.dev/guide/templates/pipes)

---

Bài trước: [Dependency Injection](./06-dependency-injection.md) · Bài sau: [Change detection](./08-change-detection.md)
