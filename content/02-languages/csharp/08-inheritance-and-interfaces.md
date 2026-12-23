---
title: Kế thừa, đa hình và interface
status: done
---

# Kế thừa, đa hình và interface

> [!summary] Tóm tắt 30 giây
> - Class chỉ kế thừa **một** class, nhưng implement **nhiều** interface. Mọi type đều bắt nguồn từ `object`.
> - `virtual` + `override` cho đa hình lúc chạy; `new` chỉ **che** member, không đa hình.
> - `abstract`: chưa có cài đặt, không `new` được. `sealed`: không cho kế thừa hoặc override tiếp.
> - Interface mô tả **khả năng**; từ C# 8 có default implementation, C# 11 có `static abstract`.

## Mục lục

- [1. Kế thừa](#1-kế-thừa)
- [2. virtual, override, new](#2-virtual-override-new)
- [3. abstract và sealed](#3-abstract-và-sealed)
- [4. Ép kiểu](#4-ép-kiểu)
- [5. Thứ tự khởi tạo](#5-thứ-tự-khởi-tạo)
- [6. Interface](#6-interface)
- [7. Abstract class và interface](#7-abstract-class-và-interface)
- [8. object và equality](#8-object-và-equality)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Kế thừa

```csharp
Person p = new Teacher("Minh");
Console.WriteLine(p.Introduce());  // I am Minh, a teacher

public class Person
{
    public string Name { get; }
    public Person(string name) => Name = name;
    public virtual string Introduce() => $"I am {Name}";
}

public class Teacher : Person
{
    public Teacher(string name) : base(name) { }
    public override string Introduce() => base.Introduce() + ", a teacher";
}
```

`p` có kiểu khai báo `Person` nhưng object thật là `Teacher`, nên bản override chạy: đó là **đa hình**.

```mermaid
classDiagram
    object <|-- Person
    Person <|-- Teacher
    Person <|-- Employee
    Person : +Name
    Person : +Introduce()
```

## 2. virtual, override, new

```csharp
Base b = new Derived();
Console.WriteLine(b.V());              // Derived.V
Console.WriteLine(b.N());              // Base.N
Console.WriteLine(((Derived)b).N());   // Derived.N

class Base
{
    public virtual string V() => "Base.V";
    public string N() => "Base.N";
}

class Derived : Base
{
    public override string V() => "Derived.V";
    public new string N() => "Derived.N";   // che, không override
}
```

| | Chọn method theo |
|---|---|
| `override` | Kiểu **thật** của object (lúc chạy) |
| `new` | Kiểu **khai báo** của biến (lúc biên dịch) |

Method không `virtual` thì không override được. Từ C# 9, override có thể trả kiểu **cụ thể hơn** (covariant return).

## 3. abstract và sealed

```csharp
Shape s = new Square(3);
Console.WriteLine(s.Describe());  // Area: 9
// new Shape();                   // lỗi: abstract

public abstract class Shape
{
    public abstract double Area();                 // lớp con bắt buộc cài đặt
    public string Describe() => $"Area: {Area()}"; // dùng chung (template method)
}

public sealed class Square(double side) : Shape
{
    public override double Area() => side * side;
}
```

- Method `abstract` chỉ tồn tại trong class `abstract`.
- Lớp con abstract có thể chưa cài đặt hết, hoặc khai báo `abstract override` để ép lớp dưới nữa viết lại.
- `sealed override` chặn override tiếp ở tầng sau.
- `sealed` class giúp JIT devirtualize và thể hiện ý đồ thiết kế.
- `closed` class (C# 15) chỉ cho kế thừa trong cùng assembly, xem [pattern matching](05-control-flow-pattern-matching.md#8-union-và-closed-class-trong-c-15).

## 4. Ép kiểu

```csharp
Person upcast = new Teacher("Lan");        // upcast: luôn an toàn, ngầm
Teacher t1 = (Teacher)upcast;              // downcast: sai kiểu → InvalidCastException
var t2 = upcast as Teacher;                // sai kiểu → null
if (upcast is Teacher t3) Console.WriteLine(t3.Name);  // Lan
```

Cần downcast liên tục thường là dấu hiệu thiếu một method virtual.

## 5. Thứ tự khởi tạo

```csharp
_ = new B();
// A
// B

class A { public A() => Console.WriteLine("A"); }
class B : A { public B() => Console.WriteLine("B"); }
```

Constructor chạy từ **lớp cha xuống lớp con**; finalizer chạy ngược lại, từ con lên cha.

## 6. Interface

```csharp
static decimal Checkout(decimal price, IEnumerable<IDiscount> discounts)
    => discounts.Aggregate(price, (p, d) => d.Apply(p));

Console.WriteLine(Checkout(100m, [new Percent(0.1m), new Fixed(5)]));  // 85.0

public interface IDiscount
{
    decimal Apply(decimal price);
}

public class Percent(decimal rate) : IDiscount
{
    public decimal Apply(decimal price) => price * (1 - rate);
}

public class Fixed(decimal amount) : IDiscount
{
    public decimal Apply(decimal price) => Math.Max(0, price - amount);
}
```

Thêm loại giảm giá mới không phải sửa `Checkout`.

**Explicit implementation** giải quyết trùng tên:

```csharp
var bot = new Bot();
// bot.Hello();                               // lỗi: phải qua interface
Console.WriteLine(((IEnglish)bot).Hello());    // Hello
IVietnamese vi = bot;
Console.WriteLine(vi.Hello());                 // Xin chào

interface IEnglish { string Hello(); }
interface IVietnamese { string Hello(); }

class Bot : IEnglish, IVietnamese
{
    string IEnglish.Hello() => "Hello";
    string IVietnamese.Hello() => "Xin chào";
}
```

**Default implementation** (C# 8): thêm member mới mà không làm vỡ class cũ. Chỉ gọi được qua kiểu interface.

```csharp
ILog log = new ConsoleLog();
log.Error("x");   // ERROR: x

public interface ILog
{
    void Write(string message);
    void Error(string message) => Write("ERROR: " + message);
}

class ConsoleLog : ILog { public void Write(string m) => Console.WriteLine(m); }
```

**static abstract** (C# 11): interface yêu cầu member tĩnh, là nền của generic math.

```csharp
static T Load<T>(string raw) where T : IParsableId<T> => T.From(raw);

Console.WriteLine(Load<UserId>("7").Value);  // 7

public interface IParsableId<TSelf> where TSelf : IParsableId<TSelf>
{
    static abstract TSelf From(string raw);
}

public readonly record struct UserId(int Value) : IParsableId<UserId>
{
    public static UserId From(string raw) => new(int.Parse(raw));
}
```

## 7. Abstract class và interface

| | Abstract class | Interface |
|---|---|---|
| Số lượng được dùng | Kế thừa 1 | Implement nhiều |
| Field instance | Có | Không |
| Constructor instance | Có | Không |
| Member có cài đặt | Có | Có (default, từ C# 8) |
| Static member | Có | Có |
| Access modifier | Tùy chọn | Mặc định `public`, từ C# 8 khai báo được mức khác |
| Struct dùng được | Không | Có |
| Ý nghĩa | "là một" (chia sẻ trạng thái, code) | "có khả năng" (hợp đồng) |

Ưu tiên **composition** (chứa object khác) hơn kế thừa sâu. Kế thừa chỉ hợp khi lớp con thay thế được lớp cha ở mọi nơi (Liskov).

## 8. object và equality

Mọi type có `ToString()`, `Equals()`, `GetHashCode()`, `GetType()`.

```csharp
public sealed class Money(decimal amount, string currency) : IEquatable<Money>
{
    public decimal Amount { get; } = amount;
    public string Currency { get; } = currency;

    public bool Equals(Money? other) =>
        other is not null && Amount == other.Amount && Currency == other.Currency;

    public override bool Equals(object? obj) => Equals(obj as Money);
    public override int GetHashCode() => HashCode.Combine(Amount, Currency);
    public override string ToString() => $"{Amount} {Currency}";
}
```

Quy tắc: `a.Equals(b)` đúng thì `a.GetHashCode() == b.GetHashCode()`. Ngược lại không bắt buộc. Field tham gia hash **không được đổi** khi object đang làm key. Cần value equality thì dùng [record](09-struct-record-enum-tuple.md#2-record) cho nhanh và đúng.

## 9. Lỗi thường gặp

- ❌ Quên `override`, compiler cảnh báo che member và đa hình không chạy.
- ❌ Override `Equals` mà quên `GetHashCode`: `Dictionary` và `HashSet` sai.
- ❌ Kế thừa chỉ để tái dùng vài hàm. ✅ Composition.
- ❌ Interface to đùng. ✅ Tách nhỏ theo nhu cầu người dùng (Interface Segregation).

## 10. Câu hỏi phỏng vấn

> [!question]- override và new khác nhau?
> `override` tham gia đa hình, chọn theo kiểu thật. `new` tạo member không liên quan, chọn theo kiểu khai báo.

> [!question]- Khi nào chọn abstract class thay vì interface?
> Khi các lớp con chia sẻ trạng thái và code, có quan hệ "là một" rõ ràng.

> [!question]- C# có đa kế thừa không?
> Không với class. Có với interface, kể cả default implementation (trùng lặp mơ hồ thì class phải tự implement).

> [!question]- Đa hình compile time và runtime?
> Compile time: overloading, generic. Runtime: virtual/override, interface.

## Tham khảo

- [Inheritance](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/object-oriented/inheritance)
- [Polymorphism](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/object-oriented/polymorphism)
- [Interfaces](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/interfaces)
- [Equality comparisons](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/statements-expressions-operators/equality-comparisons)

---

[← Class và property](07-classes-and-properties.md) · [Struct, record, enum, tuple →](09-struct-record-enum-tuple.md)
