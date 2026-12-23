---
title: "Redux bất đồng bộ: thunk, createAsyncThunk, listener, saga"
status: done
---

# Redux bất đồng bộ: thunk, createAsyncThunk, listener, saga

> [!summary] Tóm tắt 30 giây
> - Reducer không được làm side effect; logic bất đồng bộ nằm ở **middleware**.
> - **Thunk**: dispatch một hàm. `createAsyncThunk` sinh sẵn `pending` / `fulfilled` / `rejected`.
> - **Listener middleware**: phản ứng khi có action hoặc khi state đổi.
> - Lấy dữ liệu từ API: ưu tiên [RTK Query](06-rtk-query.md). Saga chỉ còn khi listener không đủ.
> - Áp dụng: `@reduxjs/toolkit` 2.16.

## Mục lục

- [1. Middleware là gì](#1-middleware-là-gì)
- [2. Thunk](#2-thunk)
- [3. createAsyncThunk](#3-createasyncthunk)
- [4. Xử lý lỗi](#4-xử-lý-lỗi)
- [5. Hủy và chống gọi trùng](#5-hủy-và-chống-gọi-trùng)
- [6. Thunk khai báo trong slice](#6-thunk-khai-báo-trong-slice)
- [7. Listener middleware](#7-listener-middleware)
- [8. Redux Saga](#8-redux-saga)
- [9. Chọn công cụ](#9-chọn-công-cụ)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Middleware là gì

```ts
import type { Middleware } from '@reduxjs/toolkit';
import { isAction } from '@reduxjs/toolkit';

export const logger: Middleware = (storeApi) => (next) => (action) => {
  const result = next(action);
  if (isAction(action)) console.log(action.type, storeApi.getState());
  return result;
};
```

```mermaid
sequenceDiagram
    participant C as Component
    participant L as logger
    participant T as thunk
    participant R as reducer
    C->>L: dispatch(action)
    L->>T: next(action)
    T->>R: next(action)
    R-->>T: state mới
    T-->>L: trả về
    L-->>C: trả về
```

## 2. Thunk

Thunk middleware: nếu thứ được dispatch là **hàm**, gọi nó với `(dispatch, getState, extra)`.

```js
const thunk = ({ dispatch, getState }) => (next) => (action) =>
  typeof action === 'function' ? action(dispatch, getState) : next(action);
```

Viết tay một thunk lấy dữ liệu:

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

`configureStore` đã bật thunk sẵn.

## 3. createAsyncThunk

```ts
createAsyncThunk(typePrefix, payloadCreator, options?)
```

| Tham số | Ý nghĩa |
|---|---|
| `typePrefix` | `'posts/fetch'` sinh ra `posts/fetch/pending`, `/fulfilled`, `/rejected` |
| `payloadCreator(arg, thunkAPI)` | Trả promise. `arg` là **một** giá trị (nhiều thì gói object) |
| `options` | `condition`, `idGenerator`, `serializeError`, `getPendingMeta` |

`thunkAPI` gồm `dispatch`, `getState`, `extra`, `requestId`, `signal`, `rejectWithValue`, `fulfillWithValue`, `abort`.

Ví dụ đầy đủ với một REST API giả (ví dụ `json-server` phục vụ `/posts`):

```ts
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

export interface Post { id: string; title: string }

export const fetchPosts = createAsyncThunk<Post[], void, { rejectValue: string }>(
  'posts/fetch',
  async (_, { signal, rejectWithValue }) => {
    const res = await fetch('http://localhost:4000/posts', { signal });
    if (!res.ok) return rejectWithValue(`HTTP ${res.status}`);
    return (await res.json()) as Post[];
  },
);

interface PostsState {
  list: Post[];
  status: 'idle' | 'pending' | 'success' | 'error';
  error: string | null;
  currentRequestId: string | null;
}

const initialState: PostsState = { list: [], status: 'idle', error: null, currentRequestId: null };

const postsSlice = createSlice({
  name: 'posts',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPosts.pending, (state, action) => {
        state.status = 'pending';
        state.error = null;
        state.currentRequestId = action.meta.requestId;
      })
      .addCase(fetchPosts.fulfilled, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return; // kết quả cũ
        state.status = 'success';
        state.list = action.payload;
      })
      .addCase(fetchPosts.rejected, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return;
        state.status = 'error';
        state.error = action.payload ?? action.error.message ?? 'Lỗi';
      });
  },
});

export default postsSlice.reducer;
```

Đọc dữ liệu trong action:

| Field | Chứa gì |
|---|---|
| `action.meta.arg` | Đối số đã truyền khi gọi thunk |
| `action.meta.requestId` | Id của lần gọi |
| `action.payload` | Giá trị `fulfilled`, hoặc giá trị của `rejectWithValue` |
| `action.error` | Lỗi đã serialize khi `throw` |

Kiểu dùng lại cho cả dự án:

```ts
export const createAppAsyncThunk = createAsyncThunk.withTypes<{
  state: RootState;
  dispatch: AppDispatch;
  rejectValue: string;
}>();
```

## 4. Xử lý lỗi

Promise trả về từ `dispatch(thunk())` **luôn resolve** thành action cuối, kể cả khi lỗi. Muốn `try/catch` thì gọi `unwrap()`:

```ts
// ❌ catch không bao giờ chạy
try { await dispatch(fetchPosts()); } catch (e) { toast(e); }

// ✅
try {
  const posts = await dispatch(fetchPosts()).unwrap();
  console.log(posts.length);
} catch (message) {
  console.error(message); // giá trị của rejectWithValue
}
```

## 5. Hủy và chống gọi trùng

```tsx
useEffect(() => {
  const promise = dispatch(fetchPosts());
  return () => promise.abort();   // signal trong payloadCreator bị abort
}, [dispatch]);
```

```ts
createAsyncThunk('posts/fetch', loader, {
  // trả false thì không chạy, không dispatch gì
  condition: (_, { getState }) => (getState() as RootState).posts.status !== 'pending',
});
```

## 6. Thunk khai báo trong slice

`createSlice` mặc định không có `create.asyncThunk`; cần `buildCreateSlice`:

```ts
import { asyncThunkCreator, buildCreateSlice } from '@reduxjs/toolkit';

export const createAppSlice = buildCreateSlice({
  creators: { asyncThunk: asyncThunkCreator },
});

const todosSlice = createAppSlice({
  name: 'todos',
  initialState: { items: [] as string[], loading: false },
  reducers: (create) => ({
    cleared: create.reducer((state) => { state.items = []; }),
    fetchTodos: create.asyncThunk(
      async (limit: number) => {
        const res = await fetch(`/todos?limit=${limit}`);
        return (await res.json()) as string[];
      },
      {
        pending: (state) => { state.loading = true; },
        fulfilled: (state, action) => { state.items = action.payload; },
        rejected: () => {},
        settled: (state) => { state.loading = false; },
      },
    ),
  }),
});

export const { cleared, fetchTodos } = todosSlice.actions;
```

## 7. Listener middleware

Thay phần lớn công việc của saga: "khi X xảy ra thì làm Y".

```ts
import { configureStore, createListenerMiddleware, createSlice, isAnyOf } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';

const search = createSlice({
  name: 'search',
  initialState: { query: '', results: [] as string[] },
  reducers: {
    queryChanged(state, action: PayloadAction<string>) { state.query = action.payload; },
    resultsReceived(state, action: PayloadAction<string[]>) { state.results = action.payload; },
  },
});
const { queryChanged, resultsReceived } = search.actions;

const listener = createListenerMiddleware();

listener.startListening({
  matcher: isAnyOf(queryChanged),
  effect: async (action, api) => {
    api.cancelActiveListeners();          // giống takeLatest
    await api.delay(300);                 // debounce
    const q = (action as ReturnType<typeof queryChanged>).payload;
    const res = await fetch(`/search?q=${encodeURIComponent(q)}`, { signal: api.signal });
    api.dispatch(resultsReceived(await res.json()));
  },
});

export const store = configureStore({
  reducer: { search: search.reducer },
  middleware: (getDefault) => getDefault().prepend(listener.middleware),
});
```

`startListening` nhận đúng **một** trong `type`, `actionCreator`, `matcher`, `predicate`.

| Method của `listenerApi` | Tương đương saga |
|---|---|
| `dispatch`, `getState`, `getOriginalState` | `put`, `select` |
| `take(predicate, timeout?)`, `condition(...)` | `take` |
| `fork(executor)` | `fork` |
| `cancelActiveListeners()` | `takeLatest` |
| `unsubscribe()` | `take` một lần |
| `delay(ms)`, `pause(promise)` | `delay`, `call` có hủy |

## 8. Redux Saga

Middleware dùng **generator**. Saga không tự thực hiện side effect mà `yield` **effect** (object mô tả), middleware thực thi, nên test được mà không cần mock mạng.

| Khái niệm | Vai trò |
|---|---|
| Effect | `call` (gọi hàm), `put` (dispatch), `take` (chờ action), `select` |
| Watcher saga | Theo dõi action (`takeEvery`, `takeLatest`) |
| Worker saga | Làm việc thật |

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

Tài liệu Redux không còn khuyến nghị saga hay `redux-observable` cho việc lấy dữ liệu. Giữ khi dự án đã dùng và luồng nghiệp vụ phức tạp.

## 9. Chọn công cụ

| Nhu cầu | Công cụ |
|---|---|
| Lấy và cache dữ liệu API | RTK Query |
| Một lệnh bất đồng bộ do người dùng kích hoạt | `createAsyncThunk` |
| Phản ứng với action/state: debounce, analytics, đồng bộ localStorage | Listener |
| Workflow dài, phối hợp nhiều tiến trình phức tạp | Listener trước, saga nếu không đủ |

## 10. Lỗi thường gặp

- ❌ `fetch` không kiểm tra `res.ok` → ✅ 4xx/5xx không làm `fetch` reject.
- ❌ Quên `unwrap()` rồi tưởng thành công.
- ❌ Response cũ về sau ghi đè response mới → ✅ so `requestId`, hủy bằng `abort`, hoặc `cancelActiveListeners`.
- ❌ Gọi thunk trong effect không có cleanup, `StrictMode` gọi hai lần → ✅ `abort` trong cleanup hoặc `condition`.
- ❌ Trả `rejectWithValue(errorObject)` chứa instance `Error` → ✅ trả dữ liệu serialize được.

## 11. Câu hỏi phỏng vấn

> [!question]- Thunk là gì, vì sao cần middleware?
> Thunk là hàm trì hoãn một công việc. Store gốc chỉ nhận plain object; middleware thunk nhận diện hàm và chạy nó với `dispatch`, `getState`.

> [!question]- `createAsyncThunk` dispatch những gì?
> `pending` trước khi chạy, rồi `fulfilled` hoặc `rejected`, kèm `meta.arg` và `meta.requestId`.

> [!question]- Thunk khác saga?
> Thunk là hàm async thường, dễ viết; hủy và phối hợp phải tự làm. Saga dùng generator và effect mô tả, mạnh về hủy, race, test, nhưng phải học thêm.

> [!question]- Listener middleware dùng khi nào?
> Khi logic bắt đầu từ việc "có action/state đổi" thay vì từ component gọi.

## Tham khảo

- [createAsyncThunk](https://redux.js.org/toolkit/api/createAsyncThunk)
- [createListenerMiddleware](https://redux.js.org/toolkit/api/createListenerMiddleware)
- [Side Effects Approaches](https://redux.js.org/usage/side-effects-approaches)
- [Redux Saga](https://redux-saga.js.org/)

---

- Trước đó: [Redux Toolkit](04-redux-toolkit.md)
- Tiếp theo: [RTK Query](06-rtk-query.md)
