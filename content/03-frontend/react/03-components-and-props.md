---
title: "Component và props"
status: done
---

# Component và props

> [!summary] Tóm tắt 30 giây
> - Component là **hàm** nhận `props`, trả về mô tả UI. Tên viết hoa.
> - Props **chỉ đọc**, chảy một chiều từ cha xuống con. Con báo ngược lên bằng cách gọi **callback** được cha truyền xuống.
> - Tái sử dụng bằng **composition** (`children`, prop chứa element, custom hook), không dùng kế thừa.
> - `ref` là một prop bình thường từ React 19. `propTypes` và `defaultProps` cho function component đã bị bỏ.

## Mục lục

- [1. Function component](#1-function-component)
- [2. Props](#2-props)
- [3. children và composition](#3-children-và-composition)
- [4. Render props](#4-render-props)
- [5. Higher-Order Component](#5-higher-order-component)
- [6. Component thuần](#6-component-thuần)
- [7. Không khai báo component lồng nhau](#7-không-khai-báo-component-lồng-nhau)
- [8. Thinking in React](#8-thinking-in-react)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Function component

```jsx
function Header({ title }) {
  return <header><h1>{title}</h1></header>;
}

export default function Page() {
  return (
    <>
      <Header title="Trang chủ" />
      <main>Nội dung</main>
      <footer>© 2026</footer>
    </>
  );
}
```

React gọi hàm `Header` khi render, bạn không tự gọi `Header()`. Gọi trực tiếp làm hook của nó bị gộp vào component cha và React không coi nó là một node riêng.

| | Function component | Class component |
|---|---|---|
| Cú pháp | Hàm | `class extends Component` |
| State, lifecycle | Hook | `this.state`, lifecycle method |
| `this` | Không cần | Cần, dễ nhầm |
| Khuyến nghị | **Mặc định** | Code cũ, [Error Boundary](14-error-boundaries.md) |

Hai loại dùng lẫn trong một cây được. Chi tiết class ở [bài 20](20-class-components.md).

## 2. Props

```jsx
function UserCard({ name, age, isOnline = false, tags = [] }) {
  return (
    <div>
      <h2>{name} {isOnline && <span aria-label="đang trực tuyến">●</span>}</h2>
      <p>{age} tuổi, {tags.join(', ')}</p>
    </div>
  );
}

<UserCard name="Lan" age={26} isOnline tags={['react', 'node']} />
```

- Props có thể là **bất kỳ giá trị nào**: số, chuỗi, object, mảng, hàm, element, component.
- Destructuring ngay ở tham số, đặt giá trị mặc định bằng cú pháp JavaScript. Mặc định chỉ áp dụng khi giá trị là `undefined`, không áp dụng với `null`.
- Đặt tên prop theo camelCase. Với component của bạn tên nào cũng được; với thẻ DOM phải đúng tên React hỗ trợ.
- `key` là đặc biệt: React dùng nó, component **không đọc được** qua props.
- Quy ước: prop hàm đặt tên `onX`, hàm xử lý đặt `handleX`, và nên viết prop hàm ở cuối cho dễ đọc.
- Quá nhiều prop liên quan thì gom thành object (`user={user}`) hoặc tách component.

**Props chỉ đọc**:

```jsx
// ❌
function Price({ item }) { item.price *= 1.1; return <b>{item.price}</b>; }
// ✅
function Price({ item }) { return <b>{item.price * 1.1}</b>; }
```

### Con gửi dữ liệu lên cha

Dữ liệu chỉ đi **xuống**. Để đi lên, cha truyền xuống một hàm và con gọi nó:

```jsx
function SearchBox({ onSearch }) {
  return <input onChange={(e) => onSearch(e.target.value)} />;
}

function App() {
  const [query, setQuery] = useState('');
  return (
    <>
      <SearchBox onSearch={setQuery} />
      <p>Đang tìm: {query}</p>
    </>
  );
}
```

> [!note] PropTypes và defaultProps
> React 19 **bỏ qua** `propTypes` (không còn cảnh báo) và bỏ `defaultProps` cho function component (class vẫn dùng được). Thay bằng [TypeScript](16-typescript-with-react.md) và giá trị mặc định ES. Gặp code cũ: `Comp.propTypes = { name: PropTypes.string.isRequired }` chỉ còn tính chất tài liệu.

## 3. children và composition

Nội dung giữa thẻ mở và đóng đến component qua prop `children`.

```jsx
function Card({ title, footer, children }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="card-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </section>
  );
}

<Card title="Hồ sơ" footer={<button>Lưu</button>}>
  <p>Chuỗi, biểu thức {1 + 1} hay element đều được.</p>
</Card>
```

Ba kỹ thuật composition:

| Kỹ thuật | Ví dụ | Dùng khi |
|---|---|---|
| `children` | `<Card>...</Card>` | Khung bọc nội dung tuỳ ý |
| Slot qua prop | `header={<Logo />}` | Nhiều vùng chèn |
| Chuyên biệt hoá | `ConfirmDialog` dùng `Dialog` | Biến thể cụ thể của component chung |

Composition còn giải quyết **prop drilling** mà không cần context:

```jsx
// ❌ Layout và Sidebar chỉ chuyển user đi tiếp
<Layout user={user} />

// ✅ tạo element ở nơi có dữ liệu, truyền element xuống
<Layout sidebar={<Sidebar avatar={<Avatar user={user} />} />} />
```

**Vì sao không kế thừa?** Mọi nhu cầu tái sử dụng UI đều làm được bằng props và composition; phần logic không liên quan UI thì tách thành hàm/module thường hoặc custom hook. Kế thừa component tạo ràng buộc ngầm khó lần.

## 4. Render props

Truyền một **hàm trả về JSX** để cha quyết định vẽ gì, con lo dữ liệu.

```jsx
function MouseTracker({ children }) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return (
    <div style={{ height: 200 }} onPointerMove={(e) => setPos({ x: e.clientX, y: e.clientY })}>
      {children(pos)}
    </div>
  );
}

<MouseTracker>
  {({ x, y }) => <p>Chuột ở {x}, {y}</p>}
</MouseTracker>
```

Ngày nay logic thuần nên viết thành hook (`useMousePosition()`). Render props vẫn hợp khi component sở hữu DOM và cần cha vẽ từng phần, ví dụ danh sách ảo hoá `renderItem`.

## 5. Higher-Order Component

**HOC** là hàm nhận component và trả về component mới (giống higher-order function như `map`, `filter`, currying). Đây là kỹ thuật, không phải API của React.

```jsx
function withLogger(Wrapped) {
  function WithLogger(props) {
    useEffect(() => {
      console.log('mounted', Wrapped.name);
    }, []);
    return <Wrapped {...props} />;
  }
  WithLogger.displayName = `withLogger(${Wrapped.displayName || Wrapped.name})`;
  return WithLogger;
}

const LoggedCard = withLogger(Card);
```

Gặp trong code cũ: `connect(mapState, mapDispatch)(Page)` (react-redux), `withRouter(Page)` (React Router 5), `withStyles(styles)(Page)` (Material UI cũ). Phần lớn đã được thay bằng hook.

Quy tắc khi viết HOC:

- Truyền tiếp toàn bộ props (kể cả `ref`, vốn là prop từ React 19).
- **Không** gọi HOC bên trong render: mỗi lần tạo component mới, toàn bộ cây con bị unmount/mount lại.
- Đặt `displayName` để DevTools dễ đọc.

## 6. Component thuần

React giả định component là **pure function**: cùng props, state, context thì cùng kết quả, và không sửa gì bên ngoài trong lúc render.

```jsx
// ❌ sửa biến ngoài: StrictMode gọi hai lần sẽ ra số sai
let guest = 0;
function Cup() { guest++; return <h2>Khách #{guest}</h2>; }

// ✅
function Cup({ guest }) { return <h2>Khách #{guest}</h2>; }
```

Sửa biến **vừa tạo** trong chính lần render đó thì được (ví dụ `const rows = []; rows.push(...)`). Side effect đặt trong event handler; chỉ khi bắt buộc mới đặt trong [effect](08-effects.md). Tính thuần cho phép React gọi lại, bỏ dở, render trước và cho [React Compiler](13-performance-and-compiler.md) memo an toàn.

## 7. Không khai báo component lồng nhau

```jsx
// ❌ Input là "kiểu" mới ở mỗi lần render → DOM bị tạo lại, mất focus và state
function Form() {
  const [text, setText] = useState('');
  const Input = () => <input value={text} onChange={(e) => setText(e.target.value)} />;
  return <Input />;
}

// ✅ khai báo ở cấp module, truyền dữ liệu qua props
function Input({ value, onChange }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} />;
}
function Form() {
  const [text, setText] = useState('');
  return <Input value={text} onChange={setText} />;
}
```

## 8. Thinking in React

Quy trình thiết kế một màn hình, ví dụ bảng sản phẩm có ô lọc:

1. **Chia UI thành cây component** từ mockup, mỗi component một trách nhiệm.
2. **Dựng bản tĩnh** chỉ dùng props, chưa có state.
3. **Tìm state tối thiểu.** Một giá trị *không* phải state nếu: được truyền từ cha qua props; không đổi theo thời gian; hoặc tính được từ state/props khác.
4. **Đặt state ở đâu:** tìm các component cần nó, đặt ở cha chung gần nhất; không có chỗ hợp lý thì tạo component bọc.
5. **Thêm luồng ngược:** truyền callback xuống để con yêu cầu đổi state.

```jsx
function ProductTable({ products }) {
  const [query, setQuery] = useState('');              // state tối thiểu
  const visible = products.filter((p) =>              // giá trị suy ra, không lưu state
    p.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <SearchBar query={query} onQueryChange={setQuery} />
      <ProductList items={visible} />
      <p>{visible.length} sản phẩm</p>
    </>
  );
}

function SearchBar({ query, onQueryChange }) {
  return <input value={query} onChange={(e) => onQueryChange(e.target.value)} />;
}

function ProductList({ items }) {
  return <ul>{items.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}
```

```mermaid
flowchart TD
    T["ProductTable (giữ query)"] -- "query, onQueryChange" --> S["SearchBar"]
    T -- "items đã lọc" --> L["ProductList"]
    S -- "gọi onQueryChange" --> T
```

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Sửa `props` | Tạo giá trị mới, hoặc nhờ cha đổi |
| Copy prop vào state rồi không cập nhật | Dùng thẳng prop; nếu chỉ là giá trị đầu, đặt tên `initialX` |
| Khai báo component trong component | Khai báo ở cấp module |
| Gọi `MyComp(props)` | Viết `<MyComp />` |
| `onClick={handle()}` | `onClick={handle}` |

## Câu hỏi phỏng vấn

> [!question]- Props khác state thế nào?
> Props do cha truyền vào, con chỉ đọc. State do component sở hữu, đổi bằng setter. Cả hai đổi đều dẫn đến render lại.

> [!question]- HOC, render props, custom hook khác nhau ra sao?
> Cả ba chia sẻ logic. HOC bọc component (thêm lớp, có thể đè props), render props truyền hàm vẽ (lồng nhiều tầng), custom hook gọi trực tiếp trong component, không thêm node. Ưu tiên hook.

> [!question]- Prop drilling giải quyết thế nào?
> Theo thứ tự: composition (truyền element), rồi [context](10-context-and-reducer.md), rồi [thư viện state](../state-management/01-choosing-state.md).

## Tham khảo

- [Passing Props to a Component](https://react.dev/learn/passing-props-to-a-component)
- [Keeping Components Pure](https://react.dev/learn/keeping-components-pure)
- [Thinking in React](https://react.dev/learn/thinking-in-react)

---

- Bài trước: [JSX](02-jsx.md)
- Bài sau: [State và event](04-state-and-events.md)
