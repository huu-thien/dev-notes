---
title: "Class component và lifecycle (code cũ)"
status: done
---

# Class component và lifecycle (code cũ)

> [!summary] Tóm tắt 30 giây
> - Class component vẫn được hỗ trợ ở React 19 nhưng **không khuyến nghị cho code mới**.
> - Ba giai đoạn: **mounting → updating → unmounting**.
> - `this.setState` **merge nông** vào state; `useState` thì **thay thế**.
> - Ba method `componentWillMount/ReceiveProps/Update` chỉ còn tên `UNSAFE_`.

## Mục lục

- [1. Cấu trúc một class component](#1-cấu-trúc-một-class-component)
- [2. setState](#2-setstate)
- [3. this](#3-this)
- [4. Lifecycle](#4-lifecycle)
- [5. PureComponent và shouldComponentUpdate](#5-purecomponent-và-shouldcomponentupdate)
- [6. API bị xoá ở React 19](#6-api-bị-xoá-ở-react-19)
- [7. Chuyển sang hook](#7-chuyển-sang-hook)

## 1. Cấu trúc một class component

```jsx
import { Component } from 'react';

class UserProfile extends Component {
  static defaultProps = { showEmail: false };   // class vẫn hỗ trợ

  state = { user: null, error: null };

  componentDidMount() { this.load(); }

  componentDidUpdate(prevProps) {
    if (prevProps.userId !== this.props.userId) this.load();   // luôn có điều kiện
  }

  componentWillUnmount() { this.controller?.abort(); }

  async load() {
    this.controller?.abort();
    this.controller = new AbortController();
    try {
      const res = await fetch(`/api/users/${this.props.userId}`, { signal: this.controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.setState({ user: await res.json(), error: null });
    } catch (error) {
      if (error.name !== 'AbortError') this.setState({ error });
    }
  }

  render() {
    const { user, error } = this.state;
    if (error) return <p role="alert">{error.message}</p>;
    return user ? <h1>{user.name}</h1> : <p>Đang tải…</p>;
  }
}
```

## 2. setState

```js
this.setState({ count: 1 });                               // merge nông: giữ các key khác
this.setState((state, props) => ({ count: state.count + props.step }));
this.setState({ open: true }, () => console.log('đã cập nhật'));  // callback sau commit
```

- Không gán `this.state.x = ...` (trừ khởi tạo trong constructor/field).
- Được gom batch; `this.state` ngay sau lời gọi vẫn cũ. Giá trị mới phụ thuộc giá trị cũ thì dùng dạng hàm.
- Merge chỉ một cấp: object lồng phải tự copy.
- `forceUpdate()` ép render, hiếm khi đúng đắn.

## 3. this

```jsx
class Toggle extends Component {
  state = { on: false };

  // ❌ method thường truyền làm handler sẽ mất this
  handleBad() { this.setState({ on: true }); }

  // ✅ arrow function trong class field
  handleClick = () => this.setState((s) => ({ on: !s.on }));

  render() {
    return <button onClick={this.handleClick}>{String(this.state.on)}</button>;
  }
}
```

Cách khác: `this.handleBad = this.handleBad.bind(this)` trong constructor. Quy tắc [`this`](../../02-languages/javascript/07-this-binding.md).

Class luôn đọc `this.props` **mới nhất** (instance bị sửa), còn closure của function component giữ giá trị của lần render đó.

## 4. Lifecycle

![Sơ đồ lifecycle của React class component](attachments/life-circle.webp)

| Giai đoạn | Thứ tự |
|---|---|
| Mounting | `constructor` → `static getDerivedStateFromProps` → `render` → cập nhật DOM → `componentDidMount` |
| Updating | `getDerivedStateFromProps` → `shouldComponentUpdate` → `render` → `getSnapshotBeforeUpdate` → cập nhật DOM → `componentDidUpdate` |
| Unmounting | `componentWillUnmount` |
| Lỗi | `getDerivedStateFromError` → `componentDidCatch` |

| Method | Dùng để |
|---|---|
| `constructor` | Khởi tạo state, bind. Phải gọi `super(props)` |
| `getDerivedStateFromProps` | Suy state từ props (hiếm khi cần) |
| `componentDidMount` | Gọi API, subscribe, đo DOM |
| `getSnapshotBeforeUpdate` | Đọc DOM trước khi đổi (vị trí scroll), giá trị trả về vào `didUpdate` |
| `componentDidUpdate(prevProps, prevState, snapshot)` | Phản ứng với thay đổi |
| `componentWillUnmount` | Huỷ timer, listener, request |

```jsx
getSnapshotBeforeUpdate(prevProps) {
  if (prevProps.messages.length < this.props.messages.length) {
    const list = this.listRef.current;
    return list.scrollHeight - list.scrollTop;
  }
  return null;
}
componentDidUpdate(prevProps, prevState, snapshot) {
  if (snapshot !== null) {
    const list = this.listRef.current;
    list.scrollTop = list.scrollHeight - snapshot;
  }
}
```

> [!warning] Method không an toàn
> `UNSAFE_componentWillMount`, `UNSAFE_componentWillReceiveProps`, `UNSAFE_componentWillUpdate`: có thể bị gọi nhiều lần khi render bị ngắt, dễ gây bug. Tên không có `UNSAFE_` đã deprecated.

StrictMode mount → unmount → mount cả class component ở dev.

## 5. PureComponent và shouldComponentUpdate

`shouldComponentUpdate(nextProps, nextState, nextContext)` chạy trước `render` khi update; trả `false` thì bỏ qua `render`, `getSnapshotBeforeUpdate`, `componentDidUpdate`. Mặc định `true`. Không được gọi ở lần mount và khi `forceUpdate`. Chỉ để tối ưu, không phải để đảm bảo logic.

```jsx
class Row extends Component {
  shouldComponentUpdate(nextProps) { return nextProps.item !== this.props.item; }
  render() { return <li>{this.props.item.name}</li>; }
}
```

`PureComponent` cài sẵn so sánh shallow cho props **và state**.

| Class | Function |
|---|---|
| `PureComponent` | `memo` |
| `shouldComponentUpdate` | `arePropsEqual` (ngược nghĩa: `true` là bỏ qua) |

## 6. API bị xoá ở React 19

| Đã xoá | Thay bằng |
|---|---|
| String ref `ref="input"` | `createRef()` hoặc ref callback |
| Legacy context (`contextTypes`, `getChildContext`) | `createContext` + `static contextType` |
| `propTypes` (bị bỏ qua) | TypeScript |
| `ReactDOM.findDOMNode` | Ref |
| `ReactDOM.render`, `unmountComponentAtNode` | `createRoot` |

```jsx
class Field extends Component {
  static contextType = ThemeContext;
  inputRef = createRef();
  render() { return <input ref={this.inputRef} className={this.context} />; }
}
```

## 7. Chuyển sang hook

| Class | Function |
|---|---|
| `this.state` / `setState` | `useState`, `useReducer` |
| `didMount` + `willUnmount` | `useEffect` có cleanup |
| `didUpdate` so props | `useEffect` với deps, hoặc xử lý trong handler |
| `getSnapshotBeforeUpdate` | Chưa có hook tương đương |
| `shouldComponentUpdate` | `memo` |
| Instance field | `useRef` |
| `contextType` | `useContext` |
| `componentDidCatch` | Vẫn cần class |

Không có ánh xạ một-một: đừng dịch từng method, hãy tách theo từng việc cần đồng bộ ([effects](08-effects.md)). Không cần viết lại class đang chạy tốt.

## Câu hỏi phỏng vấn

> [!question]- setState của class khác setter của useState?
> Class merge nông và có callback sau commit; hook thay thế giá trị, không callback.

> [!question]- Gọi API ở lifecycle nào?
> `componentDidMount` (và `componentDidUpdate` khi tham số đổi), huỷ ở `componentWillUnmount`. Không gọi trong `constructor` hay `render`.

## Tham khảo

- [Component (class API)](https://react.dev/reference/react/Component)
- [PureComponent](https://react.dev/reference/react/PureComponent)
- [React 19 Upgrade Guide](https://react.dev/blog/2024/04/25/react-19-upgrade-guide)

---

- Bài trước: [Testing](19-testing.md)
- Bài sau: [Câu hỏi phỏng vấn](21-interview-questions.md)
