---
title: "Next.js là gì: kiến trúc, lịch sử phiên bản và khi nào nên dùng"
status: done
---

# Next.js là gì: kiến trúc, lịch sử phiên bản và khi nào nên dùng

> [!summary] Tóm tắt 30 giây
> - Next.js là **fullstack framework cho React** do Vercel (trước đây tên ZEIT) phát triển: vừa render giao diện, vừa chạy code server (query database, nhận form, trả API).
> - Bộ tài liệu này viết cho **Next.js 16.5** (bản mới nhất trên npm: 16.5.3), React 19.3, chủ yếu dùng **App Router**.
> - Điểm khác lớn nhất so với React + Vite: **Server Components**, render HTML trên server, routing theo thư mục, caching và tối ưu ảnh/font có sẵn.
> - Next.js không bắt buộc cho mọi dự án. Trang quản trị nội bộ không cần SEO vẫn làm tốt bằng SPA thuần.

## Mục lục

- [1. Next.js làm gì](#1-nextjs-làm-gì)
- [2. Bối cảnh: MPA, SPA, rồi quay lại server](#2-bối-cảnh-mpa-spa-rồi-quay-lại-server)
- [3. Next.js giải quyết vấn đề gì](#3-nextjs-giải-quyết-vấn-đề-gì)
- [4. App Router và Pages Router](#4-app-router-và-pages-router)
- [5. Phiên bản và vòng đời hỗ trợ](#5-phiên-bản-và-vòng-đời-hỗ-trợ)
- [6. Khi nào nên và không nên dùng](#6-khi-nào-nên-và-không-nên-dùng)
- [7. Cần biết gì trước](#7-cần-biết-gì-trước)
- [8. Lộ trình đọc](#8-lộ-trình-đọc)

## 1. Next.js làm gì

Next.js đóng hai vai cùng lúc:

- **Vai client**: viết UI bằng React như bình thường, có state, event, hook.
- **Vai server**: nhận request, đọc database, đọc cookie, trả HTML hoặc JSON, giống một server Node.js (kiểu Express).

```mermaid
flowchart LR
    B["Trình duyệt"] -->|request| P["Proxy (tùy chọn)"]
    P --> S["Next.js server"]
    S --> SC["Server Components"]
    S --> RH["Route Handlers (API)"]
    S --> SA["Server Actions (mutation)"]
    SC --> D[("Database / API")]
    RH --> D
    SA --> D
    S -->|HTML + RSC payload + JS| B
```

Một trang đơn giản nhất:

```tsx
// app/products/page.tsx  (Server Component: chỉ chạy trên server)
import { db } from '@/lib/db'

export default async function ProductsPage() {
  const products = await db.product.findMany() // query thẳng, không cần viết API
  return (
    <ul>
      {products.map((p) => (
        <li key={p.id}>{p.name}</li>
      ))}
    </ul>
  )
}
```

(`@/lib/db` là module do bạn tự viết bằng ORM hoặc driver tùy chọn.)

Đoạn code query database này không bao giờ được gửi xuống trình duyệt.

## 2. Bối cảnh: MPA, SPA, rồi quay lại server

| Giai đoạn | Công nghệ tiêu biểu | Ưu điểm | Nhược điểm |
|---|---|---|---|
| **MPA** (Multi Page Application) | PHP, Ruby on Rails, Django, Express + template | Tải lần đầu nhanh, SEO tốt | Chuyển trang bị tải lại, "chớp" màn hình, khó làm tương tác phức tạp |
| **SPA** (Single Page Application) | React, Angular, Vue | Chuyển trang mượt, tương tác phong phú | Lần đầu phải tải và chạy nhiều JS, HTML ban đầu gần như rỗng, SEO khó hơn |
| **Server + client** (hybrid) | Next.js, Nuxt, React Router framework mode | HTML có nội dung ngay, vẫn chuyển trang mượt | Phải hiểu code nào chạy ở đâu, caching phức tạp hơn |

Vercel là công ty bán dịch vụ phía server (hosting, serverless function, storage) và là một trong những bên đẩy mạnh xu hướng quay lại render trên server. Next.js vừa giải quyết nhược điểm của SPA, vừa là sản phẩm dẫn người dùng tới nền tảng của họ. Biết điều này để đọc tài liệu cho tỉnh táo: Next.js **không bắt buộc deploy trên Vercel**, self-host bằng Node hoặc Docker chạy được đầy đủ tính năng (xem [Deploy](18-deployment.md)).

> [!note] Về "Edge Runtime nhanh hơn"
> Trước đây Vercel quảng bá chạy Next.js trên Edge Runtime để giảm độ trễ. Từ Next.js 16, hướng chính là Node.js runtime: `proxy.ts` chỉ chạy Node.js, và Cache Components không hỗ trợ `runtime = 'edge'`. Đừng chọn Edge cho dự án mới nếu không có lý do rõ ràng.

## 3. Next.js giải quyết vấn đề gì

### Render trên server, thân thiện với SEO

React thuần (SPA) trả về HTML gần như rỗng, nội dung chỉ xuất hiện sau khi JavaScript chạy. Googlebot có chạy được JavaScript, nhưng việc render bị xếp hàng chờ, còn nhiều bot khác (mạng xã hội khi tạo preview link) thì không chạy. Next.js render HTML sẵn trên server nên nội dung và thẻ meta có ngay. SEO tốt còn phụ thuộc nội dung và tốc độ, server rendering chỉ là điều kiện thuận lợi, không phải phép màu. Xem thêm [Performance và SEO](../performance-seo/01-browser-rendering-pipeline.md).

### Tính năng có sẵn

| Nhu cầu | React + Vite | Next.js |
|---|---|---|
| Routing | Tự chọn React Router, TanStack Router | Theo cấu trúc thư mục |
| Render trên server / tĩnh | Tự dựng | Có sẵn, chọn theo từng phần trang |
| Tối ưu ảnh, font, script | Tự cấu hình | `next/image`, `next/font`, `next/script` |
| API backend | Server riêng | Route Handlers, Server Actions |
| Caching dữ liệu và trang | Tự làm | Cache Components (`'use cache'`) |
| Chặn/redirect trước khi render | Tự làm ở web server | `proxy.ts` (tên cũ: middleware) |
| Metadata SEO | Thư viện ngoài | Metadata API |

### Thống nhất cách tổ chức code

Với React thuần, mỗi dự án một kiểu: router này hay router kia, thư mục chia theo nhiều cách. Next.js đặt quy ước sẵn (file `page.tsx`, `layout.tsx`, `error.tsx`...) nên người mới vào dự án đọc hiểu nhanh và dễ bảo trì hơn.

## 4. App Router và Pages Router

Next.js có hai router, chạy được song song trong một dự án trong thời gian migrate.

| | App Router (`app/`) | Pages Router (`pages/`) |
|---|---|---|
| Ra mắt ổn định | 13.4 (2023) | Từ đầu |
| Component mặc định | Server Component | Component chạy cả server và client |
| Lấy dữ liệu | `async` component, `'use cache'` | `getStaticProps`, `getServerSideProps`, `getInitialProps` |
| Layout lồng nhau | Có sẵn (`layout.tsx`) | Tự ghép trong `_app.tsx` |
| Mutation | Server Actions | API Routes |
| Tình trạng | **Nơi phát triển tính năng mới** | Vẫn được hỗ trợ, hợp cho dự án cũ |

Dự án mới: dùng App Router. Dự án cũ: xem [Migration](19-migration.md).

## 5. Phiên bản và vòng đời hỗ trợ

Thông tin tại thời điểm 22/12/2026:

| Phiên bản | Phát hành | Điểm chính |
|---|---|---|
| 13 | 2022 | App Router (ổn định ở 13.4) |
| 14 | 2023 | Server Actions ổn định, bỏ lệnh `next export` |
| 15 | 2024 | React 19, `params`/`cookies()` thành async, `fetch` không cache mặc định |
| **16** | 21/10/2025 | Cache Components, Turbopack mặc định, `proxy.ts` thay `middleware.ts` |
| 16.2 | 18/03/2026 | Adapter API ổn định, `AGENTS.md` |
| 16.3 | 03/08/2026 | Instant Navigations, `partialPrefetching`, `io()` |
| 16.4 | 06/10/2026 | Tính năng của React 19.3, `ensureStatic`, `navigation()` |
| **16.5** | 02/12/2026 | Turbopack build nhanh hơn, `'use cache: remote'` dùng lại giữa các lần deploy, `next build --analyze` |
| 17 | Dự kiến đầu 2027 | Bỏ webpack, chỉ còn Turbopack |

Hỗ trợ bản vá (theo [support policy](https://nextjs.org/support-policy)):

- **16.x**: Active LTS, được gia hạn tới cuối 2028.
- **15.x**: Maintenance LTS, chỉ vá bảo mật tới 31/01/2027.
- **14.x trở về trước**: hết hỗ trợ. Đang dùng thì nên lên kế hoạch nâng cấp.

> [!warning] Luôn dùng bản vá mới nhất
> Trong 2025 và 2026 đã có nhiều lỗ hổng nghiêm trọng, có cả lỗi thực thi mã từ xa. Xem [Bảo mật](17-security.md).

## 6. Khi nào nên và không nên dùng

| Tình huống | Gợi ý |
|---|---|
| Website công khai cần SEO: thương mại điện tử, blog, landing page, tin tức | Next.js phù hợp |
| Admin, dashboard nội bộ, không cần SEO | React + Vite là đủ. Chọn Next.js nếu dự kiến sẽ thêm trang công khai |
| Dự án nhỏ 1-5 người, cần ra nhanh, nghiệp vụ đơn giản | Next.js fullstack (UI + Server Actions + database) |
| Nghiệp vụ backend phức tạp: queue, cron, microservice, nhiều client dùng chung API | Next.js làm frontend (và BFF), backend riêng (NestJS, Spring, .NET, Go...) |
| Trang tĩnh hoàn toàn | Next.js static export, hoặc công cụ chuyên trang tĩnh (Astro) |
| App mobile | React Native, không phải Next.js |

Next.js dùng làm backend được, nhưng so với framework backend chuyên dụng thì thiếu nhiều thứ (dependency injection, queue, scheduler...) và gắn bạn vào hệ sinh thái Node.js. Nhiều sản phẩm lớn dùng Next.js cho phần web, nên quy mô không phải lý do loại trừ.

Một số câu hỏi thực tế:

- **Deploy ở đâu?** VPS hoặc container (tự quản, chi phí dễ đoán), hoặc nền tảng như Vercel, Netlify (tiện, gói miễn phí giới hạn, trả phí có thể đắt khi traffic lớn).
- **Học App Router hay Pages Router?** App Router. Chỉ học Pages Router khi phải bảo trì dự án cũ.

## 7. Cần biết gì trước

- HTML, CSS, JavaScript. Xem [HTML và CSS](../html-css/01-html-document-and-semantics.md), [JavaScript](../../02-languages/javascript/01-types-values.md).
- TypeScript cơ bản. Xem [TypeScript](../../02-languages/typescript/01-setup-tsconfig.md).
- React: component, props, state, hook. Xem [React](../react/01-what-is-react.md).
- Node.js cơ bản: package manager, chạy script, biến môi trường.

## 8. Lộ trình đọc

```mermaid
flowchart TD
    A["Cài đặt, routing, điều hướng (02-04)"] --> B["Server/Client, render, data (05-07)"]
    B --> C["Caching, Server Actions, Route Handlers (08-10)"]
    C --> D["Error, SEO, ảnh, style, config (11-15)"]
    D --> E["Auth, bảo mật, deploy, migration (16-19)"]
    E --> F["Phỏng vấn (20)"]
```

## Lỗi hiểu sai thường gặp

- ❌ "Next.js = SSR". ✅ Next.js render tĩnh, render theo request, render trên client, và trộn chúng trong cùng một trang.
- ❌ "Dùng Next.js thì tự động lên top Google". ✅ Server rendering giúp bot đọc được nội dung. Thứ hạng phụ thuộc nội dung, tốc độ, liên kết.
- ❌ "Phải deploy trên Vercel". ✅ `next start` hoặc Docker chạy đủ tính năng.

## Câu hỏi phỏng vấn

> [!question]- Next.js khác React ở điểm nào?
> React là thư viện UI. Next.js là framework dựng trên React, thêm routing theo file, render trên server và tĩnh, Server Components, Server Actions, Route Handlers, caching, tối ưu ảnh/font và quy trình build.

> [!question]- Vì sao SPA thuần kém cho SEO hơn?
> HTML ban đầu gần như rỗng, nội dung chỉ có sau khi tải và chạy JavaScript. Bot không chạy JS sẽ không thấy gì. Bot chạy JS thì phải render thêm một bước, chậm và kém ổn định hơn.

## Tham khảo

- [Next.js Docs](https://nextjs.org/docs)
- [Next.js Support Policy](https://nextjs.org/support-policy)
- [Next.js 16](https://nextjs.org/blog/next-16) và [Next.js 16.5](https://nextjs.org/blog/next-16-5)
- [Thông báo ngừng hỗ trợ webpack](https://nextjs.org/blog/deprecating-webpack-support-as-nextjs-moves-to-turbopack)

---

- Tiếp theo: [Cài đặt và cấu trúc dự án](02-setup-and-project-structure.md)
