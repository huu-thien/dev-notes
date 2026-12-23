---
title: "Hiệu năng: memo, React Compiler, profiling"
status: done
---

# Hiệu năng: memo, React Compiler, profiling

> [!summary] Tóm tắt 30 giây
> - **Đo trước** (Profiler), rồi mới tối ưu. Phần lớn re-render rẻ.
> - `memo` bỏ qua render khi props bằng nhau; `useMemo` nhớ giá trị; `useCallback` nhớ hàm.
> - **React Compiler 1.0** (10/2025) tự memo ở bước build, giảm hẳn việc viết tay.
> - Tối ưu cấu trúc (đặt state đúng chỗ, composition, chia code, ảo hoá) thường hiệu quả hơn memo.

## Mục lục

- [1. Đo](#1-đo)
- [2. Tối ưu cấu trúc](#2-tối-ưu-cấu-trúc)
- [3. memo](#3-memo)
- [4. useMemo](#4-usememo)
- [5. useCallback](#5-usecallback)
- [6. Memo lưu ở đâu](#6-memo-lưu-ở-đâu)
- [7. React Compiler](#7-react-compiler)
- [8. Tải trang](#8-tải-trang)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Đo

- **React DevTools Profiler**: component nào render, mất bao lâu, vì sao. Bật "Highlight updates".
- **Performance tracks** (19.2): track Scheduler và Components trong Chrome DevTools.
- `<Profiler id="list" onRender={(id, phase, actualDuration) => {}}>` để đo trong code.
- Đo trên **bản production** và máy yếu (CPU throttling). Dev chậm hơn nhiều.
- Chỉ số người dùng (LCP, INP, CLS): xem [performance và SEO](../performance-seo/01-browser-rendering-pipeline.md).

```js
console.time('filter');
const visible = filterTodos(todos, tab);
console.timeEnd('filter');   // ≥ ~1 ms mới đáng cân nhắc memo
```

## 2. Tối ưu cấu trúc

```jsx
// ❌ gõ phím làm ExpensiveTree render lại
function App() {
  const [text, setText] = useState('');
  return (<><input value={text} onChange={(e) => setText(e.target.value)} /><ExpensiveTree /></>);
}

// ✅ đẩy state xuống
function SearchInput() {
  const [text, setText] = useState('');
  return <input value={text} onChange={(e) => setText(e.target.value)} />;
}
function App() {
  return (<><SearchInput /><ExpensiveTree /></>);
}
```

```jsx
// ✅ state phải ở cha bọc: nhận nội dung qua children
function ScrollTracker({ children }) {
  const [y, setY] = useState(0);
  return <div onScroll={(e) => setY(e.currentTarget.scrollTop)}>{y}{children}</div>;
}
```

## 3. memo

```jsx
import { memo } from 'react';

const Row = memo(function Row({ item, onSelect }) {
  return <li onClick={() => onSelect(item.id)}>{item.name}</li>;
});
```

- So **shallow**: từng prop bằng `Object.is`.
- Chỉ ảnh hưởng **props**; state của chính nó hoặc context đổi thì vẫn render.
- Là gợi ý tối ưu, không phải đảm bảo ngữ nghĩa.

```jsx
<Row item={{ ...item }} onSelect={(id) => select(id)} />   // ❌ mới mỗi lần → memo vô dụng
<Row item={item} onSelect={select} />                      // ✅
```

Tham số thứ hai `arePropsEqual(prev, next)`: trả `true` = **bằng nhau, bỏ qua render** (ngược với `shouldComponentUpdate`).

```jsx
const Address = memo(AddressView, (prev, next) => prev.address.street === next.address.street);
```

Cẩn thận: so thiếu trường (kể cả callback) gây UI cũ. So sâu có thể đắt hơn render.

## 4. useMemo

```jsx
const visible = useMemo(() => filterTodos(todos, tab), [todos, tab]);
const address = useMemo(() => ({ street: '10 Trần Hưng Đạo' }), []);   // giữ nguyên reference
```

Hai mục đích: bỏ qua **tính toán đắt**, và giữ **reference ổn định** cho `memo`/dependency.

- Hàm tính phải thuần (StrictMode gọi hai lần).
- Deps rỗng: tính một lần khi mount. Không truyền deps: tính mỗi render (vô nghĩa).
- React được quyền bỏ cache (ví dụ khi component suspend lúc mount), nên đừng dựa vào nó để code đúng. Cần đảm bảo thì dùng state/ref.

## 5. useCallback

```jsx
const handleSubmit = useCallback((order) => post(`/api/${productId}`, order), [productId]);
// tương đương
const handleSubmit2 = useMemo(() => (order) => post(`/api/${productId}`, order), [productId]);
```

`useCallback` vẫn **tạo** hàm mới mỗi render; nó chỉ trả lại hàm **cũ** khi deps không đổi. Chỉ có ích khi hàm đó được truyền vào component `memo`, hoặc làm dependency của hook khác. Không có `memo` ở phía nhận thì `useCallback` gần như vô nghĩa.

| | Nhớ gì | Đi cùng |
|---|---|---|
| `memo` | Kết quả render của component | props ổn định |
| `useMemo` | Giá trị | tính đắt hoặc prop object |
| `useCallback` | Hàm | `memo`, deps |

## 6. Memo lưu ở đâu

Trên **fiber** của instance component, trong cùng danh sách hook với state: mỗi ô giữ `[giá trị, deps]`. Không có bảng hash toàn cục. Mỗi lần render React so từng dependency bằng `Object.is`. Unmount thì mất; chỉ giữ **một** kết quả gần nhất cho mỗi vị trí, không phải cache theo đối số.

Vì vậy memo đánh đổi bộ nhớ và chi phí so sánh lấy CPU: không phải lúc nào cũng lợi.

## 7. React Compiler

Công cụ build phân tích component và hook, tự chèn memo mịn hơn viết tay (kể cả sau early return và hàm inline). Bản stable **1.0**, hỗ trợ React 17 trở lên.

```bash
npm install -D babel-plugin-react-compiler@latest @rolldown/plugin-babel
```

```js
// vite.config.js (@vitejs/plugin-react 6+)
import { defineConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
});
```

- `@vitejs/plugin-react` < 6: `react({ babel: { plugins: ['babel-plugin-react-compiler'] } })`.
- Babel: plugin phải chạy **đầu tiên**.
- Next.js: tuỳ chọn `reactCompiler: true` trong config ([Next.js](../nextjs/01-introduction.md)).
- React 17/18: đặt `target` và cài `react-compiler-runtime`.

Kiểm tra: DevTools hiện nhãn **Memo ✨**; output import từ `react/compiler-runtime`.

**Điều kiện**: tuân thủ [Rules of React](https://react.dev/reference/rules) (thuần, không mutate, hook đúng luật, không đọc ref khi render). Vi phạm phát hiện được thì compiler **bỏ qua** component đó; `eslint-plugin-react-hooks` chỉ ra chỗ.

```jsx
function Legacy() {
  "use no memo";   // tạm loại component khỏi compiler khi nghi có lỗi
}
```

Với compiler: code mới không cần `useMemo`/`useCallback` theo thói quen; vẫn dùng khi cần kiểm soát chính xác reference (ví dụ dependency của effect). Code cũ đang có memo thì **cứ để**, gỡ bừa có thể đổi hành vi. Compiler không giảm được: danh sách khổng lồ, tính toán đắt dùng chung giữa nhiều component, context quá rộng, bundle lớn.

## 8. Tải trang

| Kỹ thuật | Cách |
|---|---|
| Code splitting | `lazy` + `Suspense`, `route.lazy` của router |
| Preload | `preload`, `preinit`, `preconnect` từ `react-dom` |
| Ảnh | `width`/`height`, `loading="lazy"`, định dạng AVIF/WebP, `next/image` |
| CDN, cache | File có hash cache dài hạn |
| SSR/SSG, streaming | [Bài 15](15-server-rendering-and-server-components.md) |
| Server Components | Code chỉ chạy server không vào bundle |
| Danh sách dài | Virtualization |
| Bundle | Phân tích trước khi thay thư viện |

Phản hồi khi gõ: [`useDeferredValue`/`useTransition`](12-concurrent-features.md), debounce request, Web Worker cho tính toán thật nặng.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Memo mọi thứ | Đo, memo chỗ nóng; hoặc dùng compiler |
| `memo` nhưng truyền `style={{}}`, `children` JSX mới | Ổn định props |
| `useCallback` không có `memo` phía nhận | Bỏ |
| `useMemo` để chạy side effect | Effect hoặc handler |
| Profile trên dev rồi kết luận | Đo production |

## Câu hỏi phỏng vấn

> [!question]- useMemo khác useCallback?
> Một nhớ kết quả của hàm, một nhớ chính hàm. `useCallback(f, d)` ≡ `useMemo(() => f, d)`.

> [!question]- Giá trị memo lưu ở đâu?
> Trên fiber của component, theo thứ tự hook; mất khi unmount.

> [!question]- React Compiler làm gì, có bỏ được useMemo?
> Tự memo lúc build cho code đúng Rules of React. Phần lớn không cần viết tay, nhưng `useMemo`/`useCallback` vẫn hợp lệ khi cần kiểm soát.

> [!question]- Trang React chậm, bạn làm gì?
> Xác định chậm ở tải hay tương tác; đo (Web Vitals, Profiler); tải thì chia code, SSR, ảnh; tương tác thì thu hẹp state, ảo hoá, transition, memo.

## Tham khảo

- [memo](https://react.dev/reference/react/memo)
- [useMemo](https://react.dev/reference/react/useMemo)
- [React Compiler](https://react.dev/learn/react-compiler)
- [React Compiler installation](https://react.dev/learn/react-compiler/installation)
- [Profiler](https://react.dev/reference/react/Profiler)

---

- Bài trước: [Concurrent features](12-concurrent-features.md)
- Bài sau: [Error Boundary](14-error-boundaries.md)
