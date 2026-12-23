---
title: "CQRS và Event Sourcing"
status: done
---

# CQRS và Event Sourcing

> [!summary] Tóm tắt 30 giây
> - **CQRS**: tách model **ghi** (command) và model **đọc** (query). Có thể chung database.
> - **Event Sourcing**: lưu **chuỗi sự kiện** làm nguồn sự thật, trạng thái là kết quả fold các sự kiện.
> - Hai thứ độc lập: CQRS không cần event sourcing. Event sourcing thì hầu như cần CQRS để truy vấn.
> - Cả hai là lựa chọn **cục bộ** cho vài phần phức tạp, không phải kiến trúc cho cả hệ thống.

## Mục lục

- [1. CQRS](#1-cqrs)
- [2. Event sourcing](#2-event-sourcing)
- [3. Aggregate event-sourced bằng TypeScript](#3-aggregate-event-sourced-bằng-typescript)
- [4. Event store](#4-event-store)
- [5. Snapshot, version schema, dữ liệu cá nhân](#5-snapshot-version-schema-dữ-liệu-cá-nhân)
- [6. Khi nào dùng](#6-khi-nào-dùng)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. CQRS

```mermaid
flowchart LR
    C["Command"] --> WM["Write model: aggregate, invariant"]
    WM --> WDB[("write store")]
    WDB -- "event / CDC" --> P["projector"]
    P --> RDB[("read model")]
    Q["Query"] --> RDB
```

| Mức | Cách làm | Nhất quán |
|---|---|---|
| Tách code | Command handler và query handler riêng, chung bảng | Tức thời |
| Tách model | View/materialized view trong cùng DB | Tức thời hoặc trễ khi refresh |
| Tách store | Ghi PostgreSQL, đọc Elasticsearch/Redis | Eventual |

Bắt đầu ở mức thấp nhất giải quyết được vấn đề. `@nestjs/cqrs` cho `CommandBus`, `QueryBus`, `EventBus`, xem [NestJS CQRS](../../04-backend/nestjs/15-websockets-microservices-cqrs.md#4-cqrs). `EventBus` này chạy trong process và không bền vững.

## 2. Event sourcing

```text
State-stored:    account = { balance: 70 }                     (mất lịch sử)
Event-sourced:   AccountOpened, Deposited 100, Withdrawn 30    (suy ra balance = 70)
```

```mermaid
sequenceDiagram
    participant H as Command handler
    participant ES as Event store
    H->>ES: đọc stream account-42
    ES-->>H: events, version=3
    H->>H: fold ra state, kiểm invariant, sinh event mới
    H->>ES: append, expectedVersion=3
    alt version đã đổi
        ES-->>H: xung đột, đọc lại và thử lại
    else ok
        ES-->>H: version=4
    end
```

Event là **sự thật đã xảy ra**: không sửa, không xoá. Sai thì ghi event bù.

## 3. Aggregate event-sourced bằng TypeScript

```ts
type Event =
  | { type: 'Opened'; owner: string }
  | { type: 'Deposited'; amount: number }
  | { type: 'Withdrawn'; amount: number };

type State = { open: boolean; balance: number };
const initial: State = { open: false, balance: 0 };

// apply: thuần, không kiểm tra, không side effect
const apply = (s: State, e: Event): State => {
  switch (e.type) {
    case 'Opened': return { open: true, balance: 0 };
    case 'Deposited': return { ...s, balance: s.balance + e.amount };
    case 'Withdrawn': return { ...s, balance: s.balance - e.amount };
  }
};

// decide: kiểm invariant, trả event mới
const withdraw = (s: State, amount: number): Event[] => {
  if (!s.open) throw new Error('chưa mở tài khoản');
  if (amount <= 0 || amount > s.balance) throw new Error('số tiền không hợp lệ');
  return [{ type: 'Withdrawn', amount }];
};

class Store {
  private streams = new Map<string, Event[]>();
  load(id: string) { return [...(this.streams.get(id) ?? [])]; }
  append(id: string, expectedVersion: number, events: Event[]) {
    const cur = this.streams.get(id) ?? [];
    if (cur.length !== expectedVersion) throw new Error('concurrency conflict');
    this.streams.set(id, [...cur, ...events]);
  }
}

const store = new Store();
store.append('a1', 0, [{ type: 'Opened', owner: 'u1' }, { type: 'Deposited', amount: 100 }]);

const history = store.load('a1');
const state = history.reduce(apply, initial);
const first = withdraw(state, 80);
const second = withdraw(state, 80);           // cùng đọc số dư 100

store.append('a1', history.length, first);
try {
  store.append('a1', history.length, second);
} catch (e) {
  console.log((e as Error).message);          // concurrency conflict
}
console.log(store.load('a1').reduce(apply, initial).balance); // 20
```

Optimistic concurrency theo version chính là thứ giữ invariant "không rút quá số dư".

## 4. Event store

Dùng database quan hệ là đủ cho nhiều trường hợp:

```sql
CREATE TABLE events (
  global_position bigint GENERATED ALWAYS AS IDENTITY,
  stream_id       text NOT NULL,
  version         int  NOT NULL,
  type            text NOT NULL,
  data            jsonb NOT NULL,
  metadata        jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (stream_id, version)     -- chặn hai người ghi cùng version
);
```

Projector đọc theo `global_position` và lưu checkpoint. Lưu ý: identity được cấp trước khi commit, nên transaction commit muộn có thể xuất hiện "phía sau" checkpoint. Cần xử lý khoảng hở (chờ, hoặc tuần tự hoá việc ghi).

Sản phẩm chuyên dụng: KurrentDB (tên mới của EventStoreDB), Axon Server, Marten (trên PostgreSQL, .NET).

**Kafka không phải event store cho aggregate**: không đọc hiệu quả riêng một stream theo ID và không có điều kiện `expectedVersion` khi produce. Kafka hợp để **phát** event ra ngoài.

## 5. Snapshot, version schema, dữ liệu cá nhân

- **Snapshot**: stream dài thì lưu state tại version N, chỉ đọc event sau N. Là tối ưu, xoá đi dựng lại được.
- **Đổi schema event**: thêm field tuỳ chọn, hoặc **upcaster** chuyển event cũ sang dạng mới khi đọc. Không sửa dữ liệu cũ.
- **Replay**: projector phải không tạo side effect (không gửi lại email khi dựng lại read model).
- **Quyền được xoá**: event bất biến mâu thuẫn với yêu cầu xoá dữ liệu cá nhân. Cách làm: không đưa PII vào event (chỉ tham chiếu), hoặc **crypto-shredding** (mã hoá theo từng chủ thể, xoá khoá).

## 6. Khi nào dùng

| | Hợp | Không hợp |
|---|---|---|
| CQRS | Đọc và ghi khác hẳn nhau về hình dạng hoặc tải | CRUD đơn giản |
| Event sourcing | Cần lịch sử đầy đủ và giải thích "vì sao ra trạng thái này": tài chính, kho, quy trình nhiều bước | Muốn mỗi audit log (bảng audit là đủ), team chưa quen, cần xoá dữ liệu thường xuyên |

Event sourcing rất khó tháo ra sau này: quyết định cẩn thận.

## 7. Lỗi thường gặp

```text
❌ Event kiểu "OrderUpdated" chứa cả object
✅ Event mang ý định: ShippingAddressChanged

❌ apply() gọi API, đọc đồng hồ, sinh ID
✅ apply thuần, thời gian và ID nằm sẵn trong event

❌ Command handler kiểm tra invariant trên read model (trễ)
✅ Kiểm trên write model

❌ Publish thẳng event nội bộ cho service khác
✅ Dịch sang integration event có version
```

## 8. Câu hỏi phỏng vấn

> [!question]- CQRS có bắt buộc hai database không?
> Không. Tách mô hình trong code đã là CQRS. Hai store là bước tiếp khi cần.

> [!question]- Người dùng ghi xong đọc chưa thấy, xử lý sao?
> Trả kết quả từ write side, chờ projection đạt version trả về (client gửi kèm), hoặc đọc write model cho đúng màn hình đó.

> [!question]- Kiểm tra "email duy nhất" trong event sourcing?
> Invariant xuyên aggregate. Dùng bảng reservation có unique constraint trong cùng database, hoặc một aggregate đại diện cho email.

## Tham khảo

- [Martin Fowler: CQRS](https://martinfowler.com/bliki/CQRS.html)
- [Martin Fowler: Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)
- [Event sourcing pattern](https://microservices.io/patterns/data/event-sourcing.html)
- [NestJS CQRS](https://docs.nestjs.com/recipes/cqrs)

Bài trước: [Outbox, inbox](./08-outbox-inbox-idempotency.md) · Bài sau: [Resilience](./10-resilience.md)
