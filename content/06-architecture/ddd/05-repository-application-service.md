---
title: "Repository, Application Service, transaction và outbox"
status: done
---

# Repository, Application Service, transaction và outbox

> [!summary] Tóm tắt 30 giây
> - **Repository** cho cảm giác một "bộ sưu tập" aggregate: mỗi aggregate root một repository.
> - **Application Service** điều phối một use case: nạp → gọi domain → lưu. Không chứa luật.
> - **Transaction** bao một use case, thường một aggregate.
> - Ghi database và gửi message là hai hệ thống: dùng **outbox** để không mất event.
> - Đọc dữ liệu cho màn hình không cần đi qua aggregate (tách query, CQRS nhẹ).

## Mục lục

- [1. Repository](#1-repository)
- [2. Application Service](#2-application-service)
- [3. Transaction và Unit of Work](#3-transaction-và-unit-of-work)
- [4. Domain event và outbox](#4-domain-event-và-outbox)
- [5. Đọc dữ liệu: CQRS](#5-đọc-dữ-liệu-cqrs)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Repository

```ts
interface Order { id: string; status: string }

// port: nói bằng ngôn ngữ domain
interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  save(order: Order): Promise<void>;
}

class InMemoryOrderRepository implements OrderRepository {
  #rows = new Map<string, Order>();
  async findById(id: string) {
    const row = this.#rows.get(id);
    return row ? structuredClone(row) : null; // bản sao, giống database thật
  }
  async save(order: Order) {
    this.#rows.set(order.id, structuredClone(order));
  }
}

const repo = new InMemoryOrderRepository();
await repo.save({ id: 'o1', status: 'DRAFT' });
const loaded = await repo.findById('o1');
loaded!.status = 'PLACED'; // chưa save thì không đổi dữ liệu đã lưu
console.log((await repo.findById('o1'))!.status); // DRAFT
```

| ❌ | ✅ |
|---|---|
| `Repository<OrderLine>` riêng | Chỉ repository cho aggregate root |
| Trả row/entity ORM cho application | Trả aggregate của domain (mapper ở infrastructure) |
| `GenericRepository<T>` với `find(where: any)` | Method có tên nghiệp vụ: `findUnpaidBefore(date)` |
| Trả `QueryBuilder` ra ngoài | Giữ mọi truy vấn bên trong |
| 30 method phục vụ báo cáo | Báo cáo dùng query riêng |

**Repository khác DAO:** DAO xoay quanh bảng, repository xoay quanh aggregate (một `save` có thể ghi nhiều bảng).

### Repository và ORM

- **TypeORM, MikroORM** có sẵn repository, nhưng đó là repository **theo bảng/entity ORM**, chưa phải repository theo aggregate.
- **Prisma, Drizzle** trả dữ liệu thuần: viết mapper row ↔ domain khá tự nhiên.
- Gắn decorator ORM thẳng lên entity domain thì ít code hơn, đổi lại domain bị ORM chi phối (cần constructor rỗng, field mutable, lazy loading). Với core domain phức tạp nên tách; với phần đơn giản thì dùng chung là hợp lý.

## 2. Application Service

Khung quen thuộc:

```mermaid
sequenceDiagram
    participant C as Controller
    participant S as Application Service
    participant R as Repository
    participant O as Aggregate
    C->>S: command
    S->>R: findById
    R-->>S: order
    S->>O: cancel(reason)
    O-->>S: OK hoặc DomainError
    S->>R: save
    R-->>S: lưu dữ liệu và outbox
    S-->>C: kết quả
```

```ts
class Order {
  status = 'PLACED';
  readonly id: string;
  constructor(id: string) { this.id = id; }
  cancel(): void {
    if (this.status === 'SHIPPED') throw new Error('Đã giao, không huỷ được');
    this.status = 'CANCELLED';
  }
}
interface Orders { findById(id: string): Promise<Order | null>; save(o: Order): Promise<void> }

class CancelOrder {
  readonly #orders: Orders;
  constructor(orders: Orders) { this.#orders = orders; }

  async execute(command: { orderId: string }): Promise<void> {
    const order = await this.#orders.findById(command.orderId);
    if (!order) throw new Error('Không tìm thấy đơn');
    order.cancel(); // luật nằm ở đây, không phải trong service
    await this.#orders.save(order);
  }
}

const data = new Map([['o1', new Order('o1')]]);
const useCase = new CancelOrder({
  findById: async (id) => data.get(id) ?? null,
  save: async (o) => void data.set(o.id, o),
});
await useCase.execute({ orderId: 'o1' });
console.log(data.get('o1')!.status); // CANCELLED
```

Trách nhiệm: nhận command, **phân quyền theo use case** (ai được huỷ đơn này), idempotency, mở transaction, gọi domain, lưu, trả DTO.

> [!tip] Phép thử
> Nếu xoá controller và gọi use case từ cron job hay message consumer mà luật vẫn đủ, bạn đã tách đúng.

### Validate ở đâu

| Loại | Ví dụ | Nơi kiểm tra |
|---|---|---|
| Hình dạng | thiếu field, sai kiểu | Biên: DTO + schema |
| Quyền | đơn của người khác | Application |
| Invariant | đơn rỗng không đặt được | Domain |
| Duy nhất toàn hệ | email đã tồn tại | **Unique constraint** trong database, application dịch lỗi |

Kiểm tra trùng bằng `findByEmail` rồi `insert` có race condition: chỉ constraint mới chắc chắn.

## 3. Transaction và Unit of Work

**Unit of Work** theo dõi các thay đổi và ghi tất cả trong một transaction. MikroORM có sẵn (`EntityManager.flush()`). Với driver thuần, repository tự mở transaction trong `save`, hoặc application nhận một "transaction runner":

```ts
interface Tx { readonly statements: string[] }
interface TransactionRunner { run<T>(work: (tx: Tx) => Promise<T>): Promise<T> }

const committed: string[] = [];
const runner: TransactionRunner = {
  async run(work) {
    const tx: Tx = { statements: [] };
    const result = await work(tx); // ném lỗi thì không tới dòng commit
    committed.push(...tx.statements);
    return result;
  },
};

await runner.run(async (tx) => { tx.statements.push('UPDATE orders'); });
await runner.run(async (tx) => {
  tx.statements.push('UPDATE stock');
  throw new Error('hỏng');
}).catch(() => {});
console.log(committed); // [ 'UPDATE orders' ]
```

Cách khác là truyền transaction ngầm bằng `AsyncLocalStorage` (các thư viện như `@nestjs-cls/transactional` làm việc này): chữ ký method gọn hơn, đổi lại luồng khó thấy hơn.

**Không** gọi API ngoài trong transaction: giữ lock lâu, và lệnh gọi đã đi thì rollback không thu lại được.

## 4. Domain event và outbox

```ts
// ❌ dual write: hai hệ thống, không có transaction chung
await db.save(order);
await broker.publish(event); // process chết ở đây: đơn đã lưu, event mất
```

Đảo thứ tự cũng sai: event đã gửi mà lưu thất bại.

```mermaid
sequenceDiagram
    participant A as Application
    participant DB as Database
    participant W as Relay
    participant B as Broker
    participant C as Consumer
    A->>DB: BEGIN, ghi order, ghi outbox, COMMIT
    W->>DB: đọc dòng outbox chưa gửi
    W->>B: publish
    W->>DB: đánh dấu đã gửi
    B->>C: deliver, có thể lặp
    C->>C: bỏ qua nếu eventId đã xử lý
```

```sql
CREATE TABLE outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  published_at timestamptz
);

-- relay: nhiều worker không lấy trùng dòng
SELECT id, type, payload FROM outbox
WHERE published_at IS NULL
ORDER BY id
LIMIT 100
FOR UPDATE SKIP LOCKED;
```

- Outbox cho **at-least-once**: relay có thể gửi lại, nên consumer phải **idempotent**.
- `SKIP LOCKED` với nhiều worker **không giữ thứ tự** toàn cục. Cần thứ tự theo aggregate thì dùng một relay, chia theo aggregate ID, hoặc CDC (Debezium đọc WAL).
- Handler **trong cùng process** (sau commit) đơn giản hơn nhưng mất event khi process chết. Chỉ dùng cho việc mất được.

Xem [microservices](../microservices/01-overview.md) cho saga và [Kafka](../kafka-study-pack/00-overview/00-how-to-use-this-pack.md).

## 5. Đọc dữ liệu: CQRS

Aggregate được tối ưu để **ghi đúng**, không để hiển thị. Màn hình danh sách đơn kèm tên khách nên truy vấn thẳng:

```ts
type OrderRow = { id: string; customerName: string; total: number };
interface OrderQueries {
  listByStatus(status: string, limit: number): Promise<OrderRow[]>;
}

const queries: OrderQueries = {
  listByStatus: async (_status, limit) => [{ id: 'o1', customerName: 'An', total: 100 }].slice(0, limit),
};
console.log(await queries.listByStatus('PLACED', 10));
// [ { id: 'o1', customerName: 'An', total: 100 } ]
```

| Mức | Là gì | Khi nào |
|---|---|---|
| Tách method/handler | Command và query riêng, chung database | Mặc định tốt khi đã có aggregate |
| Read model riêng | Bảng/view được cập nhật từ event | Truy vấn nặng, chấp nhận trễ |
| Database riêng | Ghi một nơi, đọc nơi khác (search engine…) | Tải đọc rất lớn |

CQRS **không** đòi hỏi event sourcing hay hai database.

### `@nestjs/cqrs`

NestJS có package `@nestjs/cqrs` (bản 12.x đi với Nest 12): `CommandBus`, `QueryBus`, `EventBus`, `@CommandHandler`, `AggregateRoot` với `apply()`/`commit()`, saga bằng RxJS.

| Được | Mất |
|---|---|
| Controller chỉ biết bus, handler tách rõ | Thêm gián tiếp, khó "go to definition" |
| Cấu trúc thống nhất cho nhiều use case | Thừa với app nhỏ |
| `AggregateRoot` sẵn cách gom event | Domain phụ thuộc package của framework |

`EventBus` chạy **trong process**, không thay được outbox.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Application service đầy `if` nghiệp vụ | Đưa luật vào aggregate/domain service |
| Service gọi service gọi service, không rõ transaction ở đâu | Một handler cho một use case |
| `save` không kiểm tra `version` | Optimistic locking |
| Publish broker trong transaction | Outbox |
| Retry không idempotent | Idempotency key hoặc bảng đã-xử-lý |

## 7. Câu hỏi phỏng vấn

> [!question]- Repository khác gì DAO hay ORM repository?
> Repository theo aggregate root, interface do domain định nghĩa, trả object domain. DAO và ORM repository theo bảng.

> [!question]- Dual write là gì, giải quyết thế nào?
> Ghi hai hệ thống không chung transaction, một bên thành công một bên lỗi. Dùng outbox (hoặc CDC), consumer idempotent.

> [!question]- Outbox có đảm bảo exactly-once không?
> Không. Nó đảm bảo event không bị mất, nhưng có thể gửi lặp. Hiệu ứng đúng-một-lần đạt được nhờ consumer idempotent.

> [!question]- Có nên đọc danh sách qua aggregate không?
> Thường không: nạp thừa dữ liệu, dễ N+1. Dùng query trả DTO thẳng.

## Tham khảo

- [Martin Fowler: Repository](https://martinfowler.com/eaaCatalog/repository.html)
- [Martin Fowler: Unit of Work](https://martinfowler.com/eaaCatalog/unitOfWork.html)
- [Martin Fowler: CQRS](https://martinfowler.com/bliki/CQRS.html)
- [microservices.io: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [PostgreSQL: SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- [NestJS: CQRS](https://docs.nestjs.com/recipes/cqrs)

---

Bài trước: [Các khối tactical](04-tactical-building-blocks.md) · Bài sau: [Ví dụ NestJS](06-nestjs-ordering-example.md)
