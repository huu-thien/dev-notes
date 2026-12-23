---
title: "State và event"
status: done
---

# State và event

> [!summary] Tóm tắt 30 giây
> - State là **bộ nhớ** của component, giữ lại giữa các lần render. Đổi state → React render lại.
> - `setState` **không đổi biến ngay**: mỗi lần render thấy một **snapshot** cố định.
> - Dựa trên giá trị cũ thì dùng **updater function** `setX(x => x + 1)`.
> - Object/array trong state phải coi là **bất biến**: tạo bản mới, đừng sửa tại chỗ.
> - React gom nhiều lần set thành một lần render (**batching**).

## Mục lục

- [1. Xử lý event](#1-xử-lý-event)
- [2. useState](#2-usestate)
- [3. State là snapshot](#3-state-là-snapshot)
- [4. Batching](#4-batching)
- [5. Bailout khi set cùng giá trị](#5-bailout-khi-set-cùng-giá-trị)
- [6. Cập nhật object và array](#6-cập-nhật-object-và-array)
- [7. Cấu trúc state](#7-cấu-trúc-state)
- [8. Lifting state up](#8-lifting-state-up)
- [9. Giữ và reset state](#9-giữ-và-reset-state)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)

## 1. Xử lý event

```jsx
function Toolbar({ onDelete }) {
  function handleClick(e) {
    e.stopPropagation();
    onDelete();
  }
  return <button onClick={handleClick}>Xoá</button>;
}
```

| HTML | React |
|---|---|
| `onclick="save()"` (chuỗi) | `onClick={save}` (truyền **hàm**) |
| lowercase | camelCase |
| `return false` để chặn mặc định | `e.preventDefault()` |

```jsx
<button onClick={save}>OK</button>              // ✅ truyền hàm
<button onClick={() => remove(id)}>Xoá</button>  // ✅ cần đối số
<button onClick={remove(id)}>Xoá</button>        // ❌ gọi ngay lúc render
```

- Object `e` là **SyntheticEvent**, bọc event gốc (`e.nativeEvent`) để hành vi giống nhau giữa các browser. Không còn event pooling từ React 17.
- React gắn listener ở **root** (event delegation), không gắn từng node.
- Event nổi bọt theo cây **React**, kể cả qua portal. Bắt ở capture phase bằng `onClickCapture`.
- `onChange` của input chạy **mỗi lần gõ** (giống `input` event của DOM).

## 2. useState

```jsx
import { useState } from 'react';

function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>Đã bấm {count}</button>;
}
```

- `useState(initial)` trả về cặp `[giá trị, setter]`. Quy ước đặt tên `[x, setX]`.
- `initial` chỉ dùng ở **lần render đầu**.
- Khởi tạo tốn kém thì truyền **hàm khởi tạo**:

```jsx
const [todos, setTodos] = useState(createTodos);      // ✅ chỉ gọi lần đầu
const [todos2, setTodos2] = useState(createTodos());  // ❌ gọi mỗi lần render (kết quả bị bỏ)
```

- Setter **thay thế** giá trị, không merge như `this.setState` của class.
- Setter có identity ổn định, không cần đưa vào dependency.
- Muốn lưu một hàm trong state: `setFn(() => myFn)`, vì `setFn(myFn)` bị hiểu là updater.

Vì sao biến thường không dùng được:

```jsx
let count = 0;            // bị tạo lại mỗi lần render
count++;                  // và không báo React render lại
```

## 3. State là snapshot

```jsx
function handleClick() {
  setCount(count + 1);
  console.log(count);     // vẫn là giá trị cũ
  setCount(count + 1);
  setCount(count + 1);    // cả ba đều là "0 + 1"
}
```

Sau một click, `count` là **1**. Mỗi lần render, các handler "đóng băng" giá trị state của lần đó ([closure](../../02-languages/javascript/06-closures.md)). Dùng updater để xếp hàng phép biến đổi:

```jsx
function handleClick() {
  setCount((c) => c + 1);
  setCount((c) => c + 1);
  setCount((c) => c + 1);   // +3
}
```

| Gọi (từ `count = 0`) | Hàng đợi | Kết quả |
|---|---|---|
| `set(count + 5)` | thay bằng 5 | 5 |
| `set(count + 5); set(n => n + 1)` | 5, rồi 5+1 | 6 |
| `set(count + 5); set(n => n + 1); set(42)` | 5, 6, 42 | 42 |

Updater phải thuần; StrictMode gọi nó hai lần để phát hiện vi phạm. Snapshot cũng đúng với code bất đồng bộ:

```jsx
setTimeout(() => alert(count), 3000);  // hiện count tại lúc đăng ký, không phải 3 giây sau
```

Cần "giá trị mới nhất" trong callback thì dùng [ref](09-refs-and-dom.md), hoặc trong effect dùng [`useEffectEvent`](08-effects.md).

## 4. Batching

React đợi handler chạy xong rồi mới render **một lần** với mọi cập nhật. Từ React 18, **automatic batching** áp dụng cả trong promise, `setTimeout`, native event (trước đó chỉ trong event handler của React).

```jsx
async function save() {
  await api.save();
  setSaving(false);
  setMessage('Đã lưu');   // một lần render cho cả hai
}
```

Hai sự kiện người dùng riêng biệt (hai click) không bị gộp vào nhau.

Cần DOM cập nhật ngay (hiếm), dùng `flushSync`:

```jsx
import { flushSync } from 'react-dom';

flushSync(() => setItems((xs) => [...xs, item]));
listRef.current.lastElementChild.scrollIntoView();
```

`flushSync` làm giảm hiệu năng và có thể ép Suspense hiện fallback; chỉ dùng khi thật cần.

## 5. Bailout khi set cùng giá trị

React so giá trị mới với hiện tại bằng `Object.is`. Giống thì bỏ qua. Với primitive là so giá trị; với object là so **reference**.

```jsx
const [name, setName] = useState('Mary');
<button onClick={() => setName('Alex')}>Đổi tên</button>
```

Bạn có thể thấy: click lần 1 render (tên đổi), **click lần 2 component vẫn được gọi thêm một lần** dù giá trị y hệt, từ lần 3 thì không. Đó là tối ưu "eager bailout" không phải lúc nào cũng áp dụng được: React đôi khi phải gọi component để chắc chắn state không đổi, rồi bỏ qua cây con và không commit gì. Đây là chi tiết cài đặt; code không được phụ thuộc vào số lần component được gọi.

## 6. Cập nhật object và array

```jsx
const [user, setUser] = useState({ name: 'An', address: { city: 'Huế' } });

// ❌ cùng reference → không render, và làm hỏng snapshot cũ
user.address.city = 'Đà Nẵng';
setUser(user);

// ✅ copy mọi cấp trên đường đi tới chỗ đổi
setUser((u) => ({ ...u, address: { ...u.address, city: 'Đà Nẵng' } }));
```

| Thao tác | ❌ sửa tại chỗ | ✅ trả bản mới |
|---|---|---|
| Thêm | `push`, `unshift` | `[...a, x]`, `[x, ...a]` |
| Xoá | `splice`, `pop` | `a.filter(...)` |
| Sửa phần tử | `a[i] = x` | `a.map(...)` hoặc `a.with(i, x)` |
| Sắp xếp, đảo | `sort`, `reverse` | `toSorted`, `toReversed` |
| Chèn giữa | `splice` | `a.toSpliced(i, 0, x)` |

```jsx
function TodoList() {
  const [todos, setTodos] = useState([]);
  const [text, setText] = useState('');

  const add = () => {
    setTodos((ts) => [...ts, { id: crypto.randomUUID(), text, done: false }]);
    setText('');
  };
  const toggle = (id) =>
    setTodos((ts) => ts.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const remove = (id) => setTodos((ts) => ts.filter((t) => t.id !== id));

  return (
    <>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={add} disabled={!text.trim()}>Thêm</button>
      <ul>
        {todos.map((t) => (
          <li key={t.id}>
            <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
            {t.text}
            <button onClick={() => remove(t.id)}>Xoá</button>
          </li>
        ))}
      </ul>
    </>
  );
}
```

Lồng sâu thì dùng [Immer](https://immerjs.github.io/immer/) (`use-immer`). Spread chỉ copy nông, xem [object và reference trong JavaScript](../../02-languages/javascript/08-objects.md).

## 7. Cấu trúc state

- **Gộp** các state luôn đổi cùng nhau (`{ x, y }`).
- **Tránh mâu thuẫn**: thay `isSending` + `isSent` bằng `status: 'typing' | 'sending' | 'sent'`.
- **Không lưu thứ suy ra được**: `fullName`, danh sách đã lọc, tổng tiền.
- **Không trùng lặp**: lưu `selectedId`, không lưu cả object đã có trong danh sách.
- **Phẳng hoá** dữ liệu lồng sâu (map theo id).

```jsx
// ❌ hai nguồn sự thật
const [items, setItems] = useState(initialItems);
const [selected, setSelected] = useState(items[0]);

// ✅
const [selectedId, setSelectedId] = useState(initialItems[0].id);
const selected = items.find((i) => i.id === selectedId);
```

## 8. Lifting state up

Hai component anh em cần đồng bộ thì đưa state lên cha chung gần nhất.

```jsx
function Accordion() {
  const [openId, setOpenId] = useState('a');
  return (
    <>
      <Panel title="A" isOpen={openId === 'a'} onOpen={() => setOpenId('a')}>Nội dung A</Panel>
      <Panel title="B" isOpen={openId === 'b'} onOpen={() => setOpenId('b')}>Nội dung B</Panel>
    </>
  );
}

function Panel({ title, isOpen, onOpen, children }) {
  return (
    <section>
      <h3>{title}</h3>
      {isOpen ? <p>{children}</p> : <button onClick={onOpen}>Xem</button>}
    </section>
  );
}
```

`Panel` giờ là **controlled** (cha quyết định); nếu tự giữ state thì là **uncontrolled**.

**"Two-way binding"**: React không có cơ chế tự ràng buộc hai chiều. Nó được ghép từ hai chiều tường minh: `value={text}` (state → UI) và `onChange` gọi setter (UI → state).

## 9. Giữ và reset state

React gắn state với **vị trí và type** của component trong cây, không phải với biến trong JSX.

```jsx
{isFancy ? <Counter fancy /> : <Counter />}   // cùng type, cùng vị trí → state GIỮ nguyên
{isEditing ? <input /> : <p />}               // khác type → cây con dựng lại
<Chat key={contact.id} contact={contact} />   // key đổi → state RESET
```

Đổi `key` là cách chuẩn để reset form khi chuyển đối tượng, tốt hơn viết effect để xoá state. Xem [reconciliation](11-rendering-and-reconciliation.md).

## 10. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Đọc state ngay sau `setState` | Dùng biến `const next = ...; setX(next)` |
| `set(count + 1)` nhiều lần | `set(c => c + 1)` |
| `arr.push(x); setArr(arr)` | `setArr([...arr, x])` |
| `onClick={fn()}` | `onClick={fn}` hoặc `() => fn()` |
| `setState` thẳng trong thân component | Đặt trong handler; nếu không thì "Too many re-renders" |

## Câu hỏi phỏng vấn

> [!question]- setState đồng bộ hay bất đồng bộ?
> Lời gọi chạy đồng bộ nhưng chỉ **xếp lịch** cập nhật. Biến state trong lần render hiện tại không đổi; giá trị mới có ở lần render sau. Nó không trả promise.

> [!question]- Vì sao phải giữ state bất biến?
> React, `memo`, dependency của hook so bằng reference. Sửa tại chỗ thì không phát hiện được thay đổi, và phá snapshot mà render khác đang dùng.

> [!question]- Automatic batching là gì?
> Gom mọi cập nhật state trong cùng một lượt thành một lần render, từ React 18 áp dụng ở mọi nơi. `flushSync` để thoát ra.

## Tham khảo

- [Responding to Events](https://react.dev/learn/responding-to-events)
- [useState](https://react.dev/reference/react/useState)
- [State as a Snapshot](https://react.dev/learn/state-as-a-snapshot)
- [Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure)

---

- Bài trước: [Component và props](03-components-and-props.md)
- Bài sau: [Điều kiện, list và key](05-lists-keys-and-conditional-rendering.md)
