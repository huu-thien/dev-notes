---
title: "Tối ưu ảnh, font và script"
status: done
---

# Tối ưu ảnh, font và script

> [!summary] Tóm tắt 30 giây
> - `next/image` tự chọn kích thước, đổi định dạng, lazy load và giữ chỗ để không xô layout.
> - `src` và `alt` bắt buộc. `width` + `height` cũng bắt buộc **trừ khi** import tĩnh hoặc dùng `fill`.
> - Ảnh ngoài phải được cho phép bằng `images.remotePatterns`. Từ Next.js 16, `quality` phải nằm trong `images.qualities`.
> - `next/font` tự host font lúc build, không gọi Google từ trình duyệt người dùng.

## Mục lục

- [1. next/image](#1-nextimage)
- [2. Ảnh trong source](#2-ảnh-trong-source)
- [3. Ảnh từ bên ngoài](#3-ảnh-từ-bên-ngoài)
- [4. fill và sizes](#4-fill-và-sizes)
- [5. quality và định dạng](#5-quality-và-định-dạng)
- [6. Ảnh LCP](#6-ảnh-lcp)
- [7. Thay đổi ở Next.js 16](#7-thay-đổi-ở-nextjs-16)
- [8. next/font](#8-nextfont)
- [9. Font với Tailwind](#9-font-với-tailwind)
- [10. next/script](#10-nextscript)

## 1. next/image

Thẻ `<img>` thường tải nguyên file gốc (có thể vài MB). `next/image` tạo `srcset` để trình duyệt chọn kích thước phù hợp, chuyển sang định dạng nhẹ hơn (WebP), lazy load mặc định và đặt kích thước trước để tránh CLS. Vì vậy dung lượng tải về nhỏ hơn hẳn ảnh gốc.

```mermaid
flowchart LR
    B["Trình duyệt"] -->|"/_next/image?url=&w=&q="| O["Image optimizer"]
    O -->|"đã cache"| B
    O -->|"chưa cache: tải, resize, nén"| S["Ảnh gốc"]
```

## 2. Ảnh trong source

```tsx
import Image from 'next/image'
import hero from './hero.png' // import tĩnh: tự biết width, height

export default function Page() {
  return (
    <>
      {/* từ thư mục public/: phải tự ghi kích thước */}
      <Image src="/images/suffer.png" alt="Ảnh minh họa" width={500} height={500} />
      {/* import tĩnh: thêm được blur placeholder */}
      <Image src={hero} alt="Ảnh bìa" placeholder="blur" />
    </>
  )
}
```

`width`/`height` mô tả kích thước và **tỉ lệ**. CSS vẫn đổi được kích thước hiển thị (ví dụ `className="w-full h-auto"`).

## 3. Ảnh từ bên ngoài

Next.js chặn URL ngoài chưa được cho phép, để máy chủ tối ưu ảnh không bị lợi dụng làm proxy:

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/photo-*/**',
      },
    ],
  },
}

export default nextConfig
```

```tsx
<Image
  src="https://images.unsplash.com/photo-1575936123452-b67c3203c357"
  alt="Ảnh từ Unsplash"
  width={500}
  height={500}
/>
```

`hostname` trong config phải **khớp** với URL ảnh. Cấu hình càng hẹp càng tốt, tránh `hostname: '**'`. `images.domains` đã deprecated.

## 4. fill và sizes

Không biết trước kích thước ảnh: dùng `fill`. Phần tử cha phải có `position: relative` và kích thước:

```tsx
<div className="relative aspect-video w-full">
  <Image
    src={product.imageUrl}
    alt={product.name}
    fill
    sizes="(max-width: 768px) 100vw, 33vw"
    className="object-cover"
  />
</div>
```

`sizes` cho trình duyệt biết ảnh chiếm bao nhiêu chiều ngang ở mỗi breakpoint. Thiếu nó, trình duyệt giả định `100vw` và tải ảnh quá lớn.

## 5. quality và định dạng

Mặc định `quality` là **75**. Từ Next.js 16, giá trị được phép khai báo trong config, mặc định chỉ `[75]`:

```ts
images: {
  qualities: [50, 75, 90],
  formats: ['image/avif', 'image/webp'], // mặc định chỉ webp
}
```

`quality={100}` với config mặc định sẽ bị ép về 75. AVIF nhẹ hơn nhưng tạo chậm hơn. Ảnh gốc chất lượng thấp thì tăng quality cũng không đẹp hơn.

## 6. Ảnh LCP

Ảnh lớn đầu trang không nên lazy load:

```tsx
<Image src={hero} alt="Banner" loading="eager" fetchPriority="high" />
```

| Prop | Tác dụng |
|---|---|
| `loading="eager"` | Tải ngay, không lazy |
| `fetchPriority="high"` | Ưu tiên request |
| `preload` | Chèn `<link rel="preload">` vào `<head>`, dùng khi biết chắc ảnh LCP |
| `priority` | **Deprecated** từ Next.js 16, thay bằng `preload` hoặc `loading="eager"` |

Đừng `preload` nhiều ảnh, hoặc khi phần tử LCP khác nhau tùy viewport.

## 7. Thay đổi ở Next.js 16

| Mục | Mới |
|---|---|
| `qualities` | Mặc định `[75]` |
| `minimumCacheTTL` | Mặc định 4 giờ |
| `imageSizes` | Bỏ giá trị 16 |
| Ảnh cục bộ có query string | Cần `images.localPatterns` với `search` |
| IP nội bộ | Bị chặn, trừ khi bật `dangerouslyAllowLocalIP` |
| Redirect khi tải ảnh | Tối đa 3 (`maximumRedirects`) |
| `next/legacy/image`, `images.domains` | Deprecated |

> [!warning] Bản vá bảo mật
> Trình tối ưu ảnh đã có nhiều lỗ hổng trong 2026 (RCE qua SVG, DoS qua PNG/TIFF). Cập nhật Next.js và `sharp`, và chỉ cho phép nguồn ảnh tin cậy. Đừng bật `dangerouslyAllowSVG` với ảnh người dùng upload. Xem [Bảo mật](17-security.md).

Static export không dùng được loader mặc định: cần `images.unoptimized: true` hoặc loader tùy biến.

## 8. next/font

Font được tải lúc build và phục vụ từ chính domain của bạn: không có request tới Google từ trình duyệt, và có fallback cùng kích thước để giảm xô layout.

```tsx
// app/layout.tsx
import { Inter } from 'next/font/google'

const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
})

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.className}>
      <body>{children}</body>
    </html>
  )
}
```

Nhớ thêm subset `vietnamese` cho chữ có dấu. Nên chọn **variable font**: một file cho mọi độ đậm. Font không có bản variable phải khai báo `weight`.

Font cục bộ:

```tsx
import localFont from 'next/font/local'

const brand = localFont({
  src: [
    { path: './fonts/Brand-Regular.woff2', weight: '400', style: 'normal' },
    { path: './fonts/Brand-Bold.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-brand',
})
```

Khai báo mỗi font một lần (ví dụ trong `app/fonts.ts`) rồi import dùng lại.

## 9. Font với Tailwind

Dùng font dưới dạng CSS variable:

```tsx
import { Inter, Roboto_Mono } from 'next/font/google'

const inter = Inter({ subsets: ['latin', 'vietnamese'], variable: '--font-inter' })
const mono = Roboto_Mono({ subsets: ['latin', 'vietnamese'], variable: '--font-mono-var' })

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${inter.variable} ${mono.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  )
}
```

```css
/* app/globals.css (Tailwind v4) */
@import 'tailwindcss';

@theme inline {
  --font-sans: var(--font-inter);
  --font-mono: var(--font-mono-var);
}
```

Tailwind v3 khai báo trong `tailwind.config.js` (`theme.extend.fontFamily`).

## 10. next/script

Script bên thứ ba dễ làm chậm trang:

```tsx
import Script from 'next/script'

export function Analytics() {
  return <Script src="https://analytics.example.com/a.js" strategy="afterInteractive" />
}
```

| `strategy` | Khi nào tải |
|---|---|
| `beforeInteractive` | Trước hydration, đặt trong root layout, chỉ cho script thật cần |
| `afterInteractive` | Mặc định, ngay sau khi trang tương tác được |
| `lazyOnload` | Khi trình duyệt rảnh |

## Lỗi thường gặp

- ❌ `fill` mà cha không có `position: relative`. ✅ Thêm và đặt chiều cao.
- ❌ Thiếu `alt`. ✅ Mô tả nội dung, ảnh trang trí dùng `alt=""`.
- ❌ Domain trong `remotePatterns` khác domain ảnh. ✅ Khớp `protocol`, `hostname`, `pathname`.
- ❌ Đặt `preload` cho mọi ảnh. ✅ Chỉ ảnh LCP.

## Câu hỏi phỏng vấn

> [!question]- `next/image` cải thiện hiệu năng bằng cách nào?
> Resize theo thiết bị qua `srcset`, chuyển định dạng nhẹ, lazy load, giữ chỗ chống CLS và cache ảnh đã tối ưu.

> [!question]- Vì sao phải khai báo `remotePatterns`?
> Để endpoint tối ưu ảnh không bị dùng để tải URL tùy ý (SSRF, tốn tài nguyên).

## Tham khảo

- [Images](https://nextjs.org/docs/app/getting-started/images) và [Image component](https://nextjs.org/docs/app/api-reference/components/image)
- [Fonts](https://nextjs.org/docs/app/getting-started/fonts) và [Font module](https://nextjs.org/docs/app/api-reference/components/font)
- [Script component](https://nextjs.org/docs/app/api-reference/components/script)

---

- Trước đó: [Metadata và SEO](12-metadata-and-seo.md)
- Tiếp theo: [CSS, UI library và dark mode](14-styling-and-ui.md)
