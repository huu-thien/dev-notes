---
title: "Câu hỏi phỏng vấn React, Redux và HTTP client"
status: done
---

# Câu hỏi phỏng vấn React, Redux và HTTP client

> [!summary] Tóm tắt
> - **Props** là đầu vào từ cha, chỉ đọc; **state** là bộ nhớ của component, được React giữ giữa các lần render. Mỗi lần render, component là một lời gọi hàm nhận snapshot state của lần đó.
> - Cha render lại thì con **mặc định render lại**, dù props không đổi. `memo` bỏ qua được khi props giữ nguyên reference; React Compiler tự làm việc này ở bước build.
> - Render là tính toán cây mới, không đụng DOM. React so cây mới với cây cũ (reconciliation) rồi chỉ commit phần khác. Vì render có thể bị bỏ đi hoặc chạy lại, nó phải thuần.
> - Hooks được lưu theo **thứ tự gọi**, không theo tên. Đó là lý do luật Hooks tồn tại: không gọi hook trong `if`, vòng lặp, hay sau `return` sớm.
> - Redux ngày nay viết bằng **Redux Toolkit**; lấy dữ liệu từ server ưu tiên RTK Query hoặc TanStack Query.
> - Phiên bản thư viện: chưa xác minh trong bài này. Không truy cập được registry npm từ môi trường viết, nên không ghi số phiên bản cụ thể.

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

Vì sao state cần tồn tại riêng? Hàm component chạy lại mỗi lần render, nên mọi biến thường bị tạo mới và mất. React giữ state trong một cấu trúc gắn với component instance trên cây (fiber), và `useState` trả về giá trị đã lưu ở vị trí đó. Setter không sửa biến hiện tại; nó lưu giá trị mới và lên lịch một lần render khác.

```jsx
function Counter({ step }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((c) => c + step)}>{count}</button>;
}
```

Hệ quả cơ chế quan trọng nhất là **mỗi lần render có snapshot state riêng**. Handler được tạo trong một lần render "nhìn thấy" `count` của lần đó, và đó là nguồn của lỗi stale closure:

```jsx
function Counter() {
  const [count, setCount] = useState(0);
  const incBad = () => { setCount(count + 1); setCount(count + 1); setCount(count + 1); };
  const incGood = () => { setCount((c) => c + 1); setCount((c) => c + 1); setCount((c) => c + 1); };
  // count = 0: incBad đặt 1 ba lần, kết quả 1. incGood đặt 0+1, rồi 1+1, rồi 2+1, kết quả 3.
  return <>{count}<button onClick={incBad}>bad</button><button onClick={incGood}>good</button></>;
}
```

Setter nhận hàm (updater) được xếp hàng và chạy lần lượt với giá trị mới nhất, nên dùng updater khi giá trị mới phụ thuộc giá trị cũ. Setter không đổi `count` ngay trong lần render hiện tại; giá trị mới chỉ xuất hiện ở lần render sau.

Ba quy tắc thực tế rút ra từ cơ chế này:

- Không sửa trực tiếp object hay array trong state. React so sánh bằng `Object.is` trên reference, nên sửa tại chỗ không đổi reference và React không render lại.
- Giá trị suy ra được từ props hoặc state khác thì tính khi render, đừng lưu thêm state. Lưu bản sao vào state tạo ra hai nguồn sự thật có thể lệch nhau.
- Đổi props không tự gây render. Nguyên nhân gốc luôn là state ở đâu đó phía trên (hoặc context, store) đổi và cha render lại.

## 2. Lifecycle

![Sơ đồ lifecycle của React class component](../../03-frontend/react/attachments/life-circle.webp)

Ba giai đoạn: **mounting** (tạo instance và DOM lần đầu), **updating** (render lại vì props, state hoặc context đổi), và **unmounting** (gỡ khỏi cây).

| Giai đoạn | Thứ tự method của class component |
|---|---|
| Mounting | `constructor` → `static getDerivedStateFromProps` → `render` → React cập nhật DOM → `componentDidMount` |
| Updating | `getDerivedStateFromProps` → `shouldComponentUpdate` → `render` → `getSnapshotBeforeUpdate` → cập nhật DOM → `componentDidUpdate` |
| Unmounting | `componentWillUnmount` |

- `componentDidMount`: gọi API, subscribe, đo DOM. Lúc này DOM đã tồn tại.
- `componentDidUpdate(prevProps, prevState)`: phản ứng với thay đổi. `setState` ở đây phải có điều kiện so sánh với giá trị trước, nếu không nó tự kích hoạt render và lặp vô hạn.
- `componentWillUnmount`: hủy timer, listener, request. Bỏ sót ở đây là nguồn của leak đã nêu trong [bài bộ nhớ](23-memory-gc.md#4-các-kiểu-memory-leak).

> [!warning] Ba method cũ
> `componentWillMount`, `componentWillReceiveProps`, `componentWillUpdate` được đổi tên thành `UNSAFE_*` để cảnh báo, và tên cũ bị deprecate. Chúng không dùng cho code mới; chi tiết hành vi theo phiên bản React cần kiểm tra trong tài liệu của bản đang dùng.

Function component không có lifecycle method. Thay vào đó là hook `useEffect`, và cách nghĩ khác: effect không phải "sự kiện khi mount" mà là **đồng bộ hóa** component với một hệ thống bên ngoài.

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

Cơ chế cần nhớ: React chạy effect sau khi commit, và trước khi chạy effect mới (khi `id` đổi), nó chạy cleanup của effect cũ. Cleanup cũng chạy khi unmount. Vì vậy `ac.abort()` ở đây hủy request của `id` cũ trước khi request của `id` mới bắt đầu, và response cũ không thể ghi đè state mới. Mảng phụ thuộc `[id]` là khai báo: React so sánh từng phần tử bằng `Object.is`, và nếu có khác biệt thì effect chạy lại.

Ở môi trường development, `StrictMode` mount, unmount, rồi mount lại mọi component ngay lập tức. Mục đích là để lộ cleanup còn thiếu: nếu effect không hủy đúng, lỗi xuất hiện ngay khi phát triển thay vì trên production.

## 3. shouldComponentUpdate, PureComponent, memo

`shouldComponentUpdate(nextProps, nextState, nextContext)` được gọi trước `render` khi update. Trả `false` thì React bỏ qua `render`, `getSnapshotBeforeUpdate`, và `componentDidUpdate`. Mặc định là `true`. Nó **không** được gọi ở lần mount đầu và khi dùng `forceUpdate`. Đây là tối ưu hiệu năng, không phải cơ chế để đảm bảo logic: nếu so sánh sai, UI sẽ không cập nhật.

```jsx
class Row extends React.Component {
  shouldComponentUpdate(nextProps) {
    return nextProps.item !== this.props.item;
  }
  render() { return <li>{this.props.item.name}</li>; }
}
```

**`PureComponent`** cài sẵn `shouldComponentUpdate` bằng **shallow comparison**: so từng thuộc tính cấp đầu của props và state bằng `Object.is`, không so nội dung bên trong object. Nếu bạn truyền một object mới với nội dung giống hệt, nó vẫn khác reference và component vẫn render lại.

| Class | Function |
|---|---|
| `PureComponent` | `React.memo(Component)` |
| `shouldComponentUpdate` | tham số thứ hai `arePropsEqual` của `memo` |

```jsx
const Row = memo(function Row({ item, onSelect }) {
  return <li onClick={() => onSelect(item.id)}>{item.name}</li>;
});

// ❌ mỗi render tạo hàm và object mới → props luôn khác reference → memo vô dụng
<Row item={{ ...item }} onSelect={(id) => select(id)} />
// ✅ giữ reference ổn định
const onSelect = useCallback((id) => select(id), []);
<Row item={item} onSelect={onSelect} />
```

Lý do `useCallback` có tác dụng là reference của hàm chỉ đổi khi phụ thuộc đổi. Ở ví dụ trên, `select` là hàm ổn định nên mảng phụ thuộc rỗng là đủ. Nếu `select` đọc state, phải đưa nó vào mảng phụ thuộc, hoặc dùng `setState` dạng updater để tránh.

**React Compiler** (v1.0 ổn định từ tháng 10/2025 theo ghi nhận của bài viết này) phân tích code lúc build, tự thêm memoization ở chỗ an toàn, nên giảm nhu cầu viết `memo`, `useMemo`, `useCallback` bằng tay. Điều kiện là code tuân thủ Rules of React (render thuần, không sửa biến ngoài trong render). Code vi phạm quy tắc sẽ không được tối ưu.

## 4. Khi nào component render lại

Render nghĩa là React gọi hàm component để lấy element mới. Mỗi element là object mô tả giao diện. Có ba nguyên nhân chính khiến một component được gọi: state của nó đổi, context nó đọc đổi, hoặc cha render lại và tạo element mới cho nó.

> [!question]- Cha có state, con không có state hay props. Cha render lại thì con có render lại không?
> **Có**, mặc định. Khi cha render, nó tạo lại các element con trong JSX. Element mới là object mới, nên React không có lý do để bỏ qua; con được gọi lại dù props có giống hệt.
> Không render lại nếu: con được bọc `memo`/`PureComponent` và props bằng nhau theo `Object.is`; React Compiler đã memo; hoặc element con được tạo ở ngoài rồi truyền vào như `children`. Trường hợp cuối là cơ chế tinh tế hơn: element `children` được tạo bởi cha của cha, nên khi state ở giữa đổi, element đó vẫn là cùng một object, và React thấy reference không đổi nên bỏ qua.

```jsx
function Parent({ children }) {
  const [n, setN] = useState(0);
  return (
    <div onClick={() => setN(n + 1)}>
      <Child />      {/* render lại mỗi lần n đổi */}
      {children}     {/* không render lại: element tạo ở ngoài Parent */}
    </div>
  );
}
```

Đây là lý do pattern "nâng nội dung lên" (truyền `children` hoặc element qua prop) là cách tối ưu render hiệu quả: nội dung nặng được tạo ở tầng không đổi state.

Context là nguyên nhân render lại ít được chú ý. Khi `value` của Provider đổi (so bằng `Object.is`), **mọi** consumer render lại, kể cả consumer không dùng phần vừa đổi, và dù chúng bọc `memo`. Vì vậy context hợp với dữ liệu ít đổi; dữ liệu đổi thường xuyên nên đi qua store có selector.

## 5. Virtual DOM

Virtual DOM là cách gọi thường gặp để mô tả cơ chế này: giao diện được biểu diễn bằng cây object JavaScript, và React so cây mới với cây cũ để tìm thay đổi. Trong thực tế, React hiện đại dùng **fiber tree**, một cấu trúc nội bộ với một fiber cho mỗi component instance, chứa state, hook, và liên kết tới fiber con và anh em. Chi tiết nội bộ của fiber thay đổi theo phiên bản; cơ chế hai pha dưới đây là phần ổn định để trả lời phỏng vấn.

```mermaid
flowchart LR
    T["Trigger: setState"] --> R["Render: gọi component, tạo cây mới"]
    R --> D["Reconciliation: so với cây cũ"]
    D --> C["Commit: chỉ sửa phần DOM khác"]
```

Render và commit là hai pha tách biệt, và sự tách này quyết định nhiều hành vi:

- **Render pha**: gọi các component, tính element và fiber mới. Không được thay đổi DOM, không được đọc hay ghi biến bên ngoài. Vì không có tác dụng phụ, React có thể chạy lại, bỏ đi, hoặc tạm dừng pha này (concurrent rendering). Đó là lý do component phải là hàm thuần với props và state.
- **Commit pha**: áp dụng thay đổi vào DOM, chạy layout effect (`useLayoutEffect`) đồng bộ, rồi lên lịch effect thường (`useEffect`) chạy sau khi browser vẽ.

Reconciliation so khớp hai cây theo quy tắc đơn giản. Hai element cùng **type** (cùng tag hoặc cùng component) ở cùng vị trí thì React giữ instance và chỉ cập nhật props. Khác type thì React unmount cả cây con cũ, rồi mount cây mới, và toàn bộ state bên dưới mất. Trong danh sách, React không thể đoán phần tử nào là "cùng một" nếu chỉ dựa vào vị trí, nên dùng **`key`**.

```jsx
{todos.map((t) => <Todo key={t.id} todo={t} />)}   // ✅ key ổn định theo dữ liệu
{todos.map((t, i) => <Todo key={i} todo={t} />)}   // ❌ key theo vị trí
```

Lỗi của key theo vị trí cụ thể như sau. Giả sử mỗi `Todo` có một ô input giữ text nhập dở (state cục bộ). Chèn một todo mới lên đầu danh sách. Với key là index, React thấy instance ở vị trí 0 vẫn còn và giữ state của nó, nên text đang nhập ở todo cũ giờ xuất hiện ở todo mới. Với key là `t.id`, React nhận ra instance của từng todo và chuyển đúng state đi cùng với dữ liệu.

Virtual DOM không đương nhiên nhanh hơn thao tác DOM được tối ưu bằng tay; việc so sánh cây cũng tốn CPU. Giá trị chính là mô hình lập trình: mô tả kết quả mong muốn ở mọi thời điểm, và React lo việc cập nhật tối thiểu, đủ tốt cho đa số ứng dụng mà vẫn dễ bảo trì.

Ba lợi ích kèm theo: viết UI khai báo; **automatic batching** từ React 18 (gom nhiều `setState` trong cùng một tick, kể cả trong promise và `setTimeout`, thành một lần render); và cùng mô hình có thể render trên server hoặc native.

**JSX** là cú pháp được biên dịch thành lời gọi tạo element (`jsx(...)`); không bắt buộc nhưng dễ đọc.

## 6. Redux

Redux tách việc thay đổi state thành một luồng một chiều với ba phần: **View**, **Action**, **Store**. Lý do tồn tại là để mọi thay đổi state đi qua một điểm có thể log, kiểm tra, và replay.

```mermaid
flowchart LR
    V["View"] -- "dispatch(action)" --> M["Middleware"]
    M --> R["Reducer"]
    R -- "state mới" --> S["Store"]
    S -- "subscribe, selector" --> V
```

- **Action**: object thường có `type`, thường kèm `payload`. Action mô tả việc đã xảy ra, không mô tả cách thay đổi state.
- **Reducer**: pure function `(state, action) => state mới`, không gọi API, không sửa state cũ. Vì pure, có thể chạy lại reducer với cùng log action để tái tạo state, đó là nền của time-travel debugging.
- **Store**: giữ state, có `dispatch`, `getState`, `subscribe`. `dispatch` là method của store (không có thành phần "Dispatcher" riêng như Flux); middleware nằm giữa `dispatch` và reducer, và mỗi middleware có thể chặn, sửa, hoặc thay action.

Luồng khi người dùng click: handler dispatch action, middleware xử lý (ví dụ ghi log, gọi API), reducer tính state mới, store thông báo cho các subscriber, và mỗi component dùng selector kiểm tra xem giá trị nó quan tâm có đổi không. Chỉ component có selector trả giá trị khác (theo `Object.is`) mới render lại.

## 7. Redux Toolkit

Redux thuần gặp ba vấn đề: cấu hình store phức tạp, phải cài nhiều package, và boilerplate lớn (action type, action creator, reducer tách rời). **Redux Toolkit (RTK)** là cách viết Redux được khuyến nghị chính thức; `createStore` bị đánh dấu deprecated (vẫn chạy) để hướng người dùng sang `configureStore`.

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

Cơ chế của Immer: `state` trong reducer là một **draft**, một proxy ghi lại các thay đổi. Khi hàm kết thúc, Immer tạo object mới chỉ cho các nhánh đã đổi, và giữ nguyên reference cho phần còn lại. Nhờ đó "sửa trực tiếp" vẫn cho ra state bất biến, và selector so sánh reference hoạt động đúng. Kiểu sửa trực tiếp này chỉ hợp lệ bên trong `createSlice` hoặc `createReducer`; sửa draft ngoài các hàm đó không có tác dụng bảo vệ.

## 8. Thunk, saga, listener

Vấn đề: reducer phải pure, nên không gọi API được. Side effect cần một chỗ khác để chạy, và middleware là chỗ đó.

**Redux Thunk** là middleware cho phép dispatch một **hàm** thay vì object. Middleware thấy hàm, gọi nó với `dispatch` và `getState`, và hàm đó tự làm việc bất đồng bộ rồi dispatch action kết quả. Action creator trả về hàm đó gọi là thunk.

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

Thunk đơn giản nhưng không có cơ chế hủy, không có chống race (hai request trả về không theo thứ tự), và khó test vì side effect nằm trong hàm.

**Redux Saga** quản lý side effect bằng **generator**. Saga không tự thực hiện side effect; nó `yield` các **effect**, là object mô tả việc cần làm (`call`, `put`, `take`). Middleware thực thi effect rồi trả kết quả lại cho generator. Vì generator chỉ yield object, test có thể duyệt từng bước mà không gọi API thật.

| Khái niệm | Vai trò |
|---|---|
| Saga | Hàm generator chứa logic side effect |
| Effect | `call` (gọi hàm), `put` (dispatch), `take` (chờ action), `select` (đọc state) |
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

`takeLatest` hủy worker đang chạy khi action mới đến, nên kết quả của request cũ không ghi đè request mới. Đó là điểm mạnh so với thunk mà phải tự xử lý.

Tài liệu Redux hiện khuyên: lấy dữ liệu dùng **RTK Query** (không dùng saga cho việc này); logic phản ứng theo action dùng **RTK listener middleware**; chỉ dùng saga khi listener không đáp ứng được.

## 9. Zustand

Zustand là thư viện state nhỏ, API dạng hook, không cần Provider, không phụ thuộc Redux hay Context. Store là một hàm tạo object state và action; hook đọc store bằng selector.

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

Cơ chế chọn bằng selector: hook chạy selector với state hiện tại, so kết quả với lần trước bằng `Object.is`, và chỉ render lại khi khác. `useUserStore()` không có selector trả toàn bộ state, nên component render lại khi bất kỳ phần nào của store đổi. Selector trả object mới mỗi lần (ví dụ `s => ({ a: s.a, b: s.b })`) sẽ luôn khác reference, dẫn tới render lặp; bọc bằng `useShallow` để so từng thuộc tính cấp đầu. Ví dụ trên chưa chạy trong phiên viết bài này.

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

Điểm dễ sai nhất là HTTP 404 hay 500 không làm `fetch` reject. Promise chỉ reject khi lỗi mạng, hoặc khi bị hủy. Vì vậy phải tự kiểm tra `res.ok`:

```js
async function getJson(url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

`fetch` **có** hỗ trợ hủy và timeout như ở trên. Axios tiện hơn ở interceptor (chạy trước mọi request, dùng để gắn token), cấu hình chung qua `axios.create`, và xử lý lỗi HTTP sẵn. Từ phiên bản có adapter `fetch` (`adapter: 'fetch'`), Axios có thể dùng `fetch` bên dưới.

**Một request Axios gồm gì?** Cần phân biệt **config** (tham số của lời gọi) và **HTTP header/request line** (thứ đi trên dây):

| Config | Đi vào đâu trên HTTP |
|---|---|
| `url`, `baseURL` | Request URL |
| `method` | Request line |
| `params` | Query string |
| `headers` | Header |
| `data` | Body (POST, PUT, PATCH) |
| `auth` | Tạo header `Authorization: Basic ...` |
| `timeout`, `responseType`, `signal` | Chỉ điều khiển client, không gửi đi |

Header thường thấy: `Accept: application/json, text/plain, */*`; `Content-Type` khi có body, được đặt theo kiểu `data` (object thành JSON). `Authorization` **không** có mặc định; bạn tự thêm, thường qua interceptor để mọi request đều có token:

```js
const api = axios.create({ baseURL: '/api', timeout: 5000 });
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

Browser tự thêm `Cookie`, `User-Agent`, `Origin` theo quy tắc của nó; code không kiểm soát được các header này từ JavaScript (`Cookie` và `Origin` không đặt được bằng `fetch`).

## 11. Câu hỏi nhanh

> [!question]- Luật Hooks là gì, và vì sao có?
> Chỉ gọi hook ở top-level của function component hoặc custom hook; không gọi trong `if`, vòng lặp, hay sau `return` sớm. Lý do là React không lưu hook theo tên. Mỗi component có một danh sách hook theo **thứ tự gọi**: lần render đầu gọi `useState` rồi `useEffect`, React ghi hai slot theo thứ tự đó; lần sau React đọc slot theo thứ tự tương ứng. Nếu một lần render bỏ qua một hook (ví dụ trong `if`), các slot sau bị lệch, `useState` đọc nhầm state của hook khác. React phát hiện điều này và báo lỗi kiểu `Rendered fewer hooks than expected` hoặc `Rendered more hooks than during the previous render`.

```jsx
function Bad({ ok }) {
  if (ok) { const [a] = useState(1); }   // ❌ số hook đổi giữa các lần render
  const [b] = useState(2);               // slot của b lệch khi ok đổi
}
```

> [!question]- Mutable và immutable liên quan gì đến React?
> React phát hiện thay đổi bằng so sánh reference (`Object.is`). Sửa tại chỗ giữ nguyên reference nên React tưởng không có gì đổi và không render lại. Phải tạo bản mới bằng spread, `map`, `filter`, hoặc `toSorted` (không sửa mảng gốc).

> [!question]- `useEffect` khác `useLayoutEffect` thế nào?
> `useLayoutEffect` chạy đồng bộ ngay sau khi commit DOM và trước khi browser vẽ, nên đọc được layout chính xác và sửa được trước khi người dùng thấy. Đổi lại, nó chặn việc vẽ. `useEffect` chạy sau khi browser vẽ, nên không chặn, nhưng người dùng có thể thấy một khung hình trước khi effect áp dụng. Dùng `useLayoutEffect` khi cần đo DOM và sửa ngay (ví dụ vị trí tooltip).

> [!question]- Khi nào dùng Context, khi nào dùng Redux hoặc Zustand?
> Context hợp dữ liệu ít đổi (theme, ngôn ngữ, người dùng đăng nhập). Khi value của Provider đổi, mọi consumer render lại, kể cả khi chỉ một phần nhỏ thay đổi. Với state đổi thường xuyên và nhiều nơi cùng đọc các phần khác nhau, dùng store có selector (Redux, Zustand) để mỗi component chỉ render khi giá trị nó chọn đổi.

> [!question]- Dữ liệu từ server nên để đâu?
> Dùng thư viện quản lý server state (TanStack Query, RTK Query) để lo cache, refetch, loading, lỗi, và race giữa các request. Store client chỉ giữ state của UI như mở/đóng modal, bộ lọc đang chọn. Trộn hai loại làm cache không đồng bộ với server.

## Tham khảo

- [React: Render and commit](https://react.dev/learn/render-and-commit)
- [React: Component (class API)](https://react.dev/reference/react/Component)
- [React Compiler](https://react.dev/learn/react-compiler)
- [Redux: Side effects approaches](https://redux.js.org/usage/side-effects-approaches)
- [Zustand](https://github.com/pmndrs/zustand)
- [Axios](https://axios.rest)

---

- Trước đó: [Câu hỏi phỏng vấn JavaScript](27-interview-questions.md)
