---
title: "TypeScript: câu hỏi phỏng vấn tổng hợp"
status: done
---

# TypeScript: câu hỏi phỏng vấn tổng hợp

> [!summary] Tóm tắt
> - Trả lời theo mẫu: định nghĩa ngắn, **vì sao** nó tồn tại, ví dụ có kết quả cụ thể, rồi đánh đổi.
> - Ba ý xuyên suốt: kiểu bị xoá lúc runtime; structural typing; narrowing theo control flow.
> - Các câu hỏi đoán kết quả có trace cụ thể để tự kiểm: đọc code, dự đoán, rồi đối chiếu với `tsc`.
> - Mỗi bài trong phần này còn có câu hỏi riêng ở cuối.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Hệ thống kiểu](#2-hệ-thống-kiểu)
- [3. Generic và conditional type](#3-generic-và-conditional-type)
- [4. Đoán kết quả](#4-đoán-kết-quả)
- [5. Tự viết kiểu](#5-tự-viết-kiểu)
- [6. Thực tế dự án](#6-thực-tế-dự-án)

## 1. Nền tảng

> [!question]- TypeScript là gì, lợi ích và cái giá?
> Superset của JavaScript, thêm hệ thống kiểu tĩnh và compile sang JavaScript. Được: bắt lỗi sớm, refactor an toàn hơn nhờ compiler theo dõi mọi chỗ dùng, autocomplete chính xác. Giá: có bước build, kiểu phức tạp cần học, và không bảo vệ gì lúc runtime vì kiểu bị xoá.

> [!question]- Static typing khác dynamic typing?
> Static kiểm tra trước khi chạy dựa trên mã nguồn. Dynamic kiểm tra khi giá trị được dùng. TypeScript kiểm tra tĩnh, rồi chạy trên runtime động của JavaScript.

> [!question]- Structural và nominal typing?
> Structural: hai kiểu tương thích khi có cùng hình dạng. Nominal: tương thích theo tên khai báo (Java, C#). TypeScript là structural, nhưng class có `private`, `protected` hoặc `#` tạo ra một phần nominal, và `unique symbol` cũng được dùng để tạo kiểu nominal giả.

> [!question]- Bật `strict` được gì?
> Bật một nhóm cờ: `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes`, `useUnknownInCatchVariables` và các cờ cùng họ. Từ TypeScript 6.0, `strict` mặc định là `true` (theo release notes 6.0). Xem [bài cài đặt](01-setup-tsconfig.md#5-họ-cờ-strict).

## 2. Hệ thống kiểu

> [!question]- `any`, `unknown`, `never`?
> `any` tắt kiểm tra: mọi thao tác đều được chấp nhận, và kiểu lây lan sang biến gán từ nó. `unknown` nhận mọi giá trị nhưng không dùng được trước khi narrowing. `never` không có giá trị nào: dùng cho hàm không bao giờ trả về và cho exhaustive check.

> [!question]- `interface` và `type`?
> Xem [bảng so sánh](03-interfaces-unions-narrowing.md#2-so-sánh-interface-và-type). Interface mở rộng được qua declaration merging và dùng `extends`. Type alias biểu diễn được union, tuple, mapped type và conditional type.

> [!question]- Union và intersection?
> `A | B` là một trong hai, nên chỉ truy cập được property chung. `A & B` thoả cả hai, nên có mọi property của cả hai.

> [!question]- Narrowing có những cách nào?
> `typeof`, `instanceof`, toán tử `in`, so sánh bằng (`===`), truthiness, discriminant, type predicate (`v is T`) và assertion function (`asserts v is T`).

> [!question]- `enum` hay union literal?
> Union literal không sinh code và khớp với JSON. Enum sinh object lúc runtime, và numeric enum nhận bất kỳ `number` nào. Xem [enum](09-enums.md).

> [!question]- `readonly` và `const`?
> `const` cấm gán lại biến. `readonly` cấm gán lại property ở mức kiểu. Cả hai không làm object bất biến sâu: `readonly tags: string[]` vẫn cho `push`.

## 3. Generic và conditional type

> [!question]- Generic dùng để làm gì?
> Viết code dùng lại cho nhiều kiểu mà vẫn giữ quan hệ giữa đầu vào và đầu ra. Ví dụ `identity<T>(x: T): T` trả về đúng kiểu được truyền vào, còn `any` thì mất quan hệ đó.

> [!question]- Mapped type, conditional type, `infer`?
> Mapped type lặp qua từng key và sinh property mới. Conditional type rẽ nhánh theo quan hệ gán được (`T extends U ? X : Y`), và phân phối trên union khi `T` là type parameter trần. `infer` trích một phần kiểu trong nhánh `extends`. Xem [utility types](08-utility-types.md).

> [!question]- Covariance và contravariance?
> Kiểu đầu ra (output) là covariant: `Dog[]` gán được cho `Animal[]`. Kiểu đầu vào của callback là contravariant. TypeScript nới lỏng một số trường hợp để giữ tương thích, ví dụ array là mutable nhưng vẫn covariant, và method parameter được kiểm tra bivariant. Xem [variance](06-generics.md#6-variance).

## 4. Đoán kết quả

> [!question]- Có lỗi compile không?
> ```ts
> type P = { x: number };
> const tmp = { x: 1, y: 2 };
> const a: P = tmp;
> const b: P = { x: 1, y: 2 }; // ❌ TS2353
> ```
> Chỉ dòng `b` lỗi. Excess property check chỉ áp cho object literal gán trực tiếp. `tmp` đã là biến có kiểu `{ x: number; y: number }`, nên gán cho `P` là hợp lệ vì nó có đủ `x`.

> [!question]- In ra gì?
> ```ts
> enum E { A, B }
> console.log(Object.keys(E));
> // in: [ '0', '1', 'A', 'B' ]
> ```
> Numeric enum có reverse mapping, nên key là cả tên lẫn số. Đã đối chiếu với output JavaScript của `tsc` (target `es2022`).

> [!question]- Kiểu của `R`?
> ```ts
> type F<T> = T extends string ? 1 : 2;
> type R = F<string | number | never>; // kiểu: 1 | 2
> type N = F<never>; // kiểu: never
> ```
> `F` phân phối trên union: `string` cho `1`, `number` cho `2`, và `never` không thêm gì vào hợp. Với `F<never>`, phép phân phối trên union rỗng cho `never`.

> [!question]- Có lỗi không?
> ```ts
> function f(cb: (x: number) => void) {}
> f(() => {});                       // hợp lệ
> f((x: number, y: number) => {});   // ❌ TS2345
> ```
> Callback được phép nhận ít tham số hơn, nhưng không được đòi nhiều tham số hơn mà caller không cung cấp.

> [!question]- Đoạn nào an toàn?
> ```ts
> const nums: number[] = [];
> const n = nums[0]; // kiểu: number
> ```
> Kiểu nói `number` nhưng giá trị thật là `undefined`, vì index ngoài mảng không báo lỗi mặc định. Bật `noUncheckedIndexedAccess` để kiểu thành `number | undefined`.

## 5. Tự viết kiểu

> [!question]- `MyPick`, `MyExclude`, `MyReturnType`, `MyAwaited`
> ```ts
> type MyPick<T, K extends keyof T> = { [P in K]: T[P] };
> type MyExclude<T, U> = T extends U ? never : T;
> type MyReturnType<T> = T extends (...a: any[]) => infer R ? R : never;
> type MyAwaited<T> = T extends PromiseLike<infer V> ? MyAwaited<V> : T;
>
> type A = MyPick<{ a: 1; b: 2 }, 'a'>; // kiểu: { a: 1 }
> type B = MyExclude<1 | 2, 1>; // kiểu: 2
> type C = MyReturnType<() => string>; // kiểu: string
> type D = MyAwaited<Promise<Promise<number>>>; // kiểu: number
> ```
> `MyAwaited` recursion vì Promise có thể lồng nhau. `MyReturnType` khác bản lib ở chỗ trả về `never` khi không khớp, còn bản lib trả về `any`.

> [!question]- Debounce có kiểu
> ```ts
> function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
>   let timer: ReturnType<typeof setTimeout> | undefined;
>   return (...args: A) => {
>     clearTimeout(timer);
>     timer = setTimeout(() => fn(...args), ms);
>   };
> }
> const save = debounce((id: number) => console.log(id), 10);
> save(1);
> save(2); // in: 2
> ```
> `A` giữ đúng tuple tham số của `fn`, nên `save` có cùng chữ ký với hàm gốc. `save(1)` bị huỷ timer bởi `save(2)` trước khi kịp chạy, nên chỉ `2` được in.

> [!question]- `groupBy` giữ kiểu
> ```ts
> function groupBy<T, K extends PropertyKey>(xs: T[], key: (x: T) => K) {
>   const out: Partial<Record<K, T[]>> = {};
>   for (const x of xs) (out[key(x)] ??= []).push(x);
>   return out;
> }
> const g = groupBy([1, 2, 3], (n) => (n % 2 ? 'odd' : 'even'));
> console.log(g.odd, g.even); // [ 1, 3 ] [ 2 ]
> ```
> `K` được suy ra từ kết quả của callback là `'odd' | 'even'`, nên `g.odd` và `g.even` có kiểu đúng. Dùng `Partial` vì không phải nhóm nào cũng có phần tử.

## 6. Thực tế dự án

> [!question]- Chuyển dự án JavaScript sang TypeScript thế nào?
> Thêm `tsconfig` với `allowJs` để JavaScript và TypeScript cùng biên dịch. Chuyển dần từng file, bắt đầu từ tầng ít phụ thuộc nhất. Bật từng cờ `strict` một, chặn `any` mới bằng lint, và chạy `tsc --noEmit` trong CI để không lùi lại.

> [!question]- Type-check chậm thì làm gì?
> Đo bằng `tsc --extendedDiagnostics` và `--generateTrace` để biết chỗ chậm thật sự. Bật `incremental`, `skipLibCheck`, chia project references, giảm union và kiểu recursion lớn, và ghi kiểu trả về tường minh ở API export. Chưa kiểm chứng việc TypeScript 7 nhanh hơn bao nhiêu trên dự án cụ thể, nên hãy đo trên code thật.

> [!question]- Nâng lên TypeScript 6 và 7 cần chú ý gì?
> Theo release notes 6.0: `strict` mặc định là `true`, `types` mặc định là `[]`, `rootDir` mặc định là thư mục chứa `tsconfig.json`. Các option sau bị bỏ hoặc deprecated: `classic` đã bị bỏ, `node10` deprecated, `target: es5` deprecated, `baseUrl` deprecated, `outFile` bị bỏ. Muốn giữ hành vi cũ, phải khai báo rõ từng cái. Xem [TS 6 và 7](01-setup-tsconfig.md#7-typescript-6-và-7). Công cụ dùng compiler API cũng cần kiểm tra tương thích.

> [!question]- Đảm bảo API response đúng kiểu?
> Validate bằng schema ở ranh giới, hoặc sinh client từ OpenAPI spec. Kiểu viết tay chỉ là lời hứa: nếu server đổi mà kiểu không đổi, compiler không biết. Xem [validate dữ liệu runtime](12-runtime-validation.md).

## Tham khảo

- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
- [Release notes 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)
- [TypeScript FAQ](https://github.com/microsoft/TypeScript/wiki/FAQ)

Bài trước: [Mẫu và anti-pattern](13-patterns-and-anti-patterns.md)
