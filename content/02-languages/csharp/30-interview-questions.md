---
title: Câu hỏi phỏng vấn C# và .NET
status: done
---

# Câu hỏi phỏng vấn C\# và .NET

> [!summary] Tóm tắt 30 giây
> - Bài tổng hợp câu hỏi **xuyên chủ đề** và câu "đoán output"; mỗi bài trước còn có câu hỏi riêng.
> - Trả lời tốt: nói **định nghĩa**, **cơ chế**, rồi **đánh đổi** hoặc ví dụ thực tế.

## Mục lục

- [1. Nền tảng và kiểu](#1-nền-tảng-và-kiểu)
- [2. OOP](#2-oop)
- [3. Collections và LINQ](#3-collections-và-linq)
- [4. Async và đa luồng](#4-async-và-đa-luồng)
- [5. Bộ nhớ](#5-bộ-nhớ)
- [6. ASP.NET Core và EF Core](#6-aspnet-core-và-ef-core)
- [7. Đoán output](#7-đoán-output)
- [8. Tra cứu theo chủ đề](#8-tra-cứu-theo-chủ-đề)

## 1. Nền tảng và kiểu

> [!question]- Quá trình từ file .cs đến khi chạy?
> Roslyn biên dịch ra IL và metadata trong assembly; CLR nạp assembly, JIT dịch từng method sang mã máy khi được gọi.

> [!question]- Managed và unmanaged khác gì?
> Managed do CLR quản lý (GC, kiểm tra kiểu). Unmanaged phải tự giải phóng.

> [!question]- const, readonly, static readonly?
> `const` nhúng vào nơi dùng lúc biên dịch; `readonly` gán khi khởi tạo object; `static readonly` gán một lần cho type.

> [!question]- object, var, dynamic?
> `object` là kiểu gốc; `var` suy luận lúc biên dịch; `dynamic` phân giải lúc chạy.

## 2. OOP

> [!question]- Bốn tính chất OOP trong C#?
> Đóng gói (access modifier, property), trừu tượng (abstract, interface), kế thừa (một class, nhiều interface), đa hình (virtual/override, overload).

> [!question]- SOLID gắn với C# thế nào?
> Single responsibility: class một lý do để đổi. Open/closed: mở rộng qua interface. Liskov: lớp con thay được lớp cha. Interface segregation: interface nhỏ. Dependency inversion: phụ thuộc abstraction, nối bằng DI.

> [!question]- Composition hay inheritance?
> Ưu tiên composition: ghép linh hoạt, không dính chặt vào chi tiết lớp cha.

> [!question]- Value equality làm thế nào?
> Implement `IEquatable<T>`, override `Equals` và `GetHashCode`, hoặc dùng `record`.

## 3. Collections và LINQ

> [!question]- Chọn List, HashSet, Dictionary thế nào?
> Dãy có thứ tự: `List`. Kiểm tra thành viên nhanh: `HashSet`. Tra theo key: `Dictionary`.

> [!question]- IEnumerable, ICollection, IList?
> Duyệt; thêm `Count` và sửa; thêm index.

> [!question]- yield return làm gì?
> Sinh iterator: trả từng phần tử khi được yêu cầu, giữ trạng thái giữa các lần.

> [!question]- Khi nào ToList?
> Khi cần chốt kết quả, duyệt nhiều lần, hoặc phải thực thi trước khi context bị dispose.

## 4. Async và đa luồng

> [!question]- async/await tăng tốc request đơn lẻ không?
> Không đáng kể; nó tăng **khả năng chịu tải** vì không giữ thread lúc chờ.

> [!question]- Vì sao tránh async void?
> Không await được, không bắt được exception từ người gọi.

> [!question]- Đảm bảo một đoạn async chỉ một luồng chạy?
> `SemaphoreSlim(1, 1)` với `WaitAsync` và `Release` trong `finally`.

> [!question]- Race condition là gì?
> Kết quả phụ thuộc thứ tự xen kẽ của các thread trên dữ liệu chung.

## 5. Bộ nhớ

> [!question]- GC hoạt động thế nào?
> Đánh dấu từ root, thu object không tới được, compact; chia thế hệ 0/1/2 và LOH.

> [!question]- Memory leak trong .NET đến từ đâu?
> Tham chiếu còn giữ ngoài ý muốn: static, event, cache không giới hạn, timer.

> [!question]- IDisposable để làm gì?
> Giải phóng tài nguyên một cách xác định, qua `using`.

## 6. ASP.NET Core và EF Core

> [!question]- Một request đi qua những gì?
> Kestrel → middleware pipeline (exception, routing, CORS, auth) → endpoint hoặc controller (binding, validation, filter) → response đi ngược lại.

> [!question]- Ba lifetime và lỗi hay gặp?
> Singleton, scoped, transient; lỗi điển hình là singleton giữ scoped service.

> [!question]- Tối ưu query EF Core chậm?
> Xem SQL sinh ra, projection, `AsNoTracking`, phân trang, tránh N+1, thêm index, xem execution plan.

> [!question]- Làm sao API an toàn?
> HTTPS, xác thực, kiểm quyền theo dữ liệu, validate input, tham số hóa query, rate limit, không lộ lỗi nội bộ, quản lý secret.

## 7. Đoán output

Tự trả lời trước khi mở đáp án.

**Câu 1**

```csharp
var a = new[] { 1 };
var b = a;
b[0] = 2;
b = new[] { 3 };
Console.WriteLine(a[0]);
```

> [!question]- Đáp án
> `2`. Sửa phần tử tác động mảng chung; gán `b` mới không ảnh hưởng `a`.

**Câu 2**

```csharp
var list = new List<int> { 1, 2 };
var q = list.Where(x => x > 1);
list.Add(3);
Console.WriteLine(q.Count());
```

> [!question]- Đáp án
> `2`. Query chạy lúc `Count()`, khi list đã có 2 và 3.

**Câu 3**

```csharp
var actions = new List<Action>();
for (var i = 0; i < 3; i++) actions.Add(() => Console.Write(i));
foreach (var act in actions) act();
```

> [!question]- Đáp án
> `333`. Các lambda capture cùng biến `i`.

**Câu 4**

```csharp
A x = new B();
Console.WriteLine(x.F() + x.G());

class A { public virtual string F() => "A"; public string G() => "A"; }
class B : A { public override string F() => "B"; public new string G() => "B"; }
```

> [!question]- Đáp án
> `BA`.

**Câu 5**

```csharp
static async Task Run()
{
    Console.Write("1");
    await Task.Yield();
    Console.Write("2");
}

var t = Run();
Console.Write("3");
await t;
```

> [!question]- Đáp án
> Trong console app, `1` luôn đầu tiên. Sau `Task.Yield()`, phần còn lại chạy trên thread pool **song song** với người gọi nên `2` và `3` không đảm bảo thứ tự. Đây là điểm khác với event loop của JavaScript.

**Câu 6**

```csharp
string s = "a";
var t = s;
s += "b";
object o = 1;
object p = 1;
Console.WriteLine($"{t} {o == p} {o.Equals(p)}");
```

> [!question]- Đáp án
> `a False True`. String immutable; `==` trên `object` so tham chiếu hai box khác nhau, `Equals` so giá trị.

**Câu 7**

```csharp
try { Console.Write("t"); return; }
finally { Console.Write("f"); }
```

> [!question]- Đáp án
> `tf`. `finally` chạy cả khi `return`.

## 8. Tra cứu theo chủ đề

| Chủ đề | Bài |
|---|---|
| CLR, CLI, project | [01](01-dotnet-platform-cli.md) |
| Kiểu, boxing, null, string | [02](02-types-and-memory.md), [03](03-null-safety.md), [04](04-strings-and-text.md) |
| Pattern, method | [05](05-control-flow-pattern-matching.md), [06](06-methods-and-parameters.md) |
| OOP, record, generic | [07](07-classes-and-properties.md), [08](08-inheritance-and-interfaces.md), [09](09-struct-record-enum-tuple.md), [10](10-generics.md) |
| Delegate, extension | [11](11-delegates-lambdas-events.md), [12](12-extension-members.md) |
| Collections, LINQ, exception | [13](13-collections.md), [14](14-linq.md), [15](15-exceptions.md) |
| GC, async, thread | [16](16-memory-gc-dispose-span.md), [17](17-async-await.md), [18](18-threading-concurrency.md) |
| IO, reflection, DI | [19](19-files-streams-http.md), [20](20-reflection-attributes-source-generators.md), [21](21-dependency-injection.md) |
| ASP.NET Core | [22](22-aspnetcore-pipeline.md), [23](23-aspnetcore-apis.md), [24](24-aspnetcore-security.md), [25](25-aspnetcore-config-logging.md) |
| Dữ liệu | [26](26-efcore-modeling.md), [27](27-efcore-querying-saving.md), [28](28-ado-net.md) |
| Phiên bản | [29](29-csharp-versions.md) |

## Tham khảo

- [Tài liệu C#](https://learn.microsoft.com/en-us/dotnet/csharp/)
- [Tài liệu .NET](https://learn.microsoft.com/en-us/dotnet/)

---

[← Lịch sử phiên bản](29-csharp-versions.md)
