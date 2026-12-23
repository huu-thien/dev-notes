---
title: Kiểu dữ liệu và bộ nhớ trong C#
status: done
---

# Kiểu dữ liệu và bộ nhớ trong C\#

> [!summary] Tóm tắt 30 giây
> - **Value type** (`int`, `bool`, `struct`, `enum`): biến **chứa luôn dữ liệu**; gán là **sao chép**.
> - **Reference type** (`class`, `string`, array, delegate): biến chứa **tham chiếu**; gán là sao chép tham chiếu, hai biến cùng trỏ một object.
> - Câu "value type nằm trên stack, reference type nằm trên heap" là **đơn giản hóa quá mức**: value type là field của class thì nằm trên heap.
> - **Boxing** đưa value type vào một object trên heap: tốn cấp phát, nên tránh trong vòng lặp nóng.
> - Tiền bạc dùng `decimal`, không dùng `double`.

## Mục lục

- [1. Hệ thống kiểu](#1-hệ-thống-kiểu)
- [2. Value type và reference type](#2-value-type-và-reference-type)
- [3. Stack và heap](#3-stack-và-heap)
- [4. Boxing và unboxing](#4-boxing-và-unboxing)
- [5. Kiểu số](#5-kiểu-số)
- [6. Math và đo đạc](#6-math-và-đo-đạc)
- [7. var, dynamic, object](#7-var-dynamic-object)
- [8. Giá trị mặc định và anonymous type](#8-giá-trị-mặc-định-và-anonymous-type)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Hệ thống kiểu

C# là ngôn ngữ **static typing**: kiểu của biến được biết lúc biên dịch. Mọi kiểu (trừ pointer) đều chuyển được về `object`.

| Value type | Reference type |
|---|---|
| Số nguyên, số thực, `decimal`, `bool`, `char` | `class`, `record` (record class) |
| `struct`, `record struct`, tuple `(int, string)` | `string`, `object` |
| `enum` | array, delegate |
| `Nullable<T>` (`int?`) | `interface` |

`int` là tên gọi của `System.Int32`; hai cách viết hoàn toàn giống nhau.

## 2. Value type và reference type

```csharp
var a = new PointStruct { X = 1 };
var b = a;            // sao chép toàn bộ dữ liệu
b.X = 99;
Console.WriteLine(a.X); // 1

var c = new PointClass { X = 1 };
var d = c;            // sao chép tham chiếu
d.X = 99;
Console.WriteLine(c.X); // 99

struct PointStruct { public int X; }
class PointClass { public int X; }
```

| | Value type | Reference type |
|---|---|---|
| Biến chứa | Dữ liệu | Tham chiếu |
| Phép gán, truyền tham số | Copy dữ liệu | Copy tham chiếu |
| `==` mặc định | `struct` không có sẵn `==` | So tham chiếu (trừ khi overload, ví dụ `string`, `record`) |
| `null` | Không, trừ `T?` | Có |
| Kế thừa | Không | Có |

> [!warning]
> Tham số kiểu reference **không** được "truyền theo tham chiếu". Mặc định C# truyền **theo giá trị** cho mọi kiểu; với reference type, giá trị được copy là tham chiếu. Xem [tham số ref, out, in](06-methods-and-parameters.md).

## 3. Stack và heap

- **Stack**: mỗi thread một stack. Mỗi lời gọi method tạo một frame chứa biến cục bộ; method kết thúc thì frame bị bỏ, không cần GC. Gọi đệ quy quá sâu gây `StackOverflowException` (không bắt được, process chết).
- **Managed heap**: vùng nhớ chung, do **GC** thu hồi.

Nơi lưu phụ thuộc **ngữ cảnh khai báo**, không chỉ phụ thuộc kiểu:

| Trường hợp | Nơi dữ liệu thường nằm |
|---|---|
| Biến cục bộ kiểu value | Stack hoặc thanh ghi |
| Field value type bên trong một object | Heap (nằm trong object đó) |
| Phần tử của `int[]` | Heap (liền nhau trong mảng) |
| Biến cục bộ bị lambda capture hoặc sống qua `await` | Heap (compiler đưa vào class sinh ra) |
| Object của reference type | Heap; biến chỉ giữ tham chiếu |

```mermaid
flowchart LR
    subgraph Stack
        s1["int x = 5"]
        s2["order (tham chiếu)"]
    end
    subgraph Heap
        o["Order object<br/>Total: decimal<br/>Customer: ref"]
        c["Customer object"]
    end
    s2 --> o
    o --> c
```

Đây là chi tiết triển khai. Điều ngôn ngữ **đảm bảo** là ngữ nghĩa copy hay tham chiếu.

## 4. Boxing và unboxing

```csharp
int n = 42;
object boxed = n;          // boxing: cấp phát object trên heap, copy 42 vào
n = 100;
Console.WriteLine(boxed);  // 42
int back = (int)boxed;     // unboxing: kiểm tra kiểu rồi copy ra

object o = 42;
// long bad = (long)o;     // InvalidCastException: phải unbox đúng kiểu
long ok = (int)o;          // unbox về int rồi mới đổi sang long
Console.WriteLine(ok);     // 42
```

Boxing xảy ra ngầm khi:

- Gán value type vào `object`, `dynamic` hoặc một **interface** (`IComparable x = 5;`).
- Dùng collection không generic (`ArrayList`, `Hashtable`).
- Truyền vào `params object[]`.

✅ Dùng generic (`List<int>`) để không boxing.

## 5. Kiểu số

| Kiểu | Bit | Phạm vi / độ chính xác | Hậu tố |
|---|---|---|---|
| `sbyte` / `byte` | 8 | -128..127 / 0..255 | |
| `short` / `ushort` | 16 | ±32 767 / 0..65 535 | |
| `int` / `uint` | 32 | ±2,1 tỉ / 0..4,2 tỉ | `U` |
| `long` / `ulong` | 64 | ±9,2×10¹⁸ | `L`, `UL` |
| `Int128` / `UInt128` | 128 | | |
| `float` | 32 | 6–9 chữ số | `F` |
| `double` | 64 | 15–17 chữ số (mặc định) | `D` |
| `decimal` | 128 | 28–29 chữ số, cơ số 10 | `M` |

```csharp
int hex = 0xFF;          // 255
int bin = 0b1010;        // 10
int big = 1_000_000;     // dấu _ chỉ để dễ đọc

Console.WriteLine(0.1 + 0.2);    // 0.30000000000000004
Console.WriteLine(0.1m + 0.2m);  // 0.3
Console.WriteLine(7 / 2);        // 3  (chia nguyên)
Console.WriteLine(7 / 2.0);      // 3.5
Console.WriteLine(-7 % 3);       // -1
```

Tràn số mặc định **không báo lỗi**:

```csharp
int max = int.MaxValue;
Console.WriteLine(unchecked(max + 1)); // -2147483648
try { _ = checked(max + 1); }
catch (OverflowException) { Console.WriteLine("overflow"); } // overflow
```

Chuyển kiểu: **implicit** khi không mất dữ liệu (`int` → `long`), **explicit** `(int)x` khi có thể mất. `(int)3.9` cắt phần thập phân thành `3`, còn `Convert.ToInt32(3.9)` làm tròn thành `4`.

```csharp
if (int.TryParse("12a", out var value)) Console.WriteLine(value);
else Console.WriteLine("không phải số"); // không phải số
```

`Parse` và `ToString` phụ thuộc **culture** của máy (dấu `.` hay `,`). Khi đọc ghi dữ liệu máy-với-máy, truyền `CultureInfo.InvariantCulture`.

## 6. Math và đo đạc

`Math` có `Max`, `Min`, `Abs`, `Sign`, `Clamp`, `Sqrt`, `Pow`, `Log`, `Sin/Cos/Tan`, `Round`, `Ceiling`, `Floor`, `Truncate`. Số phức có `System.Numerics.Complex`.

`Math.Round` và `Convert.ToInt32` mặc định làm tròn **banker's rounding** (`MidpointRounding.ToEven`): đúng giữa hai số thì chọn số chẵn.

```csharp
Console.WriteLine(Math.Round(2.5));                                  // 2
Console.WriteLine(Math.Round(3.5));                                  // 4
Console.WriteLine(Convert.ToInt32(9.5));                             // 10
Console.WriteLine(Convert.ToInt32(10.5));                            // 10
Console.WriteLine(Math.Round(2.5, MidpointRounding.AwayFromZero));   // 3
Console.WriteLine(Math.Floor(-2.5));                                 // -3
Console.WriteLine(Math.Ceiling(-2.5));                               // -2
Console.WriteLine(Math.Truncate(-2.5));                              // -2
```

Đo thời gian và bộ nhớ:

```csharp
using System.Diagnostics;

var sw = Stopwatch.StartNew();
// ... công việc cần đo
sw.Stop();
Console.WriteLine(sw.Elapsed);       // phụ thuộc máy
sw.Restart();

var process = Process.GetCurrentProcess();
Console.WriteLine(process.WorkingSet64);         // byte RAM vật lý đang dùng
Console.WriteLine(process.VirtualMemorySize64);  // byte bộ nhớ ảo
```

So sánh hiệu năng nghiêm túc thì dùng **BenchmarkDotNet** (chạy ở Release, có warm-up và thống kê), đừng tự đo bằng `Stopwatch` một lần.

## 7. var, dynamic, object

| | `var` | `dynamic` | `object` |
|---|---|---|---|
| Kiểu được xác định | Lúc **biên dịch** | Lúc **chạy** | `object` |
| Phải khởi tạo | Có | Không | Không |
| Dùng làm tham số, kiểu trả về | Không | Có | Có |
| Gọi member sai tên | Lỗi biên dịch | Lỗi lúc chạy (`RuntimeBinderException`) | Phải cast trước |

```csharp
var count = 10;          // chính là int
// count = "abc";        // lỗi biên dịch

dynamic d = 10;
Console.WriteLine(d + 1);    // 11
d = "abc";
Console.WriteLine(d.Length); // 3
```

`dynamic` chỉ nên dùng khi làm việc với COM, JSON không có schema hay ngôn ngữ động.

`const` và `readonly` xem [class và property](07-classes-and-properties.md#5-const-readonly-static).

## 8. Giá trị mặc định và anonymous type

| Kiểu | `default` |
|---|---|
| Số | `0` |
| `bool` | `false` |
| `char` | `'\0'` |
| Reference type, `T?` | `null` |
| `struct` | Mọi field ở giá trị default |
| `enum` | Giá trị `0` (kể cả khi không có tên nào bằng 0) |

```csharp
int x = default;
Console.WriteLine(x);                    // 0
Console.WriteLine(default(bool));        // False
```

Field của class tự nhận default; **biến cục bộ phải gán trước khi đọc**.

**Anonymous type**: object chỉ đọc, compiler sinh class, so sánh theo giá trị bằng `Equals`. Hay dùng khi projection trong LINQ.

```csharp
var p = new { Name = "An", Age = 20 };
var q = new { Name = "An", Age = 20 };
Console.WriteLine(p.Equals(q)); // True
Console.WriteLine(p == q);      // False
// p.Age = 21;                  // lỗi: property chỉ đọc
var older = p with { Age = 21 };
Console.WriteLine(older);       // { Name = An, Age = 21 }
```

## 9. Lỗi thường gặp

- ❌ `double` cho tiền. ✅ `decimal`.
- ❌ So sánh `float` bằng `==`. ✅ `Math.Abs(a - b) < epsilon`.
- ❌ Sửa một bản copy của struct rồi mong bản gốc đổi. ✅ Ghi lại, hoặc dùng class.
- ❌ Mutable struct lưu trong `List<T>`: `list[0].X = 5;` không biên dịch được. ✅ Dùng `readonly struct` và thay cả phần tử.
- ❌ Tin rằng cộng số nguyên tràn sẽ ném exception. ✅ Dùng `checked`.

## 10. Câu hỏi phỏng vấn

> [!question]- Value type có luôn nằm trên stack không?
> Không. Nó nằm ở nơi chứa nó: trong object trên heap, trong mảng trên heap, hoặc trong closure/state machine.

> [!question]- Boxing là gì, tại sao đáng quan tâm?
> Đóng value type vào object trên heap. Tốn cấp phát, copy và tạo áp lực cho GC.

> [!question]- string là value type hay reference type?
> Reference type, nhưng immutable và overload `==` để so sánh nội dung nên hành xử giống giá trị.

> [!question]- var có làm code chậm hơn không?
> Không. IL giống hệt khi viết kiểu tường minh.

## Tham khảo

- [Value types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/value-types)
- [Reference types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/reference-types)
- [Boxing and unboxing](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/types/boxing-and-unboxing)
- [Floating-point types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/floating-point-numeric-types)

---

[← .NET và CLI](01-dotnet-platform-cli.md) · [Null safety →](03-null-safety.md)
