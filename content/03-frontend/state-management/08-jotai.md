---
title: "Jotai: state theo atom"
status: done
---

# Jotai: state theo atom

> [!summary] Tóm tắt 30 giây
> - **Atom** là định nghĩa một mảnh state; **giá trị** nằm trong store, không nằm trong atom.
> - Atom dẫn xuất tự theo dõi phụ thuộc qua `get`, giống công thức trong bảng tính.
> - Component render lại chỉ khi atom nó đọc đổi: không cần viết selector.
> - Atom async làm việc với `<Suspense>`.
> - Áp dụng: jotai 3.1 (ESM only, React 18+, TypeScript 5.5+, Node 22.12+).

## Mục lục

- [1. Atom cơ bản](#1-atom-cơ-bản)
- [2. Ba hook](#2-ba-hook)
- [3. Atom dẫn xuất và atom ghi](#3-atom-dẫn-xuất-và-atom-ghi)
- [4. Atom bất đồng bộ](#4-atom-bất-đồng-bộ)
- [5. Provider và store](#5-provider-và-store)
- [6. Utilities thường dùng](#6-utilities-thường-dùng)
- [7. Danh sách lớn](#7-danh-sách-lớn)
- [8. Migration từ v2](#8-migration-từ-v2)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Atom cơ bản

```bash
npm install jotai
```

```tsx
import { atom, useAtom, useAtomValue } from 'jotai';

const countAtom = atom(0);
const doubledAtom = atom((get) => get(countAtom) * 2);

export function Counter() {
  const [count, setCount] = useAtom(countAtom);
  return <button onClick={() => setCount((c) => c + 1)}>{count}</button>;
}

export function Doubled() {
  return <p>{useAtomValue(doubledAtom)}</p>;
}
```

```mermaid
flowchart BT
    A["priceAtom"] --> C["totalAtom"]
    B["qtyAtom"] --> C
    D["vatAtom"] --> E["grandTotalAtom"]
    C --> E
```

Đổi `qtyAtom` thì chỉ `totalAtom`, `grandTotalAtom` và component đọc chúng tính lại.

## 2. Ba hook

| Hook | Trả về | Subscribe |
|---|---|---|
| `useAtom(a)` | `[value, set]` | Có |
| `useAtomValue(a)` | `value` | Có |
| `useSetAtom(a)` | `set` | Không, nên component chỉ ghi không render khi giá trị đổi |

## 3. Atom dẫn xuất và atom ghi

```ts
import { atom } from 'jotai';

type Todo = { id: number; title: string; done: boolean };

export const todosAtom = atom<Todo[]>([]);
export const filterAtom = atom<'all' | 'done'>('all');

// chỉ đọc
export const visibleAtom = atom((get) => {
  const todos = get(todosAtom);
  return get(filterAtom) === 'done' ? todos.filter((t) => t.done) : todos;
});

// chỉ ghi: đóng vai "action"
export const addTodoAtom = atom(null, (get, set, title: string) => {
  set(todosAtom, [...get(todosAtom), { id: Date.now(), title, done: false }]);
});

// đọc và ghi
export const allDoneAtom = atom(
  (get) => get(todosAtom).every((t) => t.done),
  (_get, set, done: boolean) => set(todosAtom, (list) => list.map((t) => ({ ...t, done }))),
);
```

- `get` trong hàm **read** có theo dõi phụ thuộc; trong hàm **write** thì không.
- Phụ thuộc được tính lại mỗi lần chạy, nên nhánh `if` đổi thì phụ thuộc đổi theo.
- Cập nhật phải bất biến: tạo mảng/object mới.

## 4. Atom bất đồng bộ

```tsx
import { Suspense } from 'react';
import { atom, useAtom, useAtomValue } from 'jotai';

const userIdAtom = atom(1);

const userAtom = atom(async (get, { signal }) => {
  const res = await fetch(`/api/users/${get(userIdAtom)}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { name: string };
});

function User() {
  const user = useAtomValue(userAtom);
  return <h2>{user.name}</h2>;
}

export function App() {
  const [id, setId] = useAtom(userIdAtom);
  return (
    <>
      <button onClick={() => setId(id + 1)}>Người tiếp theo</button>
      <Suspense fallback={<p>Đang tải…</p>}>
        <User />
      </Suspense>
    </>
  );
}
```

- `signal` bị abort khi atom cần tính lại, nên request cũ được hủy.
- Lỗi đi tới Error Boundary gần nhất.
- Atom đọc một atom async cũng phải `async` và `await get(...)`.
- Không muốn suspend: bọc `unwrap`.

```ts
import { unwrap } from 'jotai/utils';

const userOrUndefinedAtom = unwrap(userAtom, (prev) => prev); // giữ giá trị cũ khi đang tải
```

Cần cache, refetch, retry, invalidation cho dữ liệu server: dùng [TanStack Query](09-tanstack-query.md) (có extension `jotai-tanstack-query`).

## 5. Provider và store

Không có `Provider` thì atom dùng **default store** toàn cục. Dùng `Provider` để cách ly state theo cây con, theo request (SSR) hoặc theo test.

```tsx
import { createStore, Provider } from 'jotai';
import { useState, type ReactNode } from 'react';
import { atom } from 'jotai';

const themeAtom = atom<'light' | 'dark'>('light');

export function AppStore({ children }: { children: ReactNode }) {
  const [store] = useState(() => createStore());
  return <Provider store={store}>{children}</Provider>;
}

// ngoài React
const store = createStore();
const unsubscribe = store.sub(themeAtom, () => console.log(store.get(themeAtom)));
store.set(themeAtom, 'dark');
unsubscribe();
```

Khi đọc atom async dưới `Provider`, đặt `Suspense` **bên trong** Provider.

`onMount` chạy khi atom có subscriber đầu tiên và cleanup khi hết:

```ts
const onlineAtom = atom(true);
onlineAtom.onMount = (set) => {
  const update = () => set(navigator.onLine);
  update();
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
};
```

## 6. Utilities thường dùng

| Tiện ích (`jotai/utils`) | Việc |
|---|---|
| `atomWithStorage(key, init, storage?, options?)` | Đồng bộ localStorage |
| `atomWithReset`, `useResetAtom`, `RESET` | Đưa về giá trị ban đầu |
| `atomWithReducer` | Atom cập nhật bằng reducer |
| `selectAtom` | Chọn một phần kèm hàm so sánh (dùng hạn chế, ưu tiên atom dẫn xuất) |
| `splitAtom` | Tách atom mảng thành atom từng phần tử |
| `useHydrateAtoms` | Nạp giá trị ban đầu từ server |
| `unwrap` | Biến atom async thành đồng bộ có fallback |

```ts
import { atomWithStorage } from 'jotai/utils';

const themeAtom = atomWithStorage<'light' | 'dark'>('theme', 'light', undefined, { getOnInit: true });
```

Mặc định `getOnInit: false`: render đầu thấy giá trị khởi tạo rồi mới đổi sang giá trị đã lưu. `true` đọc storage ngay lúc khởi tạo, nhưng với SSR sẽ lệch HTML server.

## 7. Danh sách lớn

```tsx
import { atom, useAtom, type PrimitiveAtom } from 'jotai';
import { splitAtom } from 'jotai/utils';

type Todo = { title: string; done: boolean };
const todosAtom = atom<Todo[]>([{ title: 'Học Jotai', done: false }]);
const todoAtomsAtom = splitAtom(todosAtom);

function Row({ todoAtom }: { todoAtom: PrimitiveAtom<Todo> }) {
  const [todo, setTodo] = useAtom(todoAtom);
  return (
    <li onClick={() => setTodo({ ...todo, done: !todo.done })}>
      {todo.done ? '✓ ' : ''}{todo.title}
    </li>
  );
}

export function Todos() {
  const [todoAtoms] = useAtom(todoAtomsAtom);
  return <ul>{todoAtoms.map((a) => <Row key={`${a}`} todoAtom={a} />)}</ul>;
}
```

Sửa một dòng chỉ render `Row` đó.

Cần atom theo tham số: `atomFamily` từ package `jotai-family` (nhớ `remove` tham số không dùng nữa để tránh rò bộ nhớ).

## 8. Migration từ v2

| v2 | v3 |
|---|---|
| Có CJS, UMD, SystemJS | Chỉ ESM |
| `atomFamily` từ `jotai/utils` | Package `jotai-family` |
| `loadable` | Đã xóa, dùng `unwrap` |
| `useReducerAtom`, `freezeAtomCreator` | Đã xóa (`atomWithReducer`, `freezeAtom`) |
| `jotai/babel` | Package `jotai-babel` |
| `setSelf` trong `read` | Đã xóa, dùng `onMount` hoặc `jotai-effect` |
| Option `delay` của `useAtom`/`useAtomValue` | Đã xóa |

## 9. Lỗi thường gặp

```tsx
// ❌ tạo atom trong render: atom mới mỗi lần, mất state, có thể lặp vô hạn
function Bad() {
  const [v] = useAtom(atom(0));
}
```

```tsx
// ✅ khai báo ngoài component, hoặc giữ ổn định nếu phụ thuộc props
const vAtom = atom(0);
function Good({ initial }: { initial: number }) {
  const [localAtom] = useState(() => atom(initial));
  const [v] = useAtom(localAtom);
}
```

- ❌ `selectAtom(base, x => x.a)` viết thẳng trong component → ✅ định nghĩa ngoài hoặc `useMemo`.
- ❌ Default store khi SSR → ✅ `Provider` mỗi request.
- ❌ Mutate mảng trong atom.

## 10. Câu hỏi phỏng vấn

> [!question]- Atom có giữ giá trị không?
> Không. Atom là config, cũng là khóa; store giữ giá trị. Cùng atom ở hai Provider có hai giá trị.

> [!question]- Jotai tránh render thừa thế nào?
> Component subscribe từng atom; đồ thị phụ thuộc chỉ lan tới atom liên quan.

> [!question]- Jotai hay Zustand?
> Zustand: một store, nghĩ "từ trên xuống", dễ dùng ngoài React. Jotai: nhiều mảnh nhỏ kết hợp "từ dưới lên", hợp dữ liệu dẫn xuất chằng chịt và Suspense.

## Tham khảo

- [Jotai: atom](https://jotai.org/docs/core/atom)
- [Jotai: Async](https://jotai.org/docs/guides/async)
- [Migrating to v3](https://jotai.org/docs/guides/migrating-to-v3)
- [Jotai utilities: storage](https://jotai.org/docs/utilities/storage)

---

- Trước đó: [Zustand](07-zustand.md)
- Tiếp theo: [TanStack Query](09-tanstack-query.md)
