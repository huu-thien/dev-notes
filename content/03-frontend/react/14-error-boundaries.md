---
title: "Error Boundary và xử lý lỗi"
status: done
---

# Error Boundary và xử lý lỗi

> [!summary] Tóm tắt 30 giây
> - Lỗi ném ra khi render mà không ai bắt sẽ làm React **gỡ toàn bộ cây**: trắng trang.
> - **Error Boundary** bắt lỗi của cây con và hiện UI dự phòng. Hiện vẫn **chỉ viết được bằng class** (hoặc dùng `react-error-boundary`).
> - Không bắt lỗi trong event handler, callback bất đồng bộ, SSR, hay của chính nó.
> - React 19: `createRoot` có `onCaughtError`, `onUncaughtError`, `onRecoverableError`.

## Mục lục

- [1. Viết Error Boundary](#1-viết-error-boundary)
- [2. Bắt được và không bắt được](#2-bắt-được-và-không-bắt-được)
- [3. react-error-boundary](#3-react-error-boundary)
- [4. Đặt boundary ở đâu](#4-đặt-boundary-ở-đâu)
- [5. Báo cáo lỗi ở root](#5-báo-cáo-lỗi-ở-root)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)

## 1. Viết Error Boundary

```jsx
import { Component, captureOwnerStack } from 'react';

export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };                       // render phase: đổi UI
  }

  componentDidCatch(error, info) {
    reportError(error, info.componentStack); // commit phase: ghi log
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert">
          <p>Có lỗi xảy ra.</p>
          <button onClick={() => this.setState({ error: null })}>Thử lại</button>
        </div>
      );
    }
    return this.props.children;
  }
}
```

| Method | Phase | Dùng để |
|---|---|---|
| `static getDerivedStateFromError(error)` | Render | Trả state để hiện fallback, không side effect |
| `componentDidCatch(error, info)` | Commit | Gửi lỗi tới dịch vụ theo dõi |

`captureOwnerStack()` (chỉ có ở development) cho biết component nào đã **tạo** ra component lỗi.

```jsx
<ErrorBoundary>
  <Comments />
</ErrorBoundary>
```

## 2. Bắt được và không bắt được

| Nguồn lỗi | Bắt được? | Xử lý |
|---|---|---|
| Render của cây con | ✅ | |
| Constructor, lifecycle | ✅ | |
| `useEffect`, `useLayoutEffect` (đồng bộ trong setup) | ✅ | |
| `lazy` tải thất bại, `use(promise)` bị reject | ✅ | |
| Hàm ném trong `startTransition` của `useTransition`, form `action` | ✅ | |
| **Event handler** | ❌ | `try/catch`, rồi set state |
| **setTimeout, then** ngoài transition | ❌ | `try/catch` / `.catch` |
| **SSR** | ❌ | Suspense fallback và `onError` của API server |
| Lỗi trong **chính boundary** | ❌ | Boundary cha bắt |

Chuyển lỗi bất đồng bộ vào boundary bằng cách ném trong updater:

```jsx
function useThrow() {
  const [, setState] = useState();
  return (error) => setState(() => { throw error; });
}

function Save() {
  const throwToBoundary = useThrow();
  async function save() {
    try { await api.save(); }
    catch (e) { throwToBoundary(e); }
  }
  return <button onClick={save}>Lưu</button>;
}
```

Phần lớn lỗi từ thao tác người dùng nên hiện **tại chỗ** (thông báo cạnh nút) chứ không thay cả vùng UI.

## 3. react-error-boundary

Thư viện 6.x gói sẵn class trên.

```jsx
import { ErrorBoundary, useErrorBoundary, getErrorMessage } from 'react-error-boundary';

function Fallback({ error, resetErrorBoundary }) {
  return (
    <div role="alert">
      <pre>{getErrorMessage(error)}</pre>
      <button onClick={resetErrorBoundary}>Thử lại</button>
    </div>
  );
}

<ErrorBoundary
  FallbackComponent={Fallback}
  resetKeys={[userId]}
  onReset={() => queryClient.resetQueries()}
  onError={(error, info) => reportError(error, info.componentStack)}
>
  <Profile userId={userId} />
</ErrorBoundary>
```

- `resetKeys`: tự reset khi giá trị đổi.
- `useErrorBoundary().showBoundary(error)`: đẩy lỗi từ handler vào boundary.

"Thử lại" chỉ có nghĩa khi nguyên nhân có thể hết: phải xoá cache lỗi (promise đã reject bị cache sẽ lỗi lại ngay). `lazy` cũng cache kết quả reject, thường phải tải lại trang (chunk cũ sau khi deploy).

## 4. Đặt boundary ở đâu

```mermaid
flowchart TD
    A["Boundary toàn app"] --> L["Layout"]
    L --> N["Nav"]
    L --> B1["Boundary của trang"]
    B1 --> P["Nội dung trang"]
    P --> B2["Boundary của widget"]
    B2 --> W["Biểu đồ"]
```

- Một boundary ngoài cùng làm lưới an toàn.
- Một boundary mỗi route ([React Router `ErrorBoundary`](17-routing-react-router.md), `error.js` của Next.js).
- Quanh widget độc lập: một cái hỏng không kéo cả trang.
- Đi cặp với `<Suspense>`: Error Boundary bọc ngoài Suspense.

## 5. Báo cáo lỗi ở root

```jsx
createRoot(container, {
  onCaughtError: (error, errorInfo) => log('caught', error, errorInfo.componentStack),
  onUncaughtError: (error, errorInfo) => log('uncaught', error, errorInfo.componentStack),
  onRecoverableError: (error, errorInfo) => log('recovered', error, errorInfo.componentStack),
}).render(<App />);
```

- `onRecoverableError` gồm cả hydration mismatch mà React tự sửa.
- React 19 không còn "ném lại" lỗi đã bắt; công cụ dựa vào `window.onerror` cần dùng các callback này.
- Lỗi event handler vẫn đi qua `window.onerror` / `unhandledrejection`.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Nghĩ boundary bắt lỗi `onClick` | `try/catch` |
| Boundary đặt **trong** component gây lỗi | Bọc từ bên ngoài |
| Một boundary duy nhất cho cả app | Nhiều cấp |
| Hiện `error.message`/stack cho người dùng | Thông báo chung, log chi tiết |
| Fallback có thể tự lỗi | Giữ fallback đơn giản |

## Câu hỏi phỏng vấn

> [!question]- Error Boundary bắt lỗi nào, không bắt lỗi nào?
> Bắt lỗi render, lifecycle, constructor của cây con. Không bắt event handler, code bất đồng bộ thường, SSR, lỗi của chính nó.

> [!question]- Vì sao không có hook cho Error Boundary?
> React chưa cung cấp API hàm tương đương `getDerivedStateFromError`; dùng class hoặc thư viện.

## Tham khảo

- [Component: catching rendering errors](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)
- [createRoot: error reporting](https://react.dev/reference/react-dom/client/createRoot)
- [react-error-boundary](https://github.com/bvaughn/react-error-boundary)

---

- Bài trước: [Hiệu năng và React Compiler](13-performance-and-compiler.md)
- Bài sau: [Server rendering và Server Components](15-server-rendering-and-server-components.md)
