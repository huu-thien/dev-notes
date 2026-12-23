---
title: "TypeScript với React"
status: done
---

# TypeScript với React

> [!summary] Tóm tắt 30 giây
> - File JSX đặt đuôi `.tsx`, cài `@types/react`, `@types/react-dom` (19.x), bật `strict`, `"jsx": "react-jsx"`.
> - Khai báo kiểu cho **props**; phần còn lại phần lớn được suy luận.
> - `ReactNode` là "thứ render được"; `ReactElement` là element.
> - React 19 types: `useRef` bắt buộc có đối số, `ref` là prop.

## Mục lục

- [1. Cấu hình](#1-cấu-hình)
- [2. Props](#2-props)
- [3. Kế thừa props của thẻ DOM](#3-kế-thừa-props-của-thẻ-dom)
- [4. Union phân biệt](#4-union-phân-biệt)
- [5. Hooks](#5-hooks)
- [6. Event](#6-event)
- [7. Component generic](#7-component-generic)
- [8. Context](#8-context)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Cấu hình

```bash
npm create vite@latest my-app -- --template react-ts
```

```json
{
  "compilerOptions": {
    "target": "es2022",
    "lib": ["es2023", "dom", "dom.iterable"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

Vite chỉ **xoá kiểu**, không type-check: chạy `tsc --noEmit` trong CI. Kiến thức TypeScript nền ở [phần ngôn ngữ](../../02-languages/csharp/01-dotnet-platform-cli.md).

## 2. Props

```tsx
import type { ReactNode } from 'react';

type CardProps = {
  title: string;
  variant?: 'default' | 'danger';
  tags?: readonly string[];
  onClose?: () => void;
  children: ReactNode;
};

export function Card({ title, variant = 'default', tags = [], onClose, children }: CardProps) {
  return (
    <section data-variant={variant}>
      <h2>{title}</h2>
      {tags.join(', ')}
      {children}
      {onClose && <button onClick={onClose}>Đóng</button>}
    </section>
  );
}
```

`type` hay `interface` đều được; chọn một cho nhất quán.

| Kiểu | Gồm |
|---|---|
| `ReactNode` | element, chuỗi, số, boolean, null, undefined, mảng, portal, promise |
| `ReactElement` | chỉ element |
| `JSX.Element` (`React.JSX.Element`) | element do JSX tạo |
| `ComponentType<P>` | component nhận props P |
| `CSSProperties` | object `style` |

`React.FC` không còn thêm `children` ngầm từ types 18; dùng được nhưng không cần thiết, và khó viết generic.

## 3. Kế thừa props của thẻ DOM

```tsx
import type { ComponentProps } from 'react';

type ButtonProps = ComponentProps<'button'> & { loading?: boolean };

export function Button({ loading = false, disabled, children, ...rest }: ButtonProps) {
  return (
    <button {...rest} disabled={disabled || loading}>
      {loading ? 'Đang xử lý…' : children}
    </button>
  );
}
```

`ComponentProps<'button'>` gồm cả `ref` (React 19). Lấy props của component khác: `ComponentProps<typeof Card>`. Bỏ bớt: `Omit<ComponentProps<'input'>, 'size'>`.

## 4. Union phân biệt

Cấm tổ hợp props vô nghĩa:

```tsx
type AlertProps =
  | { kind: 'info'; message: string }
  | { kind: 'error'; message: string; onRetry: () => void };

export function Alert(props: AlertProps) {
  return (
    <div role="alert">
      {props.message}
      {props.kind === 'error' && <button onClick={props.onRetry}>Thử lại</button>}
    </div>
  );
}
```

Tương tự cho state:

```ts
type Request<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error };
```

## 5. Hooks

```tsx
import { useActionState, useReducer, useRef, useState } from 'react';

type User = { id: number; name: string };
type Action = { type: 'incremented'; by: number } | { type: 'reset' };

function reducer(state: number, action: Action): number {
  switch (action.type) {
    case 'incremented': return state + action.by;
    case 'reset': return 0;
  }
}

export function Demo() {
  const [name, setName] = useState('');                    // suy ra string
  const [user, setUser] = useState<User | null>(null);     // cần khai báo
  const [count, dispatch] = useReducer(reducer, 0);        // suy từ reducer
  const inputRef = useRef<HTMLInputElement>(null);         // DOM ref
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [error, formAction] = useActionState(
    async (_prev: string | null, formData: FormData) =>
      formData.get('email') ? null : 'Thiếu email',
    null,
  );

  return (
    <form action={formAction}>
      <input ref={inputRef} name="email" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" onClick={() => inputRef.current?.focus()}>Focus {count}</button>
      <button type="button" onClick={() => dispatch({ type: 'incremented', by: 1 })}>+1</button>
      <button type="button" onClick={() => setUser({ id: 1, name })}>{user?.name ?? 'Lưu'}</button>
      <button type="button" onClick={() => clearTimeout(timerRef.current)}>Huỷ</button>
      {error}
    </form>
  );
}
```

- `useReducer` types 19: để suy luận, **đừng** truyền `useReducer<typeof reducer>`; cần thì `useReducer<State, [Action]>`.
- `useRef()` không đối số là lỗi.
- `useMemo`, `useCallback`, `useDeferredValue` suy luận được; khai báo tham số của callback.

## 6. Event

```tsx
import type { ChangeEvent, MouseEvent, KeyboardEvent, FormEvent } from 'react';

export function Field({ onPick }: { onPick: (value: string) => void }) {
  const change = (e: ChangeEvent<HTMLInputElement>) => onPick(e.target.value);
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') onPick(e.currentTarget.value);
  };
  const click = (e: MouseEvent<HTMLButtonElement>) => e.preventDefault();

  return (
    <>
      <input onChange={change} onKeyDown={key} />
      <button onClick={click}>OK</button>
      {/* viết inline thì e được suy luận */}
      <input onBlur={(e) => onPick(e.target.value)} />
    </>
  );
}
```

`currentTarget` là phần tử gắn handler (kiểu chắc chắn); `target` là nơi phát sinh. Submit: `FormEvent<HTMLFormElement>`; với types mới có `SubmitEvent` chính xác hơn.

## 7. Component generic

```tsx
import type { Key, ReactNode } from 'react';

type ListProps<T> = {
  items: readonly T[];
  getKey: (item: T) => Key;
  renderItem: (item: T) => ReactNode;
};

export function List<T>({ items, getKey, renderItem }: ListProps<T>) {
  return <ul>{items.map((i) => <li key={getKey(i)}>{renderItem(i)}</li>)}</ul>;
}

export const Example = () => (
  <List items={[{ id: 1, name: 'An' }]} getKey={(u) => u.id} renderItem={(u) => u.name} />
);
```

Arrow generic trong `.tsx` viết `<T,>(props: P<T>) => ...`.

Custom hook trả tuple cần `as const`, nếu không TypeScript suy ra mảng union:

```ts
export function useToggle(initial = false) {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn((v) => !v), []);
  return [on, toggle] as const;
}
```

## 8. Context

```tsx
import { createContext, use } from 'react';

type Auth = { userId: string; logout: () => void };

export const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const auth = use(AuthContext);
  if (!auth) throw new Error('Thiếu <AuthContext>');
  return auth;
}
```

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `props: any` | Kiểu cụ thể hoặc generic |
| `useState([])` → `never[]` | `useState<Item[]>([])` |
| `ref.current.focus()` | `ref.current?.focus()` |
| `children: JSX.Element` khi muốn nhận chuỗi | `ReactNode` |
| `as User` cho dữ liệu API | Validate bằng Zod (`schema.parse`) |
| `ref={(n) => (x = n)}` | `ref={(n) => { x = n; }}` |
| `enum` cho variant | Union literal |

Types React 19 còn: namespace `JSX` toàn cục bị bỏ (dùng `React.JSX`), `element.props` mặc định là `unknown`. Codemod: `npx types-react-codemod@latest`.

## Câu hỏi phỏng vấn

> [!question]- ReactNode khác ReactElement?
> `ReactNode` là mọi thứ render được; `ReactElement` chỉ là object element.

> [!question]- Vì sao nên dùng discriminated union cho props?
> Trạng thái không hợp lệ không biểu diễn được, và TypeScript thu hẹp kiểu trong từng nhánh.

> [!question]- TypeScript có bảo vệ dữ liệu từ API không?
> Không, kiểu bị xoá khi chạy. Cần validate runtime.

## Tham khảo

- [Using TypeScript](https://react.dev/learn/typescript)
- [React 19 upgrade: TypeScript changes](https://react.dev/blog/2024/04/25/react-19-upgrade-guide)

---

- Bài trước: [Server rendering](15-server-rendering-and-server-components.md)
- Bài sau: [Routing với React Router](17-routing-react-router.md)
