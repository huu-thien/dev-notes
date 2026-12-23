---
title: EF Core, truy vấn, lưu và transaction
status: done
---

# EF Core, truy vấn, lưu và transaction

> [!summary] Tóm tắt 30 giây
> - Query chỉ chạy khi materialize (`ToListAsync`, `FirstAsync`...).
> - Chỉ đọc thì `AsNoTracking`; tốt hơn nữa là **projection** ra DTO.
> - Nạp quan hệ: eager (`Include`), explicit (`Load`), lazy (**không bật mặc định**). Coi chừng **N+1**.
> - `SaveChanges` là một transaction. Sửa/xóa hàng loạt dùng `ExecuteUpdate` / `ExecuteDelete`.

## Mục lục

- [1. Truy vấn](#1-truy-vấn)
- [2. Tracking](#2-tracking)
- [3. Client và server evaluation](#3-client-và-server-evaluation)
- [4. Nạp dữ liệu liên quan](#4-nạp-dữ-liệu-liên-quan)
- [5. Thêm, sửa, xóa](#5-thêm-sửa-xóa)
- [6. Nhiều-nhiều](#6-nhiều-nhiều)
- [7. Transaction và concurrency](#7-transaction-và-concurrency)
- [8. SQL thô và xem SQL sinh ra](#8-sql-thô-và-xem-sql-sinh-ra)
- [9. Repository pattern](#9-repository-pattern)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Truy vấn

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var page = await db.Products
    .Where(p => p.Price > 100 && EF.Functions.Like(p.Name, "%bàn%"))
    .OrderBy(p => p.Name).ThenBy(p => p.Id)
    .Skip(20).Take(10)
    .Select(p => new ProductDto(p.Id, p.Name, p.Category.Name))   // projection
    .ToListAsync(ct);

var one = await db.Products.FindAsync([id], ct);       // xem change tracker trước, rồi mới query
var first = await db.Products.FirstOrDefaultAsync(p => p.Sku == sku, ct);
var exists = await db.Products.AnyAsync(p => p.Sku == sku, ct);
var total = await db.Products.CountAsync(ct);

await foreach (var p in db.Products.AsAsyncEnumerable()) { }   // stream
```

Phân trang lớn: **keyset** (`Where(p => p.Id > lastId).Take(n)`) nhanh hơn `Skip`.

## 2. Tracking

Mặc định EF **theo dõi** entity: giữ snapshot giá trị ban đầu để biết cột nào đổi.

| State | Ý nghĩa | `SaveChanges` làm gì |
|---|---|---|
| `Added` | Mới | `INSERT` |
| `Unchanged` | Chưa đổi | Không |
| `Modified` | Đã sửa | `UPDATE` |
| `Deleted` | Đánh dấu xóa | `DELETE` |
| `Detached` | Không được theo dõi | Không |

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var p = await db.Products.FirstAsync(x => x.Id == 1);
Console.WriteLine(db.Entry(p).State);   // Unchanged
p.Price += 10;
db.ChangeTracker.DetectChanges();
Console.WriteLine(db.Entry(p).State);   // Modified
```

**Identity resolution**: trong một context, cùng khóa chính trả về cùng một object.

| | Tracking | `AsNoTracking` | `AsNoTrackingWithIdentityResolution` |
|---|---|---|---|
| Sửa rồi lưu được | Có | Không | Không |
| Bộ nhớ, tốc độ | Nặng nhất | Nhẹ | Ở giữa |
| Trùng khóa → cùng object | Có | Không | Có |

Projection ra DTO không bị track.

## 3. Client và server evaluation

EF dịch query sang SQL. Hàm C# của bạn không dịch được:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
// ✅ được: client evaluation ở projection ngoài cùng
var a = db.Products.Select(p => Format(p.Name));

// ❌ ném InvalidOperationException: không dịch được Where
var b = db.Products.Where(p => Format(p.Name) == "X");

// ⚠️ chủ động kéo về bộ nhớ (tải cả bảng)
var c = db.Products.AsEnumerable().Where(p => Format(p.Name) == "X");
```

## 4. Nạp dữ liệu liên quan

**Eager**:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var orders = await db.Orders
    .Include(o => o.Customer)
    .Include(o => o.Items.Where(i => i.Quantity > 0))   // filtered include
        .ThenInclude(i => i.Product)
    .AsSplitQuery()      // nhiều collection: tách query tránh nổ tích Descartes
    .ToListAsync();
```

**Explicit**:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
await db.Entry(order).Reference(o => o.Customer).LoadAsync();
await db.Entry(order).Collection(o => o.Items).LoadAsync();
```

**Lazy**: tự query khi chạm navigation. EF Core **không** bật mặc định; cần package `Microsoft.EntityFrameworkCore.Proxies`, `UseLazyLoadingProxies()` và navigation `virtual`.

**N+1**:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
// ❌ 1 query lấy orders + N query lấy customer (khi lazy)
foreach (var o in db.Orders.ToList())
    Console.WriteLine(o.Customer.Name);

// ✅ một query
var names = await db.Orders.Select(o => o.Customer.Name).ToListAsync();
```

Lazy loading còn lỗi khi context đã dispose (thường lúc serialize response).

## 5. Thêm, sửa, xóa

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
db.Products.Add(new Product { Name = "Bàn", Price = 100, CategoryId = 1 });
db.Products.AddRange(list);
await db.SaveChangesAsync(ct);     // Id được gán sau khi lưu

var p = await db.Products.FindAsync(1);
p!.Price = 120;                    // UPDATE chỉ cột Price
db.Remove(p);
await db.SaveChangesAsync(ct);
```

| Gọi trên object rời (detached) | State |
|---|---|
| `Add` | `Added` cho cả đồ thị chưa có khóa |
| `Attach` | `Unchanged` (có khóa) hoặc `Added` (chưa có) |
| `Update` | `Modified` mọi cột (có khóa) hoặc `Added` |

Chỉ sửa một cột mà không đọc trước:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var stub = new Product { Id = 1, Name = "", Price = 99 };
db.Attach(stub);
db.Entry(stub).Property(x => x.Price).IsModified = true;
await db.SaveChangesAsync();
```

`AddAsync` chỉ cần cho value generator đặc biệt (HiLo).

**Hàng loạt** (một câu SQL, bỏ qua change tracker):

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
await db.Products.Where(p => p.CategoryId == 3)
    .ExecuteUpdateAsync(s => s.SetProperty(p => p.Price, p => p.Price * 1.1m), ct);

await db.Products.Where(p => p.IsDeleted).ExecuteDeleteAsync(ct);
```

Entity đang track **không** tự cập nhật theo hai lệnh này.

## 6. Nhiều-nhiều

Muốn sửa danh sách quan hệ phải nạp nó trước, và dùng entity đã tồn tại:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var post = await db.Posts.Include(p => p.Tags).FirstAsync(p => p.Id == 1);
var tag = await db.Tags.FindAsync(2);
post.Tags.Add(tag!);           // thêm dòng ở bảng nối
post.Tags.RemoveAll(t => t.Id == 3);
await db.SaveChangesAsync();
```

`new Tag { Id = 2 }` rồi `Add` sẽ khiến EF cố insert tag mới.

## 7. Transaction và concurrency

Một lần `SaveChanges` đã là transaction. Nhiều lần cần gộp:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
await using var tx = await db.Database.BeginTransactionAsync(ct);
try
{
    db.Orders.Add(order);
    await db.SaveChangesAsync(ct);

    var rows = await db.Stocks
        .Where(s => s.ProductId == id && s.Quantity >= qty)
        .ExecuteUpdateAsync(s => s.SetProperty(x => x.Quantity, x => x.Quantity - qty), ct);
    if (rows == 0) throw new InvalidOperationException("Hết hàng");

    await tx.CommitAsync(ct);
}
catch
{
    await tx.RollbackAsync(ct);
    throw;
}
```

Bật retry (`EnableRetryOnFailure`) thì transaction thủ công phải chạy trong `db.Database.CreateExecutionStrategy().ExecuteAsync(...)`.

**Optimistic concurrency**:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
try { await db.SaveChangesAsync(); }
catch (DbUpdateConcurrencyException ex)
{
    var entry = ex.Entries.Single();
    var current = await entry.GetDatabaseValuesAsync();
    // merge, ghi đè, hoặc báo 409
}

public class Product { [Timestamp] public byte[] Version { get; set; } = []; }
```

## 8. SQL thô và xem SQL sinh ra

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
var cheap = await db.Products
    .FromSql($"SELECT * FROM Products WHERE Price < {max}")   // tự thành tham số
    .OrderBy(p => p.Name)
    .ToListAsync();

await db.Database.ExecuteSqlAsync($"UPDATE Products SET Price = {price} WHERE Id = {id}");
```

> [!warning]
> `FromSqlRaw` / `ExecuteSqlRaw` với chuỗi tự nối là **SQL injection**. Dùng bản nhận `FormattableString` như trên.

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
Console.WriteLine(db.Products.Where(p => p.Price > 1).ToQueryString());
optionsBuilder.LogTo(Console.WriteLine, LogLevel.Information);
```

`EnableSensitiveDataLogging()` chỉ dùng khi dev.

## 9. Repository pattern

`DbContext` đã là Unit of Work và `DbSet` đã là repository. Thêm lớp repository khi muốn che EF khỏi domain hoặc gom query phức tạp.

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
public interface IOrderRepository
{
    Task<Order?> GetWithItemsAsync(int id, CancellationToken ct);
    void Add(Order order);
}

public class OrderRepository(ShopContext db) : IOrderRepository
{
    public Task<Order?> GetWithItemsAsync(int id, CancellationToken ct) =>
        db.Orders.Include(o => o.Items).FirstOrDefaultAsync(o => o.Id == id, ct);

    public void Add(Order order) => db.Orders.Add(order);
}

public interface IUnitOfWork { Task<int> SaveChangesAsync(CancellationToken ct); }
```

Generic repository (`IRepository<T>` với `GetAll`, `Add`...) dễ thành lớp bọc vô ích, trả `IEnumerable` làm mất khả năng lọc ở database. Repository theo nghiệp vụ thường tốt hơn.

## 10. Lỗi thường gặp

- ❌ Chạy song song hai query trên cùng context.
- ❌ `ToList()` sớm rồi lọc trong bộ nhớ.
- ❌ `Include` mọi thứ thay vì projection.
- ❌ `Update(entity)` từ request: ghi đè cả cột không gửi.
- ❌ Gọi `SaveChanges` trong vòng lặp.
- ❌ Dùng `.Result` / `.ToList()` đồng bộ trong web.

## 11. Câu hỏi phỏng vấn

> [!question]- N+1 là gì, sửa thế nào?
> Một query danh sách kéo theo N query chi tiết. Sửa bằng `Include` hoặc projection.

> [!question]- AsNoTracking khi nào?
> Truy vấn chỉ đọc.

> [!question]- Add, Attach, Update khác gì?
> Khác state gán cho entity: `Added`, `Unchanged`, `Modified`.

> [!question]- Xử lý hai người sửa cùng một dòng?
> Concurrency token; bắt `DbUpdateConcurrencyException`.

## Tham khảo

- [Querying](https://learn.microsoft.com/en-us/ef/core/querying/)
- [Change tracking](https://learn.microsoft.com/en-us/ef/core/change-tracking/)
- [Saving data](https://learn.microsoft.com/en-us/ef/core/saving/)
- [Performance](https://learn.microsoft.com/en-us/ef/core/performance/)

---

[← EF Core mô hình](26-efcore-modeling.md) · [ADO.NET →](28-ado-net.md)
