---
title: "Angular: Template, binding, control flow và @defer"
status: done
---

# Angular: Template, binding, control flow và @defer

> [!summary] Tóm tắt 30 giây
> - 4 kiểu binding: `{{ }}`, `[prop]`, `(event)`, `[(hai chiều)]`.
> - Control flow dựng sẵn: `@if`, `@for` (bắt buộc `track`), `@switch`. `*ngIf`, `*ngFor`, `*ngSwitch` **deprecated từ v20**.
> - `@defer` tách JavaScript của một khối template và tải theo trigger.
> - Angular 22.

## Mục lục

- [1. Data binding](#1-data-binding)
- [2. Biểu thức trong template](#2-biểu-thức-trong-template)
- [3. @if](#3-if)
- [4. @for](#4-for)
- [5. @switch](#5-switch)
- [6. @let và template reference](#6-let-và-template-reference)
- [7. @defer](#7-defer)
- [8. ng-template, ng-container, ng-content](#8-ng-template-ng-container-ng-content)
- [9. @boundary](#9-boundary)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Data binding

```mermaid
flowchart LR
    C["Class"] -- "{{ }} và [prop]" --> V["View"]
    V -- "(event)" --> C
```

| Kiểu | Cú pháp | Ví dụ |
|---|---|---|
| Interpolation | `{{ expr }}` | `<h1>{{ title() }}</h1>` |
| Property | `[prop]="expr"` | `<img [src]="imageUrl()">` |
| Attribute | `[attr.x]="expr"` | `<td [attr.colspan]="span()">` |
| Class | `[class.active]="expr"` | |
| Style | `[style.width.px]="expr"` | |
| Event | `(event)="stmt"` | `<button (click)="save($event)">` |
| Two-way | `[(x)]="signalOrProp"` | `<input [(ngModel)]="username">` |

`[(x)]` là viết gọn của `[x]` cộng `(xChange)`. `[(ngModel)]` cần import `FormsModule`.

**Property khác attribute**: attribute là giá trị khởi tạo trong HTML, property là trạng thái sống của object DOM. `[src]` gán property. Thứ không có property tương ứng (`colspan`, `data-*`) phải dùng `[attr.x]`.

Sự kiện bàn phím có bộ lọc sẵn: `(keydown.enter)`, `(keydown.shift.tab)`.

`[class]` và `[style]` nhận object/array, so sánh theo **tham chiếu**: phải tạo object mới, không mutate.

## 2. Biểu thức trong template

Gần giống JavaScript, hỗ trợ: optional chaining, `??`, template literal, `typeof`, spread, `**`, arrow function **thân biểu thức**. Không dùng được `new`, khai báo, hay biến global (`window`, `Math`): đưa vào class.

> [!warning] Thay đổi ở v22
> `user?.name` giờ trả `undefined` khi `user` là `null`/`undefined`, giống JavaScript. Trước đây trả `null`. `ng update` bọc biểu thức bị ảnh hưởng bằng `$safeNavigationMigration` để giữ hành vi cũ, nên dọn dần.

Template phải **không có side effect**. Gọi signal `count()` là đúng và rẻ. Gọi hàm tính toán nặng thì dùng `computed` hoặc pure pipe.

## 3. @if

```html
@if (user(); as u) {
  <p>Chào {{ u.name }}</p>
} @else if (loading()) {
  <app-spinner />
} @else {
  <a routerLink="/login">Đăng nhập</a>
}
```

`as` lưu kết quả biểu thức và thu hẹp kiểu trong khối.

## 4. @for

```html
<ul>
  @for (product of products(); track product.id; let i = $index, last = $last) {
    <li [class.last]="last">{{ i + 1 }}. {{ product.name }}</li>
  } @empty {
    <li>Chưa có sản phẩm</li>
  }
</ul>
```

Biến ngữ cảnh: `$index`, `$count`, `$first`, `$last`, `$even`, `$odd`. Không có `break`/`continue`: lọc trước bằng `computed`.

`track` cho Angular biết item nào là item nào khi mảng đổi, để **giữ lại DOM** thay vì tạo mới.

| Lựa chọn | Khi nào |
|---|---|
| `track item.id` | dữ liệu có khóa duy nhất (mặc định nên dùng) |
| `track $index` | danh sách tĩnh, không chèn/xóa/sắp xếp |
| `track item` | phương án cuối: object mới sau mỗi lần fetch sẽ dựng lại toàn bộ DOM |

## 5. @switch

So sánh bằng `===`, không fallthrough. Nhiều `@case` liền nhau dùng chung khối.

```html
@switch (role()) {
  @case ('admin') { <app-admin /> }
  @case ('editor')
  @case ('reviewer') { <app-editor /> }
  @default { <app-viewer /> }
}
```

Kiểm tra vét cạn union: `@default never;` làm type check báo lỗi khi thiếu `@case`. Chỉ hoạt động trên biến, nên với signal hãy gán qua `@let`:

```html
@let status = order().status;
@switch (status) {
  @case ('new') { Mới }
  @case ('paid') { Đã trả }
  @default never;
}
```

## 6. @let và template reference

```html
@let user = user$ | async;
@let fullName = user?.first + ' ' + user?.last;

<input #q type="search" />
<button type="button" (click)="search(q.value)">Tìm</button>
```

`@let` chỉ đọc, có phạm vi trong khối chứa nó, tự cập nhật. `#q` trỏ tới element, component hoặc directive (`#f="ngForm"`).

## 7. @defer

Component trong `@defer` được tách thành chunk riêng và chỉ tải khi trigger kích hoạt.

```html
@defer (on viewport; prefetch on idle) {
  <app-heavy-chart [data]="data()" />
} @placeholder (minimum 500ms) {
  <div class="chart-skeleton">Biểu đồ</div>
} @loading (after 100ms; minimum 300ms) {
  <app-spinner />
} @error {
  <p>Không tải được biểu đồ</p>
}
```

| Trigger | Kích hoạt khi |
|---|---|
| `on idle` (mặc định), `on idle(500)` | browser rảnh (tùy chọn timeout) |
| `on viewport` | placeholder vào màn hình |
| `on interaction` | click, keydown |
| `on hover` | mouseover, focusin |
| `on immediate` | ngay sau khi phần không defer render xong |
| `on timer(2s)` | sau thời gian |
| `when expr` | biểu thức thành truthy (một lần, không quay lại) |

Nhiều trigger ngăn bằng `;` là phép **HOẶC**.

Điều kiện để thực sự tách chunk:

- Dependency phải **standalone**.
- Không được dùng ngoài `@defer` trong cùng file, không bị `viewChild` query.
- Nội dung `@placeholder`, `@loading`, `@error` được tải **eager**.

Khi SSR, server chỉ render `@placeholder`. Muốn render nội dung chính trên server, dùng [incremental hydration](./13-ssr-and-hydration.md).

## 8. ng-template, ng-container, ng-content

| Thẻ | Ý nghĩa |
|---|---|
| `<ng-template>` | khai báo một đoạn template, chưa render cho tới khi được yêu cầu |
| `<ng-container>` | nhóm phần tử mà không thêm node DOM |
| `<ng-content>` | chỗ chèn nội dung từ cha (content projection) |

```html
<ng-template #row let-item let-i="index">
  <li>{{ i }}: {{ item.name }}</li>
</ng-template>

<ng-container *ngTemplateOutlet="row; context: { $implicit: product(), index: 1 }" />
```

(cần import `NgTemplateOutlet`). Content projection: xem [Component](./03-components.md).

## 9. @boundary

> [!warning] Developer preview (từ 22.2), API có thể đổi.

Chặn lỗi render của một nhánh để phần còn lại của trang vẫn sống.

```html
@boundary {
  <app-revenue-chart />
} @error {
  <p>Không hiển thị được: {{ $error.message }}</p>
  <button type="button" (click)="$reset()">Thử lại</button>
}
```

Bắt lỗi khi khởi tạo và change detection của component/directive bên trong. Không bắt nội dung được project vào qua `<ng-content>` nếu boundary nằm trong component nhận. Lỗi trong event handler hoặc async không thuộc phạm vi này.

## 10. Lỗi thường gặp

❌ Quên gọi signal: `@if (isOpen)` luôn truthy vì là một hàm. ✅ `@if (isOpen())`.

❌ `track $index` cho danh sách sắp xếp được: state trong input/component con bị gắn nhầm dòng.

❌ `@for (x of getItems(); ...)` tạo mảng mới mỗi lần check. ✅ `computed`.

❌ `[innerHTML]` rồi thắc mắc style/`<script>` mất: Angular sanitize (xem [Bảo mật](./16-performance-and-security.md)).

## 11. Câu hỏi phỏng vấn

> [!question]- Vì sao @for bắt buộc track?
> Để diff danh sách theo danh tính, tái sử dụng DOM. Thiếu nó, lỗi hiệu năng rất dễ xảy ra mà không ai thấy.

> [!question]- @if khác *ngIf?
> Dựng sẵn trong compiler, không cần import, có `@else if`, thu hẹp kiểu tốt. `*ngIf` là directive, deprecated từ v20.

> [!question]- @defer khác lazy route?
> Lazy route tách theo URL. `@defer` tách theo khối trong một template, với trigger chi tiết.

## Tham khảo

- [Binding](https://angular.dev/guide/templates/binding)
- [Control flow](https://angular.dev/guide/templates/control-flow)
- [@defer](https://angular.dev/guide/templates/defer)
- [Error boundaries](https://angular.dev/guide/templates/error-boundaries)

---

Bài trước: [Tổng quan](./01-overview-and-setup.md) · Bài sau: [Component](./03-components.md)
