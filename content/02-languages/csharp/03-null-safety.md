---
title: Null safety trong C#
status: done
---

# Null safety trong C\#

> [!summary] Tóm tắt 30 giây
> - Có **hai cơ chế khác nhau** cùng viết bằng dấu `?`.
> - `int?` là `Nullable<int>`: một **struct** thật, tồn tại lúc chạy.
> - `string?` (**nullable reference types**, NRT) chỉ là **chú thích cho compiler**: lúc chạy vẫn là `string`, cảnh báo chứ không chặn.
> - Toán tử: `?.`, `??`, `??=`, `!`. Kiểm tra null bằng `is null` / `is not null`.
> - Ở ranh giới hệ thống (API, JSON, database) vẫn phải kiểm tra lúc chạy.

## Mục lục

- [1. Nullable value type](#1-nullable-value-type)
- [2. Nullable reference types](#2-nullable-reference-types)
- [3. Toán tử làm việc với null](#3-toán-tử-làm-việc-với-null)
- [4. Attribute giúp compiler hiểu](#4-attribute-giúp-compiler-hiểu)
- [5. Ném lỗi sớm](#5-ném-lỗi-sớm)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Nullable value type

Value type không nhận `null`. `T?` (tức `Nullable<T>`) là struct gồm `HasValue` và `Value`.

```csharp
int? age = null;
Console.WriteLine(age.HasValue);              // False
Console.WriteLine(age.GetValueOrDefault());   // 0
Console.WriteLine(age ?? -1);                 // -1

age = 20;
Console.WriteLine(age.Value);                 // 20
// đọc age.Value khi null → InvalidOperationException
```

**Lifted operators**: phép tính có toán hạng null cho kết quả null; so sánh `<`, `>` với null cho `false`.

```csharp
int? x = null;
Console.WriteLine(x + 1 == null);  // True
Console.WriteLine(x > 0);          // False
Console.WriteLine(x <= 0);         // False
```

`bool?` theo logic ba trạng thái: `null | true` là `true`, `null & false` là `false`, `null & true` là `null`.

Boxing một `int?` không có giá trị cho ra `null`; có giá trị thì box thành `int`.

## 2. Nullable reference types

Bật bằng `<Nullable>enable</Nullable>` (template mới bật sẵn) hoặc `#nullable enable`.

```csharp
string name = "An";      // không được null
string? nickname = null; // được null

Console.WriteLine(name.Length);            // 2
// Console.WriteLine(nickname.Length);     // cảnh báo CS8602: có thể null

if (nickname is not null)
    Console.WriteLine(nickname.Length);    // compiler biết đã an toàn
```

Compiler phân tích **luồng** (flow analysis): sau khi kiểm tra, trạng thái chuyển thành "not null".

| | `int?` | `string?` |
|---|---|---|
| Kiểu lúc chạy | `Nullable<int>` | `string` |
| Vi phạm | Lỗi biên dịch khi gán `null` cho `int` | Chỉ cảnh báo |
| Có `HasValue` | Có | Không |

> [!warning]
> NRT không bảo vệ lúc chạy. JSON thiếu field vẫn có thể cho property `string` nhận `null`. Muốn chặt hơn: bật `<WarningsAsErrors>nullable</WarningsAsErrors>`, dùng `required`, và validate input.

**Null-forgiving operator** `!` chỉ tắt cảnh báo, không kiểm tra gì:

```csharp
string? input = null;
string s = input!;       // biên dịch êm
// s.Length              // vẫn NullReferenceException
```

Trong generic, `T?` với `T` không ràng buộc nghĩa là "có thể là default": nếu `T` là `int` thì `T?` vẫn là `int`, không phải `Nullable<int>`.

## 3. Toán tử làm việc với null

| Toán tử | Ý nghĩa |
|---|---|
| `a?.B` | `a` null thì cả biểu thức null |
| `a?[i]` | như trên với indexer |
| `a ?? b` | `a` null thì lấy `b` |
| `a ??= b` | gán `b` nếu `a` đang null |
| `a?.B = v` | (C# 14) chỉ gán khi `a` không null |
| `a!` | khẳng định không null với compiler |

```csharp
string? title = null;
Console.WriteLine(title?.Length ?? 0);   // 0

List<string>? tags = null;
tags ??= new List<string>();
tags.Add("x");
Console.WriteLine(tags.Count);           // 1

var count = tags?[0]?.Length;            // int?
Console.WriteLine(count);                // 1
```

Null-conditional assignment (C# 14): vế phải **không được đánh giá** nếu vế trái null.

```csharp
// Đoạn trích: lược using, biến và type liên quan.
customer?.Order = GetCurrentOrder();   // customer null thì GetCurrentOrder không chạy
cart?.Total += 10;                     // dùng được với +=, -=...; không dùng được với ++ và --
```

Gọi event an toàn: `Changed?.Invoke(this, EventArgs.Empty);`.

`is null` so với `== null`: `is null` không gọi operator `==` do type tự overload, nên đáng tin hơn.

## 4. Attribute giúp compiler hiểu

Trong `System.Diagnostics.CodeAnalysis`:

```csharp
bool TryGetName(int id, [NotNullWhen(true)] out string? name)
{
    name = id == 1 ? "An" : null;
    return name is not null;
}

if (TryGetName(1, out var n))
    Console.WriteLine(n.Length); // 2, không cảnh báo
```

Một số attribute khác: `[MaybeNull]`, `[NotNull]`, `[AllowNull]`, `[MemberNotNull(nameof(_field))]`, `[DoesNotReturn]`.

## 5. Ném lỗi sớm

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
public OrderService(IRepository repo, string name)
{
    ArgumentNullException.ThrowIfNull(repo);
    ArgumentException.ThrowIfNullOrWhiteSpace(name);
    _repo = repo;
    _name = name;
}

var city = user.Address?.City ?? throw new InvalidOperationException("Thiếu địa chỉ");
```

Lỗi nổ ngay tại nơi truyền sai dễ sửa hơn nhiều so với `NullReferenceException` ở tầng sâu.

## 6. Lỗi thường gặp

- ❌ Rải `!` để hết cảnh báo. ✅ Sửa thiết kế hoặc kiểm tra null.
- ❌ Khai báo `public string Name { get; set; }` rồi nhận cảnh báo CS8618. ✅ `required string Name`, giá trị khởi tạo, hoặc `string?` đúng với thực tế.
- ❌ Trả `null` cho danh sách rỗng. ✅ Trả `[]`.
- ❌ Nghĩ rằng `int?` biến `int` thành reference type. ✅ `Nullable<int>` vẫn là struct.

## 7. Câu hỏi phỏng vấn

> [!question]- int? và string? khác nhau thế nào?
> `int?` là struct `Nullable<int>` tồn tại lúc chạy. `string?` chỉ là chú thích NRT cho compiler, lúc chạy vẫn là `string`.

> [!question]- ?? và ??= làm gì?
> `??` trả vế phải khi vế trái null. `??=` chỉ gán khi biến đang null.

> [!question]- Tại sao nên dùng is null?
> Không bị ảnh hưởng bởi `operator ==` do người khác overload.

> [!question]- NRT bật rồi có còn NullReferenceException không?
> Còn: do `!`, code chưa bật nullable, deserialize, reflection, mảng chưa gán phần tử.

## Tham khảo

- [Nullable reference types](https://learn.microsoft.com/en-us/dotnet/csharp/nullable-references)
- [Nullable value types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/nullable-value-types)
- [Attributes cho phân tích null](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/attributes/nullable-analysis)

---

[← Kiểu và bộ nhớ](02-types-and-memory.md) · [String →](04-strings-and-text.md)
