---
title: "Bảo mật Next.js và các bản vá gần đây"
status: done
---

# Bảo mật Next.js và các bản vá gần đây

> [!summary] Tóm tắt 30 giây
> - **Cập nhật ngay**: tại 22/12/2026 dùng **16.5.3** (hoặc bản vá mới nhất của 15.5). 14.x trở về trước không còn được vá.
> - Đã có lỗ hổng **thực thi mã từ xa** (RSC, `'use cache'`, tối ưu ảnh).
> - Coi mọi Server Action, Route Handler, param và search param là input công khai, không tin cậy.
> - Proxy không phải ranh giới phân quyền.

## Mục lục

- [1. Mô hình tấn công](#1-mô-hình-tấn-công)
- [2. Lỗ hổng đáng nhớ](#2-lỗ-hổng-đáng-nhớ)
- [3. Cập nhật và theo dõi](#3-cập-nhật-và-theo-dõi)
- [4. XSS](#4-xss)
- [5. Content Security Policy](#5-content-security-policy)
- [6. Security headers](#6-security-headers)
- [7. SSRF và open redirect](#7-ssrf-và-open-redirect)
- [8. Rò rỉ dữ liệu](#8-rò-rỉ-dữ-liệu)
- [9. Checklist](#9-checklist)

## 1. Mô hình tấn công

```mermaid
flowchart LR
    A["Kẻ tấn công"] -->|"POST giả Server Action"| S["Next.js server"]
    A -->|"param, query, header lạ"| S
    A -->|"ảnh độc hại"| I["Image optimizer"]
    I --> S
    S --> D[("Database, secret, mạng nội bộ")]
```

Mọi thứ từ trình duyệt đều giả được. Type TypeScript không tồn tại lúc chạy.

## 2. Lỗ hổng đáng nhớ

| Thời điểm | Vấn đề | Ghi chú |
|---|---|---|
| 03/2025 | **CVE-2025-29927**: bỏ qua middleware bằng header `x-middleware-subrequest` | 11.1.4 tới trước 12.3.5, 13.0.0 tới trước 13.5.9, 14.0 tới trước 14.2.25, 15.0 tới trước 15.2.3. Tạm thời: chặn header ở reverse proxy |
| 12/2025 | **CVE-2025-55182** (React) / **CVE-2025-66478** (Next.js), "React2Shell": RCE trong giao thức RSC, CVSS 10 | Ảnh hưởng 15.x, 16.x, 14.3.0-canary.77 trở lên. Bản vá 15.0.5, 15.1.9, 15.2.6, 15.3.6, 15.4.8, 15.5.7, 16.0.7. Nên xoay vòng secret. Sau đó còn lỗi RSC khác (11/12/2025) |
| 10/2026 | RCE không cần đăng nhập với `'use cache'` trả về typed array, RCE ở tối ưu ảnh SVG, DoS Server Actions | Vá ở 16.4.1 / 15.5.28. Phần ảnh còn yêu cầu `sharp` >= 0.35.5 |
| 11/2026 | Lỗi liên quan cache/response, gồm rò dữ liệu chéo người dùng qua tham số nhị phân của `'use cache'` | Cập nhật |
| 12/2026 | Lộ credential qua chuỗi redirect của Server Action, `distDir` không an toàn làm lộ artifact, DoS qua `HEAD` vào Route Handler streaming và qua ảnh PNG/TIFF, XSS qua prefetch `Link` cross-origin, bỏ qua proxy bằng query trùng lặp | Vá ở 16.5.2 / 15.5.31 |

Từ 07/2026 Next.js phát hành bản vá bảo mật theo đợt định kỳ (kèm đợt khẩn khi cần). Theo dõi [GitHub Security Advisories](https://github.com/vercel/next.js/security/advisories) và [blog](https://nextjs.org/blog).

Chính sách mới: việc **vượt qua Proxy/middleware** không còn được coi là lỗ hổng, vì Proxy vốn không phải ranh giới phân quyền.

## 3. Cập nhật và theo dõi

```bash
pnpm add next@latest react@latest react-dom@latest
pnpm audit
```

- Bật Dependabot hoặc Renovate.
- Cập nhật cả `react`, `react-dom`, `sharp`.
- Sau sự cố RCE: **thu hồi và cấp lại secret**, kiểm tra log. Cập nhật thôi chưa đủ nếu đã bị khai thác.

## 4. XSS

React escape nội dung trong JSX. Các đường còn lại:

```tsx
// ❌ HTML thô từ người dùng
<div dangerouslySetInnerHTML={{ __html: comment.body }} />

// ✅ sanitize trước (thư viện DOMPurify / isomorphic-dompurify)
<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(comment.body) }} />
```

```tsx
// ❌ URL của người dùng có thể là javascript:
<a href={user.website}>Web</a>

// ✅ chỉ cho http/https
function safeUrl(value: string) {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}
```

JSON nhúng trong `<script>` phải thay `<` thành `\u003c` (xem [Metadata](12-metadata-and-seo.md#7-json-ld)).

## 5. Content Security Policy

CSP giới hạn script nào được chạy, giảm thiệt hại nếu có XSS. CSP dùng **nonce** phải đặt ở Proxy và buộc trang render theo request:

```ts
// proxy.ts
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')

  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', csp)

  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}
```

Next.js đọc nonce từ header và gắn vào script của nó. Đánh đổi: trang không còn tĩnh hoặc cache CDN được. Muốn giữ tĩnh: CSP không nonce trong `next.config` (lỏng hơn), hoặc SRI (experimental). Bắt đầu bằng `Content-Security-Policy-Report-Only` để không làm vỡ trang.

## 6. Security headers

```ts
// next.config.ts
async headers() {
  return [
    {
      source: '/(.*)',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ]
}
```

Chỉ bật HSTS khi mọi subdomain đều có HTTPS. `poweredByHeader: false` bỏ header `X-Powered-By`.

## 7. SSRF và open redirect

- Không `fetch` URL do người dùng đưa vào. Nếu buộc phải, dùng allowlist host và chặn IP nội bộ, chú ý redirect.
- `remotePatterns` của ảnh càng hẹp càng tốt.
- Redirect theo tham số chỉ nhận đường dẫn nội bộ (xem [hàm safeRedirect](04-linking-and-navigation.md#4-userouter)).

## 8. Rò rỉ dữ liệu

- Truyền DTO, không truyền bản ghi database, xuống Client Component.
- `import 'server-only'` cho module chạm secret.
- Không `console.log` token. Thông báo lỗi chung cho người dùng.
- Dữ liệu theo người dùng trong `'use cache'` phải có danh tính trong key. Response riêng tư đặt `Cache-Control: private, no-store`, kiểm tra CDN không cache nhầm.
- Không đặt file nhạy cảm trong `public/`. Không đổi `distDir` sang thư mục đang được phục vụ công khai.

## 9. Checklist

- [ ] Phiên bản Next.js, React, sharp mới nhất, có cảnh báo tự động.
- [ ] Mọi Server Action và Route Handler: xác thực, phân quyền, validate.
- [ ] Cookie `HttpOnly`, `Secure`, `SameSite`.
- [ ] Rate limit cho đăng nhập, gửi mail, API tốn kém.
- [ ] Không secret trong `NEXT_PUBLIC_`.
- [ ] CSP và security headers.
- [ ] `output: 'standalone'`: kiểm tra file `.env` không bị đóng gói kèm secret.

## Câu hỏi phỏng vấn

> [!question]- React escape rồi, vì sao vẫn bị XSS?
> Qua `dangerouslySetInnerHTML`, URL `javascript:`, script bên thứ ba, và dữ liệu nhúng vào thẻ script không escape.

> [!question]- Nonce CSP ảnh hưởng gì tới hiệu năng?
> Trang phải render mỗi request, mất khả năng prerender và cache CDN.

## Tham khảo

- [CVE-2025-66478](https://nextjs.org/blog/CVE-2025-66478)
- [Security update 14/10/2026](https://nextjs.org/blog/nextjs-security-update-october-14-2026)
- [December 2026 security release](https://nextjs.org/blog/december-2026-security-release)
- [Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)
- [GHSA-f82v-jwr5-mffw (middleware bypass)](https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw)

---

- Trước đó: [Authentication](16-authentication.md)
- Tiếp theo: [Deploy](18-deployment.md)
