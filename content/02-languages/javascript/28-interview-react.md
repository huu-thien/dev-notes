---
title: "Câu hỏi phỏng vấn React, Redux và HTTP client"
status: done
---

# Câu hỏi phỏng vấn React, Redux và HTTP client

> [!summary] Tóm tắt 30 giây
> - **Props** là đầu vào từ cha (chỉ đọc); **state** là bộ nhớ của component.
> - Cha render lại thì con **mặc định render lại**, dù props không đổi; `memo` hoặc React Compiler để bỏ qua.
> - Render không đồng nghĩa sửa DOM: React so cây mới với cũ rồi chỉ commit phần khác.
> - Redux ngày nay viết bằng **Redux Toolkit**; lấy dữ liệu ưu tiên RTK Query.
> - Phiên bản tại thời điểm viết (12/2026): React 19.3, Zustand 5, Redux Toolkit 2.

## Mục lục

- [1. State và props](#1-state-và-props)
- [2. Lifecycle](#2-lifecycle)
- [3. shouldComponentUpdate, PureComponent, memo](#3-shouldcomponentupdate-purecomponent-memo)
- [4. Khi nào component render lại](#4-khi-nào-component-render-lại)
- [5. Virtual DOM](#5-virtual-dom)
- [6. Redux](#6-redux)
- [7. Redux Toolkit](#7-redux-toolkit)
- [8. Thunk, saga, listener](#8-thunk-saga-listener)
- [9. Zustand](#9-zustand)
- [10. fetch và Axios](#10-fetch-và-axios)
- [11. Câu hỏi nhanh](#11-câu-hỏi-nhanh)

## 1. State và props

| | State | Props |
|---|---|---|
| Ai sở hữu | Chính component | Component cha |
| Component nhận sửa được? | Qua setter (`setState`) | Không (chỉ đọc) |
| Thay đổi dẫn đến | Lên lịch render lại | Cha render lại và truyền giá trị mới |
| Kiểu | Giá trị bất kỳ | Một object chứa các giá trị được truyền |

State không nhất thiết là object: `useState(0)` hợp lệ. Đổi props **không tự** gây render; nguyên nhân gốc là state ở đâu đó phía trên (hoặc context/store) thay đổi.

```jsx
function Counter({ step }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((c) => c + step)}>{count}</button>;
}
```

- Setter không đổi `count` ngay; giá trị mới có ở lần render sau.
- Không sửa trực tiếp object/array trong state; React so bằng `Object.is`.
- Giá trị suy ra được thì tính khi render, đừng lưu thêm state.

## 2. Lifecycle

![Sơ đồ lifecycle của React class component](../../03-frontend/interview/attachments/life-circle.webp)

Ba giai đoạn: **mounting**, **updating**, **unmounting**.

| Giai đoạn | Thứ tự method của class component |
|---|---|
| Mounting | `constructor` → `static getDerivedStateFromProps` → `render` → React cập nhật DOM → `componentDidMount` |
| Updating | `getDerivedStateFromProps` → `shouldComponentUpdate` → `render` → `getSnapshotBeforeUpdate` → cập nhật DOM → `componentDidUpdate` |
| Unmounting | `componentWillUnmount` |

- `componentDidMount`: gọi API, subscribe, đo DOM.
- `componentDidUpdate(prevProps, prevState)`: phản ứng với thay đổi; `setState` ở đây phải có điều kiện để tránh lặp vô hạn.
- `componentWillUnmount`: hủy timer, listener, request.

> [!warning] Ba method cũ
> `componentWillMount`, `componentWillReceiveProps`, `componentWillUpdate` đã đổi tên thành `UNSAFE_*`; tên cũ bị deprecate và sẽ ngừng hoạt động ở một bản major sau. Không dùng cho code mới.

Function component dùng hook:

```jsx
useEffect(() => {
  const ac = new AbortController();
  fetch(`/users/${id}`, { signal: ac.signal })
    .then((r) => r.json())
    .then(setUser)
    .catch((e) => { if (e.name !== 'AbortError') setError(e); });
  return () => ac.abort();
}, [id]);
```

Nghĩ theo **đồng bộ hóa** chứ không theo lifecycle: effect mô tả cách nối với hệ thống ngoài, cleanup chạy trước lần effect kế tiếp và khi unmount. Ở development, `StrictMode` gắn rồi gỡ rồi gắn lại để lộ cleanup còn thiếu.

## 3. shouldComponentUpdate, PureComponent, memo

`shouldComponentUpdate(nextProps, nextState, nextContext)` được gọi trước `render` khi update. Trả `false` thì bỏ qua `render`, `getSnapshotBeforeUpdate`, `componentDidUpdate`. Mặc định là `true`. Nó **không** được gọi ở lần mount đầu và khi dùng `forceUpdate`. Đây là tối ưu hiệu năng, không phải cơ chế để đảm bảo logic.

```jsx
class Row extends React.Component {
  shouldComponentUpdate(nextProps) {
    return nextProps.item !== this.props.item;
  }
  render() { return <li>{this.props.item.name}</li>; }
}
```

**`PureComponent`** cài sẵn `shouldComponentUpdate` bằng **shallow comparison** của props và state: so từng thuộc tính cấp đầu bằng `Object.is`, không so nội dung bên trong object.

| Class | Function |
|---|---|
| `PureComponent` | `React.memo(Component)` |
| `shouldComponentUpdate` | tham số thứ hai `arePropsEqual` của `memo` |

```jsx
const Row = memo(function Row({ item, onSelect }) {
  return <li onClick={() => onSelect(item.id)}>{item.name}</li>;
});

// ❌ mỗi render tạo hàm và object mới → memo vô dụng
<Row item={{ ...item }} onSelect={(id) => select(id)} />
// ✅
const onSelect = useCallback((id) => select(id), []);
<Row item={item} onSelect={onSelect} />
```

**React Compiler** (v1.0 ổn định từ 10/2025) tự thêm memoization ở bước build, giảm nhu cầu viết `memo`, `useMemo`, `useCallback` bằng tay khi code tuân thủ Rules of React.

## 4. Khi nào component render lại

> [!question]- Cha có state, con không có state hay props. Cha render lại thì con có render lại không?
> **Có**, mặc định. Khi một component render, React render cả các component con mà nó tạo element, không quan tâm props có đổi.
> Không render lại nếu: con được bọc `memo`/`PureComponent` và props bằng nhau; React Compiler đã memo; hoặc element con được truyền từ ngoài vào (`children`) nên cùng một reference.

```jsx
function Parent({ children }) {
  const [n, setN] = useState(0);
  return (
    <div onClick={() => setN(n + 1)}>
      <Child />      {/* render lại mỗi lần n đổi */}
      {children}     {/* không render lại: element tạo ở ngoài */}
    </div>
  );
}
```

Nguyên nhân khiến component render: state của nó đổi, cha render, context nó đọc đổi, external store nó subscribe đổi.

## 5. Virtual DOM

**Virtual DOM** là mô tả giao diện dưới dạng cây object JavaScript (React element). Khi state đổi:

```mermaid
flowchart LR
    T["Trigger: setState"] --> R["Render: gọi component, tạo cây mới"]
    R --> D["Reconciliation: so với cây cũ"]
    D --> C["Commit: chỉ sửa phần DOM khác"]
```

Lý do dùng:

- Viết UI **khai báo**: mô tả kết quả, không tự thao tác DOM từng bước. Đây là lợi ích chính.
- Gom nhiều cập nhật (**automatic batching** từ React 18, cả trong promise và timeout).
- Render có thể ngắt và ưu tiên (concurrent rendering), render được trên server và native.

Virtual DOM **không** đương nhiên nhanh hơn thao tác DOM tối ưu bằng tay; diff cũng tốn CPU. Nó cho hiệu năng đủ tốt với code dễ bảo trì.

Thuật toán so sánh giả định: element khác **type** thì dựng lại cả cây con; danh sách dựa vào **`key`**.

```jsx
{todos.map((t) => <Todo key={t.id} todo={t} />)}   // ✅ key ổn định
{todos.map((t, i) => <Todo key={i} todo={t} />)}   // ❌ sai state khi chèn, xóa, sắp xếp
```

**JSX** là cú pháp được biên dịch thành lời gọi tạo element; không bắt buộc nhưng dễ đọc.

## 6. Redux

Ba phần: **View**, **Action**, **Store**.

```mermaid
flowchart LR
    V["View"] -- "dispatch(action)" --> M["Middleware"]
    M --> R["Reducer"]
    R -- "state mới" --> S["Store"]
    S -- "subscribe, selector" --> V
```

- **Action**: object thường có `type`, thường kèm `payload`.
- **Reducer**: pure function `(state, action) => state mới`, không gọi API, không sửa state cũ.
- **Store**: giữ state, có `dispatch`, `getState`, `subscribe`. `dispatch` là method của store (không có thành phần "Dispatcher" riêng như Flux); middleware chen giữa `dispatch` và reducer.

Luồng: người dùng click → dispatch action → middleware → reducer tính state mới → selector báo component liên quan → re-render.

## 7. Redux Toolkit

Redux thuần gặp 3 vấn đề: cấu hình store phức tạp, phải thêm nhiều package, quá nhiều boilerplate. **Redux Toolkit (RTK)** là cách viết Redux được khuyến nghị chính thức; `createStore` bị đánh dấu deprecated (vẫn chạy) để hướng người dùng sang `configureStore`.

| Redux thuần | Redux Toolkit |
|---|---|
| Viết action type, action creator, reducer riêng | `createSlice` sinh tự động |
| `createStore` + tự ghép middleware, DevTools | `configureStore` bật sẵn thunk và DevTools |
| Tự copy bất biến (spread, `Object.assign`) | **Immer**: viết "sửa trực tiếp" trong reducer |
| Tự quản lý loading/error khi fetch | RTK Query, `createAsyncThunk` |

```js
import { configureStore, createSlice } from '@reduxjs/toolkit';

const counter = createSlice({
  name: 'counter',
  initialState: { value: 0 },
  reducers: {
    add(state, action) { state.value += action.payload; }, // Immer tạo bản mới
  },
});

export const { add } = counter.actions;
export const store = configureStore({ reducer: { counter: counter.reducer } });
store.dispatch(add(2));
console.log(store.getState().counter.value); // 2
```

Kiểu "sửa trực tiếp" chỉ hợp lệ bên trong `createSlice`/`createReducer`.

## 8. Thunk, saga, listener

**Redux Thunk** là middleware cho phép dispatch một **hàm** thay vì object. Hàm nhận `dispatch`, `getState` và làm việc bất đồng bộ. Action creator trả về hàm đó gọi là thunk.

```js
const fetchUser = (id) => async (dispatch) => {
  dispatch({ type: 'user/pending' });
  try {
    const res = await fetch(`/users/${id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    dispatch({ type: 'user/fulfilled', payload: await res.json() });
  } catch (e) {
    dispatch({ type: 'user/rejected', error: e.message });
  }
};
```

**Redux Saga** là middleware quản lý **side effect** (gọi API, timer, việc bất đồng bộ) bằng **generator**. Saga không tự thực hiện mà `yield` các **effect** (object mô tả), middleware thực thi, nhờ vậy test dễ.

| Khái niệm | Vai trò |
|---|---|
| Saga | Hàm generator chứa logic side effect |
| Effect | `call` (gọi hàm), `put` (dispatch), `take` (chờ action), `select` |
| Watcher saga | Theo dõi action (`takeEvery`, `takeLatest`) |
| Worker saga | Làm việc thật khi watcher kích hoạt |

```js
import { call, put, takeLatest } from 'redux-saga/effects';

function* loadUser(action) {
  try {
    const user = yield call(api.getUser, action.payload);
    yield put({ type: 'user/fulfilled', payload: user });
  } catch (e) {
    yield put({ type: 'user/rejected', error: e.message });
  }
}

export function* watchUser() {
  yield takeLatest('user/requested', loadUser);
}
```

Tài liệu Redux hiện khuyên: lấy dữ liệu dùng **RTK Query** (không dùng saga cho việc này); logic phản ứng theo action dùng **RTK listener middleware**; chỉ dùng saga khi listener không đáp ứng được.

## 9. Zustand

Thư viện state nhỏ, API dạng hook, không cần Provider, không phụ thuộc Redux hay Context.

```js
// userStore.js
import { create } from 'zustand';

const empty = { id: null, username: '', email: '' };

export const useUserStore = create((set) => ({
  user: empty,
  setUser: (patch) => set((state) => ({ user: { ...state.user, ...patch } })),
  clearUser: () => set({ user: empty }),
}));
```

```jsx
// Profile.jsx
import { useState } from 'react';
import { useUserStore } from './userStore';

export default function Profile() {
  const user = useUserStore((s) => s.user);
  const setUser = useUserStore((s) => s.setUser);
  const clearUser = useUserStore((s) => s.clearUser);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');

  return (
    <div>
      <p>ID: {user.id}</p>
      <p>Username: {user.username}</p>
      <p>Email: {user.email}</p>
      <input placeholder="New Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <input placeholder="New Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button onClick={() => setUser({ username, email })}>Update Profile</button>
      <button onClick={clearUser}>Clear Profile</button>
    </div>
  );
}
```

Chọn bằng **selector**: `useUserStore()` không selector làm component render khi bất kỳ phần nào của store đổi. Selector trả object mới mỗi lần thì bọc `useShallow`.

## 10. fetch và Axios

| | `fetch` | Axios |
|---|---|---|
| Có sẵn | Browser và Node 18+ | Phải cài |
| JSON | Tự `JSON.stringify`, gọi `res.json()` | Tự chuyển |
| HTTP 4xx/5xx | **Không** reject, phải kiểm tra `res.ok` | Reject mặc định |
| Hủy | `AbortController` | `AbortController` (`signal`) |
| Timeout | `AbortSignal.timeout(ms)` | Option `timeout` |
| Interceptor | Tự viết wrapper | Có sẵn |
| Tiến độ upload | Không có API tiện dụng | `onUploadProgress` (XHR, Node) |

```js
async function getJson(url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

`fetch` **có** hỗ trợ hủy. Axios tiện hơn ở interceptor, cấu hình chung và xử lý lỗi; có thể chọn adapter `fetch` (`adapter: 'fetch'`).

**Một request Axios gồm gì?** Cần phân biệt **config** và **HTTP header**:

| Config | Đi vào đâu trên HTTP |
|---|---|
| `url`, `baseURL` | Request URL |
| `method` | Request line |
| `params` | Query string |
| `headers` | Header |
| `data` | Body (POST, PUT, PATCH) |
| `auth` | Tạo header `Authorization: Basic ...` |
| `timeout`, `responseType`, `signal` | Chỉ điều khiển client, không gửi đi |

Header thường thấy: `Accept: application/json, text/plain, */*`; `Content-Type` khi có body (tự đặt theo kiểu `data`). `Authorization` **không** có mặc định, bạn tự thêm, thường qua interceptor:

```js
const api = axios.create({ baseURL: '/api', timeout: 5000 });
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

Browser tự thêm `Cookie`, `User-Agent`, `Origin` theo quy tắc của nó.

## 11. Câu hỏi nhanh

> [!question]- Mutable và immutable liên quan gì đến React?
> React và Redux phát hiện thay đổi bằng so reference. Sửa tại chỗ giữ nguyên reference nên UI không cập nhật; phải tạo bản mới (`[...list, item]`, `{ ...obj }`, `toSorted`).

> [!question]- `useEffect` khác `useLayoutEffect`?
> `useLayoutEffect` chạy đồng bộ sau khi sửa DOM, trước khi browser vẽ (dùng để đo layout). `useEffect` thường chạy sau khi vẽ.

> [!question]- Khi nào dùng Context, khi nào Redux/Zustand?
> Context hợp dữ liệu ít đổi (theme, người dùng). Mọi consumer render lại khi value đổi, nên state đổi nhiều nên dùng store có selector.

> [!question]- Dữ liệu từ server nên để đâu?
> Dùng thư viện quản lý server state (TanStack Query, RTK Query) lo cache, refetch, loading, lỗi; store client chỉ giữ state của UI.

## Tham khảo

- [React: Render and commit](https://react.dev/learn/render-and-commit)
- [React: Component (class API)](https://react.dev/reference/react/Component)
- [React Compiler](https://react.dev/learn/react-compiler)
- [Redux: Side effects approaches](https://redux.js.org/usage/side-effects-approaches)
- [Zustand](https://github.com/pmndrs/zustand)
- [Axios](https://axios.rest)

---

- Trước đó: [Câu hỏi phỏng vấn JavaScript](27-interview-questions.md)
