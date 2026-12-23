---
title: "TypeScript: enum và phương án thay thế"
status: done
---

# TypeScript: enum và phương án thay thế

> [!summary] Tóm tắt 30 giây
> - `enum` đặt tên cho một nhóm hằng số; khác hầu hết tính năng TypeScript, nó **sinh ra object lúc runtime**.
> - Numeric enum có reverse mapping; string enum thì không.
> - Thay thế phổ biến: **union literal** hoặc **object `as const`**, không sinh cú pháp lạ, chạy được với Node type stripping.
> - `const enum` hay gây lỗi khi mỗi file được biên dịch riêng.

## Mục lục

- [1. Numeric enum](#1-numeric-enum)
- [2. String enum](#2-string-enum)
- [3. Enum là union và là kiểu riêng](#3-enum-là-union-và-là-kiểu-riêng)
- [4. const enum](#4-const-enum)
- [5. Phương án thay thế](#5-phương-án-thay-thế)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Numeric enum

```ts
enum Direction { Up, Down, Left, Right }
console.log(Direction.Up, Direction.Right); // 0 3
console.log(Direction[0]); // Up

enum Http { Ok = 200, Created, NotFound = 404 }
console.log(Http.Created); // 201
console.log(Object.keys(Direction).length); // 8
```

Số tăng dần từ giá trị trước. `Direction` lúc runtime là object hai chiều:

```js
var Direction;
(function (Direction) {
    Direction[Direction["Up"] = 0] = "Up";
    // ...
})(Direction || (Direction = {}));
```

Vì thế `Object.keys` trả 8 key chứ không phải 4.

### Flag bit

```ts
enum Perm { None = 0, Read = 1 << 0, Write = 1 << 1, All = Read | Write }
const p: Perm = Perm.Read | Perm.Write;
console.log((p & Perm.Write) !== 0, p === Perm.All); // true true
```

## 2. String enum

```ts
enum Status { Active = 'active', Banned = 'banned' }
console.log(Object.values(Status)); // [ 'active', 'banned' ]

const a: Status = Status.Active;
const b: Status = 'active'; // ❌ TS2322
const s: string = Status.Active;
```

Không có reverse mapping, giá trị đọc được trong log và database. Đổi lại, chuỗi `'active'` không tự gán được vào `Status`; dữ liệu ngoài phải kiểm tra:

```ts
enum Status { Active = 'active', Banned = 'banned' }
const isStatus = (v: unknown): v is Status =>
  Object.values(Status).includes(v as Status);
console.log(isStatus('active'), isStatus('x')); // true false
```

## 3. Enum là union và là kiểu riêng

```ts
enum Kind { A, B }
type Keys = keyof typeof Kind; // kiểu: "A" | "B"

function f(k: Kind) {
  switch (k) {
    case Kind.A: return 'a';
    case Kind.B: return 'b';
    default: { const x: never = k; return x; }
  }
}

const n: Kind = 5; // ❌ TS2322
declare const num: number;
const m: Kind = num;          // vẫn được: number bất kỳ gán vào numeric enum

enum Other { A, B }
const o: Kind = Other.A; // ❌ TS2322
```

`keyof Kind` (không có `typeof`) là key của **số**, không phải tên thành viên.

## 4. const enum

```ts
const enum Level { Low = 1, High = 10 }
const x = Level.High;   // emit thành: const x = 10
console.log(x); // 10
```

Không sinh object, giá trị được chèn thẳng. Nhược điểm:

- Công cụ biên dịch từng file (esbuild, SWC, Babel) không đọc được giá trị từ file khác; `isolatedModules` cấm truy cập ambient `const enum`.
- Thư viện xuất `const enum` trong `.d.ts` dễ lệch phiên bản: giá trị cũ bị chèn cứng vào app.

Không nên xuất `const enum` từ thư viện.

## 5. Phương án thay thế

### Union literal

```ts
type Status = 'active' | 'banned';
const a: Status = 'active';
const b: Status = 'actve'; // ❌ TS2820
```

Không có gì lúc runtime, autocomplete tốt, khớp thẳng với JSON.

### Object as const

Khi cần cả giá trị để duyệt:

```ts
const Status = { Active: 'active', Banned: 'banned' } as const;
type Status = (typeof Status)[keyof typeof Status];   // 'active' | 'banned'

const a: Status = Status.Active;
const b: Status = 'banned';                           // chuỗi thường cũng được
console.log(Object.values(Status)); // [ 'active', 'banned' ]
```

### Mảng as const

```ts
const SIZES = ['S', 'M', 'L'] as const;
type Size = (typeof SIZES)[number]; // kiểu: "S" | "M" | "L"
```

### So sánh

| | `enum` | `const enum` | Union literal | Object `as const` |
|---|---|---|---|---|
| Có object runtime | Có | Không | Không | Có |
| Duyệt giá trị | Được | Không | Không | Được |
| Gán chuỗi thường | Không | Không | Được | Được |
| Chạy với type stripping | Không | Không | Có | Có |
| Đổi tên qua refactor | Tốt | Tốt | Tốt | Tốt |

> [!tip] Khuyến nghị
> Code mới: union literal hoặc `as const`. Dự án đã dùng enum (nhiều code NestJS, TypeORM) thì giữ cho nhất quán, ưu tiên string enum.

## 6. Lỗi thường gặp

```ts
// ❌ lưu numeric enum ngầm định xuống database: chèn thành viên mới là lệch hết số
enum Role { Admin, User }
// ✅ ghi giá trị tường minh
enum Role2 { Admin = 'admin', User = 'user' }
```

```ts erasable
enum A { X } // ❌ TS1294
const B = { X: 0 } as const;   // thay thế chạy được với type stripping
```

## 7. Câu hỏi phỏng vấn

> [!question]- Enum khác union literal thế nào?
> Enum sinh object lúc runtime và là kiểu riêng; union literal chỉ tồn tại lúc compile.

> [!question]- Reverse mapping là gì?
> Numeric enum tra được tên từ giá trị: `Direction[0] === 'Up'`. String enum không có.

> [!question]- Vì sao nhiều người tránh enum?
> Sinh code, không chạy với type stripping, numeric enum nhận số bất kỳ từ biến `number`, `const enum` vướng `isolatedModules`.

## Tham khảo

- [Handbook: Enums](https://www.typescriptlang.org/docs/handbook/enums.html)

Bài trước: [Utility types](08-utility-types.md) · Bài sau: [Module và declaration file](10-modules-declarations.md)
