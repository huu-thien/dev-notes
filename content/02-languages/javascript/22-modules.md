---
title: "Module: ESM và CommonJS"
status: done
---

# Module: ESM và CommonJS

> [!summary] Tóm tắt
> - **ESM** (`import`/`export`) là chuẩn ngôn ngữ: khai báo phụ thuộc **tĩnh**, link trước khi chạy, binding **sống**, luôn strict.
> - **CommonJS** (`require`/`module.exports`) là hệ của Node trước ESM: nạp **đồng bộ**, phụ thuộc xác định lúc chạy, export là object thường được gán dần.
> - Module chỉ được evaluate **một lần** rồi cache, nên module là singleton tự nhiên trong một process.
> - Phụ thuộc vòng lộ ra khác nhau: ESM ném `ReferenceError` khi đọc quá sớm, CJS âm thầm cho `undefined`.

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

Trước module, mọi `<script>` trên trang chia sẻ một global scope. Hai file cùng khai báo `const config` sẽ đụng nhau ngay khi chạy; thứ tự nạp phải được người viết nhớ bằng tay (script A phải đứng trước script B vì B dùng biến của A). Không có chỗ nào khai báo "file này cần gì", nên không có công cụ nào biết trước đồ thị phụ thuộc.

Module giải quyết hai việc: mỗi file có scope riêng (chỉ `export` mới lộ ra ngoài), và phụ thuộc được khai báo tường minh bằng `import`. IIFE (bọc trong hàm gọi ngay), AMD và UMD là các cách xoay xở trước khi có chuẩn. IIFE tạo scope nhưng không khai báo phụ thuộc; AMD và UMD khai báo phụ thuộc nhưng phải chạy trong loader riêng hoặc có hai nhánh code.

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

Named export có tên cố định, và tên đó là khóa để so khớp lúc link. Default export không có tên trong module đích: người import tự đặt tên, nên hai nơi có thể đặt hai tên khác nhau cho cùng một giá trị, gây khó tìm kiếm khi refactor.

| | Named export | Default export |
|---|---|---|
| Số lượng | Nhiều | Một |
| Tên khi import | Phải khớp (đổi bằng `as`) | Tự đặt |
| Autocomplete, refactor | Tốt | Kém hơn |
| Tree shaking | Tốt | Phụ thuộc cách viết |

## 3. ESM hoạt động thế nào

ESM chạy qua ba pha tách biệt, và sự tách này là lý do ESM khác CommonJS về bản chất:

```mermaid
flowchart LR
    A["1. Parse và nạp toàn bộ đồ thị"] --> B["2. Link: nối import với export"]
    B --> C["3. Evaluate: chạy từ lá lên gốc"]
```

Ở pha 1, engine đọc file, tìm mọi `import`/`export`, rồi tải các module được import (recursion). Mỗi module được ghi vào module map theo URL đã resolve, nên cùng một URL không bao giờ tải hai lần. Ở pha 2 (link), mỗi tên được import được nối với binding của module xuất. Lúc này chưa có dòng code nào chạy, và nếu `import { foo }` không tìm thấy `foo` trong export thì lỗi báo ngay, trước khi code chạy. Ở pha 3 (evaluate), các module được chạy theo thứ tự phụ thuộc, từ lá (module không import gì) đến gốc.

Vì `import`/`export` chỉ nằm ở top-level và đường dẫn là chuỗi cố định, công cụ biết toàn bộ đồ thị trước khi chạy. Đây là nền của **tree shaking**: bundler thấy export nào không được import ở đâu, và loại bỏ code đó. `import` được hoisting: nó được xử lý trước mọi code khác trong module.

**Live binding**: bên import không nhận một bản sao giá trị, mà thấy binding của module xuất. Khi module xuất đổi biến, bên import thấy giá trị mới.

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

`count` ở bên import là binding chỉ đọc. Gán lại là lỗi, vì quyền ghi thuộc về module xuất. Kết quả này đã được chạy trên Node 26.15.1: in `0`, `1`, rồi `TypeError: Assignment to constant variable.`

## 4. CommonJS

CommonJS nạp module bằng `require()` đồng bộ: gọi `require` là dừng code, đọc file, chạy file, rồi trả về `module.exports`. Phù hợp với server vì file đọc từ đĩa nhanh và không cần tải mạng. Trên trình duyệt thì không phù hợp, vì mỗi `require` sẽ chặn luồng để chờ mạng.

```js
// math.cjs
const PI = 3.14159;
module.exports = { PI, add: (a, b) => a + b };

// main.cjs
const { add } = require('./math.cjs');
```

Node bọc mỗi file trong một hàm với năm tham số `(exports, require, module, __filename, __dirname)`. Đó là lý do `__dirname` có sẵn mà không khai báo. `exports` chỉ là biến trỏ tới `module.exports` lúc bắt đầu; gán lại biến `exports` không đổi thứ được trả về.

```js
console.log(exports === module.exports); // true
exports.a = 1;                    // ✅ thêm vào object xuất
console.log(module.exports.a); // 1
exports = { b: 2 };               // ❌ chỉ đổi biến cục bộ
console.log(module.exports.b); // undefined
```

`require` trả về giá trị tại thời điểm đó, không phải binding. Khi destructure, bạn chép giá trị nguyên thủy ra một biến riêng, và biến đó không cập nhật theo nữa:

```js
const mod = { count: 0, inc() { mod.count++; } };   // đóng vai module.exports
const { count, inc } = mod;
inc();
console.log(count, mod.count); // 0 1
```

Đây chính là lý do CJS không có live binding. Với ESM, cùng một đoạn code (`import { count }`) sẽ thấy `1`.

## 5. So sánh

| | ESM | CommonJS |
|---|---|---|
| Cú pháp | `import` / `export` | `require` / `module.exports` |
| Phân tích phụ thuộc | Tĩnh (trước khi chạy) | Động (lúc chạy, `require` có thể nằm trong `if`) |
| Nạp | Bất đồng bộ (có thể tải qua mạng) | Đồng bộ |
| Binding | Sống, chỉ đọc | Giá trị chép tại thời điểm đọc |
| Strict mode | Luôn | Tùy (sloppy mặc định) |
| `this` top-level | `undefined` | `module.exports` |
| Đường dẫn thư mục hiện tại | `import.meta.dirname` (Node 20.11+ và 21.2+, chưa kiểm chứng lại) | `__dirname` |
| Tree shaking | Tốt | Khó, vì `require` có thể động |

## 6. Module trong Node

Node cần biết một file là ESM hay CJS. Với `.mjs` và `.cjs`, phần mở rộng quyết định. Với `.js`, Node đọc trường `"type"` trong `package.json` gần nhất: `"module"` thì là ESM, `"commonjs"` hoặc không khai báo thì là CJS.

| File | Loại |
|---|---|
| `.mjs` | ESM |
| `.cjs` | CommonJS |
| `.js` | Theo `"type"` trong `package.json` gần nhất (`"module"` hoặc `"commonjs"`) |

Hai hệ quả thực tế. Thứ nhất, ESM yêu cầu **đuôi file đầy đủ** trong đường dẫn tương đối: `import './math'` không chạy được, phải là `./math.mjs` hoặc `./math.js`. Lý do là resolver của ESM không đoán đuôi file, khác với `require`. Thứ hai, khi import CJS từ ESM, `module.exports` trở thành default export. Named export được dò tĩnh bằng phân tích cú pháp CJS, nên không phải lúc nào cũng có; code CJS dùng `exports.x = ...` dễ được nhận hơn code gán động.

`require(esm)` cho phép CJS nạp ESM đồng bộ. Trên Node 26.15.1 cục bộ, `require('./esm-mod.mjs')` trả về `42` khi module không có top-level await. Nếu module có top-level await, `require` ném lỗi `ERR_REQUIRE_ASYNC_MODULE`, vì không có cách nào đồng bộ để chờ promise. Theo tài liệu Node, tính năng này được bật mặc định từ Node 22.12 và 23.0 và không còn thử nghiệm từ 25.4; chưa kiểm chứng lại trên các bản đó trong phiên này.

`package.json` khai báo điểm vào của package bằng `exports`, và đây cũng là nơi che giấu file nội bộ:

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

Với `exports` này, người dùng chỉ import được `lib` và `lib/utils`; `lib/internal/x.js` bị chặn. Cẩn thận với **dual package hazard**: ship cả bản CJS lẫn bản ESM của cùng một thư viện, một ứng dụng có thể nạp cả hai (một phần qua `require`, một phần qua `import`). Mỗi bản có state riêng, nên `instanceof` và singleton sai, class từ bản này không phải class của bản kia.

## 7. Dynamic import và top-level await

`import()` là một hàm trả Promise, gọi được ở bất kỳ đâu, kể cả trong CJS. Nó được dùng cho code splitting (chỉ tải phần code khi cần) và nạp có điều kiện. Vì là hàm, đường dẫn có thể là biến.

```js
(async () => {
  const name = 'node:path';
  const { basename } = await import(name);
  console.log(basename('/a/b.txt')); // b.txt
  console.log((await import(name)) === (await import(name))); // true
})();
```

Hai lần `import()` cùng URL trả về cùng một namespace object, vì module map đã có module đó. Chạy lại module không xảy ra.

**Top-level await** (ES2022, chỉ ESM): `await` đứng ngoài hàm trong module. Module cha đợi module con có top-level await xong rồi mới evaluate các module phụ thuộc vào nó. Nó chặn việc evaluate của đồ thị phụ thuộc, không chặn event loop.

```js
// config.mjs
export const config = await loadConfig();
```

Hệ quả: module có top-level await không thể bị `require` (xem mục 6). Nếu bạn viết một thư viện CJS-compatible, tránh top-level await ở điểm vào.

**Import attributes** (ES2025) khai báo loại tài nguyên khi import, ví dụ JSON. Không có attribute `type: 'json'` thì Node từ chối, vì không muốn coi một file bất kỳ là JSON:

```js
import data from './data.json' with { type: 'json' };
const mod = await import('./data.json', { with: { type: 'json' } });
```

Đã chạy trên Node 26.15.1: `import data from './data.json' with { type: 'json' }` đọc được `data.x`. `import defer` (hoãn evaluate tới lần dùng đầu tiên) vẫn là đề xuất, chưa nằm trong chuẩn; chưa kiểm chứng trạng thái hiện tại của đề xuất này.

## 8. Browser và bundler

Trình duyệt nạp ESM bằng `<script type="module">`. Thuộc tính này làm script mặc định **defer** (chạy sau khi HTML parse xong), chạy ở chế độ strict, và tải file theo CORS. Vì vậy `<script type="module">` tự động an toàn với thứ tự nạp, nhưng đòi hỏi server trả đúng header và chặn `file://`.

```html
<script type="module" src="main.js"></script>
<script type="importmap">
  { "imports": { "lodash-es": "/vendor/lodash.js" } }
</script>
```

Import map là bảng ánh xạ tên package sang URL. Không có nó, `import 'lodash-es'` trong trình duyệt không resolve được, vì trình duyệt không có cơ chế `node_modules`. Import map cho phép viết tên package như trong Node mà không cần bundler.

Bundler (Vite, webpack, esbuild, Rollup) đọc đồ thị, gộp module, chia chunk, và tree shake. Để tree shaking hiệu quả, cần ba điều. Dùng ESM, vì CJS không cho phép phân tích tĩnh đầy đủ. Tránh side effect ở top-level (ví dụ gọi `console.log` hay gán biến global khi import): bundler không dám xóa code có thể có side effect. Khai báo `"sideEffects": false` trong `package.json` khi package thật sự không có side effect, để bundler loại được cả module không dùng đến.

File *barrel* (`index.js` re-export tất cả) là dạng hay gặp làm mất tree shaking. Khi một component import một tên từ barrel, bundler có thể kéo theo cả các module khác nếu package khai báo side effect hoặc cấu trúc re-export không rõ ràng. Import trực tiếp từ file con thường gọn hơn.

## 9. Phụ thuộc vòng

Phụ thuộc vòng là khi A import B và B import A. Điều xảy ra phụ thuộc vào thứ tự evaluate và loại module:

```js
// a.mjs
import { b } from './b.mjs';
export const a = 'A';
export const useB = () => b;

// b.mjs
import { a } from './a.mjs';
try { console.log(a); } catch (e) { console.log(e.constructor.name, e.message); }
export const b = 'B';

// main.mjs
import { a, useB } from './a.mjs';
console.log(a, useB());
// in ra: ReferenceError Cannot access 'a' before initialization | A B
```

Trong ESM, `main` import `a`, nên `a` được link trước; khi `b` chạy, `a` đã nằm trong vùng TDZ (chưa khởi tạo). Đọc `a` lúc đó ném `ReferenceError`. Nhưng `useB` là hàm, và `b` chỉ được đọc bên trong hàm đó, sau khi mọi module đã evaluate xong, nên `useB()` trả về `'B'` bình thường. Quy tắc: đọc binding trực tiếp ở top-level trong vòng sẽ lỗi; đọc bên trong hàm gọi sau thì ổn.

CJS có hành vi khác. Khi `ca2.cjs` gọi `require('./cb2.cjs')` trước khi gán `exports.a`, `cb2.cjs` nhận `module.exports` đang dở dang, nên `a` là `undefined` và không có lỗi. Node còn cảnh báo `Accessing non-existent property 'a' of module exports inside circular dependency`. Kết quả là lỗi âm thầm, phát hiện muộn hơn nhiều.

Cách sửa tốt nhất là tách phần dùng chung sang module thứ ba để không còn vòng: `a` và `b` cùng import `shared.mjs`. Đừng dựa vào thứ tự import để vòng chạy đúng; thứ tự đó thay đổi khi refactor.

## 10. Câu hỏi phỏng vấn

> [!question]- ESM khác CommonJS ở điểm nào quan trọng nhất?
> Về cơ chế: ESM khai báo phụ thuộc tĩnh và link trước khi chạy, nên có live binding và tree shaking; CJS phụ thuộc động, nạp đồng bộ, và export là object được gán dần, nên giá trị được chép tại thời điểm đọc.

> [!question]- Module bị import nhiều lần có chạy lại không?
> Không. Module map cache theo URL đã resolve (ESM), hoặc theo đường dẫn file đã resolve (CJS). Vì vậy module là singleton trong một process; hai bản cài khác nhau của cùng một package có hai đường dẫn khác nhau và sẽ là hai singleton.

> [!question]- Tree shaking cần điều kiện gì?
> Import/export phải tĩnh để bundler biết export nào được dùng, và code không có side effect ở top-level để bundler dám xóa. Khai báo `"sideEffects": false` giúp bundler xóa cả module không dùng.

> [!question]- Vì sao `import` không được viết trong `if`?
> Vì `import` phải được phân tích trước khi chạy để link. Muốn nạp có điều kiện, dùng `import()` trả Promise.

## Tham khảo

- [MDN: JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
- [Node.js: ECMAScript modules](https://nodejs.org/api/esm.html)
- [Node.js: CommonJS modules](https://nodejs.org/api/modules.html)

---

- Trước đó: [async/await và concurrency](21-async-await-concurrency.md)
- Tiếp theo: [Bộ nhớ và GC](23-memory-gc.md)
