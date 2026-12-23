---
title: "Concurrent features: Transition, Suspense, use, Activity, ViewTransition"
status: done
---

# Concurrent features: Transition, Suspense, use, Activity, ViewTransition

> [!summary] Tóm tắt 30 giây
> - **Concurrent rendering**: React có thể chuẩn bị UI mới trong nền, ngắt khi có việc gấp hơn. Vẫn một thread, không phải song song.
> - `useTransition` / `startTransition`: đánh dấu cập nhật **không khẩn**. `useDeferredValue`: bản **trễ** của một giá trị.
> - `<Suspense>`: hiện fallback khi con đang chờ code hoặc dữ liệu.
> - `<Activity>` (19.2): ẩn mà giữ state. `<ViewTransition>` (19.3): animation khi UI đổi.

## Mục lục

- [1. Vấn đề cần giải](#1-vấn-đề-cần-giải)
- [2. useTransition và startTransition](#2-usetransition-và-starttransition)
- [3. useDeferredValue](#3-usedeferredvalue)
- [4. Suspense](#4-suspense)
- [5. lazy và code splitting](#5-lazy-và-code-splitting)
- [6. use với promise](#6-use-với-promise)
- [7. Activity](#7-activity)
- [8. ViewTransition](#8-viewtransition)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Vấn đề cần giải

Gõ vào ô lọc một danh sách nặng: mỗi phím render cả danh sách, chữ hiện chậm. Ô input cần phản hồi **ngay**, danh sách có thể theo sau.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant R as React
    U->>R: gõ "a"
    R->>R: cập nhật input (khẩn)
    R->>R: bắt đầu render danh sách (transition)
    U->>R: gõ "b"
    R->>R: bỏ dở render cũ, cập nhật input
    R->>R: render danh sách với "ab"
```

## 2. useTransition và startTransition

```jsx
import { useState, useTransition } from 'react';

function Tabs() {
  const [tab, setTab] = useState('home');
  const [isPending, startTransition] = useTransition();

  const select = (next) => startTransition(() => setTab(next));

  return (
    <>
      <button onClick={() => select('home')}>Home</button>
      <button onClick={() => select('posts')}>Posts (chậm)</button>
      <div style={{ opacity: isPending ? 0.6 : 1 }}>
        {tab === 'home' ? <Home /> : <SlowPosts />}
      </div>
    </>
  );
}
```

- Hàm truyền vào chạy **ngay, đồng bộ**; chỉ các `setState` bên trong được đánh dấu ưu tiên thấp. Nó không phải `setTimeout`.
- Cập nhật khẩn (click, gõ) chen ngang transition.
- Transition không làm ẩn nội dung đang hiển thị bằng fallback Suspense.
- Không dùng transition cho state điều khiển **text input**.
- `startTransition` import từ `react` dùng được ngoài component nhưng không có `isPending`.

**Async Action**: truyền hàm async; `isPending` true đến khi xong. Sau `await` phải bọc lại:

```jsx
startTransition(async () => {
  const saved = await save(draft);
  startTransition(() => setDoc(saved));   // không bọc thì thành cập nhật khẩn
});
```

Thứ tự hoàn thành của nhiều async action không được đảm bảo (xem [form và Actions](06-forms-and-actions.md)).

## 3. useDeferredValue

```jsx
function Search() {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const isStale = query !== deferredQuery;

  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <div style={{ opacity: isStale ? 0.5 : 1 }}>
        <SlowList query={deferredQuery} />
      </div>
    </>
  );
}

const SlowList = memo(function SlowList({ query }) { /* render nặng */ });
```

- React render trước với giá trị cũ, rồi render nền với giá trị mới.
- `SlowList` phải được memo (tay hoặc compiler), nếu không nó vẫn render khẩn cùng cha.
- `useDeferredValue(value, initialValue)` (React 19): render đầu dùng `initialValue`.
- Đừng truyền object tạo mới trong render.

| | `useTransition` | `useDeferredValue` | Debounce / throttle |
|---|---|---|---|
| Áp vào | Lời gọi `setState` | Một giá trị | Lời gọi hàm |
| Cần sở hữu setter | Có | Không (prop, thư viện ngoài) | — |
| Độ trễ | Tuỳ máy, ngắt được | Tuỳ máy, ngắt được | Cố định |
| Giảm số request | Không | Không | **Có** |
| Có `isPending` | Có | Tự so sánh | Tự làm |

Chỉ dùng khi đo thấy vấn đề, không bọc mọi cập nhật.

## 4. Suspense

```jsx
<Suspense fallback={<PageSkeleton />}>
  <Header />
  <Suspense fallback={<CommentsSkeleton />}>
    <Comments />
  </Suspense>
</Suspense>
```

Component "suspend" thì React đi lên tìm `<Suspense>` gần nhất và hiện fallback của nó.

**Cái gì làm suspend**:

- `lazy()` đang tải code.
- `use(promise)`.
- Thư viện/framework hỗ trợ Suspense (Next.js, `useSuspenseQuery`, Relay).
- Stylesheet có `precedence`; ảnh và font trong `<ViewTransition>`.

**Không** suspend: `fetch` trong `useEffect` hay event handler.

Hành vi:

- State của render bị suspend **trước khi mount lần đầu** không được giữ; React thử lại từ đầu.
- Nội dung đang hiển thị mà suspend lại sẽ bị thay bằng fallback, trừ khi cập nhật đó là transition/deferred. Muốn hiện fallback cho nội dung mới thì đặt `key` cho boundary.
- Lỗi không do Suspense bắt, cần [Error Boundary](14-error-boundaries.md).
- Fallback được React giãn nhịp để tránh nhấp nháy; SSR streaming gom các boundary hiện cùng lúc.

## 5. lazy và code splitting

```jsx
import { lazy, Suspense, useState } from 'react';

const Chart = lazy(() => import('./Chart'));   // Chart.jsx phải export default

export default function Dashboard() {
  const [show, setShow] = useState(false);
  return (
    <>
      <button onClick={() => setShow(true)}>Xem biểu đồ</button>
      {show && (
        <Suspense fallback={<p>Đang tải…</p>}>
          <Chart />
        </Suspense>
      )}
    </>
  );
}
```

Khai báo `lazy` ở **cấp module**; đặt trong component sẽ tạo type mới mỗi render. Named export: `lazy(() => import('./x').then((m) => ({ default: m.Chart })))`. Cơ chế `import()` ở bài [module](../../02-languages/javascript/22-modules.md).

## 6. use với promise

```jsx
import { use, Suspense, useState, useTransition } from 'react';

const cache = new Map();
function fetchUser(id) {
  if (!cache.has(id)) cache.set(id, fetch(`/api/users/${id}`).then((r) => r.json()));
  return cache.get(id);          // cùng promise cho cùng id
}

function Profile({ userPromise }) {
  const user = use(userPromise);
  return <h2>{user.name}</h2>;
}

export default function App() {
  const [promise, setPromise] = useState(() => fetchUser(1));
  const [isPending, startTransition] = useTransition();
  return (
    <>
      <button onClick={() => startTransition(() => setPromise(fetchUser(2)))} disabled={isPending}>
        User 2
      </button>
      <Suspense fallback={<p>Đang tải…</p>}>
        <Profile userPromise={promise} />
      </Suspense>
    </>
  );
}
```

- Promise phải **ổn định** giữa các render. `use(fetch(url))` tạo promise mới mỗi lần → fallback mãi.
- Không bọc `use` bằng `try/catch`; promise reject đi tới Error Boundary.
- Gọi được trong `if`/loop, khác hook.
- Tạo promise sớm (loader, handler, Server Component) để tránh waterfall.
- `use(browser())` từ `react-dom` (19.3): component chỉ render ở client; server dựng fallback Suspense gần nhất.

```jsx
import { use } from 'react';
import { browser } from 'react-dom';

function LocalTime() {
  use(browser());
  return <time>{new Date().toLocaleTimeString()}</time>;
}
```

## 7. Activity

React **19.2**.

```jsx
import { Activity } from 'react';

<Activity mode={tab === 'contact' ? 'visible' : 'hidden'}>
  <ContactForm />
</Activity>
```

Khi `hidden`: ẩn bằng `display: none`, **cleanup mọi effect**, giữ state và DOM, render lại với ưu tiên thấp. Hiện lại: khôi phục và chạy lại effect.

| | `{x && <A/>}` | CSS ẩn | `<Activity>` |
|---|---|---|---|
| State, DOM | Mất | Giữ | Giữ |
| Effect | Cleanup | Vẫn chạy | Cleanup |
| Render nền khi ẩn | Không | Có, ưu tiên thường | Có, ưu tiên thấp |

Dùng cho: giữ nháp khi chuyển tab, render trước màn hình sắp mở (dữ liệu đọc bằng `use` được tải trước, fetch trong effect thì không), chia nhỏ hydration.

Lưu ý: `<video>`, `<iframe>` vẫn còn trong DOM nên cần cleanup để tạm dừng:

```jsx
useLayoutEffect(() => {
  const video = ref.current;
  return () => video.pause();
}, []);
```

## 8. ViewTransition

Stable từ **19.3**, chỉ cho DOM. Dựa trên View Transition API của browser.

```jsx
import { ViewTransition, addTransitionType, startTransition } from 'react';

function Gallery() {
  const [index, setIndex] = useState(0);
  const next = () =>
    startTransition(() => {
      addTransitionType('next');
      setIndex((i) => i + 1);
    });

  return (
    <>
      <button onClick={next}>Tiếp</button>
      <ViewTransition key={index} enter={{ next: 'from-right', default: 'auto' }}>
        <Slide index={index} />
      </ViewTransition>
    </>
  );
}
```

```css
::view-transition-new(.from-right) { animation: 300ms ease-out slide-in; }
@keyframes slide-in { from { translate: 100% 0; } }
```

| Kiểu kích hoạt | Khi |
|---|---|
| `enter` / `exit` | Boundary được thêm / gỡ |
| `update` | Nội dung bên trong đổi |
| `share` | Hai boundary cùng `name`: một gỡ, một thêm (shared element) |

- Chỉ animate với **transition**, Suspense reveal hoặc deferred; cập nhật khẩn hiện ngay.
- Mặc định cross-fade. Tuỳ biến bằng class + CSS, hoặc `onEnter`, `onExit`, `onUpdate`, `onShare` với Web Animations API.
- Tôn trọng `prefers-reduced-motion` trong CSS.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `use(fetch(url))` | Cache promise hoặc dùng thư viện |
| `setState` sau `await` không bọc | Bọc `startTransition` |
| Transition cho value của input | State riêng cho input |
| `useDeferredValue` mà con không memo | Memo con |
| `lazy()` trong component | Đặt ở cấp module |
| Không có Error Boundary quanh Suspense | Thêm boundary |

## Câu hỏi phỏng vấn

> [!question]- Concurrent rendering có phải chạy song song?
> Không. Một thread, chia nhỏ và xen kẽ công việc theo ưu tiên.

> [!question]- useTransition khác useDeferredValue?
> Cùng cơ chế ưu tiên thấp. Một cái bọc hành động set state (có `isPending`), một cái nhận giá trị khi không kiểm soát setter.

> [!question]- Suspense có bắt được fetch trong useEffect?
> Không. Cần nguồn dữ liệu hỗ trợ Suspense.

## Tham khảo

- [useTransition](https://react.dev/reference/react/useTransition)
- [useDeferredValue](https://react.dev/reference/react/useDeferredValue)
- [Suspense](https://react.dev/reference/react/Suspense)
- [use](https://react.dev/reference/react/use)
- [Activity](https://react.dev/reference/react/Activity)
- [ViewTransition](https://react.dev/reference/react/ViewTransition)

---

- Bài trước: [Rendering và reconciliation](11-rendering-and-reconciliation.md)
- Bài sau: [Hiệu năng và React Compiler](13-performance-and-compiler.md)
