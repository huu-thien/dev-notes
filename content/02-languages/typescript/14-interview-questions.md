---
title: "TypeScript: câu hỏi phỏng vấn tổng hợp"
status: done
---

# TypeScript: câu hỏi phỏng vấn tổng hợp

> [!summary] Tóm tắt 30 giây
> - Trả lời theo mẫu: định nghĩa ngắn, **vì sao**, ví dụ, đánh đổi.
> - Ba ý xuyên suốt: kiểu bị xoá lúc runtime; structural typing; narrowing theo control flow.
> - Mỗi bài trong phần này còn có câu hỏi riêng ở cuối.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Hệ thống kiểu](#2-hệ-thống-kiểu)
- [3. Generic và biến đổi kiểu](#3-generic-và-biến-đổi-kiểu)
- [4. Đoán kết quả](#4-đoán-kết-quả)
- [5. Tự viết kiểu](#5-tự-viết-kiểu)
- [6. Thực tế dự án](#6-thực-tế-dự-án)

## 1. Nền tảng

> [!question]- TypeScript là gì, lợi ích và cái giá?
> Superset của JavaScript thêm kiểu tĩnh. Được: bắt lỗi sớm, refactor an toàn, autocomplete. Giá: bước build, thời gian học, kiểu phức tạp, không bảo vệ lúc runtime.

> [!question]- Static typing khác dynamic typing?
> Static kiểm tra trước khi chạy dựa trên mã nguồn; dynamic kiểm tra khi giá trị được dùng. TypeScript kiểm tra tĩnh rồi chạy trên runtime động.

> [!question]- Structural và nominal typing?
> Structural: tương thích theo hình dạng. Nominal: theo tên khai báo (Java, C#). TypeScript là structural, trừ class có `private`/`protected`/`#` và `unique symbol`.

> [!question]- Bật `strict` được gì?
> `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes` và các cờ cùng họ. Mặc định bật từ TS 6. Xem [bài cài đặt](01-setup-tsconfig.md#5-họ-cờ-strict).

## 2. Hệ thống kiểu

> [!question]- `any`, `unknown`, `never`?
> `any` tắt kiểm tra. `unknown` nhận mọi thứ nhưng phải narrow. `never` không có giá trị, dùng cho hàm không trả về và exhaustive check.

> [!question]- `interface` và `type`?
> Xem [bảng so sánh](03-interfaces-unions-narrowing.md#2-so-sánh-interface-và-type): merging và `extends` so với union, tuple, mapped, conditional.

> [!question]- Union và intersection?
> `A | B` là một trong hai, chỉ dùng phần chung. `A & B` thoả cả hai.

> [!question]- Narrowing có những cách nào?
> `typeof`, `instanceof`, `in`, so sánh bằng, truthiness, discriminant, type predicate, assertion function.

> [!question]- `enum` hay union literal?
> Union literal không sinh code và khớp JSON. Enum có object runtime. Xem [enum](09-enums.md).

> [!question]- `readonly` và `const`?
> `const` cấm gán lại biến. `readonly` cấm gán lại thuộc tính ở mức kiểu. Cả hai không làm object bất biến sâu.

## 3. Generic và biến đổi kiểu

> [!question]- Generic dùng để làm gì?
> Viết code dùng lại cho nhiều kiểu mà giữ quan hệ kiểu vào ra.

> [!question]- Mapped, conditional, `infer`?
> Mapped lặp qua key. Conditional rẽ nhánh theo quan hệ gán được. `infer` trích một phần kiểu trong conditional.

> [!question]- Covariance, contravariance?
> Output covariant, input contravariant. Array mutable và method parameter là chỗ TypeScript nới lỏng. Xem [variance](06-generics.md#6-variance).

## 4. Đoán kết quả

> [!question]- Có lỗi compile không?
> ```ts
> type P = { x: number };
> const tmp = { x: 1, y: 2 };
> const a: P = tmp;
> const b: P = { x: 1, y: 2 }; // ❌ TS2353
> ```
> Chỉ dòng `b` lỗi: excess property check áp cho object literal trực tiếp.

> [!question]- In ra gì?
> ```ts
> enum E { A, B }
> console.log(Object.keys(E));
> // in: [ '0', '1', 'A', 'B' ]
> ```
> Numeric enum có reverse mapping.

> [!question]- Kiểu của `R`?
> ```ts
> type F<T> = T extends string ? 1 : 2;
> type R = F<string | number | never>; // kiểu: 1 | 2
> type N = F<never>; // kiểu: never
> ```
> Phân phối trên union; union rỗng cho `never`.

> [!question]- Có lỗi không?
> ```ts
> function f(cb: (x: number) => void) {}
> f(() => {});
> f((x: number, y: number) => {}); // ❌ TS2345
> ```
> Ít tham số được, nhiều tham số bắt buộc hơn thì không.

> [!question]- Đoạn nào an toàn?
> ```ts
> const nums: number[] = [];
> const n = nums[0]; // kiểu: number
> ```
> Kiểu nói `number` nhưng giá trị là `undefined`. Bật `noUncheckedIndexedAccess`.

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

## 6. Thực tế dự án

> [!question]- Chuyển dự án JavaScript sang TypeScript thế nào?
> Thêm `tsconfig` với `allowJs`, đổi dần từng file từ tầng ít phụ thuộc nhất, bật từng cờ strict, chặn `any` mới bằng lint, chạy `tsc --noEmit` trong CI.

> [!question]- Type-check chậm thì làm gì?
> Đo bằng `tsc --extendedDiagnostics`, `--generateTrace`. Bật `incremental`, `skipLibCheck`, chia project references, giảm union và kiểu đệ quy lớn, ghi kiểu trả về ở API export. TS 7 nhanh hơn đáng kể.

> [!question]- Nâng lên TS 6/7 cần chú ý gì?
> Mặc định mới (`strict`, `types: []`, `rootDir`), bỏ `es5`, `node10`, `baseUrl`; công cụ dùng compiler API cần kiểm tra tương thích. Xem [TS 6 và 7](01-setup-tsconfig.md#7-typescript-6-và-7).

> [!question]- Đảm bảo API response đúng kiểu?
> Validate bằng schema tại ranh giới, hoặc sinh client từ OpenAPI; test contract. Kiểu viết tay chỉ là lời hứa.

## Tham khảo

- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
- [TypeScript FAQ](https://github.com/microsoft/TypeScript/wiki/FAQ)

Bài trước: [Mẫu và anti-pattern](13-patterns-and-anti-patterns.md)
