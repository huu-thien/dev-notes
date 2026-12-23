---
title: "Redux Toolkit: configureStore, createSlice, Immer"
status: done
---

# Redux Toolkit: configureStore, createSlice, Immer

> [!summary] Tóm tắt 30 giây
> - **Redux Toolkit (RTK)** là cách viết Redux được khuyến nghị chính thức.
> - `configureStore` bật sẵn thunk, DevTools và các kiểm tra lỗi khi development.
> - `createSlice` sinh action creator và action type từ reducer; **Immer** cho phép viết kiểu "sửa trực tiếp".
> - `createSelector` để memo dữ liệu dẫn xuất, `createEntityAdapter` cho dữ liệu chuẩn hóa.
> - Áp dụng: `@reduxjs/toolkit` 2.16, redux 5, react-redux 9.3, TypeScript 5.4 trở lên.

## Mục lục

- [1. RTK gồm những gì](#1-rtk-gồm-những-gì)
- [2. Setup với React và TypeScript](#2-setup-với-react-và-typescript)
- [3. createSlice](#3-createslice)
- [4. Immer hoạt động thế nào](#4-immer-hoạt-động-thế-nào)
- [5. createAction](#5-createaction)
- [6. createReducer và builder](#6-createreducer-và-builder)
- [7. extraReducers](#7-extrareducers)
- [8. Selector và createSelector](#8-selector-và-createselector)
- [9. createEntityAdapter](#9-createentityadapter)
- [10. combineSlices và nạp reducer động](#10-combineslices-và-nạp-reducer-động)
- [11. Migration từ RTK 1](#11-migration-từ-rtk-1)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)

## 1. RTK gồm những gì

Redux Toolkit 1.0 phát hành năm 2019, nên nhiều dự án cũ hơn vẫn viết Redux thuần. Nó đóng gói:

| Thành phần | Vai trò |
|---|---|
| `redux` | Core store |
| `immer` | Cập nhật bất biến bằng cú pháp mutate |
| `redux-thunk` | Logic bất đồng bộ |
| `reselect` | `createSelector` |
| RTK Query | Fetch và cache API (`@reduxjs/toolkit/query`) |

```bash
npm install @reduxjs/toolkit react-redux
```

## 2. Setup với React và TypeScript

```ts
// src/app/store.ts
import { configureStore } from '@reduxjs/toolkit';
import blogReducer from '../features/blog/blogSlice';

export const store = configureStore({
  reducer: { blog: blogReducer },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
```

```ts
// src/app/hooks.ts
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from './store';

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
```

```tsx
// src/main.tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './app/store';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
```

`configureStore` mặc định thêm thunk, middleware kiểm tra **mutate state** và **giá trị không serialize được** (chỉ ở development), `autoBatchEnhancer`, và nối Redux DevTools.

Thêm middleware phải dùng callback để không mất mặc định:

```ts
middleware: (getDefault) => getDefault().concat(logger),
```

## 3. createSlice

Một slice = tên + state khởi tạo + reducers. Ví dụ quản lý bài viết blog:

```ts
// src/features/blog/blogSlice.ts
import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface Post {
  id: string;
  title: string;
  body: string;
}

interface BlogState {
  postList: Post[];
  editingId: string | null;
}

const initialState: BlogState = { postList: [], editingId: null };

const blogSlice = createSlice({
  name: 'blog',                       // tiền tố của action type
  initialState,                       // hoặc một hàm trả state (đọc localStorage)
  reducers: {
    postAdded(state, action: PayloadAction<Post>) {
      state.postList.push(action.payload);
    },
    postDeleted(state, action: PayloadAction<string>) {
      const i = state.postList.findIndex((p) => p.id === action.payload);
      if (i !== -1) state.postList.splice(i, 1);
    },
    editingStarted(state, action: PayloadAction<string>) {
      state.editingId = action.payload;
    },
    editingCancelled(state) {
      state.editingId = null;
    },
    editingFinished(state, action: PayloadAction<Post>) {
      const i = state.postList.findIndex((p) => p.id === action.payload.id);
      if (i !== -1) state.postList[i] = action.payload;
      state.editingId = null;
    },
  },
  selectors: {
    selectPosts: (blog) => blog.postList,
    selectEditingPost: (blog) => blog.postList.find((p) => p.id === blog.editingId) ?? null,
  },
});

export const { postAdded, postDeleted, editingStarted, editingCancelled, editingFinished } =
  blogSlice.actions;
export const { selectPosts, selectEditingPost } = blogSlice.selectors;
export default blogSlice.reducer;
```

`postAdded(post)` trả về `{ type: 'blog/postAdded', payload: post }`.

Lưu `editingId` thay vì copy cả bài đang sửa vào state: chỉ có một nguồn sự thật.

```tsx
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { postDeleted, selectPosts } from './blogSlice';

export function PostList() {
  const posts = useAppSelector(selectPosts);
  const dispatch = useAppDispatch();
  return (
    <ul>
      {posts.map((p) => (
        <li key={p.id}>
          {p.title}
          <button onClick={() => dispatch(postDeleted(p.id))}>Xóa</button>
        </li>
      ))}
    </ul>
  );
}
```

`slice.selectors` mặc định đọc `rootState[reducerPath]`, mà `reducerPath` mặc định bằng `name`. Gắn slice ở khóa khác thì dùng `slice.getSelectors((root) => root.khoaKhac)`.

## 4. Immer hoạt động thế nào

```mermaid
flowchart LR
    A["state hiện tại"] --> B["draft: Proxy ghi lại thay đổi"]
    B --> C["code của bạn sửa draft"]
    C --> D["produce: bản mới, phần không sửa dùng lại reference"]
```

```js
import { produce } from 'immer';

const base = { a: { n: 1 }, b: { n: 2 } };
const next = produce(base, (draft) => { draft.a.n = 10; });

console.log(base.a.n, next.a.n); // 1 10
console.log(base.b === next.b);  // true
console.log(base.a === next.a);  // false
```

Quy tắc trong reducer của `createSlice`/`createReducer`:

- **Mutate draft** hoặc **return giá trị mới**, không làm cả hai.
- Gán `state = ...` chỉ đổi biến cục bộ, không có tác dụng.
- Muốn reset: `return initialState;`.
- Arrow function không ngoặc nhọn sẽ return kết quả biểu thức: `(s, a) => s.list.push(a.payload)` trả về số, Immer báo lỗi. Viết `(s, a) => { s.list.push(a.payload); }`.

`console.log(state)` in ra Proxy khó đọc; dùng `current`:

```ts
import { createSlice, current, type PayloadAction } from '@reduxjs/toolkit';

createSlice({
  name: 'todos',
  initialState: [{ id: 1, title: 'Ví dụ' }],
  reducers: {
    todoAdded(state, action: PayloadAction<{ id: number; title: string }>) {
      console.log('trước', current(state));
      state.push(action.payload);
      console.log('sau', current(state));
    },
  },
});
```

## 5. createAction

Dùng khi một action không thuộc riêng slice nào (ví dụ `loggedOut` để nhiều slice reset).

```ts
import { createAction, nanoid } from '@reduxjs/toolkit';

const increment = createAction<number | undefined>('counter/increment');

increment();             // { type: 'counter/increment', payload: undefined }
increment(3);            // { type: 'counter/increment', payload: 3 }
increment.type;          // 'counter/increment'
String(increment);       // 'counter/increment' (toString bị override)
```

**Prepare callback** để biến đổi đối số trước khi thành `payload`, nơi hợp lệ để gọi `nanoid()` hay lấy thời gian:

```ts
const todoAdded = createAction('todos/add', (text: string) => ({
  payload: { id: nanoid(), text, createdAt: new Date().toISOString() },
}));

todoAdded('Viết tài liệu');
// { type: 'todos/add', payload: { id: '...', text: 'Viết tài liệu', createdAt: '...' } }
```

Trong `createSlice`, cùng ý tưởng viết là `todoAdded: { reducer(state, action) {...}, prepare(text) {...} }`.

## 6. createReducer và builder

`createSlice` dùng `createReducer` bên trong. Dùng trực tiếp khi đã tự khai báo action.

```ts
import { createAction, createReducer, isAction, type PayloadAction } from '@reduxjs/toolkit';

const increment = createAction<number>('increment');
const decrement = createAction<number>('decrement');

const hasNumberPayload = (action: unknown): action is PayloadAction<number> =>
  isAction(action) && typeof (action as PayloadAction<unknown>).payload === 'number';

const reducer = createReducer(
  { counter: 0, numberActions: 0, unhandled: 0 },
  (builder) => {
    builder
      .addCase(increment, (state, action) => { state.counter += action.payload; })
      .addCase(decrement, (state, action) => { state.counter -= action.payload; })
      .addMatcher(hasNumberPayload, (state) => { state.numberActions += 1; })
      .addDefaultCase((state) => { state.unhandled += 1; });
  },
);
```

| Method | Chạy khi |
|---|---|
| `addCase` | `type` khớp đúng |
| `addMatcher` | Hàm kiểm tra trả `true`; **mọi** matcher khớp đều chạy, sau case |
| `addDefaultCase` | Không case và matcher nào khớp |

Thứ tự khai báo bắt buộc: `addCase` → `addMatcher` → `addDefaultCase`.

So với switch thuần, builder tránh được ba lỗi: mutate nhầm, quên return state, quên `default`.

> [!warning] Cú pháp "map object" đã bị xóa
> `createReducer(0, { increment: ..., [decrement.type]: ... })` và `extraReducers: { [thunk.fulfilled]: ... }` **không còn chạy** từ RTK 2.0. Chuyển sang builder callback (có codemod `@reduxjs/rtk-codemods`).

## 7. extraReducers

| | `reducers` | `extraReducers` |
|---|---|---|
| Sinh action creator | Có | Không |
| Phản ứng với action nơi khác | Không | Có (`createAction`, thunk, slice khác) |
| `addMatcher`, `addDefaultCase` | Không | Có |

```ts
import { createAction, createSlice, isRejected } from '@reduxjs/toolkit';

export const loggedOut = createAction('auth/loggedOut');

const uiSlice = createSlice({
  name: 'ui',
  initialState: { errors: [] as string[], theme: 'light' },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loggedOut, (state) => { state.errors = []; })
      .addMatcher(isRejected, (state, action) => {
        state.errors.push(action.error.message ?? 'Lỗi không rõ');
      });
  },
});
```

`isRejected` là matcher có sẵn cho mọi async thunk, thay cho việc tự kiểm tra `action.type.endsWith('rejected')`.

## 8. Selector và createSelector

```ts
import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from './store';

const selectPosts = (s: RootState) => s.blog.postList;
const selectKeyword = (_: RootState, keyword: string) => keyword;

export const selectMatching = createSelector(
  [selectPosts, selectKeyword],
  (posts, keyword) => posts.filter((p) => p.title.includes(keyword)),
);
```

`filter` luôn trả mảng mới, nếu dùng thẳng trong `useSelector` thì component render sau mọi action. `createSelector` chỉ tính lại khi input đổi và trả lại đúng reference cũ.

Từ Reselect 5 (đi kèm RTK 2), memoize mặc định là `weakMapMemoize`: nhớ được nhiều bộ tham số, nên nhiều component gọi với `keyword` khác nhau không làm cache của nhau mất.

## 9. createEntityAdapter

Sinh sẵn reducer CRUD và selector cho dạng `{ ids, entities }`.

```ts
import { configureStore, createEntityAdapter, createSlice } from '@reduxjs/toolkit';

type User = { id: string; name: string };

const usersAdapter = createEntityAdapter<User>({
  sortComparer: (a, b) => a.name.localeCompare(b.name),
});

const usersSlice = createSlice({
  name: 'users',
  initialState: usersAdapter.getInitialState({ loading: false }),
  reducers: {
    userAdded: usersAdapter.addOne,
    usersReceived: usersAdapter.setAll,
    userUpdated: usersAdapter.updateOne,
    userRemoved: usersAdapter.removeOne,
  },
});

const store = configureStore({ reducer: { users: usersSlice.reducer } });
const { userAdded, userUpdated } = usersSlice.actions;
store.dispatch(userAdded({ id: 'u2', name: 'Bình' }));
store.dispatch(userAdded({ id: 'u1', name: 'An' }));
store.dispatch(userUpdated({ id: 'u2', changes: { name: 'Bảo' } }));

const selectors = usersAdapter.getSelectors((s: ReturnType<typeof store.getState>) => s.users);
console.log(selectors.selectAll(store.getState()).map((u) => u.name)); // [ 'An', 'Bảo' ]
```

Adapter cần field `id`; khóa khác thì truyền `selectId`.

## 10. combineSlices và nạp reducer động

```ts
import { combineSlices, configureStore } from '@reduxjs/toolkit';
import type { WithSlice } from '@reduxjs/toolkit';
import { authSlice } from './authSlice';
import type { reportSlice } from './reportSlice';

export const rootReducer = combineSlices(authSlice)
  .withLazyLoadedSlices<WithSlice<typeof reportSlice>>();

export const store = configureStore({ reducer: rootReducer });
```

```ts
// trong chunk của trang báo cáo (lazy load)
import { createSlice } from '@reduxjs/toolkit';
import { rootReducer } from './store';

export const reportSlice = createSlice({ name: 'report', initialState: { rows: 0 }, reducers: {} });
export const injected = reportSlice.injectInto(rootReducer);
```

## 11. Migration từ RTK 1

| RTK 1 / Redux 4 | RTK 2 / Redux 5 |
|---|---|
| `extraReducers` dạng object | Builder callback |
| `middleware: [...]` | `middleware: (getDefault) => ...` |
| `AnyAction` | `UnknownAction` (field ngoài `type` là `unknown`) |
| `action.type` có thể là Symbol | Phải là string |
| `getDefaultMiddleware` import trực tiếp | Lấy từ tham số callback |
| `getType(creator)` | `creator.type` |
| React 16/17 với react-redux 8 | react-redux 9 cần React 18 trở lên |

## 12. Lỗi thường gặp

```ts
// ❌ vừa mutate vừa return
todoAdded(state, action) {
  state.list.push(action.payload);
  return state.list;
}
```

```ts
// ✅ chọn một trong hai
todoAdded(state, action) {
  state.list.push(action.payload);
}
```

- ❌ "Sửa trực tiếp" state ngoài reducer (trong component, thunk) → ✅ chỉ hợp lệ trong `createSlice`/`createReducer`/`produce`.
- ❌ Cảnh báo `A non-serializable value was detected` rồi tắt luôn kiểm tra → ✅ lưu dạng serialize được (ISO string thay `Date`).
- ❌ Đặt `initialState` là `{ value: 0 } as CounterState` che lỗi thiếu field → ✅ khai báo `const initialState: CounterState = ...`.

## 13. Câu hỏi phỏng vấn

> [!question]- Redux Toolkit giải quyết vấn đề gì?
> Cấu hình store rườm rà, phải cài và ghép nhiều package, boilerplate action/reducer, và lỗi mutate. `configureStore`, `createSlice`, Immer và các middleware kiểm tra xử lý lần lượt.

> [!question]- `reducers` khác `extraReducers`?
> `reducers` sinh action creator thuộc slice. `extraReducers` chỉ phản ứng với action định nghĩa ở nơi khác và dùng được `addMatcher`, `addDefaultCase`.

> [!question]- Immer có làm state bị mutate thật không?
> Không. Bạn sửa một Proxy draft; Immer tạo bản mới, chia sẻ các nhánh không đổi.

> [!question]- Khi nào cần `createSelector`?
> Khi selector tạo reference mới (`map`, `filter`, object) hoặc tính toán đắt. Selector chỉ đọc một field thì không cần.

## Tham khảo

- [Redux Toolkit: Getting Started](https://redux.js.org/toolkit/introduction/getting-started)
- [createSlice](https://redux.js.org/toolkit/api/createSlice)
- [Usage with TypeScript](https://redux.js.org/toolkit/usage/usage-with-typescript)
- [Migrating to RTK 2.0](https://redux.js.org/toolkit/usage/migrating-rtk-2)

---

- Trước đó: [Redux cơ bản](03-redux-fundamentals.md)
- Tiếp theo: [Async và middleware](05-redux-async-and-middleware.md)
