---
title: Generics, constraint và variance
status: done
---

# Generics, constraint và variance

> [!summary] Tóm tắt 30 giây
> - Generic cho viết code một lần, dùng với nhiều kiểu, vẫn **type safe** và không boxing.
> - .NET **giữ thông tin kiểu lúc chạy** (reified), khác type erasure của Java hay TypeScript.
> - **Constraint** `where T : ...` cho phép dùng member của `T`.
> - **Covariance** `out T` (lấy ra), **contravariance** `in T` (đưa vào); chỉ có ở interface và delegate, với reference type.

## Mục lục

- [1. Vì sao cần generics](#1-vì-sao-cần-generics)
- [2. Generic method và generic type](#2-generic-method-và-generic-type)
- [3. Constraint](#3-constraint)
- [4. Variance](#4-variance)
- [5. Generic lúc chạy](#5-generic-lúc-chạy)
- [6. Generic math](#6-generic-math)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần generics

```csharp
// ❌ Không generic: boxing, lỗi chỉ lộ lúc chạy
var old = new System.Collections.ArrayList { 1, "2" };
// var sum = (int)old[0]! + (int)old[1]!;   // InvalidCastException

// ✅ Generic: compiler chặn ngay
var list = new List<int> { 1 };
// list.Add("2");                           // lỗi biên dịch
```

## 2. Generic method và generic type

```csharp
static void Swap<T>(ref T a, ref T b) => (a, b) = (b, a);

var x = "A";
var y = "B";
Swap(ref x, ref y);               // T được suy ra là string
Console.WriteLine($"{x} {y}");    // B A
```

```csharp
var r = Result<int>.Ok(20).Map(n => $"n = {n + 1}");
Console.WriteLine(r.Value);   // n = 21

public class Result<T>
{
    public bool IsSuccess { get; }
    public T? Value { get; }
    public string? Error { get; }

    private Result(bool ok, T? value, string? error) => (IsSuccess, Value, Error) = (ok, value, error);

    public static Result<T> Ok(T value) => new(true, value, null);
    public static Result<T> Fail(string error) => new(false, default, error);

    public Result<TOut> Map<TOut>(Func<T, TOut> f) =>
        IsSuccess ? Result<TOut>.Ok(f(Value!)) : Result<TOut>.Fail(Error!);
}
```

Static member là **riêng cho mỗi kiểu đóng**:

```csharp
Counter<int>.Count++;
Console.WriteLine(Counter<int>.Count);     // 1
Console.WriteLine(Counter<string>.Count);  // 0

class Counter<T> { public static int Count; }
```

## 3. Constraint

| Constraint | Nghĩa |
|---|---|
| `where T : class` / `class?` | Reference type (không null / cho phép null) |
| `where T : struct` | Value type không nullable |
| `where T : notnull` | Không nullable |
| `where T : unmanaged` | Kiểu không chứa tham chiếu |
| `where T : new()` | Có constructor không tham số (đứng cuối) |
| `where T : BaseClass` | Là hoặc kế thừa `BaseClass` |
| `where T : IInterface` | Implement interface |
| `where T : U` | Kế thừa type parameter khác |
| `where T : Enum` / `Delegate` | Là enum / delegate |
| `where T : allows ref struct` | (C# 13) cho phép `T` là ref struct như `Span<T>` |

```csharp
static T Max<T>(T a, T b) where T : IComparable<T> => a.CompareTo(b) >= 0 ? a : b;

Console.WriteLine(Max(3, 9));          // 9
Console.WriteLine(Max("a", "b"));      // b

static T Create<T>() where T : new() => new T();

static TEntity? FindById<TEntity>(IEnumerable<TEntity> items, int id)
    where TEntity : class, IEntity
    => items.FirstOrDefault(e => e.Id == id);

interface IEntity { int Id { get; } }
```

Không có constraint thì `T` chỉ dùng được như `object`: không `+`, không `<`. So sánh bằng nhau: `EqualityComparer<T>.Default.Equals(a, b)`; thứ tự: `Comparer<T>.Default.Compare(a, b)`.

## 4. Variance

`Dog` là `Animal`. Vậy `IEnumerable<Dog>` có phải `IEnumerable<Animal>`? Có. `List<Dog>` có phải `List<Animal>`? **Không**.

```csharp
IEnumerable<Dog> dogs = new List<Dog>();
IEnumerable<Animal> animals = dogs;                  // ✅ covariant

Action<Animal> feed = a => Console.WriteLine("fed");
Action<Dog> feedDog = feed;                          // ✅ contravariant
feedDog(new Dog());                                  // fed

// List<Animal> bad = new List<Dog>();               // ❌ invariant

class Animal { }
class Dog : Animal { }
```

Nếu `List<T>` covariant thì có thể `bad.Add(new Cat())` vào danh sách chó.

| | Từ khóa | `T` xuất hiện ở | Gán được | Ví dụ |
|---|---|---|---|---|
| Covariant | `out T` | Đầu ra | `I<Dog>` → `I<Animal>` | `IEnumerable<T>`, `IReadOnlyList<T>`, `Func<out TResult>` |
| Contravariant | `in T` | Đầu vào | `I<Animal>` → `I<Dog>` | `IComparer<T>`, `Action<T>` |
| Invariant | (không) | Cả hai | Không | `List<T>`, `IList<T>` |

```csharp
interface IProducer<out T> { T Make(); }
interface IConsumer<in T> { void Take(T item); }
```

Variance không áp dụng cho value type: `IEnumerable<int>` không gán được vào `IEnumerable<object>`.

> [!warning]
> **Mảng covariant nhưng không an toàn** (di sản lịch sử):
> ```csharp
> object[] arr = new string[1];
> arr[0] = 1;   // ArrayTypeMismatchException lúc chạy
> ```

## 5. Generic lúc chạy

```csharp
var list = new List<int>();
Console.WriteLine(list.GetType() == typeof(List<int>));     // True
Console.WriteLine(typeof(List<int>).GetGenericTypeDefinition() == typeof(List<>)); // True
```

- Value type: JIT sinh bản mã riêng cho từng kiểu (`List<int>`, `List<double>`) nên không boxing.
- Reference type: dùng chung một bản mã.
- Nhờ reified nên viết được `typeof(T)`, `x is T`, `new T[10]`.

## 6. Generic math

Từ .NET 7, các kiểu số implement `INumber<T>` (dựa trên `static abstract` trong interface):

```csharp
using System.Numerics;

static T SumAll<T>(IEnumerable<T> items) where T : INumber<T>
{
    var total = T.Zero;
    foreach (var item in items) total += item;
    return total;
}

Console.WriteLine(SumAll(new[] { 1, 2, 3 }));        // 6
Console.WriteLine(SumAll(new[] { 0.5m, 0.25m }));    // 0.75
```

## 7. Lỗi thường gặp

- ❌ Dùng `object` thay generic rồi cast khắp nơi.
- ❌ Ngạc nhiên khi `List<Dog>` không truyền được vào `List<Animal>`. ✅ Nhận `IEnumerable<Animal>` hoặc `IReadOnlyList<Animal>`.
- ❌ `T == T` không biên dịch. ✅ `EqualityComparer<T>.Default`.
- ❌ Generic hóa quá sớm khi chỉ có một kiểu dùng.

## 8. Câu hỏi phỏng vấn

> [!question]- Generic .NET khác Java?
> .NET giữ kiểu lúc chạy và chuyên biệt hóa cho value type; Java xóa kiểu (erasure).

> [!question]- Covariance và contravariance?
> `out`: dùng kiểu con thay kiểu cha ở vị trí cho ra. `in`: dùng consumer của kiểu cha thay cho consumer của kiểu con.

> [!question]- Vì sao IList không covariant?
> Nó vừa đọc vừa ghi `T`; cho gán lên kiểu cha thì ghi được phần tử sai kiểu.

> [!question]- default(T) trả gì?
> `null` với reference type, giá trị zero với value type.

## Tham khảo

- [Generics](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/generics)
- [Constraints](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/generics/constraints-on-type-parameters)
- [Covariance and contravariance](https://learn.microsoft.com/en-us/dotnet/standard/generics/covariance-and-contravariance)
- [Generic math](https://learn.microsoft.com/en-us/dotnet/standard/generics/math)

---

[← Struct, record, enum](09-struct-record-enum-tuple.md) · [Delegate, lambda, event →](11-delegates-lambdas-events.md)
