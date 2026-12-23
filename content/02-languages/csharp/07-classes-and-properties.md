---
title: Class, constructor và property
status: done
---

# Class, constructor và property

> [!summary] Tóm tắt 30 giây
> - Class gom **dữ liệu** (field) và **hành vi** (method); đóng gói bằng access modifier.
> - **Property** là cặp accessor trông như field; `init`, `required` và `field` giúp viết gọn mà vẫn an toàn.
> - **Primary constructor** (C# 12) đưa tham số lên ngay khai báo class.
> - `const` là hằng lúc biên dịch; `readonly` gán lúc khởi tạo; `static` thuộc về type.

## Mục lục

- [1. Class và access modifier](#1-class-và-access-modifier)
- [2. Constructor](#2-constructor)
- [3. Property](#3-property)
- [4. Indexer](#4-indexer)
- [5. const, readonly, static](#5-const-readonly-static)
- [6. Operator overloading](#6-operator-overloading)
- [7. partial và nested type](#7-partial-và-nested-type)
- [8. Đóng gói](#8-đóng-gói)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Class và access modifier

```csharp
var p = new Person("1", "An");
p.Greet();                       // Hello, An
Person q = new("2", "Bo");       // target-typed new

public class Person
{
    private readonly string _id;          // field
    public string Name { get; set; }      // property

    public Person(string id, string name) // constructor
    {
        _id = id;
        Name = name;
    }

    public void Greet() => Console.WriteLine($"Hello, {Name}");
}
```

| Modifier | Truy cập được từ |
|---|---|
| `public` | Mọi nơi |
| `private` | Trong cùng type |
| `protected` | Type đó và lớp con |
| `internal` | Cùng assembly |
| `protected internal` | Cùng assembly **hoặc** lớp con |
| `private protected` | Lớp con **và** cùng assembly |
| `file` | Chỉ trong file khai báo (dành cho source generator) |

Mặc định: member của class là `private`, type cấp namespace là `internal`. `[assembly: InternalsVisibleTo("Shop.Tests")]` mở `internal` cho project test.

## 2. Constructor

```csharp
public class Product
{
    public string Name { get; }
    public decimal Price { get; }

    public Product(string name) : this(name, 0) { }   // gọi constructor khác

    public Product(string name, decimal price)
    {
        Name = name;
        Price = price;
    }

    static Product()                                  // static constructor
    {
        Console.WriteLine("chạy một lần, trước lần dùng đầu tiên");
    }
}
```

- Không khai báo constructor nào thì có sẵn constructor không tham số. Khai báo rồi thì mất.
- Lớp con gọi constructor lớp cha bằng `: base(...)`.
- Constructor `private` chặn `new` từ bên ngoài (factory method, singleton).
- Static constructor không tham số, không gọi trực tiếp được. Nếu nó ném exception, type hỏng suốt đời process (`TypeInitializationException`).

**Primary constructor** (C# 12):

```csharp
// Đoạn trích: lược using, biến và type liên quan.
public class OrderService(IOrderRepository repo, ILogger<OrderService> logger)
{
    public Task SaveAsync(Order order)
    {
        logger.LogInformation("Saving {Id}", order.Id);
        return repo.SaveAsync(order);
    }
}
```

Tham số là biến được capture cho cả class, **không phải** field `readonly`: có thể bị gán lại, và không truy cập được qua `this.repo`. Với `record` thì khác: nó sinh luôn property.

**Object initializer**:

```csharp
var user = new User { Name = "An", Age = 20 };
```

**Destructor / finalizer** `~Person()` xem [GC và Dispose](16-memory-gc-dispose-span.md).

## 3. Property

```csharp
var a = new Account { Number = "001", Owner = "An" };
a.Deposit(100);
Console.WriteLine(a.Balance);  // 100
Console.WriteLine(a.IsRich);   // False
// a.Number = "002";           // lỗi: init only
// new Account();              // lỗi: thiếu required Number

public class Account
{
    private decimal _balance;

    public decimal Balance              // full property
    {
        get => _balance;
        private set => _balance = value;
    }

    public string Owner { get; set; } = "";      // auto property
    public DateTime CreatedAt { get; } = DateTime.UtcNow;  // chỉ đọc
    public bool IsRich => _balance > 1_000_000;  // computed, tính mỗi lần đọc
    public required string Number { get; init; } // phải gán khi khởi tạo, sau đó không đổi

    public void Deposit(decimal amount) => Balance += amount;
}
```

| Accessor | Gán được khi |
|---|---|
| `set` | Bất cứ lúc nào |
| `init` (C# 9) | Trong constructor hoặc object initializer |
| Không có | Chỉ trong constructor hoặc initializer của property |

`required` (C# 11) dùng cho cả property và field.

**Từ khóa `field`** (C# 14): thêm logic mà không phải tự khai báo backing field.

```csharp
var pr = new Profile { Email = "  A@X.COM " };
Console.WriteLine(pr.Email);  // a@x.com

public class Profile
{
    public string Email
    {
        get;
        set => field = value?.Trim().ToLowerInvariant()
                       ?? throw new ArgumentNullException(nameof(value));
    } = "";
}
```

Property nên rẻ và không có tác dụng phụ bất ngờ. Việc nặng hoặc IO thì viết thành method.

## 4. Indexer

```csharp
var w = new Week();
Console.WriteLine(w[0]);      // Mon
Console.WriteLine(w["Wed"]);  // 2

public class Week
{
    private readonly string[] _days = ["Mon", "Tue", "Wed"];

    public string this[int i]
    {
        get => _days[i];
        set => _days[i] = value;
    }

    public int this[string day] => Array.IndexOf(_days, day);
}
```

## 5. const, readonly, static

| | `const` | `readonly` | `static readonly` |
|---|---|---|---|
| Giá trị chốt | Lúc biên dịch | Lúc khai báo hoặc trong constructor | Lúc khai báo hoặc static constructor |
| Thuộc về | Type (ngầm static) | Instance | Type |
| Kiểu cho phép | Số, `bool`, `char`, `string`, enum, `null` | Mọi kiểu | Mọi kiểu |
| Khai báo trong method | Được | Không | Không |

```csharp
class Config
{
    public const int MaxRetry = 3;
    public static readonly DateTime StartedAt = DateTime.UtcNow;
    public readonly List<string> Tags = [];
}
```

- `readonly` chỉ khóa **tham chiếu**: `Tags.Add("x")` vẫn được.
- `public const` bị nhúng vào assembly gọi: đổi giá trị phải build lại cả phía dùng.

**static**: member thuộc type, một bản duy nhất cho process.

```csharp
Console.WriteLine(TextUtils.Shout("hi"));  // HI
Console.WriteLine(TextUtils.Calls);        // 1

public static class TextUtils
{
    public static int Calls { get; private set; }
    public static string Shout(string s) { Calls++; return s.ToUpperInvariant(); }
}
```

`static class` chỉ chứa static member, không `new`, không kế thừa. Trạng thái static có thể thay đổi là nguồn lỗi đa luồng và khó test.

## 6. Operator overloading

Operator là method `public static`, ít nhất một toán hạng là type đang khai báo.

```csharp
var v = new Vector(1, 2) + new Vector(3, 4);
Console.WriteLine(v);        // Vector { X = 4, Y = 6 }
Console.WriteLine((int)v);   // 10

public readonly record struct Vector(int X, int Y)
{
    public static Vector operator +(Vector a, Vector b) => new(a.X + b.X, a.Y + b.Y);
    public static Vector operator -(Vector a) => new(-a.X, -a.Y);
    public static explicit operator int(Vector v) => v.X + v.Y;
}
```

- `==` và `!=`, `<` và `>` phải overload theo cặp; đã overload `==` thì override `Equals` và `GetHashCode`.
- `+=` mặc định suy ra từ `+`; C# 14 cho phép tự định nghĩa `operator +=` để sửa tại chỗ.

## 7. partial và nested type

`partial` chia một type ra nhiều file, hay dùng khi một phần do source generator sinh.

```csharp
public partial class Report { partial void OnCreated(); public Report() => OnCreated(); }
public partial class Report { partial void OnCreated() => Console.WriteLine("created"); }
```

Partial method không có phần cài đặt thì lời gọi bị xóa. Từ C# 13 có partial property và indexer; C# 14 thêm partial constructor và event.

**Nested type** khai báo bên trong type khác, có thể `private`, và truy cập được member private của type bao ngoài.

## 8. Đóng gói

Ẩn trạng thái, chỉ lộ các thao tác giữ được **invariant**.

```csharp
// ❌ ai cũng phá được
public class BadAccount { public decimal Balance; }

// ✅ số dư không bao giờ âm
public class GoodAccount
{
    public decimal Balance { get; private set; }

    public void Withdraw(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (amount > Balance) throw new InvalidOperationException("Không đủ tiền");
        Balance -= amount;
    }
}
```

## 9. Lỗi thường gặp

- ❌ Public field. ✅ Property.
- ❌ `public List<Item> Items { get; set; }` cho phép bên ngoài thay cả list. ✅ Giữ list private, lộ `IReadOnlyList<Item>`.
- ❌ Gọi method `virtual` trong constructor: override chạy khi lớp con chưa khởi tạo xong.
- ❌ Property đọc database. ✅ Method `GetXxxAsync`.

## 10. Câu hỏi phỏng vấn

> [!question]- const và readonly khác nhau?
> `const` chốt lúc biên dịch và được nhúng vào nơi dùng; `readonly` gán lúc chạy khi khởi tạo.

> [!question]- Field và property khác nhau?
> Property là method accessor: kiểm soát được truy cập, validate, dùng trong interface và binding. Field chỉ là ô nhớ.

> [!question]- init và required khác nhau?
> `init` giới hạn **khi nào** được gán; `required` bắt buộc **phải** gán khi tạo object.

> [!question]- Static class khác singleton?
> Singleton là instance: implement được interface, inject và mock được, khởi tạo trễ. Static class thì không.

## Tham khảo

- [Classes](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/classes)
- [Properties](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/properties)
- [Access modifiers](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/access-modifiers)
- [field keyword](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/field)
- [Primary constructors](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/tutorials/primary-constructors)

---

[← Method](06-methods-and-parameters.md) · [Kế thừa và interface →](08-inheritance-and-interfaces.md)
