---
title: "MVC và layered architecture"
status: done
---

# MVC và layered architecture

> [!summary] Tóm tắt
> - **MVC** tách **Model** (dữ liệu và quy tắc), **View** (trình bày), **Controller** (nhận input, điều phối).
> - API JSON không có template: "view" là representation trả về.
> - **Layered architecture** thêm **Service** và **Repository** để controller mỏng và logic test được.
> - Phụ thuộc đi một chiều: controller → service → repository. Ranh giới **transaction** nằm ở service.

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

Vấn đề ban đầu: một file vừa đọc input, vừa chạy SQL, vừa tính tiền, vừa dựng HTML. Đổi giao diện thì dễ làm hỏng cách tính tiền; muốn trả thêm JSON cho mobile thì phải chép lại logic. MVC tách theo **lý do thay đổi**.

| Thành phần | Trách nhiệm | Không nên |
|---|---|---|
| **Model** | Dữ liệu, business rule, integrity constraint, query và cập nhật | Biết gì về giao diện |
| **View** | Trình bày dữ liệu: HTML template, giao diện desktop/mobile | Chứa business logic, tự quản lý dữ liệu |
| **Controller** | Nhận yêu cầu, gọi Model, chọn View | Chứa quy tắc nghiệp vụ dày |

MVC gốc ra đời cho giao diện desktop (Smalltalk, cuối thập niên 1970): View **quan sát** Model (observer) và tự vẽ lại khi Model đổi, vì cả ba cùng sống lâu trong một process.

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

Trên web (Rails, Django gọi là "MTV", Spring MVC, ASP.NET MVC), mỗi request là một lượt đi về: response gửi xong là hết, Model đổi sau đó thì View không có cách nào tự cập nhật. Vì vậy Controller chủ động lấy dữ liệu rồi đưa cho View render. Muốn client thấy thay đổi phải có polling, [SSE hoặc WebSocket](../api-design/11-websocket-sse.md).

```ts
// run: mvc.ts
type User = { id: number; name: string; passwordHash: string };

const userModel = {
  rows: [{ id: 1, name: '<An>', passwordHash: 'x' }] as User[],
  find(id: number) { return this.rows.find((u) => u.id === id); },
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const userView = {
  html: (u: User) => `<h1>${escape(u.name)}</h1>`, // view lo việc escape
  json: (u: User) => JSON.stringify({ id: u.id, name: u.name }), // chọn field, không lộ hash
};

function userController(id: number, accept: 'html' | 'json') {
  const user = userModel.find(id);
  if (!user) return { status: 404, body: '' };
  return { status: 200, body: userView[accept](user) };
}

console.log(userController(1, 'html').body); // <h1>&#60;An&#62;</h1>
console.log(userController(1, 'json').body); // {"id":1,"name":"<An>"}
console.log(userController(2, 'json').status); // 404
```

Cùng một Model, hai View khác nhau, và mỗi View tự quyết định cách an toàn cho định dạng của nó: HTML cần escape, JSON thì không nhưng phải chọn field.

## 3. Layered architecture

"Model" trong MVC không nói rõ quy tắc nghiệp vụ, query và lời gọi dịch vụ ngoài nằm đâu, nên dễ phình thành bãi chứa. Layered architecture chia tiếp:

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

Lý do của cột "không biết về": cùng một use case "đặt hàng" sẽ được gọi từ HTTP, từ worker đọc queue, từ cron, từ test. Service nhận `req` hay ném `ConflictException` của HTTP thì ba nơi gọi còn lại phải giả lập HTTP.

Theo dõi một request `POST /orders` đi qua các tầng, dữ liệu đổi hình dạng ở mỗi ranh giới:

| Bước | Tầng | Dữ liệu |
|---|---|---|
| 1 | Controller | Body `{"productId":"p1","qty":"2"}` (chuỗi thô từ client) |
| 2 | Pipe/validation | DTO `{ productId: 'p1', qty: 2 }`, field lạ bị loại |
| 3 | Service | Mở transaction, giữ kho, tính tiền |
| 4 | Repository | `INSERT INTO orders ...` |
| 5 | Controller | Response DTO `{ id, status }`, status `201` |

**Ranh giới transaction** đặt ở service vì chỉ service biết "giữ kho" và "tạo đơn" phải cùng thành công. Repository tự commit từng câu thì crash giữa hai câu để lại kho bị trừ mà không có đơn.

Layered architecture để tầng nghiệp vụ phụ thuộc vào tầng dữ liệu. **Hexagonal/Clean** đảo chiều phụ thuộc bằng interface (nghiệp vụ không biết database): thuộc phần kiến trúc, áp dụng khi nghiệp vụ đủ phức tạp.

Cách tổ chức thư mục nên theo **tính năng** (`orders/`, `users/`), mỗi thư mục có controller, service, repository, thay vì gom tất cả controller vào một chỗ: sửa một tính năng thì file nằm cạnh nhau, và ranh giới module lộ rõ.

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
// orders.controller.ts (NestJS 12; cần đăng ký StandardSchemaValidationPipe)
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

`schema` trong `@Body` chỉ khai báo; việc kiểm tra do pipe thực hiện, không đăng ký pipe thì body đi thẳng vào handler. Xem [Validation](../nestjs/06-validation-and-serialization.md).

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

`providers` là những gì module tự tạo, `exports` là phần module khác được dùng. `OrdersRepository` không export nên module khác buộc phải đi qua `OrdersService`, tức là qua quy tắc nghiệp vụ, không ghi thẳng bảng đơn được.

Ví dụ chưa xử lý transaction giữa giữ kho và tạo đơn: nếu `insert` lỗi sau khi `reserve` thành công, kho bị trừ oan. Xem [Concurrency và transaction](./06-concurrency-transactions.md).

## 5. Dependency injection và test

Class nhận dependency qua constructor thay vì tự `new`. Nếu `OrderService` viết `new InventoryService(new PgPool())` bên trong thì test "hết hàng" phải dựng database thật và chuẩn bị dữ liệu cho hết kho. Nhận từ ngoài vào thì test đưa bản giả:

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

Container DI của NestJS làm phần "ai tạo object, theo thứ tự nào": đọc kiểu của tham số constructor (nhờ metadata do TypeScript sinh ra khi bật `emitDecoratorMetadata`), tạo dependency trước, rồi tạo class. Interface không tồn tại lúc runtime nên muốn inject theo interface phải dùng token (`@Inject('PAYMENT')`). Chi tiết ở [Dependency injection](../nestjs/03-dependency-injection.md). Trong test dùng `Test.createTestingModule(...).overrideProvider(...)`.

Provider mặc định là **singleton**: một object phục vụ mọi request. Lưu dữ liệu của request vào field là lỗi bảo mật:

```ts
// run: singleton-leak.ts
import { setTimeout as sleep } from 'node:timers/promises';

class ReportService { // một instance dùng chung
  private userId = '';
  async build(userId: string, ms: number) {
    this.userId = userId;
    await sleep(ms); // chờ database
    return `báo cáo của ${this.userId}`;
  }
}

const service = new ReportService();
console.log(await Promise.all([service.build('an', 20), service.build('binh', 5)]));
// [ 'báo cáo của binh', 'báo cáo của binh' ]
```

An nhận báo cáo của Bình. Lỗi này không lộ khi test thủ công vì chỉ xảy ra khi hai request chồng nhau. Cách đúng: truyền `userId` qua tham số.

## 6. DTO, domain, entity

| Kiểu | Mục đích | Đổi khi |
|---|---|---|
| **DTO** | Hình dạng dữ liệu vào/ra API | Hợp đồng với client đổi |
| **Domain model** | Khái niệm nghiệp vụ kèm hành vi | Quy tắc nghiệp vụ đổi |
| **Persistence entity** | Ánh xạ bảng | Schema database đổi |

Tách ra để một thay đổi không lan sang chỗ khác: đổi tên cột không làm vỡ app mobile đã phát hành.

App nhỏ có thể gộp domain và entity. Nhưng **đừng dùng entity làm response**: hôm nay trả `user` entity thấy ổn, tháng sau thêm cột `password_reset_token` là nó đi ra API mà không ai sửa dòng nào ở controller. Chiều vào cũng vậy: đưa thẳng body vào `update` cho client tự đặt `role: 'admin'` (mass assignment).

## 7. Lỗi thường gặp

❌ Fat controller: SQL, tính giá, gửi email trong handler. ✅ Đẩy xuống service.

❌ Service nhận `req`: không gọi lại được từ cron hay queue. ✅ Nhận tham số rõ ràng.

❌ Tầng chỉ chuyển tiếp cho đủ bộ (`service.find = repo.find`) ở mọi nơi rồi thêm interface cho từng class. ✅ Thêm trừu tượng khi có lý do. Đánh đổi: endpoint đọc đơn giản gọi thẳng repository thì ít code hơn, nhưng cả team phải thống nhất khi nào được phép.

❌ Repository trả query builder ra ngoài cho service ghép tiếp: ranh giới không còn, SQL rải khắp service.

❌ Module phụ thuộc vòng (`forwardRef` khắp nơi). ✅ Tách phần chung hoặc giao tiếp qua event.

## 8. Câu hỏi phỏng vấn

> [!question]- MVC là gì
> Mẫu tách ứng dụng thành Model (dữ liệu, nghiệp vụ), View (hiển thị), Controller (nhận input, điều phối) để dễ bảo trì, mở rộng và tái sử dụng.

> [!question]- MVC trên web khác MVC gốc chỗ nào
> Gốc: View quan sát Model và tự cập nhật. Web: request/response một lượt, Controller lấy dữ liệu rồi đưa View render.

> [!question]- Business logic đặt ở đâu
> Service hoặc domain model. Controller chỉ lo giao thức. Repository chỉ lo dữ liệu.

> [!question]- Transaction đặt ở tầng nào
> Service, vì đó là nơi biết use case gồm những thay đổi nào phải cùng thành công.

> [!question]- Repository có cần khi đã có ORM
> Cần khi muốn gom query phức tạp, đặt tên theo nghiệp vụ, thay thế khi test. CRUD đơn giản dùng thẳng ORM trong service cũng chấp nhận được.

## Tham khảo

- [Martin Fowler: GUI Architectures](https://martinfowler.com/eaaDev/uiArchs.html)
- [Martin Fowler: PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html)
- [NestJS Modules](https://docs.nestjs.com/modules), [Testing](https://docs.nestjs.com/fundamentals/testing)

---

Bài trước: [Backend là gì](./01-backend-overview.md) · Bài sau: [Stateless và scaling](./03-stateless-scaling.md)
