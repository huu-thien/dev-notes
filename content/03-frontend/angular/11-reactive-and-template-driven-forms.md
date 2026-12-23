---
title: "Angular: Reactive Forms và Template-driven Forms"
status: done
---

# Angular: Reactive Forms và Template-driven Forms

> [!summary] Tóm tắt 30 giây
> - **Reactive**: cây `FormGroup`/`FormControl`/`FormArray` tạo trong TypeScript, có kiểu, `valueChanges` là Observable.
> - **Template-driven**: `ngModel` trong template.
> - Vẫn stable và rất phổ biến. App mới dùng signals nên cân nhắc [Signal Forms](./10-signal-forms.md).

## Mục lục

- [1. Template-driven](#1-template-driven)
- [2. Reactive](#2-reactive)
- [3. Typed forms](#3-typed-forms)
- [4. Validator](#4-validator)
- [5. FormArray](#5-formarray)
- [6. valueChanges và zoneless](#6-valuechanges-và-zoneless)
- [7. ControlValueAccessor](#7-controlvalueaccessor)
- [8. So sánh](#8-so-sánh)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Template-driven

```ts
import { Component } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';

@Component({
  selector: 'app-contact',
  imports: [FormsModule],
  template: `
    <form #f="ngForm" (ngSubmit)="save(f)">
      <input name="name" [(ngModel)]="name" required minlength="2" #n="ngModel" />
      @if (n.invalid && n.touched) { <p>Tên tối thiểu 2 ký tự</p> }
      <button type="submit" [disabled]="f.invalid">Gửi</button>
    </form>
  `,
})
export class Contact {
  name = '';
  save(form: NgForm) { console.log(form.value); }
}
```

Mỗi `ngModel` trong form **phải có `name`**.

## 2. Reactive

```ts
import { Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

@Component({
  selector: 'app-signup',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <input formControlName="email" type="email" />
      @if (form.controls.email.touched && form.controls.email.hasError('email')) {
        <p>Email không hợp lệ</p>
      }
      <div formGroupName="address">
        <input formControlName="city" />
      </div>
      <button type="submit">Đăng ký</button>
    </form>
  `,
})
export class Signup {
  private readonly fb = inject(NonNullableFormBuilder);

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    address: this.fb.group({ city: '' }),
  });

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue(); // { email: string; address: { city: string } }
  }
}
```

Cách viết tường minh:

```ts
form = new FormGroup({ name: new FormControl('', Validators.required) });
```

`value` bỏ qua control disabled, `getRawValue()` lấy đủ. `setValue` yêu cầu đúng toàn bộ cấu trúc, `patchValue` cập nhật một phần.

## 3. Typed forms

Từ v14 control có kiểu. `new FormControl('')` là `FormControl<string | null>` vì `reset()` đặt `null`. Dùng `nonNullable: true` hoặc `NonNullableFormBuilder` để `reset()` trở về giá trị khởi tạo.

`UntypedFormGroup` chỉ để tương thích code cũ.

## 4. Validator

```ts
export const noSpaces: ValidatorFn = (c) =>
  /\s/.test(c.value) ? { noSpaces: true } : null;

export const passwordMatch: ValidatorFn = (group) =>
  group.get('password')!.value === group.get('confirm')!.value ? null : { mismatch: true };

export function usernameFree(api: UserApi): AsyncValidatorFn {
  return (c) =>
    timer(300).pipe(                        // debounce: control đổi thì subscription cũ bị hủy
      switchMap(() => api.exists(c.value)),
      map((exists) => (exists ? { taken: true } : null)),
      catchError(() => of(null)),
    );
}

new FormControl('', { validators: [noSpaces], asyncValidators: [usernameFree(api)], updateOn: 'blur' });
new FormGroup({ password: new FormControl(''), confirm: new FormControl('') }, { validators: passwordMatch });
```

Async validator chỉ chạy khi validator đồng bộ đã qua, và Observable phải **complete**. Trong lúc chờ `status === 'PENDING'`. Validator trong form chỉ để trải nghiệm: **server phải validate lại**.

## 5. FormArray

```ts
readonly form = this.fb.group({ phones: this.fb.array([this.fb.control('')]) });

get phones() { return this.form.controls.phones; }
add() { this.phones.push(this.fb.control('')); }
remove(i: number) { this.phones.removeAt(i); }
```

```html
<div formArrayName="phones">
  @for (control of phones.controls; track control) {
    <input [formControlName]="$index" />
  }
</div>
```

`FormRecord` dành cho tập khóa động cùng kiểu.

## 6. valueChanges và zoneless

```ts
constructor() {
  this.form.controls.country.valueChanges
    .pipe(takeUntilDestroyed())
    .subscribe((country) => this.form.controls.province.reset());
}
```

Trong app zoneless/OnPush, `setValue`/`patchValue` từ code không tự refresh view đọc `form.value`. Đưa qua signal:

```ts
readonly status = toSignal(this.form.events.pipe(map(() => this.form.status)), {
  initialValue: this.form.status,
});
```

`form.events` (v18+) gộp các sự kiện value, status, touched, pristine, submit, reset.

## 7. ControlValueAccessor

Cách để component tùy biến hoạt động với `formControlName`/`ngModel`. Còn gặp rất nhiều trong thư viện UI nội bộ.

```ts
@Component({
  selector: 'app-toggle',
  template: `<button type="button" [disabled]="disabled()" (click)="toggle()">{{ value() ? 'Bật' : 'Tắt' }}</button>`,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ToggleCva), multi: true }],
})
export class ToggleCva implements ControlValueAccessor {
  readonly value = signal(false);
  readonly disabled = signal(false);
  private onChange: (v: boolean) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: boolean) { this.value.set(!!v); }
  registerOnChange(fn: (v: boolean) => void) { this.onChange = fn; }
  registerOnTouched(fn: () => void) { this.onTouched = fn; }
  setDisabledState(d: boolean) { this.disabled.set(d); }

  toggle() {
    this.value.update((v) => !v);
    this.onChange(this.value());
    this.onTouched();
  }
}
```

Code mới: `FormCheckboxControl` / `FormValueControl` ngắn hơn nhiều.

## 8. So sánh

| | Template-driven | Reactive |
|---|---|---|
| Khai báo ở | template | TypeScript |
| Đồng bộ model | bất đồng bộ | đồng bộ |
| Kiểu | yếu | mạnh |
| Form động | khó | dễ |
| Unit test không cần DOM | khó | dễ |

## 9. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn reactive?
> Form phức tạp, động, cần kiểu, cần test logic, cần phản ứng theo luồng giá trị.

> [!question]- setValue và patchValue?
> Đủ toàn bộ và một phần.

> [!question]- ControlValueAccessor là gì?
> Cầu nối giữa Forms API và control tùy biến.

> [!question]- Vì sao value không có field bị disabled?
> Thiết kế của Angular. Dùng `getRawValue()`.

## Tham khảo

- [Reactive forms](https://angular.dev/guide/forms/reactive-forms)
- [Template-driven forms](https://angular.dev/guide/forms/template-driven-forms)
- [Form validation](https://angular.dev/guide/forms/form-validation)

---

Bài trước: [Signal Forms](./10-signal-forms.md) · Bài sau: [HttpClient và RxJS interop](./12-http-and-rxjs-interop.md)
