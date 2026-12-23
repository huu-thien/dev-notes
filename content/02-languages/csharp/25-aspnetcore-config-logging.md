---
title: Cấu hình, logging và tracing
status: done
---

# Cấu hình, logging và tracing

> [!summary] Tóm tắt 30 giây
> - Cấu hình gộp từ nhiều nguồn; nguồn **ưu tiên cao hơn ghi đè**.
> - Môi trường chọn bằng `ASPNETCORE_ENVIRONMENT` / `DOTNET_ENVIRONMENT`.
> - Log bằng `ILogger<T>` với **message template**, không nội suy chuỗi.
> - Tracing phân tán dùng `Activity` + **OpenTelemetry**.

## Mục lục

- [1. Nguồn cấu hình](#1-nguồn-cấu-hình)
- [2. Môi trường](#2-môi-trường)
- [3. Logging](#3-logging)
- [4. Mức log và lọc](#4-mức-log-và-lọc)
- [5. Structured logging](#5-structured-logging)
- [6. Tracing và metrics](#6-tracing-và-metrics)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Nguồn cấu hình

Mặc định của `WebApplication`, từ **ưu tiên cao xuống thấp**:

1. Tham số dòng lệnh
2. Biến môi trường
3. User secrets (chỉ Development)
4. `appsettings.{Environment}.json`
5. `appsettings.json`

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
var port = builder.Configuration.GetValue<int>("Smtp:Port");
var cs = builder.Configuration.GetConnectionString("Default");
var smtp = builder.Configuration.GetSection("Smtp").Get<SmtpOptions>();
```

- Đường dẫn phân cấp dùng `:`; biến môi trường dùng `__` (`Logging__LogLevel__Default=Debug`).
- Thêm nguồn: `builder.Configuration.AddJsonFile("extra.json", optional: true, reloadOnChange: true);`
- Đọc vào class bằng [Options pattern](21-dependency-injection.md#6-options-pattern).

## 2. Môi trường

```bash
ASPNETCORE_ENVIRONMENT=Staging dotnet Shop.Api.dll
```

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
if (app.Environment.IsDevelopment()) app.MapOpenApi();
if (app.Environment.IsEnvironment("Staging")) { /* ... */ }
```

Không đặt gì thì là `Production`. Khi chạy máy dev, biến thường đặt trong `Properties/launchSettings.json` (file này không dùng ở production).

## 3. Logging

Ba khái niệm: `ILogger` (ghi), `ILoggerProvider` (đích ghi), `ILoggerFactory` (tạo logger).

Provider có sẵn: **Console**, **Debug**, **EventSource**, **EventLog** (Windows).

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
public class OrderService(ILogger<OrderService> logger)   // category = tên class đầy đủ
{
    public void Create(int id)
    {
        logger.LogInformation("Order {OrderId} created", id);

        try { /* ... */ }
        catch (Exception ex)
        {
            logger.LogError(ex, "Order {OrderId} failed", id);   // exception là tham số đầu
            throw;
        }
    }
}
```

**EventId** đánh số loại sự kiện: `logger.LogInformation(new EventId(1001, "OrderCreated"), "...")`.

**Scope** gắn ngữ cảnh cho mọi log bên trong:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
using (logger.BeginScope("OrderId:{OrderId}", id))
{
    logger.LogInformation("validating");
}
```

Hiệu năng cao: `[LoggerMessage]`, xem [source generator](20-reflection-attributes-source-generators.md#5-source-generator).

## 4. Mức log và lọc

| Mức | Giá trị | Dùng cho |
|---|---|---|
| `Trace` | 0 | Chi tiết nhất, có thể nhạy cảm |
| `Debug` | 1 | Gỡ lỗi |
| `Information` | 2 | Luồng nghiệp vụ bình thường |
| `Warning` | 3 | Bất thường nhưng chạy tiếp được |
| `Error` | 4 | Thao tác thất bại |
| `Critical` | 5 | Ứng dụng sắp không dùng được |
| `None` | 6 | Tắt |

```json
{
  "Logging": {
    "LogLevel": { "Default": "Information", "Microsoft.AspNetCore": "Warning" },
    "Console": { "LogLevel": { "Default": "Debug" } }
  }
}
```

Quy tắc theo category khớp **tiền tố dài nhất**; cấu hình riêng provider ghi đè cấu hình chung.

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole();
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
```

## 5. Structured logging

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
// ❌ Unstructured: chỉ còn một chuỗi
logger.LogInformation($"User {userId} bought {total}");

// ✅ Structured: userId và total là field, truy vấn được
logger.LogInformation("User {UserId} bought {Total}", userId, total);
```

Bản ❌ còn tốn công format cả khi mức log đang tắt.

**Serilog** là thư viện phổ biến, nhiều "sink" (file, Seq, Elasticsearch):

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Host.UseSerilog((context, config) => config
    .ReadFrom.Configuration(context.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console()
    .WriteTo.File("logs/app-.txt", rollingInterval: RollingInterval.Day));
```

## 6. Tracing và metrics

Ba trụ cột quan sát: **log** (chuyện gì), **metric** (bao nhiêu), **trace** (đi qua đâu).

- Một **trace** có `traceId`; mỗi bước là **span** (`Activity` trong .NET) với `spanId` và `parentSpanId`.
- ASP.NET Core và `HttpClient` tự truyền header W3C `traceparent` giữa service.

```mermaid
flowchart TD
    A["span: GET /orders (API)"] --> B["span: SELECT (database)"]
    A --> C["span: GET /stock (service khác)"]
    C --> D["span: SELECT"]
```

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
using var activity = Telemetry.Source.StartActivity("CreateOrder");
activity?.SetTag("order.id", id);

public static class Telemetry
{
    public static readonly ActivitySource Source = new("Shop.Orders");
}
```

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddOpenTelemetry()
    .WithTracing(t => t
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddSource("Shop.Orders")
        .AddOtlpExporter())              // hoặc AddConsoleExporter() khi thử
    .WithMetrics(m => m
        .AddAspNetCoreInstrumentation()
        .AddOtlpExporter());
```

Health check:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddHealthChecks();
app.MapHealthChecks("/health");
```

## 7. Lỗi thường gặp

- ❌ Interpolation trong message log.
- ❌ Log mật khẩu, token, dữ liệu cá nhân.
- ❌ `LogError(ex.Message)` mất stack trace. ✅ `LogError(ex, "...")`.
- ❌ Để `Debug` ở production: tốn tiền lưu trữ.
- ❌ Commit connection string thật.

## 8. Câu hỏi phỏng vấn

> [!question]- Thứ tự ưu tiên cấu hình?
> Dòng lệnh > biến môi trường > user secrets > appsettings theo môi trường > appsettings.json.

> [!question]- Structured logging là gì?
> Log giữ các giá trị thành field riêng để lọc và tổng hợp.

> [!question]- Trace id dùng làm gì?
> Ghép log và span của cùng một request qua nhiều service.

## Tham khảo

- [Configuration](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/)
- [Logging](https://learn.microsoft.com/en-us/dotnet/core/extensions/logging)
- [Distributed tracing](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/distributed-tracing)
- [OpenTelemetry trong .NET](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/observability-with-otel)

---

[← Bảo mật](24-aspnetcore-security.md) · [EF Core: mô hình →](26-efcore-modeling.md)
