---
title: "Hooks: quy tắc, toàn cảnh và custom hook"
status: done
---

# Hooks: quy tắc, toàn cảnh và custom hook

> [!summary] Tóm tắt 30 giây
> - Hook là hàm `use...` cho function component dùng state và tính năng của React (từ 16.8).
> - Chỉ gọi ở **top level** của component hoặc custom hook. React nhận diện hook theo **thứ tự gọi**.
> - `use` (React 19) không phải hook theo nghĩa đó: được gọi trong `if`/loop.
> - **Custom hook** chia sẻ *logic*, không chia sẻ *state*.

## Mục lục

- [1. Vì sao có hook](#1-vì-sao-có-hook)
- [2. Rules of Hooks](#2-rules-of-hooks)
- [3. Bảng toàn bộ hook](#3-bảng-toàn-bộ-hook)
- [4. useId](#4-useid)
- [5. useSyncExternalStore](#5-usesyncexternalstore)
- [6. useDebugValue](#6-usedebugvalue)
- [7. Custom hook](#7-custom-hook)
- [8. Ví dụ custom hook](#8-ví-dụ-custom-hook)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Vì sao có hook

Với class, logic của một tính năng bị xé ra nhiều lifecycle method, chia sẻ logic phải dùng HOC/render props, và `this` dễ nhầm. Hook cho phép gom logic theo **tính năng** và tách ra dùng lại. Dự án mới dùng hook; code class cũ không cần viết lại nếu đang chạy ổn, component mới thì viết bằng hook. Hai kiểu dùng chung được trong một app.

## 2. Rules of Hooks

1. Chỉ gọi hook ở **top level**: không trong `if`, vòng lặp, hàm lồng, sau early return, trong `try/catch`, trong event handler.
2. Chỉ gọi từ **function component** hoặc **custom hook**.

Vì sao: React không biết tên biến của bạn. Nó lưu state của một component thành danh sách và ghép theo thứ tự gọi.

```mermaid
flowchart TB
  subgraph L1["Lần render 1"]
    direction LR
    A1["useState (hook 1)"] --> A0["ô 0"]
    B1["useState (hook 2)"] --> B0["ô 1"]
    C1["useEffect"] --> C0["ô 2"]
  end
  subgraph L2["Lần render 2: hook 1 bị if bỏ qua"]
    direction LR
    B2["useState (hook 2)"] -->|nhận nhầm state| D0["ô 0"]
  end
  L1 --> L2
```

```jsx
// ❌
if (userId) useEffect(() => subscribe(userId), [userId]);
// ✅ điều kiện đặt bên trong
useEffect(() => {
  if (!userId) return;
  return subscribe(userId);
}, [userId]);
```

`eslint-plugin-react-hooks` bắt các lỗi này (`rules-of-hooks`).

## 3. Bảng toàn bộ hook

| Nhóm | Hook | Làm gì | Bài |
|---|---|---|---|
| State | `useState` | Một giá trị state | [04](04-state-and-events.md) |
| | `useReducer` | State theo reducer | [10](10-context-and-reducer.md) |
| | `useActionState` (19) | Kết quả và pending của Action | [06](06-forms-and-actions.md) |
| | `useOptimistic` (19) | Giá trị hiện trước khi server trả lời | [06](06-forms-and-actions.md) |
| Context | `useContext` | Đọc context | [10](10-context-and-reducer.md) |
| Ref | `useRef` | Giá trị không gây render, DOM node | [09](09-refs-and-dom.md) |
| | `useImperativeHandle` | Tuỳ biến ref lộ ra ngoài | [09](09-refs-and-dom.md) |
| Effect | `useEffect` | Đồng bộ với hệ thống ngoài | [08](08-effects.md) |
| | `useLayoutEffect` | Effect trước khi browser vẽ | [08](08-effects.md) |
| | `useInsertionEffect` | Chèn style (thư viện CSS-in-JS) | [08](08-effects.md) |
| | `useEffectEvent` (19.2) | Phần "sự kiện" không reactive của effect | [08](08-effects.md) |
| Hiệu năng | `useMemo` | Nhớ kết quả tính | [13](13-performance-and-compiler.md) |
| | `useCallback` | Nhớ hàm | [13](13-performance-and-compiler.md) |
| | `useTransition` | Cập nhật ưu tiên thấp, có pending | [12](12-concurrent-features.md) |
| | `useDeferredValue` | Bản trễ của một giá trị | [12](12-concurrent-features.md) |
| Khác | `useId` | Id ổn định giữa server và client | dưới |
| | `useSyncExternalStore` | Subscribe store ngoài React | dưới |
| | `useDebugValue` | Nhãn trong DevTools | dưới |
| `react-dom` | `useFormStatus` (19) | Trạng thái của form cha | [06](06-forms-and-actions.md) |
| API | `use` (19) | Đọc promise/context, gọi được có điều kiện | [12](12-concurrent-features.md) |

## 4. useId

Sinh id duy nhất và **giống nhau giữa server và client**, tránh hydration mismatch.

```jsx
import { useId } from 'react';

function PasswordField() {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <>
      <label htmlFor={id}>Mật khẩu</label>
      <input id={id} type="password" aria-describedby={hintId} />
      <p id={hintId}>Ít nhất 12 ký tự</p>
    </>
  );
}
```

- Dùng một `useId` rồi nối hậu tố cho nhiều phần tử.
- **Không** dùng làm `key` trong list, không dùng cho cache key.
- Định dạng chuỗi là chi tiết nội bộ và đã đổi nhiều lần: 18 là `:r0:`, 19.1 là `«r0»`, từ 19.2 dạng `_r_0_` ở client và `_R_0_` từ server (hợp lệ làm CSS selector và `view-transition-name`). Đừng viết CSS phụ thuộc vào nó.
- Nhiều app React trên một trang: đặt `identifierPrefix` khi tạo root.

## 5. useSyncExternalStore

Cách đúng để đọc dữ liệu **ngoài React** (store tự viết, API của browser) an toàn với concurrent rendering (tránh "tearing": các component thấy hai giá trị khác nhau trong cùng một lần vẽ).

```jsx
import { useSyncExternalStore } from 'react';

function subscribe(callback) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function useOnlineStatus() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,   // snapshot ở client
    () => true,               // snapshot khi SSR
  );
}
```

- `getSnapshot` phải trả **cùng giá trị** khi dữ liệu chưa đổi. Trả object mới mỗi lần sẽ lặp vô hạn.
- `subscribe` nên khai báo ngoài component để không subscribe lại mỗi lần render.
- Redux, Zustand dùng cơ chế này bên trong.

## 6. useDebugValue

Gắn nhãn cho custom hook trong React DevTools.

```jsx
function useFriendStatus(friendId) {
  const [isOnline, setIsOnline] = useState(null);
  // ... subscribe
  useDebugValue(isOnline, (v) => (v ? 'Online' : 'Offline'));
  return isOnline;
}
```

Tham số thứ hai (formatter) chỉ chạy khi mở DevTools. Chủ yếu dùng trong thư viện.

## 7. Custom hook

Là hàm tên bắt đầu bằng `use`, bên trong gọi hook khác. Tạo khi logic lặp lại, hoặc để giấu chi tiết effect sau một tên có nghĩa.

- Trả về gì cũng được: giá trị đơn, mảng (kiểu `useState`, người dùng tự đặt tên) hoặc object (nhiều trường).
- Mỗi lần gọi có **state riêng**. Muốn dùng chung state thì [lifting state](04-state-and-events.md), context hoặc store.
- Không gọi hook nào bên trong thì đừng đặt tên `use`.
- Đặt tên theo việc nó làm (`useChatRoom`), tránh hook "lifecycle" kiểu `useMount`.

## 8. Ví dụ custom hook

### useDebounce

Chỉ cập nhật sau khi giá trị ngừng đổi một khoảng.

```ts
import { useEffect, useState } from 'react';

export function useDebounce<T>(value: T, delay = 500): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);    // value đổi trước khi hết giờ → huỷ
  }, [value, delay]);

  return debounced;
}
```

```tsx
function SearchPage() {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);
  // chỉ gọi API theo debouncedQuery
  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <Results query={debouncedQuery} />
    </>
  );
}
```

Debounce giảm **số request**; [`useDeferredValue`](12-concurrent-features.md) giảm **độ khựng khi render**. Hai việc khác nhau.

### useUser

```jsx
function useUser(userId) {
  const [result, setResult] = useState({ userId: null, user: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/users/${userId}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((user) => setResult({ userId, user, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setResult({ userId, user: null, error });
      });
    return () => controller.abort();
  }, [userId]);

  const isLoading = result.userId !== userId;   // suy ra, không cần setState trong effect
  return { user: result.user, error: result.error, isLoading };
}
```

Ứng dụng thật nên dùng [TanStack Query](../state-management/09-tanstack-query.md) vì còn cần cache, dedupe, refetch.

### useEventListener

```jsx
function useEventListener(type, handler, target = null) {
  const onEvent = useEffectEvent(handler);
  useEffect(() => {
    const node = target ?? window;
    const listener = (e) => onEvent(e);
    node.addEventListener(type, listener);
    return () => node.removeEventListener(type, listener);
  }, [type, target]);
}
```

`useEffectEvent` cho handler luôn đọc props/state mới nhất mà không gắn lại listener.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Hook trong `if` hoặc sau `return` | Đưa lên đầu, điều kiện vào trong |
| Gọi hook trong handler | Gọi ở top level, dùng kết quả trong handler |
| Nghĩ hai component gọi cùng hook thì chung state | State riêng từng lần gọi |
| `useId()` làm key | Dùng id của dữ liệu |
| Hai bản React trong bundle → "Invalid hook call" | `npm ls react`, dùng `peerDependencies` |

## Câu hỏi phỏng vấn

> [!question]- Vì sao không gọi hook trong điều kiện?
> React ghép state theo thứ tự gọi giữa các lần render; thứ tự đổi thì ghép sai.

> [!question]- Custom hook khác hàm utility thường?
> Nó gọi hook, nên chịu Rules of Hooks và gắn với vòng đời của component gọi nó.

> [!question]- `use` khác `useContext` thế nào?
> `use` gọi được trong điều kiện/vòng lặp và còn đọc được promise (suspend). `useContext` chỉ đọc context, gọi ở top level.

## Tham khảo

- [Built-in React Hooks](https://react.dev/reference/react/hooks)
- [Rules of Hooks](https://react.dev/reference/rules/rules-of-hooks)
- [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks)

---

- Bài trước: [Form và Actions](06-forms-and-actions.md)
- Bài sau: [Effects](08-effects.md)
