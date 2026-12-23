---
title: "Deploy: Node server, Docker, static export và self-host"
status: done
---

# Deploy: Node server, Docker, static export và self-host

> [!summary] Tóm tắt 30 giây
> - `next build` rồi `next start` trên Node server, hoặc Docker với `output: 'standalone'`: đủ mọi tính năng.
> - `output: 'export'` tạo site tĩnh, **mất** tính năng cần server.
> - Chạy nhiều instance: dùng chung cache, khóa mã hóa Server Action và `deploymentId`.
> - Reverse proxy phải tắt buffering để streaming hoạt động.

## Mục lục

- [1. Các lựa chọn](#1-các-lựa-chọn)
- [2. Node server và reverse proxy](#2-node-server-và-reverse-proxy)
- [3. Docker với standalone](#3-docker-với-standalone)
- [4. Static export](#4-static-export)
- [5. Nhiều instance](#5-nhiều-instance)
- [6. Nền tảng quản lý và adapter](#6-nền-tảng-quản-lý-và-adapter)
- [7. CI](#7-ci)

## 1. Các lựa chọn

| Cách | Tính năng | Vận hành | Chi phí |
|---|---|---|---|
| Node server trên VPS | Đầy đủ | Tự lo TLS, process manager, scale | Dễ đoán |
| Docker / Kubernetes | Đầy đủ | Tự lo, scale dễ | Dễ đoán |
| Static export | Hạn chế | Host file tĩnh bất kỳ | Rất rẻ |
| Vercel, Netlify... | Tùy nền tảng | Tự động | Miễn phí giới hạn, trả phí theo dùng |

## 2. Node server và reverse proxy

```bash
pnpm install --frozen-lockfile
pnpm build
PORT=3000 pnpm start
```

Đặt nginx hoặc load balancer phía trước để lo TLS, giới hạn request, chống request quá lớn, thay vì mở thẳng Node ra internet.

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Để streaming chạy, tắt buffering bằng header từ app:

```ts
// next.config.ts
async headers() {
  return [{ source: '/:path*{/}?', headers: [{ key: 'X-Accel-Buffering', value: 'no' }] }]
}
```

Dùng PM2 hoặc systemd để tự khởi động lại. Khi dừng, gửi `SIGTERM` và cho thời gian drain (khoảng 10-30 giây) để request dở và `after()` chạy xong.

## 3. Docker với standalone

```ts
// next.config.ts
const nextConfig = { output: 'standalone' }
```

`next build` tạo `.next/standalone` chứa đúng file cần thiết. Thư mục `public` và `.next/static` **không** được copy sẵn.

```dockerfile
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
```

Dockerfile này là mẫu tối giản, chưa được chạy thử trong ghi chú này. Đối chiếu với [ví dụ chính thức](https://github.com/vercel/next.js/tree/canary/examples/with-docker).

> [!warning] File .env trong standalone
> Nếu `next build` đọc `.env` hoặc `.env.production`, chúng được **copy vào** output. Thêm `.env*` vào `.dockerignore` và truyền secret lúc chạy.

Monorepo: đặt `outputFileTracingRoot` để tracing lấy được file ngoài thư mục app. Image dùng `sharp` cho tối ưu ảnh, lưu ý thư viện hệ thống (glibc và musl) khớp nền tảng.

## 4. Static export

```ts
// next.config.ts
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  // trailingSlash: true, // tạo /about/index.html nếu host cần
}
```

`next build` xuất ra thư mục `out/`.

| Không hỗ trợ |
|---|
| Proxy, rewrites, redirects, headers trong config |
| Server Actions, cookies, draft mode |
| ISR |
| Route Handler phụ thuộc request |
| Dynamic route không có `generateStaticParams`, `dynamicParams: true` |
| Loader ảnh mặc định |
| Intercepting routes |
| Cache Components và `partialPrefetching` |

Route Handler dùng được nếu `export const dynamic = 'force-static'`.

Deploy lên GitHub Pages: thêm `basePath` trùng tên repo nếu site nằm dưới đường dẫn con, và file `.nojekyll`.

Cấu hình nginx:

```nginx
root /var/www/out;
location / {
    try_files $uri $uri.html $uri/ =404;
}
error_page 404 /404.html;
```

## 5. Nhiều instance

```mermaid
flowchart TD
    LB["Load balancer"] --> A["Instance A"]
    LB --> B["Instance B"]
    A --> R[("Cache dùng chung: Redis, S3...")]
    B --> R
```

| Vấn đề | Cách xử lý |
|---|---|
| Server Action mã hóa khác nhau | Đặt cùng `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` lúc build |
| Rolling deploy, client bản cũ gọi server bản mới | `deploymentId` (chống version skew) |
| ISR và `fetch` cache riêng từng instance | `cacheHandler` dùng store chung, `cacheMaxMemorySize: 0` |
| `'use cache'` mặc định nằm trong bộ nhớ | Cấu hình `cacheHandlers` hoặc `'use cache: remote'` |
| `revalidateTag` chỉ tác động một instance | Handler chia sẻ trạng thái tag (`refreshTags`) |

```ts
// next.config.ts
const nextConfig = {
  deploymentId: process.env.DEPLOYMENT_VERSION,
  cacheHandler: require.resolve('./cache-handler.js'),
  cacheMaxMemorySize: 0,
}
```

`require.resolve` dùng trong config dạng CommonJS. Với `next.config.ts` dạng ESM, dùng cách giải đường dẫn tương ứng. Handler phải serialize được `Buffer` và `Map`, giới hạn dung lượng và xử lý lỗi kết nối.

Trang động trả `Cache-Control: private, no-store`. CDN không được ép cache đè lên.

## 6. Nền tảng quản lý và adapter

Deployment Adapter API (ổn định từ 16.2) giúp nền tảng khác Vercel hỗ trợ đầy đủ tính năng. Adapter đã được xác minh gồm Vercel và Bun. Cloudflare và Netlify đang phát triển adapter: kiểm tra trạng thái hiện tại trước khi chọn.

## 7. CI

```bash
pnpm lint
pnpm next typegen
pnpm tsc --noEmit
pnpm test
pnpm build
```

Cache thư mục `.next/cache` giữa các lần build để nhanh hơn. `next build --analyze` để xem kích thước bundle.

## Lỗi thường gặp

- ❌ Docker standalone thiếu CSS/JS. ✅ Copy `.next/static` và `public`.
- ❌ Streaming không chạy sau nginx. ✅ Tắt buffering.
- ❌ Nhiều pod, action lỗi ngẫu nhiên. ✅ Đặt khóa mã hóa chung.
- ❌ Bật export rồi dùng Server Action. ✅ Cần server thì đừng export.

## Câu hỏi phỏng vấn

> [!question]- Khác nhau giữa `standalone` và `export`?
> `standalone` vẫn là Node server thu gọn, đủ tính năng. `export` chỉ sinh file tĩnh.

> [!question]- Version skew là gì?
> Client đang chạy JS của bản deploy cũ gọi server bản mới. `deploymentId` giúp phát hiện và tải lại đúng tài nguyên.

## Tham khảo

- [Deploying](https://nextjs.org/docs/app/getting-started/deploying)
- [Self-hosting](https://nextjs.org/docs/app/guides/self-hosting)
- [Static exports](https://nextjs.org/docs/app/guides/static-exports)
- [output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

---

- Trước đó: [Bảo mật](17-security.md)
- Tiếp theo: [Migration](19-migration.md)
