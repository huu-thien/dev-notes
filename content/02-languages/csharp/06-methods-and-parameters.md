---
title: Method và tham số
status: done
---

# Method và tham số

> [!summary] Tóm tắt 30 giây
> - Mặc định mọi tham số truyền **theo giá trị**. Với reference type, giá trị được copy là **tham chiếu**.
> - `ref`: đọc và ghi biến của người gọi. `out`: method bắt buộc gán. `in`: truyền tham chiếu, chỉ đọc.
> - `params` nhận số tham số tùy ý (C# 13 cho cả `Span<T>`, `List<T>`...).
> - **Overload** là cùng tên khác tham số (chọn lúc biên dịch). Khác với **override** (chọn lúc chạy).

## Mục lục

- [1. Khai báo method](#1-khai-báo-method)
- [2. Truyền theo giá trị](#2-truyền-theo-giá-trị)
- [3. ref, out, in](#3-ref-out-in)
- [4. Optional, named và params](#4-optional-named-và-params)
- [5. Overloading](#5-overloading)
- [6. Local function và đệ quy](#6-local-function-và-đệ-quy)
- [7. ref return và ref local](#7-ref-return-và-ref-local)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Khai báo method

```csharp
class Calculator
{
    public int Add(int a, int b)
    {
        return a + b;
    }

    public int Square(int x) => x * x;   // expression-bodied

    void Log() { }                       // không ghi modifier → private
}
```

Member của class mặc định là `private`; type ở cấp namespace mặc định là `internal`.

## 2. Truyền theo giá trị

```csharp
var list = new List<int> { 1 };
Mutate(list);
Console.WriteLine(list.Count);  // 2  (sửa object chung)
Reassign(list);
Console.WriteLine(list.Count);  // 2  (gán lại chỉ đổi bản copy tham chiếu)

static void Mutate(List<int> l) => l.Add(2);
static void Reassign(List<int> l) => l = new List<int>();
```

## 3. ref, out, in

| | Người gọi phải gán trước | Method phải gán | Method được ghi |
|---|---|---|---|
| (không) | Có | Không | Chỉ bản copy |
| `ref` | Có | Không | Có |
| `out` | Không | **Có** | Có |
| `in` | Có | Không | Không |
| `ref readonly` | Có | Không | Không (người gọi nên truyền biến) |

```csharp
var x = 1;
Increase(ref x);
Console.WriteLine(x);                 // 2

if (TryDivide(7, 2, out var q, out var r))
    Console.WriteLine($"{q} dư {r}"); // 3 dư 1

static void Increase(ref int n) => n++;

static bool TryDivide(int a, int b, out int quotient, out int remainder)
{
    if (b == 0) { quotient = remainder = 0; return false; }
    quotient = a / b;
    remainder = a % b;
    return true;
}
```

`out _` bỏ qua giá trị không cần. `in` dùng để tránh copy struct lớn; nên kết hợp `readonly struct`, nếu không compiler phải tạo **defensive copy** khi gọi method của struct.

Method `async` không được có `ref`, `out`, `in`. Muốn trả nhiều giá trị thì dùng [tuple](09-struct-record-enum-tuple.md#4-tuple).

## 4. Optional, named và params

```csharp
Console.WriteLine(Greet("An"));                       // Hello, An!
Console.WriteLine(Greet("An", punctuation: "?"));     // Hello, An?
Console.WriteLine(Greet(greeting: "Hi", name: "Bo")); // Hi, Bo!

static string Greet(string name, string greeting = "Hello", string punctuation = "!")
    => $"{greeting}, {name}{punctuation}";
```

- Tham số optional phải đứng **sau** tham số bắt buộc, giá trị mặc định phải là hằng.
- Giá trị mặc định được **nhúng vào nơi gọi** lúc biên dịch: đổi default trong thư viện mà không build lại phía gọi thì vẫn dùng giá trị cũ.

```csharp
Console.WriteLine(Sum(1, 2, 3));   // 6
Console.WriteLine(Sum());          // 0

static int Sum(params int[] numbers) => numbers.Sum();
```

C# 13 cho phép `params ReadOnlySpan<T>` (không cấp phát mảng) và các collection khác:

```csharp
static int Total(params ReadOnlySpan<int> values)
{
    var t = 0;
    foreach (var v in values) t += v;
    return t;
}
```

## 5. Overloading

Cùng tên, khác **số lượng, kiểu hoặc modifier** của tham số. Kiểu trả về **không** tính.

```csharp
var p = new Printer();
p.Print(1);      // int
p.Print(1.5);    // double
p.Print("a");    // object

object boxed = 1;
p.Print(boxed);  // object  (chọn theo kiểu lúc biên dịch)

class Printer
{
    public void Print(int x) => Console.WriteLine("int");
    public void Print(double x) => Console.WriteLine("double");
    public void Print(object x) => Console.WriteLine("object");
}
```

Khi nhiều overload cùng hợp lệ, có thể dùng `[OverloadResolutionPriority]` (C# 13) để thư viện ưu tiên overload mới.

## 6. Local function và đệ quy

```csharp
Console.WriteLine(Factorial(5));  // 120

static int Factorial(int n)
{
    if (n < 0) throw new ArgumentOutOfRangeException(nameof(n));
    return Loop(n);

    static int Loop(int k) => k <= 1 ? 1 : k * Loop(k - 1);
}
```

`static` local function không capture biến bên ngoài, tránh cấp phát ngoài ý muốn. C# không đảm bảo tail call; đệ quy sâu nên chuyển thành vòng lặp.

Local function hữu ích để validate ngay trong method iterator hoặc async:

```csharp
IEnumerable<int> Take(int n)
{
    if (n < 0) throw new ArgumentOutOfRangeException(nameof(n)); // ném ngay khi gọi
    return Iterate();

    IEnumerable<int> Iterate()
    {
        for (var i = 0; i < n; i++) yield return i;
    }
}
```

## 7. ref return và ref local

```csharp
int[] data = [1, 2, 3];
ref int first = ref FirstEven(data);
first = 20;
Console.WriteLine(data[1]);  // 20

static ref int FirstEven(int[] a)
{
    for (var i = 0; i < a.Length; i++)
        if (a[i] % 2 == 0) return ref a[i];
    throw new InvalidOperationException();
}
```

Không thể trả `ref` đến biến cục bộ của method (nó đã hết sống). Đây là công cụ tối ưu, code nghiệp vụ hiếm khi cần.

## 8. Lỗi thường gặp

- ❌ Thêm `ref` cho object chỉ để sửa property. ✅ Không cần.
- ❌ Gọi `Do(true, false, 3)` khó đọc. ✅ Named argument hoặc object options.
- ❌ Method quá nhiều tham số. ✅ Gom thành record.
- ❌ Gọi overload virtual và overload khác kiểu rồi ngạc nhiên. ✅ Nhớ overload chọn lúc biên dịch.

## 9. Câu hỏi phỏng vấn

> [!question]- ref và out khác nhau?
> `ref` yêu cầu biến đã gán trước khi truyền; `out` không yêu cầu nhưng method phải gán trước khi return.

> [!question]- Truyền một class vào method rồi gán = new, người gọi có thấy không?
> Không, trừ khi dùng `ref`.

> [!question]- Overload và override?
> Overload: nhiều method cùng tên khác chữ ký, phân giải lúc biên dịch. Override: lớp con thay cài đặt method `virtual`/`abstract`, phân giải lúc chạy.

## Tham khảo

- [Methods](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/methods)
- [Method parameters](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters)
- [params](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters#params-modifier)
- [Local functions](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/local-functions)

---

[← Control flow](05-control-flow-pattern-matching.md) · [Class và property →](07-classes-and-properties.md)
