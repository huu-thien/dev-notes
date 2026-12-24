---
title: "TypeScript: module và declaration file"
status: done
---

# TypeScript: module và declaration file

> [!summary] Tóm tắt
> - File có `import` hoặc `export` ở top level là **module**. Không có thì là **script**, và mọi khai báo trong đó trở thành global.
> - `module` chọn định dạng output (ESM hay CommonJS). `moduleResolution` chọn thuật toán tìm file cho một đường dẫn import. Hai cái này độc lập nhau.
> - `import type` bị xoá hoàn toàn lúc emit. Với `verbatimModuleSyntax`, import chỉ dùng làm kiểu mà thiếu `type` sẽ báo lỗi `TS1484`.
> - File `.d.ts` chỉ chứa khai báo kiểu, mô tả code đã tồn tại (thường là JavaScript). Không sinh output. `@types/*` là các `.d.ts` do cộng đồng viết.

## Mục lục

- [1. Module và script](#1-module-và-script)
- [2. import type](#2-import-type)
- [3. Cấu hình module và moduleResolution](#3-cấu-hình-module-và-moduleresolution)
- [4. Declaration file](#4-declaration-file)
- [5. Augmentation](#5-augmentation)
- [6. Xuất bản thư viện](#6-xuất-bản-thư-viện)
- [7. namespace](#7-namespace)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Module và script

```ts skip
// math.ts: module
export const add = (a: number, b: number) => a + b;
export default class Calculator {}

// main.ts
import Calculator, { add } from './math.js';
import * as math from './math.js';
export * from './math.js';          // re-export
const lazy = await import('./math.js');
```

Có `import` hoặc `export` ở top level thì file thành module, và mỗi module có scope riêng. Không có gì như vậy thì file là script, và `const x` ở top level nằm trong global scope. Hai file script cùng khai báo `const x` sẽ gây `TS2451 Cannot redeclare block-scoped variable`. Ép file thành module bằng `export {}`, hoặc bật `"moduleDetection": "force"` để TypeScript coi mọi file là module.

> [!note] Vì sao import viết `.js` khi file gốc là `.ts`
> Với `module: nodenext` trong ESM, đường dẫn import là đường dẫn **lúc chạy**. Node tìm đúng file `.js` đã biên dịch, còn `tsc` không tự viết lại đuôi trong output. Vì vậy code viết `./math.js` dù file nguồn là `math.ts`. Muốn viết `.ts` trong import, bật `rewriteRelativeImportExtensions` (đã kiểm chứng flag này được tsc 7.1.2 chấp nhận) để `tsc` viết đuôi khi emit.

## 2. import type

```ts skip
import type { User } from './user.js';                 // bị xoá hoàn toàn
import { createUser, type UserDto } from './user.js';  // chỉ xoá UserDto
export type { User };
```

Hai dòng đầu khác nhau ở chỗ compiler xử lý. Dòng đầu bị xoá toàn bộ khi emit, không để lại `require` hay `import` nào trong JavaScript. Dòng thứ hai giữ `createUser` và chỉ xoá specifier `UserDto`.

Với `verbatimModuleSyntax` (đã kiểm chứng cờ này), mọi import không có `type` đều được giữ nguyên trong output. Nếu import đó chỉ là kiểu, compiler báo lỗi. Đã kiểm chứng với `import { User }` khi `User` là interface: lỗi `TS1484 'User' is a type and must be imported using a type-only import`.

Lợi ích là đọc code biết ngay dòng nào còn tồn tại lúc runtime. Điều này tránh vòng phụ thuộc không cần thiết và side effect bất ngờ khi import chỉ để lấy kiểu.

> [!warning] NestJS và decorator metadata
> Class được inject qua constructor phải import **thường**, không dùng `import type`. Lý do: `emitDecoratorMetadata` phát ra tham chiếu đến class đó để container DI đọc được. Dùng `import type` thì metadata không còn tham chiếu đến class, và DI lỗi lúc chạy. Xem [decorators](11-decorators.md).

## 3. Cấu hình module và moduleResolution

Hai tùy chọn này trả lời hai câu hỏi khác nhau:

- `module`: output dùng định dạng nào, ESM (`import`/`export`) hay CommonJS (`require`/`module.exports`).
- `moduleResolution`: khi gặp `import 'x'` hoặc `import './y.js'`, thuật toán nào tìm ra file thật.

| Môi trường | `module` | `moduleResolution` |
|---|---|---|
| Node.js | `nodenext` | `nodenext` (tự đặt theo `module`) |
| App dùng bundler | `preserve` hoặc `esnext` | `bundler` |
| Node CommonJS cũ | `nodenext` với `"type": "commonjs"` | `nodenext` |

Theo release notes 6.0, `classic` đã bị bỏ, `node10` (tức `node`) bị đánh dấu deprecated và sẽ không được hỗ trợ ở TypeScript 7.0. Dự án mới nên dùng `nodenext` hoặc `bundler`.

Với `nodenext`, định dạng của từng file do đuôi file và `package.json` quyết định:

| File | Định dạng |
|---|---|
| `.mts` | ESM |
| `.cts` | CommonJS |
| `.ts` | Theo trường `"type"` trong `package.json` gần nhất |

Import thư viện CommonJS từ code ESM và ngược lại:

```ts skip
import express from 'express';          // default = module.exports
import fs = require('node:fs');         // cú pháp TS cho CommonJS (file .cts)
export = handler;                       // tương đương module.exports = handler
```

### paths

```json
{ "compilerOptions": { "paths": { "@app/*": ["./src/*"] } } }
```

`paths` chỉ dạy **type-checker** cách tìm file khi kiểm kiểu. Nó không thay đổi cách Node tìm file lúc chạy. Vì vậy `@app/user` kiểm kiểu được nhưng chạy sẽ báo `ERR_MODULE_NOT_FOUND` nếu không có bundler xử lý alias. Hai lựa chọn: bundler cấu hình alias tương ứng, hoặc dùng subpath imports chuẩn của Node qua trường `imports` trong `package.json`:

```json
{ "type": "module", "imports": { "#/*": "./dist/*" } }
```

Chưa kiểm chứng cú pháp `#/*` trên tài liệu chính thức của TypeScript và Node. Nếu dùng, hãy kiểm tra bằng một import thật trước khi đưa vào dự án.

## 4. Declaration file

Declaration file (`.d.ts`) chứa khai báo kiểu cho code đã tồn tại. Khi TypeScript import một gói, nó tìm kiểu từ các nguồn: kiểu đi kèm gói (`types` hoặc `exports` trong `package.json`), gói `@types/<tên>`, hoặc khai báo ambient do bạn viết. Nếu không tìm được gì, import có kiểu `any` và báo `TS7016` khi bật `noImplicitAny`.

```bash
npm install -D @types/lodash
```

Viết declaration cho một thư viện JavaScript không có kiểu:

```ts skip
// types/legacy-lib.d.ts
declare module 'legacy-lib' {
  export interface Options { verbose?: boolean }
  export function run(input: string, options?: Options): Promise<number>;
  const version: string;
  export default version;
}

// khai báo cho file không phải code
declare module '*.svg' {
  const url: string;
  export default url;
}
```

> [!tip]
> File trên **không có** `import` hoặc `export` ở top level. Nếu có, `declare module 'legacy-lib'` trở thành augmentation (bổ sung vào module đã có) thay vì khai báo mới. Đây là sự khác biệt quan trọng nhất giữa hai cách viết.

Từ khoá `declare` nghĩa là: thứ này tồn tại lúc runtime, nhưng TypeScript chỉ biết kiểu của nó. Declaration không sinh code:

```ts
declare const BUILD_ID: string;
declare function track(event: string): void;
declare class Widget { render(): void }
```

Compiler tin lời khai báo. Nếu môi trường thật không định nghĩa `BUILD_ID`, đoạn code đọc nó sẽ ném `ReferenceError` lúc runtime, và TypeScript không báo trước.

Từ TypeScript 5.5, `isolatedDeclarations` yêu cầu mọi export phải có kiểu tường minh để `.d.ts` có thể sinh từng file riêng, không cần đọc phần còn lại của project. Đã kiểm chứng: hàm không có kiểu trả về như `export function f() { return Math.random(); }` báo `TS9013`, còn bản có `: number` thì hợp lệ.

## 5. Augmentation

Augmentation thêm kiểu vào một khai báo đã có. Cơ chế là [declaration merging](03-interfaces-unions-narrowing.md#declaration-merging): hai interface cùng tên được gộp thành một.

### Global

```ts node
export {};
declare global {
  interface Array<T> { last(): T | undefined }
  namespace NodeJS {
    interface ProcessEnv { DATABASE_URL: string }
  }
}

Array.prototype.last = function () { return this[this.length - 1]; };
console.log([1, 2].last()); // 2
const url = process.env.DATABASE_URL; // kiểu: string
```

`export {}` ở đầu biến file thành module, nên `declare global` mới có nghĩa là "thêm vào global". Thiếu dòng này, `declare global` là lỗi.

Khai báo `ProcessEnv` **không đảm bảo** biến môi trường tồn tại lúc runtime. Kiểu chỉ là lời hứa. Vẫn phải [kiểm tra khi khởi động](12-runtime-validation.md#6-biến-môi-trường). Sửa prototype của built-in như ví dụ trên cũng là việc nên tránh, vì mọi thư viện khác dùng chung `Array` sẽ bị ảnh hưởng.

### Module

```ts skip
// express.d.ts
import 'express';

declare module 'express' {
  interface Request {
    user?: { id: string };
  }
}
```

Dòng `import 'express'` làm file thành module. Khi đó `declare module 'express'` **bổ sung** vào kiểu `express` đã có, không tạo module mới. Nếu bỏ dòng import, declaration sẽ thay thế hoặc gây xung đột với kiểu gốc. Đảm bảo file nằm trong `include` của `tsconfig`, nếu không TypeScript không đọc nó.

## 6. Xuất bản thư viện

Khi phát hành thư viện, cấu hình `tsconfig` cần sinh `.d.ts` và `.js` cùng lúc:

```json
{
  "compilerOptions": {
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "dist",
    "rootDir": "src",
    "module": "nodenext",
    "isolatedDeclarations": true
  }
}
```

`declarationMap` cho phép editor của người dùng nhảy từ `.d.ts` về `.ts` gốc. `isolatedDeclarations` là điều kiện để công cụ build khác (esbuild, SWC) sinh `.d.ts` mà không cần type checker. Như đã kiểm chứng ở mục 4, nó đòi kiểu tường minh ở mọi export.

```json
{
  "name": "my-lib",
  "type": "module",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" }
  },
  "files": ["dist"]
}
```

`types` phải đứng **đầu** trong mỗi điều kiện. Resolver đọc điều kiện theo thứ tự và dừng ở điều kiện khớp đầu tiên, nên nếu `default` đứng trước thì TypeScript không bao giờ thấy `types`. Không phát hành file `.ts` thay cho `.js`: Node từ chối strip kiểu trong `node_modules`, và người dùng sẽ không chạy được thư viện.

```ts isolated
export function f() { return Math.random(); } // ❌ TS9013
export function g(): number { return 1; }
```

## 7. namespace

```ts
namespace Geo {
  export const PI = 3.14;
  export function area(r: number) { return PI * r * r; }
}
console.log(Geo.area(1)); // 3.14
```

`namespace` là cách tổ chức code trước khi ES module có mặt. Nó sinh ra một IIFE, tương tự enum, nên là cú pháp có runtime. Code mới nên dùng module. Namespace vẫn có chỗ dùng trong `.d.ts`, ví dụ `NodeJS.ProcessEnv` ở mục 5 khai báo bằng namespace để gộp vào namespace global có sẵn.

Theo release notes 6.0, dùng từ khoá `module` thay cho `namespace` (ví dụ `module Geo {}`) bị deprecated cứng. Cú pháp `declare module 'x' {}` cho module ambient vẫn được hỗ trợ.

## 8. Lỗi thường gặp

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `TS2307 Cannot find module` | Sai đường dẫn hoặc thiếu gói | Chạy `tsc --traceResolution` để xem TypeScript đã tìm ở đâu |
| `TS2835` thiếu đuôi file | ESM với `nodenext` cần đuôi tường minh | Viết `from './x.js'` |
| `TS7016` không có declaration | Gói không kèm kiểu | Cài `@types/...` hoặc tự viết `.d.ts` |
| `ERR_MODULE_NOT_FOUND` lúc chạy | Dùng `paths` mà không có bundler xử lý alias | Dùng subpath imports hoặc cấu hình bundler |
| Augmentation làm mất kiểu gốc | File không có `import` hoặc `export` ở top level | Thêm `import 'express'` |
| `TS1484` khi bật `verbatimModuleSyntax` | Import kiểu không có `type` | Đổi thành `import type` hoặc `import { x, type Y }` |

Circular import: hai module import nhau có thể khiến một bên đọc giá trị của bên kia lúc nó chưa khởi tạo xong, và lỗi chỉ xuất hiện lúc runtime. `import type` không tạo phụ thuộc runtime, nên gỡ được vòng khi nó chỉ liên quan đến kiểu. Vòng liên quan đến giá trị thì phải tách module.

## 9. Câu hỏi phỏng vấn

> [!question]- File `.d.ts` để làm gì?
> Mô tả kiểu cho code đã tồn tại, thường là JavaScript. Không sinh output, và chỉ có tác dụng lúc kiểm kiểu.

> [!question]- `module` khác `moduleResolution` thế nào?
> `module` quyết định định dạng output (ESM hay CommonJS). `moduleResolution` quyết định thuật toán tìm file cho một đường dẫn import. Có thể kết hợp tuỳ ý trong giới hạn compiler cho phép, nhưng với Node nên đặt cả hai là `nodenext`.

> [!question]- Thêm `user` vào `Request` của Express thế nào?
> Module augmentation: file có `import 'express'`, trong đó `declare module 'express'` khai báo thêm property vào interface `Request`.

> [!question]- `import type` có ảnh hưởng gì đến runtime?
> Không. Import bị xoá hoàn toàn khi emit, trừ khi `verbatimModuleSyntax` bắt buộc giữ lại một số import.

## Tham khảo

- [Modules: Reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html)
- [Declaration Files](https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html)
- [Release notes 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)
- [Release notes 5.5, isolatedDeclarations](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html)
- [Node.js: subpath imports](https://nodejs.org/api/packages.html#subpath-imports)

Bài trước: [Enum](09-enums.md) · Bài sau: [Decorators](11-decorators.md)
