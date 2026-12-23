---
title: "JSX"
status: done
---

# JSX

> [!summary] Tóm tắt 30 giây
> - JSX là **cú pháp mở rộng của JavaScript**, không phải HTML. Trình biên dịch đổi nó thành lời gọi tạo React element.
> - `{}` nhúng **biểu thức** JavaScript. `{{}}` chỉ là `{}` chứa một object.
> - Component phải **viết hoa chữ đầu**; chữ thường được hiểu là thẻ HTML.
> - `false`, `null`, `undefined`, `true` không hiển thị; `0` thì **có**.

## Mục lục

- [1. JSX được biên dịch thành gì](#1-jsx-được-biên-dịch-thành-gì)
- [2. Các quy tắc](#2-các-quy-tắc)
- [3. Nhúng biểu thức](#3-nhúng-biểu-thức)
- [4. Giá trị nào được render](#4-giá-trị-nào-được-render)
- [5. Chọn component động](#5-chọn-component-động)
- [6. Spread props](#6-spread-props)
- [7. Fragment](#7-fragment)
- [8. An toàn và XSS](#8-an-toàn-và-xss)
- [9. Metadata và tài nguyên](#9-metadata-và-tài-nguyên)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)

## 1. JSX được biên dịch thành gì

Trình duyệt không hiểu JSX. Babel, SWC, Oxc hoặc TypeScript đổi nó thành JavaScript.

```jsx
const el = <h1 className="title">Chào {name}</h1>;
```

```js
// "automatic runtime" (từ React 17): import được chèn tự động
import { jsx as _jsx, jsxs as _jsxs } from 'react/jsx-runtime';
const el = _jsxs('h1', { className: 'title', children: ['Chào ', name] });
```

Vì vậy từ React 17 không cần `import React from 'react'` chỉ để viết JSX. React 19 **bắt buộc** dùng transform mới này. `key` được tách riêng khỏi props khi biên dịch.

JSX là biểu thức: gán vào biến, trả về từ hàm, truyền làm đối số được.

```jsx
function greeting(user) {
  if (user) return <h1>Chào {user.name}</h1>;
  return <h1>Chào khách</h1>;
}
```

## 2. Các quy tắc

| Quy tắc | Ví dụ |
|---|---|
| Trả về **một** phần tử gốc | `<>...</>` |
| Mọi thẻ phải đóng | `<img />`, `<br />`, `<li>...</li>` |
| Attribute dùng camelCase | `onClick`, `tabIndex`, `strokeWidth` |
| `class` → `className`, `for` → `htmlFor` | vì gần với tên thuộc tính DOM |
| `data-*`, `aria-*` giữ nguyên gạch ngang | `aria-label="Đóng"` |
| Chuỗi dùng ngoặc kép, biểu thức dùng `{}` | `alt="Ảnh"` / `src={user.avatar}` |
| `style` nhận **object**, key camelCase | `style={{ backgroundColor: 'red', fontSize: 14 }}` |

```jsx
function Avatar({ user }) {
  return (
    <>
      <label htmlFor="avatar" className="label">Ảnh đại diện</label>
      <img
        id="avatar"
        src={user.avatarUrl}
        alt={`Ảnh của ${user.name}`}
        style={{ width: 64, borderRadius: '50%' }}
      />
    </>
  );
}
```

Số trong `style` được tự thêm `px` với các thuộc tính cần đơn vị (`width: 64`), không thêm với `opacity`, `zIndex`, `flexGrow`, `lineHeight`.

## 3. Nhúng biểu thức

Trong `{}` chỉ đặt **biểu thức** (thứ trả về giá trị), không đặt câu lệnh `if`, `for`, `switch`.

```jsx
<ul>
  <li>{user.name.toUpperCase()}</li>
  <li>{price.toLocaleString('vi-VN')} đ</li>
  <li>{isAdmin ? 'Quản trị' : 'Thành viên'}</li>
  <li>{tags.join(', ')}</li>
  {/* comment trong JSX viết thế này */}
</ul>
```

Cần logic nhiều bước thì tính **trước** `return`:

```jsx
let status;
switch (order.state) {
  case 'paid': status = 'Đã trả tiền'; break;
  case 'shipped': status = 'Đang giao'; break;
  default: status = 'Chờ xử lý';
}
return <p>{status}</p>;
```

## 4. Giá trị nào được render

| Giá trị | Kết quả |
|---|---|
| Chuỗi, số, bigint | Hiển thị (kể cả `0`, `NaN`) |
| `true`, `false`, `null`, `undefined` | Không hiển thị gì |
| `''` | Không thấy gì |
| Mảng element | Render từng phần tử (cần `key`) |
| Object thường | **Lỗi**: "Objects are not valid as a React child" |
| Hàm | Cảnh báo, không hiển thị |
| Promise | Chỉ hợp lệ trong môi trường hỗ trợ Suspense/Server Components |

```jsx
// ❌ items rỗng sẽ in ra số 0
{items.length && <List items={items} />}

// ✅
{items.length > 0 && <List items={items} />}
```

```jsx
// ❌ lỗi: render object
<p>{new Date()}</p>
// ✅
<p>{new Date().toLocaleDateString('vi-VN')}</p>
```

Chi tiết về render có điều kiện ở [bài 5](05-lists-keys-and-conditional-rendering.md).

## 5. Chọn component động

JSX quyết định dựa vào chữ cái đầu: `<button />` là chuỗi `'button'`, `<Button />` là biến `Button`. Muốn chọn component từ object, gán vào biến **viết hoa**, hoặc dùng cú pháp dấu chấm.

```jsx
const ICONS = { success: CheckIcon, error: CrossIcon };

function Alert({ type, children }) {
  const Icon = ICONS[type];              // ✅ viết hoa
  return <div role="alert"><Icon /> {children}</div>;
}

// Cú pháp dấu chấm cũng được
<Form.Field name="email" />
```

```jsx
// ❌ <ICONS[type] /> là lỗi cú pháp
// ❌ const icon = ICONS[type]; return <icon />;  → tạo thẻ HTML <icon>
```

## 6. Spread props

```jsx
function TextInput({ label, ...inputProps }) {
  return (
    <label>
      {label}
      <input {...inputProps} />
    </label>
  );
}

<TextInput label="Email" type="email" required autoComplete="email" />
```

- Prop đứng sau thắng: `<input type="text" {...props} />` cho phép `props.type` ghi đè; đảo thứ tự thì không.
- Prop không có giá trị là `true`: `<input disabled />` tương đương `disabled={true}`.
- Đừng spread bừa cả object vào thẻ DOM, dễ đẩy thuộc tính lạ xuống HTML.
- `key` không nhận qua spread một cách đáng tin cậy: viết `key={...}` tường minh.

```jsx
// ❌ React 19 cảnh báo nếu object spread chứa key
<Row {...row} />
// ✅
const { key, ...rest } = row;
<Row key={key} {...rest} />
```

## 7. Fragment

Component phải trả về một giá trị, nên nhiều phần tử anh em cần bọc lại. **Fragment** bọc mà không sinh thẻ DOM thừa (thẻ `div` thừa làm vỡ flex/grid, bảng, semantic HTML).

```jsx
function Columns() {
  return (
    <>
      <td>Tên</td>
      <td>Tuổi</td>
    </>
  );
}
```

Cần `key` (trong list) thì dùng dạng đầy đủ:

```jsx
import { Fragment } from 'react';

{terms.map((t) => (
  <Fragment key={t.id}>
    <dt>{t.word}</dt>
    <dd>{t.meaning}</dd>
  </Fragment>
))}
```

Từ React 19.3, `<Fragment ref={...}>` còn cho phép thao tác trên nhóm DOM con, xem [Ref và DOM](09-refs-and-dom.md).

## 8. An toàn và XSS

React **escape** mọi chuỗi nhúng trong JSX, nên nội dung người dùng không tự thành HTML.

```jsx
const comment = '<img src=x onerror=alert(1)>';
<p>{comment}</p>   // hiển thị đúng dòng chữ, không chạy script
```

Những đường vẫn gây XSS:

| Nguy cơ | Phòng tránh |
|---|---|
| `dangerouslySetInnerHTML={{ __html: html }}` | Sanitize (ví dụ DOMPurify) trước khi đưa vào |
| `href={userUrl}` | Chỉ cho phép `http:`, `https:`, `mailto:` (React 19 chặn `javascript:` URL, nhưng vẫn nên kiểm tra) |
| Thao tác `ref.current.innerHTML` | Tránh, hoặc sanitize |
| Chèn dữ liệu vào `<script>` khi SSR | Escape `<` thành `\u003c` |

React 19.3 hỗ trợ **Trusted Types**: giá trị `TrustedHTML` được đưa thẳng vào sink mà không bị ép thành chuỗi, dùng được với CSP `require-trusted-types-for 'script'`.

## 9. Metadata và tài nguyên

Từ React 19, `<title>`, `<meta>`, `<link>` viết ở component nào cũng được, React đưa lên `<head>`.

```jsx
function PostPage({ post }) {
  return (
    <article>
      <title>{`${post.title} | Blog`}</title>
      <meta name="description" content={post.summary} />
      <link rel="stylesheet" href="/post.css" precedence="default" />
      <h1>{post.title}</h1>
    </article>
  );
}
```

`<title>` cần **một chuỗi duy nhất** (dùng template string, đừng viết `<title>{a} - {b}</title>`). Nạp trước tài nguyên bằng `preload`, `preinit`, `preconnect`, `prefetchDNS` từ `react-dom`.

## 10. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `class="btn"` | `className="btn"` |
| `style="color: red"` | `style={{ color: 'red' }}` |
| `onclick={handle}` | `onClick={handle}` |
| `return <h1/><p/>` | `return <><h1/><p/></>` |
| `{count && <Badge/>}` khi count có thể là 0 | `{count > 0 && <Badge/>}` |
| `return` xuống dòng rồi mới mở JSX | `return (` ... `)` (tránh ASI chèn `;`) |

## Câu hỏi phỏng vấn

> [!question]- JSX có bắt buộc không?
> Không. Có thể dùng `createElement` trực tiếp, nhưng JSX dễ đọc hơn nhiều.

> [!question]- Vì sao component phải viết hoa?
> Trình biên dịch dựa vào chữ đầu để phân biệt chuỗi tên thẻ (`'div'`) với biến chứa component.

> [!question]- React chống XSS thế nào, khi nào vẫn bị?
> Escape chuỗi khi render. Vẫn bị qua `dangerouslySetInnerHTML`, thao tác DOM trực tiếp, hoặc dữ liệu không tin cậy đưa vào URL/thẻ script.

## Tham khảo

- [Writing Markup with JSX](https://react.dev/learn/writing-markup-with-jsx)
- [JavaScript in JSX with Curly Braces](https://react.dev/learn/javascript-in-jsx-with-curly-braces)
- [Common components (props DOM)](https://react.dev/reference/react-dom/components/common)

---

- Bài trước: [React là gì](01-what-is-react.md)
- Bài sau: [Component và props](03-components-and-props.md)
