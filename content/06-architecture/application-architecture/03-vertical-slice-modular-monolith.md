---
title: "Vertical Slice và Modular Monolith"
status: done
---

# Vertical Slice và Modular Monolith

> [!summary] Tóm tắt 30 giây
> - **Vertical Slice**: tổ chức theo **use case**, mỗi slice chứa mọi thứ từ request đến database.
> - **Modular Monolith**: **một lần deploy**, bên trong là các module có ranh giới được **cưỡng chế**.
> - Module sở hữu dữ liệu của mình. Giao tiếp qua public API hoặc event, không đọc bảng nhau.
> - Đây thường là điểm khởi đầu tốt trước khi nghĩ tới microservices.

## Mục lục

- [1. Vertical Slice](#1-vertical-slice)
- [2. Modular Monolith](#2-modular-monolith)
- [3. Giao tiếp giữa module](#3-giao-tiếp-giữa-module)
- [4. Dữ liệu](#4-dữ-liệu)
- [5. So với monolith thường và microservices](#5-so-với-monolith-thường-và-microservices)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Vertical Slice

Jimmy Bogard phổ biến tên gọi này. Thay vì cắt ngang theo tầng, cắt dọc theo tính năng.

```text
ordering/
├─ place-order/
│  ├─ place-order.controller.ts
│  ├─ place-order.handler.ts
│  ├─ place-order.dto.ts
│  └─ place-order.handler.test.ts
├─ cancel-order/
├─ list-orders/          # query SQL thẳng, không cần aggregate
└─ domain/               # luật dùng chung giữa các slice
```

```mermaid
flowchart LR
    subgraph A["Slice: place-order"]
        A1["HTTP"] --> A2["Handler"] --> A3["Aggregate, SQL"]
    end
    subgraph B["Slice: list-orders"]
        B1["HTTP"] --> B2["Query SQL"]
    end
```

Ý chính: **giảm coupling giữa các slice, tăng coupling trong một slice**. Mỗi slice tự chọn mức trừu tượng: ghi phức tạp dùng aggregate, đọc đơn giản viết SQL.

| Ưu | Nhược |
|---|---|
| Thêm tính năng chủ yếu là thêm file, ít đụng code cũ | Có thể lặp code |
| Mở một thư mục là thấy toàn bộ use case | Cần kỷ luật để luật chung không bị chép ra |
| Ít xung đột merge | Mỗi người viết một kiểu nếu không có quy ước |

Lặp một DTO hay một câu query thì chấp nhận được. Lặp **luật nghiệp vụ** thì phải đưa xuống `domain/`.

## 2. Modular Monolith

```mermaid
flowchart TD
    subgraph App["Một process, một lần deploy"]
        O["Ordering"]
        I["Inventory"]
        C["Catalog"]
        O -- "public API" --> C
        O -- "event OrderPlaced" --> I
    end
    O --> SO[("schema ordering")]
    I --> SI[("schema inventory")]
    C --> SC[("schema catalog")]
```

Module tương ứng [bounded context](../ddd/02-strategic-design.md#3-bounded-context). Khác "monolith có nhiều folder" ở chỗ ranh giới **bị công cụ kiểm tra**: import lén thì CI đỏ.

Bốn quy tắc:

1. Bên ngoài chỉ import từ **public API** (`index.ts`) của module.
2. Không phụ thuộc vòng giữa các module.
3. Mỗi bảng có **một** module sở hữu.
4. `shared/` chỉ chứa thứ kỹ thuật và ổn định.

NestJS hỗ trợ một phần: provider chỉ dùng được ở module khác khi được `exports`. Nhưng DI **không** ngăn `import` thẳng một file TypeScript, nên vẫn cần lint kiến trúc, xem [bài 04](04-nestjs-structure-testing.md#3-cưỡng-chế-ranh-giới).

## 3. Giao tiếp giữa module

| | Gọi trực tiếp qua interface | Event |
|---|---|---|
| Kết quả | Nhận ngay | Không chờ |
| Coupling | Bên gọi biết bên được gọi | Bên phát không biết ai nghe |
| Lỗi | Lan sang bên gọi | Cần retry, idempotent |
| Dùng khi | Cần câu trả lời để đi tiếp (giá, tồn) | Thông báo việc đã xảy ra |

```ts
type OrderPlaced = { orderId: string };
type Handler = (event: OrderPlaced) => Promise<void>;

class InProcessBus {
  #handlers: Handler[] = [];
  subscribe(handler: Handler) { this.#handlers.push(handler); }
  // một handler lỗi không làm mất phần của handler khác
  async publish(event: OrderPlaced) {
    const results = await Promise.allSettled(this.#handlers.map((h) => h(event)));
    return results.filter((r) => r.status === 'rejected').length;
  }
}

const bus = new InProcessBus();
const log: string[] = [];
bus.subscribe(async (e) => void log.push(`giữ hàng cho ${e.orderId}`));
bus.subscribe(async () => { throw new Error('dịch vụ mail lỗi'); });

console.log(await bus.publish({ orderId: 'o1' }), log); // 1 [ 'giữ hàng cho o1' ]
```

Bus trong bộ nhớ mất event khi process chết. Việc không được mất thì dùng [outbox](../ddd/05-repository-application-service.md#4-domain-event-và-outbox). Với `@nestjs/event-emitter` cũng vậy.

## 4. Dữ liệu

| Mức tách | Mô tả | Cưỡng chế |
|---|---|---|
| Quy ước tên bảng | `ordering_orders` | Review |
| **Schema riêng** mỗi module | `ordering.orders` | `GRANT` theo role, nếu mỗi module một connection/role |
| Database riêng | Gần microservices | Vật lý |

- Không foreign key và join **xuyên** module: giữ ID, sao chép dữ liệu cần hiển thị (tên sản phẩm lúc đặt).
- Một transaction trải nhiều module **làm được** vì chung database, nhưng mỗi lần dùng là một sợi dây buộc hai module. Dùng có chủ đích và ghi ADR.

## 5. So với monolith thường và microservices

| | Monolith rối | Modular monolith | Microservices |
|---|---|---|---|
| Deploy | Một | Một | Nhiều, độc lập |
| Ranh giới | Không | Cưỡng chế bằng lint, test | Network |
| Gọi giữa phần | Hàm | Hàm qua public API | RPC, message |
| Nhất quán | Transaction | Transaction hoặc event | Saga, eventual |
| Scale riêng từng phần | Không | Không (scale cả khối) | Có |
| Vận hành | Đơn giản | Đơn giản | Tracing, versioning, nhiều pipeline |

Tách một module thành service khi có lý do đo được: cần scale hoặc deploy riêng, yêu cầu cách ly lỗi, tuân thủ, hoặc team giẫm chân nhau. Module đã sạch ranh giới và dữ liệu thì tách rẻ hơn nhiều, nhưng **không miễn phí**: lời gọi hàm thành lời gọi mạng có thể lỗi một nửa. Xem [microservices](../microservices/01-overview.md).

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Module chia theo loại (`ServicesModule`) | Chia theo nghiệp vụ |
| `SharedModule` chứa nghiệp vụ | Đưa về module sở hữu |
| Module đọc thẳng bảng module khác | Public API hoặc bản sao từ event |
| `forwardRef` giữa hai module | Phá vòng: event, hoặc tách khái niệm thứ ba |
| Slice này import handler của slice kia | Đưa luật chung xuống domain |

## 7. Câu hỏi phỏng vấn

> [!question]- Vertical slice khác layered thế nào?
> Layered nhóm theo vai trò kỹ thuật, vertical slice nhóm theo use case. Thay đổi tính năng thường nằm gọn trong một slice.

> [!question]- Modular monolith khác microservices thế nào?
> Cùng ý tưởng ranh giới theo nghiệp vụ, khác ở đơn vị triển khai. Modular monolith không trả chi phí mạng và vận hành phân tán.

> [!question]- Làm sao giữ ranh giới module lâu dài?
> Public API rõ, lint/test kiến trúc trong CI, schema riêng, mỗi module có chủ sở hữu.

## Tham khảo

- [Jimmy Bogard: Vertical Slice Architecture](https://www.jimmybogard.com/vertical-slice-architecture/)
- [Martin Fowler: MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html)
- [Simon Brown: Modular Monoliths](https://simonbrown.je/)
- [NestJS: Modules](https://docs.nestjs.com/modules)

---

Bài trước: [Layered, Hexagonal, Onion, Clean](02-layered-hexagonal-onion-clean.md) · Bài sau: [NestJS: cấu trúc và testing](04-nestjs-structure-testing.md)
