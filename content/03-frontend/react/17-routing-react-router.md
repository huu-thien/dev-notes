---
title: "Routing với React Router v8"
status: done
---

# Routing với React Router v8

> [!summary] Tóm tắt 30 giây
> - Phiên bản áp dụng: **react-router 8.5** (v8.0 ra 06/2026). Yêu cầu React 19.2.7+, Node 22.22+, Vite 7+ (framework mode), chỉ ESM.
> - `react-router-dom` **đã bị bỏ**: import từ `react-router` và `react-router/dom`.
> - Ba mode: **Declarative**, **Data** (loader/action), **Framework** (thêm Vite plugin, SSR/SSG).
> - Route lồng nhau render con tại `<Outlet />`.

## Mục lục

- [1. Ba mode](#1-ba-mode)
- [2. Declarative mode](#2-declarative-mode)
- [3. Nested, index, dynamic, splat](#3-nested-index-dynamic-splat)
- [4. Link và NavLink](#4-link-và-navlink)
- [5. Điều hướng bằng code](#5-điều-hướng-bằng-code)
- [6. Query string](#6-query-string)
- [7. Data mode](#7-data-mode)
- [8. Form, fetcher, lỗi](#8-form-fetcher-lỗi)
- [9. Middleware và bảo vệ route](#9-middleware-và-bảo-vệ-route)
- [10. Framework mode](#10-framework-mode)
- [11. Nâng cấp từ v6 và v7](#11-nâng-cấp-từ-v6-và-v7)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)

## 1. Ba mode

| | Declarative | Data | Framework |
|---|---|---|---|
| Khai báo route | JSX `<Routes>` | object, ngoài React | `routes.ts` |
| Loader, action, pending | ❌ | ✅ | ✅ |
| Type an toàn theo route, code splitting tự động, SSR/SSG | ❌ | ❌ | ✅ |
| Hợp với | SPA đơn giản, đã có lớp data | SPA cần data API | App mới full-stack |

```bash
npm install react-router
```

## 2. Declarative mode

```tsx
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router';

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <nav>
      <Link to="/">Trang chủ</Link> <Link to="/about">Giới thiệu</Link>
    </nav>
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/about" element={<About />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </BrowserRouter>,
);
```

Một app có **một** router bọc ngoài cùng. `<Routes>` đặt ở nơi nội dung thay đổi theo URL. Cũng có thể khai báo bằng object với `useRoutes`:

```tsx
function App() {
  return useRoutes([
    { path: '/', element: <Dashboard />, children: [{ path: 'messages', element: <Messages /> }] },
    { path: 'team', element: <Team /> },
  ]);
}
```

## 3. Nested, index, dynamic, splat

```tsx
<Routes>
  <Route element={<MainLayout />}>              {/* layout route: không có path */}
    <Route index element={<Dashboard />} />
    <Route path="staff" element={<Staff />}>
      <Route index element={<StaffList />} />    {/* /staff */}
      <Route path="add" element={<AddStaff />} /> {/* /staff/add */}
      <Route path=":id" element={<StaffItem />} /> {/* /staff/42 */}
    </Route>
    <Route path="*" element={<NotFound />} />
  </Route>
</Routes>
```

```tsx
import { Outlet, useParams } from 'react-router';

function Staff() {
  return (
    <section>
      <h1>Nhân viên</h1>
      <Outlet />          {/* route con render ở đây */}
    </section>
  );
}

function StaffItem() {
  const { id } = useParams();
  return <p>Nhân viên #{id}</p>;
}
```

| Path | Khớp |
|---|---|
| `index` | Đúng URL của cha |
| `:id` | Một đoạn động |
| `:lang?/about` | Đoạn tuỳ chọn |
| `files/*` | Phần còn lại, đọc bằng `params['*']` |

Router xếp hạng theo độ cụ thể, `add` thắng `:id`, không phụ thuộc thứ tự viết. Tách route con sang component khác thì cha phải khai `path="staff/*"` rồi component đó có `<Routes>` riêng.

## 4. Link và NavLink

```tsx
<NavLink
  to="/staff/add"
  end
  className={({ isActive, isPending }) =>
    isActive ? 'border-b-2 border-blue-600' : isPending ? 'opacity-50' : ''
  }
>
  Thêm
</NavLink>
```

- `<Link>` đổi URL không tải lại trang (khác `<a href>`).
- `<NavLink>` biết mình đang active (tự đặt `aria-current="page"`). `end` để `/staff` không active khi ở `/staff/add`.
- `replace`: thay entry hiện tại trong history thay vì thêm mới.
- `state`: dữ liệu kèm theo lần điều hướng.
- `viewTransition` và `isTransitioning` bị deprecate từ 8.5: dùng `<ViewTransition>` của React 19.3.

## 5. Điều hướng bằng code

```tsx
import { Navigate, useNavigate, useLocation } from 'react-router';

function NotFound() {
  const navigate = useNavigate();
  useEffect(() => {
    const t = setTimeout(() => navigate('/', { replace: true, state: { from: 'not-found' } }), 2000);
    return () => clearTimeout(t);
  }, [navigate]);
  return <p>Không tìm thấy, đang về trang chủ…</p>;
}

function Dashboard() {
  const location = useLocation();   // pathname, search, hash, state, key
  return <p>{location.state?.from === 'not-found' && 'Bạn vừa được chuyển về đây'}</p>;
}
```

- `navigate(-1)` quay lại.
- `<Navigate to="/login" replace />` chuyển hướng khi render (declarative).
- `location.state` mất khi mở link trực tiếp hay tab mới; không dùng cho dữ liệu bắt buộc, và không đặt object thô vào JSX.

## 6. Query string

```tsx
import { useSearchParams } from 'react-router';

function Products() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Number(params.get('page') ?? '1');
  const all = Object.fromEntries(params);

  return (
    <input
      value={q}
      onChange={(e) =>
        setParams(
          (prev) => {
            prev.set('q', e.target.value);
            prev.delete('page');
            return prev;
          },
          { replace: true },
        )
      }
    />
  );
}
```

`URLSearchParams` là API chuẩn của JavaScript, đủ cho đa số trường hợp; cần mảng/lồng nhau thì dùng thư viện như `query-string`. Filter, phân trang, tab nên nằm trên URL để chia sẻ và bấm back được.

## 7. Data mode

Route nằm ngoài React nên router tải dữ liệu **song song với điều hướng**, trước khi render.

```tsx
import { createBrowserRouter, useLoaderData, data, type LoaderFunctionArgs } from 'react-router';
import { RouterProvider } from 'react-router/dom';

async function staffLoader({ params, request }: LoaderFunctionArgs) {
  const res = await fetch(`/api/staff/${params.id}`, { signal: request.signal });
  if (!res.ok) throw data('Không tìm thấy', { status: res.status });
  return { staff: await res.json() };
}

function StaffItem() {
  const { staff } = useLoaderData<typeof staffLoader>();
  return <h1>{staff.name}</h1>;
}

const router = createBrowserRouter([
  {
    path: '/',
    Component: Root,
    ErrorBoundary: RootError,
    HydrateFallback: Spinner,
    children: [
      { index: true, Component: Home },
      { path: 'staff/:id', loader: staffLoader, Component: StaffItem },
      { path: 'reports', lazy: async () => ({ Component: (await import('./Reports')).default }) },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
```

| Thuộc tính route | Vai trò |
|---|---|
| `Component` | UI |
| `loader` | Đọc dữ liệu |
| `action` | Ghi dữ liệu; xong thì loader trên trang được revalidate |
| `middleware` | Chạy trước/sau, ví dụ auth |
| `shouldRevalidate` | Tự quyết có tải lại không |
| `lazy` | Chia code |
| `ErrorBoundary` | UI khi loader/action/render ném lỗi |
| `HydrateFallback` | UI lúc tải lần đầu |
| `handle` | Metadata, đọc bằng `useMatches` (breadcrumb) |

`useNavigation().state` là `idle` / `loading` / `submitting` cho thanh tiến trình.

## 8. Form, fetcher, lỗi

```tsx
import { Form, useActionData, useFetcher, useRouteError, isRouteErrorResponse, redirect } from 'react-router';

async function createTodo({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const title = String(formData.get('title')).trim();
  if (!title) return { error: 'Thiếu tiêu đề' };
  await api.createTodo(title);
  return redirect('/todos');
}

function NewTodo() {
  const result = useActionData<typeof createTodo>();
  return (
    <Form method="post">
      <input name="title" />
      <button>Thêm</button>
      {result?.error}
    </Form>
  );
}

function LikeButton({ id }: { id: string }) {
  const fetcher = useFetcher();          // gọi action mà không điều hướng
  const liked = fetcher.formData ? fetcher.formData.get('liked') === '1' : false;  // optimistic
  return (
    <fetcher.Form method="post" action={`/posts/${id}/like`}>
      <button name="liked" value={liked ? '0' : '1'}>{liked ? 'Bỏ thích' : 'Thích'}</button>
    </fetcher.Form>
  );
}

function RootError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error)) return <p>{error.status}: {error.data}</p>;
  return <p>Lỗi không mong đợi</p>;
}
```

## 9. Middleware và bảo vệ route

Từ v8 middleware **luôn bật**.

```ts
import { createContext, redirect, type MiddlewareFunction } from 'react-router';

export const userContext = createContext<User | null>(null);

export const authMiddleware: MiddlewareFunction = async ({ context }) => {
  const user = await getUser();
  if (!user) throw redirect('/login');
  context.set(userContext, user);
};

// { path: 'admin', middleware: [authMiddleware], loader: adminLoader, ... }
export async function adminLoader({ context }: LoaderFunctionArgs) {
  return { user: context.get(userContext) };
}
```

`next()` cho chạy code sau loader; gọi tối đa một lần, không gọi thì router tự gọi.

Bảo vệ route ở client chỉ là **UX**; server phải tự kiểm tra quyền cho mọi API.

## 10. Framework mode

```ts
// app/routes.ts
import { type RouteConfig, index, route } from '@react-router/dev/routes';

export default [
  index('./home.tsx'),
  route('products/:pid', './product.tsx'),
] satisfies RouteConfig;
```

```tsx
// app/product.tsx
import type { Route } from './+types/product';

export async function loader({ params }: Route.LoaderArgs) {
  return { product: await getProduct(params.pid) };
}

export default function Product({ loaderData }: Route.ComponentProps) {
  return <h1>{loaderData.product.name}</h1>;
}
```

Hỗ trợ SPA, SSR, prerender tĩnh; có `clientLoader`/`clientAction`. Phần hỗ trợ RSC còn mang tiền tố `unstable_`.

## 11. Nâng cấp từ v6 và v7

| Cũ | v8 |
|---|---|
| `import ... from 'react-router-dom'` | `'react-router'`; `RouterProvider` từ `'react-router/dom'` |
| v5 `<Switch>`, `useHistory`, `withRouter` | `<Routes>`, `useNavigate`, hooks |
| v6 `json()`, `defer()` | Trả object thường (hoặc `data()`), trả promise trực tiếp |
| `future.v8_*` flags | Xoá, đã là mặc định |
| `meta` nhận `data` | `loaderData` |
| Node 20, React 18 | Node 22.22+, React 19.2.7+ |

Cách làm an toàn: lên v7 mới nhất, bật lần lượt các future flag `v8_*`, rồi mới lên v8. Dự án còn v6/v7 vẫn thấy `react-router-dom` (bản 7.x).

## 12. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Route cha quên `<Outlet />` | Con không hiện |
| `<a href>` cho link nội bộ | `<Link to>` |
| Refresh `/staff` bị 404 | Cấu hình server trả `index.html` |
| Path con tuyệt đối không khớp tiền tố cha | Dùng path tương đối |
| Fetch trong effect dù đã có data router | `loader` |
| Redirect tới URL lấy từ query mà không kiểm tra | Chỉ cho đường dẫn nội bộ (open redirect) |

## Câu hỏi phỏng vấn

> [!question]- Client-side routing hoạt động ra sao?
> Chặn click link, gọi History API để đổi URL, nghe `popstate`, render component khớp URL.

> [!question]- Loader tốt hơn fetch trong useEffect chỗ nào?
> Tải song song trước khi render (không waterfall), có pending, huỷ tự động, lỗi về boundary, revalidate sau action.

## Tham khảo

- [React Router: modes](https://reactrouter.com/start/modes)
- [Route object](https://reactrouter.com/start/data/route-object)
- [Middleware](https://reactrouter.com/how-to/middleware)
- [Upgrading from v7](https://reactrouter.com/upgrading/v7)
- [Changelog](https://reactrouter.com/changelog)

---

- Bài trước: [TypeScript với React](16-typescript-with-react.md)
- Bài sau: [Styling](18-styling.md)
