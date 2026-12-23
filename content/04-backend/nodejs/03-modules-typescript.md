---
title: "Module (ESM, CommonJS) và chạy TypeScript trực tiếp"
status: done
---

# Module (ESM, CommonJS) và chạy TypeScript trực tiếp

> [!summary] Tóm tắt 30 giây
> - Node có hai hệ module: **CommonJS** (`require`) và **ES module** (`import`). Code mới nên viết ESM: `"type": "module"`.
> - **`require()` nạp được ESM**, miễn là cả cây module **không có top-level await**.
> - Node chạy thẳng `.ts` bằng **type stripping** (stable): chỉ xoá type, không kiểm tra type, không hỗ trợ `enum`, decorator, parameter property.
> - Built-in nên import với tiền tố `node:`.

Cú pháp `import` / `export` xem [JavaScript: Modules](../../02-languages/javascript/22-modules.md). Bài này nói cách **Node** tìm và nạp module.

## Mục lục

- [1. CommonJS và ESM](#1-commonjs-và-esm)
- [2. Node xác định kiểu module thế nào](#2-node-xác-định-kiểu-module-thế-nào)
- [3. Thuật toán tìm module](#3-thuật-toán-tìm-module)
- [4. exports và imports trong package.json](#4-exports-và-imports-trong-packagejson)
- [5. Trộn hai hệ](#5-trộn-hai-hệ)
- [6. Chạy TypeScript trực tiếp](#6-chạy-typescript-trực-tiếp)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. CommonJS và ESM

| | CommonJS | ES module |
|---|---|---|
| Cú pháp | `require`, `module.exports` | `import`, `export` |
| Phân giải | Lúc chạy, đồng bộ | Phân tích tĩnh trước rồi mới chạy |
| Top-level `await` | Không | Có |
| Đường dẫn file hiện tại | `__dirname`, `__filename` | `import.meta.dirname`, `import.meta.filename` |
| Đuôi file khi import tương đối | Được bỏ | **Bắt buộc** |
| Giá trị export | Giá trị tại lúc đọc object `exports` | **Live binding** |
| Strict mode | Tuỳ chọn | Luôn luôn |

```js
// math.mjs
export let counter = 0;
export function inc() { counter++; }
export default function add(a, b) { return a + b; }
```

```js
// main.mjs
import add, { counter, inc } from './math.mjs';
import { readFile } from 'node:fs/promises';

console.log(add(1, 2));              // 3
inc();
console.log(counter);                // 1  (live binding)
console.log(typeof readFile);        // function
console.log(import.meta.dirname !== undefined); // true

const { sep } = await import('node:path'); // dynamic import + top-level await
console.log(sep.length);             // 1
```

```js
// cjs-exports.cjs
console.log(exports === module.exports); // true
exports.a = 1;                            // ✅ thêm thuộc tính
exports = { b: 2 };                       // ❌ chỉ gán lại biến cục bộ
console.log(module.exports);              // { a: 1 }
```

## 2. Node xác định kiểu module thế nào

| File | Kết quả |
|---|---|
| `.mjs`, `.mts` | ESM |
| `.cjs`, `.cts` | CommonJS |
| `.js`, `.ts` + `package.json` gần nhất có `"type": "module"` | ESM |
| `.js`, `.ts` + `"type": "commonjs"` | CommonJS |
| `.js` không có `"type"` | Node **dò cú pháp**: thấy `import`, `export`, top-level await thì chạy như ESM |

> [!tip] Luôn khai báo `"type"`
> Dò cú pháp tốn thêm công và khó đoán.

## 3. Thuật toán tìm module

```mermaid
flowchart TD
    S["specifier"] --> B{"Có node: hoặc là built-in?"}
    B -- "có" --> R1["Nạp module lõi"]
    B -- "không" --> P{"Đường dẫn tương đối hoặc tuyệt đối?"}
    P -- "có" --> F["Nạp đúng file đó"]
    P -- "không" --> H{"Bắt đầu bằng #?"}
    H -- "có" --> I["Tra trường imports"]
    H -- "không" --> N["Tìm node_modules, đi ngược lên thư mục cha"]
    N --> E["Đọc trường exports của package"]
```

- **CommonJS** tự thử đuôi `.js`, `.json`, `.node` và `index.js` trong thư mục. **ESM thì không**.
- Mỗi module chỉ chạy **một lần** rồi được cache, nên dùng được như singleton. Nhưng cùng một package cài ở hai nơi là **hai** instance.
- Import JSON trong ESM cần import attribute:

```js
// json.mjs
import { writeFileSync } from 'node:fs';
writeFileSync(new URL('./data.json', import.meta.url), '{"name":"demo"}');

const { default: data } = await import('./data.json', { with: { type: 'json' } });
console.log(data.name); // demo
```

**Circular dependency**: CommonJS trả về `exports` **đang dang dở**, ESM có thể ném `ReferenceError` khi truy cập binding chưa khởi tạo. Cách sửa: tách phần dùng chung ra module thứ ba.

## 4. exports và imports trong package.json

`exports` là **cổng vào công khai** của package: path không khai báo thì không import được.

```json
{
  "name": "@demo/money",
  "type": "module",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./format": "./dist/format.js"
  },
  "imports": { "#utils/*": "./src/utils/*" }
}
```

| Trường | Dùng cho | Ghi chú |
|---|---|---|
| `main` | Entry kiểu cũ | `exports` được ưu tiên |
| `exports` | Người **dùng** package | Điều kiện `types`, `import`, `require`, `node`, `default`, thứ tự quan trọng |
| `imports` | Alias **bên trong** package | Key bắt đầu bằng `#` |

`imports` là alias chạy được ngay trên Node, thay cho `paths` của `tsconfig` (Node không đọc `paths`):

```ts
import { slugify } from '#utils/slugify.ts';
```

## 5. Trộn hai hệ

### ESM import CommonJS

Luôn được. `module.exports` thành default export, named export được dò bằng phân tích tĩnh (không phải lúc nào cũng đủ).

```js
// legacy.cjs
exports.hello = () => 'xin chào';
```

```js
// use-legacy.mjs
import legacy, { hello } from './legacy.cjs';
console.log(hello(), legacy.hello()); // xin chào xin chào
```

### CommonJS require ESM

Stable, bật mặc định từ Node 22.12 và 20.19. Kết quả là **namespace object**, default nằm ở `.default`.

```js
// lib.mjs
export default function greet() { return 'hi'; }
export const version = 1;
```

```js
// app.cjs
const lib = require('./lib.mjs');
console.log(lib.default(), lib.version); // hi 1
```

Giới hạn đáng nhớ: **top-level await** ở bất kỳ module nào trong cây.

```js
// async-lib.mjs
export const value = await Promise.resolve(42);
```

```js
// require-async.cjs
try {
  require('./async-lib.mjs');
} catch (e) {
  console.log(e.code); // ERR_REQUIRE_ASYNC_MODULE
}
import('./async-lib.mjs').then((m) => console.log(m.value)); // 42
```

Thư viện ESM muốn `require()` trả thẳng một giá trị có thể export với tên đặc biệt: `export { MyClass as 'module.exports' }`.

> [!note] Hệ quả cho thư viện
> Người dùng ở Node 20.19+ / 22.12+ không cần **dual package** (vừa CJS vừa ESM). Phát hành ESM và tránh top-level await là đủ, đồng thời hết "dual package hazard" (hai bản của cùng một class làm `instanceof` sai).

### Tạo require trong ESM

```js
// create-require.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
console.log(typeof require('node:os').cpus); // function
```

## 6. Chạy TypeScript trực tiếp

```ts
// greet.ts
type User = { name: string };
const greet = (u: User): string => `Chào ${u.name}`;
console.log(greet({ name: 'An' })); // Chào An
```

```bash
node greet.ts
```

Node **thay type bằng khoảng trắng** rồi chạy, nên số dòng giữ nguyên, không cần source map. Bật mặc định từ 22.18 và 23.6, **stable** từ 24.12 và 25.2. Node **không đọc `tsconfig.json`** và **không type-check**.

| Không hỗ trợ (cần biến đổi code) | Thay bằng |
|---|---|
| `enum` | Object `as const` + union type |
| `namespace` chứa code chạy được | Module |
| Parameter property `constructor(private x: number)` | Khai báo field rồi gán |
| Import alias `import X = ...` | `import` thường |
| Decorator (NestJS, TypeORM) | Build bằng `tsc` hoặc SWC |
| `paths` trong tsconfig | Subpath imports `#...` |
| File `.tsx` | Bundler hoặc `tsx` |

> [!warning] Cờ cũ đã bị gỡ
> `--experimental-transform-types` (chạy được `enum`, parameter property) **bị xoá ở Node 26**.

Hai quy tắc bắt buộc:

```ts
import type { User } from './types.ts';          // ✅ import chỉ có type phải ghi `type`
import { find, type Query } from './repo.ts';    // ✅ đuôi .ts bắt buộc
```

Node **từ chối strip type cho file trong `node_modules`**: thư viện phải publish JavaScript. (Monorepo có package `"private": true` có cờ thử nghiệm `--experimental-strip-private-modules`.)

### tsconfig khớp với Node

```json
{
  "compilerOptions": {
    "noEmit": true,
    "target": "esnext",
    "module": "nodenext",
    "rewriteRelativeImportExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "strict": true,
    "types": ["node"]
  }
}
```

`erasableSyntaxOnly` làm `tsc` báo lỗi ngay khi bạn viết thứ Node không xoá được. Chạy `tsc --noEmit` trong CI.

| Cách chạy | Ưu | Nhược |
|---|---|---|
| `node file.ts` | Không phụ thuộc gì | Chỉ cú pháp xoá được |
| `tsx` (esbuild) | Đủ cú pháp TS, có watch | Thêm dependency, không type-check, không sinh decorator metadata |
| `tsc` rồi `node dist/` | Chuẩn cho dự án có decorator | Thêm bước build |
| `ts-node` | Code cũ còn dùng | Cấu hình ESM phức tạp, không nên chọn cho dự án mới |

## 7. Lỗi thường gặp

| Lỗi | Nguyên nhân | Cách sửa |
|---|---|---|
| `ERR_MODULE_NOT_FOUND` | ESM thiếu đuôi file | `import './a.js'` |
| `require is not defined in ES module scope` | Dùng `require`, `__dirname` trong ESM | `import`, `import.meta.dirname` |
| `ERR_REQUIRE_ASYNC_MODULE` | `require` module có top-level await | `await import()` |
| `ERR_PACKAGE_PATH_NOT_EXPORTED` | Path không có trong `exports` | Dùng cổng công khai |
| `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` | Viết `enum`, parameter property | Bỏ cú pháp đó hoặc build |

## 8. Câu hỏi phỏng vấn

> [!question]- ESM khác CommonJS ở điểm cốt lõi nào?
> ESM được phân tích tĩnh trước khi chạy (cho phép tree shaking, live binding, top-level await), CommonJS phân giải đồng bộ lúc chạy.

> [!question]- Có `require()` được ES module không?
> Có, nếu module và mọi dependency đều đồng bộ. Ngược lại nhận `ERR_REQUIRE_ASYNC_MODULE`.

> [!question]- Node chạy được TypeScript thì còn cần `tsc` không?
> Còn: để type-check, để sinh `.d.ts` cho thư viện, và để biên dịch cú pháp không xoá được như decorator.

> [!question]- `exports` trong package.json giải quyết gì?
> Khai báo cổng vào công khai, chọn file theo môi trường, chặn import file nội bộ.

## Tham khảo

- [Node.js: ECMAScript modules](https://nodejs.org/api/esm.html)
- [Node.js: CommonJS modules](https://nodejs.org/api/modules.html)
- [Node.js: Packages](https://nodejs.org/api/packages.html)
- [Node.js: TypeScript](https://nodejs.org/api/typescript.html)

---

- Trước đó: [Event loop](02-event-loop.md)
- Tiếp theo: [npm và package.json](04-npm-package-json.md)
