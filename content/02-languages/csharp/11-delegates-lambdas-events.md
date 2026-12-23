---
title: Delegate, lambda và event
status: done
---

# Delegate, lambda và event

> [!summary] Tóm tắt 30 giây
> - **Delegate** là kiểu tham chiếu đến method, cho phép truyền hành vi như dữ liệu.
> - Có sẵn `Func<>` (có trả về), `Action<>` (không trả về), `Predicate<T>`.
> - Delegate **multicast**: một biến giữ nhiều method, gọi theo thứ tự đăng ký.
> - **Event** là delegate được đóng gói: bên ngoài chỉ `+=` / `-=`.
> - Lambda **capture biến**, không capture giá trị. Event không hủy đăng ký gây **memory leak**.

## Mục lục

- [1. Delegate](#1-delegate)
- [2. Multicast](#2-multicast)
- [3. Lambda, Func, Action, Predicate](#3-lambda-func-action-predicate)
- [4. Closure](#4-closure)
- [5. Event](#5-event)
- [6. Delegate và event khác nhau](#6-delegate-và-event-khác-nhau)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Delegate

```csharp
ShowLog log = Logger.Info;     // method group
log("start");                  // Info: start
log = Logger.Warning;
log.Invoke("disk");            // Warning: disk

ShowLog? none = null;
none?.Invoke("x");             // không làm gì, không lỗi

public delegate void ShowLog(string message);

static class Logger
{
    public static void Info(string s) => Console.WriteLine($"Info: {s}");
    public static void Warning(string s) => Console.WriteLine($"Warning: {s}");
}
```

Callback: truyền delegate vào method.

```csharp
static void Sum(int a, int b, Action<string> report) => report($"Tổng: {a + b}");

Sum(5, 6, Logger.Info);        // Info: Tổng: 11
```

## 2. Multicast

```csharp
ShowLog? chain = null;
chain += Logger.Info;
chain += Logger.Warning;
chain += Logger.Info;
chain?.Invoke("a");
// Info: a
// Warning: a
// Info: a

chain -= Logger.Info;          // bỏ lần đăng ký CUỐI CÙNG của Info
chain?.Invoke("b");
// Info: b
// Warning: b
```

- Delegate **immutable**: `+=` tạo delegate mới.
- Nếu delegate có giá trị trả về, chỉ nhận được kết quả của method **cuối**.
- Một handler ném exception thì các handler sau **không chạy**. Muốn chạy hết: duyệt `GetInvocationList()` và `try/catch` từng cái.

## 3. Lambda, Func, Action, Predicate

```csharp
Func<int, int, int> add = (a, b) => a + b;     // tham số cuối trong <> là kiểu trả về
Action<string> print = s => Console.WriteLine(s);
Predicate<int> isEven = n => n % 2 == 0;

Console.WriteLine(add(2, 3));    // 5
print("hi");                     // hi
Console.WriteLine(isEven(4));    // True
```

| Kiểu | Tham số | Trả về |
|---|---|---|
| `Action`, `Action<T1..T16>` | 0–16 | `void` |
| `Func<TResult>`, `Func<T1..T16, TResult>` | 0–16 | Có |
| `Predicate<T>` | 1 | `bool` |
| `Comparison<T>` | 2 | `int` |

Lambda hiện đại:

```csharp
var parse = (string s) => int.Parse(s);           // kiểu tự nhiên: Func<string,int> (C# 10)
var choose = object (bool b) => b ? 1 : "one";    // ghi rõ kiểu trả về
var inc = (int x, int by = 1) => x + by;          // default (C# 12)
Console.WriteLine(inc(5));                        // 6
Func<int, int, int> first = (x, _) => x;          // discard
var square = static (int x) => x * x;             // static: cấm capture
```

C# 14 cho thêm modifier mà không cần ghi kiểu: `(text, out result) => int.TryParse(text, out result)`.

## 4. Closure

Lambda dùng biến bên ngoài thì biến đó được **đưa lên heap** và sống cùng delegate.

```csharp
var counter = 0;
Action inc = () => counter++;
inc(); inc();
Console.WriteLine(counter);   // 2

var factor = 2;
Func<int, int> times = x => x * factor;
factor = 10;
Console.WriteLine(times(3));  // 30  (lấy giá trị hiện tại của biến)
```

Bẫy kinh điển với `for`:

```csharp
var fs = new List<Func<int>>();
for (var i = 0; i < 3; i++) fs.Add(() => i);
Console.WriteLine(string.Join(",", fs.Select(f => f())));   // 3,3,3

var gs = new List<Func<int>>();
for (var i = 0; i < 3; i++) { var copy = i; gs.Add(() => copy); }
Console.WriteLine(string.Join(",", gs.Select(f => f())));   // 0,1,2
```

`foreach` tạo biến mới mỗi vòng (từ C# 5) nên không bị.

> [!warning]
> Capture một `IDisposable` rồi gọi lambda sau khi `using` kết thúc sẽ dùng object đã dispose.

## 5. Event

Mô hình **publisher / subscriber** theo chuẩn .NET:

```csharp
var stock = new Stock();

void Report(object? sender, PriceChangedEventArgs e)
    => Console.WriteLine($"{e.OldPrice} -> {e.NewPrice}");

stock.PriceChanged += Report;
stock.Price = 10;            // 0 -> 10
stock.PriceChanged -= Report;
stock.Price = 20;            // không in gì

public class PriceChangedEventArgs(decimal oldPrice, decimal newPrice) : EventArgs
{
    public decimal OldPrice { get; } = oldPrice;
    public decimal NewPrice { get; } = newPrice;
}

public class Stock
{
    private decimal _price;
    public event EventHandler<PriceChangedEventArgs>? PriceChanged;

    public decimal Price
    {
        get => _price;
        set
        {
            if (value == _price) return;
            var old = _price;
            _price = value;
            OnPriceChanged(new(old, value));
        }
    }

    protected virtual void OnPriceChanged(PriceChangedEventArgs e) => PriceChanged?.Invoke(this, e);
}
```

Kiểu chuẩn: `EventHandler` (`object? sender, EventArgs e`) và `EventHandler<TEventArgs>`. Handler phải đúng chữ ký của event.

**Add/remove tùy chỉnh**:

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
private EventHandler? _changed;
public event EventHandler Changed
{
    add { _changed += value; }
    remove { _changed -= value; }
}
```

**Memory leak**: publisher giữ tham chiếu đến subscriber. Publisher sống lâu (static, singleton) thì subscriber không bao giờ được GC. Hãy `-=` trong `Dispose`. Lambda viết tại chỗ không `-=` được, hãy giữ vào biến.

## 6. Delegate và event khác nhau

| Từ bên ngoài class | Delegate field public | Event |
|---|---|---|
| `+=`, `-=` | Được | Được |
| Gán đè `=` | Được (xóa hết người khác) | Không |
| Gọi `Invoke` | Được | Không |

Event = delegate + đóng gói.

## 7. Lỗi thường gặp

- ❌ Gọi event không kiểm tra null. ✅ `?.Invoke`.
- ❌ `async void` handler không `try/catch`: exception làm sập process. ✅ Bắt trong handler.
- ❌ Không hủy đăng ký.
- ❌ Capture biến vòng `for`.

## 8. Câu hỏi phỏng vấn

> [!question]- Delegate là gì?
> Object tham chiếu đến một hay nhiều method cùng chữ ký, kèm target instance.

> [!question]- Func và Action?
> `Func` có giá trị trả về (type cuối), `Action` trả `void`.

> [!question]- Tại sao cần event khi đã có delegate?
> Ngăn bên ngoài gán đè hoặc tự phát sự kiện.

> [!question]- Closure gây cấp phát thế nào?
> Compiler sinh class chứa biến bị capture và cấp phát object delegate. Lambda `static` hoặc không capture thì delegate được cache.

## Tham khảo

- [Delegates](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/delegates/)
- [Events](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/events/)
- [Lambda expressions](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/lambda-expressions)
- [Event pattern](https://learn.microsoft.com/en-us/dotnet/csharp/event-pattern)

---

[← Generics](10-generics.md) · [Extension members →](12-extension-members.md)
