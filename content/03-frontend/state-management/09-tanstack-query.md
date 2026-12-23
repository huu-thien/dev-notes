---
title: "TanStack Query: quản lý server state"
status: done
---

# TanStack Query: quản lý server state

> [!summary] Tóm tắt 30 giây
> - TanStack Query (trước là React Query) là **bộ quản lý cache** cho dữ liệu bất đồng bộ.
> - Cache theo **query key**; key giống nhau thì chung dữ liệu và chung request.
> - Mặc định: `staleTime: 0`, `gcTime` 5 phút, retry 3 lần (server: 0), refetch khi mount, focus lại cửa sổ, có mạng lại.
> - Ghi dữ liệu bằng **mutation**, xong thì **invalidate** hoặc ghi thẳng cache.
> - Áp dụng: `@tanstack/react-query` 5.108, React 18+.

## Mục lục

- [1. Setup](#1-setup)
- [2. Query key và query function](#2-query-key-và-query-function)
- [3. Trạng thái của query](#3-trạng-thái-của-query)
- [4. staleTime và gcTime](#4-staletime-và-gctime)
- [5. Query phụ thuộc và phân trang](#5-query-phụ-thuộc-và-phân-trang)
- [6. Infinite query](#6-infinite-query)
- [7. Mutation và invalidation](#7-mutation-và-invalidation)
- [8. Optimistic update](#8-optimistic-update)
- [9. Suspense](#9-suspense)
- [10. Prefetch và SSR](#10-prefetch-và-ssr)
- [11. Test và DevTools](#11-test-và-devtools)
- [12. Cách cũ và migration](#12-cách-cũ-và-migration)
- [13. Lỗi thường gặp](#13-lỗi-thường-gặp)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Setup

```bash
npm install @tanstack/react-query @tanstack/react-query-devtools
```

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
});

export function Root() {
  return (
    <QueryClientProvider client={queryClient}>
      <App />
      <ReactQueryDevtools />
    </QueryClientProvider>
  );
}
```

## 2. Query key và query function

```tsx
import { queryOptions, useQuery } from '@tanstack/react-query';

type Product = { id: number; name: string };

export const productsQuery = (keyword: string) =>
  queryOptions({
    queryKey: ['products', { keyword }],
    queryFn: async ({ signal }): Promise<Product[]> => {
      const res = await fetch(`/api/products?q=${encodeURIComponent(keyword)}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

export function Search({ keyword }: { keyword: string }) {
  const { data, isPending, isError, error } = useQuery(productsQuery(keyword));
  if (isPending) return <p>Đang tải…</p>;
  if (isError) return <p role="alert">{error.message}</p>;
  return <ul>{data.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}
```

- Mọi biến mà `queryFn` dùng phải nằm trong `queryKey`, giống deps của effect.
- Thứ tự phần tử trong mảng key có ý nghĩa; thứ tự thuộc tính trong object thì không.
- `queryFn` phải **throw** khi lỗi; `fetch` không tự throw với 4xx/5xx.
- `queryOptions` cho phép dùng lại cùng cấu hình ở `useQuery`, prefetch, `getQueryData` với kiểu đúng.

Hai vấn đề quen thuộc của ô tìm kiếm được giải quyết sẵn:

- **Kết quả về lộn thứ tự**: mỗi từ khóa là một cache entry riêng, component chỉ hiển thị entry của key hiện tại; `signal` cho phép hủy request cũ. Thêm debounce để bớt request.
- **Tìm lại từ khóa cũ không gọi lại**: cache theo key, đặt `staleTime` đủ lớn.

Tự làm bằng tay thì dùng `AbortController` và một `Map` cache; thư viện SWR của Vercel là lựa chọn nhẹ hơn cho cùng việc.

## 3. Trạng thái của query

Hai trục độc lập:

| `status` (có dữ liệu chưa) | `fetchStatus` (đang gọi không) |
|---|---|
| `pending`, `success`, `error` | `fetching`, `paused`, `idle` |

| Cờ | Ý nghĩa |
|---|---|
| `isPending` | Chưa có dữ liệu (kể cả query đang bị tắt) |
| `isFetching` | `queryFn` đang chạy |
| `isLoading` | `isPending && isFetching`: lần tải đầu |
| `isPlaceholderData` | Đang hiện dữ liệu tạm |

Query `enabled: false` có `isPending: true` nhưng `isLoading: false`; dùng nhầm `isPending` làm spinner quay mãi.

## 4. staleTime và gcTime

```mermaid
stateDiagram-v2
    [*] --> fetching
    fetching --> fresh: thành công
    fresh --> stale: hết staleTime
    stale --> fetching: mount, focus, reconnect, invalidate
    stale --> inactive: không còn component dùng
    inactive --> [*]: hết gcTime
```

| Option | Mặc định | Ý nghĩa |
|---|---|---|
| `staleTime` | `0` | Thời gian dữ liệu được coi là mới, không refetch |
| `gcTime` | 5 phút | Giữ cache không còn ai dùng |
| `retry` | 3 (client), 0 (server) | Số lần thử lại, backoff lũy thừa |
| `refetchOnMount`, `refetchOnWindowFocus`, `refetchOnReconnect` | `true` | Chỉ khi dữ liệu stale |
| `refetchInterval` | tắt | Polling |
| `structuralSharing` | `true` | Phần không đổi giữ reference cũ |

`staleTime` trả lời "bao lâu thì nên hỏi lại", `gcTime` trả lời "bao lâu thì quên". `staleTime: 'static'` nghĩa là không bao giờ tự làm mới, kể cả khi invalidate.

## 5. Query phụ thuộc và phân trang

```tsx
import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

const user = useQuery({ queryKey: ['user', email], queryFn: () => getUser(email) });
const userId = user.data?.id;

const projects = useQuery({
  queryKey: ['projects', userId],
  queryFn: userId ? () => getProjects(userId) : skipToken,
});

const list = useQuery({
  queryKey: ['todos', page],
  queryFn: () => getTodos(page),
  placeholderData: keepPreviousData, // giữ trang cũ trong lúc tải trang mới
});
```

Query phụ thuộc tạo **waterfall**; nếu backend cho phép, lấy một lần. Nhiều query song song động dùng `useQueries`.

`select` biến đổi dữ liệu cho riêng một component và chỉ render khi kết quả chọn đổi:

```ts
useQuery({ ...productsQuery(''), select: (list) => list.length });
```

## 6. Infinite query

```tsx
import { useInfiniteQuery } from '@tanstack/react-query';

type Page = { items: { id: number; title: string }[]; nextCursor: number | null };

export function Feed() {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['feed'],
    queryFn: async ({ pageParam }): Promise<Page> =>
      (await fetch(`/api/feed?cursor=${pageParam}`)).json(),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextCursor, // null/undefined = hết
  });

  return (
    <>
      {data?.pages.flatMap((p) => p.items).map((i) => <p key={i.id}>{i.title}</p>)}
      <button disabled={!hasNextPage || isFetchingNextPage} onClick={() => fetchNextPage()}>
        Tải thêm
      </button>
    </>
  );
}
```

`maxPages` giới hạn số trang giữ trong bộ nhớ.

## 7. Mutation và invalidation

```tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function AddTodo() {
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: async (title: string) => {
      const res = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    // return promise: mutation còn pending tới khi refetch xong
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['todos'] }),
  });

  return (
    <form action={(fd) => add.mutate(String(fd.get('title')))}>
      <input name="title" required />
      <button disabled={add.isPending}>Thêm</button>
      {add.isError && <p role="alert">{add.error.message}</p>}
    </form>
  );
}
```

- `invalidateQueries` đánh dấu stale và refetch query đang active; khớp theo **tiền tố** key (`['todos']` khớp `['todos', 1]`).
- `mutate` không ném lỗi ra ngoài; `mutateAsync` trả promise.
- Callback khai báo trong `useMutation` luôn chạy; callback truyền vào `mutate()` không chạy nếu component đã unmount.
- Server trả bản ghi mới thì có thể `queryClient.setQueryData(['todos', id], data)` thay vì refetch.

## 8. Optimistic update

**Cách 1: chỉ sửa UI**, khi một nơi hiển thị:

```tsx
<ul>
  {todos.map((t) => <li key={t.id}>{t.title}</li>)}
  {add.isPending && <li style={{ opacity: 0.5 }}>{add.variables}</li>}
</ul>
```

Component khác muốn xem mutation đang chạy: đặt `mutationKey` và dùng `useMutationState`.

**Cách 2: sửa cache**, khi nhiều nơi cần:

```ts
useMutation({
  mutationFn: updateTodo,
  onMutate: async (next: Todo, context) => {
    await context.client.cancelQueries({ queryKey: ['todos'] });
    const previous = context.client.getQueryData<Todo[]>(['todos']);
    context.client.setQueryData<Todo[]>(['todos'], (old = []) =>
      old.map((t) => (t.id === next.id ? next : t)),
    );
    return { previous };
  },
  onError: (_err, _next, onMutateResult, context) => {
    context.client.setQueryData(['todos'], onMutateResult?.previous);
  },
  onSettled: (_d, _e, _v, _r, context) =>
    context.client.invalidateQueries({ queryKey: ['todos'] }),
});
```

```mermaid
sequenceDiagram
    participant UI
    participant C as Cache
    participant S as Server
    UI->>C: onMutate: hủy refetch, lưu snapshot, ghi tạm
    C-->>UI: hiển thị ngay
    UI->>S: gửi request
    S-->>UI: lỗi
    UI->>C: onError: khôi phục snapshot
    UI->>S: onSettled: refetch
```

React 19 có `useOptimistic` cho Actions, xem [Forms và Actions](../react/06-forms-and-actions.md).

## 9. Suspense

```tsx
import { Suspense } from 'react';
import { QueryErrorResetBoundary, useSuspenseQuery } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';

function Products() {
  const { data } = useSuspenseQuery(productsQuery('')); // data luôn có kiểu đã định nghĩa
  return <ul>{data.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}

export function Page() {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={({ resetErrorBoundary }) => <button onClick={resetErrorBoundary}>Thử lại</button>}
        >
          <Suspense fallback={<p>Đang tải…</p>}>
            <Products />
          </Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}
```

- Có `useSuspenseQuery`, `useSuspenseInfiniteQuery`, `useSuspenseQueries`; không có `enabled` và `placeholderData`.
- Đổi key mà không muốn nháy fallback: bọc cập nhật trong `startTransition`.
- Hai `useSuspenseQuery` liên tiếp trong một component chạy **tuần tự**; dùng `useSuspenseQueries` để song song.
- Lỗi chỉ ném ra boundary khi chưa có dữ liệu nào.

## 10. Prefetch và SSR

```tsx
// app/posts/page.tsx (Next.js App Router, Server Component)
import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { postsQuery } from './queries';
import Posts from './posts'; // 'use client', gọi useSuspenseQuery(postsQuery)

export default async function PostsPage() {
  const queryClient = new QueryClient(); // một client cho mỗi request
  await queryClient.query(postsQuery).catch(() => {});

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Posts />
    </HydrationBoundary>
  );
}
```

`queryClient.query()` trả cache nếu còn mới, ngược lại fetch; mặc định không retry. `.catch` để lỗi prefetch không làm hỏng trang (client sẽ tự thử lại).

Prefetch ở client khi hover: `queryClient.query(productsQuery('a')).catch(() => {})`.

Đặt `staleTime` lớn hơn 0 khi SSR, nếu không client refetch ngay sau hydrate.

## 11. Test và DevTools

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';

export function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
```

Mỗi test một client mới để cache không rò; tắt retry để test lỗi không chờ. Mock HTTP bằng MSW.

## 12. Cách cũ và migration

| Cũ | Hiện tại |
|---|---|
| `useQuery(key, fn, options)` (v4) | `useQuery({ queryKey, queryFn, ... })` |
| `cacheTime` | `gcTime` |
| `status: 'loading'`, `isLoading` kiểu cũ | `pending`, `isPending` |
| `keepPreviousData: true` | `placeholderData: keepPreviousData` |
| `onSuccess`/`onError` trên `useQuery` | Đã bỏ; xử lý khi render hoặc ở `QueryCache` |
| `useErrorBoundary` | `throwOnError` |
| `<Hydrate>` | `<HydrationBoundary>` |
| `fetchQuery`, `prefetchQuery`, `ensureQueryData` | `query()` (còn chạy nhưng **deprecated**, bỏ ở major sau) |
| `fetchInfiniteQuery`, `prefetchInfiniteQuery` | `infiniteQuery()` |

`query()` chỉ có ở các bản 5 gần đây; dự án khóa bản cũ hơn vẫn dùng `prefetchQuery`/`fetchQuery`.

## 13. Lỗi thường gặp

- ❌ Thiếu biến trong `queryKey` → đổi bộ lọc vẫn thấy dữ liệu cũ.
- ❌ `useEffect` copy `data` vào `useState` → ✅ dùng thẳng `data`, hoặc `select`.
- ❌ `new QueryClient()` trong thân component → cache mất mỗi lần render → ✅ cấp module (SPA) hoặc `useState(() => new QueryClient())`.
- ❌ `queryFn` không throw khi `!res.ok`.
- ❌ Cùng key cho `useQuery` và `useInfiniteQuery` → cấu trúc cache đụng nhau.
- ❌ Đặt `staleTime: 0` rồi ngạc nhiên vì refetch mỗi lần focus.

## 14. Câu hỏi phỏng vấn

> [!question]- TanStack Query có phải thư viện fetch không?
> Không. Nó quản lý cache và đồng bộ; việc gọi mạng do `queryFn` làm (fetch, Axios, GraphQL).

> [!question]- `staleTime` khác `gcTime`?
> `staleTime` quyết định khi nào refetch; `gcTime` quyết định khi nào xóa cache không còn dùng.

> [!question]- Có còn cần Redux khi đã dùng TanStack Query?
> Chỉ cho client state còn lại; thường nhỏ, Context hoặc Zustand đủ.

## Tham khảo

- [TanStack Query: Important Defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults)
- [QueryClient](https://tanstack.com/query/latest/docs/reference/QueryClient)
- [Optimistic Updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates)
- [Advanced SSR](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr)
- [Migrating to v5](https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5)

---

- Trước đó: [Jotai](08-jotai.md)
- Tiếp theo: [Câu hỏi phỏng vấn](10-interview-questions.md)
