---
title: "Angular: Testing"
status: done
---

# Angular: Testing

> [!summary] Tóm tắt 30 giây
> - Dự án mới dùng **Vitest** + jsdom qua `ng test` (từ v21). Karma còn hỗ trợ nhưng không mặc định.
> - `TestBed` là zoneless mặc định: ưu tiên `await fixture.whenStable()`.
> - HTTP test bằng `HttpTestingController`. E2E dùng Playwright hoặc Cypress, **Protractor đã ngừng**.

## Mục lục

- [1. Chạy test](#1-chạy-test)
- [2. Test service](#2-test-service)
- [3. Test component](#3-test-component)
- [4. Test HTTP](#4-test-http)
- [5. Router và guard](#5-router-và-guard)
- [6. Thời gian](#6-thời-gian)
- [7. Component harness](#7-component-harness)
- [8. E2E](#8-e2e)
- [9. Cách cũ](#9-cách-cũ)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Chạy test

```bash
ng test                       # watch
ng test --no-watch            # CI
ng test --coverage
ng test --browsers=chromium   # browser mode, cần @vitest/browser-playwright
```

## 2. Test service

```ts
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

describe('CartStore', () => {
  it('cộng dồn số lượng', () => {
    const store = TestBed.inject(CartStore);
    store.add({ id: 1, name: 'A', price: 10 });
    store.add({ id: 1, name: 'A', price: 10 });
    expect(store.total()).toBe(20);
  });
});
```

`computed` đọc đồng bộ. `effect` và resource cần `TestBed.tick()` hoặc `await` ổn định.

## 3. Test component

```ts
import { inputBinding, outputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

it('phát id khi xóa', async () => {
  const userId = signal(7);
  const removed = vi.fn();
  const fixture = TestBed.createComponent(UserCard, {
    bindings: [inputBinding('userId', userId), outputBinding('remove', removed)],
  });
  await fixture.whenStable();

  fixture.nativeElement.querySelector('button').click();
  expect(removed).toHaveBeenCalledWith(7);
});
```

Cách khác để đặt input: `fixture.componentRef.setInput('userId', 7)`.

Thay dependency:

```ts
TestBed.configureTestingModule({
  providers: [{ provide: UserApi, useValue: { list: () => of([]) } }],
});
```

Kiểm tra **hành vi nhìn thấy được** (DOM, output), không kiểm tra field private.

## 4. Test HTTP

```ts
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
const api = TestBed.inject(UserApi);
const http = TestBed.inject(HttpTestingController);

let result: User[] | undefined;
api.list(1).subscribe((r) => (result = r));

const req = http.expectOne('/api/users?page=1');
expect(req.request.method).toBe('GET');
req.flush([{ id: 1, name: 'An' }]);

expect(result).toHaveLength(1);
http.verify(); // không còn request lạ
```

Lỗi: `req.flush('x', { status: 500, statusText: 'Server Error' })`. Với app cấu hình interceptor, thêm `provideHttpClient(withInterceptors([...]))` **trước** `provideHttpClientTesting()`.

`httpResource`: gọi `TestBed.tick()` để request được gửi, `flush`, rồi `await TestBed.inject(ApplicationRef).whenStable()`.

## 5. Router và guard

```ts
TestBed.configureTestingModule({
  providers: [provideRouter([{ path: 'users/:id', component: UserDetail }], withComponentInputBinding())],
});
const harness = await RouterTestingHarness.create();
await harness.navigateByUrl('/users/5', UserDetail);
```

Guard là hàm:

```ts
const result = TestBed.runInInjectionContext(() => authGuard(route, state));
```

## 6. Thời gian

`fakeAsync`/`tick` cần Zone.js testing. Với Vitest zoneless dùng fake timers:

```ts
vi.useFakeTimers();
component.query.set('abc');
TestBed.tick();
await vi.advanceTimersByTimeAsync(300);
vi.useRealTimers();
```

Logic RxJS thuần: [marble testing](../rxjs/07-schedulers-and-testing.md).

## 7. Component harness

Angular CDK cung cấp API tương tác ổn định, không phụ thuộc cấu trúc DOM bên trong:

```ts
const loader = TestbedHarnessEnvironment.loader(fixture);
const button = await loader.getHarness(MatButtonHarness.with({ text: 'Lưu' }));
await button.click();
```

## 8. E2E

`ng e2e` hỏi và cài công cụ (Playwright, Cypress…).

```ts
import { test, expect } from '@playwright/test';

test('đăng nhập', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/dashboard');
});
```

## 9. Cách cũ

| Cũ | Nay |
|---|---|
| Jasmine + Karma | Vitest |
| `jasmine.createSpy`, `spyOn` | `vi.fn`, `vi.spyOn` |
| `fakeAsync`, `tick`, `flush` | fake timers |
| `waitForAsync` | `async`/`await` |
| `HttpClientTestingModule` | `provideHttpClientTesting()` |
| `RouterTestingModule` | `provideRouter`, `RouterTestingHarness` |
| Protractor | Playwright / Cypress |

```ts
// mẫu cũ vẫn hay gặp
it('should create the app', () => {
  const fixture = TestBed.createComponent(AppComponent);
  expect(fixture.componentInstance).toBeTruthy();
});
```

CLI có schematic hỗ trợ chuyển Karma/Jasmine sang Vitest: xem hướng dẫn "Migrating from Karma to Vitest".

## 10. Câu hỏi phỏng vấn

> [!question]- TestBed là gì?
> Môi trường DI và render cho test.

> [!question]- detectChanges khác whenStable?
> `detectChanges` ép check ngay (có thể che lỗi thiếu thông báo), `whenStable` chờ app tự render như thật.

> [!question]- Mock HTTP thế nào?
> `provideHttpClientTesting` và `HttpTestingController`.

## Tham khảo

- [Testing](https://angular.dev/guide/testing)
- [Component basics](https://angular.dev/guide/testing/components-basics)

---

Bài trước: [State](./14-state-management.md) · Bài sau: [Hiệu năng và bảo mật](./16-performance-and-security.md)
