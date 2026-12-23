---
title: Minimal API và Controller
status: done
---

# Minimal API và Controller

> [!summary] Tóm tắt 30 giây
> - Hai cách viết API: **Minimal API** (hàm gắn vào route) và **Controller** (class + attribute).
> - Tham số được **bind** từ route, query, header, body, DI.
> - `[ApiController]` tự trả 400 khi model không hợp lệ.
> - Tài liệu OpenAPI sinh bằng `Microsoft.AspNetCore.OpenApi` (`AddOpenApi`, `MapOpenApi`).

## Mục lục

- [1. Minimal API](#1-minimal-api)
- [2. Binding tham số](#2-binding-tham-số)
- [3. Controller](#3-controller)
- [4. Kiểu trả về](#4-kiểu-trả-về)
- [5. Validation](#5-validation)
- [6. OpenAPI](#6-openapi)
- [7. Chọn kiểu nào và tổ chức project](#7-chọn-kiểu-nào-và-tổ-chức-project)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Minimal API

```csharp
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var summaries = new[] { "Freezing", "Mild", "Hot" };

app.MapGet("/weather", () =>
    Enumerable.Range(1, 3).Select(i => new Forecast(
        DateOnly.FromDateTime(DateTime.Now.AddDays(i)),
        Random.Shared.Next(-20, 55),
        summaries[Random.Shared.Next(summaries.Length)])));

app.Run();

record Forecast(DateOnly Date, int TemperatureC, string Summary);
```

Gom route và filter:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
var todos = app.MapGroup("/todos").RequireAuthorization().WithTags("Todos");

todos.MapGet("/", async (AppDbContext db, CancellationToken ct) =>
    await db.Todos.AsNoTracking().ToListAsync(ct));

todos.MapGet("/{id:int}", async Task<Results<Ok<Todo>, NotFound>> (int id, AppDbContext db) =>
    await db.Todos.FindAsync(id) is { } todo ? TypedResults.Ok(todo) : TypedResults.NotFound())
    .WithName("GetTodo");

todos.MapPost("/", async (CreateTodo dto, AppDbContext db) =>
{
    var todo = new Todo { Title = dto.Title };
    db.Todos.Add(todo);
    await db.SaveChangesAsync();
    return TypedResults.CreatedAtRoute(todo, "GetTodo", new { id = todo.Id });
});

todos.MapDelete("/{id:int}", async (int id, AppDbContext db) =>
    await db.Todos.Where(t => t.Id == id).ExecuteDeleteAsync() > 0
        ? Results.NoContent()
        : Results.NotFound());
```

**Endpoint filter**:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
todos.MapPost("/", Create).AddEndpointFilter(async (ctx, next) =>
{
    var dto = ctx.GetArgument<CreateTodo>(0);
    if (string.IsNullOrWhiteSpace(dto.Title))
        return Results.ValidationProblem(new Dictionary<string, string[]>
            { ["title"] = ["Bắt buộc"] });
    return await next(ctx);
});
```

## 2. Binding tham số

| Nguồn | Attribute | Mặc định khi |
|---|---|---|
| Route | `[FromRoute]` | Tên trùng tham số trong route |
| Query | `[FromQuery]` | Kiểu đơn giản không có trong route |
| Header | `[FromHeader]` | Phải ghi rõ |
| Body (JSON) | `[FromBody]` | Kiểu phức tạp |
| Form | `[FromForm]` | File, form |
| DI | `[FromServices]` | Kiểu đã đăng ký |

Kiểu đặc biệt tự có: `HttpContext`, `ClaimsPrincipal`, `CancellationToken`, `IFormFile`. `[AsParameters]` gom nhiều tham số vào một record.

Route constraint: `{id:int}`, `{slug:alpha}`, `{page:int:min(1)}`.

## 3. Controller

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddControllers();
// ...
app.MapControllers();
```

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
[ApiController]
[Route("api/[controller]")]           // [controller] → "todos"
public class TodosController(AppDbContext db) : ControllerBase
{
    [HttpGet("{id:int}", Name = "GetTodoById")]
    [ProducesResponseType<Todo>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<Todo>> Get(int id, CancellationToken ct)
    {
        var todo = await db.Todos.FindAsync([id], ct);
        return todo is null ? NotFound() : todo;
    }

    [HttpPost]
    public async Task<ActionResult<Todo>> Create(CreateTodo dto, CancellationToken ct)
    {
        var todo = new Todo { Title = dto.Title };
        db.Todos.Add(todo);
        await db.SaveChangesAsync(ct);
        return CreatedAtRoute("GetTodoById", new { id = todo.Id }, todo);
    }
}
```

`[ApiController]` bật:

- Bắt buộc **attribute routing**.
- Tự trả 400 `ValidationProblemDetails` khi `ModelState` sai.
- Suy luận nguồn binding (`[FromBody]`, `[FromForm]`, `[FromRoute]`, `[FromQuery]`).
- Suy ra `multipart/form-data` cho file.
- Lỗi 4xx thành `ProblemDetails`.

Helper của `ControllerBase`: `Ok`, `CreatedAtRoute`, `CreatedAtAction`, `Accepted`, `NoContent`, `BadRequest`, `Unauthorized`, `Forbid`, `NotFound`, `Conflict`, `Problem`.

**Filter pipeline của MVC**: authorization → resource → (model binding) → action → exception → result.

## 4. Kiểu trả về

| Kiểu | Đặc điểm |
|---|---|
| Object cụ thể | Luôn 200 |
| `IActionResult` | Nhiều status, OpenAPI không biết kiểu body |
| `ActionResult<T>` | Nhiều status và vẫn khai báo kiểu |
| `IResult` (`Results.*`) | Minimal API |
| `TypedResults.*`, `Results<T1,T2>` | Kiểu rõ, test dễ, OpenAPI tự biết |

| Status | Khi nào |
|---|---|
| 200 / 201 / 204 | Thành công / tạo mới / không có body |
| 400 | Request sai |
| 401 / 403 | Chưa xác thực / không đủ quyền |
| 404 / 409 | Không có / xung đột |
| 500 | Lỗi server |

## 5. Validation

Controller: data annotations chạy tự động.

```csharp
public record CreateTodo([Required, StringLength(100)] string Title);
```

Minimal API (từ .NET 10) cần bật:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddValidation();
```

Sau đó data annotations trên tham số được kiểm tra trước khi vào endpoint, sai thì trả 400. .NET 11 thêm validation async và hỗ trợ localization. Thư viện ngoài phổ biến: FluentValidation.

Phân biệt **request validation** (định dạng, trả ngay) và **luật nghiệp vụ** (cần trạng thái hệ thống, đặt trong domain/service).

## 6. OpenAPI

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddOpenApi();

var app = builder.Build();
if (app.Environment.IsDevelopment())
    app.MapOpenApi();                 // /openapi/v1.json
```

Từ .NET 9, template không còn kèm Swashbuckle. Muốn giao diện thử API thì thêm Swagger UI hoặc Scalar trỏ vào tài liệu trên, chỉ nên bật ở môi trường phát triển. .NET 11 sinh OpenAPI 3.2 mặc định.

## 7. Chọn kiểu nào và tổ chức project

| | Minimal API | Controller |
|---|---|---|
| Code mẫu | Ít | Nhiều hơn |
| Native AOT | Hỗ trợ | Hạn chế |
| Filter, binding nâng cao, convention | Đủ dùng | Phong phú |
| Dự án cũ | | Đa số |

Kiến trúc 3 lớp thường gặp:

```
Shop.Api          ← controller/endpoint, DI, cấu hình (startup project)
Shop.Service      ← nghiệp vụ
Shop.Data         ← DbContext, repository
Shop.Migrations   ← migration (tùy chọn)
```

Phụ thuộc đi một chiều: Api → Service → Data. Đừng trả thẳng entity ra ngoài: dùng DTO.

Kiểm thử tích hợp bằng `WebApplicationFactory<Program>` (`Microsoft.AspNetCore.Mvc.Testing`).

## 8. Lỗi thường gặp

- ❌ Trả entity EF: lộ field nhạy cảm, vòng lặp khi serialize.
- ❌ Nhận entity làm input: **over-posting** (client set `IsAdmin`). ✅ DTO.
- ❌ Nhét nghiệp vụ vào controller.
- ❌ Luôn trả 200 kèm `{ "success": false }`.
- ❌ Không phân trang danh sách.
- ❌ Bỏ `CancellationToken`.

## 9. Câu hỏi phỏng vấn

> [!question]- Controller và ControllerBase?
> `Controller` thêm hỗ trợ view. API dùng `ControllerBase`.

> [!question]- IActionResult và ActionResult of T?
> Bản generic giữ được kiểu body cho OpenAPI và cho phép trả thẳng `T`.

> [!question]- ApiController làm gì?
> Auto 400, suy luận binding, bắt attribute routing, problem details.

> [!question]- Idempotent là gì?
> Gọi nhiều lần cho cùng hiệu ứng: GET, PUT, DELETE nên idempotent; POST thì không.

## Tham khảo

- [Minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis)
- [Web API với controller](https://learn.microsoft.com/en-us/aspnet/core/web-api/)
- [Parameter binding](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/parameter-binding)
- [OpenAPI](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/overview)
- [ASP.NET Core .NET 11](https://learn.microsoft.com/en-us/aspnet/core/release-notes/aspnetcore-11)

---

[← Pipeline](22-aspnetcore-pipeline.md) · [Bảo mật →](24-aspnetcore-security.md)
