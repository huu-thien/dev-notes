---
title: "Module: ESM và CommonJS"
status: done
---

# Module: ESM và CommonJS

> [!summary] Tóm tắt 30 giây
> - **ESM** (`import`/`export`) là chuẩn ngôn ngữ: phân tích **tĩnh**, binding **sống**, luôn strict, nạp bất đồng bộ.
> - **CommonJS** (`require`/`module.exports`) là hệ cũ của Node: chạy **đồng bộ**, giá trị được gán lúc chạy.
> - Module chỉ được thực thi **một lần** rồi cache.
> - Node hiện đại cho `require()` một ESM không dùng top-level await.

## Mục lục

- [1. Vì sao cần module](#1-vì-sao-cần-module)
- [2. Cú pháp ESM](#2-cú-pháp-esm)
- [3. ESM hoạt động thế nào](#3-esm-hoạt-động-thế-nào)
- [4. CommonJS](#4-commonjs)
- [5. So sánh](#5-so-sánh)
- [6. Module trong Node](#6-module-trong-node)
- [7. Dynamic import và top-level await](#7-dynamic-import-và-top-level-await)
- [8. Browser và bundler](#8-browser-và-bundler)
- [9. Phụ thuộc vòng](#9-phụ-thuộc-vòng)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần module

Không có module, mọi `<script>` chia sẻ một global scope: trùng tên, thứ tự nạp phải tự quản. Module cho mỗi file một scope riêng và khai báo phụ thuộc tường minh. IIFE, AMD, UMD là các cách xoay xở trước khi có chuẩn.

## 2. Cú pháp ESM

```js
// math.mjs
export const PI = 3.14159;
export function add(a, b) { return a + b; }
export default class Calculator {}
```

```js
// main.mjs
import Calculator, { PI, add as sum } from './math.mjs';
import * as math from './math.mjs';
import './setup.mjs';                       // chỉ chạy side effect
export { add } from './math.mjs';           // re-export
export * from './math.mjs';                 // không gồm default
export * as utils from './math.mjs';
```

| | Named export | Default export |
|---|---|---|
| Số lượng | Nhiều | Một |
| Tên khi import | Phải khớp (đổi bằng `as`) | Tự đặt |
| Autocomplete, refactor | Tốt | Kém hơn |

## 3. ESM hoạt động thế nào

```mermaid
flowchart LR
    A["1. Parse và nạp toàn bộ đồ thị"] --> B["2. Link: nối import với export"]
    B --> C["3. Evaluate: chạy từ lá lên gốc"]
```

Vì `import`/`export` chỉ ở top-level và đường dẫn là chuỗi cố định, công cụ biết đồ thị trước khi chạy → **tree shaking**, kiểm tra lỗi tên sớm. `import` được hoisting.

**Live binding**: bên import thấy giá trị hiện tại của export, và không gán được.

```js
// counter.mjs
export let count = 0;
export function inc() { count++; }

// main.mjs
import { count, inc } from './counter.mjs';
console.log(count); // 0
inc();
console.log(count); // 1
count = 10;         // TypeError: Assignment to constant variable.
```

## 4. CommonJS

```js
// math.cjs
const PI = 3.14159;
module.exports = { PI, add: (a, b) => a + b };

// main.cjs
const { add } = require('./math.cjs');
```

Node bọc mỗi file trong một hàm `(exports, require, module, __filename, __dirname)`. `exports` chỉ là biến trỏ tới `module.exports`.

```js
console.log(exports === module.exports); // true
exports.a = 1;                    // ✅ thêm vào object xuất
console.log(module.exports.a); // 1
exports = { b: 2 };               // ❌ chỉ đổi biến cục bộ
console.log(module.exports.b); // undefined
```

`require` sao chép **giá trị tại thời điểm đọc** khi bạn destructure:

```js
const mod = { count: 0, inc() { mod.count++; } };   // đóng vai module.exports
const { count, inc } = mod;
inc();
console.log(count, mod.count); // 0 1
```

## 5. So sánh

| | ESM | CommonJS |
|---|---|---|
| Cú pháp | `import` / `export` | `require` / `module.exports` |
| Phân tích | Tĩnh | Lúc chạy |
| Nạp | Bất đồng bộ | Đồng bộ |
| Binding | Sống, chỉ đọc | Object thường |
| Strict mode | Luôn | Tùy |
| `this` top-level | `undefined` | `module.exports` |
| `__dirname` | `import.meta.dirname` | Có sẵn |
| Tree shaking | Tốt | Khó |

## 6. Module trong Node

Node xác định loại file:

| File | Loại |
|---|---|
| `.mjs` | ESM |
| `.cjs` | CommonJS |
| `.js` | Theo `"type"` trong `package.json` gần nhất (`"module"` hoặc `"commonjs"`) |

- ESM yêu cầu **đuôi file đầy đủ** trong đường dẫn tương đối.
- Import CJS từ ESM: `module.exports` là default export; named export được dò tĩnh, không phải lúc nào cũng có.
- `require(esm)`: bật mặc định từ Node 22.12 và 23.0, hết thử nghiệm từ 25.4. Không dùng được nếu module có top-level await (`ERR_REQUIRE_ASYNC_MODULE`).

`package.json` khai báo điểm vào:

```json
{
  "name": "lib",
  "type": "module",
  "exports": {
    ".": { "types": "./index.d.ts", "import": "./index.js", "default": "./index.js" },
    "./utils": "./utils.js"
  }
}
```

`exports` che các file nội bộ. Cẩn thận **dual package hazard**: ship cả CJS lẫn ESM có thể nạp thư viện hai lần, làm `instanceof` và singleton sai.

## 7. Dynamic import và top-level await

`import()` trả promise, dùng được ở mọi nơi (kể cả CJS); dùng cho code splitting và nạp có điều kiện.

```js
(async () => {
  const name = 'node:path';
  const { basename } = await import(name);
  console.log(basename('/a/b.txt')); // b.txt
  console.log((await import(name)) === (await import(name))); // true
})();
```

**Top-level await** (ES2022, chỉ ESM): module cha chờ module con.

```js
// config.mjs
export const config = await loadConfig();
```

**Import attributes** (ES2025):

```js
import data from './data.json' with { type: 'json' };
const mod = await import('./data.json', { with: { type: 'json' } });
```

`import defer` (hoãn evaluate tới lần dùng đầu) vẫn là đề xuất, chưa nằm trong chuẩn.

## 8. Browser và bundler

```html
<script type="module" src="main.js"></script>
<script type="importmap">
  { "imports": { "lodash-es": "/vendor/lodash.js" } }
</script>
```

`type="module"` mặc định **defer**, chạy strict, tải theo CORS. Import map cho phép viết tên package trong browser.

Bundler (Vite, webpack, esbuild, Rollup) gộp, chia chunk, tree shake. Để tree shaking tốt: dùng ESM, tránh side effect ở top-level, khai báo `"sideEffects": false` khi đúng. File *barrel* (`index.js` re-export tất cả) dễ kéo theo nhiều code thừa.

## 9. Phụ thuộc vòng

```js
// a.mjs
import { b } from './b.mjs';
export const a = 'A';
export const useB = () => b;

// b.mjs
import { a } from './a.mjs';
console.log(a);          // ReferenceError: a chưa khởi tạo (TDZ)
export const b = 'B';
```

- ESM: đọc binding chưa khởi tạo ném `ReferenceError`; đọc **bên trong hàm** gọi sau thì ổn.
- CJS: nhận `module.exports` **dở dang**, lỗi âm thầm thành `undefined`.

Cách sửa: tách phần dùng chung sang module thứ ba.

## 10. Câu hỏi phỏng vấn

> [!question]- ESM khác CommonJS?
> Tĩnh so với động, bất đồng bộ so với đồng bộ, live binding so với object xuất, strict mặc định, tree shaking.

> [!question]- Module bị import nhiều lần có chạy lại không?
> Không. Kết quả được cache theo URL (ESM) hoặc đường dẫn đã resolve (CJS), nên module là singleton tự nhiên.

> [!question]- Tree shaking cần gì?
> Cấu trúc import/export tĩnh và bundler biết code không có side effect.

## Tham khảo

- [MDN: JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
- [Node.js: ECMAScript modules](https://nodejs.org/api/esm.html)
- [Node.js: CommonJS modules](https://nodejs.org/api/modules.html)

---

- Trước đó: [async/await và concurrency](21-async-await-concurrency.md)
- Tiếp theo: [Bộ nhớ và GC](23-memory-gc.md)
