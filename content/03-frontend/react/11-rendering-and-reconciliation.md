---
title: "Rendering, reconciliation và Fiber"
status: done
---

# Rendering, reconciliation và Fiber

> [!summary] Tóm tắt 30 giây
> - Ba bước: **trigger → render → commit**. "Render" là gọi component, chưa đụng DOM.
> - Mặc định cha render thì **mọi con** render, dù props không đổi.
> - **Reconciliation** so cây mới với cũ theo hai giả định: khác `type` thì dựng lại; danh sách dựa vào `key`.
> - **Fiber** chia việc render thành đơn vị nhỏ, có ưu tiên, tạm dừng được. Commit thì không ngắt.

## Mục lục

- [1. Trigger, render, commit](#1-trigger-render-commit)
- [2. Khi nào component render lại](#2-khi-nào-component-render-lại)
- [3. Virtual DOM](#3-virtual-dom)
- [4. Thuật toán reconciliation](#4-thuật-toán-reconciliation)
- [5. Fiber](#5-fiber)
- [6. Ưu tiên và lanes](#6-ưu-tiên-và-lanes)
- [7. Commit gồm những gì](#7-commit-gồm-những-gì)
- [8. StrictMode](#8-strictmode)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Trigger, render, commit

```mermaid
flowchart LR
    T["Trigger: mount hoặc set state"] --> R["Render phase: gọi component, so cây"]
    R --> C["Commit phase: sửa DOM, chạy effect"]
    C --> P["Browser paint"]
```

| Phase | Làm gì | Ngắt được | Yêu cầu |
|---|---|---|---|
| Render | Gọi component, tính khác biệt | **Có** (khi là transition) | Thuần, có thể chạy lại hoặc bị bỏ |
| Commit | Áp thay đổi vào DOM, gắn ref, layout effect | **Không** | Đồng bộ, người dùng không thấy UI nửa vời |

Render không đồng nghĩa sửa DOM: component render ra kết quả y hệt thì commit không đụng gì.

## 2. Khi nào component render lại

1. State của chính nó đổi.
2. **Cha** nó render.
3. Context nó đọc đổi.
4. Store ngoài nó subscribe đổi.

"Props đổi" không tự là nguyên nhân: props chỉ đổi vì cha đã render.

```jsx
function Parent() {
  const [n, setN] = useState(0);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{n}</button>
      <Child />   {/* không có props, không có state: vẫn render lại */}
    </>
  );
}
```

Con **không** render lại khi: được bọc `memo`/`PureComponent` và props bằng nhau; [React Compiler](13-performance-and-compiler.md) đã memo; hoặc element con được truyền từ ngoài vào nên cùng reference:

```jsx
function Parent({ children }) {
  const [n, setN] = useState(0);
  return (
    <div onClick={() => setN(n + 1)}>
      <Child />      {/* element tạo lại → render */}
      {children}     {/* cùng element object → React bỏ qua */}
    </div>
  );
}
```

Vì thế "đẩy state xuống" và "nâng nội dung lên" là hai cách tối ưu không cần memo.

## 3. Virtual DOM

Tên gọi cho cách mô tả UI bằng cây object JavaScript trong bộ nhớ (React element, và nội bộ là cây fiber).

Lợi ích:

- Viết UI **khai báo**, không tự thao tác DOM. Đây là lợi ích chính.
- Gom cập nhật (batching).
- Render ngắt được, ưu tiên được; render được trên server và native.

Virtual DOM **không** đương nhiên nhanh hơn thao tác DOM tối ưu bằng tay: tạo cây và so sánh cũng tốn CPU. Nó cho hiệu năng đủ tốt với code dễ bảo trì.

## 4. Thuật toán reconciliation

So hai cây tổng quát tối ưu tốn cỡ O(n³). React đạt O(n) nhờ giả định:

**a. Khác type → bỏ cả cây con.**

```jsx
{isEditing ? <div><Counter /></div> : <section><Counter /></section>}
// div → section: Counter cũ bị unmount, state mất
```

**b. Cùng type DOM → giữ node, chỉ cập nhật attribute đã đổi.**

```jsx
// trước
<input className="a" />
// sau: chỉ đổi class, giá trị đang gõ giữ nguyên
<input className="b" />
```

**c. Cùng type component → giữ instance và state, render lại với props mới.**

**d. Danh sách → ghép theo `key`** ([bài 5](05-lists-keys-and-conditional-rendering.md)).

React chỉ so các node **cùng cấp**; di chuyển node sang cha khác được coi là xoá và tạo mới.

Định danh của state là **vị trí trong cây + type + key**:

```jsx
// Hai vị trí khác nhau (ô 0 và ô 1) → mỗi Counter có state riêng, bị reset khi đổi
{isA && <Counter name="A" />}
{!isA && <Counter name="B" />}

// Cùng một vị trí → state được giữ khi đổi
{isA ? <Counter name="A" /> : <Counter name="B" />}
// Thêm key để tách
{isA ? <Counter key="A" name="A" /> : <Counter key="B" name="B" />}
```

Khai báo component bên trong component làm `type` đổi mỗi lần render, nên cây con bị dựng lại liên tục.

## 5. Fiber

Trước React 16, reconciler đệ quy đồng bộ: cây lớn chiếm main thread đến khi xong, input bị khựng. **Fiber** (React 16) viết lại thành cấu trúc dữ liệu tự quản lý thay cho call stack.

Mỗi component/DOM node có một **fiber**: object chứa type, key, props, danh sách hook, và ba con trỏ `child`, `sibling`, `return`.

```mermaid
flowchart TD
    App["App"] -- "child" --> Header["Header"]
    Header -- "sibling" --> Main["Main"]
    Main -- "child" --> List["List"]
    Header -- "return" --> App
```

- Duyệt bằng vòng lặp, xử lý **một fiber một lần** rồi có thể nhường main thread (scheduler dùng `MessageChannel` và kiểm tra thời gian, xem [event loop](../../02-languages/javascript/20-event-loop.md)).
- **Double buffering**: cây `current` đang hiển thị, cây `workInProgress` đang dựng. Commit xong thì đổi vai. Render bị bỏ dở không ảnh hưởng màn hình.
- State của hook nằm trên fiber dưới dạng danh sách liên kết, đó là lý do thứ tự gọi hook phải cố định.

Fiber là chi tiết cài đặt, không phải API.

## 6. Ưu tiên và lanes

React gán mỗi cập nhật một **lane** (bit mask biểu diễn mức ưu tiên).

| Mức (đơn giản hoá) | Ví dụ | Đặc điểm |
|---|---|---|
| Sync / discrete | click, gõ phím | Xử lý ngay, không ngắt |
| Continuous | scroll, kéo | Ưu tiên cao |
| Default | cập nhật sau `fetch`, timer | Bình thường |
| Transition | `startTransition` | Ngắt được, bị cập nhật khẩn chen ngang |
| Deferred / Idle | `useDeferredValue`, nội dung `<Activity>` ẩn | Thấp nhất |

Từ React 18 với `createRoot`, các tính năng concurrent được bật khi bạn dùng API tương ứng ([bài 12](12-concurrent-features.md)). Từ 19.3, các transition độc lập được render độc lập, transition chậm không chặn transition khác. Performance tracks (19.2) trong Chrome DevTools cho xem lane đang chạy.

## 7. Commit gồm những gì

Theo thứ tự rút gọn:

1. `getSnapshotBeforeUpdate`, `useInsertionEffect`.
2. Sửa DOM (chèn, cập nhật, xoá); gỡ ref và chạy cleanup layout effect.
3. Gắn ref, chạy `useLayoutEffect` và `componentDidMount/Update` (đồng bộ).
4. Browser paint.
5. Chạy `useEffect` (cleanup trước, setup sau).

`setState` trong bước 3 tạo một lần render đồng bộ nữa trước khi vẽ.

### Hydration

Với SSR, lần render đầu ở client không tạo DOM mà **gắn** fiber vào DOM có sẵn. Render client phải khớp HTML server. Xem [bài 15](15-server-rendering-and-server-components.md).

## 8. StrictMode

```jsx
<StrictMode><App /></StrictMode>
```

Chỉ ở development:

- Gọi **hai lần**: component, updater, reducer, hàm trong `useMemo` → lộ render không thuần.
- Chạy thêm cleanup/setup cho effect (và ref callback) khi mount → lộ cleanup thiếu.
- Cảnh báo API lỗi thời.

Đó là lý do `console.log` trong component in hai lần (DevTools có thể làm mờ lần thứ hai). Có thể bọc một phần cây thay vì cả app.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| "Props không đổi thì con không render" | Mặc định vẫn render |
| "Render là sửa DOM" | Render chỉ là tính toán |
| Đếm số lần render để làm logic | Không đáng tin (StrictMode, concurrent) |
| Đổi thẻ bọc theo điều kiện | Giữ cấu trúc cây ổn định để không mất state |
| Tối ưu render khi chưa đo | Đo bằng Profiler trước |

## Câu hỏi phỏng vấn

> [!question]- React so hai cây thế nào?
> So cùng cấp; khác type thì thay cả cây con; cùng type thì giữ và cập nhật; danh sách ghép theo key. Độ phức tạp O(n).

> [!question]- Fiber giải quyết vấn đề gì?
> Render đệ quy đồng bộ không ngắt được. Fiber chia thành đơn vị công việc có ưu tiên, tạm dừng, tiếp tục, bỏ dở được.

> [!question]- Vì sao commit không ngắt được?
> Để người dùng không thấy DOM cập nhật một nửa.

> [!question]- Cha render thì con có render không?
> Có, trừ khi memo (tay hoặc compiler) và props bằng nhau, hoặc element con được truyền từ ngoài.

## Tham khảo

- [Render and Commit](https://react.dev/learn/render-and-commit)
- [Preserving and Resetting State](https://react.dev/learn/preserving-and-resetting-state)
- [StrictMode](https://react.dev/reference/react/StrictMode)
- [React Fiber Architecture (ghi chú của Andrew Clark)](https://github.com/acdlite/react-fiber-architecture)

---

- Bài trước: [Context và reducer](10-context-and-reducer.md)
- Bài sau: [Concurrent features](12-concurrent-features.md)
