---
title: "TypeScript: cài đặt, tsc và tsconfig"
status: done
---

# TypeScript: cài đặt, tsc và tsconfig

> [!summary] Tóm tắt 30 giây
> - TypeScript = JavaScript + **hệ thống kiểu tĩnh**. Kiểu chỉ tồn tại lúc kiểm tra, bị **xoá** khi ra JavaScript.
> - `tsc` làm hai việc độc lập: **type-check** và **emit**. Có lỗi kiểu vẫn sinh ra file `.js`, trừ khi bật `noEmitOnError`.
> - TS **6.0** đổi nhiều mặc định (`strict: true`, `types: []`…). TS **7.0** là compiler viết lại bằng Go, nhanh hơn khoảng 8–12 lần, và xoá hẳn các tuỳ chọn đã deprecated.
> - Node.js chạy được file `.ts` bằng cách **bỏ kiểu**, không kiểm tra kiểu.

## Mục lục

- [1. TypeScript giải quyết gì](#1-typescript-giải-quyết-gì)
- [2. Cài đặt và chạy](#2-cài-đặt-và-chạy)
- [3. tsc làm gì](#3-tsc-làm-gì)
- [4. tsconfig.json](#4-tsconfigjson)
- [5. Họ cờ strict](#5-họ-cờ-strict)
- [6. Các cờ quan trọng ngoài strict](#6-các-cờ-quan-trọng-ngoài-strict)
- [7. TypeScript 6 và 7](#7-typescript-6-và-7)
- [8. Chạy TypeScript trực tiếp bằng Node.js](#8-chạy-typescript-trực-tiếp-bằng-nodejs)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. TypeScript giải quyết gì

```ts
function total(prices: number[]): number {
  return prices.reduce((sum, p) => sum + p, 0);
}
total(['10', '20']); // ❌ TS2322 TS2322
```

JavaScript chạy đoạn trên và trả về chuỗi `'01020'` mà không báo gì. TypeScript báo lỗi **trước khi chạy**.

| Được | Không được |
|---|---|
| Bắt lỗi sai kiểu, sai tên thuộc tính, quên xử lý `null` | Không kiểm tra dữ liệu lúc runtime (xem [validate dữ liệu](12-runtime-validation.md)) |
| Autocomplete, đổi tên an toàn trên toàn dự án | Không làm code chạy nhanh hơn |
| Kiểu đóng vai trò tài liệu, không bị lạc hậu | Không chứng minh được logic đúng |

Ngữ nghĩa runtime là của JavaScript. Kiến thức nền (scope, `this`, prototype, event loop…) xem phần [JavaScript](../javascript/01-types-values.md).

```mermaid
flowchart LR
    TS["file .ts"] --> P["Parse"]
    P --> C["Type-check<br/>báo lỗi"]
    P --> E["Emit<br/>xoá kiểu, hạ cấp cú pháp"]
    E --> JS["file .js, .d.ts, .map"]
    JS --> R["Node.js / browser"]
```

## 2. Cài đặt và chạy

Cài theo từng dự án để mọi người dùng cùng một phiên bản:

```bash
npm install -D typescript @types/node
npx tsc --version        # Version 7.x
npx tsc --init           # tạo tsconfig.json
```

| Lệnh | Tác dụng |
|---|---|
| `npx tsc` | Biên dịch theo `tsconfig.json` |
| `npx tsc --noEmit` | Chỉ kiểm tra kiểu, dùng trong CI |
| `npx tsc --watch` | Biên dịch lại khi file đổi |
| `npx tsc -p tsconfig.build.json` | Chọn file cấu hình |
| `npx tsc -b` | Build mode cho project references (monorepo) |
| `npx tsc --showConfig` | In cấu hình cuối cùng sau khi `extends` |
| `npx tsc --explainFiles` | Vì sao một file bị đưa vào chương trình |
| `npx tsc --ignoreConfig file.ts` | Biên dịch một file, bỏ qua tsconfig |

> [!warning] `tsc file.ts` trong dự án có tsconfig
> Từ TS 6.0, truyền tên file khi thư mục đang có `tsconfig.json` sẽ báo lỗi `TS5112`. Bỏ tên file (dùng cấu hình) hoặc thêm `--ignoreConfig`.

## 3. tsc làm gì

**Type erasure**: mọi annotation, `interface`, `type` biến mất trong output.

```ts
interface User { id: number; name: string }
const greet = (u: User): string => `Hi ${u.name}`;
console.log(greet({ id: 1, name: 'An' })); // Hi An
console.log(typeof greet); // function
```

Hệ quả:

- Không thể viết `if (x instanceof User)` khi `User` là interface.
- Không có overload theo kiểu lúc runtime.
- `as number` không chuyển chuỗi thành số.

Một số cú pháp **không chỉ bị xoá** mà sinh thêm code: `enum`, `namespace` chứa giá trị, parameter properties, `import =`, và decorator.

**Type-check và emit tách rời.** Trình biên dịch khác (esbuild, SWC, Babel, Node type stripping) chỉ làm bước xoá kiểu, từng file một và không kiểm tra gì. Vì vậy dự án dùng chúng vẫn cần `tsc --noEmit` trong CI.

## 4. tsconfig.json

Cấu hình gợi ý cho backend Node.js hiện đại:

```json
{
  "compilerOptions": {
    "target": "es2025",
    "module": "nodenext",
    "rootDir": "./src",
    "outDir": "./dist",
    "types": ["node"],

    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,

    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "sourceMap": true,
    "skipLibCheck": true,
    "noEmitOnError": true
  },
  "include": ["src"]
}
```

Frontend dùng bundler (Vite, Next.js) thường đặt `"module": "preserve"`, `"moduleResolution": "bundler"`, `"noEmit": true` và thêm `"lib": ["es2025", "dom"]`.

| Nhóm | Cờ | Ý nghĩa |
|---|---|---|
| Đầu vào | `include`, `exclude`, `files` | File nào thuộc chương trình. `exclude` không chặn được file bị `import` |
| Đầu ra | `target` | Cú pháp JavaScript sinh ra |
| | `lib` | Khai báo API có sẵn (DOM, ES). Không thêm polyfill |
| | `module` | Định dạng module sinh ra |
| | `moduleResolution` | Cách tìm file khi `import` (xem [module](10-modules-declarations.md)) |
| | `declaration` | Sinh `.d.ts` cho thư viện |
| | `noEmit`, `noEmitOnError` | Không sinh file, hoặc không sinh khi có lỗi |
| Kiểu toàn cục | `types` | Gói `@types/*` nào được nạp global |
| Đường dẫn | `paths` | Alias cho **type-check**. `tsc` không viết lại đường dẫn trong output |
| Tái sử dụng | `extends`, `references` | Kế thừa cấu hình, chia monorepo |

## 5. Họ cờ strict

`strict: true` bật cả nhóm sau (mặc định là `true` từ TS 6.0):

| Cờ | Bắt lỗi gì |
|---|---|
| `strictNullChecks` | `null` / `undefined` là kiểu riêng, phải kiểm tra trước khi dùng |
| `noImplicitAny` | Tham số không suy ra được kiểu |
| `strictFunctionTypes` | Kiểm tra tham số của kiểu hàm theo contravariance |
| `strictBindCallApply` | Đối số của `bind`, `call`, `apply` |
| `strictPropertyInitialization` | Field của class chưa được gán |
| `noImplicitThis` | `this` bị suy ra là `any` |
| `useUnknownInCatchVariables` | Biến trong `catch` là `unknown` |
| `strictBuiltinIteratorReturn` | Giá trị trả về của iterator built-in là `undefined` thay vì `any` |

Mỗi đoạn dưới đây **hợp lệ khi tắt strict** nhưng lỗi khi bật:

```ts
// noImplicitAny
function double(x) { return x * 2; } // ❌ TS7006

// strictNullChecks
const found = [1, 2, 3].find((n) => n > 5);
found.toFixed(); // ❌ TS18048

// strictPropertyInitialization
class Repo {
  url: string; // ❌ TS2564
}

// strictBindCallApply
const up = (s: string) => s.toUpperCase();
up.call(undefined, 42); // ❌ TS2345

// useUnknownInCatchVariables
try {
  JSON.parse('{');
} catch (e) {
  console.error(e.message); // ❌ TS18046
}
```

```ts
// strictFunctionTypes
type Handler = (x: string | number) => void;
const onlyString = (x: string) => console.log(x.toUpperCase());
const h: Handler = onlyString; // ❌ TS2322
```

> [!tip] Đưa dự án JavaScript cũ lên strict
> Bật dần từng cờ, bắt đầu với `noImplicitAny` rồi `strictNullChecks`. Chỗ chưa sửa được thì dùng `// @ts-expect-error lý do`: khi lỗi được sửa, chính dòng comment này sẽ báo lỗi để bạn xoá, còn `@ts-ignore` thì im lặng mãi.

## 6. Các cờ quan trọng ngoài strict

`strict` **không** gồm các cờ sau.

### noUncheckedIndexedAccess

```ts indexed
const scores: Record<string, number> = { an: 9 };
const s = scores['binh']; // kiểu: number | undefined
s.toFixed(); // ❌ TS18048

const list = [1, 2, 3];
const first = list[0]; // kiểu: number | undefined
```

### exactOptionalPropertyTypes

Phân biệt "không có thuộc tính" với "có thuộc tính mang giá trị `undefined`".

```ts exact
interface Options { retry?: number }
const a: Options = {};
const b: Options = { retry: undefined }; // ❌ TS2375
```

### Các cờ khác

| Cờ | Tác dụng |
|---|---|
| `noImplicitOverride` | Phải ghi `override` khi ghi đè method |
| `noImplicitReturns` | Mọi nhánh của hàm phải `return` giá trị |
| `noFallthroughCasesInSwitch` | Cấm `case` rơi xuống `case` sau |
| `noPropertyAccessFromIndexSignature` | Key từ index signature phải viết `obj['key']` |
| `noUnusedLocals`, `noUnusedParameters` | Báo biến, tham số thừa (ESLint cũng làm được) |
| `verbatimModuleSyntax` | `import`/`export` giữ nguyên như viết; import chỉ lấy kiểu phải có `type` |
| `isolatedModules` | Cấm cú pháp mà công cụ biên dịch từng file không xử lý được |
| `isolatedDeclarations` | Yêu cầu ghi kiểu ở API export để công cụ khác sinh `.d.ts` nhanh |
| `erasableSyntaxOnly` | Cấm cú pháp sinh code (`enum`, parameter properties…) |
| `skipLibCheck` | Bỏ qua kiểm tra file `.d.ts`: nhanh hơn, nhưng có thể giấu lỗi xung đột kiểu |

## 7. TypeScript 6 và 7

### 6.0: đổi mặc định và dọn đồ cũ

| Cờ | Mặc định mới | Trước đó |
|---|---|---|
| `strict` | `true` | `false` |
| `module` | `esnext` | phụ thuộc `target` |
| `target` | `es2025` (trượt theo phiên bản ES mới) | ES5 |
| `types` | `[]` | mọi gói trong `node_modules/@types` |
| `rootDir` | thư mục chứa tsconfig | suy ra từ các file đầu vào |
| `noUncheckedSideEffectImports` | `true` | `false` |
| `libReplacement` | `false` | `true` |

Deprecated ở 6.0 (tạm tắt cảnh báo bằng `"ignoreDeprecations": "6.0"`), **bị xoá ở 7.0**:

| Bỏ | Thay bằng |
|---|---|
| `target: es5`, `downlevelIteration` | Thấp nhất là ES2015; cần ES5 thì dùng công cụ khác |
| `moduleResolution: node` / `node10` / `classic` | `nodenext` hoặc `bundler` |
| `module: amd` / `umd` / `systemjs` / `none` | `esnext`, `preserve`, `nodenext`, `commonjs` |
| `baseUrl` | Viết đường dẫn đầy đủ trong `paths` |
| `outFile` | Bundler |
| `esModuleInterop: false`, `allowSyntheticDefaultImports: false`, `alwaysStrict: false` | Không còn tắt được |
| `module Foo {}` | `namespace Foo {}` |
| `import ... asserts {}` | `import ... with {}` |

```json
// ❌ cấu hình cũ, không dùng được với TS 7
{ "compilerOptions": { "target": "es5", "moduleResolution": "node", "baseUrl": "src" } }

// ✅
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "rootDir": "./src",
    "types": ["node"],
    "paths": { "@app/*": ["./src/*"] }
  }
}
```

Hai lỗi hay gặp nhất khi nâng lên 6: `Cannot find name 'process'` (thêm `"types": ["node"]`) và output nằm sai thư mục như `dist/src/...` (đặt `rootDir`).

### 7.0: compiler viết bằng Go

- Phát hành 07/2026. Vẫn cài bằng gói `typescript`, lệnh vẫn là `tsc`. Logic kiểm tra kiểu được port từ 6.0.
- Chạy song song: `--checkers` (mặc định 4), `--builders` (cho `-b`), `--singleThreaded`.
- **7.0 không có programmatic API.** Công cụ nhúng compiler (template checking của Vue, Svelte, Angular…) ở thời điểm đó vẫn cần TS 6. Gói `@typescript/typescript6` cung cấp lệnh `tsc6` và API 6.0 để chạy song song.
- Template literal type tách chuỗi theo **code point**: ký tự emoji không còn bị cắt đôi.

### 7.1 (12/2026)

- API mới, chia theo entry point (`typescript/sync`, `typescript/async`, `typescript/ast`…).
- `es2026` là giá trị ổn định cho `target` và `lib`.
- Hỗ trợ `import source`, import attributes trong `declare module`.
- Cờ mới `disableDynamicImportExtensionRewriting`, `runExternalCode` (cho content mapper).
- Conditional type phân phối kiểm tra chặt hơn: code dựa vào quan hệ lỏng trước đây có thể báo lỗi mới.

> [!warning] Nâng cấp dự án dùng framework
> Kiểm tra framework đã hỗ trợ phiên bản nào trước khi nâng. Ví dụ hướng dẫn migration của NestJS 12 khuyến nghị `typescript@^6`.

## 8. Chạy TypeScript trực tiếp bằng Node.js

Node.js (ổn định từ 24.12 và 25.2) chạy `.ts` bằng **type stripping**: thay phần kiểu bằng khoảng trắng.

```bash
node app.ts
```

| Điểm cần nhớ | Chi tiết |
|---|---|
| Không type-check | Vẫn phải chạy `tsc --noEmit` |
| Không đọc tsconfig | `paths` không hoạt động; dùng subpath imports `#...` |
| Cú pháp sinh code bị từ chối | `enum`, parameter properties, namespace có giá trị; decorator không parse được |
| Phải ghi đuôi file | `import { x } from './x.ts'` |
| Import kiểu phải có `type` | `import type { User } from './user.ts'` |
| Không chạy `.tsx`, không chạy `.ts` trong `node_modules` | |
| Node 26 đã bỏ `--experimental-transform-types` | Cần đầy đủ tính năng thì dùng `tsx` hoặc build bằng `tsc` |

Cấu hình đi kèm:

```json
{
  "compilerOptions": {
    "noEmit": true,
    "target": "esnext",
    "module": "nodenext",
    "rewriteRelativeImportExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true
  }
}
```

```ts erasable
enum Color { Red } // ❌ TS1294

class User {
  constructor(private name: string) {} // ❌ TS1294
}
```

## 9. Lỗi thường gặp

| Triệu chứng | Nguyên nhân | Cách sửa |
|---|---|---|
| ❌ `Cannot find name 'process'` | `types: []` mặc định | ✅ Cài `@types/node`, thêm `"types": ["node"]` |
| ❌ Chạy được lúc dev, lỗi `Cannot find module '@app/x'` | `paths` không được viết lại trong output | ✅ Dùng subpath imports `#app/*` trong `package.json`, hoặc bundler |
| ❌ Build "thành công" nhưng code sai kiểu vẫn lên production | Bundler chỉ xoá kiểu | ✅ Thêm bước `tsc --noEmit` trong CI |
| ❌ Có lỗi kiểu mà vẫn sinh `.js` | Mặc định vẫn emit | ✅ `noEmitOnError: true` |

## 10. Câu hỏi phỏng vấn

> [!question]- Code TypeScript có kiểm tra kiểu lúc chạy không?
> Không. Kiểu bị xoá khi emit. Dữ liệu từ ngoài (HTTP, file, database) phải validate bằng code runtime.

> [!question]- `tsc` báo lỗi thì file JavaScript có được sinh ra không?
> Mặc định có. Muốn chặn thì bật `noEmitOnError`.

> [!question]- `target` và `lib` khác nhau thế nào?
> `target` quyết định cú pháp sinh ra. `lib` quyết định TypeScript biết những API nào tồn tại. Cả hai đều không thêm polyfill.

> [!question]- TypeScript 7 khác gì TypeScript 6?
> Compiler được port sang Go nên nhanh hơn nhiều và chạy song song. Hệ thống kiểu cơ bản giữ nguyên; các tuỳ chọn deprecated ở 6.0 bị xoá hẳn.

## Tham khảo

- [TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
- [Release notes 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)
- [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
- [Announcing TypeScript 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)
- [Node.js: Modules: TypeScript](https://nodejs.org/api/typescript.html)

Bài sau: [Kiểu cơ bản](02-basic-types.md)
