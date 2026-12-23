---
title: "Migration: từ Pages Router và từ Next.js 14, 15"
status: done
---

# Migration: từ Pages Router và từ Next.js 14, 15

> [!summary] Tóm tắt 30 giây
> - Nâng cấp phiên bản **trước**, chuyển router **sau**. `pages/` và `app/` chạy song song được.
> - 15: `params`, `searchParams`, `cookies()`, `headers()` thành async, `fetch` không cache mặc định.
> - 16: bỏ truy cập đồng bộ, Turbopack mặc định, `proxy.ts`, Node 20.9+.
> - `getStaticProps` / `getServerSideProps` không có trong App Router, thay bằng `async` component và cache.

## Mục lục

- [1. Trình tự nên làm](#1-trình-tự-nên-làm)
- [2. Lên Next.js 15](#2-lên-nextjs-15)
- [3. Lên Next.js 16](#3-lên-nextjs-16)
- [4. Pages Router: các API cũ](#4-pages-router-các-api-cũ)
- [5. Chuyển sang App Router](#5-chuyển-sang-app-router)
- [6. Bật Cache Components](#6-bật-cache-components)

## 1. Trình tự nên làm

```mermaid
flowchart LR
    A["Vá bảo mật bản đang dùng"] --> B["Nâng major từng bước"]
    B --> C["Chạy codemod, test"]
    C --> D["Chuyển route sang app/ dần"]
    D --> E["Bật Cache Components"]
```

```bash
npx @next/codemod@canary upgrade latest
```

Codemod không sửa được mọi trường hợp: đọc kỹ chỗ nó đánh dấu và chạy test.

## 2. Lên Next.js 15

| Thay đổi | Cần làm |
|---|---|
| React 19 | Cập nhật `react`, `react-dom`, type |
| `cookies()`, `headers()`, `draftMode()`, `params`, `searchParams` thành async | `await`, hoặc `use()` ở client. Codemod `next-async-request-api` |
| `fetch` không cache mặc định | Khai báo cache rõ nơi cần |
| `GET` Route Handler không cache mặc định | `dynamic = 'force-static'` nếu cần |
| Client router cache: trang có `staleTime` 0 | Chỉnh `experimental.staleTimes` nếu cần |
| `useFormState` | `useActionState` |
| `NextRequest.geo` và `ip` bị gỡ | Lấy từ header của nền tảng |
| `@next/font` | `next/font` |

```tsx
// Next 14
export default function Page({ params }: { params: { id: string } }) {
  return <p>{params.id}</p>
}

// Next 15+
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <p>{id}</p>
}
```

Từ 13 lên 14: Node 18.17+, `next export` bị thay bằng `output: 'export'`, `ImageResponse` chuyển sang `next/og`.

## 3. Lên Next.js 16

| Thay đổi | Cần làm |
|---|---|
| Node **20.9+**, TypeScript 5.1+ | Cập nhật CI, Docker |
| Truy cập đồng bộ `params`, `cookies()`... bị bỏ hẳn | Sửa hết `await` |
| Turbopack mặc định | Chuyển `webpack` config, hoặc `--webpack` |
| `middleware.ts` thành `proxy.ts` | Codemod `middleware-to-proxy` |
| `next lint` bị gỡ, `build` không lint | Dùng ESLint CLI (flat config) |
| Parallel route cần `default.tsx` | Thêm vào mọi slot |
| `next/image`: `qualities` `[75]`, `priority` deprecated... | Xem [Ảnh](13-images-and-fonts.md#7-thay-đổi-ở-nextjs-16) |
| `revalidateTag` cần tham số thứ hai | `revalidateTag(tag, 'max')` hoặc `updateTag` |
| `experimental.ppr`, `experimental_ppr`, `dynamicIO`, `useCache` bị gỡ | Dùng `cacheComponents` |
| `serverRuntimeConfig`, `publicRuntimeConfig`, AMP bị gỡ | Biến môi trường |
| Ảnh `opengraph-image`, `icon`, `sitemap` | `params`, `id` là Promise |

## 4. Pages Router: các API cũ

> [!note] Kiến thức cho dự án cũ
> Phần này mô tả API của `pages/`. Chúng vẫn được hỗ trợ nhưng **không dùng cho code mới** và không tồn tại trong `app/`.

```tsx
// pages/products/[id].tsx
import type { GetStaticPaths, GetStaticProps } from 'next'

type Props = { name: string }

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: [{ params: { id: '1' } }],
  fallback: 'blocking', // id khác: render khi có request rồi cache
})

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const res = await fetch(`https://api.example.com/products/${params?.id}`)
  if (res.status === 404) return { notFound: true }
  const product = await res.json()
  return { props: { name: product.name }, revalidate: 60 } // ISR
}

export default function Product({ name }: Props) {
  return <h1>{name}</h1>
}
```

```tsx
// pages/account.tsx: SSR
import type { GetServerSideProps } from 'next'

export const getServerSideProps: GetServerSideProps = async ({ req }) => {
  if (!req.cookies.session) {
    return { redirect: { destination: '/login', permanent: false } }
  }
  return { props: {} }
}
```

| API | Chạy ở đâu, khi nào | Ghi chú |
|---|---|---|
| `getStaticProps` | Server, lúc build (và khi ISR) | SSG. Code không vào bundle client |
| `getStaticPaths` | Server, lúc build | Liệt kê param cho dynamic route, `fallback` |
| `getServerSideProps` | Server, **mỗi request** | SSR, có `req`, `res` |
| `getInitialProps` | Server ở lần tải đầu, **trình duyệt** khi điều hướng client | Cũ nhất. Code có thể vào bundle client, tắt tối ưu tĩnh tự động nếu đặt ở `_app` |

Các file đặc biệt: `_app.tsx` (bọc mọi trang), `_document.tsx` (khung HTML), `pages/api/*` (API Routes), `_error.tsx`, `404.tsx`. Router: `useRouter` từ `next/router`, đọc `router.query`.

## 5. Chuyển sang App Router

| Pages Router | App Router |
|---|---|
| `pages/about.tsx` | `app/about/page.tsx` |
| `_app.tsx`, `_document.tsx` | `app/layout.tsx` |
| `next/head` | `metadata` / `generateMetadata` |
| `getStaticProps` | Component `async` + `'use cache'` (hoặc `cache: 'force-cache'` ở mô hình cũ) |
| `getServerSideProps` | Component `async` không cache, đọc `cookies()`, `headers()` |
| `getStaticPaths` | `generateStaticParams` |
| `revalidate: 60` | `cacheLife` (hoặc `next.revalidate`) |
| `fallback: false` | `dynamicParams = false` (chỉ mô hình cũ) |
| `notFound: true` | `notFound()` |
| `pages/api/x.ts` | `app/api/x/route.ts` |
| `next/router` | `next/navigation` (`useRouter`, `usePathname`, `useSearchParams`, `useParams`) |
| `router.query` | `params` và `searchParams` |
| `_error.tsx`, `404.tsx` | `error.tsx`, `not-found.tsx` |

Chiến lược:

1. Tạo `app/layout.tsx`, chuyển nội dung `_app` / `_document` (Provider đưa vào một Client Component).
2. Chuyển từng route. Một URL không được tồn tại ở cả `pages/` và `app/`.
3. Component dùng state/effect thêm `'use client'`.
4. Điều hướng giữa trang `pages` và trang `app` là full load, hãy chuyển theo cụm trang liên quan.

Chuyển từ CRA hoặc Vite: xem [hướng dẫn migrate](https://nextjs.org/docs/app/guides/migrating).

## 6. Bật Cache Components

```ts
const nextConfig = { cacheComponents: true, partialPrefetching: true }
```

Sau khi bật:

| Cũ | Mới |
|---|---|
| `export const dynamic = 'force-dynamic'` | Xóa |
| `force-static`, `revalidate` | `'use cache'` + `cacheLife` |
| `fetchCache`, `dynamicParams`, `runtime` | Xóa (không hỗ trợ) |
| `unstable_cache` | `'use cache'` |

Build sẽ liệt kê chỗ truy cập dữ liệu chặn. Muốn chuyển dần, đặt `export const instant = false` ở route chưa sửa, hoặc dùng codemod `cache-components-instant-false`. Route dùng `runtime = 'edge'` phải chuyển sang Node.

## Câu hỏi phỏng vấn

> [!question]- Nâng 14 lên 16 cần chú ý gì?
> Async request APIs, caching không còn mặc định, Turbopack, `proxy.ts`, Node 20.9, thay đổi `next/image` và `revalidateTag`.

> [!question]- Dùng cả hai router cùng lúc được không?
> Được. Điều hướng qua lại giữa hai bên là tải lại trang, nên chuyển theo cụm.

## Tham khảo

- [App Router migration](https://nextjs.org/docs/app/guides/migrating/app-router-migration)
- [Upgrade 15](https://nextjs.org/docs/app/guides/upgrading/version-15), [Upgrade 16](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [Codemods](https://nextjs.org/docs/app/guides/upgrading/codemods)
- [Pages Router docs](https://nextjs.org/docs/pages)

---

- Trước đó: [Deploy](18-deployment.md)
- Tiếp theo: [Câu hỏi phỏng vấn](20-interview-questions.md)
