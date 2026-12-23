---
title: "Testing React"
status: done
---

# Testing React

> [!summary] Tóm tắt 30 giây
> - Phiên bản áp dụng: **Vitest 5**, **React Testing Library 16**, **user-event 14**, **MSW 3**, **Playwright 1.66**.
> - Test **hành vi người dùng thấy**, không test state hay method nội bộ.
> - Tìm phần tử theo **role và tên** trước; `data-testid` là phương án cuối.
> - Giả lập network bằng MSW thay vì mock `fetch`.

## Mục lục

- [1. Các tầng test](#1-các-tầng-test)
- [2. Cài đặt](#2-cài-đặt)
- [3. Test đầu tiên](#3-test-đầu-tiên)
- [4. Query](#4-query)
- [5. Bất đồng bộ và MSW](#5-bất-đồng-bộ-và-msw)
- [6. Hook, provider, router](#6-hook-provider-router)
- [7. act](#7-act)
- [8. End-to-end](#8-end-to-end)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Các tầng test

| Tầng | Công cụ | Kiểm gì |
|---|---|---|
| Static | TypeScript, ESLint | Lỗi kiểu, sai luật hook |
| Unit | Vitest | Hàm thuần, reducer |
| Component / integration | Testing Library | Component cùng con, context |
| E2E | Playwright | Luồng thật trên browser |

Đầu tư nhiều nhất vào integration.

## 2. Cài đặt

```bash
npm install -D vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom msw
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: './src/setupTests.ts' },
});
```

```ts
// src/setupTests.ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());   // cần khi không bật globals
```

> [!note] Vitest 5
> Cần Node 22.12+ và Vite 6.4+. `clearMocks` mặc định `true`; `vi.mock` phải ở cấp ngoài cùng; assertion async không `await` làm test fail; `test.sequential` bị bỏ.

Jest (30.x) vẫn phổ biến, nhất là ở dự án CRA/React Native cũ; API gần giống.

## 3. Test đầu tiên

```jsx
// Counter.jsx
import { useState } from 'react';
export function Counter() {
  const [n, setN] = useState(0);
  return (<><p>Số lần: {n}</p><button onClick={() => setN((v) => v + 1)}>Tăng</button></>);
}
```

```jsx
// Counter.test.jsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { Counter } from './Counter';

test('tăng khi bấm', async () => {
  const user = userEvent.setup();
  render(<Counter />);

  await user.click(screen.getByRole('button', { name: 'Tăng' }));

  expect(screen.getByText('Số lần: 1')).toBeInTheDocument();
});
```

`user-event` mô phỏng đủ chuỗi sự kiện (focus, keydown, input…); `fireEvent` chỉ bắn một event.

## 4. Query

| Ưu tiên | Query |
|---|---|
| 1 | `getByRole` (kèm `name`) |
| 2 | `getByLabelText`, `getByPlaceholderText`, `getByText`, `getByDisplayValue` |
| 3 | `getByAltText`, `getByTitle` |
| 4 | `getByTestId` |

| Tiền tố | Không thấy | Dùng để |
|---|---|---|
| `getBy` | Ném lỗi | Phải có |
| `queryBy` | `null` | Khẳng định **không** có |
| `findBy` | Promise, chờ rồi ném | Xuất hiện sau bất đồng bộ |

Khó tìm theo role thường là dấu hiệu UI thiếu accessibility.

## 5. Bất đồng bộ và MSW

```ts
// mocks/server.ts
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';

export const server = setupServer(
  http.get('*/api/users/1', () => HttpResponse.json({ name: 'Lan' })),
);
```

```jsx
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { server } from './mocks/server';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test('hiện tên người dùng', async () => {
  render(<Profile userId={1} />);
  expect(await screen.findByRole('heading', { name: 'Lan' })).toBeInTheDocument();
});

test('hiện lỗi khi server 500', async () => {
  server.use(http.get('*/api/users/1', () => new HttpResponse(null, { status: 500 })));
  render(<Profile userId={1} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('500');
});
```

> [!note] MSW 2 → 3
> Handler import từ `msw/http` (trước là `msw`), `onUnhandledRequest` đổi thành `onUnhandledFrame`, cần Node 22+.

Mock hàm: `const onSave = vi.fn(); expect(onSave).toHaveBeenCalledWith({ id: 1 });`.

## 6. Hook, provider, router

```jsx
import { renderHook, act } from '@testing-library/react';

test('useToggle', () => {
  const { result } = renderHook(() => useToggle());
  act(() => result.current[1]());
  expect(result.current[0]).toBe(true);
});
```

Gói provider một chỗ:

```jsx
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

export function renderWithApp(routes, { initialEntries = ['/'] } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries });
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
```

Tạo client/store **mới mỗi test** để không rò state.

## 7. act

`act` đảm bảo cập nhật và effect đã được áp dụng trước khi khẳng định. `render`, `user-event`, `findBy` của Testing Library đã bọc sẵn. Cảnh báo `not wrapped in act(...)` thường nghĩa là còn việc bất đồng bộ chưa được chờ: dùng `findBy`/`waitFor`.

`react-dom/test-utils` đã bị bỏ ở React 19; `act` import từ `react`. `react-test-renderer` đã deprecated.

## 8. End-to-end

```ts
import { test, expect } from '@playwright/test';

test('đăng nhập', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Mật khẩu').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Bảng điều khiển' })).toBeVisible();
});
```

Playwright tự chờ phần tử; không dùng `waitForTimeout`. Async Server Component hiện nên kiểm bằng E2E.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Kiểm `state` hoặc tên class | Kiểm thứ người dùng thấy |
| Quên `await user.click` | Luôn await |
| `waitFor` chứa hành động (click) | Chỉ chứa assertion |
| `getBy` cho dữ liệu chưa về | `findBy` |
| Snapshot khổng lồ | Assertion cụ thể |
| Dùng Enzyme | Testing Library (Enzyme không theo kịp React mới) |

## Câu hỏi phỏng vấn

> [!question]- Vì sao Testing Library khuyên query theo role?
> Gần cách người dùng và trình đọc màn hình tìm phần tử, test không vỡ khi đổi cấu trúc nội bộ.

> [!question]- Mock fetch hay MSW?
> MSW chặn ở tầng network nên code gọi API chạy thật, dùng chung được cho test và dev.

## Tham khảo

- [Testing Library](https://testing-library.com/docs/react-testing-library/intro/)
- [Vitest](https://vitest.dev/guide/)
- [MSW](https://mswjs.io/docs/)
- [Playwright](https://playwright.dev/docs/intro)
- [act](https://react.dev/reference/react/act)

---

- Bài trước: [Styling](18-styling.md)
- Bài sau: [Class component](20-class-components.md)
