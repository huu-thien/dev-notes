---
title: "MVC và layered architecture"
status: done
---

# MVC và layered architecture

> [!summary] Tóm tắt 30 giây
> - **MVC** tách **Model** (dữ liệu và quy tắc), **View** (trình bày), **Controller** (nhận input, điều phối).
> - API JSON không có template: "view" là representation trả về.
> - **Layered architecture** thêm **Service** và **Repository** để controller mỏng và logic test được.
> - Phụ thuộc đi một chiều: controller → service → repository.

## Mục lục

- [1. MVC](#1-mvc)
- [2. MVC trên web server](#2-mvc-trên-web-server)
- [3. Layered architecture](#3-layered-architecture)
- [4. Ví dụ NestJS đủ ba tầng](#4-ví-dụ-nestjs-đủ-ba-tầng)
- [5. Dependency injection và test](#5-dependency-injection-và-test)
- [6. DTO, domain, entity](#6-dto-domain-entity)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. MVC

| Thành phần | Trách nhiệm | Không nên |
|---|---|---|
| **Model** | Dữ liệu, business rule, ràng buộc toàn vẹn, truy vấn và cập nhật | Biết gì về giao diện |
| **View** | Trình bày dữ liệu: HTML template, giao diện desktop/mobile | Chứa business logic, tự quản lý dữ liệu |
| **Controller** | Nhận yêu cầu, gọi Model, chọn View | Chứa quy tắc nghiệp vụ dày |

Lợi ích: tách vai trò, sửa một phần ít ảnh hưởng phần khác, tái sử dụng được Model với nhiều View.

MVC gốc ra đời cho giao diện desktop (Smalltalk, cuối thập niên 1970): View **quan sát** Model và tự cập nhật khi Model đổi.

## 2. MVC trên web server

```mermaid
sequenceDiagram
    participant U as Client
    participant C as Controller
    participant M as Model
    participant V as View
    U->>C: GET /users/1
    C->>M: lấy user 1
    M-->>C: dữ liệu
    C->>V: render(dữ liệu)
    V-->>C: HTML hoặc JSON
    C-->>U: response
```

Trên web (Rails, Django "MTV", Spring MVC, ASP.NET MVC), request/response là một lượt nên View không quan sát Model. Controller lấy dữ liệu rồi đưa cho View render.

```ts
// run: mvc.ts
type User = { id: number; name: string };

const userModel = {
  rows: [{ id: 1, name: 'An' }] as User[],
  find(id: number) { return this.rows.find((u) => u.id === id); },
};

const userView = {
  html: (u: User) => `<h1>${u.name.replaceAll('<', '&lt;')}</h1>`, // view lo việc escape
  json: (u: User) => JSON.stringify({ id: u.id, name: u.name }),
};

function userController(id: number, accept: 'html' | 'json') {
  const user = userModel.find(id);
  if (!user) return { status: 404, body: '' };
  return { status: 200, body: userView[accept](user) };
}

console.log(userController(1, 'html').body); // <h1>An</h1>
console.log(userController(1, 'json').body); // {"id":1,"name":"An"}
console.log(userController(2, 'json').status); // 404
```

## 3. Layered architecture

"Model" trong MVC hay phình thành bãi chứa. Chia lớp:

```mermaid
flowchart TD
    C["Controller: HTTP, validate, map DTO"] --> S["Service: use case, business rule, transaction"]
    S --> R["Repository: truy cập dữ liệu"]
    R --> D[("Database")]
    S --> G["Gateway: gọi dịch vụ ngoài"]
```

| Tầng | Biết về | Không biết về |
|---|---|---|
| Controller | HTTP, DTO, status | SQL |
| Service | Nghiệp vụ, transaction | `req`, `res`, status code |
| Repository | Database, ORM | HTTP, nghiệp vụ |

Layered architecture để tầng nghiệp vụ phụ thuộc vào tầng dữ liệu. **Hexagonal/Clean** đảo chiều phụ thuộc bằng interface (nghiệp vụ không biết database): thuộc phần kiến trúc, áp dụng khi nghiệp vụ đủ phức tạp.

Cách tổ chức thư mục nên theo **tính năng** (`orders/`, `users/`), mỗi thư mục có controller, service, repository, thay vì gom tất cả controller vào một chỗ.

## 4. Ví dụ NestJS đủ ba tầng

```text
src/orders/
  orders.controller.ts
  orders.service.ts
  orders.repository.ts
  orders.module.ts
  orders.errors.ts
```

```ts
// orders.errors.ts: lỗi nghiệp vụ, không dính HTTP
export class OutOfStock extends Error {
  readonly productId: string;
  constructor(productId: string) {
    super(`Out of stock: ${productId}`);
    this.productId = productId;
  }
}
```

```ts
// orders.repository.ts
import { Injectable } from '@nestjs/common';

export interface Order { id: string; productId: string; qty: number }

@Injectable()
export class OrdersRepository {
  private readonly rows = new Map<string, Order>(); // thay bằng ORM trong thực tế
  async insert(order: Order) { this.rows.set(order.id, order); return order; }
}
```

```ts
// orders.service.ts
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutOfStock } from './orders.errors.js';
import { OrdersRepository } from './orders.repository.js';
import { InventoryService } from '../inventory/inventory.service.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly inventory: InventoryService,
  ) {}

  async place(productId: string, qty: number) {
    if (!(await this.inventory.reserve(productId, qty))) throw new OutOfStock(productId);
    return this.orders.insert({ id: randomUUID(), productId, qty });
  }
}
```

```ts
// orders.controller.ts
import { Body, ConflictException, Controller, Post } from '@nestjs/common';

@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  async create(@Body({ schema: placeOrderSchema }) dto: PlaceOrderDto) {
    try {
      return await this.service.place(dto.productId, dto.qty);
    } catch (e) {
      if (e instanceof OutOfStock) throw new ConflictException(e.message);
      throw e;
    }
  }
}
```

Nhiều endpoint cùng đổi lỗi thì chuyển việc ánh xạ sang exception filter.

```ts
// orders.module.ts
@Module({
  imports: [InventoryModule], // InventoryModule phải export InventoryService
  controllers: [OrdersController],
  providers: [OrdersService, OrdersRepository],
  exports: [OrdersService],
})
export class OrdersModule {}
```

Ví dụ chưa xử lý transaction giữa giữ kho và tạo đơn: xem [Concurrency và transaction](./06-concurrency-transactions.md).

## 5. Dependency injection và test

Class nhận dependency qua constructor thay vì tự `new`. Test thay bằng bản giả:

```ts
// run: service.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';

type Inventory = { reserve(id: string, qty: number): Promise<boolean> };

class OrderService {
  inventory: Inventory;
  constructor(inventory: Inventory) { this.inventory = inventory; }
  async place(id: string, qty: number) {
    if (!(await this.inventory.reserve(id, qty))) throw new Error('OutOfStock');
    return { id, qty };
  }
}

test('hết hàng thì ném lỗi', async () => {
  const service = new OrderService({ reserve: async () => false });
  await assert.rejects(service.place('p1', 1), /OutOfStock/);
});

test('còn hàng thì tạo đơn', async () => {
  const service = new OrderService({ reserve: async () => true });
  assert.deepEqual(await service.place('p1', 2), { id: 'p1', qty: 2 });
});
```

Trong NestJS dùng `Test.createTestingModule(...).overrideProvider(...)`. Provider mặc định là **singleton**: không lưu dữ liệu của request vào field của service.

## 6. DTO, domain, entity

| Kiểu | Mục đích |
|---|---|
| **DTO** | Hình dạng dữ liệu vào/ra API |
| **Domain model** | Khái niệm nghiệp vụ kèm hành vi |
| **Persistence entity** | Ánh xạ bảng |

App nhỏ có thể gộp domain và entity. Nhưng **đừng dùng entity làm response**: thêm cột nhạy cảm là lộ ngay.

## 7. Lỗi thường gặp

❌ Fat controller: SQL, tính giá, gửi email trong handler. ✅ Đẩy xuống service.

❌ Service nhận `req`: không gọi lại được từ cron hay queue. ✅ Nhận tham số rõ ràng.

❌ Tầng chỉ chuyển tiếp cho đủ bộ (`service.find = repo.find`) ở mọi nơi rồi thêm interface cho từng class. ✅ Thêm trừu tượng khi có lý do.

❌ Module phụ thuộc vòng (`forwardRef` khắp nơi). ✅ Tách phần chung hoặc giao tiếp qua event.

## 8. Câu hỏi phỏng vấn

> [!question]- MVC là gì
> Mẫu tách ứng dụng thành Model (dữ liệu, nghiệp vụ), View (hiển thị), Controller (nhận input, điều phối) để dễ bảo trì, mở rộng và tái sử dụng.

> [!question]- Business logic đặt ở đâu
> Service hoặc domain model. Controller chỉ lo giao thức. Repository chỉ lo dữ liệu.

> [!question]- Repository có cần khi đã có ORM
> Cần khi muốn gom truy vấn phức tạp, đặt tên theo nghiệp vụ, thay thế khi test. CRUD đơn giản dùng thẳng ORM trong service cũng chấp nhận được.

## Tham khảo

- [Martin Fowler: GUI Architectures](https://martinfowler.com/eaaDev/uiArchs.html)
- [Martin Fowler: PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html)
- [NestJS Modules](https://docs.nestjs.com/modules), [Testing](https://docs.nestjs.com/fundamentals/testing)

---

Bài trước: [Backend là gì](./01-backend-overview.md) · Bài sau: [Stateless và scaling](./03-stateless-scaling.md)
