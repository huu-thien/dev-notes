---
title: "Câu hỏi phỏng vấn Next.js"
status: done
---

# Câu hỏi phỏng vấn Next.js

> [!summary] Tóm tắt 30 giây
> - Trả lời theo mẫu: **khái niệm, cơ chế, đánh đổi, khi nào dùng**.
> - Phải nắm: render (SSG/SSR/ISR/PPR), Server/Client Components, caching, Server Actions, bảo mật.
> - Câu về `getStaticProps` vẫn được hỏi ở dự án cũ: trả lời rồi nói tương đương trong App Router.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Rendering](#2-rendering)
- [3. Pages Router](#3-pages-router)
- [4. Server và Client Components](#4-server-và-client-components)
- [5. Data và caching](#5-data-và-caching)
- [6. Server Actions, API, Proxy](#6-server-actions-api-proxy)
- [7. Tối ưu hiệu năng](#7-tối-ưu-hiệu-năng)
- [8. Bảo mật và vận hành](#8-bảo-mật-và-vận-hành)
- [9. Tình huống](#9-tình-huống)

## 1. Nền tảng

> [!question]- Vì sao dùng Next.js thay vì React thuần?
> - **Routing** theo thư mục, không cần tự cấu hình router.
> - **SEO và tải đầu**: render trên server hoặc lúc build, HTML có nội dung ngay.
> - **Hiệu năng**: tối ưu ảnh, font, chia code tự động theo route, Server Components giảm JS.
> - **Fullstack**: Route Handlers, Server Actions truy cập database, không cần server riêng cho việc đơn giản.
>
> Đánh đổi: phức tạp hơn (server/client, cache), cần server nếu dùng tính năng động. App nội bộ không cần SEO thì React + Vite có thể đủ.

> [!question]- App Router khác Pages Router?
> App Router dựa trên Server Components, layout lồng nhau, streaming, Server Actions. Pages Router dùng các hàm lấy dữ liệu cấp trang (`getServerSideProps`...). Xem [Migration](19-migration.md).

## 2. Rendering

> [!question]- SSG và SSR khác nhau thế nào?
>
> | | SSG | SSR |
> |---|---|---|
> | Tạo HTML | Lúc build | Mỗi request |
> | Tốc độ | Rất nhanh, cache CDN | Phụ thuộc thời gian lấy dữ liệu |
> | Dữ liệu | Cũ tới khi build lại (hoặc revalidate) | Luôn mới |
> | Tải server | Gần như không | Theo traffic |
> | Hợp | Blog, tài liệu, marketing | Trang cá nhân hóa, dữ liệu thời gian thực |
>
> Cả hai đều tốt cho SEO. ISR nằm giữa: tĩnh nhưng tạo lại ở nền.

> [!question]- PPR là gì?
> Một route có khung tĩnh được prerender và các vùng động stream vào lúc request, trong cùng một response, chia bằng `<Suspense>`. Bật bằng `cacheComponents`.

> [!question]- CSR khác dynamic rendering?
> CSR render ở trình duyệt. Dynamic rendering render trên server tại lúc request.

> [!question]- Hydration là gì, mismatch do đâu?
> React gắn event và state vào HTML có sẵn. Mismatch do server và client ra kết quả khác nhau: thời gian, random, locale, `window`, HTML sai cấu trúc.

## 3. Pages Router

> [!question]- `getServerSideProps`, `getInitialProps` và `getStaticProps` khác nhau?
> - `getStaticProps`: chạy lúc build (và khi ISR), tạo trang tĩnh, code không xuống client. Kèm `getStaticPaths` cho route động.
> - `getServerSideProps`: chạy trên server **mỗi request**, luôn mới, TTFB cao hơn.
> - `getInitialProps`: cũ nhất, chạy trên server ở lần tải đầu và **trên trình duyệt** khi điều hướng client. Code có thể vào bundle client, tắt static optimization. Không nên dùng mới.
>
> Trong App Router: `getStaticProps` tương đương component async có `'use cache'`, `getServerSideProps` tương đương component async không cache, `getStaticPaths` là `generateStaticParams`.

## 4. Server và Client Components

> [!question]- Server Component có ưu điểm gì?
> Không thêm JavaScript, truy cập dữ liệu và secret trực tiếp, cache được, giảm waterfall, stream được.

> [!question]- `'use client'` và `'use server'` nghĩa là gì?
> `'use client'` đánh dấu ranh giới module client. `'use server'` đánh dấu Server Function (không phải "Server Component").

> [!question]- Server Component đặt trong Client Component được không?
> Không import trực tiếp được, truyền qua `children` hoặc props thì được.

## 5. Data và caching

> [!question]- Cách tránh waterfall?
> `Promise.all` cho request độc lập, preload, tách component và Suspense.

> [!question]- Next.js 16 cache thế nào?
> Mặc định động. `'use cache'` để cache, `cacheLife` đặt thời gian, `cacheTag` kết hợp `updateTag`/`revalidateTag`. Khác bản 14 cache `fetch` mặc định.

> [!question]- `updateTag`, `revalidateTag`, `revalidatePath`, `router.refresh()`?
> `updateTag`: hết hạn ngay, chỉ Server Action. `revalidateTag(tag, 'max')`: stale-while-revalidate. `revalidatePath`: theo đường dẫn. `router.refresh()`: xin lại Server Components, không xóa cache server.

> [!question]- Vì sao không đọc cookie trong `'use cache'`?
> Kết quả được chia sẻ theo cache key. Dữ liệu từ request không nằm trong key sẽ lộ chéo người dùng. Đọc ngoài rồi truyền làm tham số.

## 6. Server Actions, API, Proxy

> [!question]- Server Action so với API Route?
> Action gọi trực tiếp từ UI, hỗ trợ form không JS, tích hợp revalidate trong một round trip. Route Handler cho client bên ngoài và webhook. Cả hai đều là endpoint công khai, phải kiểm tra quyền.

> [!question]- Proxy (middleware) dùng để làm gì, không nên làm gì?
> Redirect, rewrite, header, lọc sớm. Không query DB nặng, không coi là lớp phân quyền duy nhất.

## 7. Tối ưu hiệu năng

> [!question]- Cách tối ưu hiệu năng trong Next.js và React?
> **Tải ít JS:**
> - Giữ Server Components, đẩy `'use client'` xuống thấp.
> - Lazy load component nặng bằng `next/dynamic` hoặc `React.lazy`:
>
> ```tsx
> 'use client'
> import dynamic from 'next/dynamic'
>
> const Chart = dynamic(() => import('./chart'), {
>   ssr: false, // chỉ dùng được trong Client Component
>   loading: () => <p>Đang tải biểu đồ...</p>,
> })
> ```
>
> **Ảnh và font:** `next/image` (đúng `sizes`, eager cho LCP), `next/font`.
>
> **Server:** cache bằng `'use cache'`, Suspense, chạy song song.
>
> **Render phía client:** `memo`, `useMemo`, `useCallback` khi **đo thấy** cần. React Compiler (`reactCompiler: true`) tự làm phần lớn việc này.
>
> **Đo:** React DevTools Profiler, Lighthouse, Core Web Vitals, `next build --analyze`.

> [!question]- `useMemo` và `memo` khác nhau?
> `memo` bỏ qua render lại component khi props không đổi. `useMemo` nhớ kết quả tính toán. `useCallback` nhớ hàm. Dùng bừa làm code rối mà không nhanh hơn.

## 8. Bảo mật và vận hành

> [!question]- Lưu token ở đâu?
> Cookie `HttpOnly`, `Secure`, `SameSite`. Không để JavaScript đọc. Xem [Authentication](16-authentication.md).

> [!question]- Lỗ hổng Next.js đáng nhớ?
> Bypass middleware (CVE-2025-29927), RCE React Server Components (CVE-2025-55182 / CVE-2025-66478). Bài học: vá nhanh, phân quyền ở tầng dữ liệu.

> [!question]- Self-host nhiều instance cần gì?
> Cache dùng chung, cùng khóa mã hóa Server Action, `deploymentId`.

> [!question]- Authentication khác Authorization thế nào?
> Authentication xác minh **bạn là ai** (đăng nhập). Authorization quyết định **bạn được làm gì** (quyền với tài nguyên, chức năng) và phải kiểm tra ở server, tại nơi truy cập dữ liệu.

> [!question]- Mô tả luồng đăng nhập và truy cập route được bảo vệ với JWT.
> 1. Client gửi email và mật khẩu, server xác thực rồi ký một JWT chứa claim tối thiểu (`sub`, `role`, `exp`).
> 2. Server gửi token về, nên đặt trong cookie `HttpOnly`, `Secure`, `SameSite`.
> 3. Mỗi request mang token (cookie hoặc header `Authorization: Bearer`), server kiểm tra chữ ký, thuật toán, `exp` và quyền.
> 4. Không hợp lệ trả 401, không đủ quyền trả 403. Access token hết hạn thì dùng refresh token để lấy token mới, hoặc đăng nhập lại.
>
> JWT gồm ba phần header, payload, signature. Payload chỉ được ký, không mã hóa.

> [!question]- Lợi ích và hạn chế của JWT?
> **Lợi ích:** server không cần lưu session, dễ scale ngang, chữ ký chống sửa nội dung.
>
> **Hạn chế:** khó thu hồi trước khi hết hạn (cần hạn ngắn, refresh token hoặc denylist, mà denylist lại là state). Token lớn hơn session id. Claim có thể cũ so với database. Lưu trong `localStorage` thì XSS đọc được. Triển khai sai (không kiểm tra chữ ký, `exp`, thuật toán, secret yếu) tạo lỗ hổng.

## 9. Tình huống

> [!question]- Trang sản phẩm: mô tả ít đổi, giá đổi thường xuyên, giỏ hàng theo người dùng. Render thế nào?
> Khung và mô tả dùng `'use cache'` + `cacheLife('days')` + `cacheTag`. Giá để `cacheLife` ngắn hoặc không cache trong `<Suspense>`. Giỏ hàng đọc cookie trong `<Suspense>`. Admin sửa sản phẩm thì `updateTag`.

> [!question]- Trang tải chậm, bạn điều tra thế nào?
> Đo trước (Web Vitals, Network, log server). Xác định chậm ở TTFB (query, waterfall, thiếu cache), LCP (ảnh, Suspense che phần tử LCP) hay INP (JS client nhiều). Sửa đúng chỗ rồi đo lại.

> [!question]- Người dùng thấy dữ liệu của người khác sau khi bật cache?
> Tìm hàm `'use cache'` phụ thuộc người dùng mà không có danh tính trong tham số, hoặc response riêng tư bị CDN cache. Tắt cache trước, rồi sửa key và header.

## Tham khảo

- [Next.js Docs](https://nextjs.org/docs)
- [React Docs](https://react.dev)

---

- Trước đó: [Migration](19-migration.md)
