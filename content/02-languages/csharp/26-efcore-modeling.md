---
title: EF Core, mô hình và migration
status: done
---

# EF Core, mô hình và migration

> [!summary] Tóm tắt 30 giây
> - EF Core là ORM: class ↔ bảng, LINQ ↔ SQL.
> - Cấu hình model theo ba tầng ưu tiên: **Fluent API > data annotations > convention**.
> - `DbContext` sống ngắn (một unit of work), **không thread safe**.
> - Đổi schema bằng **migration**; `EnsureCreated` chỉ để thử nghiệm.

## Mục lục

- [1. Cài đặt và DbContext](#1-cài-đặt-và-dbcontext)
- [2. Convention](#2-convention)
- [3. Data annotations](#3-data-annotations)
- [4. Fluent API](#4-fluent-api)
- [5. Quan hệ](#5-quan-hệ)
- [6. Kiểu dữ liệu cần để ý](#6-kiểu-dữ-liệu-cần-để-ý)
- [7. Migration](#7-migration)
- [8. Database có sẵn](#8-database-có-sẵn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cài đặt và DbContext

```bash
dotnet package add Microsoft.EntityFrameworkCore.SqlServer
dotnet package add Microsoft.EntityFrameworkCore.Design
dotnet tool install --global dotnet-ef
```

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddDbContext<ShopContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("Default")));   // scoped

public class ShopContext(DbContextOptions<ShopContext> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Category> Categories => Set<Category>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
        => modelBuilder.ApplyConfigurationsFromAssembly(typeof(ShopContext).Assembly);
}
```

Không dùng DI thì override `OnConfiguring(DbContextOptionsBuilder o) => o.UseSqlServer(...)`. Nơi cần tự tạo context (Blazor, background) dùng `AddDbContextFactory`.

EF 11 cần .NET 11; EF 10 (LTS) chạy trên .NET 10. Provider khác: PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`), SQLite, Cosmos.

## 2. Convention

| Quy ước | Kết quả |
|---|---|
| Property `Id` hoặc `ProductId` | Khóa chính |
| Khóa chính kiểu `int` / `Guid` | Giá trị tự sinh |
| Tên `DbSet` | Tên bảng |
| `CategoryId` + navigation `Category` | Khóa ngoại |
| `string`, `int` (không `?`) | Cột `NOT NULL` |
| `string?`, `int?` | Cột cho phép `NULL` |

```csharp
public class Category
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public List<Product> Products { get; } = [];
}

public class Product
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public decimal Price { get; set; }
    public int CategoryId { get; set; }
    public Category Category { get; set; } = null!;
}
```

Chỉ **property** (có `get; set;`) được map mặc định, field thì không.

## 3. Data annotations

```csharp
[Table("products")]
[Index(nameof(Sku), IsUnique = true)]
public class Product
{
    [Key]
    public int Code { get; set; }

    [Required, StringLength(20)]
    public string Sku { get; set; } = "";

    [Column("display_name", TypeName = "nvarchar(200)")]
    public string Name { get; set; } = "";

    public int? SecondCategoryId { get; set; }

    [ForeignKey(nameof(SecondCategoryId))]
    [InverseProperty(nameof(Category.SecondaryProducts))]
    public Category? SecondCategory { get; set; }

    [NotMapped]
    public string Label => $"{Sku} - {Name}";
}
```

`[InverseProperty]` cần khi **hai navigation cùng trỏ đến một class**, EF không tự ghép được.

## 4. Fluent API

Mạnh nhất, giữ entity sạch. Tách mỗi entity một lớp cấu hình:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
public class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> b)
    {
        b.ToTable("Products", "catalog");
        b.HasKey(p => p.Id);
        b.HasIndex(p => p.Name).IsUnique();

        b.Property(p => p.Name).HasMaxLength(200).IsRequired();
        b.Property(p => p.Price).HasPrecision(18, 2);
        b.Property(p => p.Code).HasColumnName("sku").IsUnicode(false).HasMaxLength(20);
        b.Property(p => p.CreatedAt).HasDefaultValueSql("GETUTCDATE()");
        b.Property(p => p.Version).IsRowVersion();          // optimistic concurrency

        b.HasOne(p => p.Category)
         .WithMany(c => c.Products)
         .HasForeignKey(p => p.CategoryId)
         .OnDelete(DeleteBehavior.Restrict)
         .HasConstraintName("FK_Product_Category");

        b.HasQueryFilter(p => !p.IsDeleted);                // soft delete
        b.Ignore(p => p.Temporary);
    }
}
```

Còn `HasDefaultValue`, `HasColumnType`, `IsConcurrencyToken`, `ValueGeneratedOnAdd`, `HasDefaultSchema`, seed bằng `HasData` (dữ liệu tĩnh, có khóa cố định) hoặc `UseSeeding` (EF 9).

Từ EF 10, query filter **đặt tên** được, nên tắt riêng từng cái:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
b.HasQueryFilter("SoftDelete", p => !p.IsDeleted);
b.HasQueryFilter("Tenant", p => p.TenantId == tenantId);
var all = await db.Products.IgnoreQueryFilters(["SoftDelete"]).ToListAsync();
```

> [!warning]
> Cú pháp `HasRequired`, `HasOptional`, `WithRequired`, `WillCascadeOnDelete`, `Map`, `EntityTypeConfiguration<T>` là của **EF6**, không có trong EF Core.

## 5. Quan hệ

**Một-nhiều**: như trên. **Một-một**: cần navigation ở cả hai (hoặc chỉ rõ) và chọn phía giữ khóa ngoại.

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
b.HasOne(u => u.Profile)
 .WithOne(p => p.User)
 .HasForeignKey<Profile>(p => p.UserId);
```

**Nhiều-nhiều trực tiếp** (EF tự tạo bảng nối):

```csharp
public class Post { public int Id { get; set; } public List<Tag> Tags { get; } = []; }
public class Tag  { public int Id { get; set; } public List<Post> Posts { get; } = []; }
```

**Nhiều-nhiều có entity nối** khi bảng nối cần thêm cột:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
modelBuilder.Entity<Enrollment>().HasKey(e => new { e.StudentId, e.CourseId });

public class Enrollment
{
    public int StudentId { get; set; }
    public int CourseId { get; set; }
    public DateTime EnrolledAt { get; set; }
    public Student Student { get; set; } = null!;
    public Course Course { get; set; } = null!;
}
```

`DeleteBehavior`: `Cascade` (mặc định cho quan hệ bắt buộc), `Restrict`, `SetNull`, `NoAction`, `ClientSetNull`.

**Owned type** và **complex type** map object con (địa chỉ) vào cùng bảng hoặc cột JSON:

```csharp
// Đoạn trích: lược using, DbContext db và các entity.
b.ComplexProperty(c => c.Address);              // giá trị, không có identity
b.OwnsOne(c => c.BillingAddress);
b.ComplexProperty(c => c.Meta, m => m.ToJson());  // cột JSON (EF 10)
```

## 6. Kiểu dữ liệu cần để ý

| .NET | SQL Server mặc định | Lưu ý |
|---|---|---|
| `string` | `nvarchar(max)` | Đặt `HasMaxLength`; cột làm khóa/index bị giới hạn độ dài (`nvarchar(450)` cho key) |
| `decimal` | `decimal(18,2)` | Đặt precision đúng nghiệp vụ |
| `DateTime` | `datetime2` | Không lưu `Kind`; thống nhất UTC hoặc dùng `DateTimeOffset` |
| `DateOnly`, `TimeOnly` | `date`, `time` | |
| `enum` | `int` | `HasConversion<string>()` nếu muốn chuỗi |

`IsUnicode(false)` cho `varchar`. Kiểu `ntext`, `text` đã lỗi thời, dùng `(n)varchar(max)`.

## 7. Migration

```bash
dotnet ef migrations add InitialCreate          # sinh code Up/Down
dotnet ef database update                       # áp vào database
dotnet ef database update AddPrice              # lên/xuống tới migration cụ thể
dotnet ef migrations list
dotnet ef migrations remove                     # bỏ migration cuối chưa áp
dotnet ef migrations script --idempotent -o migrate.sql
dotnet ef database drop -f
```

Tách project thì thêm `--project Shop.Migrations --startup-project Shop.Api`.

- Bảng `__EFMigrationsHistory` ghi migration đã chạy.
- **Đọc lại** code migration: đổi tên property có thể bị sinh thành xóa rồi thêm cột (mất dữ liệu). ✅ Sửa thành `RenameColumn`.
- SQL tùy ý: `migrationBuilder.Sql("UPDATE ...")`.
- Production: chạy script SQL đã review hoặc **migration bundle** trong CI/CD, không `Migrate()` lúc app khởi động khi có nhiều instance.

`EnsureCreated()` / `EnsureDeleted()` tạo, xóa database theo model, **không** dùng chung với migration.

## 8. Database có sẵn

**Scaffold** (database-first):

```bash
dotnet ef dbcontext scaffold "Name=ConnectionStrings:Default" Microsoft.EntityFrameworkCore.SqlServer -o Models -f
```

`-d` dùng data annotations, `-f` ghi đè.

**Baseline** database đang chạy để dùng migration: tạo migration đầu, **xóa nội dung `Up`** (hoặc chỉ chèn dòng vào `__EFMigrationsHistory` bằng script), áp dụng, rồi làm tiếp bình thường.

## 9. Lỗi thường gặp

- ❌ Để `string` thành `nvarchar(max)` khắp nơi.
- ❌ Sửa tay database rồi quên migration.
- ❌ Đăng ký `DbContext` singleton.
- ❌ Áp dụng tutorial EF6 cho EF Core.
- ❌ Xóa migration đã chạy ở production.

## 10. Câu hỏi phỏng vấn

> [!question]- Code-first và database-first?
> Code-first: model là nguồn sự thật, sinh migration. Database-first: scaffold từ schema.

> [!question]- Fluent API hơn annotation ở đâu?
> Cấu hình được mọi thứ (khóa ghép, filter, delete behavior) và không làm bẩn domain.

> [!question]- DbContext có phải Unit of Work?
> Có: gom thay đổi và ghi một lần trong `SaveChanges`; `DbSet` đóng vai repository.

## Tham khảo

- [EF Core](https://learn.microsoft.com/en-us/ef/core/)
- [Modeling](https://learn.microsoft.com/en-us/ef/core/modeling/)
- [Migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/)
- [EF Core 10](https://learn.microsoft.com/en-us/ef/core/what-is-new/ef-core-10.0/whatsnew)
- [EF Core 11](https://learn.microsoft.com/en-us/ef/core/what-is-new/ef-core-11.0/whatsnew)

---

[← Cấu hình và logging](25-aspnetcore-config-logging.md) · [EF Core: truy vấn và ghi →](27-efcore-querying-saving.md)
