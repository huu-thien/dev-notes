---
title: "SOLID: năm nguyên tắc thiết kế"
status: done
---

# SOLID: năm nguyên tắc thiết kế

> [!summary] Tóm tắt
>
> | Chữ | Nguyên tắc | Một câu |
> |---|---|---|
> | **S** | Single Responsibility | Một module chỉ có một lý do thay đổi |
> | **O** | Open/Closed | Thêm hành vi bằng code mới, không sửa code đã test |
> | **L** | Liskov Substitution | Subtype thay được supertype mà caller không phải biết |
> | **I** | Interface Segregation | Client không phụ thuộc vào method nó không gọi |
> | **D** | Dependency Inversion | Business logic phụ thuộc vào abstraction, không phụ thuộc vào detail |

Điểm chung của cả năm: mỗi nguyên tắc là một cách **khoanh vùng thay đổi**. Khi yêu cầu đổi, số file phải sửa và số chỗ có thể hỏng càng ít càng tốt. SOLID không phải luật. Mỗi nguyên tắc đổi lấy một chi phí cụ thể (thêm class, thêm indirection), và có lúc chi phí đó lớn hơn lợi ích.

## Nguồn gốc

O được Bertrand Meyer phát biểu trong *Object-Oriented Software Construction* (1988). L bắt nguồn từ Barbara Liskov, trình bày về data abstraction và hierarchy (1987), và được chính thức hoá cùng Jeannette Wing năm 1994. S, I, D được Robert C. Martin hệ thống hoá trong các bài viết đầu những năm 2000. Cái tên "SOLID" được Michael Feathers đặt sau đó. Các mốc năm và cách quy công này là từ trí nhớ, chưa kiểm lại trong bài này; nếu trích dẫn trong tài liệu chính thức, hãy đối chiếu nguồn gốc.

## S: Single Responsibility

"Responsibility" ở đây là **lý do thay đổi**. Lý do đó thường tương ứng với một nhóm stakeholder: kế toán đổi cách tính thuế, vận hành đổi cách lưu hoá đơn, marketing đổi mẫu email. Nguyên tắc không có nghĩa "mỗi class một method"; một class có năm method vẫn đúng SRP nếu cả năm chỉ thay đổi vì cùng một lý do.

Ví dụ dưới đây có ba lý do thay đổi trong một class:

```ts
type Db = { insert(table: string, row: Record<string, unknown>): Promise<void> };
type Smtp = { send(to: string, subject: string, html: string): Promise<void> };

// ❌ một class vừa tính tiền, vừa ghi DB, vừa gửi mail
class Invoice {
  items: number[];
  customerEmail: string;

  constructor(items: number[], customerEmail: string) {
    this.items = items;
    this.customerEmail = customerEmail;
  }

  total(): number {
    const subtotal = this.items.reduce((a, b) => a + b, 0);
    return Math.round(subtotal * 1.1);          // thuế 10% viết cứng
  }

  async save(db: Db): Promise<void> {
    await db.insert('invoices', { total: this.total(), email: this.customerEmail });
  }

  async sendEmail(smtp: Smtp): Promise<void> {
    await smtp.send(this.customerEmail, 'Hoá đơn', `<p>Tổng: ${this.total()}</p>`);
  }
}
```

Trace yêu cầu "miền Nam thuế 8%, miền Bắc giữ 10%". Với bản trên, phải thêm tham số region vào `total()`. `total()` được gọi từ cả `save` và `sendEmail`, nên `save` và `sendEmail` cũng phải đổi theo, dù chúng không liên quan tới thuế. Nếu quên truyền region ở một chỗ, TypeScript báo lỗi thiếu tham số, nhưng nếu có giá trị mặc định thì lỗi im lặng: hoá đơn miền Nam lưu DB với thuế 10%. Để test riêng logic thuế, phải dựng `Invoice` với email, và nếu test chạy qua các method thì phải có cả `Db` và `Smtp` giả. Đây là dấu hiệu của SRP bị vi phạm: một thay đổi nghiệp vụ kéo theo hai chức năng không liên quan.

Bản đã tách theo lý do thay đổi:

```ts
// ✅ mỗi phần có một lý do thay đổi
interface TaxPolicy { rateFor(region: string): number; }

class InvoiceCalculator {
  #tax: TaxPolicy;
  constructor(tax: TaxPolicy) { this.#tax = tax; }

  total(items: number[], region: string): number {
    const subtotal = items.reduce((a, b) => a + b, 0);
    return Math.round(subtotal * (1 + this.#tax.rateFor(region)));
  }
}

class InvoiceStore {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  async save(total: number, email: string): Promise<void> {
    await this.#db.insert('invoices', { total, email });
  }
}

// Test logic thuế không cần DB hay SMTP
const policy: TaxPolicy = { rateFor: (r) => (r === 'South' ? 0.08 : 0.10) };
const calc = new InvoiceCalculator(policy);
console.log(calc.total([100, 200], 'South')); // 324
console.log(calc.total([100, 200], 'North')); // 330
```

Trace yêu cầu mới: chỉ `TaxPolicy` có implementation mới, `InvoiceCalculator` nhận policy qua constructor nên không đổi. `InvoiceStore` không liên quan tới thuế nên không mở ra. Nếu bảng `invoices` thêm cột, chỉ `InvoiceStore` đổi, và test thuế không đụng tới. Chi phí: ba type thay vì một, và phải có chỗ lắp ghép (composition root) để tạo `InvoiceCalculator` với `TaxPolicy` cụ thể. Chỗ làm tròn `Math.round` cũng là quyết định nghiệp vụ: làm tròn ở từng dòng hay ở tổng cần được chốt rõ, vì hai cách cho kết quả khác nhau.

**Khi nào over-engineering:** một script xuất hoá đơn 50 dòng, chỉ có một loại thuế và không ai cần test riêng, không cần tách. Tín hiệu nên tách là: hai lý do thay đổi thật sự tồn tại, và chúng thay đổi với tần suất khác nhau. Nếu hai người (kế toán và kỹ sư DB) thường xuyên sửa cùng một file vì hai việc không liên quan, đó là tín hiệu rõ nhất.

## O: Open/Closed

Meyer phát biểu: module nên **mở để mở rộng, đóng để sửa đổi**. Nghĩa là thêm hành vi không đòi hỏi sửa code đã được test. Cơ chế thực tế là xác định **điểm biến thể** (variation point), chỗ code đang rẽ nhánh theo loại, và đưa việc rẽ nhánh đó ra khỏi function.

```ts
// ❌ mỗi phương thức thanh toán mới lại sửa hàm này
function fee(method: string, amount: number): number {
  if (method === 'card') return amount * 0.02;
  if (method === 'wallet') return amount * 0.01;
  return 0;
}

fee('bnak', 1000); // 0: gõ sai tên phương thức, không có lỗi nào
```

Trace yêu cầu thêm phí cố định 5 cho `bank`. Với bản này, phải sửa `fee`, và mọi thay đổi sau đó đều làm lại test cho cả `card` và `wallet`. Lỗi nguy hiểm hơn là dòng `return 0`: một typo như `'bnak'` được tính phí bằng 0, không exception, không log. Đây là lỗi im lặng và thường chỉ được phát hiện khi đối soát.

```ts
// ✅ thêm phương thức mới = thêm một mục vào registry
type FeeRule = (amount: number) => number;

function createFeeRules(): Map<string, FeeRule> {
  return new Map<string, FeeRule>([
    ['card', (a) => a * 0.02],
    ['wallet', (a) => a * 0.01],
  ]);
}

function fee(rules: Map<string, FeeRule>, method: string, amount: number): number {
  const rule = rules.get(method);
  if (!rule) throw new Error(`Không hỗ trợ phương thức: ${method}`);
  return rule(amount);
}

const rules = createFeeRules();
rules.set('bank', () => 5); // phần mở rộng: nằm ở module đăng ký, không sửa fee
console.log(fee(rules, 'card', 1000), fee(rules, 'bank', 1000)); // 20 5
try { fee(rules, 'bnak', 1000); } catch (e) { console.log((e as Error).message); }
// Không hỗ trợ phương thức: bnak
```

Trace `fee(rules, 'bnak', 1000)`: `Map.get` trả `undefined`, nên ném lỗi thay vì trả 0. Ba điểm cần để ý:

- **Dùng `Map`, không dùng object literal làm registry.** Với object thường, `rules['toString']` tra cứu lên `Object.prototype` và lấy được một function có sẵn. Với `Map`, `get('toString')` trả `undefined`. Đây là lỗi thật, không phải lý thuyết.
- **Registry là state toàn cục khi dùng chung.** `rules.set('bank', ...)` ở một module làm thay đổi hành vi của mọi nơi khác dùng cùng `Map`. Test có thể thấy `bank` tồn tại hoặc không tuỳ thứ tự chạy. Vì vậy `createFeeRules()` được dùng để mỗi test có registry riêng.
- **Open/Closed không có nghĩa là không bao giờ sửa.** Hàm `fee` đã đóng; registry thì vẫn là nơi thay đổi khi có phương thức mới. Lợi ích là phần thay đổi nằm ở một chỗ đăng ký, không rải trong logic.

> [!warning] Đừng đoán trước mọi thay đổi
> Hai nhánh `if` chưa cần abstraction. Quy tắc ba lần (rule of three) là heuristic thực dụng: lần đầu viết thẳng, lần hai chấp nhận trùng lặp, lần ba mới trích abstraction, vì lúc đó mới thấy điểm chung thật sự. Abstraction viết sớm thường đoán sai hướng mở rộng và phải viết lại.

## L: Liskov Substitution

Liskov phát biểu: nếu S là subtype của T, mọi chỗ dùng object kiểu T phải chạy đúng khi thay bằng object kiểu S, mà không làm chương trình sai theo cách mà người dùng T không mong đợi. Điều này không phải là kiểm tra về cú pháp. Compiler chỉ kiểm tra chữ ký (signature); LSP nói về **hợp đồng hành vi**: precondition (điều kiện đầu vào), postcondition (điều kiện đầu ra) và invariant (điều luôn đúng về state).

Từ đó, subtype không được:

- đòi hỏi đầu vào chặt hơn supertype;
- hứa đầu ra yếu hơn supertype;
- ném lỗi mà supertype không ném, hoặc làm thay đổi invariant của supertype.

```ts
// ❌ Square inheritance Rectangle
class Rectangle {
  w = 0; h = 0;
  setWidth(v: number): void { this.w = v; }
  setHeight(v: number): void { this.h = v; }
  area(): number { return this.w * this.h; }
}

class Square extends Rectangle {
  override setWidth(v: number): void { this.w = this.h = v; }
  override setHeight(v: number): void { this.w = this.h = v; }
}

function resize(r: Rectangle): number {
  r.setWidth(5);
  r.setHeight(4);
  return r.area();   // người viết hàm này mong 20: setHeight không được đổi width
}

console.log(resize(new Rectangle()), resize(new Square())); // 20 16
```

Trace `resize(new Square())`: `setWidth(5)` đặt `w = h = 5`. `setHeight(4)` đặt `w = h = 4`, và đã làm thay đổi `w` mà caller không yêu cầu. Area là 16. Invariant "setHeight không đổi width" của `Rectangle` bị phá. TypeScript không báo lỗi, vì chữ ký của `Square` khớp với `Rectangle`. Đây là điểm LSP khác với các nguyên tắc khác: lỗi chỉ thấy khi chạy, và chỉ khi caller dựa vào hành vi mà supertype hứa.

Cách sửa là không mô hình hoá Square như subtype có setter, mà để hình là giá trị bất biến:

```ts
// ✅ hai hình độc lập, bất biến, chung một hợp đồng nhỏ
interface Shape { area(): number; }

const rectangle = (w: number, h: number): Shape => ({ area: () => w * h });
const square = (side: number): Shape => rectangle(side, side);

console.log(square(4).area()); // 16
```

Không còn setter để phá invariant, và `square` chỉ là một cách tạo `rectangle`. Nếu cần "đổi kích thước", trả về object mới (`withWidth(w)`) thay vì sửa object cũ. Lưu ý trong thực tế: "hình vuông là hình chữ nhật" đúng trong toán học, nhưng LSP hỏi về **hành vi có thể thay đổi**, không hỏi về định nghĩa toán học.

### Lỗ hổng LSP mà TypeScript không chặn

TypeScript kiểm tra tham số của method theo kiểu **bivariant** (chấp nhận cả hai chiều), còn function type khai báo dạng property thì kiểm tra theo kiểu contravariant khi bật `strictFunctionTypes`. Hệ quả: hai cách khai báo cùng một ý nghĩa cho kết quả compile khác nhau.

```ts
class Animal { name = 'animal'; }
class Cat extends Animal { meow(): string { return 'meo'; } }
class Dog extends Animal { bark(): string { return 'gâu'; } }

interface Feeder { feed(food: Animal): void; }        // method syntax: bivariant
const catOnly: Feeder = {
  feed(food: Cat) { console.log(food.meow()); },      // TypeScript chấp nhận
};

// catOnly.feed(new Dog()); // compile được, nhưng runtime: food.meow is not a function
```

Nếu đổi `feed(food: Animal): void;` thành `feed: (food: Animal) => void;` (property syntax), TypeScript sẽ báo lỗi ở `catOnly`. Trade-off: method syntax được thiết kế để tương thích với các API cũ có tham số đôi khi bị hẹp; bù lại, người viết interface phải tự chịu trách nhiệm cho LSP. Với code mới, ưu tiên property syntax hoặc kiểm tra kiểu dữ liệu ở biên.

**Hiểu sai thường gặp:**
- "LSP = subclass chạy được." Chạy được chưa đủ; subclass còn phải giữ hợp đồng mà caller dựa vào.
- "LSP = đúng theo phân loại đời thực." Ví dụ hình vuông cho thấy phân loại có thể đúng mà hành vi vẫn sai.
- "Dấu hiệu nhận biết: `if (x instanceof Sub)` trong caller." Đây là dấu hiệu rõ nhất: caller đã biết về subtype, nên subtype không còn thay thế được.

## I: Interface Segregation

Interface nên nhỏ theo nhu cầu của **client dùng nó**. Vi phạm xảy ra khi một interface gộp nhiều khả năng mà đa số client không dùng; mỗi implementation buộc phải cung cấp cả những method không liên quan.

```ts
interface Machine {
  print(doc: string): string;
  scan(): string;
  fax(to: string): void;
}

// ❌ máy in đơn giản bị ép cài scan và fax
const cheap: Machine = {
  print: (doc) => `in ${doc}`,
  scan: () => { throw new Error('Không hỗ trợ quét'); },
  fax: () => { throw new Error('Không hỗ trợ fax'); },
};
```

Trace khi thêm `copy()` vào `Machine`: mọi implementation phải đổi, kể cả máy in chỉ in. Nếu code nào đó gọi `scan()` trên mọi `Machine` trong một danh sách, `cheap` ném lỗi lúc chạy. Đây là LSP bị vi phạm do ISP: interface buộc `cheap` phải có hành vi giả, và caller không thể biết `scan` có thật hay không chỉ nhìn vào type.

```ts
// ✅ interface nhỏ theo nhu cầu của người dùng nó
interface Printer { print(doc: string): string; }
interface Scanner { scan(): string; }

const basicPrinter: Printer = { print: (doc) => `in ${doc}` };
const officeMachine: Printer & Scanner = {
  print: (doc) => `in ${doc}`,
  scan: () => 'ảnh quét',
};

function printReport(p: Printer): string { return p.print('báo cáo'); }
console.log(printReport(basicPrinter));  // in báo cáo
console.log(printReport(officeMachine)); // in báo cáo
```

Trace `printReport(basicPrinter)`: hàm yêu cầu `Printer`, nên chỉ cần `print`. Không có `scan` giả nào. Khi thêm `copy()`, chỉ interface `Copier` mới có nó, và chỉ những nơi thực sự copy mới phải implement.

Trong TypeScript, cùng ý tưởng được áp dụng ở biên hàm bằng cách chỉ nhận đúng phần cần:

```ts
type User = { id: string; email: string; name: string; passwordHash: string };

function notify(user: Pick<User, 'email' | 'name'>): string {
  return `${user.name} <${user.email}>`;
}

const u: User = { id: '1', email: 'an@example.com', name: 'An', passwordHash: 'h' };
console.log(notify(u)); // An <an@example.com>
```

`notify` không thể đọc `passwordHash` dù object truyền vào có đủ field. Đây là ISP ở mức hàm, không cần khai báo interface mới.

**Hiểu sai thường gặp:**
- "ISP = mỗi method một interface." Kết quả là hàng trăm interface một method, khó đọc và không ai dùng chung. ISP nhóm các method mà **một client** cùng dùng, không tách theo từng method.
- "ISP = giảm số method của class." Class có thể implement nhiều interface nhỏ; số method toàn class không phải thước đo.
- "SRP và ISP giống nhau." SRP nói về **lý do thay đổi** của một module. ISP nói về **bề mặt** mà client phải phụ thuộc vào. Module có thể một lý do thay đổi nhưng vẫn có bề mặt rộng.

## D: Dependency Inversion

Hai vế của nguyên tắc: (1) module cấp cao (business logic) không phụ thuộc vào module cấp thấp (database, SMTP, HTTP); (2) cả hai phụ thuộc vào abstraction, và abstraction thuộc về phía business. "Inversion" nghĩa là hướng phụ thuộc **ở compile time** bị đảo: detail phụ thuộc vào policy, không phải ngược lại. Lưu ý: lời gọi lúc runtime vẫn đi từ business xuống database; cái đảo là mũi tên phụ thuộc trong code.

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

// ❌ business logic import thẳng lớp của database
class PostgresOrderRepository {
  async save(o: Order): Promise<void> { /* INSERT ... */ }
  async findById(id: string): Promise<Order | undefined> { /* SELECT ... */ return undefined; }
}

class OrderService {
  #repo = new PostgresOrderRepository(); // không thay được nếu không sửa OrderService
  async place(order: Order): Promise<void> {
    if (order.total <= 0) throw new Error('Tổng tiền không hợp lệ');
    await this.#repo.save(order);
  }
}
```

Trace test `place`: `OrderService` tự tạo Postgres repository trong field initializer, nên mọi test đều cần database thật. Không có cách nào truyền bản giả vào, trừ khi monkey-patch module, và đó là cách test dễ vỡ.

```ts
// ✅ interface do phía NGHIỆP VỤ định nghĩa, theo nhu cầu của nó
interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
}

class OrderService {
  #repo: OrderRepository;
  constructor(repo: OrderRepository) { this.#repo = repo; }

  async place(order: Order): Promise<void> {
    if (order.total <= 0) throw new Error('Tổng tiền không hợp lệ');
    if (await this.#repo.findById(order.id)) throw new Error('Trùng đơn');
    await this.#repo.save(order);
  }
}

// Test không cần database
class InMemoryOrderRepository implements OrderRepository {
  #data = new Map<string, Order>();
  async save(o: Order): Promise<void> { this.#data.set(o.id, o); }
  async findById(id: string): Promise<Order | undefined> { return this.#data.get(id); }
}

const repo = new InMemoryOrderRepository();
await new OrderService(repo).place({ id: 'A1', total: 100 });
console.log((await repo.findById('A1'))?.total); // 100
```

Trace: `OrderService` chỉ biết `OrderRepository`. Khi chạy production, composition root truyền `PostgresOrderRepository` vào; khi test, truyền `InMemoryOrderRepository`. Business logic không đổi. Hướng mũi tên compile-time đã đảo: `PostgresOrderRepository` phụ thuộc vào interface do nghiệp vụ định nghĩa.

### Edge case: abstraction không tự động đúng về concurrency

Phiên bản trên có check-then-act: `findById` rồi `save`, với một `await` xen giữa. Hai lệnh `place` cùng `id` chạy gần như đồng thời sẽ cùng thấy "chưa tồn tại":

```ts
const svc = new OrderService(new InMemoryOrderRepository());
const results = await Promise.allSettled([
  svc.place({ id: 'A1', total: 100 }),
  svc.place({ id: 'A1', total: 100 }),
]);
console.log(results.map((r) => r.status)); // [ 'fulfilled', 'fulfilled' ]
```

Cơ chế: `place` thứ nhất dừng ở `await findById` và nhường event loop. `place` thứ hai chạy, cũng gọi `findById` và nhận `undefined` vì chưa có gì được lưu. Khi cả hai tiếp tục, cả hai đều gọi `save`. Không có exception nào, và `Map` chỉ giữ một bản vì ghi đè theo key. DIP không sửa được lỗi này, vì lỗi nằm ở **giao thức** giữa check và write, không nằm ở cách lắp ghép.

Cách sửa là đưa check và write thành một thao tác atomic ngay trong interface, để implementation chịu trách nhiệm (trong SQL là unique constraint hoặc `INSERT ... ON CONFLICT`):

```ts
interface OrderRepository {
  // false nếu id đã tồn tại. Kiểm tra và ghi là một thao tác không thể bị xen giữa.
  insertIfAbsent(order: Order): Promise<boolean>;
}

class OrderService {
  #repo: OrderRepository;
  constructor(repo: OrderRepository) { this.#repo = repo; }

  async place(order: Order): Promise<void> {
    if (order.total <= 0) throw new Error('Tổng tiền không hợp lệ');
    if (!(await this.#repo.insertIfAbsent(order))) throw new Error('Trùng đơn');
  }
}

class InMemoryOrderRepository implements OrderRepository {
  #data = new Map<string, Order>();
  async insertIfAbsent(o: Order): Promise<boolean> {
    if (this.#data.has(o.id)) return false;  // không có await giữa has và set
    this.#data.set(o.id, o);
    return true;
  }
  get size(): number { return this.#data.size; }
}
```

Trace lại hai lệnh đồng thời: `insertIfAbsent` thứ nhất chạy đồng bộ từ `has` đến `set`, trả `true`. Lệnh thứ hai thấy `has` là true, trả `false`, và `place` ném `Trùng đơn`. Kết quả là `[ 'fulfilled', 'rejected' ]` và `size` là 1. Lưu ý: "atomic" ở đây đúng vì JavaScript chạy một luồng và không có `await` giữa hai bước. Với database nhiều connection, tính atomic đến từ constraint của DB, không đến từ code JavaScript.

NestJS dùng DI container để lắp ghép các phụ thuộc. Interface không tồn tại lúc chạy nên container không dùng được nó làm key; ta phải dùng token:

```ts
// Minh hoạ, cần NestJS và experimentalDecorators; không chạy độc lập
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

Ba khái niệm dễ nhầm:

| Khái niệm | Là gì | Ghi chú |
|---|---|---|
| **DIP** | Nguyên tắc thiết kế: phụ thuộc vào abstraction, abstraction thuộc về policy | Không phụ thuộc công cụ |
| **Dependency Injection** | Kỹ thuật: phụ thuộc được truyền từ ngoài vào, thường qua constructor | Có thể làm DI mà vẫn phụ thuộc concrete class |
| **IoC container** | Công cụ tự tạo và nối phụ thuộc theo khai báo (NestJS, InversifyJS) | Tiện nhưng không bắt buộc |

Ví dụ: `new OrderService(new PostgresOrderRepository())` là DI nhưng không phải DIP, vì `OrderService` vẫn phụ thuộc vào Postgres trong type. Ngược lại, DIP có thể áp dụng mà không có container: một hàm `main()` tự lắp ghép là đủ.

## Khi nào đừng áp dụng

- **Script chạy một lần, prototype.** Chi phí thêm interface và indirection lớn hơn lợi ích khi không có thay đổi nào về sau.
- **Chỉ có một implementation và test chạy được bằng integration thật với chi phí thấp.** Interface chỉ là một lớp để đọc thêm. Chỉ trừu tượng hoá khi có ít nhất một lý do cụ thể: cần thay implementation, cần test đơn vị nhanh, hoặc có biến thể thứ hai đã xác định.
- **CRUD đơn giản.** Ba tầng abstraction cho một câu `SELECT` là thừa. Với các thư viện bên ngoài, đừng bọc mọi thứ bằng interface chỉ vì DIP; bọc khi bạn cần kiểm soát hành vi hoặc đã có kế hoạch thay.
- **Tín hiệu nên áp dụng:** test bắt buộc phải có hạ tầng thật, hai lý do thay đổi thật sự đang xung đột trong cùng một file, hoặc biến thể thứ ba sắp đến và đã thấy điểm chung.

## Câu hỏi phỏng vấn

> [!question]- Nguyên tắc nào thường bị vi phạm nhất trong thực tế?
> Thường là SRP (service phình to, gom thêm việc mỗi khi có tính năng mới) và DIP (business logic gọi thẳng ORM hoặc SDK, khiến test cần cả database). Khi trả lời, nên kể một ví dụ cụ thể đã sửa và nói rõ nó giúp được gì, ví dụ việc test logic thuế không còn cần database. Chỉ nêu con số đo được nếu bạn thực sự đã đo.

> [!question]- SRP khác ISP thế nào?
> SRP nói về **lý do thay đổi** của một module. ISP nói về **bề mặt** mà client phải phụ thuộc vào. Một module có thể có một lý do thay đổi nhưng vẫn có interface rộng, và ngược lại.

> [!question]- DIP có bắt buộc dùng DI container không?
> Không. DIP là nguyên tắc về hướng phụ thuộc trong code. Container chỉ là một cách tự động hoá việc lắp ghép. Một hàm `main()` tạo object và truyền vào constructor vẫn đạt DIP nếu business chỉ phụ thuộc vào interface.

## Tham khảo

- Robert C. Martin, *Clean Architecture*, phần III (Design Principles).
- Robert C. Martin, "Design Principles and Design Patterns" (2000): bài viết gốc hệ thống hoá các nguyên tắc S, O, L, I, D.
- Barbara Liskov và Jeannette Wing, "A Behavioral Notion of Subtyping" (ACM TOPLAS, 1994): định nghĩa hình thức của LSP.
- Trước đó: [OOP](01-oop.md)
