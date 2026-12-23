---
title: "OOP: lập trình hướng đối tượng với TypeScript"
status: done
---

# OOP: lập trình hướng đối tượng với TypeScript

> [!summary] Tóm tắt 30 giây
> - Object gộp **dữ liệu** và **hành vi** thao tác trên dữ liệu đó.
> - Bốn tính chất: **đóng gói**, **trừu tượng**, **kế thừa**, **đa hình**.
> - Giá trị lớn nhất nằm ở đóng gói (giữ dữ liệu luôn hợp lệ) và đa hình (thêm biến thể mà không sửa code cũ).
> - Ưu tiên **composition** hơn kế thừa.

## 1. Class và object

**Class** là khuôn mẫu, **object** (instance) là thực thể tạo ra từ khuôn đó.

```ts
class BankAccount {
  owner: string;
  #balance = 0;                       // private thật ở runtime

  constructor(owner: string) {
    this.owner = owner;
  }

  deposit(amount: number): void {
    if (amount <= 0) throw new Error('Số tiền phải dương');
    this.#balance += amount;
  }

  get balance(): number {
    return this.#balance;
  }
}

const account = new BankAccount('An');
account.deposit(100);
console.log(account.balance); // 100
```

> [!note] TypeScript khác Java/C++
> JavaScript dùng **prototype**: `class` là cú pháp gọn phía trên cơ chế đó. Method nằm trên `BankAccount.prototype` và được mọi instance dùng chung; field thì mỗi instance có riêng.

### `this` phụ thuộc cách gọi

```ts
class Counter {
  count = 0;
  increase() { this.count++; }
  increaseSafe = () => { this.count++; };
}

const c = new Counter();
const { increase, increaseSafe } = c;
increaseSafe();
console.log(c.count); // 1
// increase();  → TypeError: this là undefined
```

Khi truyền method làm callback, dùng arrow function hoặc `.bind(obj)`.

## 2. Đóng gói (Encapsulation)

Không phải chỉ là "để field private rồi viết getter/setter". Mục tiêu là **không ai đưa object vào trạng thái sai được**.

```ts
// ❌ ai cũng sửa được, quy tắc nằm rải rác ở nơi gọi
const order = { status: 'PAID', items: [] as string[] };
order.status = 'DRAFT';
```

```ts
// ✅ chỉ đổi trạng thái qua hành vi có kiểm tra
type Status = 'DRAFT' | 'PAID' | 'SHIPPED';

class Order {
  #status: Status = 'DRAFT';
  #items: string[] = [];

  add(item: string) {
    if (this.#status !== 'DRAFT') throw new Error('Đơn đã khoá');
    this.#items.push(item);
  }

  pay() {
    if (this.#items.length === 0) throw new Error('Đơn rỗng');
    if (this.#status !== 'DRAFT') throw new Error('Đơn đã thanh toán');
    this.#status = 'PAID';
  }

  get status() { return this.#status; }
  get items(): readonly string[] { return [...this.#items]; }  // trả bản sao
}

const o = new Order();
o.add('sách');
o.pay();
console.log(o.status, o.items.length); // PAID 1
```

| Cách giới hạn truy cập | Kiểm tra lúc | Ghi chú |
|---|---|---|
| `private`, `protected` của TypeScript | Biên dịch | Chạy rồi vẫn truy cập được |
| `#field` của JavaScript | Runtime | Riêng tư thật |
| `readonly` | Biên dịch | Chỉ chặn gán lại, không đóng băng object bên trong |

## 3. Trừu tượng (Abstraction)

Cho người dùng biết **làm được gì**, giấu **làm thế nào**.

```ts
interface Notifier {
  send(to: string, message: string): Promise<void>;
}

class OrderService {
  #notifier: Notifier;
  constructor(notifier: Notifier) { this.#notifier = notifier; }

  async confirm(email: string) {
    await this.#notifier.send(email, 'Đơn hàng đã xác nhận');
  }
}
```

`OrderService` không biết phía sau là SMTP, SMS hay một bản giả dùng trong test.

### Interface và abstract class

| | `interface` | `abstract class` |
|---|---|---|
| Có code cài đặt | Không | Có |
| Có state (field) | Không | Có |
| Một class dùng được | Nhiều (`implements A, B`) | Một (`extends`) |
| Tồn tại lúc runtime | Không, bị xoá khi biên dịch | Có, dùng `instanceof` được |
| Dùng khi | Định nghĩa hợp đồng | Chia sẻ phần chung của các biến thể |

```ts
// Template Method: lớp cha giữ khung, lớp con điền bước còn thiếu
abstract class Report {
  render(rows: number[]): string {
    return `${this.header()}\n${rows.join(this.separator())}`;
  }
  protected abstract header(): string;
  protected separator(): string { return ','; }
}

class CsvReport extends Report {
  protected header() { return 'value'; }
  protected override separator() { return ';'; }
}

console.log(new CsvReport().render([1, 2]).split('\n')[1]); // 1;2
```

> [!tip]
> TypeScript so kiểu theo **cấu trúc** (structural typing): object có đủ method thì được coi là hợp interface, không cần viết `implements`.

## 4. Kế thừa (Inheritance)

```ts
class Animal {
  name: string;
  constructor(name: string) { this.name = name; }
  speak(): string { return `${this.name} kêu`; }
}

class Dog extends Animal {
  override speak(): string { return `${super.speak()}: gâu`; }
}

console.log(new Dog('Mực').speak()); // Mực kêu: gâu
```

- Lớp con phải gọi `super()` trước khi dùng `this`.
- Bật `noImplicitOverride` để trình biên dịch bắt lỗi khi đổi tên method ở lớp cha.

### Vì sao kế thừa hay gây rắc rối

```ts
// ❌ Muốn Set đếm số lần thêm
class CountingSet<T> extends Set<T> {
  added = 0;
  override add(value: T): this {
    this.added++;
    return super.add(value);
  }
}
// new CountingSet([1, 2]) → constructor của Set gọi add() TRƯỚC khi field added được khởi tạo
```

Lớp con phụ thuộc vào chi tiết bên trong lớp cha (**fragile base class**).

## 5. Đa hình (Polymorphism)

Cùng một lời gọi, hành vi khác nhau theo đối tượng thật.

```ts
interface Shape { area(): number; }

class Circle implements Shape {
  r: number;
  constructor(r: number) { this.r = r; }
  area() { return Math.PI * this.r ** 2; }
}

class Rect implements Shape {
  w: number; h: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  area() { return this.w * this.h; }
}

const total = (shapes: Shape[]) => shapes.reduce((s, x) => s + x.area(), 0);
console.log(total([new Circle(1), new Rect(2, 3)]).toFixed(2)); // 9.14
```

Thêm `Triangle` không phải sửa `total`.

| Dạng | Ý nghĩa | Trong TypeScript |
|---|---|---|
| Subtype | Override method, gọi qua kiểu cha | `class`, `interface` |
| Parametric | Một code cho nhiều kiểu | Generic `<T>` |
| Ad-hoc | Nhiều phiên bản theo tham số | Overload chữ ký, chỉ có **một** thân hàm |

> [!note] Union type cũng giải quyết được
> Khi tập biến thể cố định và hay thêm **phép toán** mới, discriminated union + `switch` thường gọn hơn class.

```ts
type S = { kind: 'circle'; r: number } | { kind: 'rect'; w: number; h: number };

function area(s: S): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.r ** 2;
    case 'rect': return s.w * s.h;
  }
}
console.log(area({ kind: 'rect', w: 2, h: 3 })); // 6
```

## 6. Composition hơn inheritance

```ts
// ❌ FlyingSwimmingDuck extends FlyingDuck? Số class nhân lên theo tổ hợp
// ✅ ghép hành vi
type Move = () => string;
const fly: Move = () => 'bay';
const swim: Move = () => 'bơi';

class Duck {
  #moves: Move[];
  constructor(...moves: Move[]) { this.#moves = moves; }
  move() { return this.#moves.map((m) => m()).join(', '); }
}

console.log(new Duck(fly, swim).move()); // bay, bơi
```

| Quan hệ | Ý nghĩa | Ví dụ |
|---|---|---|
| Association | Biết và dùng nhau | `Order` – `Customer` |
| Aggregation | "Có", phần tồn tại độc lập | `Team` – `Player` |
| Composition | "Có", phần sống chết theo tổng thể | `Order` – `OrderLine` |
| Inheritance | "Là một" | `Dog` – `Animal` |

```mermaid
classDiagram
    Order "1" *-- "1..*" OrderLine : composition
    Team "1" o-- "*" Player : aggregation
    Order --> Customer : association
    Animal <|-- Dog : inheritance
```

## 7. Câu hỏi phỏng vấn

> [!question]- Đóng gói khác trừu tượng thế nào?
> Đóng gói bảo vệ **trạng thái bên trong** (ai được sửa, sửa thế nào). Trừu tượng làm đơn giản **bề mặt sử dụng** (người gọi cần biết gì).

> [!question]- Overloading và overriding?
> Overriding: lớp con định nghĩa lại method của lớp cha, chọn lúc **runtime**. Overloading: nhiều chữ ký cho cùng tên; TypeScript chỉ kiểm tra lúc biên dịch và chỉ có một phần cài đặt.

> [!question]- Khi nào nên kế thừa?
> Khi quan hệ "là một" thật sự đúng, lớp con thay thế được lớp cha ở mọi chỗ, và cây kế thừa nông. Chỉ để tái sử dụng code thì dùng composition.

## Tham khảo

- [TypeScript Handbook: Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [MDN: Private elements](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Private_elements)
- Tiếp theo: [SOLID](02-solid.md)
