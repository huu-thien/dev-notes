---
title: "Ref, DOM và portal"
status: done
---

# Ref, DOM và portal

> [!summary] Tóm tắt 30 giây
> - `useRef` cho một hộp `{ current }` **giữ nguyên qua các render**; sửa nó **không** gây render.
> - Không đọc/ghi `ref.current` trong lúc render.
> - React 19: `ref` là **prop bình thường** của function component, không cần `forwardRef`.
> - Ref callback được trả về **cleanup**. 19.3 thêm **Fragment ref**.
> - `createPortal` vẽ ra chỗ khác trong DOM nhưng vẫn thuộc cây React.

## Mục lục

- [1. useRef](#1-useref)
- [2. Truy cập DOM](#2-truy-cập-dom)
- [3. Ref callback](#3-ref-callback)
- [4. ref là prop, và forwardRef](#4-ref-là-prop-và-forwardref)
- [5. useImperativeHandle](#5-useimperativehandle)
- [6. Fragment ref](#6-fragment-ref)
- [7. Portal](#7-portal)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)

## 1. useRef

```jsx
function Stopwatch() {
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef(null);      // id timer: không hiển thị nên không cần state

  function start() {
    const startedAt = Date.now() - elapsed;
    clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => setElapsed(Date.now() - startedAt), 100);
  }
  function stop() {
    clearInterval(intervalRef.current);
  }
  useEffect(() => () => clearInterval(intervalRef.current), []);

  return (
    <>
      <p>{(elapsed / 1000).toFixed(1)}s</p>
      <button onClick={start}>Chạy</button>
      <button onClick={stop}>Dừng</button>
    </>
  );
}
```

| | Biến thường | `useRef` | `useState` | Biến cấp module |
|---|---|---|---|---|
| Giữ qua render | Không | Có | Có | Có |
| Đổi thì render lại | Không | Không | Có | Không |
| Riêng từng instance | — | Có | Có | **Không** (dùng chung) |
| Sửa trực tiếp được | Được | Được (`.current`) | Không, dùng setter | Được |

State và props không được **mutate** vì React phát hiện thay đổi bằng reference. Ref thì ngược lại: sinh ra để mutate, cho những thứ React không cần biết.

```jsx
function Broken() {
  const ref = useRef(0);
  ref.current++;                    // ❌ ghi khi render
  return <h1>{ref.current}</h1>;    // ❌ đọc khi render
}
```

Đọc/ghi trong **event handler** hoặc **effect**. Ngoại lệ duy nhất: khởi tạo lười.

```jsx
const playerRef = useRef(null);
if (playerRef.current === null) playerRef.current = new VideoPlayer();
```

`useRef(new VideoPlayer())` vẫn gọi constructor mỗi lần render (kết quả bị bỏ).

## 2. Truy cập DOM

```jsx
function SearchField() {
  const inputRef = useRef(null);
  return (
    <>
      <input ref={inputRef} />
      <button onClick={() => inputRef.current.focus()}>Focus</button>
    </>
  );
}
```

- React gán `current` sau khi commit, đặt `null` khi node bị gỡ. Trong lúc render đầu tiên nó còn `null`.
- Hợp lệ: focus, scroll, đo kích thước, phát video, tích hợp thư viện ngoài (map, chart).
- Tránh: sửa DOM mà React đang quản lý (thêm/xoá con, đổi text).

Ref cho danh sách: không gọi `useRef` trong `map`, dùng một `Map`:

```jsx
function Gallery({ items }) {
  const nodes = useRef(new Map());
  const scrollTo = (id) => nodes.current.get(id)?.scrollIntoView({ behavior: 'smooth' });
  return (
    <>
      <button onClick={() => scrollTo(items.at(-1).id)}>Tới cuối</button>
      <ul>
        {items.map((item) => (
          <li
            key={item.id}
            ref={(node) => {
              nodes.current.set(item.id, node);
              return () => nodes.current.delete(item.id);
            }}
          >
            {item.name}
          </li>
        ))}
      </ul>
    </>
  );
}
```

## 3. Ref callback

`ref` nhận hàm: React gọi với node khi gắn. React 19 cho trả về **cleanup**.

```jsx
<div
  ref={(node) => {
    const observer = new ResizeObserver(([entry]) => console.log(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }}
/>
```

- Không trả cleanup thì React gọi lại với `null` khi gỡ (cách cũ).
- Hàm inline là reference mới mỗi render nên bị gắn lại mỗi lần; cần thì bọc `useCallback` hoặc để React Compiler lo.
- Vì giá trị trả về được coi là cleanup, TypeScript báo lỗi với arrow trả ngầm: `ref={(n) => (x = n)}` ❌, `ref={(n) => { x = n; }}` ✅.

## 4. ref là prop, và forwardRef

React 19:

```jsx
function MyInput({ label, ref, ...props }) {
  return (
    <label>
      {label}
      <input ref={ref} {...props} />
    </label>
  );
}

function Parent() {
  const ref = useRef(null);
  return (
    <>
      <MyInput ref={ref} label="Tên" />
      <button onClick={() => ref.current.focus()}>Focus</button>
    </>
  );
}
```

### Cách cũ (React 18 trở xuống)

`ref` không phải prop nên phải bọc `forwardRef`:

```jsx
const MyInput = forwardRef(function MyInput(props, ref) {
  return <input ref={ref} {...props} />;
});
```

`forwardRef` vẫn chạy ở 19 nhưng không còn cần và sẽ bị deprecate. **String ref** (`ref="textInput"`) đã bị **xoá** ở React 19.

Với class component, `ref` vẫn trỏ tới **instance** chứ không là prop.

## 5. useImperativeHandle

Thay vì đưa cả DOM node ra ngoài, chỉ lộ những phương thức cho phép.

```jsx
function VideoPlayer({ src, ref }) {
  const videoRef = useRef(null);

  useImperativeHandle(ref, () => ({
    play: () => videoRef.current.play(),
    pause: () => videoRef.current.pause(),
    restart() {
      videoRef.current.currentTime = 0;
      videoRef.current.play();
    },
  }), []);

  return <video ref={videoRef} src={src} />;
}

function Lesson() {
  const player = useRef(null);
  return (
    <>
      <VideoPlayer ref={player} src="/bai-1.mp4" />
      <button onClick={() => player.current.restart()}>Xem lại</button>
    </>
  );
}
```

Cú pháp `useImperativeHandle(ref, createHandle, deps)`.

Đây là lối thoát, không phải cách truyền dữ liệu mặc định. Bình thường cha điều khiển con bằng props (`isPlaying`); dùng imperative handle cho hành động khó biểu diễn bằng state: focus, scroll, chạy animation.

## 6. Fragment ref

React **19.3**. Ref trên `<Fragment>` trả về `FragmentInstance` thao tác trên nhóm DOM con, không cần thẻ bọc và không cần con chuyển tiếp ref.

```jsx
import { Fragment, useLayoutEffect, useRef } from 'react';

function InView({ onChange, children }) {
  const fragmentRef = useRef(null);
  useLayoutEffect(() => {
    const fragment = fragmentRef.current;
    const observer = new IntersectionObserver((entries) =>
      onChange(entries.some((e) => e.isIntersecting)),
    );
    fragment.observeUsing(observer);
    return () => fragment.unobserveUsing(observer);
  }, [onChange]);
  return <Fragment ref={fragmentRef}>{children}</Fragment>;
}
```

Phương thức gồm: `addEventListener`, `removeEventListener`, `dispatchEvent`, `focus`, `focusLast`, `blur`, `observeUsing`, `unobserveUsing`, `getClientRects`, `getRootNode`, `compareDocumentPosition`, `scrollIntoView`. Phải dùng `<Fragment>`, cú pháp `<>` không nhận ref.

## 7. Portal

Modal, tooltip, toast cần thoát khỏi `overflow: hidden` và stacking context của cha.

```jsx
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

function Modal({ title, onClose, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog ref={dialogRef} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{title}</h2>
      {children}
      <button onClick={onClose}>Đóng</button>
    </dialog>,
    document.body,
  );
}
```

- Trong cây React, portal vẫn là con: **context** đi qua được, **event nổi bọt** tới tổ tiên React.
- `<dialog>` + `showModal()` cho sẵn top layer, focus trap, phím Esc. Tự làm bằng `div` thì phải tự lo accessibility.
- `document.body` không có khi SSR; chỉ render portal ở client.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Hiển thị `ref.current` trên UI | Dùng state |
| Đặt `ref.current` vào dependency | Nó không gây render; dùng ref callback |
| `ref="name"` | `useRef` hoặc ref callback |
| Truy cập `ref.current` trước khi mount | Trong effect/handler, dùng `?.` |
| `ref={(n) => (map[id] = n)}` | Dùng khối `{}` |

## Câu hỏi phỏng vấn

> [!question]- Khi nào dùng ref thay vì state?
> Khi giá trị không ảnh hưởng đến thứ vẽ ra: id timer, DOM node, giá trị trước đó, instance thư viện.

> [!question]- React 19 đổi gì về ref?
> `ref` là prop của function component (không cần `forwardRef`), ref callback có cleanup, bỏ string ref. 19.3 thêm Fragment ref.

> [!question]- Sự kiện trong portal nổi bọt thế nào?
> Theo cây React, không theo cây DOM.

## Tham khảo

- [useRef](https://react.dev/reference/react/useRef)
- [Manipulating the DOM with Refs](https://react.dev/learn/manipulating-the-dom-with-refs)
- [useImperativeHandle](https://react.dev/reference/react/useImperativeHandle)
- [createPortal](https://react.dev/reference/react-dom/createPortal)
- [React 19.3](https://react.dev/blog/2026/09/09/react-19-3)

---

- Bài trước: [Effects](08-effects.md)
- Bài sau: [Context và reducer](10-context-and-reducer.md)
