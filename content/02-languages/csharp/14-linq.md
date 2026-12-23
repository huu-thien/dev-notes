---
title: LINQ
status: done
---

# LINQ

> [!summary] Tóm tắt 30 giây
> - LINQ truy vấn dữ liệu bằng một bộ toán tử chung: object trong bộ nhớ, database, XML.
> - Đa số toán tử **deferred**: chỉ chạy khi được duyệt, và chạy **lại** mỗi lần duyệt.
> - `ToList`, `Count`, `First`, `Sum`... **thực thi ngay**.
> - `IEnumerable<T>` chạy delegate trong bộ nhớ; `IQueryable<T>` nhận **expression tree** và dịch sang SQL.

## Mục lục

- [1. Dữ liệu mẫu](#1-dữ-liệu-mẫu)
- [2. Method syntax và query syntax](#2-method-syntax-và-query-syntax)
- [3. Lọc, chiếu, làm phẳng](#3-lọc-chiếu-làm-phẳng)
- [4. Sắp xếp, phân trang, tập hợp](#4-sắp-xếp-phân-trang-tập-hợp)
- [5. Lấy phần tử và kiểm tra](#5-lấy-phần-tử-và-kiểm-tra)
- [6. Gom nhóm và tổng hợp](#6-gom-nhóm-và-tổng-hợp)
- [7. Join](#7-join)
- [8. Deferred execution](#8-deferred-execution)
- [9. IEnumerable và IQueryable](#9-ienumerable-và-iqueryable)
- [10. PLINQ và async](#10-plinq-và-async)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Dữ liệu mẫu

```csharp
List<Brand> brands =
[
    new(1, "Alpha"),
    new(2, "Beta"),
    new(3, "Gamma"),          // chưa có sản phẩm
];

List<Product> products =
[
    new(1, "Bàn trà",   400, ["Xám", "Xanh"], 2),
    new(2, "Tranh treo", 400, ["Vàng", "Xanh"], 1),
    new(3, "Đèn trùm",  500, ["Trắng"], 9),        // BrandId không tồn tại
    new(4, "Bàn học",   200, ["Trắng", "Xanh"], 1),
    new(5, "Túi da",    300, ["Vàng"], 2),
    new(6, "Giường ngủ", 500, ["Trắng"], 2),
];

record Brand(int Id, string Name);
record Product(int Id, string Name, decimal Price, string[] Colors, int BrandId);
```

Các ví dụ dưới dùng `Names(...)` để in gọn:

```csharp
static string Names(IEnumerable<Product> ps) => string.Join(", ", ps.Select(p => p.Name));
```

## 2. Method syntax và query syntax

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var method = products
    .Where(p => p.Price <= 300)
    .OrderByDescending(p => p.Price)
    .Select(p => p.Name);

var query =
    from p in products
    where p.Price <= 300
    orderby p.Price descending
    select p.Name;

Console.WriteLine(string.Join(", ", method));  // Túi da, Bàn học
Console.WriteLine(string.Join(", ", query));   // Túi da, Bàn học
```

Hai cách biên dịch ra cùng lời gọi. Query syntax dễ đọc khi có nhiều `join`, `let`; method syntax đầy đủ toán tử hơn.

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var vat =
    from p in products
    let total = p.Price * 1.1m          // biến trung gian
    where total > 500
    select new { p.Name, Total = total };
Console.WriteLine(vat.Count());         // 2
```

## 3. Lọc, chiếu, làm phẳng

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
Console.WriteLine(Names(products.Where(p => p.Price == 400)));
// Bàn trà, Tranh treo

var dto = products.Select(p => new { p.Id, p.Name });
var indexed = products.Select((p, i) => $"{i}:{p.Name}");

var colors = products.SelectMany(p => p.Colors).Distinct();
Console.WriteLine(string.Join(", ", colors));
// Xám, Xanh, Vàng, Trắng

var yellowCheap =
    from p in products
    from c in p.Colors                  // from lồng = SelectMany
    where p.Price < 500 && c == "Vàng"
    select p;
Console.WriteLine(Names(yellowCheap));  // Tranh treo, Túi da

Console.WriteLine(new object[] { 1, "a", 2 }.OfType<int>().Sum());  // 3
```

## 4. Sắp xếp, phân trang, tập hợp

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
Console.WriteLine(Names(products.OrderBy(p => p.Price).ThenBy(p => p.Name, StringComparer.Ordinal)));
// Bàn học, Túi da, Bàn trà, Tranh treo, Giường ngủ, Đèn trùm
```

> [!note]
> Sắp xếp chuỗi mặc định theo culture hiện tại: chữ `Đ` đứng cạnh `D`, còn `StringComparer.Ordinal` so theo mã ký tự nên `Đ` đứng sau `Z`. Chọn comparer theo mục đích.

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
int[] a = [1, 2, 3, 4, 5];
int[] b = [4, 5, 6];

Console.WriteLine(string.Join(",", a.Skip(1).Take(2)));      // 2,3
Console.WriteLine(string.Join(",", a.TakeWhile(x => x < 3)));// 1,2
Console.WriteLine(string.Join(",", a.SkipLast(3)));          // 1,2
Console.WriteLine(a.Chunk(2).Count());                       // 3
Console.WriteLine(string.Join(",", a.Reverse<int>()));       // 5,4,3,2,1

Console.WriteLine(string.Join(",", a.Union(b)));             // 1,2,3,4,5,6
Console.WriteLine(string.Join(",", a.Intersect(b)));         // 4,5
Console.WriteLine(string.Join(",", a.Except(b)));            // 1,2,3
Console.WriteLine(a.Concat(b).Count());                      // 8
Console.WriteLine(products.DistinctBy(p => p.Price).Count());// 4
```

Phân trang: `OrderBy(...).Skip((page - 1) * size).Take(size)`. Luôn `OrderBy` trước, nếu không thứ tự trang không xác định khi truy vấn database.

## 5. Lấy phần tử và kiểm tra

| Toán tử | Không có phần tử | Nhiều hơn một |
|---|---|---|
| `First` | Ném exception | Lấy đầu |
| `FirstOrDefault` | `default` | Lấy đầu |
| `Single` | Ném | **Ném** |
| `SingleOrDefault` | `default` | **Ném** |
| `Last` / `LastOrDefault` | Ném / `default` | Lấy cuối |

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
Console.WriteLine(products.First(p => p.Price == 500).Name);      // Đèn trùm
Console.WriteLine(products.Single(p => p.Id == 2).Name);          // Tranh treo
Console.WriteLine(products.SingleOrDefault(p => p.Id == 99) is null);  // True
Console.WriteLine(products.Any(p => p.Price > 400));              // True
Console.WriteLine(products.All(p => p.Price >= 200));             // True
Console.WriteLine(products.Count(p => p.Colors.Length > 1));      // 3
Console.WriteLine(new int[0].FirstOrDefault(-1));                 // -1
```

Tìm theo khóa duy nhất thì `SingleOrDefault` giúp phát hiện dữ liệu trùng.

## 6. Gom nhóm và tổng hợp

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
Console.WriteLine(products.Min(p => p.Price));      // 200
Console.WriteLine(products.Max(p => p.Price));      // 500
Console.WriteLine(products.Sum(p => p.Price));      // 2300
Console.WriteLine(products.MaxBy(p => p.Price)!.Name);  // Đèn trùm
Console.WriteLine(new[] { 1, 2, 3, 4 }.Average());  // 2.5
Console.WriteLine(new[] { 1, 2, 3 }.Aggregate(10, (acc, x) => acc + x));  // 16

foreach (var g in products.GroupBy(p => p.BrandId).OrderBy(g => g.Key))
    Console.WriteLine($"{g.Key}: {g.Count()} - {g.Sum(p => p.Price)}");
// 1: 2 - 600
// 2: 3 - 1200
// 9: 1 - 500
```

Query syntax với `group ... by ... into`:

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var byPrice =
    from p in products
    group p by p.Price into g
    where g.Count() > 1
    orderby g.Key
    select new { Price = g.Key, Count = g.Count() };

foreach (var x in byPrice) Console.WriteLine($"{x.Price}: {x.Count}");
// 400: 2
// 500: 2
```

.NET 9 thêm `CountBy`, `AggregateBy`, `Index`:

```csharp
foreach (var (key, count) in "aab".CountBy(c => c)) Console.WriteLine($"{key}={count}");
// a=2
// b=1
foreach (var (i, c) in "ab".Index()) Console.WriteLine($"{i}{c}");
// 0a
// 1b
```

`ToDictionary` (key trùng thì ném) và `ToLookup` (một key nhiều phần tử, thực thi ngay):

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var lookup = products.ToLookup(p => p.BrandId);
Console.WriteLine(lookup[2].Count());   // 3
Console.WriteLine(lookup[42].Count());  // 0  (không ném)
```

## 7. Join

**Inner join**: chỉ giữ cặp khớp; thứ tự theo dãy ngoài.

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var inner = products.Join(brands,
    p => p.BrandId, b => b.Id,
    (p, b) => $"{p.Name}-{b.Name}");
Console.WriteLine(string.Join("; ", inner));
// Bàn trà-Beta; Tranh treo-Alpha; Bàn học-Alpha; Túi da-Beta; Giường ngủ-Beta
```

Query syntax:

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var q = from p in products
        join b in brands on p.BrandId equals b.Id
        select new { p.Name, Brand = b.Name };
```

**Group join**: mỗi phần tử ngoài kèm danh sách khớp.

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var gj = brands.GroupJoin(products,
    b => b.Id, p => p.BrandId,
    (b, ps) => $"{b.Name}:{ps.Count()}");
Console.WriteLine(string.Join(", ", gj));   // Alpha:2, Beta:3, Gamma:0
```

**Left join**: từ .NET 10 có `LeftJoin` / `RightJoin`.

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var left = products.LeftJoin(brands,
    p => p.BrandId, b => b.Id,
    (p, b) => $"{p.Name}-{b?.Name ?? "(không có)"}");
```

Cách cũ, vẫn gặp nhiều trong code:

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
var leftOld = from p in products
              join b in brands on p.BrandId equals b.Id into found
              from b in found.DefaultIfEmpty()
              select $"{p.Name}-{b?.Name ?? "(không có)"}";
```

.NET 11 thêm `FullJoin` (giữ cả hai phía) và overload `Join` trả tuple không cần result selector:

```csharp
// Đoạn trích: dùng products, brands khai báo ở mục 1.
foreach (var (product, brand) in products.FullJoin(brands, p => p.BrandId, b => b.Id))
    Console.WriteLine($"{product?.Name ?? "-"} | {brand?.Name ?? "-"}");
```

## 8. Deferred execution

```csharp
var nums = new List<int> { 1, 2 };
var doubled = nums.Select(x => { Console.Write($"[{x}]"); return x * 2; });
var snapshot = nums.Select(x => x * 2).ToList();

nums.Add(3);
Console.WriteLine(doubled.Sum());     // [1][2][3]12
Console.WriteLine(snapshot.Sum());    // 6
```

- Câu query là **công thức**, không phải kết quả.
- Duyệt hai lần là chạy hai lần (hai lần gọi database). Cần dùng lại thì `ToList()`.
- Pipeline xử lý **từng phần tử** qua hết các bước (streaming). `OrderBy`, `GroupBy`, `Reverse` phải đọc hết dữ liệu trước khi trả phần tử đầu.

Tự viết toán tử deferred bằng `yield`:

```csharp
static IEnumerable<int> Evens(IEnumerable<int> source)
{
    foreach (var x in source)
        if (x % 2 == 0) yield return x;
}
```

## 9. IEnumerable và IQueryable

| | `IEnumerable<T>` | `IQueryable<T>` |
|---|---|---|
| Lambda thành | `Func<>` (code chạy được) | `Expression<Func<>>` (cây dữ liệu) |
| Chạy ở đâu | Bộ nhớ ứng dụng | Provider: dịch sang SQL... |
| Ví dụ | LINQ to Objects | EF Core |

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
// ✅ WHERE chạy trong database
var expensive = db.Products.Where(p => p.Price > 100).ToList();

// ❌ tải cả bảng rồi mới lọc
var all = db.Products.AsEnumerable().Where(p => p.Price > 100).ToList();
```

Provider không dịch được method tự viết của bạn; EF Core ném lỗi thay vì âm thầm tải hết (trừ ở projection cuối). Xem [EF Core truy vấn](27-efcore-querying-saving.md).

## 10. PLINQ và async

`AsParallel()` chạy song song cho việc **nặng CPU**, xem [concurrency](18-threading-concurrency.md#7-plinq).

`IAsyncEnumerable<T>` có LINQ sẵn trong .NET 10 trở lên (`System.Linq.AsyncEnumerable`):

```csharp
await foreach (var x in GetNumbersAsync().Where(n => n > 1))
    Console.WriteLine(x);
```

## 11. Lỗi thường gặp

- ❌ `Count() > 0`. ✅ `Any()`.
- ❌ Duyệt cùng một query nhiều lần.
- ❌ `ToList()` rồi mới `Where` trên query database.
- ❌ `Select` có tác dụng phụ. ✅ Dùng `foreach`.
- ❌ `First()` khi có thể rỗng.
- ❌ `OrderBy(...).OrderBy(...)`: lần sau ghi đè lần trước. ✅ `ThenBy`.

## 12. Câu hỏi phỏng vấn

> [!question]- Deferred execution là gì?
> Query chỉ chạy khi duyệt. Phản ánh dữ liệu tại thời điểm duyệt, chạy lại mỗi lần.

> [!question]- IEnumerable và IQueryable?
> Delegate chạy trong bộ nhớ so với expression tree được provider dịch.

> [!question]- Select và SelectMany?
> `Select` 1 → 1; `SelectMany` 1 → nhiều rồi làm phẳng.

> [!question]- First và Single?
> `Single` đòi đúng một phần tử.

## Tham khảo

- [LINQ](https://learn.microsoft.com/en-us/dotnet/csharp/linq/)
- [Standard query operators](https://learn.microsoft.com/en-us/dotnet/csharp/linq/standard-query-operators/)
- [Thư viện .NET 11](https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-11/libraries)

---

[← Collections](13-collections.md) · [Exception →](15-exceptions.md)
