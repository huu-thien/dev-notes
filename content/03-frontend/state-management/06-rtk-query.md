---
title: "RTK Query: fetch và cache trong Redux Toolkit"
status: done
---

# RTK Query: fetch và cache trong Redux Toolkit

> [!summary] Tóm tắt 30 giây
> - RTK Query là phần fetch và cache có sẵn trong Redux Toolkit; khai báo endpoint, nhận hook tự sinh.
> - Cache theo **endpoint + tham số**; nhiều component cùng tham số chỉ gọi một request.
> - Làm mới sau mutation bằng **tags**: `providesTags` và `invalidatesTags`.
> - Cache không ai dùng bị xóa sau **60 giây** (`keepUnusedDataFor`).
> - Áp dụng: `@reduxjs/toolkit` 2.16.

## Mục lục

- [1. Vì sao cần RTK Query](#1-vì-sao-cần-rtk-query)
- [2. Khai báo API và gắn vào store](#2-khai-báo-api-và-gắn-vào-store)
- [3. Query hook](#3-query-hook)
- [4. Vòng đời cache](#4-vòng-đời-cache)
- [5. Mutation và tags](#5-mutation-và-tags)
- [6. Optimistic update](#6-optimistic-update)
- [7. baseQuery tùy biến](#7-basequery-tùy-biến)
- [8. Phân trang và infinite query](#8-phân-trang-và-infinite-query)
- [9. Các tùy chọn khác](#9-các-tùy-chọn-khác)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần RTK Query

Tự fetch trong React phải lo: gọi API trong `useEffect`, cleanup để tránh ghi kết quả cũ và gọi trùng, theo dõi loading để hiện skeleton, xử lý lỗi, quyết định cache bao lâu. Dùng Redux còn phải khai báo action, thunk, reducer cho từng API; `createAsyncThunk` + `createSlice` vẫn bắt bạn tự quản loading và tránh request trùng.

RTK Query lấy cảm hứng từ Apollo Client, TanStack Query (React Query), urql, SWR, nhưng xây trên Redux Toolkit: cache là state trong store, xem được bằng DevTools.

## 2. Khai báo API và gắn vào store

```ts
// src/services/api.ts
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

export interface Post { id: number; title: string; body: string }

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: '/api',
    prepareHeaders: (headers) => {
      const token = sessionStorage.getItem('token');
      if (token) headers.set('authorization', `Bearer ${token}`);
      return headers;
    },
  }),
  tagTypes: ['Post'],
  endpoints: (build) => ({
    getPosts: build.query<Post[], void>({
      query: () => 'posts',
      providesTags: (result = []) => [
        ...result.map((p) => ({ type: 'Post' as const, id: p.id })),
        { type: 'Post', id: 'LIST' },
      ],
    }),
    getPost: build.query<Post, number>({
      query: (id) => `posts/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'Post', id }],
    }),
    addPost: build.mutation<Post, Omit<Post, 'id'>>({
      query: (body) => ({ url: 'posts', method: 'POST', body }),
      invalidatesTags: [{ type: 'Post', id: 'LIST' }],
    }),
    updatePost: build.mutation<Post, Pick<Post, 'id'> & Partial<Post>>({
      query: ({ id, ...patch }) => ({ url: `posts/${id}`, method: 'PATCH', body: patch }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Post', id }],
    }),
  }),
});

export const { useGetPostsQuery, useGetPostQuery, useAddPostMutation, useUpdatePostMutation } = api;
```

```ts
// src/app/store.ts
import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { api } from '../services/api';

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: (getDefault) => getDefault().concat(api.middleware),
});

setupListeners(store.dispatch); // cần cho refetchOnFocus / refetchOnReconnect
```

Thiếu `api.middleware` thì cache, polling, invalidation không hoạt động.

Mỗi backend thường một `createApi`; tách endpoint theo tính năng bằng `api.injectEndpoints()`.

## 3. Query hook

```tsx
import { useGetPostsQuery } from '../services/api';

export function PostList() {
  const { data: posts = [], isLoading, isFetching, isError, refetch } = useGetPostsQuery();

  if (isLoading) return <p>Đang tải…</p>;
  if (isError) return <button onClick={refetch}>Lỗi, thử lại</button>;

  return (
    <ul style={{ opacity: isFetching ? 0.5 : 1 }}>
      {posts.map((p) => <li key={p.id}>{p.title}</li>)}
    </ul>
  );
}
```

| Field | Ý nghĩa |
|---|---|
| `data` | Kết quả mới nhất, có thể của **tham số trước** |
| `currentData` | Chỉ dữ liệu của tham số hiện tại |
| `isLoading` | Đang tải và chưa có dữ liệu |
| `isFetching` | Đang tải, kể cả khi đã có dữ liệu |
| `isUninitialized` | Chưa bắt đầu (bị `skip`) |
| `isSuccess`, `isError`, `error` | Kết quả |

```ts
import { skipToken } from '@reduxjs/toolkit/query/react';

useGetPostQuery(id ?? skipToken);              // chưa có id thì không gọi
useGetPostQuery(id!, { skip: !id });           // cách tương đương
useGetPostsQuery(undefined, { pollingInterval: 5000 });

// chỉ render lại khi bài này đổi
const { post } = useGetPostsQuery(undefined, {
  selectFromResult: ({ data }) => ({ post: data?.find((p) => p.id === 1) }),
});
```

`useLazyGetPostQuery` trả `[trigger, result]` để gọi theo sự kiện.

## 4. Vòng đời cache

```mermaid
stateDiagram-v2
    [*] --> Fetching: component đầu tiên subscribe
    Fetching --> Cached: thành công
    Cached --> Cached: component khác dùng lại
    Cached --> Fetching: tag bị invalidate
    Cached --> Unused: hết subscriber
    Unused --> Cached: subscribe lại trong 60s
    Unused --> [*]: hết keepUnusedDataFor
```

| Option của `createApi` | Mặc định | Ý nghĩa |
|---|---|---|
| `keepUnusedDataFor` | `60` giây | Giữ cache sau khi không còn ai dùng |
| `refetchOnMountOrArgChange` | `false` | `true` hoặc số giây: làm mới khi mount |
| `refetchOnFocus`, `refetchOnReconnect` | `false` | Cần `setupListeners` |
| `invalidationBehavior` | `'delayed'` | Đợi các request đang chạy xong rồi mới invalidate |

Khác TanStack Query: RTK Query **mặc định không** refetch khi mount lại nếu còn cache, và **không** tự retry.

## 5. Mutation và tags

```tsx
import { useAddPostMutation } from '../services/api';

export function NewPost() {
  const [addPost, { isLoading, error }] = useAddPostMutation();

  async function save(formData: FormData) {
    try {
      await addPost({ title: String(formData.get('title')), body: '' }).unwrap();
    } catch {
      // lỗi đã có trong biến error
    }
  }

  return (
    <form action={save}>
      <input name="title" required />
      <button disabled={isLoading}>Lưu</button>
      {error && <p role="alert">Không lưu được</p>}
    </form>
  );
}
```

```mermaid
sequenceDiagram
    participant UI
    participant Q as RTK Query
    participant S as Server
    UI->>Q: addPost()
    Q->>S: POST /posts
    S-->>Q: 201
    Q->>Q: invalidate Post LIST
    Q->>S: GET /posts
    S-->>UI: danh sách mới
```

Tag `id: 'LIST'` là quy ước đại diện cho "cả danh sách": thêm mới thì làm mới danh sách mà không đụng cache từng bài.

## 6. Optimistic update

```ts
import { api, type Post } from './api';

export const likeApi = api.injectEndpoints({
  endpoints: (build) => ({
    renamePost: build.mutation<void, Pick<Post, 'id' | 'title'>>({
      query: ({ id, title }) => ({ url: `posts/${id}`, method: 'PATCH', body: { title } }),
      async onQueryStarted({ id, title }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          api.util.updateQueryData('getPost', id, (draft) => {
            draft.title = title;
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo({ ifUnchanged: true });
          dispatch(api.util.invalidateTags([{ type: 'Post', id }]));
        }
      },
    }),
  }),
});
```

- `updateQueryData` chỉ sửa cache **đã có**; `upsertQueryData` tạo hoặc thay toàn bộ (dùng cho pessimistic update sau khi server trả về).
- `undo({ ifUnchanged: true })` (RTK 2.16) chỉ hoàn tác nếu cache chưa bị dữ liệu mới hơn ghi đè.

## 7. baseQuery tùy biến

Tự refresh token khi 401:

```ts
import { fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query';

const raw = fetchBaseQuery({ baseUrl: '/api', credentials: 'include', timeout: 10_000 });
let refreshing: Promise<boolean> | null = null;

export const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> =
  async (args, api, extra) => {
    let result = await raw(args, api, extra);
    if (result.error?.status === 401) {
      // nhiều request cùng 401 chỉ refresh một lần
      refreshing ??= Promise.resolve(raw({ url: '/refresh', method: 'POST' }, api, extra))
        .then((r) => !r.error)
        .finally(() => { refreshing = null; });
      if (await refreshing) result = await raw(args, api, extra);
    }
    return result;
  };
```

Endpoint không phải HTTP (Firebase, SDK) dùng `queryFn` trả `{ data }` hoặc `{ error }`.

Muốn retry: bọc `retry(fetchBaseQuery(...), { maxRetries: 3 })`.

## 8. Phân trang và infinite query

Phân trang theo số trang: truyền `page` làm tham số, mỗi trang là một cache entry.

Cuộn vô hạn dùng `build.infiniteQuery`:

```ts
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

type Page = { items: string[]; next: number | null };

export const feedApi = createApi({
  reducerPath: 'feedApi',
  baseQuery: fetchBaseQuery({ baseUrl: '/api' }),
  endpoints: (build) => ({
    getFeed: build.infiniteQuery<Page, string, number>({
      infiniteQueryOptions: {
        initialPageParam: 1,
        getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      },
      query: ({ queryArg, pageParam }) => `feed?topic=${queryArg}&page=${pageParam}`,
    }),
  }),
});
```

```tsx
const { data, fetchNextPage, hasNextPage } = feedApi.useGetFeedInfiniteQuery('react');
const items = data?.pages.flatMap((p) => p.items) ?? [];
```

`maxPages` giới hạn số trang giữ lại; `refetchCachedPages: false` chỉ tải lại trang đầu khi refetch.

## 9. Các tùy chọn khác

| Tính năng | Ghi chú |
|---|---|
| `transformResponse` | Đổi dạng dữ liệu trước khi cache |
| `responseSchema`, `argSchema` | Validate runtime bằng Standard Schema (Zod, Valibot) |
| `onCacheEntryAdded` | Streaming: mở WebSocket, cập nhật cache, đóng khi `cacheEntryRemoved` |
| `api.util.prefetch` / `api.usePrefetch` | Tải trước khi hover |
| `api.util.removeQueryData` | Xóa một cache entry (2.16) |
| `api.util.resetApiState()` | Xóa toàn bộ cache, dùng khi logout |
| `@rtk-query/codegen-openapi` | Sinh endpoint từ OpenAPI |

## 10. Lỗi thường gặp

- ❌ Copy `data` vào slice khác → ✅ đọc từ hook hoặc `api.endpoints.getPosts.select()`.
- ❌ Gọi `createApi` cho từng tính năng cùng backend → ✅ một API + `injectEndpoints`, nếu không tags không liên thông.
- ❌ Dùng `data` sau khi đổi `id` và hiện nhầm bài cũ → ✅ `currentData`.
- ❌ Logout không `resetApiState` → người dùng sau thấy cache của người trước.
- ❌ `selectFromResult` trả `data ?? []` → mảng mới mỗi lần → ✅ hằng số `const EMPTY: Post[] = []` ngoài component.

## 11. Câu hỏi phỏng vấn

> [!question]- Cache key của RTK Query là gì?
> Tên endpoint cộng tham số đã serialize. Cùng key thì chia sẻ dữ liệu và request.

> [!question]- Invalidation bằng tag hoạt động thế nào?
> Query khai báo tag nó cung cấp, mutation khai báo tag làm hỏng. Entry còn subscriber được refetch, entry không còn subscriber bị xóa.

> [!question]- RTK Query hay TanStack Query?
> Đã dùng Redux và muốn cache nằm chung store, khai báo endpoint tập trung: RTK Query. Không dùng Redux, muốn linh hoạt theo query key: TanStack Query.

## Tham khảo

- [RTK Query Overview](https://redux.js.org/toolkit/rtk-query/overview)
- [createApi](https://redux.js.org/toolkit/rtk-query/api/createApi)
- [Automated Re-fetching](https://redux.js.org/toolkit/rtk-query/usage/automated-refetching)
- [Manual Cache Updates](https://redux.js.org/toolkit/rtk-query/usage/manual-cache-updates)

---

- Trước đó: [Async và middleware](05-redux-async-and-middleware.md)
- Tiếp theo: [Zustand](07-zustand.md)
