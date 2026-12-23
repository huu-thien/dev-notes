---
title: Extension method và extension member
status: done
---

# Extension method và extension member

> [!summary] Tóm tắt 30 giây
> - **Extension** thêm thành viên "trông như của type" mà không sửa type, không kế thừa.
> - Cú pháp cổ điển: method `static` trong class `static`, tham số đầu có `this`.
> - C# 14: khối `extension(...)` cho cả **property**, **static member** và **operator**; C# 15 thêm **indexer**.
> - Bản chất là lời gọi static: không truy cập được `private`, và method thật của type **luôn thắng**.

## Mục lục

- [1. Extension method cổ điển](#1-extension-method-cổ-điển)
- [2. Khối extension](#2-khối-extension)
- [3. Cách compiler chọn](#3-cách-compiler-chọn)
- [4. Khi nào nên dùng](#4-khi-nào-nên-dùng)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Extension method cổ điển

```csharp
Console.WriteLine("hello big world".WordCount());   // 3
Console.WriteLine("abcdef".Truncate(3));            // abc…
Console.WriteLine(StringExtensions.WordCount("a b")); // 2  (gọi như static thường)

public static class StringExtensions
{
    public static int WordCount(this string s) =>
        s.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;

    public static string Truncate(this string s, int max) =>
        s.Length <= max ? s : s[..max] + "…";
}
```

Muốn dùng phải `using` namespace chứa class extension. Toàn bộ **LINQ** là extension method trên `IEnumerable<T>`.

Gọi extension trên `null` vẫn vào được method (tham số đầu là `null`):

```csharp
string? none = null;
Console.WriteLine(none.IsBlank());   // True

public static class NullExtensions
{
    public static bool IsBlank(this string? s) => string.IsNullOrWhiteSpace(s);
}
```

## 2. Khối extension

C# 14 (.NET 10):

```csharp
int[] nums = [1, 2, 3];
Console.WriteLine(nums.IsEmpty);                             // False
Console.WriteLine(string.Join(",", nums.EveryOther()));      // 1,3
Console.WriteLine(IEnumerable<int>.None.Count());            // 0

IEnumerable<int> left = [1], right = [2];
Console.WriteLine(string.Join(",", left + right));           // 1,2

public static class SequenceExtensions
{
    extension<T>(IEnumerable<T> source)          // có tên receiver → instance member
    {
        public bool IsEmpty => !source.Any();    // extension property

        public IEnumerable<T> EveryOther() => source.Where((_, i) => i % 2 == 0);
    }

    extension<T>(IEnumerable<T>)                 // chỉ có kiểu → static member
    {
        public static IEnumerable<T> None => Enumerable.Empty<T>();

        public static IEnumerable<T> operator +(IEnumerable<T> a, IEnumerable<T> b) => a.Concat(b);
    }
}
```

Extension indexer (C# 15, .NET 11):

```csharp
IEnumerable<int> numbers = Enumerable.Range(1, 10);
Console.WriteLine(numbers[2]);   // 3

public static class SequenceIndexer
{
    extension(IEnumerable<int> sequence)
    {
        public int this[int index] => sequence.ElementAt(index);
    }
}
```

Hai cú pháp cùng tồn tại; code cũ không cần đổi. Không khai báo được field instance, nên extension property phải tính từ receiver.

## 3. Cách compiler chọn

1. Member **của chính type** (kể cả kế thừa).
2. Extension trong namespace gần nhất, rồi đến `using`.
3. Hai extension ngang hàng → lỗi mơ hồ.

```csharp
Console.WriteLine(new Greeter().Hello());   // from type

class Greeter { public string Hello() => "from type"; }

static class GreeterExtensions
{
    public static string Hello(this Greeter g) => "from extension";
}
```

Extension chọn theo **kiểu lúc biên dịch**, không đa hình. Thư viện thêm method cùng tên ở bản sau sẽ âm thầm thắng extension của bạn.

## 4. Khi nào nên dùng

| Nên | Không nên |
|---|---|
| Bổ sung cho type bạn không sở hữu | Type là của bạn: viết thẳng vào type |
| Hàm tiện ích cho interface | Logic cần trạng thái hoặc dependency |
| Gom đăng ký DI: `AddOrderModule()` | Mở rộng `object` làm rối IntelliSense |

```csharp
public static class OrderModule
{
    public static IServiceCollection AddOrderModule(this IServiceCollection services)
    {
        services.AddScoped<IOrderService, OrderService>();
        return services;    // trả lại để chain
    }
}
```

## 5. Lỗi thường gặp

- ❌ Quên `using` rồi tưởng method không tồn tại.
- ❌ Đặt tên trùng method sẵn có: extension không bao giờ được gọi.
- ❌ Giấu IO hoặc tác dụng phụ trong extension trông vô hại.

## 6. Câu hỏi phỏng vấn

> [!question]- Extension method có truy cập private không?
> Không. Nó chỉ là static method bên ngoài type.

> [!question]- Trùng tên với method của class thì sao?
> Method của class thắng.

> [!question]- C# 14 thêm gì?
> Khối `extension`: property, static member, operator mở rộng.

## Tham khảo

- [Extension members](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/extension-methods)
- [Từ khóa extension](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/extension)

---

[← Delegate và event](11-delegates-lambdas-events.md) · [Collections →](13-collections.md)
