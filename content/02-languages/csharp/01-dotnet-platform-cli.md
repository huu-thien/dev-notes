---
title: .NET, CLR, SDK và CLI
status: done
---

# .NET, CLR, SDK và CLI

> [!summary] Tóm tắt 30 giây
> - **C#** là ngôn ngữ; **.NET** là nền tảng chạy nó (runtime + thư viện + công cụ).
> - Compiler C# (Roslyn) sinh ra **IL** nằm trong file `.dll`; **CLR** dịch IL sang mã máy lúc chạy (**JIT**) hoặc dịch trước khi phát hành (**Native AOT**).
> - **SDK** để viết và build, **runtime** chỉ để chạy.
> - Mọi việc hằng ngày làm được bằng lệnh `dotnet`: `new`, `build`, `run`, `test`, `publish`, `package add`.
> - Tại thời điểm viết (12/2026): **.NET 11** (STS, đi kèm C# 15) và **.NET 10** (LTS, đi kèm C# 14) đang được hỗ trợ.

## Mục lục

- [1. Các khái niệm hay bị nhầm](#1-các-khái-niệm-hay-bị-nhầm)
- [2. Từ mã C# đến mã máy](#2-từ-mã-c-đến-mã-máy)
- [3. Phiên bản và vòng đời hỗ trợ](#3-phiên-bản-và-vòng-đời-hỗ-trợ)
- [4. Chương trình đầu tiên](#4-chương-trình-đầu-tiên)
- [5. Solution, project, assembly, namespace](#5-solution-project-assembly-namespace)
- [6. CLI và NuGet](#6-cli-và-nuget)
- [7. Publish](#7-publish)
- [8. Quy ước viết code](#8-quy-ước-viết-code)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Các khái niệm hay bị nhầm

| Tên | Là gì |
|---|---|
| **.NET Framework** | Bản đầu tiên (2002), chỉ chạy trên Windows: WinForms, WPF, ASP.NET (1–4.x). Bản cuối là 4.8.x, chỉ còn được vá lỗi |
| **.NET Core** | Viết lại, đa nền tảng, mã nguồn mở (1.0 → 3.1) |
| **.NET** (5 trở đi) | Tên gộp của dòng .NET Core. Đây là thứ bạn nên dùng cho dự án mới |
| **.NET Standard** | Đặc tả API chung để một thư viện chạy được trên cả .NET Framework và .NET |
| **CLR** (CoreCLR) | Runtime: nạp assembly, JIT, garbage collector, exception, thread |
| **BCL** | Thư viện nền: `System.*`, collections, IO, networking... |
| **SDK** | Runtime + compiler + CLI + MSBuild + template |
| **ASP.NET Core / EF Core** | Framework web và ORM chạy trên .NET |

## 2. Từ mã C# đến mã máy

```mermaid
flowchart LR
    A[".cs"] -->|"Roslyn (csc)"| B["Assembly .dll<br/>IL + metadata"]
    B -->|"Chạy: CLR + JIT"| C["Mã máy"]
    B -->|"Publish: Native AOT"| D["File thực thi native"]
```

- **IL** (Intermediate Language) không phụ thuộc CPU. Cùng một `.dll` chạy được trên Windows, Linux, macOS nếu máy có runtime.
- **Metadata** mô tả mọi type và member trong assembly. Nhờ nó mà reflection hoạt động.
- **JIT** dịch từng method ở lần gọi đầu. **Tiered compilation**: dịch nhanh trước (ít tối ưu), method được gọi nhiều thì dịch lại với tối ưu cao. **Dynamic PGO** dùng số liệu lúc chạy để tối ưu lần dịch lại này.
- **ReadyToRun** dịch sẵn một phần sang native để khởi động nhanh hơn, vẫn giữ IL.
- **Native AOT** dịch toàn bộ lúc publish: khởi động nhanh, ít tốn bộ nhớ, không cần cài runtime. Đổi lại: hạn chế reflection động, không `Assembly.LoadFrom`, không sinh mã lúc chạy.

**Managed code** là code chạy dưới sự quản lý của CLR (tự thu hồi bộ nhớ, kiểm tra kiểu, kiểm tra biên mảng). **Unmanaged** là tài nguyên hay code nằm ngoài sự quản lý đó (file handle, socket, thư viện C gọi qua P/Invoke).

## 3. Phiên bản và vòng đời hỗ trợ

Mỗi tháng 11 có một bản .NET mới. Số chẵn là **LTS** (hỗ trợ 3 năm), số lẻ là **STS** (2 năm).

| .NET | C# mặc định | Phát hành | Loại | Hết hỗ trợ |
|---|---|---|---|---|
| 8 | 12 | 11/2023 | LTS | 10/11/2026 (đã hết) |
| 9 | 13 | 11/2024 | STS | 10/11/2026 (đã hết) |
| 10 | 14 | 11/2025 | LTS | 14/11/2028 |
| 11 | 15 | 11/2026 | STS | 14/11/2028 |

Phiên bản C# được chọn theo **target framework** của project (`net10.0` → C# 14). Đừng tự đặt `<LangVersion>` cao hơn mức framework hỗ trợ: cú pháp có thể biên dịch được nhưng thiếu kiểu trong runtime.

Runtime .NET 11 đáng chú ý: **Runtime Async** (runtime tự xử lý `async`, stack trace gọn hơn), xem [async/await](17-async-await.md).

## 4. Chương trình đầu tiên

```bash
dotnet new console -n Hello    # tạo project trong thư mục Hello
dotnet run --project Hello     # build rồi chạy
```

`Program.cs` dùng **top-level statements**: không cần viết `class Program` và `Main`, compiler tự sinh.

```csharp
var name = args.Length > 0 ? args[0] : "World";
Console.WriteLine($"Hello, {name}!"); // Hello, World!
```

Dạng đầy đủ tương đương:

```csharp
namespace Hello;

class Program
{
    static void Main(string[] args)
    {
        var name = args.Length > 0 ? args[0] : "World";
        Console.WriteLine($"Hello, {name}!");
    }
}
```

**File-based app** (từ .NET 10): chạy thẳng một file `.cs`, không cần project.

```csharp
#:package Humanizer@2.14.1

using Humanizer;

Console.WriteLine("hello world".Titleize());
```

```bash
dotnet run app.cs
```

Các directive `#:package`, `#:project`, `#:property` thay cho nội dung file `.csproj`. Từ .NET 11 có thêm `#:include` để tách nhiều file.

## 5. Solution, project, assembly, namespace

```
Shop.slnx                    ← solution: danh sách project
├── src/Shop.Api/
│   ├── Shop.Api.csproj      ← project: build ra 1 assembly
│   └── Program.cs
├── src/Shop.Domain/
└── tests/Shop.Tests/
```

- **Solution** (`.slnx` dạng XML gọn, là mặc định của `dotnet new sln` từ .NET 10; `.sln` là định dạng cũ): gom nhiều project.
- **Project** (`.csproj`): cấu hình build.
- **Assembly** (`.dll` / `.exe`): kết quả build, đơn vị phân phối. Mức truy cập `internal` tính theo assembly.
- **Namespace**: cách đặt tên logic, không nhất thiết trùng assembly hay thư mục (nhưng nên trùng).
- `bin/` chứa kết quả build, `obj/` chứa file trung gian. Không commit hai thư mục này.

`.csproj` điển hình:

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="Serilog" Version="4.0.0" />
    <ProjectReference Include="..\Shop.Domain\Shop.Domain.csproj" />
  </ItemGroup>
</Project>
```

- `ImplicitUsings`: tự thêm các `using` phổ biến (`System`, `System.Linq`, `System.Collections.Generic`...).
- `global using`: khai báo một lần cho cả project.
- `Directory.Build.props`: thuộc tính dùng chung cho mọi project bên dưới. `Directory.Packages.props`: quản lý version package tập trung (Central Package Management).

Namespace:

```csharp
namespace Shop.Orders;          // file-scoped: áp dụng cho cả file

using Json = System.Text.Json.JsonSerializer;  // alias
using static System.Math;                      // gọi Max(...) không cần Math.
```

## 6. CLI và NuGet

| Việc | Lệnh |
|---|---|
| Xem SDK, runtime đã cài | `dotnet --info` |
| Liệt kê template | `dotnet new list` |
| Tạo project | `dotnet new webapi -n Shop.Api` |
| Tạo solution, thêm project | `dotnet new sln -n Shop` rồi `dotnet sln add src/Shop.Api` |
| Khôi phục package | `dotnet restore` |
| Build | `dotnet build -c Release` |
| Chạy, tự nạp lại khi sửa | `dotnet watch run` |
| Test | `dotnet test` |
| Thêm package | `dotnet package add Serilog --version 4.0.0` |
| Xóa package | `dotnet package remove Serilog` |
| Thêm tham chiếu project | `dotnet reference add ../Shop.Domain/Shop.Domain.csproj` |
| Chạy tool không cần cài | `dnx <ten-tool>` |

> [!note]
> Dạng `dotnet package add` / `dotnet reference add` có từ .NET 10. Dạng cũ `dotnet add package` / `dotnet add reference` vẫn chạy.

`global.json` ghim phiên bản SDK cho repo để mọi máy build giống nhau:

```json
{ "sdk": { "version": "10.0.100", "rollForward": "latestFeature" } }
```

## 7. Publish

| Kiểu | Lệnh | Đặc điểm |
|---|---|---|
| Framework-dependent | `dotnet publish -c Release` | Nhỏ, máy đích phải cài runtime |
| Self-contained | `dotnet publish -c Release -r linux-x64 --self-contained` | Kèm runtime, to hơn |
| Single file | thêm `-p:PublishSingleFile=true` | Gộp thành một file |
| Native AOT | `<PublishAot>true</PublishAot>` | Native, khởi động nhanh |

**Trimming** cắt code không dùng tới. Code truy cập member bằng reflection có thể bị cắt mất, vì vậy hãy để ý cảnh báo trim khi publish.

## 8. Quy ước viết code

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| Class, struct, record, enum, method, property, event | PascalCase | `OrderService`, `GetTotal` |
| Interface | `I` + PascalCase | `IRepository` |
| Tham số, biến cục bộ | camelCase | `orderId` |
| Field private/internal | `_camelCase` | `_logger` |
| Field private static | `s_camelCase` | `s_instance` |
| Type parameter | `T` hoặc `TXxx` | `TKey` |
| Method async | hậu tố `Async` | `SaveAsync` |
| Bool | `Is`, `Has`, `Can` | `IsActive` |

- Method đặt tên bằng động từ; tên class, property bằng danh từ.
- Dấu ngoặc nhọn kiểu Allman (xuống dòng), thụt 4 space, mỗi dòng một câu lệnh, mỗi file một type chính.
- Dùng từ khóa `int`, `string` thay cho `Int32`, `String`.
- Dùng `var` khi kiểu đã rõ từ vế phải.
- Comment giải thích **vì sao**, không nhắc lại **làm gì**. API công khai dùng `///` (XML doc).
- Để `.editorconfig` và analyzer ép quy ước, đừng nhắc nhau bằng miệng.

## 9. Lỗi thường gặp

- ❌ Cài runtime trên máy dev rồi thắc mắc không có `dotnet build`. ✅ Cài **SDK**.
- ❌ Dùng `dotnet run` để chạy production. ✅ `dotnet publish` rồi chạy `dotnet Shop.Api.dll`.
- ❌ Dự án mới còn target phiên bản đã hết hỗ trợ (`net8.0`, `net9.0`). ✅ `net10.0` (LTS) hoặc `net11.0`.
- ❌ Commit `bin/`, `obj/`. ✅ `dotnet new gitignore`.

## 10. Câu hỏi phỏng vấn

> [!question]- CLR làm những gì?
> Nạp assembly, kiểm tra kiểu, JIT IL sang mã máy, quản lý bộ nhớ (GC), xử lý exception, quản lý thread và thread pool, cho phép gọi code unmanaged.

> [!question]- JIT khác AOT thế nào?
> JIT dịch lúc chạy nên khởi động chậm hơn nhưng tối ưu được theo CPU thật và số liệu runtime, hỗ trợ đầy đủ reflection. AOT dịch lúc publish: khởi động nhanh, ít bộ nhớ, nhưng bị hạn chế tính năng động.

> [!question]- Phân biệt namespace và assembly.
> Namespace là nhóm tên logic trong code. Assembly là file vật lý sau build. Một namespace có thể trải trên nhiều assembly và một assembly chứa nhiều namespace.

> [!question]- LTS và STS khác nhau gì?
> Khác thời gian hỗ trợ (3 năm so với 2 năm). Chất lượng phát hành như nhau.

## Tham khảo

- [Tổng quan .NET](https://learn.microsoft.com/en-us/dotnet/core/introduction)
- [Chính sách hỗ trợ .NET](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
- [.NET CLI](https://learn.microsoft.com/en-us/dotnet/core/tools/)
- [Coding conventions](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/coding-conventions)

---

Bài tiếp theo: [Kiểu dữ liệu và bộ nhớ →](02-types-and-memory.md)
