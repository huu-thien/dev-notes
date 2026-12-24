---
title: "OOP: lập trình hướng object với TypeScript"
status: done
---

# OOP: lập trình hướng object với TypeScript

> [!summary] Tóm tắt
> - OOP gom **data** và **các thao tác hợp lệ** lên data đó vào một đơn vị, để mọi thay đổi state đi qua một cửa có kiểm tra.
> - **Encapsulation** là công cụ giữ **invariant** (điều kiện luôn đúng). Giá trị nằm ở việc thu hẹp số nơi có thể làm hỏng data, không nằm ở getter/setter.
> - **Polymorphism** cho phép gọi `shape.area()` mà không biết kiểu cụ thể; runtime tra cứu method theo object thật.
> - **Inheritance** tái sử dụng code bằng cách để lớp con phụ thuộc vào chi tiết lớp cha, nên tạo coupling. Ưu tiên **composition** khi chỉ cần tái sử dụng hành vi.
> - Trong JavaScript/TypeScript, `class` là cú pháp trên **prototype chain**. Mọi cơ chế ở bài này cần hiểu trên nền đó.

## 1. Vấn đề OOP giải quyết

Giả sử hệ thống đặt hàng có ba module cùng làm việc với một đơn hàng: thanh toán, kho, báo cáo. Cách viết procedural thường là một object dữ liệu (`{ status, items, total }`) và nhiều hàm nhận object đó rồi sửa trực tiếp. Module thanh toán gán `status = 'PAID'`; module kho đọc `items` để trừ tồn. Nếu một đường code quên kiểm tra `items.length > 0`, đơn sẽ ở trạng thái đã thanh toán nhưng không có hàng. Lỗi xuất hiện ở module kho, còn nguyên nhân nằm ở module thanh toán. Đây là **action at a distance**: nơi gây lỗi và nơi thấy lỗi nằm xa nhau, và nơi gây lỗi có thể là bất kỳ dòng nào trong codebase.

OOP thay đổi câu hỏi "ai được đổi data" thành "đổi data bằng đường nào". Nếu `status` chỉ đổi được qua method `pay()`, và `pay()` tự kiểm tra điều kiện, mọi đường đi tới trạng thái `PAID` đều qua cùng một đoạn kiểm tra. Khi quy tắc đổi, chỉ sửa một chỗ. Vì vậy OOP có giá trị nhất khi hệ thống lớn, nhiều người cùng sửa, và có quy tắc nghiệp vụ phải giữ invariant. Với script vài chục dòng, tổ chức như vậy thường là thừa.

OOP không phải cách duy nhất. Function kết hợp module (closure giữ biến private, như `createCounter()`) cũng đạt được encapsulation. Điều cốt lõi là có một **ranh giới** mà data chỉ đổi qua đó.

## 2. Class, object và prototype

**Class** là khuôn mẫu, **object** là thực thể sinh ra từ khuôn. Nhưng trong JavaScript, cơ chế thật không phải "class sao chép method vào object". Mỗi object có một liên kết ẩn tới object khác gọi là **prototype** (`[[Prototype]]`). Khi đọc `obj.name`, engine làm hai bước:

1. Tìm property `name` trên chính `obj`. Có thì trả về.
2. Không có thì đi theo `[[Prototype]]` và lặp lại, cho tới khi gặp `null`.

Đoạn JavaScript sau là cách viết tay tương đương với `class` theo kiểu ES5:

```js
function Dog(name) { this.name = name; }
Dog.prototype.bark = function () { return this.name + ' gâu'; };

const d = new Dog('Mực');
console.log(d.bark());                                   // Mực gâu
console.log(Object.hasOwn(d, 'bark'));                   // false: bark không nằm trong d
console.log(Object.getPrototypeOf(d) === Dog.prototype); // true
```

Chạy `d.bark()` theo đúng hai bước trên: `d` không có `bark`, engine chuyển sang `Dog.prototype` và tìm thấy ở đó, rồi gọi hàm với `this = d`. Method chỉ tồn tại **một bản** trên prototype và mọi instance dùng chung. Field gán trong constructor (`this.name = name`) là property riêng của từng object. Vì vậy một triệu instance không nhân bản code method.

> [!note] TypeScript và `class`
> TypeScript không thêm cơ chế object mới. `class` trong ES2015 và TypeScript chạy trên prototype như trên; khác biệt nằm ở cú pháp, type checking và các quy tắc như class body luôn ở strict mode. Nên `extends`, `override` thực chất là thiết lập prototype chain và tra cứu property. Các từ khoá `private`, `readonly`, `interface` là thông tin cho compiler và bị xoá khi chạy.

Field khai báo trong class body cũng là property của instance. Đoạn dưới cho thấy khác biệt giữa method và arrow function khi `this` đổi:

```ts
class Counter {
  count = 0;                              // property riêng của mỗi instance
  increase() { this.count++; }            // nằm trên prototype
  increaseSafe = () => { this.count++; }; // property, chụp `this` lúc tạo instance
}

const c = new Counter();
const { increase, increaseSafe } = c;
increaseSafe();
console.log(c.count); // 1
increase();           // TypeError: Cannot read properties of undefined (reading 'count')
```

`this` được quyết định bởi **cách gọi**, không phải nơi viết hàm. `increase()` gọi không qua `c.` nên `this` là `undefined` (strict mode). `increaseSafe` là arrow function nên `this` được giữ nguyên từ lúc khởi tạo. Khi truyền method làm callback (ví dụ `button.addEventListener('click', c.increase)`), dùng arrow field hoặc `c.increase.bind(c)`.

## 3. Encapsulation

### Vấn đề: object cho phép đưa state vào trạng thái sai

Lấy một tài khoản có quy tắc: balance không bao giờ âm. Bản viết đơn giản nhất:

```ts
class LeakyAccount {
  balance = 0;                              // public
  withdraw(amount: number): void {
    if (amount > this.balance) throw new Error('Không đủ số dư');
    this.balance -= amount;
  }
}

const acc = new LeakyAccount();
acc.balance = 100;
acc.withdraw(-100);       // không lỗi: -100 > 100 là false, nên balance -= -100
console.log(acc.balance); // 200: "rút" số âm thực chất là nạp tiền, và không ai kiểm tra
acc.balance = -500;       // TypeScript cho qua; balance âm, invariant đã mất
```

Có hai lỗi và cả hai xảy ra **ngoài** `withdraw`. Thứ nhất, `withdraw` chỉ kiểm tra `amount > balance`, không kiểm tra `amount > 0`, nên tham số âm làm balance tăng mà không đi qua đường nạp. Thứ hai, `balance` public nên bất kỳ đoạn code nào cũng ghi được giá trị tuỳ ý, và `withdraw` không có cơ hội chặn. Hậu quả thực tế không nằm ở một dòng cụ thể: invariant "balance không âm" và "balance = tổng nạp − tổng rút" đều bị phá, và không có log nào cho biết ai đã phá.

### Cơ chế: state private, mọi thay đổi qua method có kiểm tra

```ts
class Account {
  #balanceCents = 0;   // đơn vị nhỏ nhất (cent), tránh lỗi làm tròn của số thực

  get balance(): number { return this.#balanceCents; }

  deposit(cents: number): void {
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      throw new RangeError(`Số tiền nạp không hợp lệ: ${cents}`);
    }
    this.#balanceCents += cents;
  }

  withdraw(cents: number): void {
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      throw new RangeError(`Số tiền rút không hợp lệ: ${cents}`);
    }
    if (cents > this.#balanceCents) throw new Error('Không đủ số dư');
    this.#balanceCents -= cents;
  }
}

const a = new Account();
a.deposit(10000);
a.withdraw(4000);
console.log(a.balance);        // 6000
// a.withdraw(-100);           // RangeError, #balanceCents không bị chạm
// (a as any).balanceCents = -5; // tạo property public mới, không ảnh hưởng #balanceCents
```

Trace `a.withdraw(-100)`: `-100 <= 0` là true nên ném `RangeError` ngay dòng kiểm tra đầu, không tới dòng trừ. Invariant được giữ bởi **tập method**, không phải bởi getter. Getter `balance` chỉ đọc, và class không để lộ đường nào khác để ghi vào `#balanceCents`.

Cùng nguyên tắc áp dụng cho state machine:

```ts
type Status = 'DRAFT' | 'PAID' | 'SHIPPED';

class Order {
  #status: Status = 'DRAFT';
  #items: string[] = [];

  add(item: string): void {
    if (this.#status !== 'DRAFT') throw new Error(`Không thêm được khi đơn ở trạng thái ${this.#status}`);
    this.#items.push(item);
  }

  pay(): void {
    if (this.#status !== 'DRAFT') throw new Error(`Không thanh toán được khi đơn ở trạng thái ${this.#status}`);
    if (this.#items.length === 0) throw new Error('Đơn rỗng');
    this.#status = 'PAID';
  }

  get status(): Status { return this.#status; }

  // Trả bản sao: caller không thể push() vào mảng bên trong để lách qua add()
  get items(): readonly string[] { return [...this.#items]; }
}

const o = new Order();
o.add('sách');
o.pay();
// o.pay();       // Error: không thanh toán được khi đơn ở trạng thái PAID
// o.add('bút');  // Error: không thêm được khi đơn ở trạng thái PAID
```

Có ba lớp bảo vệ: state là `#private`, chuyển trạng thái chỉ qua `pay()` có điều kiện, và `items` trả bản sao. Bản sao có giá: mỗi lần đọc tốn O(n) thời gian và bộ nhớ. Nếu danh sách lớn và đọc nhiều, có thể trả về view chỉ đọc, nhưng khi đó phải đảm bảo không ai giữ tham chiếu tới mảng gốc.

### Ba cách "private" trong TypeScript

| Cách | Kiểm tra lúc | Thực tế ở runtime |
|---|---|---|
| `private` (TypeScript) | Compile | Property thường; `acc['balance']` vẫn truy cập được |
| `#field` (JavaScript) | Runtime | Không phải property thường; `Object.keys`, `JSON.stringify` không thấy; truy cập từ ngoài class là lỗi |
| `readonly` | Compile | Chỉ cấm gán lại property; object bên trong vẫn sửa được |

`readonly items: string[]` vẫn cho phép `order.items.push('x')`. Muốn bất biến sâu hơn, dùng `readonly string[]` ở type, hoặc `Object.freeze` (chỉ đóng băng một tầng).

Với invariant, `#field` là lựa chọn duy nhất có cưỡng chế thật. `private` là lời nhắc cho người viết code và công cụ. Phạm vi của cả hai là **class**, không phải object: trong method, một instance đọc được `#balanceCents` của instance khác cùng class.

## 4. Abstraction

Abstraction che "làm thế nào" và chỉ lộ "làm được gì". Điểm cốt lõi không phải có `interface` hay không, mà là người gọi có phụ thuộc vào chi tiết hay không. Khi `OrderService` chỉ biết `Notifier.send()`, nó không đổi khi đổi từ email sang SMS, và có thể được thay bằng bản giả trong test.

```ts
interface Notifier {
  send(to: string, message: string): Promise<void>;
}

class OrderService {
  #notifier: Notifier;
  constructor(notifier: Notifier) { this.#notifier = notifier; }

  async confirm(email: string): Promise<void> {
    await this.#notifier.send(email, 'Đơn hàng đã xác nhận');
  }
}

// Fake cho test: ghi lại tin đã gửi, không gọi mạng
const sent: string[] = [];
const fake: Notifier = { send: async (to, msg) => { sent.push(`${to}: ${msg}`); } };
await new OrderService(fake).confirm('an@example.com');
console.log(sent); // [ 'an@example.com: Đơn hàng đã xác nhận' ]
```

Chi phí: `OrderService` không biết gửi có thành công không, trừ khi `send` báo lỗi qua Promise rejection. Thêm một tầng interface buộc ta thiết kế hợp đồng lỗi (throw, trả kết quả, hay retry). Nếu chỉ có một implementation và không ai cần thay nó, interface chỉ là một lớp gián tiếp để đọc.

### Interface và abstract class

| | `interface` | `abstract class` |
|---|---|---|
| Có code cài đặt | Không | Có |
| Có state (field) | Không | Có |
| Số lượng dùng được cho một class | Nhiều (`implements A, B`) | Một (`extends`) |
| Tồn tại lúc runtime | Không, bị xoá khi compile | Có, `instanceof` dùng được |
| Dùng khi | Định nghĩa contract | Chia sẻ phần chung giữa các biến thể |

Template Method là ví dụ abstract class điều khiển luồng:

```ts
abstract class Report {
  render(rows: number[]): string {
    return `${this.header()}\n${rows.join(this.separator())}`;
  }
  protected abstract header(): string;
  protected separator(): string { return ','; }
}

class CsvReport extends Report {
  protected header(): string { return 'value'; }
  protected override separator(): string { return ';'; }
}

console.log(new CsvReport().render([1, 2]).split('\n')[1]); // 1;2
```

Trace `new CsvReport().render([1, 2])`: `render` không có trên `CsvReport` nên được tìm trên `Report.prototype`, chạy với `this` là object `CsvReport`. Bên trong, `this.header()` và `this.separator()` được tra cứu lại từ đầu trên object đó, nên gặp bản của `CsvReport`. Lớp cha giữ **thứ tự các bước**, lớp con chỉ điền **chi tiết**. Nếu lớp cha gọi `header` trực tiếp mà không qua `this`, lớp con không có chỗ can thiệp.

> [!tip] TypeScript so kiểu theo structural typing
> Một object không cần `implements` để được coi là hợp interface; chỉ cần có đủ property với kiểu tương thích. Điều này tiện cho test, nhưng compiler chỉ kiểm tra **hình dạng**, không kiểm tra **hành vi**.

## 5. Inheritance

Inheritance cho lớp con dùng lại property và method của lớp cha, và override method.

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

Trace `new Dog('Mực')`: `Dog` gọi `super()`, chạy constructor `Animal` với `this` là object đang tạo, rồi mới khởi tạo field của `Dog`. Đây là lý do phải gọi `super()` trước khi dùng `this`. Khi gọi `speak()`, lookup tìm bản override trên `Dog.prototype`; còn `super.speak()` tra cứu từ **prototype của lớp cha**, không từ object. Bật `noImplicitOverride` để compiler báo lỗi khi lớp cha đổi tên method mà lớp con còn `override` tên cũ.

### Vì sao inheritance tạo coupling

Inheritance không chỉ là "dùng lại code". Lớp con được viết với giả định về cách lớp cha hoạt động bên trong. Khi lớp cha đổi chi tiết đó, lớp con vỡ mà không có lỗi kiểu nào. Đây là **fragile base class**.

Ví dụ: muốn một Set đếm số lần thêm.

```ts
class CountingSet<T> extends Set<T> {
  added = 0;
  override add(value: T): this {
    this.added++;
    return super.add(value);
  }
}

const s = new CountingSet<number>([1, 2]);
console.log(s.size, s.added); // 2 0  ← sai: có 2 phần tử được thêm nhưng added = 0
```

Cơ chế: theo đặc tả ECMAScript, constructor của `Set` với iterable đầu vào sẽ **gọi `this.add`** cho từng phần tử, nên override của lớp con chạy. Lúc đó `super()` chưa trả về, nên field `added = 0` chưa được khởi tạo. `this.added++` chạy trên `undefined`, ra `NaN` và không báo lỗi. Sau khi `super()` xong, field initializer chạy và ghi đè thành `0`. Lớp con không biết lớp cha gọi `add` nội bộ, và thứ tự khởi tạo làm mất data.

Cách sửa là composition: không inheritance, giữ một `Set` bên trong và tự định nghĩa đường thêm.

```ts
class CountingSet<T> {
  #set = new Set<T>();
  #adds = 0;

  add(value: T): this {
    this.#adds++;
    this.#set.add(value);
    return this;
  }
  has(value: T): boolean { return this.#set.has(value); }
  get size(): number { return this.#set.size; }
  get adds(): number { return this.#adds; }
}

const t = new CountingSet<number>().add(1).add(2).add(1);
console.log(t.size, t.adds); // 2 3: đếm số lần gọi add, kể cả giá trị trùng
```

Đây là lựa chọn có chủ đích: `adds` đếm số lần gọi `add`, không đếm phần tử. Muốn đếm phần tử mới, kiểm tra `has` trước khi thêm. Đánh đổi: ta phải tự chịu trách nhiệm cho mọi method của `Set` không được wrap (`delete`, `forEach`, ...). Đó là cái giá của việc không inheritance.

> [!warning] Đừng inheritance chỉ để lấy vài method
> Phép thử: nếu lớp con thay được lớp cha ở mọi nơi mà code phía trên không đổi hành vi, inheritance có thể chấp nhận. Nếu lớp con chỉ muốn một phần hành vi và phải override những thứ lớp cha làm khác đi, đó là dấu hiệu nên dùng composition.

## 6. Polymorphism

Polymorphism nghĩa là cùng một biểu thức gọi, kết quả phụ thuộc vào object thật ở runtime, không phụ thuộc kiểu khai báo.

```ts
interface Shape { area(): number; }

class Circle implements Shape {
  r: number;
  constructor(r: number) { this.r = r; }
  area(): number { return Math.PI * this.r ** 2; }
}

class Rect implements Shape {
  w: number; h: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  area(): number { return this.w * this.h; }
}

const total = (shapes: Shape[]): number => shapes.reduce((s, x) => s + x.area(), 0);
console.log(total([new Circle(1), new Rect(2, 3)]).toFixed(2)); // 9.14
```

### Trace một lời gọi qua tham chiếu kiểu cha

```ts
const s: Shape = new Rect(2, 3);
s.area();
```

Ở compile time, compiler chỉ thấy `s: Shape`, nên kiểm tra `Shape` có `area` trả `number`. Đó là toàn bộ việc nó làm. Ở runtime, `s` có `[[Prototype]]` là `Rect.prototype`:

1. Tra `area` trên object `s`: không có.
2. Chuyển sang `Rect.prototype`: có, lấy `Rect.prototype.area`.
3. Gọi với `this = s`, `this.w = 2`, `this.h = 3`, trả `6`.

Nếu `s` là `Circle`, cùng dòng code đó đi đường khác và trả `π`. Call site không đổi; **object quyết định kết quả, và quyết định diễn ra lúc chạy**.

### Cơ chế dispatch trong C++ và trong V8

Trong C++ và Java, compiler tạo một **vtable** cho mỗi class: mảng pointer tới hàm theo thứ tự cố định. Mỗi object chứa một pointer (vptr) tới vtable của class thật. Lời gọi ảo `s->area()` là ba bước: đọc vptr từ object, lấy slot `area` trong bảng, gọi gián tiếp qua pointer. Chi phí là một lần đọc bộ nhớ và một indirect call.

Đặc tả JavaScript không quy định vtable. V8 làm việc tương tự theo cách khác: mỗi object có một **hidden class** (map) mô tả property của nó, và mỗi call site giữ một **inline cache** ghi nhớ hidden class đã gặp và hàm tương ứng. Lần đầu tra cứu chậm; các lần sau nhanh nếu object luôn cùng hidden class. Khi call site gặp nhiều hidden class (megamorphic), cache mất tác dụng. Đây là chi tiết triển khai của engine, có thể đổi giữa các phiên bản, nên không dùng làm cơ sở thiết kế. Từ cơ chế, có thể suy ra polymorphism tại call site ổn định thường rẻ, nhưng bài này chưa đo con số cụ thể.

### Ba dạng polymorphism và cách TypeScript thể hiện

| Dạng | Ý nghĩa | Trong TypeScript |
|---|---|---|
| Subtype | Override method, gọi qua kiểu cha | `class`, `interface` |
| Parametric | Một đoạn code cho nhiều kiểu, kiểu truyền vào | Generic `<T>` |
| Ad-hoc | Nhiều hành vi theo kiểu tham số | Overload signature; chỉ có **một** function body |

Với overload, TypeScript chỉ khai báo nhiều signature, còn body là một đoạn code duy nhất phải tự rẽ nhánh theo tham số. Khác với C++, nơi mỗi overload có body riêng, overload trong TypeScript chỉ hỗ trợ người gọi về type; nó không tạo dispatch lúc chạy.

### Trade-off: class hierarchy hay discriminated union?

Có hai cách mô hình hoá nhiều loại hình. Với class, mỗi hình là một class có method `area`. Với discriminated union, mỗi hình là một object có field `kind`, và một function rẽ nhánh theo `kind`:

```ts
type S = { kind: 'circle'; r: number } | { kind: 'rect'; w: number; h: number };

function area(s: S): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.r ** 2;
    case 'rect': return s.w * s.h;
    default: {
      const unreachable: never = s; // thêm loại hình mới mà quên case → lỗi compile
      return unreachable;
    }
  }
}
console.log(area({ kind: 'rect', w: 2, h: 3 })); // 6
```

Hai cách trả giá ngược nhau. Với class, thêm loại hình mới chỉ cần thêm một class; nhưng thêm một phép toán mới (ví dụ `perimeter`) phải sửa mọi class. Với union và switch, thêm phép toán chỉ cần thêm một function; nhưng thêm loại hình phải sửa mọi switch. Đây là bài toán thường gọi là **expression problem**. Chọn theo chiều thay đổi thường xuyên hơn: tập loại ổn định và hay thêm phép toán thì union gọn hơn; các biến thể hay mọc thêm và mỗi biến thể có hành vi phức tạp riêng thì class hợp hơn.

## 7. Composition hơn inheritance

Inheritance trả lời "X **là** một Y". Composition trả lời "X **có** Y" hoặc "X **dùng** Y". Vấn đề của inheritance không phải sai về ngữ nghĩa, mà là số tổ hợp bùng nổ khi hành vi có nhiều chiều.

```ts
// ❌ Mỗi tổ hợp hành vi cần một class: Duck, FlyingDuck, SwimmingDuck, FlyingSwimmingDuck, ...
// Thêm "lặn" là nhân đôi số class.

// ✅ Ghép hành vi lúc tạo object
type Move = () => string;
const fly: Move = () => 'bay';
const swim: Move = () => 'bơi';
const dive: Move = () => 'lặn';

class Duck {
  #moves: Move[];
  constructor(...moves: Move[]) { this.#moves = moves; }
  move(): string { return this.#moves.map((m) => m()).join(', '); }
}

console.log(new Duck(fly, swim).move());       // bay, bơi
console.log(new Duck(swim, dive, fly).move()); // bơi, lặn, bay
```

Trace `new Duck(fly, swim).move()`: constructor lưu mảng hai function vào `#moves`. `move` map từng function, gọi lần lượt, nối chuỗi. Hành vi không nằm trong class `Duck` mà nằm ở function được truyền vào. Đổi hành vi lúc chạy chỉ cần tạo object khác, không đổi class.

Composition có giá: mỗi thành phần là một đơn vị cần contract riêng; khi nhiều thành phần cần chung một state, phải truyền state qua tham số hoặc object chung. Ví dụ `Order` có `OrderLine`: nếu `OrderLine` cần tổng của `Order` để tính thuế, composition buộc ta quyết định ai sở hữu phép tính đó.

| Quan hệ | Ý nghĩa | Ví dụ |
|---|---|---|
| Association | Biết và dùng nhau, không sở hữu | `Order` – `Customer` |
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

### Chọn inheritance khi nào

Chọn inheritance khi đủ bốn điều kiện: quan hệ "là một" đúng về nghiệp vụ; lớp con thay được lớp cha ở mọi chỗ mà người gọi không cần kiểm tra kiểu (đây là nguyên tắc Liskov, bàn chi tiết ở bài SOLID); cây inheritance nông (một đến hai tầng); và lớp cha được thiết kế để inheritance, tức tài liệu nói rõ method nào được override. Thiếu một điều kiện thì composition an toàn hơn.

## 8. Khi áp dụng OOP vào codebase thật

Khi debug lỗi "state bị sai", trước hết tìm mọi chỗ ghi vào state đó. Nếu số chỗ ghi nhiều hơn các method của class, invariant đang bị rò. Cách đơn giản nhất là chuyển field sang `#private` và để compiler báo mọi truy cập trực tiếp. Với invariant nhiều điều kiện, nên có test cho từng cặp thao tác, vì lỗi thường nằm ở tổ hợp (ví dụ `pay()` rồi `add()`), không nằm ở từng thao tác riêng lẻ.

## 9. Câu hỏi phỏng vấn

> [!question]- Encapsulation khác abstraction thế nào?
> Encapsulation bảo vệ **state bên trong**: ai được đổi, đổi bằng đường nào, và invariant có được giữ không. Abstraction giới hạn **bề mặt sử dụng**: người gọi cần biết gì để dùng được. Một class có thể trừu tượng tốt nhưng encapsulation kém (method đúng contract nhưng field public), và ngược lại.

> [!question]- Overloading và overriding khác nhau thế nào?
> Overriding: lớp con định nghĩa lại method của lớp cha; lời gọi được quyết định lúc runtime theo object thật. Overloading: nhiều signature cho cùng tên; trong TypeScript chỉ kiểm tra lúc compile và chỉ có một body để rẽ nhánh. Overload không tạo polymorphism lúc chạy.

> [!question]- Khi nào nên dùng inheritance?
> Khi quan hệ "là một" đúng về nghiệp vụ, lớp con thay được lớp cha ở mọi nơi dùng, và cây inheritance nông. Chỉ để tái sử dụng code thì dùng composition, vì inheritance kéo theo việc phụ thuộc vào chi tiết lớp cha.

## Tham khảo

- [TypeScript Handbook: Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [MDN: Private elements](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Private_elements)
- [MDN: Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Inheritance_and_the_prototype_chain)
- Erich Gamma và cộng sự, *Design Patterns* (1994): nguồn gốc nguyên tắc "favor object composition over class inheritance".
- Tiếp theo: [SOLID](02-solid.md)
