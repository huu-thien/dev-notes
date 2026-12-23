---
title: "Local state và Context làm nơi chia sẻ state"
status: done
---

# Local state và Context làm nơi chia sẻ state

> [!summary] Tóm tắt 30 giây
> - Đi theo thứ tự: state cục bộ → **lifting state up** → **composition** → Context.
> - `useReducer` gom logic chuyển trạng thái vào một hàm thuần; Context đưa `state` và `dispatch` xuống sâu.
> - Context **không có selector**: `value` đổi (so bằng `Object.is`) thì mọi consumer render lại.
> - Tách context theo tần suất đổi, giữ `value` ổn định.
> - Áp dụng: React 19.3 (`<Context value>`, `use(Context)`).

API chi tiết của `useContext` và `useReducer` nằm ở [Context và reducer](../react/10-context-and-reducer.md). Bài này nói về **thiết kế**.

## Mục lục

- [1. Lifting state up](#1-lifting-state-up)
- [2. Composition trước khi dùng Context](#2-composition-trước-khi-dùng-context)
- [3. Context cộng useReducer](#3-context-cộng-usereducer)
- [4. Vì sao Context gây render thừa](#4-vì-sao-context-gây-render-thừa)
- [5. Cách giảm render thừa](#5-cách-giảm-render-thừa)
- [6. Context chứa store](#6-context-chứa-store)
- [7. Context so với Redux](#7-context-so-với-redux)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lifting state up

Dữ liệu trong React đi **một chiều** từ cha xuống. Hai component anh em muốn dùng chung state thì đưa state lên cha chung gần nhất; con báo ngược lên bằng callback.

```jsx
import { useState } from 'react';

function Search({ products }) {
  const [query, setQuery] = useState('');
  const visible = products.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <>
      <SearchBox value={query} onChange={setQuery} />
      <ProductList products={visible} />
    </>
  );
}

function SearchBox({ value, onChange }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} />;
}

function ProductList({ products }) {
  return (
    <ul>
      {products.map((p) => <li key={p.id}>{p.name}</li>)}
    </ul>
  );
}
```

Không có cha phù hợp thì tạo một component bọc và đặt state ở đó.

## 2. Composition trước khi dùng Context

**Prop drilling**: truyền prop qua nhiều tầng không dùng đến nó. Nhiều trường hợp chỉ cần truyền **element** thay vì dữ liệu:

```jsx
// ❌ Layout và Header phải biết user chỉ để chuyển tiếp
<Layout user={user} />

// ✅ Layout chỉ nhận chỗ trống để đặt element
<Layout header={<Header avatar={<Avatar user={user} />} />}>
  <Content />
</Layout>
```

Thêm lợi ích: element truyền qua `children`/prop giữ nguyên reference khi component nhận tự render lại, nên React bỏ qua được cây con đó.

## 3. Context cộng useReducer

Phù hợp khi một **khu vực** của app (giỏ hàng, wizard) có state nhiều bước và nhiều component sâu cần đọc.

```tsx
import { createContext, use, useReducer, type Dispatch, type ReactNode } from 'react';

type Item = { id: string; name: string; qty: number };
type State = { items: Item[] };
type Action =
  | { type: 'added'; item: Omit<Item, 'qty'> }
  | { type: 'removed'; id: string }
  | { type: 'cleared' };

function cartReducer(state: State, action: Action): State {
  switch (action.type) {
    case 'added': {
      const found = state.items.find((i) => i.id === action.item.id);
      return {
        items: found
          ? state.items.map((i) => (i === found ? { ...i, qty: i.qty + 1 } : i))
          : [...state.items, { ...action.item, qty: 1 }],
      };
    }
    case 'removed':
      return { items: state.items.filter((i) => i.id !== action.id) };
    case 'cleared':
      return { items: [] };
  }
}

const CartState = createContext<State | null>(null);
const CartDispatch = createContext<Dispatch<Action> | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [] });
  return (
    <CartDispatch value={dispatch}>
      <CartState value={state}>{children}</CartState>
    </CartDispatch>
  );
}

export function useCart() {
  const state = use(CartState);
  if (state === null) throw new Error('useCart phải nằm trong CartProvider');
  return state;
}

export function useCartDispatch() {
  const dispatch = use(CartDispatch);
  if (dispatch === null) throw new Error('useCartDispatch phải nằm trong CartProvider');
  return dispatch;
}
```

Vì sao tách hai context: `dispatch` có identity **ổn định** suốt đời component, nên nút "Thêm vào giỏ" chỉ đọc `CartDispatch` sẽ không render lại khi giỏ đổi.

```tsx
function AddButton({ id, name }: { id: string; name: string }) {
  const dispatch = useCartDispatch();
  return <button onClick={() => dispatch({ type: 'added', item: { id, name } })}>Thêm</button>;
}
```

> [!note] Cú pháp cũ
> Trước React 19 viết `<CartState.Provider value={state}>`. Cú pháp này vẫn chạy nhưng React thông báo sẽ deprecate trong bản sau. `use(Context)` giống `useContext(Context)` và gọi được trong `if` hay sau `return` sớm.

## 4. Vì sao Context gây render thừa

```mermaid
flowchart TD
    P["Provider: value = {user, theme}"] --> A["Header: chỉ đọc theme"]
    P --> B["Profile: chỉ đọc user"]
    P -. "đổi user" .-> A
    P -. "đổi user" .-> B
```

React so `value` cũ và mới bằng `Object.is`. Khác nhau thì **mọi** component đọc context đó render lại, kể cả khi field nó dùng không đổi. `memo` không chặn được: context xuyên qua memo.

```jsx
// ❌ object mới mỗi lần App render, mọi consumer render lại
<AuthContext value={{ user, login }}>
```

```jsx
// ✅ value chỉ đổi khi user đổi (không cần viết tay nếu bật React Compiler)
const login = useCallback((c) => api.login(c).then(setUser), []);
const value = useMemo(() => ({ user, login }), [user, login]);
return <AuthContext value={value}>{children}</AuthContext>;
```

## 5. Cách giảm render thừa

| Cách | Khi nào |
|---|---|
| Ổn định `value` (`useMemo`, hằng số ngoài component, React Compiler) | Luôn luôn |
| Tách context theo tần suất đổi (state / dispatch, theme / user) | Consumer chỉ cần một phần |
| Đặt Provider thấp nhất có thể | State chỉ phục vụ một trang |
| Component ngoài đọc context, truyền xuống component `memo` bằng props | Phần con nặng, chỉ cần một field |
| Chuyển sang store có selector | State đổi liên tục, nhiều consumer |

Đừng tối ưu khi chưa đo: context đổi vài lần mỗi phiên (theme, ngôn ngữ) thì render thừa không đáng kể.

## 6. Context chứa store

Cách mà nhiều thư viện làm: context chỉ chứa **đối tượng store** (không đổi), component subscribe bằng selector. Vừa có store riêng cho mỗi Provider, vừa không render thừa.

```tsx
import { createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';

type Store<S> = {
  get: () => S;
  set: (next: S) => void;
  subscribe: (fn: () => void) => () => void;
};

function createStore<S>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next) => {
      state = next;
      listeners.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

type Filter = { query: string; page: number };
const FilterContext = createContext<Store<Filter> | null>(null);

export function FilterProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createStore<Filter>({ query: '', page: 1 }));
  return <FilterContext value={store}>{children}</FilterContext>;
}

export function useFilter<T>(selector: (s: Filter) => T): T {
  const store = use(FilterContext);
  if (!store) throw new Error('Thiếu FilterProvider');
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => selector(store.get()),
  );
}
```

Selector phải trả về giá trị ổn định (primitive hoặc reference có sẵn trong state). Trả object mới mỗi lần sẽ gây vòng lặp render. Trong dự án thật, dùng [Zustand](07-zustand.md) thay vì tự viết.

## 7. Context so với Redux

| Tiêu chí | Context + useReducer | Redux Toolkit |
|---|---|---|
| Debug | React DevTools xem value hiện tại | Lịch sử action, diff state, time travel |
| Middleware | Không | thunk, listener, tùy biến |
| Mở rộng | Tự thiết kế | slice, `combineSlices`, RTK Query |
| Ngoài React / framework khác | Không | Store dùng được ở bất kỳ đâu |
| Hiệu năng | Mọi consumer render khi value đổi | `useSelector` chỉ render khi kết quả chọn đổi |

## 8. Lỗi thường gặp

```jsx
// ❌ Provider cùng component với consumer: useContext không thấy nó
function Page() {
  const theme = useContext(ThemeContext);     // đọc Provider phía TRÊN Page
  return <ThemeContext value="dark">...</ThemeContext>;
}
```

```jsx
// ✅ consumer nằm trong cây con của Provider
function Page() {
  return (
    <ThemeContext value="dark">
      <Toolbar />
    </ThemeContext>
  );
}
```

- ❌ Một `AppContext` chứa tất cả → ✅ mỗi mối quan tâm một context.
- ❌ Giá trị mặc định `{}` che lỗi thiếu Provider → ✅ mặc định `null` và ném lỗi trong custom hook.
- ❌ Đưa dữ liệu API vào Context rồi tự viết loading/error → ✅ [TanStack Query](09-tanstack-query.md).
- Provider lồng nhau: consumer nhận `value` của Provider **gần nhất** phía trên.

## 9. Câu hỏi phỏng vấn

> [!question]- Cách tránh prop drilling?
> Composition (truyền element), Context, hoặc store ngoài. Thử composition trước vì không tạo phụ thuộc ẩn.

> [!question]- Cha bọc con trong Provider, value đổi, component không đọc context có render lại không?
> Không vì context. Nhưng nếu nó là con được tạo bên trong component giữ state của Provider thì vẫn render do cha render. Truyền qua `children` thì element giữ reference cũ và được bỏ qua.

> [!question]- `React.memo` có chặn được render do context không?
> Không. Component đọc context sẽ render khi value đổi dù props y nguyên.

## Tham khảo

- [React: Passing Data Deeply with Context](https://react.dev/learn/passing-data-deeply-with-context)
- [React: Scaling Up with Reducer and Context](https://react.dev/learn/scaling-up-with-reducer-and-context)
- [React: useContext](https://react.dev/reference/react/useContext)
- [React: Sharing State Between Components](https://react.dev/learn/sharing-state-between-components)

---

- Trước đó: [Chọn cách quản lý state](01-choosing-state.md)
- Tiếp theo: [Redux cơ bản](03-redux-fundamentals.md)
