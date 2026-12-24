---
title: "TypeScript: enum và phương án thay thế"
status: done
---

# TypeScript: enum và phương án thay thế

> [!summary] Tóm tắt
> - `enum` là cú pháp TypeScript **có runtime**: nó sinh ra một object JavaScript khi biên dịch. Gần như mọi tính năng kiểu khác đều bị xoá sạch, còn `enum` thì không.
> - Numeric enum có **reverse mapping** (từ giá trị tra ra tên), nên object có hai chiều key. String enum không có.
> - Numeric enum nhận bất kỳ `number` nào từ biến, nên không thật sự chặn giá trị sai.
> - Thay thế phổ biến: **union literal** hoặc **object `as const`**. Cả hai không sinh code và đi qua được `erasableSyntaxOnly`.
> - `const enum` không sinh object nhưng vỡ khi mỗi file được biên dịch riêng.

## Mục lục

- [1. Numeric enum và object hai chiều](#1-numeric-enum-và-object-hai-chiều)
- [2. String enum](#2-string-enum)
- [3. Enum là union và là kiểu riêng](#3-enum-là-union-và-là-kiểu-riêng)
- [4. const enum](#4-const-enum)
- [5. Vì sao nhiều team tránh enum](#5-vì-sao-nhiều-team-tránh-enum)
- [6. Phương án thay thế](#6-phương-án-thay-thế)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Numeric enum và object hai chiều

```ts
enum Direction { Up, Down, Left, Right }
console.log(Direction.Up, Direction.Right); // 0 3
console.log(Direction[0]); // Up

enum Http { Ok = 200, Created, NotFound = 404 }
console.log(Http.Created); // 201
console.log(Object.keys(Direction).length); // 8
```

Thành viên không có giá trị tường minh lấy số của thành viên trước cộng 1. Thành viên đầu tiên không khai báo là `0`. Vì vậy `Created` là `201`, ngay sau `Ok = 200`.

Trace TypeScript biên dịch `Direction` (JavaScript đã kiểm bằng `tsc` 7.1.2 với target `es2022`, module `commonjs`):

```js
var Direction;
(function (Direction) {
    Direction[Direction["Up"] = 0] = "Up";
    Direction[Direction["Down"] = 1] = "Down";
    Direction[Direction["Left"] = 2] = "Left";
    Direction[Direction["Right"] = 3] = "Right";
})(Direction || (Direction = {}));
```

Từng bước của mỗi dòng bên trong IIFE:

1. `Direction["Up"] = 0` gán key `"Up"` với value `0`. Biểu thức gán có giá trị `0`.
2. `Direction[0] = "Up"` lấy giá trị `0` đó làm key, gán tên `"Up"`.
3. Vì vậy object có cả `Direction.Up === 0` lẫn `Direction[0] === "Up"`. Đó là reverse mapping.

Hệ quả là `Object.keys(Direction)` trả về `['0', '1', '2', '3', 'Up', 'Down', 'Left', 'Right']`, tức 8 key chứ không phải 4. Code nào duyệt `Object.keys` mà không lọc sẽ gặp các key số bất ngờ.

Enum `Perm` dưới đây dùng làm bit flag. Giá trị `Read | Write` là một số mà không cần object riêng:

```ts
enum Perm { None = 0, Read = 1 << 0, Write = 1 << 1, All = Read | Write }
const p: Perm = Perm.Read | Perm.Write;
console.log((p & Perm.Write) !== 0, p === Perm.All); // true true
```

## 2. String enum

String enum mỗi thành viên có giá trị chuỗi tường minh. Không có reverse mapping, nên object chỉ có một chiều. Trace `Status` đã biên dịch:

```js
var Status;
(function (Status) {
    Status["Active"] = "active";
    Status["Banned"] = "banned";
})(Status || (Status = {}));
```

Object chỉ có key `Active` và `Banned`. Không có key `'active'`, nên `Status['active']` là `undefined` lúc runtime.

```ts
enum Status { Active = 'active', Banned = 'banned' }
console.log(Object.values(Status)); // [ 'active', 'banned' ]

const a: Status = Status.Active;
const b: Status = 'active'; // ❌ TS2322: 'active' không gán được cho Status
const s: string = Status.Active;
```

Giá trị gửi qua JSON hay lưu vào database là chuỗi đọc được. Đổi lại, dữ liệu từ bên ngoài không tự khớp với `Status`. Cần một hàm kiểm tra:

```ts
enum Status { Active = 'active', Banned = 'banned' }
const isStatus = (v: unknown): v is Status =>
  Object.values(Status).includes(v as Status);
console.log(isStatus('active'), isStatus('x')); // true false
```

Hàm này đọc `Object.values` mỗi lần gọi và dùng `as` để bỏ qua kiểm tra của `includes`. Với enum lớn, có thể dùng `Set` tạo một lần. Dù vậy, cách này vẫn phải cập nhật tay khi enum đổi, nên lúc đó union literal thường gọn hơn.

## 3. Enum là union và là kiểu riêng

Mỗi enum vừa là một union của các thành viên, vừa là một kiểu có tên riêng:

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
```

Trong `switch`, nhánh `default` về kiểu là `never` nếu đã liệt kê hết thành viên. Đây là exhaustive check, và nó hoạt động vì enum là union hữu hạn.

Có hai chỗ lỏng lẻo cần biết:

```ts
const n: Kind = 5; // ❌ TS2322: 5 không phải thành viên của Kind
declare const num: number;
const m: Kind = num; // hợp lệ: number bất kỳ gán được vào numeric enum

enum Other { A, B }
const o: Kind = Other.A; // ❌ TS2322: Other.A và Kind.A là hai kiểu khác nhau
```

Dòng `const m: Kind = num` không báo lỗi, dù `num` có thể là `99`. Đây là điểm yếu nặng nhất của numeric enum khi dữ liệu đến từ ngoài (JSON, query string, database): kiểu nói là `Kind`, nhưng giá trị thực có thể không thuộc enum.

`keyof Kind` (không có `typeof`) là key của **số**, không phải tên thành viên. Phải dùng `keyof typeof Kind` để lấy `"A" | "B"`.

## 4. const enum

`const enum` không sinh object. Compiler thay mỗi lần truy cập bằng giá trị:

```ts
const enum Level { Low = 1, High = 10 }
const x = Level.High; // emit thành: const x = 10;
console.log(x); // 10
```

Mục đích là tiết kiệm object và truy cập nhanh hơn. Điều kiện để nó hoạt động là compiler phải thấy khai báo `Level` khi biên dịch chỗ dùng. Với các công cụ chỉ biên dịch từng file riêng lẻ (esbuild, SWC, Babel), chúng không có thông tin đó, nên:

- Với `isolatedModules`, TypeScript cấm truy cập `const enum` khai báo ngoài file (ambient).
- Thư viện xuất `const enum` trong `.d.ts` sẽ chèn giá trị cũ vào app. Nếu thư viện đổi giá trị ở phiên bản sau, app không biết vì giá trị đã nằm cứng trong code đã biên dịch.

Vì vậy, không nên xuất `const enum` từ thư viện.

## 5. Vì sao nhiều team tránh enum

Lý do không phải là enum sai, mà là enum tạo ra hành vi khác với phần còn lại của TypeScript:

1. **Enum có runtime.** Đa số tính năng TypeScript chỉ tồn tại lúc compile. Enum thì sinh IIFE như đoạn trace ở mục 1. Cờ `--erasableSyntaxOnly` (có từ TypeScript 5.8, xác minh trên release notes 5.8) cấm các cú pháp có runtime như `enum`, `namespace` có code, parameter properties. Lỗi là `TS1294` khi bật cờ này.
2. **Numeric enum không chặn được số bất kỳ.** `const m: Kind = num` không báo lỗi, đã kiểm chứng ở mục 3.
3. **Reverse mapping gây nhầm.** Object có key số nên dễ lẫn khi duyệt, và `Object.keys` trả về key thừa.
4. **`const enum` không an toàn qua ranh giới file.** Xem mục 4.
5. **Enum không ánh xạ thẳng sang JSON.** String enum thì ổn, numeric enum thì khi serialize chỉ còn số, và người đọc dữ liệu phải biết bảng ánh xạ để hiểu ý nghĩa.

Với dự án đã dùng enum, đổi toàn bộ có thể tốn kém. Cách hợp lý là giữ enum hiện có, và viết code mới bằng union literal hoặc `as const`.

## 6. Phương án thay thế

### Union literal

```ts
type Status = 'active' | 'banned';
const a: Status = 'active';
const b: Status = 'actve'; // ❌ TS2820: có thể bạn muốn 'active'
```

Union literal không có code runtime. Editor gợi ý đúng giá trị, và kiểu khớp thẳng với JSON vì giá trị là chuỗi thường. Đổi lại, không có object để duyệt. Cần danh sách giá trị lúc runtime thì dùng object `as const` hoặc mảng `as const`.

### Object as const

Khi cần cả giá trị để duyệt lẫn kiểu:

```ts
const Status = { Active: 'active', Banned: 'banned' } as const;
type Status = (typeof Status)[keyof typeof Status]; // 'active' | 'banned'

const a: Status = Status.Active;
const b: Status = 'banned'; // chuỗi thường cũng được
console.log(Object.values(Status)); // [ 'active', 'banned' ]
```

`as const` làm các value thành literal và readonly. `typeof Status` lấy kiểu của object, và `[keyof typeof Status]` lấy hợp của mọi value. Đây là một nguồn duy nhất cho cả runtime lẫn kiểu.

### Mảng as const

```ts
const SIZES = ['S', 'M', 'L'] as const;
type Size = (typeof SIZES)[number]; // kiểu: "S" | "M" | "L"
```

Dùng `[number]` để lấy kiểu của phần tử, vì `SIZES` là tuple readonly với các phần tử literal.

### So sánh

| | `enum` | `const enum` | Union literal | Object `as const` |
|---|---|---|---|---|
| Có object runtime | Có | Không | Không | Có |
| Duyệt giá trị lúc runtime | Được | Không | Không | Được |
| Chấp nhận chuỗi thường | Không | Không | Được | Được |
| Chạy với `erasableSyntaxOnly` | Không | Không | Có | Có |
| Truy cập an toàn qua ranh giới file | Có | Không (cần compiler toàn cục) | Có | Có |

> [!tip] Khuyến nghị
> Code mới: dùng union literal khi chỉ cần kiểm tra kiểu, và object `as const` khi cần duyệt giá trị. Dự án đã dùng enum (nhiều code NestJS, TypeORM) thì giữ cho nhất quán, ưu tiên string enum, và không dùng numeric enum cho dữ liệu từ bên ngoài.

## 7. Lỗi thường gặp

```ts
// ❌ numeric enum lưu xuống database: thêm thành viên ở giữa là lệch hết số
enum Role { Admin, User }
// ✅ ghi giá trị tường minh
enum Role2 { Admin = 'admin', User = 'user' }
```

Numeric enum không khai báo giá trị lưu xuống database sẽ gán số theo thứ tự. Chèn `Moderator` vào giữa `Admin` và `User` làm `User` đổi từ `1` thành `2`, và toàn bộ dữ liệu cũ bị hiểu sai. String enum hoặc giá trị tường minh tránh được lỗi này.

```ts erasable
enum A { X } // ❌ TS1294 khi bật erasableSyntaxOnly
const B = { X: 0 } as const;   // thay thế đi qua được erasableSyntaxOnly
```

## 8. Câu hỏi phỏng vấn

> [!question]- Enum khác union literal thế nào?
> Enum sinh object lúc runtime và là kiểu có tên riêng. Union literal chỉ tồn tại lúc compile.

> [!question]- Reverse mapping là gì, và trace nó thế nào?
> Numeric enum tra được tên từ giá trị: `Direction[0] === 'Up'`. Compiler sinh `Direction[Direction["Up"] = 0] = "Up"`: gán hai chiều trong một biểu thức. String enum không có reverse mapping.

> [!question]- Vì sao nhiều người tránh enum?
> Enum có runtime nên không tương thích với `erasableSyntaxOnly`. Numeric enum nhận `number` bất kỳ. `const enum` không an toàn qua ranh giới file và với `isolatedModules`.

> [!question]- Chọn union literal hay enum cho một danh sách trạng thái?
> Union literal nếu chỉ cần kiểm tra kiểu và dữ liệu đi qua JSON. Object `as const` nếu cần duyệt giá trị lúc runtime. Enum khi dự án đã có sẵn và cần nhất quán.

## Tham khảo

- [Handbook: Enums](https://www.typescriptlang.org/docs/handbook/enums.html)
- [Release notes 5.8: erasableSyntaxOnly](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-8.html)

Bài trước: [Utility types](08-utility-types.md) · Bài sau: [Module và declaration file](10-modules-declarations.md)
