---
title: "TypeScript: cài đặt, tsc và tsconfig"
status: done
---

# TypeScript: cài đặt, tsc và tsconfig

> [!summary] Tóm tắt
> - TypeScript = JavaScript + **static type system**. Type chỉ tồn tại lúc compile, và **bị xoá** khi emit ra JavaScript: JS chạy ra không còn dấu vết nào của type.
> - `tsc` làm hai việc **độc lập**: **type-check** (báo lỗi) và **emit** (sinh file). Có lỗi type vẫn sinh `.js` mặc định, trừ khi bật `noEmitOnError`.
> - `strict: true` là mặc định từ TS 6.0. TS 7.0 (phát hành 08/07/2026) là compiler viết bằng Go và xoá hẳn các option đã deprecated ở 6.0. TS 7.1 (17/12/2026) ổn định `es2026` cho `target` và `lib`.
> - Node.js có chế độ **type stripping** chạy được file `.ts` (đã kiểm trên Node.js v26.15.1): bỏ phần type, **không kiểm tra type**, và từ chối các cú pháp sinh code như `enum`.

Các ví dụ trong bài đã được kiểm bằng `tsc` 7.1.2 (cài sẵn trong `web/node_modules`) với các cờ ghi kèm; mã lỗi nào không ghi rõ phiên bản là mã đã được kiểm trên 7.1.2.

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

JavaScript không biết giá trị của một biến thuộc kiểu nào cho đến khi chương trình chạy đến dòng đó. Đoạn sau là một lỗi thường gặp khi dữ liệu từ form hoặc JSON đi vào hàm tính tổng:

```ts
function total(prices: number[]): number {
  return prices.reduce((sum, p) => sum + p, 0);
}
total(['10', '20']); // ❌ TS2322 TS2322
```

Trong JavaScript, `reduce` bắt đầu từ `0`, rồi thực hiện `0 + '10'` thành chuỗi `'010'`, rồi `'010' + '20'` thành `'01020'`. Chương trình không ném lỗi và trả về một chuỗi trong khi hàm khai báo trả về `number`. Lỗi này chỉ lộ ra ở nơi kết quả được dùng, có thể rất xa điểm gốc.

TypeScript đọc chữ ký `prices: number[]` và so sánh từng phần tử của mảng literal với `number` **trước khi chạy**. Mỗi phần tử sai sinh một lỗi `TS2322`, vì vậy có hai dòng lỗi cho hai phần tử `'10'` và `'20'`. Cơ chế chung là: người viết khai báo hợp đồng ở ranh giới (tham số, giá trị trả về), compiler kiểm tra mọi nơi gọi và mọi nơi triển khai với hợp đồng đó.

| Được | Không được |
|---|---|
| Bắt lỗi sai kiểu, sai tên thuộc tính, quên xử lý `null`, trước khi chạy | Không kiểm tra dữ liệu lúc runtime. JSON từ mạng vẫn có thể không đúng hình dạng (xem [validate dữ liệu](12-runtime-validation.md)) |
| Autocomplete, đổi tên an toàn qua các file | Không làm code chạy nhanh hơn: kiểu bị xoá, output gần như giống JavaScript viết tay |
| Kiểu là tài liệu được compiler kiểm chứng, không lạc hậu như comment | Không chứng minh được logic đúng: `a - b` vẫn có thể sai dấu |

Ngữ nghĩa lúc chạy vẫn là của JavaScript. TypeScript không thay đổi cách `==`, `this` hay event loop hoạt động. Kiến thức nền xem phần [JavaScript](../javascript/01-types-values.md).

```mermaid
flowchart LR
    TS["file .ts"] --> P["Parse"]
    P --> C["Type-check<br/>báo lỗi"]
    P --> E["Emit<br/>xoá kiểu, hạ cấp cú pháp"]
    E --> JS["file .js, .d.ts, .map"]
    JS --> R["Node.js / browser"]
```

## 2. Cài đặt và chạy

Cài theo từng dự án để mọi người dùng cùng một phiên bản. Phiên bản ghi trong `package-lock.json` quyết định cách compiler hiểu code, nên không nên dùng `tsc` cài global:

```bash
npm install -D typescript @types/node
npx tsc --version        # Version 7.x
npx tsc --init           # tạo tsconfig.json
```

`@types/node` là gói khai báo kiểu cho API của Node.js như `process`, `Buffer`, `fs`. Nếu thiếu gói này, `process.env` sẽ báo lỗi như ví dụ ở [mục 9](#9-lỗi-thường-gặp).

| Lệnh | Tác dụng |
|---|---|
| `npx tsc` | Biên dịch theo `tsconfig.json` |
| `npx tsc --noEmit` | Chỉ type-check, không sinh file. Dùng trong CI |
| `npx tsc --watch` | Biên dịch lại khi file đổi |
| `npx tsc -p tsconfig.build.json` | Chọn file cấu hình |
| `npx tsc -b` | Build mode cho project references (monorepo) |
| `npx tsc --showConfig` | In cấu hình cuối cùng sau khi `extends` |
| `npx tsc --explainFiles` | Vì sao một file bị đưa vào chương trình (qua `include` hay qua một `import`) |
| `npx tsc --ignoreConfig file.ts` | Biên dịch một file, bỏ qua tsconfig |

> [!warning] `tsc file.ts` trong dự án có tsconfig
> Từ TS 6.0, truyền tên file khi thư mục đang có `tsconfig.json` sẽ báo lỗi `TS5112`: `tsconfig.json is present but will not be loaded if files are specified on commandline`. Bỏ tên file (dùng cấu hình) hoặc thêm `--ignoreConfig`. Đây là lỗi hay gặp khi người quen `tsc` cũ chạy thử một file.

## 3. tsc làm gì

Một lần chạy `tsc` đi qua bốn bước: **parse** (đọc file thành AST), **bind** (ghi nhận khai báo vào symbol table), **check** (suy luận type và kiểm tra quan hệ giữa các type), rồi **emit** (sinh JavaScript, `.d.ts`, source map). Bước check không ảnh hưởng đến emit: khi có lỗi, compiler vẫn có thể ghi file kết quả. Vì vậy một lệnh build có thể "thành công" về file và vẫn thất bại về type.

### Type erasure

Mọi annotation, `interface`, `type`, generic argument, `as`, `satisfies` và non-null `!` đều bị xoá khỏi output. Ví dụ sau đã được `tsc` emit thật (target `es2022`):

```ts
interface User { id: number; name: string }
const greet = (u: User): string => `Hi ${u.name}`;
console.log(greet({ id: 1, name: 'An' })); // Hi An
console.log(typeof greet); // function
```

Output JavaScript là:

```js
const greet = (u) => `Hi ${u.name}`;
```

`interface User` biến mất hoàn toàn, không có object nào đại diện cho nó khi chạy. Từ đó có các hệ quả:

- Không thể viết `if (x instanceof User)` khi `User` là interface. TypeScript báo `TS2693: 'User' only refers to a type, but is being used as a value here`. Muốn kiểm tra lúc runtime phải dùng type guard (xem [type predicate](03-interfaces-unions-narrowing.md#7-type-predicate-và-assertion-function)) hoặc class.
- Không có overload theo kiểu lúc runtime. Hai chữ ký chỉ là hai cách mô tả cùng một hàm JavaScript.
- `as number` không chuyển chuỗi thành số. Với `const val = '10' as unknown as number`, output vẫn là `const val = '10';`, và `val + 1` cho ra `'101'`.

### Những cú pháp không chỉ bị xoá mà còn sinh code

Một số cú pháp TypeScript có nghĩa lúc runtime, nên compiler phải sinh code tương ứng. `enum` là ví dụ rõ nhất. Với `enum Color { Red }`, output có một IIFE gán `Color[Color["Red"] = 0] = "Red"`. Parameter properties (`constructor(private name: string) {}`) được hạ thành một câu lệnh gán `this.name = name`. Namespace có giá trị, `import x = require()` và decorator cũng thuộc nhóm này.

Hệ quả là một lớp công cụ khác (Node type stripping, bộ biên dịch chỉ xoá kiểu) không xử lý được các cú pháp này. Cờ `erasableSyntaxOnly` ([mục 6](#6-các-cờ-quan-trọng-ngoài-strict)) cấm chúng ngay từ đầu.

### Emit không dừng khi có lỗi

Mặc định, `tsc` vẫn ghi file `.js` khi type-check báo lỗi. Đã kiểm bằng một file có `enum` và `let x: number = "a"`: `tsc` in hai lỗi, và `out/a.js` vẫn được tạo ra với `var Color;` và `let x = "a";`. Muốn chặn emit, bật `noEmitOnError: true` (kiểm cùng file: khi bật, không có thư mục `out/`).

### Type-check và emit tách rời

Các công cụ build nhanh như esbuild, SWC, Babel, hay Node type stripping chỉ làm bước xoá kiểu, từng file một, không có thông tin về các file khác. Chúng không biết `User` là interface được import từ đâu, nên không kiểm tra gì. Dự án dùng các công cụ này vẫn cần `tsc --noEmit` trong CI, nếu không lỗi kiểu sẽ được đưa lên production mà không ai biết.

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

Frontend dùng bundler (Vite, Next.js) thường đặt `"module": "preserve"`, `"moduleResolution": "bundler"`, `"noEmit": true` và thêm `"lib": ["es2025", "dom"]`, vì bundler mới là bước emit và việc resolve module theo quy tắc của bundler.

Có ba nhóm cờ ảnh hưởng đến kết quả khác nhau, và nên hiểu mỗi nhóm tác động lên đâu.

**Nhóm đầu vào** (`include`, `exclude`, `files`) quyết định tập file thuộc chương trình. `exclude` chỉ ngăn việc đưa file vào từ `include`; nếu một file khác `import` nó, file đó vẫn được type-check. Đây là lý do `exclude` không dùng để loại file test khỏi build.

**Nhóm output** quyết định JavaScript sinh ra có hình dạng gì:

- `target` là cú pháp JavaScript được sinh. Ví dụ sau được emit với `target: es2019`: một class có private field `#p` và toán tử `??`:

```ts
class K { #p = 1; get p() { return this.#p; } }
const y = (undefined as number | undefined) ?? 2;
```

Với `es2019`, `#p` được hạ thành một `WeakMap` và `??` thành `(_a = undefined) !== null && _a !== void 0 ? _a : 2`. Nếu chạy trên engine đủ mới, code này chậm hơn code gốc và khó đọc hơn, nên `target` nên khớp với môi trường chạy thật.

- `lib` khai báo API nào có sẵn để type-check (`Map`, `Object.hasOwn`, `document`). `lib` không thêm polyfill. Nếu `lib` không có `es2022`, dùng `Object.hasOwn` sẽ báo lỗi kiểu dù runtime có hàm này.
- `module` là định dạng module sinh ra (`commonjs` dùng `require`/`exports`, `esnext` giữ `import`/`export`, `nodenext` theo quy tắc của Node.js theo `package.json`).
- `moduleResolution` là cách tìm file khi `import` (xem [module](10-modules-declarations.md)).
- `declaration` sinh `.d.ts` cho thư viện; `noEmit`, `noEmitOnError` kiểm soát việc có ghi file hay không.

**Nhóm đường dẫn và kiểu toàn cục.** `types` quyết định những gói `@types/*` nào được nạp tự động vào mọi file. Từ TS 6.0 mặc định là `[]`, nên `process` không tồn tại nếu bạn không khai báo `"types": ["node"]`. `rootDir` là gốc cây thư mục để giữ cấu trúc output. Nếu `rootDir` không được ghi rõ, compiler sẽ suy ra từ các file đầu vào; khi file nằm trong `src/` nhưng `rootDir` mặc định là thư mục chứa tsconfig, compiler báo `TS5011` và yêu cầu đặt `rootDir` tường minh. Khi đặt sai, output nằm lệch như `dist/src/...`. `paths` chỉ là alias cho **type-check**: `tsc` không viết lại đường dẫn import trong output, nên runtime vẫn cần bundler hoặc `imports` trong `package.json`.

**Nhóm tái sử dụng.** `extends` inheritance một tsconfig khác; `references` chia monorepo thành các project, mỗi project được build riêng và chỉ build lại khi phụ thuộc đổi.

## 5. Họ cờ strict

`strict: true` bật một nhóm cờ. Mỗi cờ bắt một loại lỗi mà JavaScript cho qua. Từ TS 6.0, `strict` mặc định là `true`. Với `tsc` 7.1.2 và một file không có tsconfig, `function f(x) { return x; }` đã báo `TS7006`, xác nhận mặc định này.

| Cờ | Bắt lỗi gì |
|---|---|
| `strictNullChecks` | `null` và `undefined` không còn nằm trong mọi kiểu. Muốn dùng giá trị có thể là `null`, phải kiểm tra trước (narrowing) |
| `noImplicitAny` | Tham số không có annotation và không suy ra được kiểu sẽ thành `any` một cách ngầm, cờ này báo lỗi |
| `strictFunctionTypes` | Kiểm tra tham số của kiểu hàm theo contravariance (xem [variance](04-functions.md#4-tương-thích-giữa-các-kiểu-hàm)) |
| `strictBindCallApply` | Đối số của `bind`, `call`, `apply` được kiểm theo chữ ký hàm |
| `strictPropertyInitialization` | Field của class phải được gán trong khai báo hoặc constructor |
| `noImplicitThis` | `this` không suy ra được kiểu thì báo lỗi, không bị ngầm thành `any` |
| `useUnknownInCatchVariables` | Biến trong `catch` là `unknown` thay vì `any` |
| `strictBuiltinIteratorReturn` | Giá trị trả về của iterator built-in là `undefined` thay vì `any` |

Mỗi đoạn dưới đây **chạy được khi tắt strict** nhưng báo lỗi khi bật. Cơ chế của từng đoạn khác nhau, nên đọc kèm lỗi:

```ts
// noImplicitAny: tham số không có kiểu, compiler không có thông tin để suy ra
function double(x) { return x * 2; } // ❌ TS7006

// strictNullChecks: find trả về T | undefined, không phải T
const found = [1, 2, 3].find((n) => n > 5);
found.toFixed(); // ❌ TS18048: 'found' is possibly 'undefined'

// strictPropertyInitialization: url không được gán ở đâu cả
class Repo {
  url: string; // ❌ TS2564
}

// strictBindCallApply: call truyền 42 vào tham số kiểu string
const up = (s: string) => s.toUpperCase();
up.call(undefined, 42); // ❌ TS2345

// useUnknownInCatchVariables: e có kiểu unknown, không phải Error
try {
  JSON.parse('{');
} catch (e) {
  console.error(e.message); // ❌ TS18046
}
```

`strictFunctionTypes` là cờ khó hiểu nhất vì lỗi xuất hiện ở chỗ gán hàm, không phải chỗ gọi hàm:

```ts
type Handler = (x: string | number) => void;
const onlyString = (x: string) => console.log(x.toUpperCase());
const h: Handler = onlyString; // ❌ TS2322
```

`Handler` có thể được gọi với `number`. `onlyString` không chấp nhận `number`, nên gán nó vào `Handler` sẽ cho phép một lời gọi không hợp lệ. Lỗi `TS2322` ngăn điều này. Chi tiết chiều của tham số ở [variance](04-functions.md#4-tương-thích-giữa-các-kiểu-hàm).

> [!tip] Đưa dự án JavaScript cũ lên strict
> Bật dần từng cờ, bắt đầu với `noImplicitAny`, sau đó `strictNullChecks`. Chỗ chưa sửa được thì dùng `// @ts-expect-error lý do`: khi lỗi biến mất, chính dòng comment này sẽ báo lỗi để bạn xoá nó. `@ts-ignore` thì im lặng mãi, kể cả khi đã hết lỗi, và cũng không yêu cầu ghi lý do.

## 6. Các cờ quan trọng ngoài strict

`strict` **không** bao gồm các cờ dưới đây. Nhiều cờ trong số này quan trọng hơn cả `strict` với code thực tế, vì chúng bắt đúng lỗi hay gặp khi làm việc với dữ liệu động.

### noUncheckedIndexedAccess

Khi truy cập theo index hoặc key chưa chắc tồn tại, kiểu trả về được thêm `| undefined`:

```ts indexed
const scores: Record<string, number> = { an: 9 };
const s = scores['binh']; // kiểu: number | undefined
s.toFixed(); // ❌ TS18048

const list = [1, 2, 3];
const first = list[0]; // kiểu: number | undefined
```

Không có cờ này, `scores['binh']` có kiểu `number` nhưng giá trị thực là `undefined`. Đây là lỗi `Cannot read properties of undefined` đến từ một kiểu nói dối. Cờ này không đổi runtime, chỉ đổi kiểu khi đọc.

### exactOptionalPropertyTypes

Mặc định, `retry?: number` ngầm chấp nhận cả `retry: undefined`. Cờ này phân biệt "không có thuộc tính" với "có thuộc tính mang giá trị `undefined`", vì JavaScript coi hai trường hợp này khác nhau khi dùng `in`, `Object.keys` hoặc `JSON.stringify`.

```ts exact
interface Options { retry?: number }
const a: Options = {};
const b: Options = { retry: undefined }; // ❌ TS2375
```

### Các cờ khác

| Cờ | Tác dụng và lỗi tiêu biểu |
|---|---|
| `noImplicitOverride` | Phải ghi `override` khi ghi đè method. Thiếu thì `TS4114` |
| `noImplicitReturns` | Hàm có nhánh không `return` và kiểu trả về không chứa `undefined` thì báo `TS2366: Function lacks ending return statement` |
| `noFallthroughCasesInSwitch` | Cấm `case` rơi xuống `case` sau khi không có `break` hoặc `return` |
| `noPropertyAccessFromIndexSignature` | Key lấy từ index signature phải viết `obj['key']`. `dict.foo` báo `TS4111` |
| `noUnusedLocals`, `noUnusedParameters` | Báo biến và tham số không dùng (ESLint cũng làm được) |
| `verbatimModuleSyntax` | `import`/`export` được giữ nguyên lúc emit. Import một interface mà không có `type` báo `TS1484: 'User' is a type and must be imported using a type-only import` |
| `isolatedModules` | Cấm cú pháp mà công cụ biên dịch từng file không xử lý được, ví dụ re-export một type không có `type` |
| `isolatedDeclarations` | Yêu cầu ghi kiểu tường minh ở API export để công cụ khác sinh `.d.ts` mà không cần type-check toàn bộ |
| `erasableSyntaxOnly` | Cấm cú pháp sinh code (`enum`, parameter properties, namespace có giá trị). Lỗi `TS1294` |
| `skipLibCheck` | Bỏ qua kiểm tra file `.d.ts`: nhanh hơn, nhưng có thể giấu lỗi xung đột kiểu giữa các thư viện |

Với `verbatimModuleSyntax`, lý do rõ nhất là runtime. Một `import { User } from './types'` mà `User` chỉ là interface sẽ được giữ nguyên thành lệnh import, và module đích không có export `User` lúc runtime. Vì vậy import kiểu phải viết `import type { User }`, hoặc `import { type User }`. Đã kiểm: viết `import { User }` gây `TS1484`.

## 7. TypeScript 6 và 7

### 6.0: đổi mặc định và dọn đồ cũ

Theo release notes 6.0 trên typescriptlang.org, các mặc định thay đổi như sau:

| Cờ | Mặc định mới | Trước đó |
|---|---|---|
| `strict` | `true` | `false` |
| `module` | `esnext` | phụ thuộc `target` |
| `target` | `es2025` (trượt theo phiên bản ES mới nhất) | ES5 |
| `types` | `[]` | mọi gói trong `node_modules/@types` |
| `rootDir` | thư mục chứa tsconfig | suy ra từ các file đầu vào |
| `noUncheckedSideEffectImports` | `true` | `false` |
| `libReplacement` | `false` | `true` |

Các option sau được deprecated ở 6.0. Có thể tạm tắt cảnh báo bằng `"ignoreDeprecations": "6.0"`, nhưng release notes nói rõ chúng **bị xoá hẳn ở 7.0**:

| Bỏ | Thay bằng |
|---|---|
| `target: es5`, `downlevelIteration` | Thấp nhất là ES2015. Cần ES5 thì dùng công cụ khác |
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

Hai lỗi hay gặp nhất khi nâng lên 6 đều đến từ đổi mặc định. `Cannot find name 'process'` (`TS2591`) xảy ra vì `types` mặc định là `[]`, nên `@types/node` không được nạp. Output nằm sai thư mục như `dist/src/...` xảy ra vì `rootDir` không còn được suy ra từ file đầu vào.

### 7.0: compiler viết bằng Go

Theo bài thông báo ngày 8/7/2026 trên devblogs của Microsoft, TypeScript 7.0 là compiler được port sang Go:

- Vẫn cài bằng gói `typescript`, lệnh vẫn là `tsc`.
- Chạy song song được: `--checkers` (mặc định là 4 worker kiểm tra type), `--builders` (số project chạy song song với `-b`). Bài thông báo không nêu mặc định của `--builders`.
- **7.0 không đi kèm programmatic API.** Các công cụ nhúng compiler (template checking của Vue, Svelte, Angular, và các plugin tương tự) cần API đó nên phải ở lại TypeScript 6 cho đến khi có thay thế.
- Option đã bị xoá thì compiler từ chối hẳn. Đã kiểm với `tsc` 7.1.2: `--target es5` báo `TS5108: Option 'target=ES5' has been removed`, kể cả khi thêm `--ignoreDeprecations 6.0`.
- Template literal type khi suy luận giữ nguyên code point Unicode. Trước đây một emoji như `😀` bị tách thành hai nửa surrogate của UTF-16, nay không còn bị cắt đôi.

### 7.1 (17/12/2026)

Theo bài thông báo 7.1 trên devblogs:

- API được tách thành nhiều entry point: `typescript/sync`, `typescript/async`, `typescript/ast`, `typescript/fs` và các entry khác.
- `es2026` là giá trị ổn định cho `target` và `lib`. Thay đổi quan trọng nằm ở `lib`.
- Cờ mới `--disableDynamicImportExtensionRewriting` tắt việc viết lại phần mở rộng trong dynamic import không phải chuỗi literal, trong khi vẫn giữ việc viết lại cho static import.
- Cờ `--runExternalCode` được yêu cầu để cho phép chạy content mapper, vì content mapper thực chất là một chương trình bên ngoài.
- Conditional type với distributive type parameter được kiểm chặt hơn. Trong một nhánh đã được phân phối, type parameter được coi là một subtype riêng, không liên hệ với các constraint khác. Code dựa vào quan hệ lỏng cũ có thể báo lỗi mới, và cách sửa là bỏ constraint hoặc thêm điều kiện conditional (xem [distributive](07-type-operators.md#distributive)).

> [!warning] Nâng cấp dự án dùng framework
> Kiểm tra framework đã hỗ trợ phiên bản nào trước khi nâng. Một framework có thể pin phiên bản TypeScript của nó, và nâng lên bản mới hơn sẽ gây lỗi trong code sinh ra bởi framework đó.

## 8. Chạy TypeScript trực tiếp bằng Node.js

Node.js có chế độ **type stripping**: đọc file `.ts`, thay phần type bằng khoảng trắng, rồi chạy phần còn lại như JavaScript. Không có type-check, không đọc tsconfig:

```bash
node app.ts
```

Đã kiểm trên Node.js v26.15.1 cục bộ: một file có `interface` và annotation chạy ra đúng output. Với một file có `enum`, Node từ chối bằng lỗi `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX: TypeScript enum is not supported in strip-only mode`. Đây chính là lý do của `erasableSyntaxOnly`: nếu code tuân thủ nó, cùng một source chạy được bằng cả `tsc` lẫn Node.

| Điểm cần nhớ | Chi tiết |
|---|---|
| Không type-check | Vẫn phải chạy `tsc --noEmit` |
| Không đọc tsconfig | `paths` không hoạt động; dùng subpath imports `#...` trong `package.json` |
| Cú pháp sinh code bị từ chối | `enum`, parameter properties, namespace có giá trị; decorator không được parse |
| Phải ghi đuôi file | `import { x } from './x.ts'` (với tsconfig có `rewriteRelativeImportExtensions`, `tsc` chấp nhận và không cần đổi đuôi khi build) |
| Import kiểu phải có `type` | `import type { User } from './user.ts'` |
| Không chạy `.tsx` | Chỉ `.ts`, và không chạy file `.ts` trong `node_modules` |

Cấu hình đi kèm để cùng một code qua được cả `tsc` lẫn Node:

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

Cờ `rewriteRelativeImportExtensions` được tsc 7.1.2 nhận diện (không báo "unknown option"). Với `module: nodenext`, file `.ts` chỉ được coi là ES module khi `package.json` của dự án có `"type": "module"`; nếu không, `verbatimModuleSyntax` sẽ báo `TS1295` và `TS1287` vì file được hiểu là CommonJS.

Ví dụ sau đây là đúng: class có parameter property và enum đều bị `erasableSyntaxOnly` từ chối.

```ts erasable
enum Color { Red } // ❌ TS1294

class User {
  constructor(private name: string) {} // ❌ TS1294
}
```

## 9. Lỗi thường gặp

| Triệu chứng | Nguyên nhân | Cách sửa |
|---|---|---|
| ❌ `Cannot find name 'process'` (TS2591) | `types: []` là mặc định từ TS 6.0, nên `@types/node` không được nạp | ✅ Cài `@types/node`, thêm `"types": ["node"]` |
| ❌ Chạy được lúc dev, lỗi `Cannot find module '@app/x'` | `paths` không được viết lại trong output | ✅ Dùng subpath imports `#app/*` trong `package.json`, hoặc bundler |
| ❌ Build "thành công" nhưng code sai kiểu vẫn lên production | Bundler chỉ xoá kiểu, không type-check | ✅ Thêm bước `tsc --noEmit` trong CI |
| ❌ Có lỗi kiểu mà vẫn sinh `.js` | Mặc định `noEmitOnError` là `false` | ✅ Bật `noEmitOnError: true` |
| ❌ Output nằm trong `dist/src/...` | `rootDir` không được đặt, nên mặc định là thư mục chứa tsconfig | ✅ Đặt `rootDir: "./src"` |

## 10. Câu hỏi phỏng vấn

> [!question]- Code TypeScript có kiểm tra kiểu lúc chạy không?
> Không. Kiểu bị xoá khi emit, JavaScript chạy ra không còn thông tin về interface hay annotation. Dữ liệu từ ngoài (HTTP, file, database) phải validate bằng code runtime.

> [!question]- `tsc` báo lỗi thì file JavaScript có được sinh ra không?
> Mặc định có. `noEmitOnError` mặc định là `false`, nên emit vẫn chạy. Bật `noEmitOnError` để chặn.

> [!question]- `target` và `lib` khác nhau thế nào?
> `target` quyết định cú pháp sinh ra: `#field` được hạ thành `WeakMap` khi target thấp hơn ES2022. `lib` quyết định TypeScript biết những API nào tồn tại lúc type-check. Cả hai đều không thêm polyfill.

> [!question]- Tại sao `enum` không chạy được với Node type stripping?
> Vì `enum` có nghĩa lúc runtime: compiler phải sinh object và các phép gán. Type stripping chỉ xoá phần type, nên không biết sinh code nào. Node từ chối với `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`.

> [!question]- TypeScript 7 khác gì TypeScript 6?
> Compiler được port sang Go nên nhanh hơn và có `--checkers` chạy song song. TS 7.0 không có programmatic API, nên các công cụ nhúng compiler cần ở lại TS 6. Các option deprecated ở 6.0 bị xoá hẳn.

## Tham khảo

- [TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
- [Release notes 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)
- [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
- [Announcing TypeScript 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)
- [Node.js: Modules: TypeScript](https://nodejs.org/api/typescript.html)

Bài sau: [Kiểu cơ bản](02-basic-types.md)
