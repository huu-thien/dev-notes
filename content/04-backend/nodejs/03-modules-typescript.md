---
title: "Module (ESM, CommonJS) và chạy TypeScript trực tiếp"
status: done
---

# Module (ESM, CommonJS) và chạy TypeScript trực tiếp

> [!summary] Tóm tắt
> - Node có hai hệ module: **CommonJS** (`require`) và **ES module** (`import`). Code mới nên viết ESM: `"type": "module"`.
> - Tìm module gồm hai bước: **resolve** (specifier thành đường dẫn/URL) rồi **load** và chạy, kết quả được cache.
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

### Hai mô hình thực thi

CommonJS là **một lời gọi hàm**. Node bọc nội dung file trong `function (exports, require, module, __filename, __dirname) { … }` rồi gọi. Năm "biến toàn cục" đó thực ra là tham số, `require` chạy file con ngay tại dòng gọi và trả về `module.exports` hiện có.

```js
// cjs-exports.cjs
console.log(exports === module.exports); // true
exports.a = 1;                            // ✅ thêm property
exports = { b: 2 };                       // ❌ chỉ gán lại tham số cục bộ
console.log(module.exports);              // { a: 1 }
```

ESM chạy theo **ba pha**: (1) tải và parse toàn bộ cây dependency dựa trên các câu `import` tĩnh; (2) **link**: nối mỗi tên import vào đúng ô nhớ bên export, thiếu tên là lỗi trước khi bất kỳ dòng nào chạy; (3) **evaluate**: chạy thân module, con trước cha. Vì thế `import` bị hoist:

```js
// x.mjs
console.log('1 thân x');
import './y.mjs';          // y.mjs: console.log('2 thân y');
// 2 thân y
// 1 thân x
```

Pha link giải thích cả live binding (importer đọc thẳng ô nhớ, không giữ bản sao) lẫn việc import nhầm tên bị báo ngay.

## 2. Node xác định kiểu module thế nào

| File | Kết quả |
|---|---|
| `.mjs`, `.mts` | ESM |
| `.cjs`, `.cts` | CommonJS |
| `.js`, `.ts` + `package.json` gần nhất có `"type": "module"` | ESM |
| `.js`, `.ts` + `"type": "commonjs"` | CommonJS |
| `.js` không có `"type"` | Node **dò cú pháp**: thấy `import`, `export`, top-level await thì chạy như ESM |

"`package.json` gần nhất" tính đi ngược từ thư mục chứa file, kể cả file trong `node_modules`: mỗi package tự quyết định kiểu của mình, không bị app ảnh hưởng.

> [!tip] Luôn khai báo `"type"`
> Dò cú pháp tốn thêm công (parse thử) và khó đoán.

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

Với **bare specifier** (`'pkg'`), Node tạo sẵn danh sách thư mục sẽ thử, từ gần đến xa:

```js
// app/src/paths.cjs
console.log(module.paths);
// [ '…/app/src/node_modules', '…/app/node_modules', '…/node_modules', … tới gốc ổ đĩa ]
```

Thư mục đầu tiên chứa package đó thắng. Đây là lý do hai nơi trong cùng cây có thể nhận **hai phiên bản** khác nhau của một thư viện.

### Trace resolve thật

`module.registerHooks` cho phép chen vào bước resolve (đồng bộ, áp dụng cho cả `import` lẫn `require`). Dùng nó để nhìn Node quyết định gì. Giả sử `app/node_modules/pkg/package.json` có `"exports": { ".": { "import": "./lib/esm.mjs", "require": "./lib/cjs.cjs" } }`, và package `upper` (không có `exports`) nằm ở `node_modules` của thư mục **cha** của `app`:

```js
// app/src/trace.mjs
import { registerHooks, createRequire } from 'node:module';
registerHooks({
  resolve(specifier, context, nextResolve) {
    const r = nextResolve(specifier, context);
    console.log(specifier, `[${context.conditions}]`, '->', r.url.replace(/.*\/mod\//, ''));
    return r;
  },
});
const require = createRequire(import.meta.url);
await import('pkg');
require('pkg');
require('upper');
for (const bad of ['pkg/lib/internal.js', 'upper/index', './nothing']) {
  try { await import(bad); } catch (e) { console.log(bad, '->', e.code); }
}
```

```text
pkg [node,import,module-sync,node-addons] -> app/node_modules/pkg/lib/esm.mjs
pkg [require,node,node-addons,module-sync] -> app/node_modules/pkg/lib/cjs.cjs
upper [require,node,node-addons,module-sync] -> node_modules/upper/index.js
pkg/lib/internal.js -> ERR_PACKAGE_PATH_NOT_EXPORTED
upper/index -> ERR_MODULE_NOT_FOUND
./nothing -> ERR_MODULE_NOT_FOUND
```

Cùng specifier `pkg` ra hai file vì **condition** khác nhau. `internal.js` có trên đĩa nhưng không được export. `upper/index` lỗi ở ESM vì ESM không đoán đuôi.

- **CommonJS** tự thử đuôi `.js`, `.json`, `.node` và `index.js` trong thư mục. **ESM thì không**.
- Symlink được đổi về **đường dẫn thật** trước khi tìm tiếp (tắt bằng `--preserve-symlinks`); đây là nền tảng để cách cài dùng symlink như pnpm hoạt động.

### Cache

Mỗi module chỉ chạy **một lần** rồi được cache: CommonJS theo đường dẫn file đã resolve (`require.cache`), ESM theo **URL đầy đủ**. Nên module dùng được như singleton, nhưng cùng một package cài ở hai nơi là **hai** instance, và `import './a.js?v=2'` tạo instance mới (ESM cache không xoá được, nạp kiểu này nhiều lần sẽ rò bộ nhớ).

Import JSON trong ESM cần import attribute:

```js
// json.mjs
import { writeFileSync } from 'node:fs';
writeFileSync(new URL('./data.json', import.meta.url), '{"name":"demo"}');

const { default: data } = await import('./data.json', { with: { type: 'json' } });
console.log(data.name); // demo
```

### Circular dependency

Node không lặp vô hạn vì module được đưa vào cache **trước khi** chạy xong. Cái giá là bên trong vòng nhìn thấy module còn dang dở:

```js
// a.cjs
exports.first = 'a1';
const b = require('./b.cjs');
exports.second = 'a2';
console.log('a thấy b:', b.seen);

// b.cjs
const a = require('./a.cjs');          // nhận exports DANG DỞ của a
exports.seen = JSON.stringify(a);
```

`node a.cjs` in `a thấy b: {"first":"a1"}` (chưa có `second`), kèm warning vì `JSON.stringify` thử đọc `toJSON` trên exports dang dở. ESM thì ném lỗi thay vì trả `undefined`:

```js
// a.mjs
import { b } from './b.mjs';
export const a = 'A';

// b.mjs
import { a } from './a.mjs';
export const b = 'B';
try { console.log(a); } catch (e) { console.log(e.message); }
// node a.mjs  ->  Cannot access 'a' before initialization
```

b chạy trước a, lúc đó ô nhớ `a` đã được link nhưng chưa khởi tạo (temporal dead zone). Dùng `a` **bên trong một function được gọi sau** thì vẫn ổn, nhưng cách sửa bền vững là tách phần dùng chung ra module thứ ba.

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

Node duyệt các key điều kiện **theo thứ tự viết trong file** và lấy key đầu tiên khớp, không phải key "cụ thể nhất". Đặt `default` lên đầu thì các nhánh sau không bao giờ được chọn; `types` (dành cho TypeScript) phải đứng trước.

`imports` là alias chạy được ngay trên Node, thay cho `paths` của `tsconfig` (Node không đọc `paths`):

```ts
import { slugify } from '#utils/slugify.ts';
```

## 5. Trộn hai hệ

### ESM import CommonJS

Luôn được. `module.exports` thành default export. Named export được **đoán bằng phân tích tĩnh** source CommonJS (vì pha link cần biết tên trước khi file chạy), nên export gán động (`module.exports = makeObject()`) không có named export; khi đó import default rồi destructure.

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

Giới hạn đáng nhớ: **top-level await** ở bất kỳ module nào trong cây. `require` phải trả giá trị ngay trong call stack hiện tại, không thể đợi một Promise.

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

Node **thay type bằng khoảng trắng** rồi chạy, nên số dòng và cột giữ nguyên, stack trace đúng mà không cần source map:

```js
const { stripTypeScriptTypes } = require('node:module');   // API này còn experimental
console.log(JSON.stringify(stripTypeScriptTypes('const x: number = 1 as number;')));
// "const x         = 1          ;"
```

Bật mặc định từ 22.18 và 23.6, **stable** từ 24.12 và 25.2. Node **không đọc `tsconfig.json`** và **không type-check**: `const n: number = 'abc'` vẫn chạy.

| Không hỗ trợ (cần biến đổi code) | Thay bằng |
|---|---|
| `enum` | Object `as const` + union type |
| `namespace` chứa code chạy được | Module |
| Parameter property `constructor(private x: number)` | Khai báo field rồi gán |
| Import alias `import X = ...` | `import` thường |
| Decorator (NestJS, TypeORM) | Build bằng `tsc` hoặc SWC |
| `paths` trong tsconfig | Subpath imports `#...` |
| File `.tsx` | Bundler hoặc `tsx` |

Lý do chung: những cú pháp này **sinh ra code JavaScript**, không thể chỉ xoá đi.

> [!warning] Cờ cũ đã bị gỡ
> `--experimental-transform-types` (chạy được `enum`, parameter property) **bị xoá ở Node 26**.

Hai quy tắc bắt buộc:

```ts
import type { User } from './types.ts';          // ✅ import chỉ có type phải ghi `type`
import { find, type Query } from './repo.ts';    // ✅ đuôi .ts bắt buộc
```

Thiếu chữ `type`, Node giữ nguyên câu import (nó không đọc file kia để biết `User` chỉ là type) và pha link báo module không có export tên đó.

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

`erasableSyntaxOnly` làm `tsc` báo lỗi ngay khi bạn viết thứ Node không xoá được, `verbatimModuleSyntax` bắt thiếu `type` trong import. Chạy `tsc --noEmit` trong CI.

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
| `Cannot access 'X' before initialization` | Circular dependency trong ESM | Tách module dùng chung |

Không rõ Node lấy file nào: `import.meta.resolve('pkg')` hoặc `require.resolve('pkg')` trả đúng đường dẫn mà không chạy module.

## 8. Câu hỏi phỏng vấn

> [!question]- ESM khác CommonJS ở điểm cốt lõi nào?
> ESM được phân tích tĩnh và link trước khi chạy (cho phép tree shaking, live binding, top-level await), CommonJS phân giải và chạy đồng bộ ngay tại lời gọi `require`.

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
