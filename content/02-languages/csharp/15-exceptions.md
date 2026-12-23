---
title: Exception trong C#
status: done
---

# Exception trong C\#

> [!summary] Tóm tắt 30 giây
> - Exception dùng cho tình huống **bất thường**; lỗi dự đoán được thì trả kết quả (`TryParse`, `Result`).
> - `catch` xét từ trên xuống: **cụ thể trước, tổng quát sau**.
> - Ném lại bằng `throw;`, **không** `throw ex;` (mất stack trace gốc).
> - Chỉ bắt khi làm được gì đó; còn lại để tầng ngoài cùng xử lý tập trung.

## Mục lục

- [1. try, catch, finally](#1-try-catch-finally)
- [2. Lan truyền](#2-lan-truyền)
- [3. Ném và ném lại](#3-ném-và-ném-lại)
- [4. Exception filter](#4-exception-filter)
- [5. Các exception hay gặp](#5-các-exception-hay-gặp)
- [6. Exception tự định nghĩa](#6-exception-tự-định-nghĩa)
- [7. AggregateException và async](#7-aggregateexception-và-async)
- [8. Thiết kế xử lý lỗi](#8-thiết-kế-xử-lý-lỗi)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. try, catch, finally

```csharp
static void Divide(string a, string b)
{
    try
    {
        Console.WriteLine(int.Parse(a) / int.Parse(b));
    }
    catch (DivideByZeroException)
    {
        Console.WriteLine("chia cho 0");
    }
    catch (FormatException ex)
    {
        Console.WriteLine($"sai định dạng ({ex.GetType().Name})");
    }
    finally
    {
        Console.WriteLine("xong");
    }
}

Divide("6", "0");
// chia cho 0
// xong
Divide("x", "1");
// sai định dạng (FormatException)
// xong
```

`finally` chạy dù có lỗi hay `return`. Không chạy được khi process bị giết, `StackOverflowException`, `Environment.FailFast`. `using` là `try/finally` viết gọn.

Thông tin trên exception: `Message`, `StackTrace`, `InnerException`, `Source`, `Data`.

## 2. Lan truyền

```mermaid
flowchart BT
    C["Repository ném SqlException"] --> B["Service: không bắt"]
    B --> A["Controller: không bắt"]
    A --> H["Exception handler toàn cục<br/>log + trả 500"]
```

Không ai bắt thì process kết thúc (với ASP.NET Core, middleware bắt ở mức request).

## 3. Ném và ném lại

```csharp
// Đoạn trích: lược using, biến và type liên quan.
try { Risky(); }
catch (IOException ex)
{
    logger.LogError(ex, "Đọc file thất bại");
    throw;                    // ✅ giữ nguyên stack trace
    // throw ex;              // ❌ stack trace bị reset tại đây
}
```

Bọc thêm ngữ cảnh, giữ lỗi gốc:

```csharp
catch (SqlException ex)
{
    throw new OrderSaveException($"Không lưu được đơn {orderId}", ex);
}
```

Ném lại ở nơi khác mà vẫn giữ stack: `ExceptionDispatchInfo.Capture(ex).Throw();`.

`throw` dùng được như biểu thức: `var x = value ?? throw new ArgumentNullException(nameof(value));`.

Guard clause có sẵn:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
ArgumentNullException.ThrowIfNull(user);
ArgumentException.ThrowIfNullOrEmpty(name);
ArgumentOutOfRangeException.ThrowIfNegative(age);
ObjectDisposedException.ThrowIf(_disposed, this);
```

## 4. Exception filter

```csharp
// Đoạn trích: lược using, biến và type liên quan.
try { await client.GetStringAsync(url); }
catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
{
    Console.WriteLine("không tìm thấy");
}
```

`when` sai thì exception tiếp tục bay, stack chưa bị unwind (thuận cho debug và crash dump).

## 5. Các exception hay gặp

| Exception | Nguyên nhân | Phòng |
|---|---|---|
| `NullReferenceException` | Truy cập member của `null` | NRT, kiểm tra |
| `ArgumentException` / `ArgumentNullException` / `ArgumentOutOfRangeException` | Tham số sai | Guard clause |
| `InvalidOperationException` | Trạng thái không cho phép (`First` trên dãy rỗng, sửa list khi duyệt) | |
| `IndexOutOfRangeException` | Vượt biên mảng | |
| `KeyNotFoundException` | Key không có | `TryGetValue` |
| `InvalidCastException` | Cast sai | `is`, `as` |
| `FormatException` | Parse sai | `TryParse` |
| `OverflowException` | Tràn trong `checked` | |
| `ObjectDisposedException` | Dùng sau khi dispose | |
| `OperationCanceledException` | Bị hủy | Thường không phải lỗi |
| `IOException`, `FileNotFoundException` | File | |
| `HttpRequestException`, `TimeoutException` | Mạng | Retry, timeout |

## 6. Exception tự định nghĩa

```csharp
try { throw new InsufficientStockException(7); }
catch (InsufficientStockException ex) { Console.WriteLine(ex.Message); }
// Sản phẩm 7 hết hàng

public class InsufficientStockException : Exception
{
    public int ProductId { get; }

    public InsufficientStockException(int productId)
        : base($"Sản phẩm {productId} hết hàng") => ProductId = productId;

    public InsufficientStockException(int productId, Exception inner)
        : base($"Sản phẩm {productId} hết hàng", inner) => ProductId = productId;
}
```

Kế thừa từ `Exception` (không phải `ApplicationException`), tên kết thúc bằng `Exception`. Chỉ tạo khi bên gọi cần phân biệt để xử lý.

## 7. AggregateException và async

`await` ném thẳng exception gốc; `.Wait()` / `.Result` bọc trong `AggregateException`.

```csharp
var t = Task.WhenAll(
    Task.FromException(new InvalidOperationException("A")),
    Task.FromException(new ArgumentException("B")));

try { await t; }
catch (Exception ex)
{
    Console.WriteLine(ex.Message);                          // A
    Console.WriteLine(t.Exception!.InnerExceptions.Count);  // 2
}
```

C# có `catch` kiểu thường cho `AggregateException`; dùng `ex.Flatten()` để gỡ lồng nhau. Exception của task không ai `await` sẽ bị nuốt âm thầm, xem [async](17-async-await.md#7-lỗi-thường-gặp).

## 8. Thiết kế xử lý lỗi

| Tình huống | Cách |
|---|---|
| Input người dùng sai | Validate, trả 400 |
| Không tìm thấy | Trả `null` / kết quả, không ném |
| Vi phạm invariant | Ném ngay |
| Hạ tầng lỗi tạm thời | Retry có backoff (Polly / `Microsoft.Extensions.Resilience`) |
| Lỗi không xử lý được | Để bay lên handler toàn cục |

- Exception **đắt** (thu thập stack trace): đừng dùng để điều khiển luồng.
- Log **một lần**, ở nơi xử lý.
- Không lộ stack trace cho client ở production. Xem [xử lý lỗi trong ASP.NET Core](22-aspnetcore-pipeline.md#6-xử-lý-lỗi-tập-trung).

## 9. Lỗi thường gặp

- ❌ `catch (Exception) { }` nuốt lỗi.
- ❌ `throw ex;`.
- ❌ Log rồi ném lại ở mọi tầng: một lỗi log năm lần.
- ❌ Bắt `Exception` chung rồi trả giá trị giả.
- ❌ Quên rằng `catch` chung cũng bắt `OperationCanceledException`.

## 10. Câu hỏi phỏng vấn

> [!question]- throw và throw ex?
> `throw;` giữ stack trace; `throw ex;` đặt lại điểm bắt đầu.

> [!question]- finally có luôn chạy không?
> Gần như luôn, trừ khi process chết đột ngột.

> [!question]- Khi nào không nên dùng exception?
> Cho luồng bình thường như validate input hay tìm không thấy.

## Tham khảo

- [Exceptions](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/exceptions/)
- [Best practices](https://learn.microsoft.com/en-us/dotnet/standard/exceptions/best-practices-for-exceptions)

---

[← LINQ](14-linq.md) · [GC, Dispose, Span →](16-memory-gc-dispose-span.md)
