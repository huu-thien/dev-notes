---
title: "React là gì và khởi tạo dự án"
status: done
---

# React là gì và khởi tạo dự án

> [!summary] Tóm tắt 30 giây
> - React là **thư viện** dựng UI từ các **component**. Bạn mô tả UI ứng với dữ liệu, React lo cập nhật DOM.
> - Phiên bản áp dụng cho cả thư mục này: **React 19.3** (12/2026).
> - Dự án mới: dùng **framework** (Next.js, React Router framework mode) hoặc **Vite**. **Create React App đã bị khai tử** (02/2025).
> - SPA/MPA nói về cách điều hướng; CSR/SSR/SSG nói về nơi tạo HTML. Hai trục này độc lập.

## Mục lục

- [1. Khai báo thay vì mệnh lệnh](#1-khai-báo-thay-vì-mệnh-lệnh)
- [2. SPA, MPA, CSR, SSR](#2-spa-mpa-csr-ssr)
- [3. React element và createElement](#3-react-element-và-createelement)
- [4. React DOM và root](#4-react-dom-và-root)
- [5. Khởi tạo dự án](#5-khởi-tạo-dự-án)
- [6. npm, npx, yarn, pnpm](#6-npm-npx-yarn-pnpm)
- [7. ESLint và Prettier](#7-eslint-và-prettier)
- [8. Công cụ debug](#8-công-cụ-debug)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)

## 1. Khai báo thay vì mệnh lệnh

Với DOM thuần, bạn ra lệnh từng bước (**imperative**):

```js
const button = document.querySelector('#like');
let count = 0;
button.addEventListener('click', () => {
  count++;
  button.textContent = `Thích (${count})`;
  if (count > 9) button.classList.add('hot');
});
```

Với React, bạn mô tả giao diện **ứng với một giá trị state** (**declarative**):

```jsx
import { useState } from 'react';

export default function LikeButton() {
  const [count, setCount] = useState(0);
  return (
    <button className={count > 9 ? 'hot' : ''} onClick={() => setCount(count + 1)}>
      Thích ({count})
    </button>
  );
}
```

Công thức cần nhớ: **UI = f(state)**. Khi state đổi, React gọi lại `f`, so kết quả mới với cũ và chỉ sửa phần DOM khác. Lợi ích: không phải tự nhớ "đang ở trạng thái nào thì phải sửa node nào", thứ gây bug nhiều nhất khi UI lớn lên.

```mermaid
flowchart LR
    E["Sự kiện"] --> S["Đổi state"]
    S --> R["Render: gọi component"]
    R --> D["So với cây cũ"]
    D --> C["Commit: sửa DOM"]
    C --> P["Browser vẽ"]
    P --> E
```

## 2. SPA, MPA, CSR, SSR

| | **SPA** (Single Page Application) | **MPA** (Multi Page Application) |
|---|---|---|
| Chuyển trang | JavaScript đổi nội dung, không tải lại document | Trình duyệt tải document mới |
| Lần tải đầu | Thường nặng JS hơn | Thường nhẹ hơn |
| Chuyển trang sau đó | Nhanh, giữ được state (player, form) | Tải lại, mất state trong bộ nhớ |
| Phụ thuộc JavaScript | Cao | Có thể chạy không cần JS |
| FE và BE | Thường tách dự án, giao tiếp qua API | Thường chung một dự án |

| Cách tạo HTML | HTML tạo ở đâu, khi nào | SEO và tải đầu |
|---|---|---|
| **CSR** | Browser, sau khi tải JS | HTML ban đầu gần như rỗng |
| **SSR** | Server, mỗi request | Có nội dung ngay |
| **SSG** | Lúc build | Có nội dung ngay, rẻ nhất khi phục vụ |

> [!warning] Đừng đánh đồng SPA = CSR, MPA = SSR
> Ứng dụng Next.js vừa SSR lần đầu vừa chuyển trang kiểu SPA. Trang MPA cũng có thể render một phần ở client. React làm được cả bốn kiểu.

SPA tách FE khỏi BE nên hai team làm song song được, và backend dùng chung cho mobile app. Đổi lại, SEO và tải đầu cần SSR/SSG (xem [Server rendering](15-server-rendering-and-server-components.md)).

**React Native** dùng cùng mô hình component/state để dựng UI native cho iOS và Android. Phần lõi là package `react`; phần vẽ ra đâu do **renderer** quyết định (`react-dom` cho web, React Native cho mobile).

## 3. React element và createElement

Một **React element** là object thường mô tả "tôi muốn có gì trên màn hình". Nó rẻ, bất biến, không phải DOM node.

```js
import { createElement } from 'react';

const el = createElement(
  'h1',                                        // type: chuỗi (thẻ HTML) hoặc component
  { title: 'Hello', className: 'heading' },    // props, hoặc null
  'Hello React',                               // children (đối số 3 trở đi)
);
// Rút gọn: { type: 'h1', key: null, props: { title, className, children: 'Hello React' } }
```

- `children` cũng là một prop.
- `type` là **chuỗi** thì là thẻ DOM; là **hàm hoặc class** thì là component của bạn.
- Bạn hầu như không viết `createElement` bằng tay: [JSX](02-jsx.md) được biên dịch thành lời gọi tương đương.

```js
const list = createElement(
  'ul',
  null,
  createElement('li', null, 'JavaScript'),
  createElement('li', null, 'React'),
);
```

## 4. React DOM và root

`react-dom` là cầu nối giữa element và DOM thật.

```jsx
// src/main.jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

| API | Dùng khi |
|---|---|
| `createRoot(node).render(el)` | Render hoàn toàn ở client |
| `hydrateRoot(node, el)` | HTML đã render sẵn ở server, chỉ gắn event và state |
| `root.unmount()` | Gỡ cây React (nhúng React vào trang cũ) |

> [!warning] API đã bị xoá ở React 19
> `ReactDOM.render`, `ReactDOM.hydrate`, `unmountComponentAtNode`, `findDOMNode` không còn. Code React 17 phải chuyển sang `createRoot`/`hydrateRoot`.

`<StrictMode>` chỉ có tác dụng ở development: gọi component hai lần, chạy thêm một vòng cleanup/setup của effect và ref để lộ code không thuần hoặc thiếu cleanup. Production không bị ảnh hưởng.

## 5. Khởi tạo dự án

| Lựa chọn | Lệnh | Khi nào |
|---|---|---|
| Next.js | `npx create-next-app@latest` | Cần SSR/SSG, Server Components, SEO |
| React Router framework mode | `npx create-react-router@latest` | Full-stack theo route module |
| Vite | `npm create vite@latest my-app -- --template react-ts` | SPA, dashboard nội bộ, học React |
| Expo | `npx create-expo-app@latest` | Mobile (React Native) |

Vite (8.x) yêu cầu Node đủ mới; kiểm tra trang tài liệu của Vite trước khi cài.

### Cấu trúc dự án Vite

```text
my-app/
├── index.html          ← điểm vào, nằm ở gốc, có <div id="root">
├── public/             ← copy nguyên, truy cập bằng URL /ten-file
├── src/
│   ├── main.tsx        ← createRoot(...).render(<App />)
│   ├── App.tsx
│   ├── assets/         ← ảnh, font được import từ code (có hash tên file)
│   └── components/
├── vite.config.ts
├── tsconfig.json
└── package.json
```

```bash
npm run dev       # dev server có HMR
npm run build     # bundle production vào dist/
npm run preview   # chạy thử bản build
```

CSS import từ JS: khi dev, Vite chèn thẻ `<style>`; khi build, CSS được tách thành file `.css` riêng.

### Create React App (cũ)

Dự án cũ có `react-scripts`, `public/index.html`, `npm start`, `setupTests.js`, `reportWebVitals.js`, dùng webpack và Babel. CRA **đã deprecated**; khi có điều kiện hãy chuyển sang Vite hoặc framework.

Các bước chính: bỏ `react-scripts`, đưa `index.html` ra gốc và thêm `<script type="module" src="/src/index.jsx">`, đổi `process.env.REACT_APP_X` thành `import.meta.env.VITE_X`, chuyển test sang Vitest hoặc Jest.

### Nâng hoặc hạ phiên bản

```bash
npm install react@latest react-dom@latest
npm install --save-exact react@18.3.1 react-dom@18.3.1   # quay về 18
```

`react` và `react-dom` phải **cùng phiên bản**. Lên 19 nên đi qua 18.3 trước để thấy cảnh báo deprecation. Nếu dùng Server Components, luôn giữ bản patch mới nhất vì tháng 12/2025 có lỗ hổng thực thi mã từ xa trong các package RSC (vá từ 19.0.1, 19.1.2, 19.2.1, sau đó còn thêm bản vá).

## 6. npm, npx, yarn, pnpm

| Lệnh | Ý nghĩa |
|---|---|
| `npm i react react-dom` | Cài vào `dependencies` |
| `npm i -D vite` | Cài vào `devDependencies` |
| `npm uninstall react` | Gỡ khỏi dự án |
| `npm i -g <pkg>` / `npm uninstall -g <pkg>` | Cài/gỡ toàn cục |
| `npm ci` | Cài đúng theo lockfile (CI) |
| `npx <pkg>` | Chạy CLI của package mà không cần cài toàn cục |

| | npm | Yarn | pnpm |
|---|---|---|---|
| Đi kèm Node | Có | Không (bật qua Corepack hoặc cài) | Không |
| Lockfile | `package-lock.json` | `yarn.lock` | `pnpm-lock.yaml` |
| Đặc điểm | Mặc định | Workspaces, Plug'n'Play (Yarn Berry) | Kho dùng chung, tiết kiệm đĩa, phụ thuộc chặt |

Cả ba đều tải song song và có cache. Chọn một, **commit lockfile**, không trộn.

**Node.js** cần cho React vì toàn bộ công cụ (dev server, bundler, test) chạy trên Node; code React chạy trong browser không cần Node.

## 7. ESLint và Prettier

- **Prettier**: định dạng. **ESLint**: tìm lỗi logic. Đừng để hai bên tranh nhau về format.
- `eslint-plugin-react-hooks` (7.x) kiểm tra Rules of Hooks và các luật của [React Compiler](13-performance-and-compiler.md).

```js
// eslint.config.js (flat config)
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import eslintConfigPrettier from 'eslint-config-prettier';

export default defineConfig([
  reactHooks.configs.flat.recommended,
  eslintConfigPrettier,
]);
```

```json
{
  "arrowParens": "always",
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "tabWidth": 2,
  "printWidth": 100
}
```

Lưu file trên thành `.prettierrc`, thêm `.prettierignore`, và `.editorconfig` để các editor thống nhất:

```ini
[*]
indent_style = space
indent_size = 2
```

```json
{ "scripts": { "lint": "eslint .", "format": "prettier --write ." } }
```

> [!note] Cách cũ
> `.eslintrc` và `.eslintignore` là cấu hình kiểu cũ; ESLint hiện đại dùng `eslint.config.js`.

Deploy: nền tảng như Vercel, Netlify, Cloudflare tự build và deploy mỗi lần push lên git. SPA thuần cần cấu hình mọi đường dẫn trả về `index.html`, nếu không refresh ở `/about` sẽ 404.

## 8. Công cụ debug

- **React Developer Tools**: tab *Components* (props, state, context) và *Profiler* (vì sao component render, mất bao lâu).
- **Performance tracks** (19.2+): trong Chrome DevTools, thấy React đang làm việc ở mức ưu tiên nào.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `npx create-react-app` cho dự án mới | Vite hoặc framework |
| `ReactDOM.render(<App />, el)` | `createRoot(el).render(<App />)` |
| `react` 19 đi với `react-dom` 18 | Cùng một phiên bản |
| Gọi `createRoot` mỗi lần muốn cập nhật | Tạo một lần, sau đó đổi state |
| Tắt `StrictMode` vì "effect chạy hai lần" | Viết cleanup đúng |

## Câu hỏi phỏng vấn

> [!question]- React là library hay framework?
> Library cho phần UI. Routing, data fetching, SSR do framework (Next.js, React Router) hoặc thư viện khác lo.

> [!question]- React element khác DOM element thế nào?
> React element là object mô tả, bất biến, rẻ. DOM element là đối tượng thật của browser. React tạo và cập nhật DOM element dựa trên React element.

> [!question]- SPA làm SEO kém hơn vì sao?
> HTML ban đầu gần rỗng, bot phải chạy JS mới thấy nội dung (không phải bot nào cũng làm, và làm thì chậm hơn). Khắc phục bằng SSR hoặc SSG.

## Tham khảo

- [Creating a React App](https://react.dev/learn/creating-a-react-app)
- [Sunsetting Create React App](https://react.dev/blog/2025/02/14/sunsetting-create-react-app)
- [createRoot](https://react.dev/reference/react-dom/client/createRoot)
- [Vite](https://vite.dev/guide/)

---

- Bài sau: [JSX](02-jsx.md)
