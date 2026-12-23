---
title: "Tactical design: Entity, Value Object, Aggregate và các khối còn lại"
status: done
---

# Tactical design: Entity, Value Object, Aggregate và các khối còn lại

> [!summary] Tóm tắt 30 giây
> - **Entity** so sánh bằng danh tính, **Value Object** so sánh bằng giá trị và bất biến.
> - **Aggregate** là ranh giới **nhất quán**: chỉ đi vào qua **aggregate root**, lưu trong một transaction.
> - Aggregate nên nhỏ, tham chiếu aggregate khác bằng **ID**.
> - **Domain Event** ghi lại việc đã xảy ra. **Domain Service** chứa luật không thuộc riêng object nào.
> - **Factory** lo tạo phức tạp, **Specification** đóng gói điều kiện để tái sử dụng và kết hợp.

## Mục lục

- [1. Value Object](#1-value-object)
- [2. Entity](#2-entity)
- [3. Aggregate](#3-aggregate)
- [4. Domain Event](#4-domain-event)
- [5. Domain Service](#5-domain-service)
- [6. Factory](#6-factory)
- [7. Specification](#7-specification)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

Các khối Repository và Application Service ở [bài 05](05-repository-application-service.md). Mọi đoạn code TypeScript thuần dưới đây chạy được bằng `node file.ts` (Node 26 xoá kiểu khi chạy, nên tránh cú pháp không xoá được như `enum` hay parameter property).

## 1. Value Object

Không có danh tính: hai tờ 100.000 đồng đổi cho nhau được. Bốn tính chất: **bất biến**, **so sánh theo giá trị**, **tự kiểm tra hợp lệ**, **mang hành vi**.

```ts
class Money {
  readonly amount: number;
  readonly currency: string;

  private constructor(amount: number, currency: string) {
    this.amount = amount;
    this.currency = currency;
    Object.freeze(this);
  }

  static of(amount: number, currency: string): Money {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(`Số tiền không hợp lệ: ${amount}`);
    return new Money(amount, currency);
  }

  add(other: Money): Money {
    if (other.currency !== this.currency) throw new Error('Khác loại tiền');
    return Money.of(this.amount + other.amount, this.currency);
  }

  equals(other: Money): boolean {
    return this.amount === other.amount && this.currency === other.currency;
  }
}

const a = Money.of(100_000, 'VND');
console.log(a === Money.of(100_000, 'VND'), a.equals(Money.of(100_000, 'VND'))); // false true
console.log(a.add(a).amount, a.amount); // 200000 100000
```

Tiền lưu bằng **số nguyên đơn vị nhỏ nhất** (hoặc kiểu decimal), không dùng số thực: `0.1 + 0.2 !== 0.3`.

Với giá trị chỉ cần một ràng buộc, **branded type** nhẹ hơn class:

```ts
type Email = string & { readonly __brand: 'Email' };

function parseEmail(raw: string): Email {
  const value = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(value)) throw new Error('Email không hợp lệ');
  return value as Email;
}

const welcome = (to: Email) => `gửi tới ${to}`;
console.log(welcome(parseEmail(' A@Example.com '))); // gửi tới a@example.com
// welcome('abc'); // lỗi khi type-check: string không gán được cho Email
```

| ❌ Primitive obsession | ✅ |
|---|---|
| `transfer(string, string, number, string)` | `transfer(AccountId, AccountId, Money)` |
| Kiểm tra email ở năm nơi | Một lần khi tạo `Email` |

## 2. Entity

Có **identity** bền qua thời gian: khách đổi tên, đổi địa chỉ vẫn là khách đó.

```ts
class Customer {
  readonly id: string;
  #name: string;

  constructor(id: string, name: string) {
    this.id = id;
    this.#name = name;
  }

  get name() { return this.#name; }

  rename(name: string): void {
    if (!name.trim()) throw new Error('Tên không được rỗng');
    this.#name = name.trim();
  }

  equals(other: Customer): boolean {
    return this.id === other.id;
  }
}

const before = new Customer('c-1', 'An');
const after = new Customer('c-1', 'Bình');
console.log(before.equals(after)); // true
```

- Sinh ID ở application (`randomUUID()`, UUIDv7, ULID) giúp object hợp lệ ngay khi tạo, không chờ database.
- Đặt method theo nghiệp vụ (`rename`, `suspend`), không tạo setter hàng loạt.

| | Entity | Value Object |
|---|---|---|
| So sánh | theo ID | theo toàn bộ giá trị |
| Thay đổi | có vòng đời | thay bằng object mới |
| Ví dụ | Order, Customer | Money, Address, DateRange |

Cùng khái niệm có thể khác loại theo context: "ghế" là Entity khi bán vé có số ghế, là Value Object khi chỉ đếm số lượng.

## 3. Aggregate

Một nhóm entity và value object được thay đổi như **một đơn vị** để giữ **invariant** (luật luôn phải đúng). Ví dụ: "tổng đơn không vượt hạn mức", "một đơn không có hai dòng cùng sản phẩm".

```mermaid
flowchart TD
    Client["Application service"] --> Root["Order (aggregate root)"]
    subgraph Agg["Aggregate Order"]
        Root --> L1["OrderLine"]
        Root --> L2["OrderLine"]
        L1 --> M["Money"]
    end
    Root -. "customerId" .-> Cu["Aggregate Customer"]
    L1 -. "productId" .-> Pr["Aggregate Product"]
```

Quy tắc thiết kế (theo *Effective Aggregate Design* của Vaughn Vernon):

1. Bảo vệ invariant **bên trong** một ranh giới nhất quán.
2. Thiết kế aggregate **nhỏ**.
3. Tham chiếu aggregate khác bằng **ID**.
4. Ngoài ranh giới, dùng **eventual consistency**.

Đi kèm là quy tắc thực hành: **một transaction sửa một aggregate**.

```ts
class Cart {
  #lines = new Map<string, number>(); // productId -> số lượng

  add(productId: string, quantity: number): void {
    const next = (this.#lines.get(productId) ?? 0) + quantity;
    if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Số lượng không hợp lệ');
    if (next > 10) throw new Error('Mỗi sản phẩm tối đa 10');
    this.#lines.set(productId, next);
  }

  // trả bản sao: bên ngoài không sửa được lén
  lines(): [string, number][] {
    return [...this.#lines];
  }
}

const cart = new Cart();
cart.add('book', 8);
cart.lines()[0]![1] = 99;
console.log(cart.lines()); // [ [ 'book', 8 ] ]
try {
  cart.add('book', 3);
} catch (error) {
  console.log((error as Error).message); // Mỗi sản phẩm tối đa 10
}
```

### Aggregate to quá

`Customer` chứa mọi `Order` của khách: mỗi lần đặt đơn phải nạp hàng nghìn đơn, hai đơn đồng thời xung đột nhau. Tách `Order` riêng, giữ `customerId`. Nếu luật "tổng công nợ không quá X" cần **tức thì**, hãy tạo một aggregate nhỏ cho đúng luật đó (`CreditAccount { limit, used }`) thay vì nhét cả đơn vào khách.

### Concurrency

Hai request cùng đọc một aggregate rồi ghi đè nhau làm mất invariant. Cách thường dùng là **optimistic locking** bằng cột `version`:

```sql
UPDATE orders SET status = $2, version = version + 1
WHERE id = $1 AND version = $3;  -- 0 dòng bị ảnh hưởng nghĩa là có người sửa trước
```

Tranh chấp cao (một món flash sale) thì cân nhắc khoá bi quan (`SELECT … FOR UPDATE`) hoặc cập nhật nguyên tử. Xem [lock và deadlock](../../05-database/sql/18-locks-deadlocks.md).

> [!warning] Version của aggregate
> Chỉ sửa một `OrderLine` thì `version` của **root** cũng phải tăng, nếu không hai thay đổi trên hai dòng cùng lọt qua và phá luật tổng.

## 4. Domain Event

Sự việc **đã xảy ra** mà nghiệp vụ quan tâm. Đặt tên quá khứ, bất biến, chỉ chứa dữ liệu thuần (serialize được).

| | Domain Event | Integration Event |
|---|---|---|
| Phạm vi | Trong một bounded context | Giữa các context/service |
| Nội dung | Theo model nội bộ, đổi thoải mái hơn | Hợp đồng công khai, có **version** |
| Gửi qua | In-process | Broker (Kafka, RabbitMQ…) |

Aggregate **ghi lại** event, không tự gửi. Sau khi lưu thành công mới phát đi:

```ts
type AccountEvent = { type: 'AccountClosed'; accountId: string; occurredAt: string };

class Account {
  #closed = false;
  #events: AccountEvent[] = [];
  readonly id: string;

  constructor(id: string) { this.id = id; }

  close(now: Date): void {
    if (this.#closed) return; // gọi lại không sinh event thứ hai
    this.#closed = true;
    this.#events.push({ type: 'AccountClosed', accountId: this.id, occurredAt: now.toISOString() });
  }

  pullEvents(): AccountEvent[] {
    const events = this.#events;
    this.#events = [];
    return events;
  }
}

const account = new Account('a-1');
account.close(new Date('2026-01-01T00:00:00Z'));
account.close(new Date('2026-01-02T00:00:00Z'));
console.log(account.pullEvents().length, account.pullEvents().length); // 1 0
```

Phát event ra ngoài một cách tin cậy cần **outbox**, xem [bài 05](05-repository-application-service.md#4-domain-event-và-outbox).

> [!note] Domain event không phải event sourcing
> Event sourcing lưu **chuỗi event làm nguồn sự thật** và dựng lại trạng thái từ đó. Domain event vẫn dùng được khi bạn lưu trạng thái bình thường.

## 5. Domain Service

Dùng khi một luật cần **nhiều aggregate** hoặc không thuộc tự nhiên về object nào. Stateless, tên theo nghiệp vụ, không gọi database hay HTTP.

```ts
type Account = { id: string; balance: number; frozen: boolean };

// luật chuyển tiền liên quan hai tài khoản, không thuộc riêng bên nào
function transfer(from: Account, to: Account, amount: number): [Account, Account] {
  if (from.id === to.id) throw new Error('Không chuyển cho chính mình');
  if (from.frozen || to.frozen) throw new Error('Tài khoản bị khoá');
  if (amount <= 0 || amount > from.balance) throw new Error('Số tiền không hợp lệ');
  return [
    { ...from, balance: from.balance - amount },
    { ...to, balance: to.balance + amount },
  ];
}

const [a, b] = transfer({ id: 'a', balance: 500, frozen: false }, { id: 'b', balance: 0, frozen: false }, 200);
console.log(a.balance, b.balance); // 300 200
```

Ví dụ này sửa hai aggregate. Nếu cùng một database, lưu chung một transaction là ngoại lệ chấp nhận được khi **ghi rõ lý do**. Nếu khác service, dùng saga hoặc ledger.

| | Domain Service | Application Service |
|---|---|---|
| Chứa | Luật nghiệp vụ | Điều phối: nạp, gọi, lưu |
| Biết repository, transaction | Không | Có |
| Domain expert hiểu được | Có | Không cần |

## 6. Factory

Dùng khi việc tạo aggregate hợp lệ có nhiều bước, nhiều nhánh, hoặc cần dữ liệu từ object khác. Thường chỉ là **static method**, không cần class riêng.

```ts
type Voucher = { code: string; percent: number; expiresAt: Date; issuedTo: string };

const Voucher = {
  welcome(customerId: string, now: Date): Voucher {
    return {
      code: `HELLO-${customerId.toUpperCase()}`,
      percent: 10,
      expiresAt: new Date(now.getTime() + 7 * 86_400_000),
      issuedTo: customerId,
    };
  },
};

console.log(Voucher.welcome('c1', new Date('2026-01-01T00:00:00Z')).expiresAt.toISOString());
// 2026-01-08T00:00:00.000Z
```

Phân biệt **tạo mới** (chạy luật, phát event) và **dựng lại từ database** (`restore`: không phát event, không áp luật tạo mới, vì dữ liệu cũ có thể được tạo theo luật cũ).

## 7. Specification

Biến một điều kiện nghiệp vụ thành object **có tên** và **kết hợp được**.

```ts
interface Spec<T> {
  isSatisfiedBy(candidate: T): boolean;
}

const spec = <T>(isSatisfiedBy: (c: T) => boolean): Spec<T> => ({ isSatisfiedBy });
const and = <T>(...specs: Spec<T>[]) => spec<T>((c) => specs.every((s) => s.isSatisfiedBy(c)));
const not = <T>(s: Spec<T>) => spec<T>((c) => !s.isSatisfiedBy(c));

type Buyer = { orderCount: number; overdueInvoices: number };
const isLoyal = spec<Buyer>((b) => b.orderCount >= 10);
const hasDebt = spec<Buyer>((b) => b.overdueInvoices > 0);
const canPayLater = and(isLoyal, not(hasDebt));

console.log(canPayLater.isSatisfiedBy({ orderCount: 12, overdueInvoices: 0 })); // true
console.log(canPayLater.isSatisfiedBy({ orderCount: 12, overdueInvoices: 1 })); // false
```

Dùng khi cùng một điều kiện xuất hiện nhiều nơi hoặc người dùng cấu hình kết hợp. Một `if` dùng một chỗ thì để là method. Muốn lọc trong database, specification phải dịch được sang truy vấn (dữ liệu thay vì closure), nếu không sẽ phải nạp hết về bộ nhớ.

## 8. Câu hỏi phỏng vấn

> [!question]- Entity và Value Object khác nhau thế nào?
> Entity có identity và vòng đời, bằng nhau khi cùng ID. Value Object không có identity, bằng nhau khi cùng giá trị, bất biến và tự kiểm tra hợp lệ.

> [!question]- Aggregate root để làm gì?
> Là cửa duy nhất để sửa aggregate, nên mọi invariant được kiểm tra một chỗ. Repository chỉ làm việc với root.

> [!question]- Vì sao nên tham chiếu aggregate khác bằng ID?
> Tránh nạp cả đồ thị object, giữ ranh giới transaction rõ, giảm xung đột, và tách được sang service khác sau này.

> [!question]- Cần đảm bảo nhất quán giữa hai aggregate thì sao?
> Mặc định eventual consistency qua domain event, có xử lý bù. Nếu nghiệp vụ thật sự cần tức thì, xem lại ranh giới aggregate, hoặc chấp nhận một transaction hai aggregate có chủ đích.

> [!question]- Domain Service khác Application Service thế nào?
> Domain Service chứa luật nghiệp vụ, không biết hạ tầng. Application Service điều phối use case: nạp, gọi domain, lưu, transaction.

## Tham khảo

- [DDD Reference](https://www.domainlanguage.com/ddd/reference/)
- [Effective Aggregate Design, Vaughn Vernon](https://www.dddcommunity.org/library/vernon_2011/)
- [Martin Fowler: DDD Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html)
- [Martin Fowler: Value Object](https://martinfowler.com/bliki/ValueObject.html)
- [Evans & Fowler: Specifications](https://martinfowler.com/apsupp/spec.pdf)

---

Bài trước: [Event Storming](03-event-storming.md) · Bài sau: [Repository và Application Service](05-repository-application-service.md)
