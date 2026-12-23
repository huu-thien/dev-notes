---
title: ASP.NET Core, khởi động và middleware
status: done
---

# ASP.NET Core, khởi động và middleware

> [!summary] Tóm tắt 30 giây
> - `WebApplication.CreateBuilder` → đăng ký service → `Build()` → cấu hình pipeline → `Run()`.
> - Request đi qua chuỗi **middleware**; mỗi cái làm việc trước và sau `await next()`, hoặc chặn lại.
> - **Thứ tự đăng ký quyết định hành vi.**
> - Lỗi xử lý tập trung bằng `UseExceptionHandler` + `IExceptionHandler` + `ProblemDetails`.

## Mục lục

- [1. Khởi động](#1-khởi-động)
- [2. Pipeline](#2-pipeline)
- [3. Use, Map, Run](#3-use-map-run)
- [4. Thứ tự middleware](#4-thứ-tự-middleware)
- [5. Viết middleware](#5-viết-middleware)
- [6. Xử lý lỗi tập trung](#6-xử-lý-lỗi-tập-trung)
- [7. CORS](#7-cors)
- [8. Response caching, output caching, rate limiting](#8-response-caching-output-caching-rate-limiting)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Khởi động

```bash
dotnet new web -n Shop.Api
```

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();              // 1. đăng ký service

var app = builder.Build();

app.MapGet("/", () => "Hello");             // 2. pipeline và endpoint

app.Run();                                  // 3. chạy
```

`builder` cho: `Environment`, `Configuration`, `Services`, `Logging`, `WebHost`.

| Kiểu host | Dùng |
|---|---|
| `WebApplication` | Web app, khuyên dùng từ .NET 6 |
| Generic Host (`Host.CreateApplicationBuilder`) | Worker, console service |
| `WebHost`, `Startup.cs` | Mô hình cũ, gặp trong dự án lâu năm |

Web server mặc định là **Kestrel**; production thường đứng sau reverse proxy (IIS, Nginx, YARP). Đổi địa chỉ: `ASPNETCORE_URLS`, `--urls`, hoặc `app.Urls.Add("http://localhost:5080")`.

## 2. Pipeline

```mermaid
sequenceDiagram
    participant C as Client
    participant A as ExceptionHandler
    participant B as Authentication
    participant E as Endpoint
    C->>A: request
    A->>B: next
    B->>E: next
    E-->>B: response
    B-->>A: 
    A-->>C: response
```

Mỗi middleware là một `RequestDelegate` (`Task (HttpContext)`), nối nhau thành chuỗi. Không gọi `next` là **short-circuit**.

## 3. Use, Map, Run

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
app.Use(async (context, next) =>
{
    var sw = Stopwatch.StartNew();
    await next(context);
    app.Logger.LogInformation("{Path} {Ms}ms", context.Request.Path, sw.ElapsedMilliseconds);
});

app.Map("/health", branch => branch.Run(ctx => ctx.Response.WriteAsync("OK")));  // rẽ nhánh
app.UseWhen(ctx => ctx.Request.Path.StartsWithSegments("/api"),
            branch => branch.UseMiddleware<ApiKeyMiddleware>());                 // rẽ rồi nhập lại

app.Run(ctx => ctx.Response.WriteAsync("fallback"));   // terminal: không có next
```

Đừng sửa header sau khi response đã bắt đầu gửi (`context.Response.HasStarted`).

## 4. Thứ tự middleware

Thứ tự khuyến nghị:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
app.UseExceptionHandler();      // đầu tiên để bắt mọi lỗi phía sau
app.UseHsts();
app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRouting();
app.UseCors("web");             // trước authentication/authorization
app.UseRateLimiter();
app.UseAuthentication();        // bạn là ai
app.UseAuthorization();         // bạn được làm gì
app.MapControllers();
```

`WebApplication` **tự thêm** một số middleware: Developer Exception Page (khi Development), `UseRouting`, `UseAuthentication`, `UseAuthorization` (khi service tương ứng được đăng ký) và `UseEndpoints`. Gọi tường minh khi cần đặt đúng vị trí so với middleware khác.

Middleware có sẵn khác: HTTPS redirection, static files, forwarded headers (sau reverse proxy), response compression, request decompression, session, health checks, output cache.

.NET 11 thêm `[ShortCircuit]` để endpoint (ví dụ health check) chạy ngay sau routing, bỏ qua phần còn lại.

## 5. Viết middleware

**Theo quy ước** (instance tạo một lần, sống như singleton):

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
app.UseMiddleware<CorrelationMiddleware>();

public class CorrelationMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, ITenantService tenant)  // scoped inject ở đây
    {
        var id = context.Request.Headers["X-Correlation-Id"].FirstOrDefault()
                 ?? Guid.NewGuid().ToString();
        context.Response.Headers["X-Correlation-Id"] = id;
        await next(context);
    }
}
```

Scoped service **không** inject qua constructor; nhận qua tham số `InvokeAsync` hoặc `context.RequestServices`.

**Theo factory** (`IMiddleware`): tạo theo request, phải đăng ký DI.

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddScoped<AuditMiddleware>();
app.UseMiddleware<AuditMiddleware>();

public class AuditMiddleware(AppDbContext db) : IMiddleware
{
    public async Task InvokeAsync(HttpContext context, RequestDelegate next)
    {
        await next(context);
        // ghi audit bằng db
    }
}
```

## 6. Xử lý lỗi tập trung

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Extensions["traceId"] = ctx.HttpContext.TraceIdentifier);
builder.Services.AddExceptionHandler<NotFoundExceptionHandler>();

var app = builder.Build();
app.UseExceptionHandler();   // lỗi không ai nhận → 500 dạng problem details
app.UseStatusCodePages();    // 404, 401... không có body cũng thành problem details

public class NotFoundExceptionHandler : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken ct)
    {
        if (exception is not KeyNotFoundException) return false;   // để handler sau

        context.Response.StatusCode = StatusCodes.Status404NotFound;
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = 404,
            Title = "Không tìm thấy",
        }, ct);
        return true;
    }
}
```

`IExceptionHandler` (từ .NET 8) thay cho middleware `try/catch` tự viết. Đăng ký nhiều handler thì chạy theo thứ tự.

`ProblemDetails` (RFC 9457) là định dạng lỗi chuẩn: `type`, `title`, `status`, `detail`, `instance`.

Developer Exception Page chỉ dành cho Development: nó lộ stack trace, header, cookie.

## 7. CORS

Trình duyệt chặn JavaScript đọc response từ **origin khác** (scheme + host + port) trừ khi server cho phép. CORS là cơ chế nới lỏng đó, **không** phải lớp bảo mật chống client ngoài trình duyệt.

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddCors(o => o.AddPolicy("web", p => p
    .WithOrigins("http://localhost:3000", "https://shop.example.com")
    .WithMethods("GET", "POST")
    .WithHeaders("Content-Type", "Authorization")
    .AllowCredentials()));

app.UseCors("web");
// hoặc theo endpoint: app.MapGet(...).RequireCors("web");
// hoặc attribute: [EnableCors("web")], [DisableCors]
```

Request "không đơn giản" được trình duyệt gửi trước một **preflight** `OPTIONS`. `AllowCredentials()` không được dùng cùng `AllowAnyOrigin()`.

## 8. Response caching, output caching, rate limiting

| | Response caching | Output caching (.NET 7+) |
|---|---|---|
| Điều khiển bởi | HTTP cache header (client gửi header có thể bỏ qua cache) | Server quyết định |
| Xóa theo tag | Không | Có |

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddOutputCache();
app.UseOutputCache();
app.MapGet("/products", GetProducts)
   .CacheOutput(p => p.Expire(TimeSpan.FromSeconds(30)).Tag("products"));
```

Response caching (`AddResponseCaching`, `[ResponseCache]`) chỉ cache `GET`/`HEAD` trả 200. `[ResponseCache]` có `Duration`, `Location` (`Any` → `public`, `Client` → `private`, `None` → `no-cache`), `NoStore`, `VaryByHeader`, `VaryByQueryKeys`.

Cache dữ liệu trong code: `IMemoryCache`, hoặc `HybridCache` (bộ nhớ + distributed, chống stampede).

Rate limiting:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddFixedWindowLimiter("api", w => { w.PermitLimit = 100; w.Window = TimeSpan.FromMinutes(1); });
});
app.UseRateLimiter();
app.MapGet("/search", Search).RequireRateLimiting("api");
```

## 9. Lỗi thường gặp

- ❌ Đặt `UseAuthorization` trước `UseAuthentication`.
- ❌ `UseExceptionHandler` đặt cuối: không bắt được gì.
- ❌ Inject scoped vào constructor của middleware quy ước.
- ❌ Quên `await next(context)` hoặc gọi hai lần.
- ❌ Cache response có dữ liệu riêng theo user.
- ❌ Trả `ex.ToString()` cho client.

## 10. Câu hỏi phỏng vấn

> [!question]- Middleware là gì?
> Thành phần trong pipeline nhận `HttpContext`, xử lý trước/sau và quyết định có gọi tiếp.

> [!question]- Use và Run khác nhau?
> `Use` có `next`; `Run` là điểm cuối.

> [!question]- CORS do ai thực thi?
> Trình duyệt. Server chỉ gửi header cho phép.

> [!question]- Middleware và filter?
> Middleware chạy cho mọi request ở tầng HTTP. Filter (MVC filter, endpoint filter) chạy quanh endpoint, biết tham số và kết quả.

## Tham khảo

- [Middleware](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/)
- [Handle errors in APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/error-handling-api)
- [CORS](https://learn.microsoft.com/en-us/aspnet/core/security/cors)
- [Output caching](https://learn.microsoft.com/en-us/aspnet/core/performance/caching/output)
- [Rate limiting](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit)

---

[← Dependency injection](21-dependency-injection.md) · [Xây API →](23-aspnetcore-apis.md)
