---
title: "Redux cơ bản: store, action, reducer"
status: done
---

# Redux cơ bản: store, action, reducer

> [!summary] Tóm tắt 30 giây
> - Redux là **state container** cho JavaScript: một **store** giữ toàn bộ global state.
> - Muốn đổi state phải `dispatch` một **action**; **reducer** thuần tính state mới từ `(state, action)`.
> - Luồng dữ liệu một chiều, mọi thay đổi có tên nên truy vết được.
> - Code mới viết bằng [Redux Toolkit](04-redux-toolkit.md). Bài này giải thích cơ chế bên dưới và cách viết cũ để đọc dự án legacy.
> - Áp dụng: redux 5.0, react-redux 9.3.

## Mục lục

- [1. Cần biết gì trước](#1-cần-biết-gì-trước)
- [2. Redux là gì](#2-redux-là-gì)
- [3. Ba nguyên tắc](#3-ba-nguyên-tắc)
- [4. Data flow](#4-data-flow)
- [5. Các thuật ngữ](#5-các-thuật-ngữ)
- [6. Cập nhật bất biến](#6-cập-nhật-bất-biến)
- [7. Tự viết createStore để hiểu cơ chế](#7-tự-viết-createstore-để-hiểu-cơ-chế)
- [8. Redux core viết kiểu cũ](#8-redux-core-viết-kiểu-cũ)
- [9. Nối với React](#9-nối-với-react)
- [10. Cấu trúc state và thư mục](#10-cấu-trúc-state-và-thư-mục)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Cần biết gì trước

- React hooks cơ bản, đặc biệt `useState`, `useReducer`, `useContext`.
- Mutate object là gì và vì sao React so sánh bằng reference.
- TypeScript cơ bản.
- Cài extension **Redux DevTools** trên trình duyệt.

## 2. Redux là gì

Redux dùng được với bất kỳ thư viện view nào, nhưng phổ biến nhất là React qua package `react-redux`. Nó giải quyết việc chia sẻ state cho các component ở xa nhau mà không phải truyền prop qua nhiều tầng.

> [!note] "Redux = useReducer + useContext"?
> Chỉ đúng một nửa: ý tưởng reducer và action giống nhau. Khác ở chỗ Redux có store nằm **ngoài** React, `useSelector` chỉ render lại khi phần được chọn đổi, có middleware và DevTools.

## 3. Ba nguyên tắc

1. **Single source of truth**: global state nằm trong một store duy nhất của app.
2. **State chỉ đọc**: không gán trực tiếp, chỉ đổi bằng cách dispatch action.
3. **Thay đổi bằng pure function**: reducer không gọi API, không random, không đọc giờ, không sửa state cũ.

## 4. Data flow

![Redux Data Flow](attachments/redux-data-flow-diagram.gif)

```mermaid
flowchart LR
    UI["UI"] -- "dispatch(action)" --> MW["Middleware"]
    MW --> R["Root reducer"]
    R -- "state mới" --> ST["Store"]
    ST -- "báo subscriber" --> SEL["Selector"]
    SEL -- "kết quả đổi thì render lại" --> UI
```

1. Người dùng click, component dispatch một action.
2. Middleware (thunk, logger, listener) có thể xem, chặn hoặc sinh thêm action.
3. Store chạy root reducer với state cũ và action.
4. Store giữ state mới và gọi các subscriber.
5. Component nào có kết quả selector đổi thì render lại.

So với `setState`: luồng `setState` ngắn hơn (click → set giá trị mới → render). Redux đi vòng hơn để đổi lấy khả năng truy vết và tách logic khỏi UI.

## 5. Các thuật ngữ

| Thuật ngữ | Là gì |
|---|---|
| **Action** | Plain object có `type` (string) mô tả **chuyện vừa xảy ra**, dữ liệu thường ở `payload` |
| **Action creator** | Hàm trả về action, để không gõ tay object |
| **Reducer** | `(state, action) => state mới` |
| **Store** | Giữ state, có `dispatch`, `getState`, `subscribe`, `replaceReducer` |
| **Dispatch** | Method của store để gửi action |
| **Selector** | Hàm đọc một phần state: `(state) => state.todos.length` |
| **Middleware** | Lớp chen giữa `dispatch` và reducer |

```ts
type Store<S, A> = {
  dispatch: (action: A) => A;
  getState: () => S;
  subscribe: (listener: () => void) => () => void;
  replaceReducer: (next: (state: S | undefined, action: A) => S) => void;
};
```

Quy ước đặt `type`: `domain/eventName`, ví dụ `todos/todoAdded`. Đặt tên theo **sự kiện** (`orderSubmitted`) thay vì setter (`setOrderStatus`) để một action có thể được nhiều slice phản ứng.

## 6. Cập nhật bất biến

React-Redux phát hiện thay đổi bằng so reference. Sửa tại chỗ thì reference không đổi, UI không cập nhật.

| Thao tác | ❌ Mutate | ✅ Bất biến |
|---|---|---|
| Thêm | `arr.push(x)` | `[...arr, x]` hoặc `arr.concat(x)` |
| Xóa | `arr.splice(i, 1)` | `arr.filter((_, j) => j !== i)` |
| Sửa một phần tử | `arr[i].done = true` | `arr.map((t, j) => j === i ? { ...t, done: true } : t)` |
| Sắp xếp | `arr.sort()` | `arr.toSorted()` |
| Sửa object lồng | `s.a.b.c = 1` | `{ ...s, a: { ...s.a, b: { ...s.a.b, c: 1 } } }` |

Chỉ copy các tầng nằm trên đường dẫn tới chỗ sửa; phần còn lại giữ nguyên reference (**structural sharing**).

## 7. Tự viết createStore để hiểu cơ chế

Đây là bản rút gọn, chạy được bằng Node:

```js
function createStore(reducer, preloadedState) {
  let state = preloadedState;
  const listeners = new Set();

  const store = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(action) {
      state = reducer(state, action);
      listeners.forEach((l) => l());
      return action;
    },
  };

  store.dispatch({ type: '@@INIT' }); // để reducer trả state khởi tạo
  return store;
}

function counter(state = { value: 0 }, action) {
  switch (action.type) {
    case 'counter/incremented':
      return { ...state, value: state.value + 1 };
    default:
      return state;
  }
}

const store = createStore(counter);
const unsubscribe = store.subscribe(() => console.log(store.getState().value));
store.dispatch({ type: 'counter/incremented' }); // 1
store.dispatch({ type: 'counter/incremented' }); // 2
unsubscribe();
store.dispatch({ type: 'counter/incremented' }); // không in gì
console.log(store.getState()); // { value: 3 }
```

## 8. Redux core viết kiểu cũ

Gặp nhiều trong dự án trước 2019:

```js
import { legacy_createStore as createStore, combineReducers } from 'redux';
import { nanoid } from 'nanoid';

const ADD_TODO = 'todos/add';
const TODO_TOGGLED = 'todos/toggled';

export const addTodo = (text) => ({ type: ADD_TODO, payload: { id: nanoid(), text } });
export const todoToggled = (id) => ({ type: TODO_TOGGLED, payload: id });

export function todosReducer(state = [], action) {
  switch (action.type) {
    case ADD_TODO:
      return state.concat({ ...action.payload, completed: false });
    case TODO_TOGGLED:
      return state.map((todo) =>
        todo.id === action.payload ? { ...todo, completed: !todo.completed } : todo,
      );
    default:
      return state;
  }
}

const store = createStore(combineReducers({ todos: todosReducer }));
```

Vấn đề: constants, action creator, switch, spread lồng nhau lặp lại cho mỗi tính năng; cấu hình store và DevTools phải tự ghép. Đó là lý do có Redux Toolkit.

> [!warning] Đã lỗi thời
> `createStore` được đánh dấu `@deprecated` (IDE gạch ngang, không cảnh báo lúc chạy). Nó vẫn hoạt động; `legacy_createStore` là alias không bị gạch. Code mới dùng `configureStore`.

Migration dần: thay `createStore` bằng `configureStore` trước (reducer cũ vẫn chạy), sau đó chuyển từng reducer sang `createSlice`. `connect(mapStateToProps, mapDispatchToProps)` là API cũ cho class component, thay bằng hooks.

## 9. Nối với React

```tsx
import { Provider, useDispatch, useSelector } from 'react-redux';
import { store, type RootState, type AppDispatch } from './store';

export const useAppSelector = useSelector.withTypes<RootState>();
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();

function Counter() {
  const value = useAppSelector((s) => s.counter.value);
  const dispatch = useAppDispatch();
  return <button onClick={() => dispatch({ type: 'counter/incremented' })}>{value}</button>;
}

export const Root = () => (
  <Provider store={store}>
    <Counter />
  </Provider>
);
```

`useSelector` chạy selector sau mỗi action và so kết quả bằng `===`. Vì vậy:

```ts
// ❌ object mới mỗi lần: render lại sau MỌI action
const a = useAppSelector((s) => ({ v: s.counter.value, n: s.user.name }));

// ✅ gọi nhiều lần
const v = useAppSelector((s) => s.counter.value);
const n = useAppSelector((s) => s.user.name);

// ✅ hoặc so nông
import { shallowEqual } from 'react-redux';
const b = useAppSelector((s) => ({ v: s.counter.value, n: s.user.name }), shallowEqual);
```

## 10. Cấu trúc state và thư mục

**Đặt gì vào store**: state được nhiều nơi dùng, cần sống qua việc unmount, hoặc cần truy vết. Giá trị form đang gõ, trạng thái hover để ở component. Không đặt giá trị không serialize được (Promise, class instance, hàm, `Map`, `Date`).

**Chuẩn hóa** dữ liệu quan hệ để mỗi entity chỉ có một bản:

```js
// ❌ lồng nhau, user lặp lại ở nhiều post
{ posts: [{ id: 'p1', author: { id: 'u1', name: 'An' } }] }

// ✅ tra theo id
{
  posts: { ids: ['p1'], entities: { p1: { id: 'p1', authorId: 'u1' } } },
  users: { ids: ['u1'], entities: { u1: { id: 'u1', name: 'An' } } },
}
```

**Thư mục theo tính năng** (feature folder), mỗi slice một file:

```text
src/
  app/store.ts
  app/hooks.ts
  features/todos/todosSlice.ts
  features/todos/TodoList.tsx
```

## 11. Lỗi thường gặp

```js
// ❌ side effect trong reducer
case 'saved':
  localStorage.setItem('draft', action.payload);
  return { ...state, savedAt: Date.now() };
```

```js
// ✅ giá trị không thuần được tính ở nơi tạo action, side effect để middleware
const saved = (draft) => ({ type: 'saved', payload: { draft, at: Date.now() } });
```

- ❌ Quên `default: return state` → state thành `undefined` với action lạ.
- ❌ `dispatch` bên trong reducer → Redux ném lỗi.
- ❌ Tạo nhiều store cho app client → ✅ một store, chia slice.
- ❌ Dispatch liên tiếp 5 action để làm một việc → ✅ một action mô tả sự kiện.

## 12. Câu hỏi phỏng vấn

> [!question]- Vì sao reducer phải pure?
> Cùng `(state, action)` cho cùng kết quả thì mới replay, time travel, test được; không sửa state cũ thì mới phát hiện thay đổi bằng reference.

> [!question]- Redux có "Dispatcher" không?
> Không. Khác Flux gốc: `dispatch` chỉ là method của store, và chỉ có một store thay vì nhiều store.

> [!question]- Middleware đứng ở đâu trong luồng?
> Giữa lời gọi `dispatch` và reducer. Chữ ký: `(storeAPI) => (next) => (action) => result`.

> [!question]- Vì sao không lưu Promise hay class instance vào state?
> Không serialize được: DevTools, persist, SSR không làm việc đúng; so sánh và replay cũng sai.

## Tham khảo

- [Redux Essentials](https://redux.js.org/tutorials/essentials/part-1-overview-concepts)
- [Redux Fundamentals: Concepts and Data Flow](https://redux.js.org/tutorials/fundamentals/part-2-concepts-data-flow)
- [Redux Style Guide](https://redux.js.org/style-guide/)
- [React Redux: useSelector](https://react-redux.js.org/api/hooks)

---

- Trước đó: [Local state và Context](02-local-and-context.md)
- Tiếp theo: [Redux Toolkit](04-redux-toolkit.md)
