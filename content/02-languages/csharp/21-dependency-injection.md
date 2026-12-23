---
title: Dependency Injection và Options
status: done
---

# Dependency Injection và Options

> [!summary] Tóm tắt 30 giây
> - **DIP** (nguyên lý): phụ thuộc vào abstraction. **IoC** (ý tưởng): giao quyền điều khiển việc tạo object cho bên ngoài. **DI** (kỹ thuật): đưa dependency vào từ ngoài.
> - Container .NET: `AddSingleton`, `AddScoped`, `AddTransient`.
> - Đừng để service sống lâu giữ service sống ngắn (**captive dependency**).
> - Cấu hình đưa vào bằng **Options pattern**.

## Mục lục

- [1. Vấn đề cần giải](#1-vấn-đề-cần-giải)
- [2. Ba kiểu injection](#2-ba-kiểu-injection)
- [3. Container](#3-container)
- [4. Lifetime](#4-lifetime)
- [5. Đăng ký nâng cao](#5-đăng-ký-nâng-cao)
- [6. Options pattern](#6-options-pattern)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vấn đề cần giải

```csharp
// ❌ Phụ thuộc trực tiếp: Car tự tạo Horn
class Horn { public void Beep(int level) => Console.WriteLine($"beep {level}"); }
class Car
{
    private readonly Horn _horn = new();
    public void Honk() => _horn.Beep(1);
}
```

Muốn đổi còi (hoặc fake khi test) phải sửa `Car`.

```csharp
new Car(new LoudHorn()).Honk();   // BEEP

// ✅ Đảo ngược phụ thuộc
interface IHorn { void Beep(); }

class LoudHorn : IHorn { public void Beep() => Console.WriteLine("BEEP"); }

class Car(IHorn horn)
{
    public void Honk() => horn.Beep();
}
```

```mermaid
flowchart LR
    Car --> IHorn
    LoudHorn -.implements.-> IHorn
```

## 2. Ba kiểu injection

| Kiểu | Cách | Nhận xét |
|---|---|---|
| Constructor | Tham số constructor | Mặc định: dependency rõ ràng, bắt buộc |
| Property (setter) | Gán property | Dependency tùy chọn; container mặc định không hỗ trợ |
| Method | Tham số method (hoặc interface có method inject) | Cần cho đúng một thao tác; middleware `InvokeAsync`, minimal API |

## 3. Container

Package `Microsoft.Extensions.DependencyInjection` (ASP.NET Core có sẵn).

```csharp
using Microsoft.Extensions.DependencyInjection;

var services = new ServiceCollection();
services.AddSingleton<IHorn, LoudHorn>();
services.AddTransient<Car>();

await using var provider = services.BuildServiceProvider(validateScopes: true);
provider.GetRequiredService<Car>().Honk();          // BEEP
```

- `GetService<T>()` trả `null` nếu chưa đăng ký; `GetRequiredService<T>()` ném.
- Container tự dựng cả cây dependency qua constructor.
- Container **dispose** các `IDisposable` do nó tạo (instance bạn truyền sẵn vào thì không).

## 4. Lifetime

| Lifetime | Một instance cho | Ví dụ |
|---|---|---|
| **Singleton** | Cả ứng dụng | Cache, cấu hình, client thread safe |
| **Scoped** | Mỗi scope (mỗi HTTP request) | `DbContext`, unit of work |
| **Transient** | Mỗi lần yêu cầu | Service nhẹ không trạng thái |

```csharp
// Đoạn trích: lược using, biến và type liên quan.
var services = new ServiceCollection();
services.AddSingleton<Once>();
services.AddScoped<PerRequest>();
services.AddTransient<EveryTime>();

var root = services.BuildServiceProvider();
using var s1 = root.CreateScope();
using var s2 = root.CreateScope();

bool Same<T>(IServiceScope a, IServiceScope b) where T : notnull =>
    ReferenceEquals(a.ServiceProvider.GetRequiredService<T>(),
                    b.ServiceProvider.GetRequiredService<T>());

Console.WriteLine(Same<Once>(s1, s2));        // True
Console.WriteLine(Same<PerRequest>(s1, s1));  // True
Console.WriteLine(Same<PerRequest>(s1, s2));  // False
Console.WriteLine(Same<EveryTime>(s1, s1));   // False

class Once; class PerRequest; class EveryTime;
```

**Captive dependency**: singleton nhận scoped service trong constructor sẽ giữ nó mãi (`DbContext` dùng chung giữa các request). Môi trường Development bật `ValidateScopes` để ném lỗi sớm. Singleton cần scoped thì tự tạo scope:

```csharp
public class Cleanup(IServiceScopeFactory factory) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = factory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            // ...
        }
    }
}
```

Đăng ký: `builder.Services.AddHostedService<Cleanup>();`.

## 5. Đăng ký nâng cao

```csharp
// Đoạn trích: lược using, biến và type liên quan.
services.AddSingleton<IClock>(sp => new OffsetClock(sp.GetRequiredService<IConfiguration>()));
services.TryAddSingleton<IClock, SystemClock>();   // chỉ thêm nếu chưa có
services.AddSingleton<INotifier, Email>();
services.AddSingleton<INotifier, Sms>();           // inject IEnumerable<INotifier> nhận cả hai
services.AddScoped(typeof(IRepository<>), typeof(Repository<>));   // open generic
```

Lấy một service đơn khi có nhiều đăng ký: **cái đăng ký cuối** thắng.

**Keyed service** (.NET 8):

```csharp
// Đoạn trích: lược using, biến và type liên quan.
services.AddKeyedSingleton<INotifier, Email>("email");
services.AddKeyedSingleton<INotifier, Sms>("sms");

public class Sender([FromKeyedServices("sms")] INotifier notifier);
```

Gom đăng ký theo module bằng extension method, xem [extension](12-extension-members.md#4-khi-nào-nên-dùng).

## 6. Options pattern

Đọc cấu hình thành object có kiểu.

```json
{ "Smtp": { "Host": "localhost", "Port": 25 } }
```

```csharp
// Đoạn trích: lược using, biến và type liên quan.
builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration("Smtp")
    .ValidateDataAnnotations()
    .ValidateOnStart();               // sai cấu hình là chết ngay lúc khởi động

public class SmtpOptions
{
    [Required] public string Host { get; set; } = "";
    [Range(1, 65535)] public int Port { get; set; }
}

public class Mailer(IOptions<SmtpOptions> options)
{
    private readonly SmtpOptions _o = options.Value;
}
```

| Interface | Lifetime | Đọc lại khi file đổi |
|---|---|---|
| `IOptions<T>` | Singleton | Không |
| `IOptionsSnapshot<T>` | Scoped | Theo từng request |
| `IOptionsMonitor<T>` | Singleton | Có, kèm `OnChange` |

Trong test: `Options.Create(new SmtpOptions { Host = "x", Port = 1 })`. Cách khác để gán trực tiếp: `services.Configure<SmtpOptions>(o => o.Port = 2525);`.

Ngoài ASP.NET Core:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
var config = new ConfigurationBuilder()
    .AddJsonFile("appsettings.json")
    .AddEnvironmentVariables()
    .Build();
services.Configure<SmtpOptions>(config.GetSection("Smtp"));
```

`Bind(obj, o => o.BindNonPublicProperties = true)` cho phép bind vào setter không public.

## 7. Lỗi thường gặp

- ❌ Singleton giữ `DbContext`.
- ❌ `provider.GetService` khắp nơi (service locator): giấu dependency. ✅ Constructor.
- ❌ Gọi `BuildServiceProvider()` trong lúc cấu hình: tạo container thứ hai.
- ❌ Singleton có trạng thái mutable không thread safe.
- ❌ Constructor cả chục dependency: class làm quá nhiều việc.

## 8. Câu hỏi phỏng vấn

> [!question]- Ba lifetime?
> Singleton một bản cho app, scoped một bản mỗi request, transient mỗi lần resolve một bản.

> [!question]- IoC, DIP, DI khác nhau?
> DIP là nguyên lý thiết kế, IoC là đảo quyền điều khiển nói chung, DI là một cách hiện thực IoC.

> [!question]- DI giúp test thế nào?
> Thay dependency thật bằng fake qua constructor.

## Tham khảo

- [Dependency injection](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection)
- [DI guidelines](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines)
- [Options pattern](https://learn.microsoft.com/en-us/dotnet/core/extensions/options)

---

[← Reflection](20-reflection-attributes-source-generators.md) · [ASP.NET Core pipeline →](22-aspnetcore-pipeline.md)
