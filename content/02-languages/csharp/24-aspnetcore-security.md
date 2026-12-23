---
title: Authentication và Authorization trong ASP.NET Core
status: done
---

# Authentication và Authorization trong ASP.NET Core

> [!summary] Tóm tắt 30 giây
> - **Authentication**: bạn là ai → tạo ra `ClaimsPrincipal`. **Authorization**: bạn được làm gì.
> - Cách xác thực được đăng ký thành **scheme** (cookie, JWT bearer...) do **handler** thực hiện.
> - Phân quyền theo role, claim, hoặc **policy** (requirement + handler).
> - JWT được **ký**, không được mã hóa: ai cũng đọc được payload.

Lý thuyết chung về xác thực xem [Authentication](../../04-backend/auth/01-authentication.md). Bài này tập trung vào cách làm trong ASP.NET Core.

## Mục lục

- [1. Claims](#1-claims)
- [2. Scheme và handler](#2-scheme-và-handler)
- [3. JWT](#3-jwt)
- [4. Authorization](#4-authorization)
- [5. Policy tùy chỉnh](#5-policy-tùy-chỉnh)
- [6. ASP.NET Core Identity](#6-aspnet-core-identity)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Claims

```mermaid
flowchart LR
    P["ClaimsPrincipal<br/>(người dùng)"] --> I1["ClaimsIdentity<br/>(một danh tính)"]
    I1 --> C1["Claim: name = an"]
    I1 --> C2["Claim: role = Admin"]
```

- **Claim**: một thông tin về chủ thể (cặp type, value).
- **ClaimsIdentity**: nhóm claim từ một nguồn, có `AuthenticationType`, `IsAuthenticated`.
- **ClaimsPrincipal**: chứa một hay nhiều identity; lấy qua `HttpContext.User` hoặc `User` trong controller.

```csharp
var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
var isAdmin = User.IsInRole("Admin");
```

## 2. Scheme và handler

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)   // scheme mặc định
    .AddJwtBearer(options => builder.Configuration.Bind("JwtSettings", options))
    .AddCookie(options => builder.Configuration.Bind("CookieSettings", options));
```

Thao tác trên handler (qua `HttpContext`):

| Thao tác | Ý nghĩa |
|---|---|
| `AuthenticateAsync` | Đọc request, dựng principal |
| `ChallengeAsync` | Chưa đăng nhập: trả 401 hoặc chuyển trang login |
| `ForbidAsync` | Đăng nhập rồi nhưng không đủ quyền: 403 |
| `SignInAsync` / `SignOutAsync` | Đăng nhập, đăng xuất (cookie) |

Không chỉ rõ scheme thì dùng scheme mặc định. `UseAuthentication` gọi `AuthenticateAsync` cho mỗi request.

| | Cookie | Bearer token |
|---|---|---|
| Gửi | Trình duyệt tự gửi | Header `Authorization: Bearer ...` |
| Rủi ro chính | CSRF | XSS đánh cắp token |
| Thu hồi | Dễ nếu có session phía server | Khó trước khi hết hạn |
| Hợp với | Web cùng site | API cho mobile, service |

## 3. JWT

Ba phần nối bằng dấu chấm: **header** (thuật toán, loại), **payload** (claims), **signature**.

```json
{ "Jwt": { "Issuer": "https://localhost:5000", "Audience": "shop-api" } }
```

Khóa ký **không** để trong `appsettings.json` được commit; dùng user secrets khi dev và secret manager ở production. HS256 cần khóa tối thiểu 256 bit.

```bash
dotnet user-secrets init
dotnet user-secrets set "Jwt:Key" "<chuoi-ngau-nhien-dai-toi-thieu-32-byte>"
```

Kiểm tra token bằng handler có sẵn:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!)),
        };
    });
```

Cấp token (`JsonWebTokenHandler`):

```csharp
string CreateToken(string userId, IConfiguration config)
{
    var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"]!));
    var descriptor = new SecurityTokenDescriptor
    {
        Issuer = config["Jwt:Issuer"],
        Audience = config["Jwt:Audience"],
        Subject = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId),
                                      new Claim(ClaimTypes.Role, "Admin")]),
        Expires = DateTime.UtcNow.AddMinutes(15),
        SigningCredentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256),
    };
    return new JsonWebTokenHandler().CreateToken(descriptor);
}
```

Access token ngắn hạn, kèm refresh token thu hồi được. Hệ thống nghiêm túc nên dùng identity provider theo OAuth 2.0 / OpenID Connect thay vì tự cấp token.

**Handler tự viết** khi cần cơ chế riêng (API key chẳng hạn): kế thừa `AuthenticationHandler<TOptions>`, cài `HandleAuthenticateAsync`.

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddAuthentication("ApiKey")
    .AddScheme<AuthenticationSchemeOptions, ApiKeyHandler>("ApiKey", _ => { });

public class ApiKeyHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger, UrlEncoder encoder, IApiKeyStore store)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue("X-Api-Key", out var key))
            return AuthenticateResult.NoResult();             // không phải việc của scheme này

        var owner = await store.FindOwnerAsync(key.ToString());
        if (owner is null) return AuthenticateResult.Fail("Invalid key");

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, owner)], Scheme.Name);
        return AuthenticateResult.Success(
            new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}
```

## 4. Authorization

```csharp
// Đoạn trích: lược using, app và type của ứng dụng.
app.MapGet("/admin", () => "ok").RequireAuthorization("AdminOnly");

[Authorize]                       // phải đăng nhập
public class AccountController : ControllerBase
{
    [HttpGet] public IActionResult Me() => Ok(User.Identity?.Name);

    [AllowAnonymous]
    [HttpPost("logout")] public IActionResult Logout() => NoContent();
}
```

Bắt buộc đăng nhập cho mọi endpoint không khai báo gì:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
    .AddPolicy("AdminOnly", p => p.RequireRole("Admin"))
    .AddPolicy("Employee", p => p.RequireClaim("EmployeeNumber"));
```

| Cách viết | Nghĩa |
|---|---|
| `[Authorize(Roles = "HR,Finance")]` | HR **hoặc** Finance |
| Hai dòng `[Authorize(Roles = ...)]` | Phải có **cả hai** |
| `RequireRole("A", "B")` | A hoặc B |
| `.RequireRole("A").RequireRole("B")` | A và B |

Role thực chất là claim có type `RoleClaimType`. Rải role trong attribute khó bảo trì; gom thành **policy**.

## 5. Policy tùy chỉnh

Policy gồm nhiều **requirement** (phải thỏa **tất cả**). Mỗi requirement có một hay nhiều **handler**: chỉ cần một handler `Succeed` và không handler nào `Fail`.

Ví dụ "admin hoặc chủ sở hữu" theo kiểu **resource-based**:

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddSingleton<IAuthorizationHandler, OwnerHandler>();
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("Owner", p => p.AddRequirements(new OwnerRequirement()));

public class OwnerRequirement : IAuthorizationRequirement;

public class OwnerHandler : AuthorizationHandler<OwnerRequirement, Order>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context, OwnerRequirement requirement, Order order)
    {
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (context.User.IsInRole("Admin") || order.OwnerId == userId)
            context.Succeed(requirement);
        return Task.CompletedTask;
    }
}
```

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
public async Task<IActionResult> Get(int id, [FromServices] IAuthorizationService auth)
{
    var order = await repo.FindAsync(id);
    if (order is null) return NotFound();

    var result = await auth.AuthorizeAsync(User, order, "Owner");
    return result.Succeeded ? Ok(order) : Forbid();
}
```

Luật đơn giản có thể viết bằng `RequireAssertion(ctx => ...)`. Cần request hiện tại trong handler thì inject `IHttpContextAccessor`, đừng `new HttpContextAccessor()`.

## 6. ASP.NET Core Identity

Quản lý user, mật khẩu (đã băm), role, claim, token, xác nhận email, đăng nhập ngoài, 2FA, passkey (từ .NET 10).

```csharp
// Đoạn trích: lược using, builder/app và type của ứng dụng.
builder.Services.AddIdentity<User, IdentityRole<int>>(o =>
    {
        o.Password.RequiredLength = 8;
        o.User.RequireUniqueEmail = true;
        o.Lockout.MaxFailedAccessAttempts = 5;
    })
    .AddEntityFrameworkStores<AppDbContext>()
    .AddDefaultTokenProviders();

public class User : IdentityUser<int>
{
    public string Name { get; set; } = "";
}

public class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<User, IdentityRole<int>, int>(options);
```

- **Manager** (`UserManager`, `SignInManager`, `RoleManager`): API nghiệp vụ.
- **Store**: lưu trữ; mặc định dùng EF Core, thay được bằng store riêng mà không sửa code gọi manager.

API cho SPA: `AddIdentityApiEndpoints<User>()` và `app.MapIdentityApi<User>()`.

## 7. Lỗi thường gặp

- ❌ Để mật khẩu hay dữ liệu nhạy cảm trong JWT.
- ❌ Tắt `ValidateIssuer`, `ValidateLifetime` cho "dễ chạy".
- ❌ Tự băm mật khẩu bằng SHA-256. ✅ `PasswordHasher` / Identity.
- ❌ Chỉ ẩn nút ở frontend mà server không kiểm tra.
- ❌ Chỉ kiểm role mà không kiểm quyền sở hữu dữ liệu (IDOR).
- ❌ Commit khóa ký.

## 8. Câu hỏi phỏng vấn

> [!question]- 401 và 403?
> 401: chưa xác thực. 403: đã xác thực nhưng không đủ quyền.

> [!question]- JWT có bí mật không?
> Không, chỉ chống sửa đổi nhờ chữ ký.

> [!question]- Role-based và policy-based?
> Role là một trường hợp của policy; policy diễn đạt được luật phức tạp và đổi ở một chỗ.

## Tham khảo

- [Authentication](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/)
- [Authorization](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/introduction)
- [Policy-based authorization](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/policies)
- [Identity](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/identity)
- [User secrets](https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets)

---

[← Xây API](23-aspnetcore-apis.md) · [Cấu hình và logging →](25-aspnetcore-config-logging.md)
