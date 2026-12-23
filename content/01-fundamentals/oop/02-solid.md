---
title: "SOLID: năm nguyên tắc thiết kế"
status: done
---

# SOLID: năm nguyên tắc thiết kế

> [!summary] Tóm tắt 30 giây
>
> | Chữ | Nguyên tắc | Một câu |
> |---|---|---|
> | **S** | Single Responsibility | Một module chỉ phục vụ một lý do thay đổi |
> | **O** | Open/Closed | Thêm tính năng bằng code mới, ít sửa code cũ |
> | **L** | Liskov Substitution | Lớp con thay được lớp cha mà không gây bất ngờ |
> | **I** | Interface Segregation | Không ép phụ thuộc vào thứ không dùng |
> | **D** | Dependency Inversion | Nghiệp vụ phụ thuộc vào abstraction, không vào chi tiết |

SOLID là **gợi ý để giảm chi phí thay đổi**, không phải luật phải áp dụng ở mọi file.

## S: Single Responsibility

"Trách nhiệm" là **lý do thay đổi**, thường ứng với một nhóm người yêu cầu (kế toán, vận hành, marketing…). Không có nghĩa là "mỗi class một method".

```ts
// ❌ đổi cách tính thuế, đổi mẫu email, đổi database đều phải sửa class này
class Invoice {
  total(items: number[]) { return items.reduce((a, b) => a + b, 0) * 1.1; }
  saveToDatabase() { /* SQL */ }
  sendEmail() { /* SMTP, HTML */ }
}
```

```ts
// ✅ tách theo lý do thay đổi
class InvoiceCalculator {
  total(items: number[], taxRate: number) {
    return items.reduce((a, b) => a + b, 0) * (1 + taxRate);
  }
}
interface InvoiceRepository { save(total: number): Promise<void>; }
interface InvoiceMailer { send(to: string, total: number): Promise<void>; }

console.log(new InvoiceCalculator().total([100, 200], 0.1).toFixed(0)); // 330
```

**Dấu hiệu vi phạm:** tên class có `Manager`, `Utils` chứa mọi thứ; hai người sửa cùng file vì hai việc không liên quan; test một hàm phải dựng cả database và SMTP.

## O: Open/Closed

```ts
// ❌ mỗi phương thức thanh toán mới lại sửa hàm này
function fee(method: string, amount: number) {
  if (method === 'card') return amount * 0.02;
  if (method === 'wallet') return amount * 0.01;
  return 0;
}
```

```ts
// ✅ thêm phương thức mới = thêm một mục
type FeeRule = (amount: number) => number;

const feeRules: Record<string, FeeRule> = {
  card: (a) => a * 0.02,
  wallet: (a) => a * 0.01,
};

function fee(method: string, amount: number): number {
  const rule = feeRules[method];
  if (!rule) throw new Error(`Không hỗ trợ: ${method}`);
  return rule(amount);
}

feeRules.bank = () => 5;
console.log(fee('card', 1000), fee('bank', 1000)); // 20 5
```

Bản cũ còn **âm thầm trả 0** với phương thức lạ. Bản mới báo lỗi.

> [!warning] Đừng đoán trước mọi thay đổi
> Hai nhánh `if` chưa cần abstraction. Tách khi biến thể thứ ba xuất hiện hoặc chắc chắn sắp có.

## L: Liskov Substitution

Code đang dùng kiểu cha phải chạy đúng khi nhận kiểu con. Lớp con không được:

- đòi hỏi **đầu vào chặt hơn** lớp cha;
- hứa **đầu ra yếu hơn**;
- ném lỗi mà lớp cha không ném, hoặc phá bất biến của lớp cha.

```ts
// ❌ Square kế thừa Rectangle
class Rectangle {
  w = 0; h = 0;
  setWidth(v: number) { this.w = v; }
  setHeight(v: number) { this.h = v; }
  area() { return this.w * this.h; }
}
class Square extends Rectangle {
  override setWidth(v: number) { this.w = this.h = v; }
  override setHeight(v: number) { this.w = this.h = v; }
}

function resize(r: Rectangle) {
  r.setWidth(5);
  r.setHeight(4);
  return r.area();          // người viết mong 20
}
console.log(resize(new Rectangle()), resize(new Square())); // 20 16
```

```ts
// ✅ hai hình độc lập, bất biến, chung một hợp đồng nhỏ
interface Shape { area(): number; }
const rectangle = (w: number, h: number): Shape => ({ area: () => w * h });
const square = (side: number): Shape => rectangle(side, side);
console.log(square(4).area()); // 16
```

**Dấu hiệu vi phạm:** method override chỉ `throw new Error('không hỗ trợ')`; nơi gọi phải viết `if (x instanceof Con)`.

## I: Interface Segregation

```ts
// ❌ máy in đời cũ bị ép cài scan và fax
interface Machine {
  print(doc: string): void;
  scan(): string;
  fax(to: string): void;
}
```

```ts
// ✅ interface nhỏ theo nhu cầu của người dùng nó
interface Printer { print(doc: string): string; }
interface Scanner { scan(): string; }

const basicPrinter: Printer = { print: (d) => `in ${d}` };
const officeMachine: Printer & Scanner = { print: (d) => `in ${d}`, scan: () => 'ảnh' };

function printReport(p: Printer) { return p.print('báo cáo'); }
console.log(printReport(basicPrinter)); // in báo cáo
```

Trong TypeScript có thể lấy đúng phần cần: `function notify(user: Pick<User, 'email' | 'name'>)`.

## D: Dependency Inversion

```mermaid
flowchart LR
    subgraph Sai["Trước"]
        A1["OrderService"] --> B1["PostgresOrderRepository"]
    end
    subgraph Dung["Sau"]
        A2["OrderService"] --> I["OrderRepository<br/>(interface)"]
        B2["PostgresOrderRepository"] -. implements .-> I
        T["InMemoryOrderRepository"] -. implements .-> I
    end
```

```ts
type Order = { id: string; total: number };

// Interface do phía NGHIỆP VỤ định nghĩa, theo nhu cầu của nó
interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
}

class OrderService {
  #repo: OrderRepository;
  constructor(repo: OrderRepository) { this.#repo = repo; }

  async place(order: Order) {
    if (order.total <= 0) throw new Error('Tổng tiền không hợp lệ');
    if (await this.#repo.findById(order.id)) throw new Error('Trùng đơn');
    await this.#repo.save(order);
  }
}

// Trong test: không cần database
class InMemoryOrderRepository implements OrderRepository {
  #data = new Map<string, Order>();
  async save(o: Order) { this.#data.set(o.id, o); }
  async findById(id: string) { return this.#data.get(id); }
}

const repo = new InMemoryOrderRepository();
await new OrderService(repo).place({ id: 'A1', total: 100 });
console.log((await repo.findById('A1'))?.total); // 100
```

| Khái niệm | Là gì |
|---|---|
| **DIP** | Nguyên tắc: phụ thuộc vào abstraction |
| **Dependency Injection** | Kỹ thuật: đưa phụ thuộc từ ngoài vào (qua constructor) |
| **IoC container** | Công cụ tự tạo và nối các phụ thuộc (NestJS, InversifyJS) |

Trong NestJS, interface biến mất lúc runtime nên phải dùng token:

```ts
export const ORDER_REPOSITORY = Symbol('ORDER_REPOSITORY');

@Module({
  providers: [{ provide: ORDER_REPOSITORY, useClass: PostgresOrderRepository }],
})
export class OrderModule {}

@Injectable()
export class OrderService {
  constructor(@Inject(ORDER_REPOSITORY) private readonly repo: OrderRepository) {}
}
```

## Khi nào đừng áp dụng

- Script chạy một lần, prototype.
- Chỉ có một cài đặt và không cần thay trong test: interface thêm một lớp đọc code mà không được gì.
- CRUD đơn giản: ba tầng abstraction cho một câu `SELECT` là thừa.

## Câu hỏi phỏng vấn

> [!question]- Nguyên tắc nào bạn thấy bị vi phạm nhiều nhất?
> Thường là SRP (service phình to) và DIP (nghiệp vụ gọi thẳng ORM, SDK). Nên trả lời kèm một ví dụ thật bạn đã sửa và nó giúp được gì.

> [!question]- SRP khác ISP thế nào?
> SRP nói về **lý do thay đổi** của một module. ISP nói về **bề mặt** mà người dùng module phải phụ thuộc vào.

## Tham khảo

- Robert C. Martin, *Clean Architecture*, phần III.
- Trước đó: [OOP](01-oop.md)
