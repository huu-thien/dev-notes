---
title: "UML thực dụng: sequence, class, state"
status: done
---

# UML thực dụng: sequence, class, state

> [!summary] Tóm tắt 30 giây
> - UML (OMG, bản hiện hành 2.5.1) có nhiều loại sơ đồ, thực tế dùng nhiều nhất: **sequence**, **class**, **state machine**.
> - Sequence: ai gọi ai theo thời gian. Class: cấu trúc và quan hệ. State: một đối tượng được chuyển trạng thái thế nào.
> - Vẽ để trao đổi, không cần đủ mọi ký hiệu.

## Mục lục

- [1. Sequence diagram](#1-sequence-diagram)
- [2. Class diagram](#2-class-diagram)
- [3. State machine diagram](#3-state-machine-diagram)
- [4. Từ state diagram sang code](#4-từ-state-diagram-sang-code)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Sequence diagram

| Khái niệm | Ý nghĩa |
|---|---|
| Lifeline | Đường dọc của một thành phần |
| Message đồng bộ | Đầu mũi tên đặc: người gọi chờ |
| Message bất đồng bộ | Đầu mũi tên hở: gửi rồi đi tiếp |
| Reply | Nét đứt |
| Activation | Thanh trên lifeline khi đang xử lý |
| Fragment | `alt`, `opt`, `loop`, `par`, `ref` |

```mermaid
sequenceDiagram
    participant C as Client
    participant O as Order API
    participant P as Payment
    participant Q as Queue
    C->>+O: POST /orders
    par gọi song song
        O->>P: kiểm tra hạn mức
        P-->>O: ok
    and
        O->>O: kiểm tra tồn kho
    end
    loop retry tối đa 2 lần khi lỗi tạm thời
        O->>P: charge (idempotency key)
        P-->>O: captured
    end
    O-)Q: OrderPlaced
    O-->>-C: 201 Created
```

Vẽ sequence khi: thứ tự quan trọng, có nhiều bên, có nhánh lỗi, race condition (vẽ hai luồng xen nhau sẽ thấy ngay).

## 2. Class diagram

| Quan hệ | Mermaid | Ví dụ |
|---|---|---|
| Kế thừa | `<\|--` | `Dog` là `Animal` |
| Implement | `<\|..` | `PostgresRepo` hiện thực `OrderRepository` |
| Composition | `*--` | `Order` gồm `OrderLine` |
| Aggregation | `o--` | `Team` gom `Member` |
| Association | `-->` | `Order` tham chiếu `Customer` |
| Dependency | `..>` | `Controller` dùng `Dto` |

```mermaid
classDiagram
    class Order {
        -id string
        -status OrderStatus
        +addLine(productId, qty) void
        +pay() void
    }
    class OrderLine {
        -productId string
        -qty int
    }
    class OrderStatus {
        <<enumeration>>
        PENDING
        PAID
        CANCELLED
    }
    class OrderRepository {
        <<interface>>
        +findById(id) Order
        +save(order) void
    }
    class PgOrderRepository
    Order "1" *-- "1..*" OrderLine
    Order --> OrderStatus
    OrderRepository <|.. PgOrderRepository
    OrderRepository ..> Order
```

Multiplicity: `1`, `0..1`, `*`, `1..*`. Chỉ vẽ thuộc tính và phương thức phục vụ điều đang bàn. Nguyên tắc thiết kế đằng sau sơ đồ xem phần OOP và [DDD](../ddd/01-ddd.md).

## 3. State machine diagram

Cú pháp chuyển trạng thái: `sự kiện [điều kiện] / hành động`.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Paid: pay [đủ tiền] / phát OrderPaid
    Pending --> Cancelled: cancel
    Pending --> Cancelled: timeout 15 phút
    Paid --> Fulfilling: start
    state Fulfilling {
        [*] --> Picking
        Picking --> Packing
        Packing --> [*]
    }
    Fulfilling --> Shipped: handover
    Paid --> Refunding: cancel
    Refunding --> Cancelled: refunded
    Shipped --> [*]
    Cancelled --> [*]
```

Vẽ state diagram giúp lộ ra câu hỏi bị bỏ sót: huỷ khi đang đóng gói thì sao? event đến muộn ở trạng thái `Cancelled` thì sao?

## 4. Từ state diagram sang code

Bảng chuyển trạng thái tường minh, TypeScript kiểm giúp độ đầy đủ.

```ts
type Status = 'pending' | 'paid' | 'shipped' | 'cancelled';
type Event = 'pay' | 'ship' | 'cancel';

const transitions: Record<Status, Partial<Record<Event, Status>>> = {
  pending: { pay: 'paid', cancel: 'cancelled' },
  paid: { ship: 'shipped', cancel: 'cancelled' },
  shipped: {},
  cancelled: {},
};

export function next(status: Status, event: Event): Status {
  const to = transitions[status][event];
  if (!to) throw new Error(`không thể ${event} khi đang ${status}`);
  return to;
}

console.log(next(next('pending', 'pay'), 'ship')); // shipped
try {
  next('shipped', 'cancel');
} catch (e) {
  console.log((e as Error).message); // không thể cancel khi đang shipped
}
```

Khi lưu vào database, cập nhật có điều kiện theo trạng thái cũ để tránh hai request cùng chuyển:

```sql
UPDATE orders SET status = 'paid' WHERE id = $1 AND status = 'pending';
```

Luồng phức tạp hơn (lồng nhau, timer, song song) có thể dùng thư viện statechart như XState.

## 5. Lỗi thường gặp

```text
❌ Sequence không có nhánh lỗi
✅ Ít nhất nhánh thất bại quan trọng (timeout, từ chối)

❌ Class diagram chép nguyên mọi class của dự án
✅ Vài class liên quan đến câu hỏi

❌ Nhầm activity diagram với state diagram
✅ Activity: các bước công việc. State: trạng thái của một đối tượng

❌ Nhiều boolean isPaid, isShipped, isCancelled
✅ Một trường trạng thái + bảng chuyển
```

## 6. Câu hỏi phỏng vấn

> [!question]- Khi nào vẽ sequence, khi nào state?
> Sequence cho một kịch bản giữa nhiều đối tượng. State cho toàn bộ vòng đời của một đối tượng qua mọi kịch bản.

> [!question]- Association, aggregation, composition?
> Association là quan hệ tham chiếu chung. Aggregation là gom nhóm "có", phần sống độc lập. Composition là sở hữu mạnh, phần chết cùng tổng thể.

> [!question]- Đảm bảo code không chuyển trạng thái sai?
> Một nơi duy nhất quyết định chuyển (domain object hoặc bảng transition), cập nhật DB có điều kiện, test mọi cặp trạng thái và sự kiện.

## Tham khảo

- [OMG UML specification](https://www.omg.org/spec/UML/)
- [Mermaid class diagram](https://mermaid.js.org/syntax/classDiagram.html)
- [Mermaid state diagram](https://mermaid.js.org/syntax/stateDiagram.html)
- [XState](https://stately.ai/docs/xstate)

Bài trước: [C4 model](./03-c4-model.md) · Bài sau: [ERD](./05-erd.md)
