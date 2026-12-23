---
title: Struct, record, enum và tuple
status: done
---

# Struct, record, enum và tuple

> [!summary] Tóm tắt 30 giây
> - **struct**: value type; hợp với dữ liệu nhỏ, bất biến.
> - **record**: compiler sinh sẵn value equality, `ToString`, `with`, deconstruct. `record` là class, `record struct` là struct.
> - **enum**: tên cho các hằng số nguyên; không tự chặn giá trị lạ.
> - **tuple** `(int, string)`: gom vài giá trị mà không cần khai báo type.

## Mục lục

- [1. Struct](#1-struct)
- [2. Record](#2-record)
- [3. Enum](#3-enum)
- [4. Tuple](#4-tuple)
- [5. Deconstruct](#5-deconstruct)
- [6. Chọn kiểu nào](#6-chọn-kiểu-nào)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Struct

```csharp
var a = new Product("Iphone", 1000);
var b = a;                 // copy
b.Name = "Laptop";
Console.WriteLine(a);      // Iphone: 1000$
Console.WriteLine(b);      // Laptop: 1000$

public struct Product
{
    public string Name;
    public decimal Price;

    public Product(string name, decimal price) { Name = name; Price = price; }
    public override string ToString() => $"{Name}: {Price}$";
}
```

- Không kế thừa struct hay class khác (ngầm kế thừa `System.ValueType`), nhưng implement được interface (gán vào biến interface sẽ **boxing**).
- Từ C# 10 được khai báo constructor không tham số; từ C# 11 constructor không bắt buộc gán đủ mọi field (field còn lại nhận default).
- `default(Product)` và phần tử mảng **không chạy constructor**: mọi field là default. Struct phải hợp lệ ở trạng thái này.

```csharp
public readonly struct Money
{
    public decimal Amount { get; }
    public Money(decimal amount) => Amount = amount;
    public Money Add(Money other) => new(Amount + other.Amount);
}
```

`readonly struct` đảm bảo bất biến và tránh defensive copy. `ref struct` (ví dụ `Span<T>`) chỉ sống trên stack, xem [bộ nhớ](16-memory-gc-dispose-span.md).

Nên dùng struct khi: biểu diễn một giá trị, nhỏ (khoảng 16 byte trở xuống), bất biến, ít bị boxing.

## 2. Record

```csharp
var p1 = new Person("An", "Nguyen");
var p2 = new Person("An", "Nguyen");
var p3 = p1 with { FirstName = "Bo" };    // copy rồi đổi

Console.WriteLine(p1);                    // Person { FirstName = An, LastName = Nguyen }
Console.WriteLine(p1 == p2);              // True
Console.WriteLine(ReferenceEquals(p1, p2)); // False
Console.WriteLine(p3);                    // Person { FirstName = Bo, LastName = Nguyen }

var (first, last) = p1;                   // deconstruct
Console.WriteLine($"{last} {first}");     // Nguyen An

public record Person(string FirstName, string LastName);   // positional record
```

| | `record` / `record class` | `record struct` | `readonly record struct` |
|---|---|---|---|
| Loại | Reference | Value | Value |
| Property positional | `init` | `get; set` | `init` |
| Kế thừa | Chỉ record (và `object`) | Không | Không |

> [!warning]
> - `with` là **shallow copy**: property kiểu `List<T>` vẫn dùng chung.
> - Equality so property kiểu collection theo **tham chiếu**, không so từng phần tử.

```csharp
var c1 = new Cart(["a"]);
var c2 = c1 with { };
c2.Items.Add("b");
Console.WriteLine(c1.Items.Count);                  // 2
Console.WriteLine(c1 == new Cart(["a", "b"]));      // False

public record Cart(List<string> Items);
```

Record cũng viết được như class, và thêm method, validate:

```csharp
Console.WriteLine(new Temperature { Celsius = 100 }.Fahrenheit);  // 212

public record Temperature
{
    public required double Celsius { get; init; }
    public double Fahrenheit => Celsius * 9 / 5 + 32;
}
```

Record hợp cho DTO, message, value object. Không hợp cho entity của ORM (identity theo Id, trạng thái thay đổi).

## 3. Enum

```csharp
Console.WriteLine(Grade.Good);             // Good
Console.WriteLine((int)Grade.Good);        // 2
Console.WriteLine((Grade)2);               // Good
Console.WriteLine((Grade)10);              // 10  (không lỗi!)
Console.WriteLine(Enum.IsDefined((Grade)10));          // False
Console.WriteLine(Enum.Parse<Grade>("good", ignoreCase: true));  // Good
Console.WriteLine(Enum.TryParse<Grade>("x", out _));   // False
foreach (var g in Enum.GetValues<Grade>()) Console.Write(g + " "); // Weak Average Good Excellent

enum Grade { Weak, Average, Good, Excellent }        // 0, 1, 2, 3
enum Status : byte { Draft = 1, Published = 5 }
```

- Kiểu nền mặc định là `int`.
- Validate enum nhận từ bên ngoài bằng `Enum.IsDefined`.
- Đã lưu số vào database thì **đừng đổi thứ tự**: gán giá trị tường minh.

**Flags**:

```csharp
var p = Permission.Read | Permission.Write;
Console.WriteLine(p);                            // Read, Write
Console.WriteLine(p.HasFlag(Permission.Write));  // True
p &= ~Permission.Write;
Console.WriteLine(p);                            // Read

[Flags]
enum Permission { None = 0, Read = 1, Write = 2, Delete = 4 }
```

## 4. Tuple

```csharp
var t = (1, "an");
Console.WriteLine(t.Item1);               // 1

(int Id, string Name) user = (2, "Bo");
Console.WriteLine(user.Name);             // Bo

var id = 3; var name = "Cy";
var inferred = (id, name);                // tên suy ra từ biến (C# 7.1)
Console.WriteLine(inferred.name);         // Cy

var (min, max) = MinMax([3, 1, 2]);
Console.WriteLine($"{min} {max}");        // 1 3
Console.WriteLine((1, 2) == (1, 2));      // True

static (int Min, int Max) MinMax(int[] a) => (a.Min(), a.Max());
```

`(int, string)` là `ValueTuple<int, string>`: value type, field thay đổi được. Khác `Tuple<>` cũ là reference type, bất biến.

Đổi chỗ hai biến: `(a, b) = (b, a);`.

## 5. Deconstruct

Type bất kỳ có method `Deconstruct` (instance hoặc extension) đều tách được:

```csharp
var (px, py) = new Point(1, 2);
Console.WriteLine(px + py);   // 3

var (_, onlyY) = new Point(5, 6);
Console.WriteLine(onlyY);     // 6

class Point(int x, int y)
{
    public int X { get; } = x;
    public int Y { get; } = y;
    public void Deconstruct(out int a, out int b) => (a, b) = (X, Y);
}
```

## 6. Chọn kiểu nào

```mermaid
flowchart TD
    A[Cần một type] --> B{Chỉ gom vài giá trị tạm,<br/>dùng nội bộ?}
    B -- Có --> T[tuple]
    B -- Không --> C{Định danh bằng giá trị?}
    C -- Không --> K[class]
    C -- Có --> D{Nhỏ, bất biến,<br/>tạo rất nhiều?}
    D -- Có --> S[readonly record struct]
    D -- Không --> R[record]
```

## 7. Lỗi thường gặp

- ❌ Mutable struct: sửa nhầm bản copy.
- ❌ Struct lớn truyền đi khắp nơi. ✅ Class, hoặc `in`.
- ❌ Public API trả `(string, string, int)` không tên. ✅ Record.
- ❌ `switch` trên enum không có nhánh cho giá trị lạ.

## 8. Câu hỏi phỏng vấn

> [!question]- struct và class khác nhau?
> Struct là value type, không kế thừa, không null (trừ `T?`), gán là copy. Class là reference type, có kế thừa và finalizer.

> [!question]- record khác class thế nào?
> Compiler sinh value equality, `ToString`, `with`, `Deconstruct`. Vẫn là class (trừ `record struct`).

> [!question]- Có ép được số bất kỳ vào enum không?
> Được, không có kiểm tra. Dùng `Enum.IsDefined`.

> [!question]- ValueTuple khác Tuple?
> `ValueTuple` là struct, có tên phần tử ở mức compiler, cú pháp `( )`; `Tuple` là class bất biến.

## Tham khảo

- [Structure types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/struct)
- [Records](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/record)
- [Enumeration types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/enum)
- [Tuple types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/value-tuples)

---

[← Kế thừa và interface](08-inheritance-and-interfaces.md) · [Generics →](10-generics.md)
