---
title: "Câu hỏi phỏng vấn React"
status: done
---

# Câu hỏi phỏng vấn React

> [!summary] Tóm tắt 30 giây
> Bộ câu hỏi tổng hợp và tình huống. Mỗi bài trong thư mục có thêm câu hỏi riêng. Thêm một bộ câu hỏi React, Redux, HTTP client ở [phần JavaScript](../../02-languages/javascript/28-interview-react.md).

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Hooks](#2-hooks)
- [3. Rendering và hiệu năng](#3-rendering-và-hiệu-năng)
- [4. React 19](#4-react-19)
- [5. Tình huống](#5-tình-huống)
- [6. Đoán kết quả](#6-đoán-kết-quả)

## 1. Nền tảng

> [!question]- React khác Next.js thế nào, vì sao chọn Next.js?
> React là thư viện UI, không kèm routing, SSR hay data fetching. Next.js có sẵn file-system routing, SSR/SSG, Server Components, tối ưu ảnh và font, route handler. Cần SEO, tải đầu nhanh, full-stack thì Next.js; SPA nội bộ thì Vite + router là đủ.

> [!question]- Virtual DOM là gì, React so sánh thế nào?
> Cây object mô tả UI. React so cây mới với cũ (reconciliation) theo type và key, rồi chỉ sửa DOM phần khác. [Chi tiết](11-rendering-and-reconciliation.md).

> [!question]- Một chiều dữ liệu nghĩa là gì?
> Dữ liệu đi từ cha xuống qua props; con yêu cầu thay đổi qua callback. Dễ lần nguồn gốc thay đổi.

> [!question]- Controlled và uncontrolled component?
> Giá trị do React state giữ, hay do DOM giữ. [Form](06-forms-and-actions.md).

> [!question]- Context khác Redux và Zustand?
> Context là cách truyền giá trị, consumer render lại khi value đổi, không có selector. Redux Toolkit là kho tập trung với action/reducer, middleware, DevTools. Zustand là store nhỏ, không cần provider, có selector. [So sánh](../state-management/01-choosing-state.md).

## 2. Hooks

> [!question]- Kể các hook hay dùng.
> `useState`, `useEffect`, `useContext`, `useReducer`, `useRef`, `useMemo`, `useCallback`; thêm `useTransition`, `useDeferredValue`, `useId`; React 19: `useActionState`, `useOptimistic`, `useFormStatus`, `use`; 19.2: `useEffectEvent`. [Bảng đầy đủ](07-hooks.md).

> [!question]- useEffect khác useLayoutEffect?
> Layout effect chạy đồng bộ trước paint; dùng để đo và chỉnh DOM không nhấp nháy. [Chi tiết](08-effects.md).

> [!question]- Stale closure là gì?
> Hàm giữ biến của lần render cũ. Sửa bằng updater, dependency đúng, ref hoặc `useEffectEvent`.

> [!question]- useRef khác useState?
> Đổi ref không gây render và đọc được ngay.

> [!question]- useMemo/useCallback lưu ở đâu, khi nào dùng?
> Trên fiber theo thứ tự hook. Dùng cho tính toán đắt hoặc giữ reference cho `memo`/deps. [Hiệu năng](13-performance-and-compiler.md).

## 3. Rendering và hiệu năng

> [!question]- Vì sao không dùng index làm key?
> Chèn, xoá, sắp xếp làm state và DOM gắn sai dòng. [Key](05-lists-keys-and-conditional-rendering.md).

> [!question]- Batching là gì?
> Gom nhiều set state thành một lần render; từ React 18 áp dụng mọi nơi.

> [!question]- Kể cách tối ưu một app React.
> Đo; state đặt gần nơi dùng; composition; chia code bằng `lazy`; ảo hoá danh sách; transition/deferred; React Compiler hoặc memo; cache server state; ảnh và CDN; SSR/Server Components.

> [!question]- Suspense và Error Boundary khác nhau?
> Một bắt trạng thái "đang chờ", một bắt lỗi. Thường dùng cặp.

## 4. React 19

> [!question]- React 19 có gì mới?
> Actions, `useActionState`, `useOptimistic`, `useFormStatus`, `use`, `ref` là prop, `<Context>` làm provider, metadata và stylesheet trong component, Server Components stable. 19.2: `<Activity>`, `useEffectEvent`. 19.3: `<ViewTransition>`, Fragment ref, `browser()`.

> [!question]- Breaking change khi lên 19?
> Bỏ `ReactDOM.render`/`hydrate`, string ref, legacy context, `propTypes`, `defaultProps` cho function component; cần JSX transform mới; thay đổi trong types.

> [!question]- React Compiler thay đổi cách viết code thế nào?
> Ít memo thủ công hơn, nhưng Rules of React quan trọng hơn.

## 5. Tình huống

> [!question]- Gõ tìm kiếm nhanh, kết quả cũ đè kết quả mới. Xử lý?
> Huỷ request cũ bằng `AbortController` trong cleanup (hoặc bỏ qua theo số thứ tự), thêm debounce; hoặc dùng TanStack Query với query key theo từ khoá. [Code](08-effects.md#7-fetch-dữ-liệu-và-race-condition).

> [!question]- Đã tìm "A", gõ lại không muốn gọi API?
> Cache theo từ khoá (`Map` lưu promise), hoặc TanStack Query/SWR với `staleTime`. [Code](08-effects.md#8-cache-kết-quả-tìm-kiếm).

> [!question]- Danh sách 10.000 dòng bị lag?
> Virtualization, phân trang phía server, memo dòng, `useDeferredValue` cho bộ lọc.

> [!question]- Effect chạy hai lần khi dev?
> StrictMode. Viết cleanup; request ghi dữ liệu nên nằm trong handler.

> [!question]- Đổi user nhưng form vẫn giữ dữ liệu cũ?
> Đặt `key={userId}`.

> [!question]- Lưu token đăng nhập ở đâu?
> Ưu tiên cookie `HttpOnly`, `Secure`, `SameSite` (kèm chống CSRF). `localStorage` bị đọc được nếu có XSS. Chặn route ở client chỉ là UX.

## 6. Đoán kết quả

> [!question]- count = 0, handler gọi `setCount(count + 1)` ba lần. Kết quả?
> 1.

> [!question]- Gọi `setCount(c => c + 1)` ba lần?
> 3.

> [!question]- `setCount(count + 5); setCount(c => c + 1)` từ 0?
> 6.

```jsx
function App() {
  console.log('render');
  useLayoutEffect(() => console.log('layout'));
  useEffect(() => console.log('effect'));
  return <Child />;
}
function Child() {
  console.log('child render');
  useEffect(() => console.log('child effect'));
  return null;
}
```

> [!question]- Thứ tự log khi mount (không StrictMode)?
> `render`, `child render`, `layout`, `child effect`, `effect`.

> [!question]- `{0 && <p/>}` hiển thị gì?
> Số `0`.

> [!question]- Component trả `<input />` được khai báo bên trong component cha, gõ một chữ thì sao?
> Mất focus: type mới mỗi render nên input bị tạo lại.

## Tham khảo

- [react.dev: Learn](https://react.dev/learn)
- [react.dev: Reference](https://react.dev/reference/react)

---

- Bài trước: [Class component](20-class-components.md)
