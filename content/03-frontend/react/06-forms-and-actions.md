---
title: "Form và Actions"
status: done
---

# Form và Actions

> [!summary] Tóm tắt 30 giây
> - **Controlled**: React giữ giá trị (`value` + `onChange`). **Uncontrolled**: DOM giữ, đọc qua `FormData` hoặc ref.
> - React 19: `<form action={fn}>` nhận `FormData`, chạy trong transition, tự reset field uncontrolled khi xong.
> - **Action** là hàm async chạy trong transition; React lo trạng thái pending, lỗi, optimistic.
> - `useActionState` (kết quả + pending), `useFormStatus` (pending của form cha), `useOptimistic` (hiện trước kết quả).

## Mục lục

- [1. Controlled component](#1-controlled-component)
- [2. Uncontrolled component](#2-uncontrolled-component)
- [3. Form action](#3-form-action)
- [4. useActionState](#4-useactionstate)
- [5. useFormStatus](#5-useformstatus)
- [6. useOptimistic](#6-useoptimistic)
- [7. Actions ngoài form](#7-actions-ngoài-form)
- [8. Thư viện form và validation](#8-thư-viện-form-và-validation)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Controlled component

State là nguồn sự thật duy nhất.

```jsx
function SignupForm() {
  const [form, setForm] = useState({ name: '', plan: 'free', agree: false, bio: '' });
  const update = (e) => {
    const { name, type, value, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  };
  function handleSubmit(e) {
    e.preventDefault();
    console.log(form);
  }
  return (
    <form onSubmit={handleSubmit}>
      <input name="name" value={form.name} onChange={update} />
      <select name="plan" value={form.plan} onChange={update}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      <textarea name="bio" value={form.bio} onChange={update} />
      <label><input type="checkbox" name="agree" checked={form.agree} onChange={update} /> Đồng ý</label>
      <button disabled={!form.agree}>Gửi</button>
    </form>
  );
}
```

- `<textarea>` và `<select>` dùng prop `value`, khác HTML thuần.
- Checkbox/radio dùng `checked`.
- Hợp khi cần validate lúc gõ, định dạng, phụ thuộc giữa các field.

## 2. Uncontrolled component

DOM giữ giá trị, bạn đọc khi cần. Dùng `defaultValue`/`defaultChecked` cho giá trị đầu.

```jsx
function UploadForm() {
  const fileRef = useRef(null);
  function handleSubmit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    console.log(data.get('title'), fileRef.current.files[0]);
  }
  return (
    <form onSubmit={handleSubmit}>
      <input name="title" defaultValue="Ảnh mới" />
      <input type="file" name="file" ref={fileRef} />
      <button>Tải lên</button>
    </form>
  );
}
```

`<input type="file">` **luôn uncontrolled**: vì lý do bảo mật, JavaScript không được đặt giá trị file (chỉ xoá bằng `value = ''`).

Xem trước ảnh đại diện phải giải phóng object URL:

```jsx
function AvatarPicker() {
  const [preview, setPreview] = useState(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <>
      <input
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files[0];
          setPreview(file ? URL.createObjectURL(file) : null);
        }}
      />
      {preview && <img src={preview} alt="Xem trước" width={120} />}
    </>
  );
}
```

> [!warning] "A component is changing an uncontrolled input to be controlled"
> Xảy ra khi `value` từ `undefined`/`null` chuyển thành chuỗi.
> ❌ `value={user?.name}` khi `user` chưa tải xong. ✅ `value={user?.name ?? ''}`.

## 3. Form action

```jsx
function Search() {
  async function search(formData) {
    const q = formData.get('query');
    await api.search(q);
  }
  return (
    <form action={search}>
      <input name="query" />
      <button>Tìm</button>
    </form>
  );
}
```

Khi `action` là hàm, React:

- tự `preventDefault`, chạy hàm trong **transition** với `FormData`;
- cung cấp trạng thái pending cho `useFormStatus`;
- đưa lỗi ném ra tới [Error Boundary](14-error-boundaries.md) gần nhất;
- **reset field uncontrolled** khi Action xong không ném lỗi.

Nút có thể có action riêng: `<button formAction={saveDraft}>Lưu nháp</button>`.

Dữ liệu thêm: `<input type="hidden" name="id" value={id} />` (luôn là chuỗi) hoặc `action={addToCart.bind(null, productId)}`. Server phải kiểm tra quyền, client gửi gì cũng được.

> [!warning] Reset cả khi trả về lỗi validate
> Trả object lỗi vẫn tính là thành công nên form bị reset. Giữ giá trị bằng cách trả lại dữ liệu đã gửi và dùng làm `defaultValue`.

## 4. useActionState

```js
const [state, dispatchAction, isPending] = useActionState(reducerAction, initialState, permalink);
```

`reducerAction(previousState, payload)` trả về state mới, được phép async. Với form, `payload` là `FormData`.

```jsx
import { useActionState } from 'react';

async function createUser(prev, formData) {
  const email = String(formData.get('email'));
  if (!email.includes('@')) return { error: 'Email không hợp lệ', email };
  await api.createUser({ email });
  return { error: null, email: '' };
}

export default function CreateUser() {
  const [state, formAction, isPending] = useActionState(createUser, { error: null, email: '' });
  return (
    <form action={formAction}>
      <input name="email" defaultValue={state.email} />
      <button disabled={isPending}>{isPending ? 'Đang tạo…' : 'Tạo'}</button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
```

Hành vi cần nhớ:

- Các lần dispatch được **xếp hàng, chạy tuần tự**; lần sau nhận kết quả lần trước. Cần chạy song song thì dùng `useState` + `useTransition`.
- Lỗi **dự kiến** (validate) thì `return` trong state. `throw` sẽ huỷ các action đang chờ và đẩy lên Error Boundary.
- Gọi ngoài `<form action>`/action prop thì phải bọc `startTransition(() => dispatchAction(x))`.
- `setState` thường sau `await` trong action cần `startTransition` riêng.
- Không có hàm reset: xử lý một payload riêng, hoặc đổi `key`.
- `permalink` dùng cho progressive enhancement với Server Functions.

Tên cũ ở bản canary là `ReactDOM.useFormState`, đã deprecated.

## 5. useFormStatus

```jsx
import { useFormStatus } from 'react-dom';

function SubmitButton() {
  const { pending, data, method, action } = useFormStatus();
  return <button disabled={pending}>{pending ? 'Đang gửi…' : 'Gửi'}</button>;
}

<form action={send}>
  <SubmitButton />
</form>
```

Chỉ đọc được form **cha**, nên phải gọi trong component nằm bên trong `<form>`, không phải trong component render ra `<form>`. Hợp cho nút dùng lại trong design system.

## 6. useOptimistic

Hiện kết quả mong đợi ngay, trong lúc request còn chạy.

```js
const [optimisticState, setOptimistic] = useOptimistic(value, reducer);
```

```jsx
function Thread({ messages, sendMessage }) {
  const [optimistic, addOptimistic] = useOptimistic(
    messages,
    (current, text) => [...current, { id: 'tmp-' + current.length, text, sending: true }],
  );

  async function send(formData) {
    const text = String(formData.get('text'));
    addOptimistic(text);
    await sendMessage(text);   // cha cập nhật messages
  }

  return (
    <>
      <ul>
        {optimistic.map((m) => (
          <li key={m.id}>{m.text}{m.sending && <small> đang gửi</small>}</li>
        ))}
      </ul>
      <form action={send}><input name="text" /><button>Gửi</button></form>
    </>
  );
}
```

- Setter phải gọi **trong Action/transition**, nếu không giá trị chớp rồi mất.
- Action kết thúc (kể cả lỗi) thì quay về `value` thật: rollback tự động. Muốn báo lỗi thì tự `try/catch`.
- Nếu `value` đổi trong lúc chờ, reducer được chạy lại trên giá trị mới.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant R as React
    participant S as Server
    U->>R: submit
    R->>R: addOptimistic, hiện ngay
    R->>S: request
    S-->>R: kết quả
    R->>R: cập nhật state thật, bỏ giá trị optimistic
```

## 7. Actions ngoài form

```jsx
const [isPending, startTransition] = useTransition();

function handleDelete() {
  startTransition(async () => {
    await api.delete(id);
    startTransition(() => setDeleted(true));  // sau await phải bọc lại
  });
}
```

React không đảm bảo **thứ tự** hoàn thành của nhiều async transition: request cũ về sau có thể đè kết quả mới. Dùng `useActionState` (tuần tự) hoặc tự huỷ/bỏ qua kết quả cũ. Xem [concurrent](12-concurrent-features.md).

Với Server Functions (`'use server'`), form chạy được cả khi JS chưa tải xong. Xem [bài 15](15-server-rendering-and-server-components.md) và [Next.js](../nextjs/01-introduction.md).

## 8. Thư viện form và validation

| Cách | Hợp với |
|---|---|
| Form action + `useActionState` | Form đơn giản đến trung bình, full-stack |
| **React Hook Form** 7.x + **Zod** 4.x | Nhiều field, field động, validate từng field, ít re-render |
| Controlled thủ công | Vài field, UI phản ứng theo từng phím |

```tsx
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const schema = z.object({
  email: z.email('Email không hợp lệ'),
  age: z.coerce.number().min(18, 'Phải từ 18 tuổi'),
});

export function ProfileForm() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
  });
  return (
    <form onSubmit={handleSubmit((values) => api.save(values))}>
      <input {...register('email')} />
      <p>{errors.email?.message}</p>
      <input type="number" {...register('age')} />
      <p>{errors.age?.message}</p>
      <button disabled={isSubmitting}>Lưu</button>
    </form>
  );
}
```

Validate ở client là cho trải nghiệm; **server phải validate lại**.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `value` không có `onChange` | Thêm `onChange`, `readOnly`, hoặc dùng `defaultValue` |
| `value={undefined}` lúc đầu | `?? ''` |
| `useFormStatus` ngay trong component chứa `<form>` | Tách component con |
| `(formData)` trong `useActionState` | `(prevState, formData)` |
| Input thiếu `name` | Không có `name` thì không vào `FormData` |
| Gọi setter optimistic ngoài transition | Bọc `startTransition` |

## Câu hỏi phỏng vấn

> [!question]- Controlled và uncontrolled khác nhau thế nào, chọn cái nào?
> Ai giữ giá trị. Controlled cho validate tức thời và phụ thuộc giữa field, đổi lại render mỗi phím. Uncontrolled ít code, ít render, bắt buộc với file input.

> [!question]- Action trong React 19 là gì?
> Hàm (thường async) chạy trong transition. React theo dõi pending, giữ UI phản hồi, đưa lỗi về Error Boundary, phối hợp với optimistic state.

## Tham khảo

- [form](https://react.dev/reference/react-dom/components/form)
- [useActionState](https://react.dev/reference/react/useActionState)
- [useOptimistic](https://react.dev/reference/react/useOptimistic)
- [useFormStatus](https://react.dev/reference/react-dom/hooks/useFormStatus)
- [React Hook Form](https://react-hook-form.com/)

---

- Bài trước: [Điều kiện, list và key](05-lists-keys-and-conditional-rendering.md)
- Bài sau: [Hooks](07-hooks.md)
