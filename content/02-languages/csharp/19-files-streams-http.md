---
title: File, Stream, JSON và HttpClient
status: done
---

# File, Stream, JSON và HttpClient

> [!summary] Tóm tắt 30 giây
> - `File` / `Directory` / `Path` cho việc nhanh; **Stream** cho dữ liệu lớn, đọc từng phần.
> - `Stream.Read` có thể trả **ít hơn** yêu cầu; hết dữ liệu khi trả `0`.
> - JSON dùng `System.Text.Json`.
> - **Đừng** `new HttpClient()` cho mỗi request: dùng instance dùng chung hoặc `IHttpClientFactory`.

## Mục lục

- [1. Path, File, Directory, Drive](#1-path-file-directory-drive)
- [2. Stream](#2-stream)
- [3. Encoding và BOM](#3-encoding-và-bom)
- [4. JSON](#4-json)
- [5. Uri, DNS, Ping](#5-uri-dns-ping)
- [6. HttpClient](#6-httpclient)
- [7. Handler pipeline và IHttpClientFactory](#7-handler-pipeline-và-ihttpclientfactory)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Path, File, Directory, Drive

```csharp
var path = Path.Combine("data", "reports", "a.txt");   // đúng dấu phân cách mọi OS
Console.WriteLine(Path.GetFileName(path));                  // a.txt
Console.WriteLine(Path.GetFileNameWithoutExtension(path));  // a
Console.WriteLine(Path.GetExtension(path));                 // .txt
Console.WriteLine(Path.ChangeExtension("a.txt", ".md"));    // a.md

var dir = Path.GetDirectoryName(path);      // data/reports (dấu theo OS)
var full = Path.GetFullPath(path);          // đường dẫn tuyệt đối
var root = Path.GetPathRoot(full);
var random = Path.GetRandomFileName();
var temp = Path.GetTempFileName();          // TẠO file tạm rỗng
var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
```

```csharp
Directory.CreateDirectory("data");                 // có rồi thì không sao
File.WriteAllText("data/a.txt", "hello\n");        // tạo hoặc ghi đè
File.AppendAllText("data/a.txt", "world\n");
Console.WriteLine(File.ReadAllLines("data/a.txt").Length);   // 2
Console.WriteLine(File.Exists("data/a.txt"));                // True

File.Copy("data/a.txt", "data/b.txt", overwrite: true);
File.Move("data/b.txt", "data/c.txt", overwrite: true);
File.Delete("data/c.txt");

foreach (var file in Directory.EnumerateFiles("data", "*.txt", SearchOption.AllDirectories))
    Console.WriteLine(file);
var subDirs = Directory.GetDirectories("data");
Directory.Delete("data", recursive: true);
```

`Enumerate*` trả dần, `Get*` gom hết vào mảng.

```csharp
foreach (var drive in DriveInfo.GetDrives().Where(d => d.IsReady))
{
    Console.WriteLine($"{drive.Name} {drive.DriveType} {drive.DriveFormat}");
    Console.WriteLine($"{drive.AvailableFreeSpace}/{drive.TotalSize} byte");
}
```

Còn `VolumeLabel`, `TotalFreeSpace`.

> [!warning]
> Tên file từ người dùng có thể chứa `../` (path traversal). Dùng `Path.GetFileName` và kiểm tra đường dẫn đầy đủ nằm trong thư mục cho phép.

## 2. Stream

`Stream` là chuỗi byte đọc/ghi tuần tự: `FileStream`, `MemoryStream`, `NetworkStream`, `GZipStream`...

| Member | Ý nghĩa |
|---|---|
| `CanRead`, `CanWrite`, `CanSeek`, `CanTimeout` | Khả năng |
| `Length`, `Position`, `Seek` | Chỉ khi `CanSeek` |
| `Read`, `Write` (và bản `Async`) | Đọc ghi khối |
| `ReadByte`, `WriteByte` | Từng byte |
| `Flush` | Đẩy buffer xuống đích |

```csharp
await using var source = File.OpenRead("big.bin");
await using var target = File.Create("copy.bin");

var buffer = new byte[81920];
int read;
while ((read = await source.ReadAsync(buffer)) > 0)     // 0 = hết
    await target.WriteAsync(buffer.AsMemory(0, read));  // chỉ ghi phần đã đọc
```

Gọn hơn: `await source.CopyToAsync(target);`. Cần đúng N byte: `ReadExactlyAsync` (.NET 7).

```csharp
using var fs = new FileStream("a.bin", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read);
```

| `FileMode` | Hành vi |
|---|---|
| `Create` | Tạo mới hoặc ghi đè |
| `CreateNew` | Tạo mới, có rồi thì lỗi |
| `Open` | Mở, không có thì lỗi |
| `OpenOrCreate` | Mở hoặc tạo |
| `Truncate` | Mở và xóa nội dung |
| `Append` | Ghi nối cuối |

`FileShare` quy định người khác được mở đồng thời thế nào.

Văn bản dùng `StreamReader` / `StreamWriter`:

```csharp
await using (var w = new StreamWriter("log.txt", append: true))
    await w.WriteLineAsync("started");

using var r = new StreamReader("log.txt");
string? line;
while ((line = await r.ReadLineAsync()) is not null)
    Console.WriteLine(line);
```

Dữ liệu nhị phân: `BinaryReader` / `BinaryWriter`.

## 3. Encoding và BOM

BOM là vài byte đầu file đánh dấu encoding: UTF-8 `EF BB BF`, UTF-16 LE `FF FE`, UTF-16 BE `FE FF`, UTF-32 LE `FF FE 00 00`. Khi tự dò phải kiểm tra UTF-32 LE **trước** UTF-16 LE vì trùng 2 byte đầu.

`StreamReader` tự nhận BOM, mặc định UTF-8. `File.WriteAllText` ghi UTF-8 **không** BOM. UTF-7 đã lỗi thời và không an toàn.

## 4. JSON

```csharp
using System.Text.Json;

var options = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
var json = JsonSerializer.Serialize(new User(1, "An"), options);
Console.WriteLine(json);          // {"id":1,"name":"An"}

var user = JsonSerializer.Deserialize<User>(json, options);
Console.WriteLine(user!.Name);    // An

record User(int Id, string Name);
```

- Mặc định phân biệt hoa thường; `JsonSerializerDefaults.Web` thì camelCase và không phân biệt.
- Tái sử dụng `JsonSerializerOptions` (có cache bên trong).
- Source generator cho AOT: `[JsonSerializable(typeof(User))] partial class Ctx : JsonSerializerContext;`.

## 5. Uri, DNS, Ping

```csharp
var uri = new Uri("https://user@example.com:8080/a/b?q=1#top");
Console.WriteLine(uri.Scheme);        // https
Console.WriteLine(uri.Host);          // example.com
Console.WriteLine(uri.Port);          // 8080
Console.WriteLine(uri.AbsolutePath);  // /a/b
Console.WriteLine(uri.Query);         // ?q=1
Console.WriteLine(uri.Fragment);      // #top
```

```csharp
using System.Net;
using System.Net.NetworkInformation;

IPHostEntry entry = await Dns.GetHostEntryAsync("example.com");
foreach (var ip in entry.AddressList) Console.WriteLine(ip);

using var ping = new Ping();
var reply = await ping.SendPingAsync("example.com");
Console.WriteLine(reply.Status);      // Success nếu mạng cho phép ICMP
```

## 6. HttpClient

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
using System.Net.Http.Json;

static readonly HttpClient Http = new(new SocketsHttpHandler
{
    PooledConnectionLifetime = TimeSpan.FromMinutes(5),   // nhận DNS mới
})
{ BaseAddress = new Uri("https://api.example.com/"), Timeout = TimeSpan.FromSeconds(30) };

using var response = await Http.GetAsync("users/1", token);
Console.WriteLine((int)response.StatusCode);      // 200, 404...
Console.WriteLine(response.ReasonPhrase);
Console.WriteLine(response.IsSuccessStatusCode);
response.EnsureSuccessStatusCode();               // ném HttpRequestException nếu lỗi

var text = await response.Content.ReadAsStringAsync(token);
// hoặc ReadAsStreamAsync, ReadAsByteArrayAsync, ReadFromJsonAsync<User>

var user = await Http.GetFromJsonAsync<User>("users/1", token);
await Http.PostAsJsonAsync("users", new User(2, "Bo"), token);
```

Request tùy chỉnh và các loại body:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
using var request = new HttpRequestMessage(HttpMethod.Post, "login")
{
    Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["user"] = "an" }),
};
request.Headers.Add("X-Trace", "abc");
using var res = await Http.SendAsync(request, token);

var jsonBody = new StringContent("""{"a":1}""", Encoding.UTF8, "application/json");

var form = new MultipartFormDataContent
{
    { new StringContent("avatar"), "title" },
    { new StreamContent(File.OpenRead("a.png")), "file", "a.png" },
};
```

Tải file lớn: `GetAsync(url, HttpCompletionOption.ResponseHeadersRead)` rồi đọc stream, tránh buffer cả nội dung.

`WebClient` và `HttpWebRequest` đã lỗi thời (cảnh báo SYSLIB0014).

## 7. Handler pipeline và IHttpClientFactory

`HttpClient` đẩy request qua chuỗi `HttpMessageHandler`. Handler cuối (`SocketsHttpHandler`, mặc định từ .NET Core 2.1) làm việc mạng thật.

```mermaid
flowchart LR
    C[HttpClient] --> D1[Logging handler] --> D2[Retry handler] --> S[SocketsHttpHandler] --> N((Server))
```

```csharp
var client = new HttpClient(new LoggingHandler { InnerHandler = new SocketsHttpHandler() });

class LoggingHandler : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken ct)
    {
        Console.WriteLine($"--> {request.Method} {request.RequestUri}");
        var response = await base.SendAsync(request, ct);
        Console.WriteLine($"<-- {(int)response.StatusCode}");
        return response;
    }
}
```

Cấu hình handler: `AllowAutoRedirect`, `AutomaticDecompression`, `UseCookies`, `CookieContainer`.

Trong ASP.NET Core dùng factory: quản lý vòng đời handler, đặt tên hoặc typed client.

```csharp
// Đoạn trích: lược using, biến và type liên quan.
builder.Services.AddTransient<LoggingHandler>();
builder.Services.AddHttpClient<GitHubClient>(c =>
{
    c.BaseAddress = new Uri("https://api.github.com/");
    c.DefaultRequestHeaders.UserAgent.ParseAdd("dev-notes");
})
.AddHttpMessageHandler<LoggingHandler>()
.AddStandardResilienceHandler();    // package Microsoft.Extensions.Http.Resilience

public class GitHubClient(HttpClient http)
{
    public Task<Repo?> GetRepoAsync(string name, CancellationToken ct) =>
        http.GetFromJsonAsync<Repo>($"repos/{name}", ct);
}
```

## 8. Lỗi thường gặp

- ❌ `using var http = new HttpClient();` mỗi request: cạn socket.
- ❌ Coi `Read` trả ít hơn buffer là hết file.
- ❌ `ReadAllBytes` với file hàng GB.
- ❌ Nối đường dẫn bằng `+ "\\"`.
- ❌ Không đặt timeout, không truyền `CancellationToken`.
- ❌ Ghi xong không `Flush`/dispose rồi đọc thấy thiếu.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao không tạo HttpClient mỗi lần?
> Mỗi instance có pool connection riêng; dispose để lại socket `TIME_WAIT`, tải cao sẽ cạn cổng.

> [!question]- Stream có lợi gì?
> Xử lý dữ liệu lớn hơn RAM, bắt đầu xử lý trước khi có đủ.

> [!question]- DelegatingHandler dùng làm gì?
> Cross-cutting cho HTTP đi ra: logging, gắn token, retry.

## Tham khảo

- [File and stream I/O](https://learn.microsoft.com/en-us/dotnet/standard/io/)
- [System.Text.Json](https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/overview)
- [HttpClient guidelines](https://learn.microsoft.com/en-us/dotnet/fundamentals/networking/http/httpclient-guidelines)
- [IHttpClientFactory](https://learn.microsoft.com/en-us/dotnet/core/extensions/httpclient-factory)

---

[← Đa luồng](18-threading-concurrency.md) · [Reflection và source generator →](20-reflection-attributes-source-generators.md)
