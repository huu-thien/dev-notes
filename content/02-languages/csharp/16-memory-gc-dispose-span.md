---
title: GC, IDisposable và Span
status: done
---

# GC, IDisposable và Span

> [!summary] Tóm tắt 30 giây
> - **GC** tự thu hồi object **không còn tham chiếu tới được**, chia theo thế hệ 0, 1, 2 và LOH (≥ 85.000 byte).
> - GC **không** biết đóng file, socket, connection: đó là việc của `Dispose()`.
> - `Dispose` **không tự chạy** khi biến ra khỏi scope; phải dùng `using` hoặc gọi tay.
> - Finalizer là lưới an toàn, không xác định thời điểm chạy.
> - `Span<T>` là "cửa sổ" nhìn vào vùng nhớ liên tục, cắt không cấp phát.

## Mục lục

- [1. Garbage collector](#1-garbage-collector)
- [2. Memory leak trong .NET](#2-memory-leak-trong-net)
- [3. IDisposable và using](#3-idisposable-và-using)
- [4. Dispose pattern và finalizer](#4-dispose-pattern-và-finalizer)
- [5. Span và Memory](#5-span-và-memory)
- [6. Giảm cấp phát](#6-giảm-cấp-phát)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Garbage collector

GC bắt đầu từ các **root** (biến trên stack, field static, thanh ghi, GC handle, hàng đợi finalize), đánh dấu mọi object tới được. Phần còn lại là rác; object sống được dồn lại (**compact**).

```mermaid
flowchart LR
    N["new"] --> G0["Gen 0<br/>rất hay thu gom"]
    G0 -->|sống sót| G1["Gen 1<br/>vùng đệm"]
    G1 -->|sống sót| G2["Gen 2<br/>sống lâu"]
    N -->|"≥ 85.000 byte"| L["LOH<br/>thu cùng gen 2"]
```

- Giả thuyết: object mới thường chết sớm, nên thu gen 0 rẻ và thường xuyên.
- Thu gen 2 (full GC) đắt nhất.
- **LOH** mặc định không compact nên có thể phân mảnh.
- GC chạy khi vượt ngưỡng cấp phát, hệ thống thiếu RAM, hoặc gọi `GC.Collect()` (gần như không bao giờ nên gọi).

| Chế độ | Đặc điểm |
|---|---|
| Workstation | Ít heap, hợp app desktop |
| Server | Nhiều heap song song, throughput cao (mặc định cho ASP.NET Core trên máy nhiều nhân) |
| Concurrent / background | Thu gen 2 song song với app, giảm dừng |

Từ .NET 9, Server GC mặc định bật **DATAS**, tự điều chỉnh số heap theo lượng dữ liệu sống.

## 2. Memory leak trong .NET

GC chỉ thu thứ **không còn ai giữ**. Leak là giữ tham chiếu ngoài ý muốn:

- `static` collection hoặc cache chỉ thêm không xóa.
- Đăng ký event của object sống lâu mà không `-=`.
- Timer, `CancellationTokenRegistration` không dispose.
- Closure hoặc singleton giữ object theo request (`DbContext`).
- `DbContext` sống lâu tích lũy entity được track.

Chẩn đoán bằng `dotnet-counters` (theo dõi), `dotnet-gcdump`, `dotnet-dump` rồi xem root nào giữ object.

## 3. IDisposable và using

Object nắm tài nguyên ngoài sự quản lý của GC implement `IDisposable`: file, stream, connection, timer, `Mutex`...

```csharp
static void Run()
{
    using var a = new Resource("a");      // using declaration: dispose cuối scope
    using (var b = new Resource("b"))     // using statement: dispose cuối khối
    {
        b.Use();
    }
    a.Use();
}

Run();
// use b
// dispose b
// use a
// dispose a

class Resource(string name) : IDisposable
{
    public void Use() => Console.WriteLine($"use {name}");
    public void Dispose() => Console.WriteLine($"dispose {name}");
}
```

Nhiều `using` declaration được dispose theo **thứ tự ngược** khai báo. Exception xảy ra vẫn dispose.

Tài nguyên cần cleanup bất đồng bộ implement `IAsyncDisposable`:

```csharp
await using var stream = new FileStream("a.txt", FileMode.Create);
```

**Ai tạo thì người đó dispose.** Object do DI container tạo thì container dispose; đừng tự `Dispose`.

## 4. Dispose pattern và finalizer

**Finalizer** `~Type()` do GC gọi sau khi object không còn tới được:

- Không biết khi nào chạy, chạy trên thread riêng; .NET (Core) **không đảm bảo** chạy khi process thoát.
- Object có finalizer sống thêm ít nhất một vòng GC.
- Exception trong finalizer làm sập process.

Cần thiết **chỉ khi** class trực tiếp giữ handle unmanaged, và khi đó ưu tiên bọc bằng `SafeHandle` thay vì tự viết finalizer.

Class thường chỉ chứa các `IDisposable` khác thì chỉ cần:

```csharp
public sealed class ReportWriter : IDisposable
{
    private readonly StreamWriter _writer = new("report.txt");
    public void Write(string line) => _writer.WriteLine(line);
    public void Dispose() => _writer.Dispose();
}
```

Pattern đầy đủ cho class có thể kế thừa:

```csharp
public class Base : IDisposable
{
    private bool _disposed;

    public void Dispose()
    {
        Dispose(disposing: true);
        GC.SuppressFinalize(this);          // đã dọn, khỏi finalize
    }

    protected virtual void Dispose(bool disposing)
    {
        if (_disposed) return;              // gọi nhiều lần phải an toàn
        if (disposing)
        {
            // dispose object managed
        }
        // giải phóng tài nguyên unmanaged
        _disposed = true;
    }
}

public class Derived : Base
{
    protected override void Dispose(bool disposing)
    {
        // dọn phần của Derived
        base.Dispose(disposing);
    }
}
```

`disposing: false` (gọi từ finalizer) thì **không** được đụng vào object managed khác: chúng có thể đã bị finalize.

## 5. Span và Memory

```csharp
int[] data = [1, 2, 3, 4, 5];
Span<int> mid = data.AsSpan(1, 3);   // không copy
mid[0] = 20;
Console.WriteLine(data[1]);          // 20

ReadOnlySpan<char> date = "2026-12-22";
var year = int.Parse(date[..4]);     // không tạo substring
Console.WriteLine(year);             // 2026

Span<byte> buffer = stackalloc byte[16];  // trên stack, không GC
```

| | `Span<T>` | `Memory<T>` |
|---|---|---|
| Loại | `ref struct` | struct thường |
| Lưu vào field của class | Không | Được |
| Sống qua `await` / `yield` | Không | Được |
| Lấy dữ liệu | Trực tiếp | `.Span` |

`Span<T>` trỏ được vào mảng, `stackalloc` hoặc bộ nhớ native. Vì là `ref struct`, nó không boxing được. Từ C# 13, biến `Span` dùng được trong method async/iterator miễn là không sống **xuyên qua** `await`/`yield`. C# 14 thêm chuyển đổi ngầm giữa `T[]`, `Span<T>`, `ReadOnlySpan<T>` trong nhiều ngữ cảnh hơn.

## 6. Giảm cấp phát

```csharp
// Đoạn trích: lược using, biến và type liên quan.
using System.Buffers;

var pool = ArrayPool<byte>.Shared;
var rented = pool.Rent(4096);        // có thể dài hơn 4096
try
{
    var n = await stream.ReadAsync(rented.AsMemory(0, 4096));
}
finally
{
    pool.Return(rented);             // không dùng lại sau khi trả
}
```

Kỹ thuật khác: `StringBuilder`, khai báo capacity, `struct` cho giá trị nhỏ, tránh boxing và closure trong đường nóng, `ObjectPool<T>`, streaming thay vì đọc hết.

> [!tip]
> Đo trước khi tối ưu (BenchmarkDotNet, `[MemoryDiagnoser]`). Phần lớn code nghiệp vụ không cần `Span`.

## 7. Lỗi thường gặp

- ❌ Nghĩ `Dispose` tự chạy khi ra khỏi scope. ✅ `using`.
- ❌ Gọi `GC.Collect()` để "dọn bộ nhớ".
- ❌ Viết finalizer cho class không có tài nguyên unmanaged.
- ❌ Trả `Stream` ra ngoài trong khi đã `using` nó.
- ❌ Dùng mảng sau khi đã `Return` vào pool.

## 8. Câu hỏi phỏng vấn

> [!question]- GC generation để làm gì?
> Thu gom thường xuyên phần object trẻ, rẻ hơn quét toàn heap.

> [!question]- Dispose và finalize?
> `Dispose` do code gọi, xác định thời điểm. Finalizer do GC gọi, không xác định.

> [!question]- using được biên dịch thành gì?
> `try/finally` gọi `Dispose`.

> [!question]- Vì sao Span không lưu được trong class?
> Nó có thể trỏ vào stack; nếu lên heap sẽ sống lâu hơn vùng nhớ nó trỏ tới.

## Tham khảo

- [GC fundamentals](https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/fundamentals)
- [Implement Dispose](https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/implementing-dispose)
- [Memory và Span](https://learn.microsoft.com/en-us/dotnet/standard/memory-and-spans/)
- [DATAS](https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/datas)

---

[← Exception](15-exceptions.md) · [async/await →](17-async-await.md)
