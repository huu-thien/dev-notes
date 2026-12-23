---
title: Reflection, attribute, expression tree và source generator
status: done
---

# Reflection, attribute, expression tree và source generator

> [!summary] Tóm tắt 30 giây
> - **Attribute** gắn metadata lên code; tự nó không làm gì, phải có ai đọc.
> - **Reflection** đọc metadata và gọi member lúc chạy: mạnh nhưng chậm, mất kiểm tra kiểu.
> - **Expression tree** là code biểu diễn thành dữ liệu; EF Core dịch nó sang SQL.
> - **Source generator** sinh code lúc biên dịch, thay reflection, hợp Native AOT.

## Mục lục

- [1. Attribute](#1-attribute)
- [2. Data annotations](#2-data-annotations)
- [3. Reflection](#3-reflection)
- [4. Expression tree](#4-expression-tree)
- [5. Source generator](#5-source-generator)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Attribute

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
[Obsolete("Dùng NewMethod")]                 // compiler cảnh báo khi gọi
public void OldMethod() { }
```

Attribute hay gặp: `[Obsolete]`, `[Serializable]`, `[Flags]`, `[Conditional("DEBUG")]`, `[CallerMemberName]`, `[DllImport]` / `[LibraryImport]` (P/Invoke), `[In]`, `[Out]`.

Chỉ rõ đích: `[assembly: ...]`, `[return: ...]`, `[method: ...]`, `[field: ...]`, `[property: ...]` (hữu ích với record positional).

```csharp
public record Person([property: JsonPropertyName("full_name")] string Name);
```

**Tự định nghĩa**:

```csharp
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Property, AllowMultiple = false)]
public sealed class DescriptionAttribute(string text) : Attribute
{
    public string Text { get; } = text;      // positional: qua constructor
    public string? Extra { get; set; }       // named: qua property
}

[Description("Người dùng", Extra = "v1")]
public class User
{
    [Description("Tuổi")]
    public int Age { get; set; }
}
```

Đọc bằng reflection:

```csharp
using System.Reflection;

var type = typeof(User);
var attr = type.GetCustomAttribute<DescriptionAttribute>();
Console.WriteLine($"{type.Name}: {attr?.Text} ({attr?.Extra})");   // User: Người dùng (v1)

foreach (var p in type.GetProperties())
    Console.WriteLine($"{p.Name}: {p.GetCustomAttribute<DescriptionAttribute>()?.Text}");
// Age: Tuổi
```

C# 11 có **generic attribute**: `class ValidatorAttribute<T> : Attribute`.

## 2. Data annotations

Attribute trong `System.ComponentModel.DataAnnotations` mô tả luật dữ liệu: `[Required]`, `[StringLength]`, `[Range]`, `[EmailAddress]`, `[Phone]`, `[DataType]`, `[RegularExpression]`.

```csharp
using System.ComponentModel.DataAnnotations;

var model = new SignUp { Name = "A", Age = 10, Email = "x" };
var results = new List<ValidationResult>();
var ok = Validator.TryValidateObject(model, new ValidationContext(model), results,
    validateAllProperties: true);   // false thì chỉ kiểm [Required]
Console.WriteLine(ok);              // False
Console.WriteLine(results.Count);   // 3

public class SignUp
{
    [Required, StringLength(20, MinimumLength = 3)]
    public string? Name { get; set; }

    [Range(18, 100)]
    public int Age { get; set; }

    [EmailAddress]
    public string? Email { get; set; }
}
```

ASP.NET Core tự chạy các luật này, xem [API](23-aspnetcore-apis.md#5-validation). .NET 11 thêm validation bất đồng bộ (`AsyncValidationAttribute`, `Validator.ValidateObjectAsync`).

## 3. Reflection

```csharp
var t = typeof(string);                       // lúc biên dịch
object o = 42;
Console.WriteLine(o.GetType().Name);          // Int32
Console.WriteLine(t.IsClass);                 // True

var type = typeof(Product);
var instance = Activator.CreateInstance(type)!;

type.GetProperty("Name")!.SetValue(instance, "Pen");
Console.WriteLine(type.GetProperty("Name")!.GetValue(instance));  // Pen

var result = type.GetMethod("Hello")!.Invoke(instance, ["An"]);
Console.WriteLine(result);                    // Hello An from Pen

class Product
{
    public string Name { get; set; } = "";
    public string Hello(string who) => $"Hello {who} from {Name}";
}
```

Còn `GetMethods`, `GetFields`, `GetEvents`, `Assembly.GetExecutingAssembly().GetTypes()`. Member private cần `BindingFlags.NonPublic | BindingFlags.Instance`.

`Type.GetType("Namespace.Type, Assembly")` nạp theo tên chuỗi (trả `null` nếu không thấy).

| Ưu | Nhược |
|---|---|
| Viết framework tổng quát (DI, serializer, ORM) | Chậm hơn gọi trực tiếp |
| Plugin nạp lúc chạy | Lỗi tên chỉ lộ lúc chạy |
| | Không hợp trimming, AOT |

Gọi lặp nhiều thì cache `MethodInfo`, tạo delegate (`CreateDelegate`), hoặc `[UnsafeAccessor]` (.NET 8) để truy cập member private không tốn reflection.

## 4. Expression tree

```csharp
using System.Linq.Expressions;

Func<int, bool> compiled = n => n > 5;                  // code chạy được
Expression<Func<int, bool>> tree = n => n > 5;          // dữ liệu mô tả code

var body = (BinaryExpression)tree.Body;
var left = (ParameterExpression)body.Left;
var right = (ConstantExpression)body.Right;
Console.WriteLine($"{left.Name} {body.NodeType} {right.Value}");  // n GreaterThan 5
Console.WriteLine(tree);                 // n => (n > 5)
Console.WriteLine(tree.Compile()(7));    // True
```

Tự dựng cây:

```csharp
var x = Expression.Parameter(typeof(int), "x");
var y = Expression.Parameter(typeof(int), "y");
var sum = Expression.Add(x, Expression.Multiply(y, Expression.Constant(2)));
var f = Expression.Lambda<Func<int, int, int>>(sum, x, y).Compile();
Console.WriteLine(f(1, 3));   // 7
```

`Expression.Call` gọi method. Cây **immutable**; muốn sửa thì viết `ExpressionVisitor` tạo cây mới. Lambda có thân `{ }` không chuyển thành expression tree được. `Compile()` đắt, hãy cache.

```mermaid
flowchart TD
    A["Add"] --> B["Parameter x"]
    A --> C["Multiply"]
    C --> D["Parameter y"]
    C --> E["Constant 2"]
```

## 5. Source generator

Source generator là thành phần chạy **trong compiler**, đọc code của bạn và **thêm** file code mới (không sửa code cũ).

Đã có sẵn:

| Generator | Thay cho |
|---|---|
| `[GeneratedRegex]` | Biên dịch regex lúc chạy |
| `[JsonSerializable]` | Reflection serializer |
| `[LoggerMessage]` | Format log có boxing |
| `[LibraryImport]` | `[DllImport]` |
| Request delegate / configuration binding generator | Reflection trong minimal API |

```csharp
public static partial class Log
{
    [LoggerMessage(Level = LogLevel.Information, Message = "Order {OrderId} created")]
    public static partial void OrderCreated(this ILogger logger, int orderId);
}
```

Bạn khai báo `partial`, generator viết phần thân. Tự viết generator dùng `IIncrementalGenerator` (thư viện Roslyn). **Interceptor** (generator thay lời gọi tại chỗ) chủ yếu dành cho framework.

**Analyzer** cùng cơ chế nhưng chỉ báo cảnh báo và gợi ý sửa.

## 6. Lỗi thường gặp

- ❌ Tạo attribute rồi mong nó tự có tác dụng.
- ❌ Reflection trong vòng lặp nóng.
- ❌ `GetMethod("Ten")` bằng chuỗi cứng. ✅ `nameof`.
- ❌ Gọi `TryValidateObject` thiếu `validateAllProperties: true`.
- ❌ `Compile()` expression mỗi lần gọi.

## 7. Câu hỏi phỏng vấn

> [!question]- Reflection dùng ở đâu trong framework?
> DI dựng constructor, serializer, ORM map cột, test runner tìm test.

> [!question]- Func và Expression khác nhau?
> `Func` là code đã biên dịch; `Expression` là cây mô tả, đọc và dịch được.

> [!question]- Source generator hơn reflection ở đâu?
> Chi phí dời sang lúc build, khởi động nhanh, tương thích trimming/AOT, lỗi lộ sớm.

## Tham khảo

- [Attributes](https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/reflection-and-attributes/)
- [Reflection](https://learn.microsoft.com/en-us/dotnet/fundamentals/reflection/reflection)
- [Expression trees](https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/expression-trees/)
- [Source generators](https://learn.microsoft.com/en-us/dotnet/csharp/roslyn-sdk/)

---

[← File và HTTP](19-files-streams-http.md) · [Dependency injection →](21-dependency-injection.md)
