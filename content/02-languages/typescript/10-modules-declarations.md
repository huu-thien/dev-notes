---
title: "TypeScript: module và declaration file"
status: done
---

# TypeScript: module và declaration file

> [!summary] Tóm tắt 30 giây
> - File có `import`/`export` là **module**; không có thì là **script**, khai báo trong đó là global.
> - `module` chọn định dạng output, `moduleResolution` chọn cách tìm file.
> - `import type` bị xoá hoàn toàn khi emit.
> - File `.d.ts` chỉ chứa kiểu, mô tả code JavaScript đã có. `@types/*` là `.d.ts` do cộng đồng viết.

## Mục lục

- [1. Module và script](#1-module-và-script)
- [2. import type](#2-import-type)
- [3. Cấu hình module](#3-cấu-hình-module)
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

> [!note] Vì sao viết `.js` khi file là `.ts`
> Với `module: nodenext` trong ESM, đường dẫn là đường dẫn **lúc chạy**, và `tsc` không viết lại nó. Muốn viết `.ts` thì bật `rewriteRelativeImportExtensions`.

Script (không có `import`/`export`) đưa mọi khai báo vào global, dễ gây `TS2451 Cannot redeclare`. Ép thành module bằng `export {}` hoặc `"moduleDetection": "force"`.

## 2. import type

```ts skip
import type { User } from './user.js';                 // bị xoá hoàn toàn
import { createUser, type UserDto } from './user.js';  // chỉ xoá UserDto
export type { User };
```

Với `verbatimModuleSyntax`, import chỉ dùng làm kiểu mà thiếu `type` sẽ báo lỗi `TS1484`. Lợi ích: nhìn là biết dòng nào còn trong output, tránh vòng phụ thuộc và side effect bất ngờ.

> [!warning] NestJS và decorator metadata
> Class được inject qua constructor phải import **thường**. Dùng `import type` thì metadata không còn class để tham chiếu, DI lỗi lúc chạy. Xem [decorators](11-decorators.md).

## 3. Cấu hình module

| Môi trường | `module` | `moduleResolution` |
|---|---|---|
| Node.js | `nodenext` | `nodenext` (tự đặt) |
| App dùng bundler | `preserve` hoặc `esnext` | `bundler` |
| Node CommonJS cũ | `nodenext` với `"type": "commonjs"` | `nodenext` |

`node10` và `classic` đã bị xoá ở TS 7.

Với `nodenext`, định dạng của từng file do đuôi file và `package.json` quyết định:

| File | Định dạng |
|---|---|
| `.mts` | ESM |
| `.cts` | CommonJS |
| `.ts` | Theo `"type"` trong `package.json` gần nhất |

Import thư viện CommonJS:

```ts skip
import express from 'express';          // default = module.exports
import fs = require('node:fs');         // cú pháp TS cho CommonJS (file .cts)
export = handler;                       // tương đương module.exports = handler
```

### paths

```json
{ "compilerOptions": { "paths": { "@app/*": ["./src/*"] } } }
```

`paths` chỉ dạy **type-checker**. Lúc chạy cần bundler hiểu alias, hoặc dùng subpath imports chuẩn của Node:

```json
{ "type": "module", "imports": { "#/*": "./dist/*" } }
```

(Tiền tố `#/` được TypeScript hỗ trợ từ 6.0 và cần Node.js đủ mới.)

## 4. Declaration file

TypeScript tìm kiểu của một gói theo thứ tự: kiểu đi kèm gói (`types` / `exports`), rồi `@types/<tên>`, rồi khai báo của bạn. Không có gì thì import là `any` và báo `TS7016` khi strict.

```bash
npm install -D @types/lodash
```

Viết cho thư viện JavaScript không có kiểu:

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
> File trên **không có** `import`/`export` ở top level. Nếu có, `declare module` trở thành augmentation thay vì khai báo mới.

Từ khoá `declare`: "thứ này tồn tại lúc runtime, chỉ cho bạn biết kiểu". Không sinh code.

```ts
declare const BUILD_ID: string;
declare function track(event: string): void;
declare class Widget { render(): void }
```

Sai lời hứa thì compiler không biết: chạy đoạn gọi `BUILD_ID` mà không ai định nghĩa sẽ ném `ReferenceError`.

## 5. Augmentation

Bổ sung kiểu nhờ [declaration merging](03-interfaces-unions-narrowing.md#declaration-merging).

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

Khai báo `ProcessEnv` **không đảm bảo** biến môi trường tồn tại: vẫn phải [validate lúc khởi động](12-runtime-validation.md#6-biến-môi-trường). Sửa prototype built-in cũng là việc nên tránh.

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

Dòng `import` biến file thành module, nên `declare module` **bổ sung** vào kiểu sẵn có. Nhớ để file nằm trong `include`.

## 6. Xuất bản thư viện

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

`types` phải đứng **đầu** trong mỗi điều kiện. Không phát hành file `.ts` thay cho `.js`: Node từ chối strip kiểu trong `node_modules`.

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

Di sản từ thời chưa có ES module. Code mới dùng module. Namespace còn hữu ích trong `.d.ts` (ví dụ `NodeJS.ProcessEnv`). Cú pháp `module Geo {}` đã bị cấm từ TS 6.

## 8. Lỗi thường gặp

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `TS2307 Cannot find module` | Sai đường dẫn, thiếu gói | Kiểm tra bằng `tsc --traceResolution` |
| `TS2835` thiếu đuôi file | ESM với `nodenext` | ✅ `from './x.js'` |
| `TS7016` không có declaration | Gói không kèm kiểu | ✅ `@types/...` hoặc tự viết `.d.ts` |
| `ERR_MODULE_NOT_FOUND` lúc chạy | Dùng `paths` mà không bundle | ✅ Subpath imports |
| Augmentation làm mất kiểu gốc | Thiếu `import`/`export` | ✅ Thêm `import 'express'` |

Circular import: hai module import nhau có thể khiến một bên thấy giá trị chưa khởi tạo lúc chạy. `import type` không tạo phụ thuộc runtime nên gỡ được vòng chỉ liên quan đến kiểu.

## 9. Câu hỏi phỏng vấn

> [!question]- File `.d.ts` để làm gì?
> Mô tả kiểu cho code đã tồn tại dạng JavaScript. Không sinh output.

> [!question]- `module` khác `moduleResolution`?
> `module` là định dạng output; `moduleResolution` là thuật toán tìm file cho một đường dẫn import.

> [!question]- Thêm `user` vào `Request` của Express thế nào?
> Module augmentation: file có `import 'express'`, trong đó `declare module` khai báo thêm thuộc tính vào interface `Request`.

## Tham khảo

- [Modules: Reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html)
- [Declaration Files](https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html)
- [Node.js: subpath imports](https://nodejs.org/api/packages.html#subpath-imports)

Bài trước: [Enum](09-enums.md) · Bài sau: [Decorators](11-decorators.md)
