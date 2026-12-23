---
title: "TypeScript: decorators (chuẩn mới và experimental)"
status: done
---

# TypeScript: decorators (chuẩn mới và experimental)

> [!summary] Tóm tắt 30 giây
> - Decorator là **hàm** gắn bằng `@` vào class hoặc thành viên để bọc, thay thế hoặc ghi chú metadata. Nó chạy **khi class được định nghĩa**, không phải mỗi lần gọi.
> - Có **hai hệ khác nhau**: chuẩn TC39 (mặc định từ TS 5.0) và `experimentalDecorators` (cũ).
> - NestJS, Angular, TypeORM đời cũ dựa trên hệ experimental, thường kèm `emitDecoratorMetadata`.
> - Hai hệ khác chữ ký: decorator viết cho hệ này không dùng được cho hệ kia.

## Mục lục

- [1. Hai hệ decorator](#1-hai-hệ-decorator)
- [2. Decorator chuẩn](#2-decorator-chuẩn)
- [3. Factory và thứ tự chạy](#3-factory-và-thứ-tự-chạy)
- [4. addInitializer, accessor, class](#4-addinitializer-accessor-class)
- [5. Decorator experimental](#5-decorator-experimental)
- [6. Metadata và dependency injection](#6-metadata-và-dependency-injection)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Hai hệ decorator

| | Chuẩn (TC39) | `experimentalDecorators` |
|---|---|---|
| Cần cờ | Không | `"experimentalDecorators": true` |
| Chữ ký | `(value, context)` | `(target, key, descriptor)` |
| Parameter decorator | **Không** | Có |
| `emitDecoratorMetadata` | Không | Có |
| Dùng bởi | Code và thư viện mới | NestJS, TypeORM… |

> [!warning] Node.js
> Type stripping của Node không chạy được decorator (lỗi cú pháp). Phải biên dịch bằng `tsc`, SWC, esbuild…

## 2. Decorator chuẩn

Chữ ký chung: `(value, context)`. `context` có `kind`, `name`, `static`, `private`, `addInitializer`, `metadata`, `access` (tuỳ loại).

| `kind` | `value` nhận được | Có thể trả về |
|---|---|---|
| `class` | Class | Class thay thế |
| `method` | Hàm | Hàm thay thế |
| `getter`, `setter` | Hàm get/set | Hàm thay thế |
| `field` | `undefined` | Hàm nhận giá trị đầu, trả giá trị mới |
| `accessor` | `{ get, set }` | `{ get?, set?, init? }` |

### Method decorator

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

Luôn dùng `function` thường và `method.call(this, ...)`; arrow function sẽ làm mất `this`.

### Field decorator

```ts
function double(_: undefined, context: ClassFieldDecoratorContext) {
  return (initial: number) => initial * 2;
}
class Box { @double size = 5; }
console.log(new Box().size); // 10
```

Field decorator chỉ biến đổi **giá trị khởi tạo**. Muốn chặn mỗi lần gán, dùng `accessor`.

## 3. Factory và thứ tự chạy

**Decorator factory** là hàm nhận tham số và trả về decorator.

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

Biểu thức được **đánh giá từ trên xuống**, kết quả được **áp từ dưới lên** (giống `f(g(x))`). Chưa tạo instance nào mà log đã in: decorator chạy lúc định nghĩa class.

## 4. addInitializer, accessor, class

```ts
function bound<This, V extends (this: This, ...args: any[]) => any>(
  method: V,
  context: ClassMethodDecoratorContext<This, V>,
) {
  context.addInitializer(function (this: This) {
    (this as any)[context.name] = method.bind(this);
  });
}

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

## 5. Decorator experimental

Đây là kiểu NestJS dùng.

```json
{ "compilerOptions": { "experimentalDecorators": true, "emitDecoratorMetadata": true } }
```

| Loại | Tham số |
|---|---|
| Class | `(constructor)` |
| Method, accessor | `(target, propertyKey, descriptor)` |
| Property | `(target, propertyKey)` |
| Parameter | `(target, propertyKey, parameterIndex)` |

`target` là **prototype** với thành viên instance, là **constructor** với thành viên static và class. `propertyKey` là `undefined` với tham số của constructor.

```ts exp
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

Nếu không bật cờ, chữ ký ba tham số này không khớp và compiler báo lỗi:

```ts
function log(target: any, key: string, descriptor: PropertyDescriptor) {}
class C {
  @log // ❌ TS1241
  run() {}
}
```

### Parameter decorator

Không sửa được gì, chỉ **ghi chú** để framework đọc lại.

```ts exp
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

## 6. Metadata và dependency injection

`emitDecoratorMetadata` làm compiler phát thêm kiểu của tham số constructor, property, kiểu trả về dưới khoá `design:type`, `design:paramtypes`, `design:returntype`. Thư viện `reflect-metadata` cung cấp API lưu và đọc.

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

```mermaid
flowchart LR
    C["class Service(repo: Repo)"] --> E["tsc phát design:paramtypes = [Repo]"]
    E --> R["DI container đọc metadata"]
    R --> N["new Service(container.get(Repo))"]
```

Hệ quả:

| Tham số khai báo kiểu | Metadata nhận được | DI |
|---|---|---|
| Class | Chính class đó | Được |
| `interface` / `type` | `Object` | Không: cần token, `@Inject(TOKEN)` |
| Import bằng `import type` | Không có tham chiếu class | Không |

Tổng quát, kiểu generic (`Repo<User>`) cũng chỉ còn `Repo`.

Ứng dụng trong NestJS: `@Injectable`, `@Controller`, `@Get` ghi metadata để framework dựng routing và DI; `class-validator` dùng property decorator để khai báo luật validate (xem [validate dữ liệu](12-runtime-validation.md)). NestJS 12 có thêm tuỳ chọn `schema` (Standard Schema) trên `@Body()`, `@Query()`, `@Param()` và vẫn cấu hình `experimentalDecorators` cho dự án mới.

## 7. Lỗi thường gặp

```ts
// ❌ arrow function: this không phải instance
function bad(method: Function, ctx: ClassMethodDecoratorContext) {
  return (...args: unknown[]) => method.apply(undefined, args);
}
// ✅
function good(method: Function, ctx: ClassMethodDecoratorContext) {
  return function (this: unknown, ...args: unknown[]) {
    return method.apply(this, args);
  };
}
```

| Lỗi | Nguyên nhân |
|---|---|
| ❌ `TS1241` / `TS1270` khi dùng thư viện | Trộn hai hệ decorator, kiểm tra cờ `experimentalDecorators` |
| ❌ DI báo không resolve được tham số | Thiếu `emitDecoratorMetadata`, dùng interface, `import type`, hoặc công cụ build không phát metadata (esbuild) |
| ❌ Method bị bọc trả `undefined` | Quên `return result` |
| ❌ Decorator async nuốt lỗi | Bọc method async thì wrapper cũng phải `await` trong `try` |

## 8. Câu hỏi phỏng vấn

> [!question]- Decorator chạy khi nào?
> Khi class được định nghĩa (module được nạp). Hàm thay thế mà nó trả về mới chạy mỗi lần gọi.

> [!question]- Thứ tự của nhiều decorator?
> Đánh giá từ trên xuống, áp dụng từ dưới lên.

> [!question]- Vì sao NestJS không inject được interface?
> Interface bị xoá khi emit, metadata chỉ còn `Object`. Phải dùng token hoặc abstract class.

> [!question]- Decorator chuẩn khác experimental thế nào?
> Chữ ký `(value, context)`, không có parameter decorator, không phát metadata kiểu.

## Tham khảo

- [Release notes 5.0: Decorators](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#decorators)
- [Handbook: Decorators (experimental)](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [TC39 proposal-decorators](https://github.com/tc39/proposal-decorators)
- [NestJS migration guide](https://docs.nestjs.com/migration-guide)

Bài trước: [Module](10-modules-declarations.md) · Bài sau: [Validate dữ liệu runtime](12-runtime-validation.md)
