---
title: "Server Actions: mutation, form và validation"
status: done
---

# Server Actions: mutation, form và validation

> [!summary] Tóm tắt 30 giây
> - **Server Function** là hàm `async` đánh dấu `'use server'`, client gọi được qua mạng. Khi dùng cho form hoặc mutation thì gọi là **Server Action**.
> - Đó là **endpoint công khai**: kiểm tra đăng nhập, quyền và validate input **bên trong từng hàm**.
> - Lỗi dự kiến được thì **trả về** dưới dạng giá trị (`useActionState`), lỗi bất ngờ thì `throw`.
> - Ghi xong: `updateTag` / `revalidatePath` / `refresh`, rồi `redirect` nếu cần.

## Mục lục

- [1. Khai báo](#1-khai-báo)
- [2. Gọi từ form](#2-gọi-từ-form)
- [3. Gọi từ event handler](#3-gọi-từ-event-handler)
- [4. Validation và useActionState](#4-validation-và-useactionstate)
- [5. Trạng thái đang gửi](#5-trạng-thái-đang-gửi)
- [6. Cập nhật lạc quan](#6-cập-nhật-lạc-quan)
- [7. Sau khi ghi](#7-sau-khi-ghi)
- [8. Bảo mật](#8-bảo-mật)
- [9. Cấu hình và giới hạn](#9-cấu-hình-và-giới-hạn)

## 1. Khai báo

```ts
// app/actions/posts.ts
'use server'

import { revalidatePath } from 'next/cache'

export async function createPost(formData: FormData) {
  const title = String(formData.get('title') ?? '')
  // kiểm tra quyền + validate (mục 4 và 8)
  await db.post.create({ data: { title } })
  revalidatePath('/posts')
}
```

`'use server'` ở đầu file: mọi export là Server Function. Đặt ở đầu thân hàm trong Server Component: chỉ hàm đó. Client Component **không** khai báo inline được, chỉ import từ file `'use server'`.

```mermaid
sequenceDiagram
    participant B as Trình duyệt
    participant S as Server
    B->>S: POST tới URL hiện tại (action ID + tham số)
    S->>S: Xác thực, validate, ghi DB
    S->>S: updateTag / revalidatePath
    S-->>B: Kết quả + RSC payload mới, một round trip
```

## 2. Gọi từ form

```tsx
// app/posts/new/page.tsx (Server Component)
import { createPost } from '@/app/actions/posts'

export default function Page() {
  return (
    <form action={createPost}>
      <input name="title" required />
      <button type="submit">Tạo</button>
    </form>
  )
}
```

Form này chạy được **cả khi JavaScript chưa tải** (progressive enhancement).

Truyền thêm tham số bằng `bind`:

```tsx
const deletePostWithId = deletePost.bind(null, post.id)
return (
  <form action={deletePostWithId}>
    <button>Xóa</button>
  </form>
)
```

`bind` hay `<input type="hidden">` đều là dữ liệu client sửa được: server vẫn phải kiểm tra quyền với `id` đó.

Component `<Form>` từ `next/form` dùng cho form tìm kiếm: điều hướng tới URL `?q=...` phía client kèm prefetch.

```tsx
import Form from 'next/form'

export function SearchForm() {
  return (
    <Form action="/search">
      <input name="q" />
      <button type="submit">Tìm</button>
    </Form>
  )
}
```

## 3. Gọi từ event handler

```tsx
'use client'
import { useState, useTransition } from 'react'
import { likePost } from '@/app/actions/posts'

export function LikeButton({ postId, initial }: { postId: string; initial: number }) {
  const [likes, setLikes] = useState(initial)
  const [pending, startTransition] = useTransition()

  return (
    <button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const next = await likePost(postId)
          startTransition(() => setLikes(next))
        })
      }
    >
      {likes} thích
    </button>
  )
}
```

Client gửi các Server Action **tuần tự**, không song song. Đừng dùng chúng để đọc dữ liệu song song.

## 4. Validation và useActionState

```ts
// app/actions/signup.ts
'use server'

import { z } from 'zod'

const Schema = z.object({
  email: z.email({ error: 'Email không hợp lệ' }),
  password: z.string().min(12, { error: 'Tối thiểu 12 ký tự' }),
})

export type State = {
  errors?: { email?: string[]; password?: string[] }
  message?: string
}

export async function signup(_prev: State, formData: FormData): Promise<State> {
  const parsed = Schema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors }
  }
  // ... tạo tài khoản
  return { message: 'Đăng ký thành công' }
}
```

```tsx
// app/signup/form.tsx
'use client'
import { useActionState } from 'react'
import { signup, type State } from '@/app/actions/signup'

const initialState: State = {}

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signup, initialState)
  return (
    <form action={formAction}>
      <input name="email" type="email" />
      {state.errors?.email && <p role="alert">{state.errors.email[0]}</p>}
      <input name="password" type="password" />
      {state.errors?.password && <p role="alert">{state.errors.password[0]}</p>}
      <button disabled={pending}>{pending ? 'Đang gửi...' : 'Đăng ký'}</button>
      <p aria-live="polite">{state.message}</p>
    </form>
  )
}
```

(Zod 4 là thư viện ngoài. `useFormState` của bản cũ đã được thay bằng `useActionState`.)

## 5. Trạng thái đang gửi

`useFormStatus` đọc trạng thái của form cha, phải nằm trong component **con** của `<form>`:

```tsx
'use client'
import { useFormStatus } from 'react-dom'

export function SubmitButton() {
  const { pending } = useFormStatus()
  return <button disabled={pending}>{pending ? 'Đang lưu...' : 'Lưu'}</button>
}
```

## 6. Cập nhật lạc quan

```tsx
'use client'
import { useOptimistic } from 'react'
import { addTodo } from '@/app/actions/todos'

type Todo = { id: string; text: string }

export function Todos({ todos }: { todos: Todo[] }) {
  const [optimistic, addOptimistic] = useOptimistic(todos, (list, text: string) => [
    ...list,
    { id: `tmp-${list.length}`, text },
  ])

  async function action(formData: FormData) {
    const text = String(formData.get('text'))
    addOptimistic(text)
    await addTodo(text)
  }

  return (
    <>
      <ul>
        {optimistic.map((t) => (
          <li key={t.id}>{t.text}</li>
        ))}
      </ul>
      <form action={action}>
        <input name="text" />
        <button>Thêm</button>
      </form>
    </>
  )
}
```

Khi action xong và server gửi `todos` mới, giá trị lạc quan được thay bằng dữ liệu thật. Action thất bại thì quay về danh sách cũ.

## 7. Sau khi ghi

| Việc | API |
|---|---|
| Thấy ngay dữ liệu vừa ghi (dùng tag) | `updateTag(tag)` |
| Làm mới theo đường dẫn | `revalidatePath(path)` |
| Chỉ làm mới router | `refresh()` |
| Chuyển trang | `redirect(path)`, gọi **sau** revalidate |
| Đặt / xóa cookie | `(await cookies()).set(...)` / `.delete(...)`, trang được render lại |

Lỗi dự kiến (email trùng): trả về giá trị. Lỗi bất ngờ: `throw`, `error.tsx` gần nhất hiển thị. Ở production, message gốc không được gửi xuống client.

## 8. Bảo mật

> [!warning] Server Action là API công khai
> Ai cũng có thể gửi POST trực tiếp, không cần qua giao diện. Ẩn nút trên UI **không** phải phân quyền.

```ts
'use server'
import { z } from 'zod'
import { updateTag } from 'next/cache'
import { verifySession } from '@/lib/dal/session'

export async function deletePost(rawId: unknown) {
  const session = await verifySession() // 1. xác thực
  const id = z.uuid().parse(rawId) // 2. validate

  const result = await db.post.deleteMany({
    where: { id, authorId: session.userId }, // 3. phân quyền theo chủ sở hữu
  })
  if (result.count === 0) return { ok: false as const }

  updateTag('posts')
  return { ok: true as const } // 4. trả dữ liệu tối thiểu
}
```

Kiểu TypeScript của tham số **không được kiểm tra lúc chạy**: client gửi gì cũng được.

Next.js có sẵn một số lớp bảo vệ:

- Chỉ nhận `POST`, và so `Origin` với `Host` / `X-Forwarded-Host` để chống CSRF. Request không có `Origin` bỏ qua phép so này.
- Action ID được mã hóa, khó đoán, action không dùng bị loại khỏi bản build.
- Biến bị closure bắt được mã hóa trước khi gửi client. Vẫn không nên bắt secret vào closure.

Self-host nhiều instance: đặt cùng `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (base64 của 16, 24 hoặc 32 byte) lúc build, nếu không action mã hóa ở instance này không giải được ở instance khác.

Proxy có `matcher` loại trừ một đường dẫn thì cũng bỏ qua Server Action POST tới đường dẫn đó, thêm một lý do để kiểm tra quyền trong hàm. Cần thêm rate limit cho action nhạy cảm (đăng nhập, gửi email).

## 9. Cấu hình và giới hạn

```ts
// next.config.ts
const nextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb', // mặc định 1MB
      allowedOrigins: ['my-proxy.com'], // khi reverse proxy không chuyển x-forwarded-host đúng
    },
  },
}
```

Upload file lớn: dùng URL upload trực tiếp lên object storage thay vì đẩy qua action.

Server Action hay Route Handler?

| | Server Action | Route Handler |
|---|---|---|
| Người gọi | UI của chính app | Bất kỳ client, webhook, mobile |
| Method | POST | Mọi method |
| Tích hợp revalidate và render lại | Một round trip | Không |
| Dạng trả về | Giá trị serialize được | `Response` tùy ý |

## Câu hỏi phỏng vấn

> [!question]- Server Action có an toàn không vì không có URL lộ ra?
> Không. Nó là endpoint POST. Phải xác thực, phân quyền và validate trong hàm.

> [!question]- Lỗi validation nên trả về thế nào?
> Trả object lỗi và hiển thị qua `useActionState`, không `throw`, để giữ dữ liệu người dùng đã nhập và không kích hoạt error boundary.

## Tham khảo

- [Mutating data](https://nextjs.org/docs/app/getting-started/mutating-data)
- [Server Actions guide](https://nextjs.org/docs/app/guides/server-actions)
- [Data security](https://nextjs.org/docs/app/guides/data-security)
- [React: useActionState](https://react.dev/reference/react/useActionState)

---

- Trước đó: [Caching và revalidation](08-caching-and-revalidation.md)
- Tiếp theo: [Route Handlers và Proxy](10-route-handlers-and-proxy.md)
