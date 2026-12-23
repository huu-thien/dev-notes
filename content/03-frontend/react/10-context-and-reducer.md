---
title: "Context và useReducer"
status: done
---

# Context và useReducer

> [!summary] Tóm tắt 30 giây
> - **useReducer**: gom mọi cách đổi state vào một hàm thuần `(state, action) => newState`.
> - **Context**: truyền giá trị xuống sâu mà không qua từng tầng props. Đó là cơ chế **vận chuyển**, không phải thư viện quản lý state.
> - Khi `value` đổi, **mọi** component đọc context đó render lại, kể cả khi chỉ dùng một phần.
> - React 19: viết `<ThemeContext value={x}>`; đọc bằng `useContext` hoặc `use`.

## Mục lục

- [1. useReducer](#1-usereducer)
- [2. useState hay useReducer](#2-usestate-hay-usereducer)
- [3. Context ba bước](#3-context-ba-bước)
- [4. use và đọc có điều kiện](#4-use-và-đọc-có-điều-kiện)
- [5. Provider lồng nhau](#5-provider-lồng-nhau)
- [6. Hiệu năng](#6-hiệu-năng)
- [7. Context + reducer](#7-context--reducer)
- [8. Khi nào không dùng context](#8-khi-nào-không-dùng-context)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. useReducer

```js
const [state, dispatch] = useReducer(reducer, initialArg, init);
```

- `reducer(state, action)` phải **thuần** và trả state **mới** (không mutate). StrictMode gọi nó hai lần.
- `initialArg`: state đầu. Có `init` thì state đầu là `init(initialArg)`, chỉ tính một lần. ❌ `useReducer(r, createState(x))` gọi `createState` mỗi lần render; ✅ `useReducer(r, x, createState)`.
- `dispatch` có identity ổn định, không đổi `state` ngay.
- Lúc khởi tạo reducer không chạy; chỉ chạy khi xử lý action.

```jsx
import { useReducer } from 'react';

function todosReducer(todos, action) {
  switch (action.type) {
    case 'added':
      return [...todos, { id: action.id, text: action.text, done: false }];
    case 'toggled':
      return todos.map((t) => (t.id === action.id ? { ...t, done: !t.done } : t));
    case 'deleted':
      return todos.filter((t) => t.id !== action.id);
    default:
      throw new Error(`Action không hỗ trợ: ${action.type}`);
  }
}

export default function Todos() {
  const [todos, dispatch] = useReducer(todosReducer, []);
  return (
    <>
      <button onClick={() => dispatch({ type: 'added', id: crypto.randomUUID(), text: 'Học React' })}>
        Thêm
      </button>
      <ul>
        {todos.map((t) => (
          <li key={t.id}>
            <input type="checkbox" checked={t.done}
              onChange={() => dispatch({ type: 'toggled', id: t.id })} />
            {t.text}
            <button onClick={() => dispatch({ type: 'deleted', id: t.id })}>Xoá</button>
          </li>
        ))}
      </ul>
    </>
  );
}
```

Id sinh **ngoài** reducer (ở handler) để reducer thuần. Reducer lớn thì tách file `todosReducer.ts`, kèm kiểu action.

Action nên mô tả **chuyện đã xảy ra** (`added`, `checkoutSubmitted`), không phải lệnh set từng field. Đây cũng là mô hình của [Redux](../state-management/03-redux-fundamentals.md).

## 2. useState hay useReducer

| | `useState` | `useReducer` |
|---|---|---|
| Hợp với | Giá trị đơn giản, độc lập | Nhiều trường đổi cùng nhau, chuyển trạng thái có luật |
| Logic cập nhật | Rải ở handler | Tập trung một chỗ |
| Test | Qua component | Test hàm thuần trực tiếp |
| Code | Ngắn | Dài hơn |

Bài nào giải được bằng cái này cũng giải được bằng cái kia; chọn theo độ dễ đọc.

## 3. Context ba bước

```jsx
import { createContext, useContext, useState } from 'react';

// 1. Tạo (ngoài component)
const ThemeContext = createContext('light');   // giá trị khi KHÔNG có provider

// 2. Cung cấp
export default function App() {
  const [theme, setTheme] = useState('dark');
  return (
    <ThemeContext value={theme}>
      <Page />
      <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Đổi theme</button>
    </ThemeContext>
  );
}

function Page() { return <Toolbar />; }        // không cần nhận prop theme

// 3. Đọc
function Toolbar() {
  const theme = useContext(ThemeContext);
  return <div className={`toolbar ${theme}`}>Thanh công cụ</div>;
}
```

- Cách cũ `<ThemeContext.Provider value>` vẫn chạy, sẽ bị deprecate. `<ThemeContext.Consumer>{v => ...}</ThemeContext.Consumer>` và `static contextType` là API cũ cho class.
- Component lấy giá trị từ provider **gần nhất phía trên** nó.
- Đặt provider thấp nhất có thể; provider toàn app thường đặt quanh `<App />` ở file vào.

Gói context sau custom hook để báo lỗi sớm:

```jsx
const AuthContext = createContext(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return auth;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  return <AuthContext value={{ user, login: setUser, logout: () => setUser(null) }}>{children}</AuthContext>;
}
```

## 4. use và đọc có điều kiện

```jsx
import { use } from 'react';

function Heading({ children }) {
  if (!children) return null;
  const theme = use(ThemeContext);    // hợp lệ sau early return
  return <h1 className={theme}>{children}</h1>;
}
```

`use` không thấy provider render **bên trong chính component đó**, và không dùng để đọc context trong Server Component. Từ 19.3, Server Component có thể render trực tiếp một context được export từ module `'use client'` làm provider.

## 5. Provider lồng nhau

```jsx
<ThemeContext value="dark">
  <Form />
  <ThemeContext value="light">
    <Footer />   {/* đọc được 'light' */}
  </ThemeContext>
</ThemeContext>
```

Có thể tính từ context ngoài, ví dụ cấp tiêu đề:

```jsx
const LevelContext = createContext(0);

function Section({ children }) {
  const level = useContext(LevelContext);
  return <LevelContext value={level + 1}><section>{children}</section></LevelContext>;
}
```

## 6. Hiệu năng

So `value` bằng `Object.is`. Object literal là reference mới mỗi render.

```jsx
// ❌ mọi consumer render lại mỗi khi Provider render
<AuthContext value={{ user, login }}><App /></AuthContext>

// ✅ (khi không dùng React Compiler)
const login = useCallback(async (cred) => setUser(await api.login(cred)), []);
const value = useMemo(() => ({ user, login }), [user, login]);
<AuthContext value={value}><App /></AuthContext>
```

`memo` **không** chặn được render do context đổi. Các cách giảm:

1. **Tách context** theo tần suất đổi (state một context, dispatch một context).
2. Đọc context ở component bọc mỏng, truyền phần cần xuống con đã `memo`.
3. Giữ `children` làm element từ ngoài: provider đổi state thì chỉ consumer render, phần còn lại không.
4. State đổi liên tục và nhiều nơi đọc từng phần: dùng store có **selector** ([Zustand](../state-management/07-zustand.md), [Redux](../state-management/04-redux-toolkit.md)).

## 7. Context + reducer

Mẫu "global state" không cần thư viện:

```jsx
import { createContext, useContext, useReducer } from 'react';

const CartStateContext = createContext(null);
const CartDispatchContext = createContext(null);

function cartReducer(items, action) {
  switch (action.type) {
    case 'added': return [...items, action.item];
    case 'removed': return items.filter((i) => i.id !== action.id);
    default: return items;
  }
}

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(cartReducer, []);
  return (
    <CartStateContext value={items}>
      <CartDispatchContext value={dispatch}>{children}</CartDispatchContext>
    </CartStateContext>
  );
}

export const useCart = () => useContext(CartStateContext);
export const useCartDispatch = () => useContext(CartDispatchContext);
```

Nút "Thêm vào giỏ" chỉ gọi `useCartDispatch()` nên không render lại khi giỏ đổi.

So với Redux: không có middleware, DevTools time-travel, selector theo từng phần. Xem [cách chọn](../state-management/01-choosing-state.md).

## 8. Khi nào không dùng context

| Tình huống | Nên dùng |
|---|---|
| Truyền qua 2–3 tầng | Props |
| Tầng giữa chỉ chuyển tiếp | Composition (`children`) |
| Theme, locale, user đăng nhập | **Context** |
| Dữ liệu từ server | TanStack Query / RTK Query |
| State đổi nhiều, nhiều nơi đọc | Store có selector |
| Filter, phân trang chia sẻ được | URL |

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Quên provider, nhận giá trị mặc định | Custom hook ném lỗi |
| Provider đặt cùng component với `useContext` | Provider phải ở **trên** |
| Một context khổng lồ cho mọi thứ | Tách theo miền |
| Mutate trong reducer | Trả bản mới |
| Gọi API trong reducer | Gọi ở handler/Action rồi dispatch kết quả |
| Hai bản copy module context (symlink) | Đảm bảo cùng một object context |

## Câu hỏi phỏng vấn

> [!question]- Context có phải là state management không?
> Không. State vẫn do `useState`/`useReducer` giữ; context chỉ vận chuyển xuống.

> [!question]- Vì sao component render lại dù đã `memo`?
> Nó đọc context đã đổi; `memo` chỉ so props.

> [!question]- Context + useReducer có thay được Redux?
> App nhỏ, ít cập nhật thì được. Thiếu selector, middleware, công cụ debug.

## Tham khảo

- [useReducer](https://react.dev/reference/react/useReducer)
- [useContext](https://react.dev/reference/react/useContext)
- [Scaling Up with Reducer and Context](https://react.dev/learn/scaling-up-with-reducer-and-context)

---

- Bài trước: [Ref và DOM](09-refs-and-dom.md)
- Bài sau: [Rendering và reconciliation](11-rendering-and-reconciliation.md)
