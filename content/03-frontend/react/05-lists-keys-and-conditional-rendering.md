---
title: "Render có điều kiện, list và key"
status: done
---

# Render có điều kiện, list và key

> [!summary] Tóm tắt 30 giây
> - Điều kiện trong JSX là JavaScript thường: `if`, ternary, `&&`, `??`.
> - Danh sách render bằng `map`; mỗi phần tử cần `key` **ổn định và duy nhất giữa anh em**.
> - `key` cho React biết phần tử nào là phần tử nào giữa hai lần render, để giữ đúng state và DOM.
> - Dùng index làm key gây bug khi danh sách bị chèn, xoá hoặc đổi thứ tự.

## Mục lục

- [1. Render có điều kiện](#1-render-có-điều-kiện)
- [2. Render danh sách](#2-render-danh-sách)
- [3. Key hoạt động thế nào](#3-key-hoạt-động-thế-nào)
- [4. Vì sao không dùng index](#4-vì-sao-không-dùng-index)
- [5. Chọn key](#5-chọn-key)
- [6. Key ngoài danh sách](#6-key-ngoài-danh-sách)
- [7. Danh sách lớn](#7-danh-sách-lớn)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)

## 1. Render có điều kiện

```jsx
function Inbox({ user, messages, isLoading, error }) {
  if (isLoading) return <Spinner />;            // early return
  if (error) return <p role="alert">{error.message}</p>;
  if (!user) return null;                        // không vẽ gì

  return (
    <>
      <h1>Chào {user.nickname ?? user.name}</h1>
      {messages.length > 0 && <Badge count={messages.length} />}
      {messages.length === 0 ? <p>Hộp thư trống</p> : <MessageList items={messages} />}
    </>
  );
}
```

| Cách | Dùng khi | Chú ý |
|---|---|---|
| `if` + `return` | Cả component khác nhau | Phải đặt **sau** mọi hook |
| `a ? b : c` | Chọn một trong hai | Tránh lồng nhiều tầng |
| `cond && x` | Có hoặc không | `0` và `NaN` sẽ hiện ra |
| `a ?? b` | Giá trị dự phòng khi `null`/`undefined` | Khác `\|\|`: không thay `0`, `''` |
| Object tra cứu | Nhiều trạng thái | `const VIEW = { idle: <A/>, done: <B/> }` |

> [!warning] Ẩn khác gỡ
> `{show && <Form />}` gỡ hẳn component: mất state, DOM, chạy cleanup. CSS `display: none` giữ lại nhưng effect vẫn chạy. [`<Activity>`](12-concurrent-features.md) (19.2) giữ state và DOM, ẩn đi và tạm gỡ effect.

```jsx
// ❌ hook sau early return → số hook thay đổi giữa các lần render
function Profile({ user }) {
  if (!user) return null;
  const [tab, setTab] = useState('info');
}
// ✅
function Profile({ user }) {
  const [tab, setTab] = useState('info');
  if (!user) return null;
}
```

## 2. Render danh sách

```jsx
const products = [
  { id: 'p1', name: 'Bàn phím', price: 900_000, inStock: true },
  { id: 'p2', name: 'Chuột', price: 350_000, inStock: false },
];

export default function ProductList() {
  return (
    <ul>
      {products
        .filter((p) => p.inStock)
        .map((p) => (
          <li key={p.id}>
            {p.name}: {p.price.toLocaleString('vi-VN')} đ
          </li>
        ))}
    </ul>
  );
}
```

- `key` đặt ở **phần tử ngoài cùng** trả về từ `map`, không đặt ở thẻ con bên trong.
- Nhiều node cho một mục thì dùng `<Fragment key={id}>`.
- `map` với thân `{}` phải có `return`, quên là danh sách rỗng.
- Object thì dùng `Object.entries(obj).map(([k, v]) => ...)`.

## 3. Key hoạt động thế nào

Khi render lại, React ghép phần tử cũ với phần tử mới trong cùng một cha theo **key** (không có key thì theo vị trí).

```mermaid
flowchart LR
    subgraph Old["Trước"]
        A1["key=a: A"]
        B1["key=b: B"]
    end
    subgraph New["Sau khi chèn C lên đầu"]
        C2["key=c: C (tạo mới)"]
        A2["key=a: A (di chuyển)"]
        B2["key=b: B (di chuyển)"]
    end
    A1 --> A2
    B1 --> B2
```

Có key: tạo một node, di chuyển hai node cũ, state của A và B đi theo. Không có key: React ghép theo vị trí, "sửa" A thành C, B thành A, rồi thêm B.

## 4. Vì sao không dùng index

```jsx
function App() {
  const [rows, setRows] = useState(['Táo', 'Cam']);
  return (
    <>
      <button onClick={() => setRows(['Xoài', ...rows])}>Thêm lên đầu</button>
      {rows.map((name, i) => (
        <div key={i}>              {/* ❌ */}
          {name}: <input />        {/* state nằm trong DOM */}
        </div>
      ))}
    </>
  );
}
```

Gõ "ngọt" vào ô cạnh "Táo" rồi bấm thêm: chữ "ngọt" giờ nằm cạnh **"Xoài"**, vì React thấy key `0` vẫn còn nên giữ nguyên ô input ở đó, chỉ đổi chữ. Đổi sang `key={name}` (hoặc id) thì ô input đi theo đúng dòng.

Hai hậu quả của index key:

1. **Sai state**: input, checkbox, state của component con, focus, animation dính vào sai dòng.
2. **Tốn hơn**: chèn đầu danh sách làm mọi dòng bị cập nhật nội dung thay vì chỉ thêm một node.

Index **chấp nhận được** khi danh sách tĩnh: không thêm, xoá, sắp xếp, lọc; và item không có state riêng.

## 5. Chọn key

| Nguồn key | Đánh giá |
|---|---|
| Id từ database | ✅ tốt nhất |
| `crypto.randomUUID()` **lúc tạo dữ liệu** | ✅ cho dữ liệu tạo ở client |
| Thuộc tính duy nhất tự nhiên (slug, email) | ✅ nếu thật sự không đổi |
| Index | ⚠️ chỉ cho danh sách tĩnh |
| `Math.random()` **lúc render** | ❌ key mới mỗi lần → unmount/mount lại tất cả |
| `useId()` | ❌ không dùng cho key của danh sách |

```jsx
// ❌ mất focus, mất state, chậm
{items.map((i) => <Row key={Math.random()} item={i} />)}

// ✅ gán id khi thêm vào state
setItems((xs) => [...xs, { id: crypto.randomUUID(), text }]);
```

Key chỉ cần duy nhất **giữa anh em**, không cần duy nhất toàn app. Dữ liệu trùng id giữa hai nguồn thì ghép: `` key={`${type}-${id}`} ``. Component không nhận được `key` qua props; cần id thì truyền thêm prop riêng: `<Row key={p.id} id={p.id} />`.

## 6. Key ngoài danh sách

Đổi key là yêu cầu "đây là một thực thể khác, làm lại từ đầu":

```jsx
<ProfileForm key={userId} userId={userId} />   // đổi user → form trống, state mới
```

Ngược lại, cùng type cùng vị trí thì state được giữ, kể cả khi bạn viết ở hai nhánh ternary khác nhau. Cơ chế đầy đủ ở [bài 11](11-rendering-and-reconciliation.md).

## 7. Danh sách lớn

Hàng nghìn dòng làm chậm dù key đúng, vì DOM quá nhiều. Các cách:

| Cách | Ý tưởng |
|---|---|
| Phân trang, "tải thêm" | Ít dữ liệu hơn |
| **Virtualization** (`@tanstack/react-virtual`, `react-window`) | Chỉ render dòng trong khung nhìn |
| CSS `content-visibility: auto` | Browser bỏ qua layout/paint ngoài màn hình |
| `memo` cho dòng + state ở đúng chỗ | Giảm render lại, xem [hiệu năng](13-performance-and-compiler.md) |

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Cảnh báo `Each child in a list should have a unique "key" prop` | Thêm `key` ở phần tử ngoài cùng |
| `<li><Item key={id}/></li>` | `<li key={id}><Item/></li>` |
| `map(x => { <li/> })` | `map(x => <li/>)` hoặc có `return` |
| `{list.length && ...}` | `{list.length > 0 && ...}` |
| `items.sort()` trong render | `items.toSorted()` |

## Câu hỏi phỏng vấn

> [!question]- Key dùng để làm gì?
> Định danh phần tử giữa anh em qua các lần render để React biết cái nào thêm, xoá, di chuyển, và giữ state/DOM đúng chỗ.

> [!question]- Không có key thì sao?
> React cảnh báo và dùng index làm key, với toàn bộ rủi ro của index key.

> [!question]- Dùng key để reset component là thế nào?
> Đổi key thì React unmount cây cũ và mount cây mới, state về ban đầu.

## Tham khảo

- [Conditional Rendering](https://react.dev/learn/conditional-rendering)
- [Rendering Lists](https://react.dev/learn/rendering-lists)
- [Preserving and Resetting State](https://react.dev/learn/preserving-and-resetting-state)

---

- Bài trước: [State và event](04-state-and-events.md)
- Bài sau: [Form và Actions](06-forms-and-actions.md)
