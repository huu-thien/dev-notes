---
title: "Zustand: store gọn với hook"
status: done
---

# Zustand: store gọn với hook

> [!summary] Tóm tắt 30 giây
> - `create()` trả về một hook; state và hàm sửa state nằm chung, không cần Provider.
> - Component chọn phần cần dùng bằng **selector**; chỉ render lại khi kết quả đổi (`Object.is`).
> - `set` gộp **nông** ở tầng đầu; object lồng phải tự copy hoặc dùng middleware `immer`.
> - Selector trả object/mảng mới phải bọc `useShallow`.
> - SSR: tạo store theo từng request và truyền qua Context.
> - Áp dụng: zustand 5.1.

## Mục lục

- [1. Cài đặt và store đầu tiên](#1-cài-đặt-và-store-đầu-tiên)
- [2. Selector và render](#2-selector-và-render)
- [3. set, get và bất biến](#3-set-get-và-bất-biến)
- [4. Ngoài React](#4-ngoài-react)
- [5. TypeScript và slices pattern](#5-typescript-và-slices-pattern)
- [6. Middleware](#6-middleware)
- [7. SSR và Next.js](#7-ssr-và-nextjs)
- [8. Test](#8-test)
- [9. Nâng cấp từ v4](#9-nâng-cấp-từ-v4)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Cài đặt và store đầu tiên

```bash
npm install zustand
```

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
import { useUserStore } from './userStore';

export default function Profile() {
  const user = useUserStore((s) => s.user);
  const setUser = useUserStore((s) => s.setUser);
  const clearUser = useUserStore((s) => s.clearUser);

  return (
    <>
      <p>Username: {user.username} · Email: {user.email}</p>
      <form action={(fd) => setUser({ username: fd.get('username'), email: fd.get('email') })}>
        <input name="username" placeholder="Username mới" />
        <input name="email" placeholder="Email mới" />
        <button>Cập nhật</button>
      </form>
      <button onClick={clearUser}>Xóa hồ sơ</button>
    </>
  );
}
```

## 2. Selector và render

```mermaid
flowchart LR
    S["set()"] --> N["báo mọi subscriber"]
    N --> C["mỗi component chạy lại selector"]
    C --> E{"Object.is(cũ, mới)?"}
    E -- "bằng" --> K["không render"]
    E -- "khác" --> R["render lại"]
```

```js
// ❌ không selector: render khi BẤT KỲ field nào đổi
const { user } = useUserStore();

// ❌ zustand 5: object mới mỗi lần → "Maximum update depth exceeded"
const { name, email } = useUserStore((s) => ({ name: s.user.username, email: s.user.email }));
```

```js
// ✅ chọn từng giá trị
const name = useUserStore((s) => s.user.username);

// ✅ hoặc so nông
import { useShallow } from 'zustand/react/shallow';
const { name, email } = useUserStore(
  useShallow((s) => ({ name: s.user.username, email: s.user.email })),
);
```

Selector có `?? []` cũng tạo mảng mới: khai báo `const EMPTY = []` bên ngoài.

Cần hàm so sánh riêng: `createWithEqualityFn` từ `zustand/traditional` (cần cài `use-sync-external-store`).

## 3. set, get và bất biến

```js
import { create } from 'zustand';

const useStore = create((set, get) => ({
  count: 0,
  nested: { a: 1, b: 2 },
  inc: () => set((s) => ({ count: s.count + 1 })),
  double: () => set({ count: get().count * 2 }),
  setA: (a) => set((s) => ({ nested: { ...s.nested, a } })),
  load: async () => {
    const res = await fetch('/api/count');
    set({ count: (await res.json()).count });
  },
}));
```

- `set(partial)` gộp nông: `set({ count: 1 })` giữ nguyên `nested`.
- `set({ nested: { a: 9 } })` **mất** `b`.
- `set(next, true)` thay toàn bộ state; TypeScript v5 bắt buộc truyền đủ state, kể cả các action.
- Action bất đồng bộ là hàm async thường, không cần thunk. Dữ liệu server vẫn nên dùng [TanStack Query](09-tanstack-query.md).

## 4. Ngoài React

```js
useStore.getState().inc();
useStore.setState({ count: 10 });
const unsubscribe = useStore.subscribe((state, prev) => {
  if (state.count !== prev.count) console.log(state.count);
});
unsubscribe();
```

Store không gắn React: `createStore` từ `zustand/vanilla`, đọc trong component bằng `useStore(store, selector)`.

Giá trị đổi liên tục (vị trí chuột, tiến trình animation) có thể `subscribe` trong effect và ghi thẳng DOM để khỏi render.

## 5. TypeScript và slices pattern

Viết `create<T>()(...)` với cặp ngoặc thừa để suy luận kiểu đúng khi có middleware.

```ts
import { create, type StateCreator } from 'zustand';

type CartSlice = { items: string[]; add: (id: string) => void };
type UiSlice = { open: boolean; toggle: () => void; addAndOpen: (id: string) => void };
type Store = CartSlice & UiSlice;

const cartSlice: StateCreator<Store, [], [], CartSlice> = (set) => ({
  items: [],
  add: (id) => set((s) => ({ items: [...s.items, id] })),
});

const uiSlice: StateCreator<Store, [], [], UiSlice> = (set, get) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  addAndOpen: (id) => {
    get().add(id);
    set({ open: true });
  },
});

export const useShop = create<Store>()((...a) => ({ ...cartSlice(...a), ...uiSlice(...a) }));
```

Store độc lập nhau thì tạo nhiều `create` riêng; cần gọi chéo thì gộp slice.

## 6. Middleware

| Middleware | Import | Việc |
|---|---|---|
| `persist` | `zustand/middleware` | Lưu vào localStorage hoặc storage khác |
| `devtools` | `zustand/middleware` | Nối Redux DevTools |
| `subscribeWithSelector` | `zustand/middleware` | `subscribe(selector, listener)` |
| `immer` | `zustand/middleware/immer` | Sửa draft (cần cài `immer`) |

```ts
import { create } from 'zustand';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

type State = {
  token: string | null;
  prefs: { theme: 'light' | 'dark' };
  toggleTheme: () => void;
};

export const useSettings = create<State>()(
  devtools(
    persist(
      immer((set) => ({
        token: null,
        prefs: { theme: 'light' },
        toggleTheme: () =>
          set((s) => {
            s.prefs.theme = s.prefs.theme === 'light' ? 'dark' : 'light';
          }),
      })),
      {
        name: 'settings',
        storage: createJSONStorage(() => localStorage),
        partialize: (s) => ({ prefs: s.prefs }),   // không lưu token
        version: 1,
        migrate: (old, version) =>
          version === 0 ? { prefs: { theme: (old as { theme: 'light' | 'dark' }).theme } } : (old as State),
      },
    ),
    { name: 'settings-store' },
  ),
);
```

Lưu ý của `persist`:

- `version` khác mà không có `migrate` thì dữ liệu cũ bị bỏ qua.
- `merge` mặc định gộp nông: thêm field lồng mới có thể bị object cũ ghi đè mất.
- Storage đồng bộ thì state có ngay khi tạo store; storage bất đồng bộ thì render đầu thấy giá trị khởi tạo, chờ `useSettings.persist.hasHydrated()` hoặc `onFinishHydration`.
- Zustand 5 không tự ghi state khởi tạo vào storage lúc tạo store.
- Map, Set, Date cần `replacer`/`reviver`.

## 7. SSR và Next.js

Biến store ở cấp module bị **dùng chung giữa các request** trên server: dữ liệu người này có thể lộ sang người khác. Tạo store theo request:

```tsx
'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { createStore, useStore } from 'zustand';

type Counter = { count: number; inc: () => void };
const makeStore = (count: number) =>
  createStore<Counter>()((set) => ({ count, inc: () => set((s) => ({ count: s.count + 1 })) }));

const Ctx = createContext<ReturnType<typeof makeStore> | null>(null);

export function CounterProvider({ initialCount, children }: { initialCount: number; children: ReactNode }) {
  const [store] = useState(() => makeStore(initialCount));
  return <Ctx value={store}>{children}</Ctx>;
}

export function useCounter<T>(selector: (s: Counter) => T) {
  const store = useContext(Ctx);
  if (!store) throw new Error('Thiếu CounterProvider');
  return useStore(store, selector);
}
```

Server Component không đọc hay ghi store; chỉ truyền dữ liệu serialize được xuống Provider. Xem [Server rendering và Server Components](../react/15-server-rendering-and-server-components.md).

Với `persist` + SSR, HTML server dùng giá trị khởi tạo còn client có giá trị đã lưu, gây **hydration mismatch**. Đặt `skipHydration: true` rồi gọi `store.persist.rehydrate()` trong `useEffect`.

## 8. Test

Store module giữ state giữa các test, phải reset:

```js
import { afterEach, expect, test } from 'vitest';
import { useUserStore } from './userStore';

afterEach(() => useUserStore.setState(useUserStore.getInitialState(), true));

test('cập nhật user', () => {
  useUserStore.getState().setUser({ username: 'an' });
  expect(useUserStore.getState().user.username).toBe('an');
});
```

## 9. Nâng cấp từ v4

| v4 | v5 |
|---|---|
| `import create from 'zustand'` | `import { create } from 'zustand'` (bỏ default export) |
| `create()(selector, shallow)` | `useShallow` hoặc `createWithEqualityFn` |
| Selector trả object mới: chỉ render thừa | Có thể lặp vô hạn |
| React 16.8 trở lên | React 18 trở lên |
| `persist` ghi state khởi tạo | Không ghi |

Bản 5.1 bổ sung cho `persist`: storage trả promise được hỗ trợ tốt hơn, `await store.persist.rehydrate()`; `devtools` có `actionCreators`.

## 10. Lỗi thường gặp

- ❌ Gọi `useStore()` không selector.
- ❌ `state.items.push(x)` không có `immer` → reference không đổi, UI không cập nhật.
- ❌ Lưu dữ liệu dẫn xuất (`total`) → ✅ tính trong selector trả primitive.
- ❌ `persist` cả access token vào localStorage → XSS đọc được; ưu tiên cookie `HttpOnly`.
- ❌ Dùng store module cho dữ liệu theo request khi SSR.

## 11. Câu hỏi phỏng vấn

> [!question]- Zustand không có Provider thì component biết state đổi bằng cách nào?
> Hook subscribe vào store qua `useSyncExternalStore`; selector quyết định có render hay không.

> [!question]- Zustand khác Redux ở đâu?
> Không bắt buộc action/reducer, không cần Provider, API nhỏ. Đổi lại ít quy ước hơn; lịch sử action chỉ có ý nghĩa khi bạn đặt tên cho chúng qua `devtools`.

> [!question]- Khi nào cần `useShallow`?
> Khi selector tạo object hoặc mảng mới mà nội dung cấp đầu thường không đổi.

## Tham khảo

- [Zustand docs](https://zustand.docs.pmnd.rs/)
- [Migrating to v5](https://zustand.docs.pmnd.rs/reference/migrations/migrating-to-v5)
- [persist middleware](https://zustand.docs.pmnd.rs/reference/middlewares/persist)
- [Next.js guide](https://zustand.docs.pmnd.rs/learn/guides/nextjs)

---

- Trước đó: [RTK Query](06-rtk-query.md)
- Tiếp theo: [Jotai](08-jotai.md)
