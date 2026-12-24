---
title: "TypeScript: decorators (chuẩn mới và experimental)"
status: done
---

# TypeScript: decorators (chuẩn mới và experimental)

> [!summary] Tóm tắt
> - Decorator là **hàm** gắn bằng `@` vào class hoặc thành viên để bọc, thay thế hoặc ghi chú. Nó chạy **một lần khi class được định nghĩa**, không chạy mỗi lần gọi method.
> - Có **hai hệ khác nhau**. Hệ chuẩn (decorator của TC39, mặc định từ TypeScript 5.0) có chữ ký `(value, context)`. Hệ `experimentalDecorators` (cũ, bật bằng cờ) có chữ ký `(target, key, descriptor)`.
> - NestJS, TypeORM và nhiều framework cũ dựa trên hệ `experimentalDecorators` kèm `emitDecoratorMetadata`.
> - Hai hệ không tương thích: decorator viết cho hệ này không chạy đúng ở hệ kia, và có thể không biên dịch được.

## Mục lục

- [1. Hai hệ decorator](#1-hai-hệ-decorator)
- [2. Decorator chuẩn](#2-decorator-chuẩn)
- [3. Decorator factory và thứ tự chạy](#3-decorator-factory-và-thứ-tự-chạy)
- [4. addInitializer, accessor, class](#4-addinitializer-accessor-class)
- [5. Decorator experimental](#5-decorator-experimental)
- [6. Metadata và dependency injection](#6-metadata-và-dependency-injection)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Hai hệ decorator

Decorator là cú pháp `@expr` đặt trước class, method, property, accessor hoặc tham số. Vấn đề mà nó giải quyết: muốn thêm hành vi (log, kiểm tra quyền, đăng ký route) vào nhiều chỗ mà không sửa thân hàm từng chỗ. Decorator là cách khai báo hành vi đó ngay tại định nghĩa.

Hệ thống cũ được viết theo một bản nháp cũ của đề xuất TC39. Nó cần cờ `experimentalDecorators` và có các tính năng riêng như parameter decorator và `emitDecoratorMetadata`. Từ TypeScript 5.0, hệ chuẩn được bật mặc định, và được biên dịch khác hẳn. Theo release notes 5.0, hai hệ có chữ ký và quy tắc type-check khác nhau đủ lớn để decorator của hệ này không chạy được ở hệ kia.

| | Chuẩn (TC39, TS 5.0+) | `experimentalDecorators` (cũ) |
|---|---|---|
| Cần cờ | Không | `"experimentalDecorators": true` |
| Chữ ký | `(value, context)` | `(target, key, descriptor)` |
| Parameter decorator | **Không** (báo `TS1206`) | Có |
| `emitDecoratorMetadata` | Không (xem bên dưới) | Có |
| Dùng bởi | Code và thư viện mới | NestJS, TypeORM và nhiều framework đời cũ |

Đã kiểm chứng trên `tsc` 7.1.2 của repo: bật `emitDecoratorMetadata` mà không có `experimentalDecorators` báo `TS5052`. Release notes 5.0 nói đề xuất chuẩn không tương thích với `--emitDecoratorMetadata`. Vì vậy hai tuỳ chọn này đi cùng nhau với hệ cũ.

> [!warning] Chạy trực tiếp bằng Node
> Node type stripping chỉ xoá kiểu, không biến đổi cú pháp. Decorator cần công cụ biên dịch (`tsc`, SWC, esbuild...) để sinh JavaScript trước khi chạy.

## 2. Decorator chuẩn

Mọi decorator chuẩn có chữ ký chung `(value, context)`. `value` là thứ đang được decorate, `context` là object mô tả nó. `context` có các trường `kind`, `name`, `static`, `private`, `access`, `addInitializer` và `metadata`, tuỳ loại.

| `kind` | `value` nhận được | Giá trị trả về |
|---|---|---|
| `class` | Class | Class thay thế, hoặc `undefined` |
| `method` | Hàm | Hàm thay thế, hoặc `undefined` |
| `getter`, `setter` | Hàm get hoặc set | Hàm thay thế |
| `field` | `undefined` | Hàm nhận giá trị khởi tạo và trả giá trị mới |
| `accessor` | `{ get, set }` | `{ get?, set?, init? }` |

### Method decorator

Trace `log` trên `Calculator.add`:

1. Lúc class được định nghĩa, runtime gọi `log(add, context)` với `context.kind === 'method'` và `context.name === 'add'`.
2. `log` trả về một hàm mới. Hàm này thay thế `add` trên prototype.
3. Khi `new Calculator().add(1, 2)` chạy, hàm mới in dòng gọi, gọi `method.call(this, ...args)` (tức hàm gốc), in kết quả, rồi trả về.

```ts
function log<This, A extends unknown[], R>(
  method: (this: This, ...args: A) => R,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: A) => R>,
) {
  return function (this: This, ...args: A): R {
    console.log(`gọi ${String(context.name)}(${args.join(', ')})`);
    const result = method.call(this, ...args);
    console.log(`kết quả: ${result}`);
    return result;
  };
}

class Calculator {
  @log
  add(a: number, b: number): number { return a + b; }
}

new Calculator().add(1, 2);
// in: gọi add(1, 2)
// in: kết quả: 3
```

Phải dùng `function` thường và `method.call(this, ...)`. Arrow function không có `this` riêng, nên `this` trong wrapper sẽ không phải instance đang gọi method. Đây là lỗi hay gặp, xem mục 7.

### Field decorator

Field decorator không nhận giá trị của property mà nhận `undefined`. Nó trả về một hàm, và hàm đó được gọi một lần với giá trị khởi tạo:

```ts
function double(_: undefined, context: ClassFieldDecoratorContext) {
  return (initial: number) => initial * 2;
}
class Box { @double size = 5; }
console.log(new Box().size); // 10
```

Field decorator chỉ biến đổi **giá trị khởi tạo**. Sau đó `size` vẫn là property thường, gán lại không bị chặn. Muốn chặn hoặc biến đổi mỗi lần gán, dùng `accessor`, xem mục 4.

## 3. Decorator factory và thứ tự chạy

Decorator factory là hàm nhận tham số và trả về decorator. Cú pháp `@trace('ngoài')` thực chất là gọi `trace('ngoài')` trước, rồi dùng kết quả làm decorator.

```ts
function trace(label: string) {
  console.log('tạo', label);
  return (value: Function, context: ClassMethodDecoratorContext) => {
    console.log('áp', label);
  };
}

class A {
  @trace('ngoài')
  @trace('trong')
  run() {}
}
// in: tạo ngoài
// in: tạo trong
// in: áp trong
// in: áp ngoài
```

Hai pha tách biệt. Pha **đánh giá** (biểu thức sau `@`) chạy từ trên xuống: `trace('ngoài')` chạy trước, rồi `trace('trong')`. Pha **áp dụng** (decorator được gọi với `value` và `context`) chạy từ dưới lên, giống `f(g(x))`: `trong` áp trước, rồi `ngoài` bọc kết quả của nó.

Output cho thấy decorator chạy lúc class được định nghĩa. Dòng `áp` in ra trước khi có instance nào được tạo.

## 4. addInitializer, accessor, class

`context.addInitializer` đăng ký một hàm chạy đúng một lần lúc khởi tạo. Với method, hàm đó chạy mỗi khi instance được tạo, nên đây là chỗ phù hợp để gắn `this` cho method:

```ts
function bound<This, V extends (this: This, ...args: any[]) => any>(
  method: V,
  context: ClassMethodDecoratorContext<This, V>,
) {
  context.addInitializer(function (this: This) {
    (this as any)[context.name] = method.bind(this);
  });
}
```

`accessor` là property có get và set sinh tự động. Decorator `accessor` nhận `target` chứa `get` và `set` gốc, và trả về object thay thế. Đây là cách chặn gán lại:

```ts
function positive<This>(
  target: ClassAccessorDecoratorTarget<This, number>,
  context: ClassAccessorDecoratorContext<This, number>,
): ClassAccessorDecoratorResult<This, number> {
  return {
    set(v) {
      if (v <= 0) throw new RangeError(`${String(context.name)} phải dương`);
      target.set.call(this, v);
    },
  };
}
```

Decorator cấp class nhận class và chạy một lần khi class được định nghĩa:

```ts
const registry: string[] = [];
function register(_: Function, context: ClassDecoratorContext) {
  registry.push(context.name!);
}

@register
class Product {
  name = 'Trà';
  @positive accessor price = 10;
  @bound label() { return `${this.name}: ${this.price}`; }
}

const p = new Product();
const fn = p.label;
console.log(fn()); // Trà: 10
try { p.price = -1; } catch (e) { console.log((e as Error).message); } // in: price phải dương
console.log(registry); // [ 'Product' ]
```

`fn = p.label` tách method khỏi instance, nhưng `bound` đã gắn `this`, nên `fn()` vẫn trả về `'Trà: 10'`. Nếu bỏ `@bound`, `fn()` sẽ ném lỗi vì `this` là `undefined`.

## 5. Decorator experimental

Đây là hệ NestJS và nhiều framework cũ dùng. Cấu hình:

```json
{ "compilerOptions": { "experimentalDecorators": true, "emitDecoratorMetadata": true } }
```

Chữ ký theo loại thành viên:

| Loại | Tham số |
|---|---|
| Class | `(constructor)` |
| Method, accessor | `(target, propertyKey, descriptor)` |
| Property | `(target, propertyKey)` |
| Parameter | `(target, propertyKey, parameterIndex)` |

`target` là **prototype** nếu thành viên là instance, và là **constructor** nếu là static hoặc là class. `propertyKey` là `undefined` với tham số của constructor.

Trace biên dịch cho `@log` trên `Calculator.add` (đã kiểm chứng bằng `tsc` 7.1.2, target `es2022`, `--experimentalDecorators`). Trước đó, TypeScript sinh helper `__decorate`, và class được viết lại:

```js
class Calculator {
    add(a, b) { return a + b; }
}
__decorate([
    log
], Calculator.prototype, "add", null);
```

Helper `__decorate` nhận danh sách decorator, `target` (prototype), tên property và `null`. `null` nghĩa là helper phải tự lấy descriptor bằng `Object.getOwnPropertyDescriptor`. Sau khi mọi decorator chạy, nếu kết quả khác `undefined` thì helper gọi `Object.defineProperty` để ghi đè method. Đây là lý do `descriptor.value = ...` trong hàm `log` có tác dụng.

```ts
function log(target: any, propertyKey: string, descriptor: PropertyDescriptor) {
  const original = descriptor.value;
  descriptor.value = function (...args: any[]) {
    console.log(`Calling ${propertyKey} with arguments ${args}`);
    const result = original.apply(this, args);
    console.log(`Result: ${result}`);
    return result;
  };
}

class Calculator {
  @log
  add(a: number, b: number): number { return a + b; }
}

new Calculator().add(1, 2);
// in: Calling add with arguments 1,2
// in: Result: 3
```

Nếu không bật `experimentalDecorators`, chữ ký ba tham số này không khớp với cách TypeScript gọi decorator chuẩn, và compiler báo lỗi:

```ts
function log(target: any, key: string, descriptor: PropertyDescriptor) {}
class C {
  @log // ❌ TS1241: The runtime will invoke the decorator with 2 arguments, but the decorator expects 3.
  run() {}
}
```

### Parameter decorator

Parameter decorator không sửa được gì. Nó chỉ **ghi chú** vị trí tham số để framework đọc lại lúc runtime. Đây là tính năng không có trong hệ chuẩn.

```ts
const bodyParams = new Map<string, number[]>();

function Body(target: object, key: string | symbol | undefined, index: number) {
  const id = String(key);
  bodyParams.set(id, [...(bodyParams.get(id) ?? []), index]);
}

class UserController {
  create(id: string, @Body dto: object) {}
}
console.log(bodyParams.get('create')); // [ 1 ]
```

Đây là cách NestJS biết tham số nào của handler lấy từ body. Decorator không đổi giá trị truyền vào. Việc lấy đúng tham số là của framework.

## 6. Metadata và dependency injection

Với `emitDecoratorMetadata`, compiler phát thêm thông tin kiểu vào output, dưới các khoá `design:type`, `design:paramtypes` và `design:returntype`. Thư viện `reflect-metadata` cung cấp API để lưu và đọc thông tin này.

```ts skip
import 'reflect-metadata';

function Injectable(): ClassDecorator { return () => {}; }
class Repo {}

@Injectable()
class Service {
  constructor(private repo: Repo) {}
}
Reflect.getMetadata('design:paramtypes', Service); // [class Repo]
```

Trace: compiler thấy `constructor(private repo: Repo)` và phát `design:paramtypes = [Repo]`, tức tham chiếu đến giá trị class `Repo` lúc runtime. DI container đọc metadata đó, tra `Repo` trong bảng đăng ký, tạo instance, rồi gọi `new Service(instance)`.

```mermaid
flowchart LR
    C["class Service(repo: Repo)"] --> E["tsc phát design:paramtypes = [Repo]"]
    E --> R["DI container đọc metadata"]
    R --> N["new Service(container.get(Repo))"]
```

Chuỗi trên chỉ hoạt động khi kiểu tham số là một giá trị tồn tại lúc runtime. Bảng sau cho thấy các trường hợp:

| Tham số khai báo kiểu | Metadata nhận được | DI |
|---|---|---|
| Class | Chính class đó | Được |
| `interface` hoặc `type` | `Object` | Không. Cần token như `@Inject(TOKEN)` |
| Import bằng `import type` | Không có tham chiếu đến class | Không |

Interface và type bị xoá lúc emit, nên metadata chỉ còn `Object`. Kiểu generic (`Repo<User>`) cũng chỉ còn `Repo`, vì tham số generic không tồn tại lúc runtime.

Ứng dụng trong NestJS: `@Injectable`, `@Controller` và `@Get` ghi metadata để framework dựng routing và DI. `class-validator` dùng property decorator để khai báo luật validate, xem [validate dữ liệu](12-runtime-validation.md).

> [!note] Chưa kiểm chứng
> Bản nháp trước có nói NestJS 12 thêm tuỳ chọn `schema` trên `@Body()` và giữ `experimentalDecorators` cho dự án mới. Chưa đối chiếu được với tài liệu NestJS, nên bài này không khẳng định. Trước khi dùng, kiểm tra trong [migration guide của NestJS](https://docs.nestjs.com/migration-guide).

## 7. Lỗi thường gặp

```ts
// ❌ arrow function: không có this riêng, nên this không phải instance đang gọi
function bad(method: Function, ctx: ClassMethodDecoratorContext) {
  return (...args: unknown[]) => method.apply(undefined, args);
}
// ✅ function thường, truyền this qua
function good(method: Function, ctx: ClassMethodDecoratorContext) {
  return function (this: unknown, ...args: unknown[]) {
    return method.apply(this, args);
  };
}
```

| Lỗi | Nguyên nhân |
|---|---|
| `TS1241` hoặc `TS1206` khi dùng thư viện | Trộn hai hệ decorator. Kiểm tra cờ `experimentalDecorators` và chữ ký của decorator |
| DI báo không resolve được tham số | Thiếu `emitDecoratorMetadata`, dùng interface, dùng `import type`, hoặc công cụ build không phát metadata (esbuild không phát `design:paramtypes`) |
| Method bị bọc trả về `undefined` | Quên `return result` trong wrapper |
| Lỗi của method async không được báo | Wrapper không `await` kết quả, nên promise bị reject mà không ai bắt. Phải `return await` hoặc `await` trong `try` |

## 8. Câu hỏi phỏng vấn

> [!question]- Decorator chạy khi nào?
> Lúc class được định nghĩa, khi module được nạp. Hàm thay thế mà decorator trả về mới chạy mỗi lần method được gọi.

> [!question]- Thứ tự khi có nhiều decorator?
> Biểu thức được đánh giá từ trên xuống, decorator được áp dụng từ dưới lên, giống `f(g(x))`.

> [!question]- Vì sao NestJS không inject được interface?
> Interface bị xoá lúc emit, metadata chỉ còn `Object`, không có class để DI container tra cứu. Phải dùng token hoặc abstract class.

> [!question]- Decorator chuẩn khác experimental thế nào?
> Chữ ký là `(value, context)` thay vì `(target, key, descriptor)`. Không có parameter decorator. Không đi cùng `emitDecoratorMetadata`. Hệ chuẩn bật mặc định từ TypeScript 5.0.

## Tham khảo

- [Release notes 5.0: Decorators](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#decorators)
- [Handbook: Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [TC39 proposal-decorators](https://github.com/tc39/proposal-decorators)
- [NestJS migration guide](https://docs.nestjs.com/migration-guide)

Bài trước: [Module](10-modules-declarations.md) · Bài sau: [Validate dữ liệu runtime](12-runtime-validation.md)
