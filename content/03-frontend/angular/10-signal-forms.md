---
title: "Angular Signal Forms"
status: done
---

# Angular Signal Forms

> [!summary] Tóm tắt 30 giây
> - Model là một **signal**, `form()` tạo cây field, `[formField]` bind vào input.
> - Validation khai báo bằng **schema** trong TypeScript.
> - Import từ `@angular/forms/signals`. **Stable ở v22** (experimental ở v21).

## Mục lục

- [1. Ba loại form](#1-ba-loại-form)
- [2. Ví dụ đầy đủ](#2-ví-dụ-đầy-đủ)
- [3. Trạng thái field](#3-trạng-thái-field)
- [4. Validation](#4-validation)
- [5. Trạng thái có điều kiện](#5-trạng-thái-có-điều-kiện)
- [6. Mảng và schema tái sử dụng](#6-mảng-và-schema-tái-sử-dụng)
- [7. Submit](#7-submit)
- [8. Custom control](#8-custom-control)
- [9. Chuyển đổi dần](#9-chuyển-đổi-dần)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Ba loại form

| | Signal Forms | Reactive | Template-driven |
|---|---|---|---|
| Nguồn sự thật | signal của bạn | `FormGroup`/`FormControl` | thuộc tính component |
| Validation | schema theo đường dẫn | validator trên control | attribute trong template |
| Kiểu | suy từ model | typed forms | ít |
| Hợp với | app mới dùng signals | app có sẵn, form phức tạp | form đơn giản |

Reactive và template-driven **không** bị deprecated: xem [bài 11](./11-reactive-and-template-driven-forms.md).

## 2. Ví dụ đầy đủ

```ts
import { Component, inject, signal } from '@angular/core';
import { FormField, FormRoot, email, form, minLength, required } from '@angular/forms/signals';

interface Login { email: string; password: string }

@Component({
  selector: 'app-login',
  imports: [FormField, FormRoot],
  template: `
    <form [formRoot]="loginForm">
      <label>Email <input type="email" [formField]="loginForm.email" /></label>
      @if (loginForm.email().touched()) {
        @for (e of loginForm.email().errors(); track e) { <p>{{ e.message }}</p> }
      }

      <label>Mật khẩu <input type="password" [formField]="loginForm.password" /></label>

      <button type="submit" [disabled]="loginForm().submitting()">Đăng nhập</button>
    </form>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthApi);
  readonly model = signal<Login>({ email: '', password: '' });

  readonly loginForm = form(
    this.model,
    (path) => {
      required(path.email, { message: 'Nhập email' });
      email(path.email, { message: 'Email không hợp lệ' });
      required(path.password, { message: 'Nhập mật khẩu' });
      minLength(path.password, 8, { message: 'Ít nhất 8 ký tự' });
    },
    {
      submission: {
        action: async (field) => {
          const ok = await this.auth.login(field().value());
          return ok
            ? undefined
            : { kind: 'auth', message: 'Sai thông tin', fieldTree: field.password };
        },
      },
    },
  );
}
```

```mermaid
flowchart LR
    M["model signal"] <--> F["form, cây FieldTree"]
    F <--> I["input qua formField"]
    S["schema"] --> F
```

Không có bản sao dữ liệu: form đọc và ghi thẳng vào signal model. Model phải khai đủ field, giá trị rỗng dùng `''` hoặc `null`, không `undefined`.

## 3. Trạng thái field

`loginForm.email` là **field**, gọi nó `loginForm.email()` mới ra **state**:

| Signal | Nghĩa |
|---|---|
| `value()` | giá trị, có `.set()` |
| `errors()` | mảng `{ kind, message }` |
| `valid()`, `invalid()`, `pending()` | khi đang chờ validator async mà chưa có lỗi thì cả `valid` và `invalid` đều `false` |
| `touched()`, `dirty()` | |
| `disabled()`, `readonly()`, `hidden()` | |
| `submitting()` | |

## 4. Validation

Dựng sẵn: `required`, `email`, `min`, `max`, `minLength`, `maxLength`, `pattern`.

```ts
form(model, (path) => {
  // Tự viết
  validate(path.website, ({ value }) =>
    value().startsWith('https://') ? null : { kind: 'https', message: 'Phải là https' });

  // So với field khác
  validate(path.confirm, ({ value, valueOf }) =>
    value() === valueOf(path.password) ? null : { kind: 'mismatch', message: 'Không khớp' });

  // Gắn lỗi vào field khác
  validateTree(path, ({ valueOf, fieldTree }) =>
    valueOf(path.from) <= valueOf(path.to)
      ? null
      : { kind: 'range', message: 'Ngày kết thúc phải sau ngày bắt đầu', fieldTree: fieldTree.to });

  // Gọi server, chỉ chạy khi rule đồng bộ đã qua
  debounce(path.username, 300);
  validateHttp(path.username, {
    request: ({ value }) => `/api/check-username?u=${encodeURIComponent(value())}`,
    onSuccess: (res: { taken: boolean }) => (res.taken ? { kind: 'taken', message: 'Đã tồn tại' } : null),
    onError: () => ({ kind: 'network', message: 'Không kiểm tra được' }),
  });

  // Zod, Valibot...
  validateStandardSchema(path, userSchema);
});
```

`debounce(path, ms | 'blur')` trì hoãn việc đẩy giá trị từ UI vào model. `validateAsync` dành cho nguồn async tự viết bằng resource.

## 5. Trạng thái có điều kiện

```ts
disabled(path.coupon, { when: ({ valueOf }) => !valueOf(path.hasCoupon) });
hidden(path.companyName, { when: ({ valueOf }) => valueOf(path.type) !== 'company' });
readonly(path.id);
applyWhen(path, ({ value }) => value().country === 'VN', (p) => required(p.province));
```

Truyền thẳng hàm làm tham số thứ hai cho `disabled` đã **deprecated**: dùng `{ when }`. Field bị hidden/disabled/readonly không chạy validation. `hidden` không tự ẩn DOM: bọc `@if (!f.companyName().hidden())`.

## 6. Mảng và schema tái sử dụng

```ts
import { applyEach, schema, min, required } from '@angular/forms/signals';

const itemSchema = schema<Item>((item) => {
  required(item.name, { message: 'Nhập tên' });
  min(item.quantity, 1, { message: 'Tối thiểu 1' });
});

readonly orderForm = form(this.order, (path) => applyEach(path.items, itemSchema));
```

```html
@for (item of orderForm.items; track item) {
  <input [formField]="item.name" />
  <input type="number" [formField]="item.quantity" />
}
```

Thêm/xóa dòng bằng cách cập nhật model:

```ts
this.order.update((o) => ({ ...o, items: [...o.items, { name: '', quantity: 1 }] }));
```

## 7. Submit

`[formRoot]` đặt `novalidate`, chặn reload trang và gọi `submit()`. Trình tự: đánh dấu touched mọi field tương tác được → invalid thì dừng → chạy `action` với `submitting() = true` → gắn lỗi server trả về vào field. Lỗi server tự xóa khi người dùng sửa field đó.

Gọi tay (wizard, auto-save):

```ts
const ok = await submit(this.loginForm, async (field) => { await this.api.save(field().value()); });
```

`ignoreValidators`: `'pending'` (mặc định, vẫn submit khi validator async chưa xong), `'none'`, `'all'`. `onInvalid` để focus lỗi đầu tiên.

## 8. Custom control

```ts
import { FormValueControl } from '@angular/forms/signals';

@Component({
  selector: 'app-stepper',
  template: `
    <button type="button" [disabled]="disabled()" (click)="value.update((v) => v + 1)">
      {{ value() }}
    </button>
  `,
})
export class Stepper implements FormValueControl<number> {
  readonly value = model(0);
  readonly disabled = input(false);
}
```

`FormValueControl` cần model `value`, `FormCheckboxControl` cần model `checked`. Component kiểu này cũng dùng được trong Reactive và Template-driven forms, nên không cần viết `ControlValueAccessor` mới. Đừng implement cả hai trên một component.

## 9. Chuyển đổi dần

Từ `@angular/forms/signals/compat`:

```ts
// Giữ FormControl cũ bên trong signal form
const legacy = new FormControl('', { nonNullable: true, validators: [Validators.required] });
const f = compatForm(signal({ email: '', password: legacy }));

// Đưa một field signal vào FormGroup cũ
const emailControl = new SignalFormControl('', (p) => required(p));
const group = new FormGroup({ name: new FormControl('Alice'), email: emailControl });
// template: [formField]="emailControl.fieldTree"
```

`SignalFormControl` không hỗ trợ `enable()`, `disable()`, `setErrors()`: dùng rule trong schema.

## 10. Câu hỏi phỏng vấn

> [!question]- Signal Forms khác Reactive Forms?
> Model là signal của bạn (không có cây control chứa bản sao), validation theo schema, trạng thái là signal, không cần subscribe `valueChanges`.

> [!question]- form.email và form.email() khác gì?
> Một là node trong cây field, một là state của node đó.

> [!question]- Validator async chạy khi nào?
> Sau khi các rule đồng bộ đã qua.

## Tham khảo

- [Signal Forms](https://angular.dev/essentials/signal-forms)
- [Validation](https://angular.dev/guide/forms/signals/validation)
- [Submission](https://angular.dev/guide/forms/signals/form-submission)
- [Custom controls](https://angular.dev/guide/forms/signals/custom-controls)
- [Migration](https://angular.dev/guide/forms/signals/migration)

---

Bài trước: [Router](./09-router.md) · Bài sau: [Reactive và template-driven forms](./11-reactive-and-template-driven-forms.md)
