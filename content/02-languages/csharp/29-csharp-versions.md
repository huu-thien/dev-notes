---
title: Tính năng theo phiên bản C#
status: done
---

# Tính năng theo phiên bản C\#

> [!summary] Tóm tắt 30 giây
> - Mỗi bản .NET mới đi kèm một bản C#. Mới nhất: **C# 15** (.NET 11, 11/2026); bản LTS đang dùng: **C# 14** (.NET 10).
> - Biết mốc phiên bản để hiểu vì sao code cũ viết khác.

## Mục lục

- [1. Bảng mốc](#1-bảng-mốc)
- [2. C# 15](#2-c-15)
- [3. C# 14](#3-c-14)
- [4. C# 13](#4-c-13)
- [5. C# 12](#5-c-12)
- [6. Viết kiểu cũ và kiểu mới](#6-viết-kiểu-cũ-và-kiểu-mới)

## 1. Bảng mốc

| C# | .NET đi kèm | Tính năng chính |
|---|---|---|
| 1 | Framework 1.0 (2002) | class, struct, interface, delegate, event |
| 2 | Framework 2.0 | generics, nullable value type, iterator `yield`, anonymous method |
| 3 | Framework 3.5 | LINQ, lambda, extension method, `var`, anonymous type |
| 4 | Framework 4 | `dynamic`, named/optional argument, variance |
| 5 | Framework 4.5 | `async` / `await` |
| 6 | 2015 | interpolation, `?.`, `nameof`, expression-bodied |
| 7.x | Core 1–2 | tuple, pattern matching cơ bản, `out var`, local function, `ref return`, `default` literal |
| 8 | Core 3 | nullable reference types, `switch` expression, `await foreach`, range/index, default interface method, `using` declaration |
| 9 | 5 | record, `init`, top-level statements, `new()` target-typed, `and/or/not` pattern |
| 10 | 6 | `global using`, file-scoped namespace, `record struct`, lambda tự nhiên |
| 11 | 7 | `required`, raw string, list pattern, `static abstract`, generic attribute, `file` type |
| 12 | 8 | primary constructor, collection expression, `ref readonly` parameter, alias cho mọi kiểu |
| 13 | 9 | `params` collection, `Lock`, partial property, `\e`, `allows ref struct` |
| 14 | 10 | extension member, `field`, `?.=`, span conversion, partial constructor/event |
| 15 | 11 | union, closed class, extension indexer, labeled `break`/`continue`, `with()` trong collection expression |

## 2. C# 15

```csharp
// Đoạn trích minh họa cú pháp: các phần độc lập, không ghép thành một file biên dịch được.
// Extension indexer
extension(IEnumerable<int> source)
{
    public int this[int i] => source.ElementAt(i);
}

// Tham số constructor trong collection expression
HashSet<string> set = [with(StringComparer.OrdinalIgnoreCase), "a", "A"];

// break/continue theo nhãn
outer: foreach (var row in rows)
    foreach (var cell in row)
        if (cell is null) continue outer;

// Union
public union Pet(Cat, Dog);

// Closed hierarchy
public closed record class GateState;
```

Ngoài ra: static member không virtual trong interface dùng được trên runtime cũ; **memory safety** kiểu mới (định nghĩa lại `unsafe`) còn ở chế độ **preview**, cần `LangVersion=preview`.

Chi tiết union và closed class: [pattern matching](05-control-flow-pattern-matching.md#8-union-và-closed-class-trong-c-15).

## 3. C# 14

```csharp
// Đoạn trích minh họa cú pháp: các phần độc lập, không ghép thành một file biên dịch được.
// Extension block
extension<T>(IEnumerable<T> source)
{
    public bool IsEmpty => !source.Any();
}

// field keyword
public string Name { get; set => field = value.Trim(); } = "";

// null-conditional assignment
customer?.Order = GetOrder();

// nameof với generic chưa đóng
var n = nameof(List<>);                  // "List"

// modifier trong lambda không cần kiểu
TryParse<int> p = (text, out result) => int.TryParse(text, out result);
```

Còn: chuyển đổi ngầm cho `Span<T>`, partial constructor và event, tự định nghĩa compound assignment, directive cho file-based app.

## 4. C# 13

```csharp
// Đoạn trích minh họa cú pháp: các phần độc lập, không ghép thành một file biên dịch được.
static void Log(params ReadOnlySpan<string> parts) { }     // params collection

private readonly Lock _gate = new();                        // lock trên System.Threading.Lock

public partial string Title { get; set; }                   // partial property

var last = new int[5] { [^1] = 9 };                         // index từ cuối trong initializer
```

Còn: `ref` và `Span` dùng được trong method async/iterator (không xuyên `await`), `allows ref struct`, `[OverloadResolutionPriority]`.

## 5. C# 12

```csharp
// Đoạn trích minh họa cú pháp: các phần độc lập, không ghép thành một file biên dịch được.
int[] a = [1, 2];
int[] b = [.. a, 3];                                 // collection expression + spread

using Point = (int X, int Y);                        // alias cho tuple

var inc = (int x, int by = 1) => x + by;             // default trong lambda

public class Service(ILogger<Service> logger);       // primary constructor cho class, struct
```

## 6. Viết kiểu cũ và kiểu mới

| Cũ | Mới |
|---|---|
| `namespace A { ... }` | `namespace A;` |
| `private string _n; public string N { get {...} set {...} }` | `field` |
| `new List<int> { 1, 2 }` | `[1, 2]` |
| `if (x != null) x.Y = 1;` | `x?.Y = 1;` |
| `lock (object)` | `lock (Lock)` |
| Constructor chỉ để gán field | Primary constructor |
| Class DTO dài dòng | `record` |
| `string.Format` | Interpolation |

Nâng phiên bản: đọc trang **breaking changes** của compiler và của .NET trước khi đổi `TargetFramework`.

## Tham khảo

- [Lịch sử C#](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-version-history)
- [C# 15](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-15)
- [C# 14](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14)
- [C# 13](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-13)
- [C# 12](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-12)

---

[← ADO.NET](28-ado-net.md) · [Câu hỏi phỏng vấn →](30-interview-questions.md)
