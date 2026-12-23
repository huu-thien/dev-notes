---
title: Control flow, mảng và pattern matching
status: done
---

# Control flow, mảng và pattern matching

> [!summary] Tóm tắt 30 giây
> - `&&`, `||` **short-circuit**; `&`, `|` luôn đánh giá cả hai vế.
> - `foreach` chỉ cần type có `GetEnumerator()` đúng mẫu, không bắt buộc `IEnumerable`.
> - **Switch expression** trả về giá trị; **pattern** kiểm tra được kiểu, giá trị, property, thứ tự phần tử.
> - `^1` là phần tử cuối; `1..3` lấy từ 1 đến trước 3.
> - C# 15 có `break` / `continue` theo nhãn.

## Mục lục

- [1. Điều kiện](#1-điều-kiện)
- [2. Vòng lặp](#2-vòng-lặp)
- [3. foreach hoạt động thế nào](#3-foreach-hoạt-động-thế-nào)
- [4. Mảng](#4-mảng)
- [5. Index và Range](#5-index-và-range)
- [6. switch statement và switch expression](#6-switch-statement-và-switch-expression)
- [7. Các loại pattern](#7-các-loại-pattern)
- [8. Union và closed class trong C# 15](#8-union-và-closed-class-trong-c-15)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Điều kiện

```csharp
var n = 7;
if (n > 10) Console.WriteLine("lớn");
else if (n > 5) Console.WriteLine("vừa");   // vừa
else Console.WriteLine("nhỏ");

var parity = n % 2 == 0 ? "chẵn" : "lẻ";
Console.WriteLine(parity);                  // lẻ

string? s = null;
if (s != null && s.Length > 0) { }          // && không đánh giá vế phải khi s null
```

Điều kiện phải là `bool`; không có "truthy/falsy" như JavaScript.

## 2. Vòng lặp

```csharp
for (var i = 0; i < 3; i++) Console.Write(i);   // 012
Console.WriteLine();

var j = 0;
while (j < 3) Console.Write(j++);               // 012
Console.WriteLine();

var k = 10;
do Console.Write(k); while (++k < 3);           // 10  (chạy ít nhất một lần)
Console.WriteLine();

foreach (var x in new[] { 1, 2, 3, 4, 5 })
{
    if (x == 2) continue;
    if (x == 4) break;
    Console.Write(x);                           // 13
}
```

**Thoát vòng lặp lồng nhau** bằng nhãn (C# 15, .NET 11):

```csharp
outer: for (var row = 0; row < 3; row++)
{
    for (var col = 0; col < 3; col++)
    {
        if (col == 2) continue outer;
        if (row == 2) break outer;
    }
}
```

Trước C# 15: tách ra method rồi `return`, dùng cờ, hoặc `goto`.

## 3. foreach hoạt động thế nào

`foreach` tương đương:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
var e = list.GetEnumerator();
try
{
    while (e.MoveNext())
    {
        var item = e.Current;
        // thân vòng lặp
    }
}
finally { (e as IDisposable)?.Dispose(); }
```

Compiler chỉ cần **mẫu**: method `GetEnumerator()` trả về thứ có `MoveNext()` và `Current`.

```csharp
foreach (var i in new Countdown()) Console.Write(i); // 321

class Countdown
{
    public Enumerator GetEnumerator() => new();
    public struct Enumerator
    {
        private int _step;
        public int Current => 4 - _step;
        public bool MoveNext() => ++_step <= 3;
    }
}
```

Biến lặp là chỉ đọc. Sửa collection (thêm, xóa) trong khi `foreach` ném `InvalidOperationException`.

## 4. Mảng

Mảng có kích thước cố định, là reference type, index từ 0, kiểm tra biên lúc chạy.

```csharp
int[] a = [5, 1, 4];               // collection expression (C# 12)
var b = new int[3];                // {0, 0, 0}
Console.WriteLine(a.Length);       // 3
Console.WriteLine(a.Rank);         // 1

Array.Sort(a);
Console.WriteLine(string.Join(",", a));                     // 1,4,5
Console.WriteLine(Array.BinarySearch(a, 4));                // 1  (mảng phải đã sắp xếp)
Console.WriteLine(Array.IndexOf(a, 5));                     // 2
Console.WriteLine(Array.Find(a, x => x > 1));               // 4
Console.WriteLine(Array.FindIndex(a, x => x > 1));          // 1
Console.WriteLine(Array.FindAll(a, x => x > 1).Length);     // 2
Console.WriteLine(Array.Exists(a, x => x == 9));            // False
Console.WriteLine($"{a.Min()} {a.Max()} {a.Sum()}");        // 1 5 10

var copy = (int[])a.Clone();       // shallow copy
a.CopyTo(b, 0);
Array.Fill(b, 7);                  // {7, 7, 7}
Array.Clear(b);                    // {0, 0, 0}
Array.ForEach(copy, x => Console.Write(x)); // 145
```

**Đa chiều** và **jagged** khác nhau:

```csharp
int[,] grid = { { 1, 2 }, { 3, 4 }, { 5, 6 } };   // khối chữ nhật
Console.WriteLine(grid[2, 1]);                    // 6
Console.WriteLine(grid.Length);                   // 6
Console.WriteLine(grid.GetLength(0));             // 3

int[][] jagged = [[1], [2, 3]];                   // mảng của các mảng
Console.WriteLine(jagged[1].Length);              // 2
```

## 5. Index và Range

```csharp
int[] nums = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
Console.WriteLine(nums[^1]);                              // 9
Console.WriteLine(string.Join(",", nums[3..7]));          // 3,4,5,6
Console.WriteLine(string.Join(",", nums[..2]));           // 0,1
Console.WriteLine(string.Join(",", nums[^3..]));          // 7,8,9

Index last = ^1;
Range middle = 2..^2;
Console.WriteLine(nums[last]);                            // 9
Console.WriteLine(nums[middle].Length);                   // 6
```

`Range.StartAt(3)` và `Range.EndAt(3)` tương đương `3..` và `..3`. Cắt mảng bằng range **tạo mảng mới**; muốn không copy thì `nums.AsSpan()[3..7]`.

## 6. switch statement và switch expression

```csharp
// Đoạn trích: lược using, biến và type liên quan.
switch (command)
{
    case "start":
        Start();
        break;
    case "restart":
        Stop();
        goto case "start";       // C# không cho rơi xuống case sau một cách ngầm
    case "stop":
    case "quit":                 // nhãn rỗng được gộp
        Stop();
        break;
    default:
        Help();
        break;
}
```

```csharp
static string Grade(int score) => score switch
{
    < 0 or > 100 => throw new ArgumentOutOfRangeException(nameof(score)),
    >= 90 => "A",
    >= 70 => "B",
    >= 50 => "C",
    _ => "F"
};
Console.WriteLine(Grade(75)); // B
```

Các nhánh xét **từ trên xuống**. Thiếu trường hợp thì compiler cảnh báo, lúc chạy ném `SwitchExpressionException`.

## 7. Các loại pattern

| Pattern | Ví dụ |
|---|---|
| Constant | `x is 5`, `x is null` |
| Type / declaration | `o is int i` |
| Relational | `x is > 0` |
| Logical | `x is > 0 and < 10`, `x is not null`, `c is 'a' or 'e'` |
| Property | `p is { Age: >= 18, Address.City: "Hanoi" }` |
| Positional | `point is (0, 0)` |
| Tuple | `(a, b) switch { (true, false) => ... }` |
| List | `arr is [1, .., 9]` |
| var / discard | `var x`, `_` |

```csharp
object o = 15;
if (o is int i && i > 10) Console.WriteLine(i + 1);   // 16

static string Describe(object? o) => o switch
{
    null => "null",
    int n when n % 2 == 0 => "số chẵn",
    int => "số lẻ",
    string { Length: 0 } => "chuỗi rỗng",
    string s => $"chuỗi {s.Length} ký tự",
    _ => "khác"
};
Console.WriteLine(Describe(3));     // số lẻ
Console.WriteLine(Describe("abc")); // chuỗi 3 ký tự

static string Shape(int[] a) => a switch
{
    [] => "rỗng",
    [var only] => $"một: {only}",
    [var first, .., var last] => $"{first}..{last}"
};
Console.WriteLine(Shape([1, 2, 3])); // 1..3

var r = (X: 0, Y: 5) switch
{
    (0, 0) => "gốc",
    (0, _) => "trục tung",
    (_, 0) => "trục hoành",
    _ => "khác"
};
Console.WriteLine(r); // trục tung
```

## 8. Union và closed class trong C# 15

Trước C# 15, compiler không biết có bao nhiêu lớp con nên switch theo kiểu luôn cần `_`. C# 15 thêm hai cách khai báo **tập đóng**.

**Union**: một giá trị là một trong vài kiểu không liên quan nhau.

```csharp
Pet pet = new Dog("Rex");          // chuyển đổi ngầm từ case type
var name = pet switch
{
    Dog d => d.Name,
    Cat c => c.Name,               // đủ case, không cần _
};
Console.WriteLine(name);           // Rex

public record class Cat(string Name);
public record class Dog(string Name);
public union Pet(Cat, Dog);
```

**Closed hierarchy**: class `closed` chỉ được kế thừa trong cùng assembly.

```csharp
static string Describe(GateState state) => state switch
{
    Closed => "closed",
    Open(var percent) => $"{percent}% open",
};

public closed record class GateState;
public record class Closed : GateState;
public record class Open(float Percent) : GateState;
```

> [!note]
> `union` được biên dịch thành struct giữ giá trị trong một `object?`, nên case là value type sẽ bị boxing. Giá trị `default` của union không chứa gì, hãy xử lý nhánh `null` nếu nó có thể xảy ra.

## 9. Lỗi thường gặp

- ❌ Đặt nhánh tổng quát trước nhánh cụ thể (compiler báo "subsumed").
- ❌ Thêm `_ => ...` vào switch trên union hay closed class: mất cảnh báo khi thêm case mới.
- ❌ `for (var i = 0; i <= a.Length; i++)` → `IndexOutOfRangeException`. ✅ `<`.
- ❌ Nhầm `3..7` là gồm cả 7. ✅ Đầu cuối là **không** bao gồm.
- ❌ Xóa phần tử trong `foreach`. ✅ `list.RemoveAll(...)` hoặc lặp ngược bằng `for`.

## 10. Câu hỏi phỏng vấn

> [!question]- switch expression khác switch statement thế nào?
> Expression trả về giá trị, mỗi nhánh là `pattern => kết quả`, không có `break`, cảnh báo khi không đầy đủ.

> [!question]- Để foreach được một type cần gì?
> Method `GetEnumerator()` (kể cả extension) trả về type có `Current` và `MoveNext()`.

> [!question]- is và as khác nhau thế nào?
> `is` kiểm tra và có thể khai báo biến; `as` trả `null` khi cast thất bại, chỉ dùng với reference hoặc nullable type; cast `(T)x` ném exception.

## Tham khảo

- [Pattern matching](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/patterns)
- [switch expression](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/switch-expression)
- [Jump statements](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/jump-statements)
- [Union types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/union)

---

[← String](04-strings-and-text.md) · [Method và tham số →](06-methods-and-parameters.md)
