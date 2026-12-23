---
title: async, await và Task
status: done
---

# async, await và Task

> [!summary] Tóm tắt 30 giây
> - `async/await` giúp **không chặn thread** khi chờ IO; nó không tự tạo thread mới.
> - Method async chạy **đồng bộ** cho đến `await` đầu tiên chưa xong, rồi trả `Task` cho người gọi.
> - Phần sau `await` chạy tiếp trên `SynchronizationContext` đã bắt (UI) hoặc thread pool (ASP.NET Core, console).
> - Đừng `.Result` / `.Wait()`; đừng `async void` (trừ event handler).
> - Hủy bằng `CancellationToken`, hợp tác chứ không cưỡng bức.

## Mục lục

- [1. Vì sao cần bất đồng bộ](#1-vì-sao-cần-bất-đồng-bộ)
- [2. Task và ValueTask](#2-task-và-valuetask)
- [3. await hoạt động thế nào](#3-await-hoạt-động-thế-nào)
- [4. Tuần tự và đồng thời](#4-tuần-tự-và-đồng-thời)
- [5. Cancellation và timeout](#5-cancellation-và-timeout)
- [6. ConfigureAwait và deadlock](#6-configureawait-và-deadlock)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Async stream](#8-async-stream)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần bất đồng bộ

Chờ database hay HTTP mà giữ thread thì thread đó vô dụng suốt thời gian chờ. Server hết thread trước khi hết CPU.

| Loại việc | Cách |
|---|---|
| **IO-bound** (mạng, đĩa, DB) | `await` API async. Không thread nào bị chiếm trong lúc chờ |
| **CPU-bound** (tính toán nặng) | `await Task.Run(...)` ở app UI; `Parallel` khi chia nhỏ được |

Lịch sử: **APM** (`Begin/End`), **EAP** (event `Completed`), rồi **TAP** (`Task`, TPL từ .NET 4.0; `async/await` từ C# 5 / .NET 4.5). Code mới dùng TAP.

## 2. Task và ValueTask

`Task` đại diện một việc sẽ xong trong tương lai. Trạng thái chính: `Created` → `Running` / `WaitingForActivation` → `RanToCompletion`, `Faulted` hoặc `Canceled`.

```csharp
static async Task DoAsync() => await Task.Delay(10);          // không trả giá trị
static async Task<int> GetAsync() { await Task.Delay(10); return 42; }

Console.WriteLine(await GetAsync());   // 42
```

| Kiểu trả về | Dùng khi |
|---|---|
| `Task`, `Task<T>` | Mặc định |
| `ValueTask<T>` | Đường nóng, thường hoàn thành đồng bộ; **chỉ await một lần** |
| `void` | Chỉ event handler |
| `IAsyncEnumerable<T>` | Luồng dữ liệu |

Tạo task:

```csharp
var cpu = Task.Run(() => Enumerable.Range(1, 100).Sum());  // đẩy sang thread pool
Console.WriteLine(await cpu);                              // 5050

var done = Task.FromResult(1);           // đã xong sẵn
var ok = Task.CompletedTask;
var failed = Task.FromException(new InvalidOperationException());
```

`new Task(...)` rồi `Start()` và `Task.Factory.StartNew` là API mức thấp (gọi `Start` hai lần sẽ ném; `StartNew` không tự mở `Task<Task>`). Dùng `Task.Run`.

## 3. await hoạt động thế nào

```csharp
static async Task WorkAsync()
{
    Console.WriteLine("2");
    await Task.Delay(50);
    Console.WriteLine("4");
}

Console.WriteLine("1");
var t = WorkAsync();       // chạy đồng bộ tới await
Console.WriteLine("3");
await t;
// 1
// 2
// 3
// 4
```

```mermaid
sequenceDiagram
    participant C as Caller
    participant M as WorkAsync
    participant IO as Timer/IO
    C->>M: gọi
    M->>IO: bắt đầu chờ
    M-->>C: trả Task chưa xong
    C->>C: làm việc khác
    IO-->>M: xong
    M->>M: chạy phần còn lại
    M-->>C: Task hoàn thành
```

Compiler biến method thành **state machine**: biến cục bộ thành field, mỗi `await` là một trạng thái. `await` dùng được với mọi **awaitable** (có `GetAwaiter()`), không chỉ `Task`.

.NET 11 có **Runtime Async**: runtime tự xử lý việc tạm dừng thay cho state machine do compiler sinh, stack trace gọn và ít overhead hơn. Cách viết code và ngữ nghĩa không đổi.

## 4. Tuần tự và đồng thời

```csharp
// Tuần tự: ~2 giây
var a = await FetchAsync(1);
var b = await FetchAsync(2);

// Đồng thời: ~1 giây
var ta = FetchAsync(1);
var tb = FetchAsync(2);
var results = await Task.WhenAll(ta, tb);
Console.WriteLine(string.Join(",", results));   // 1,2

static async Task<int> FetchAsync(int id) { await Task.Delay(1000); return id; }
```

`WhenAll` trả kết quả theo **thứ tự truyền vào**. `await` chỉ ném exception đầu tiên; đủ danh sách ở `task.Exception.InnerExceptions`.

`WhenAny` trả về task **xong đầu tiên** (kể cả lỗi); phải `await` nó để lấy kết quả hay exception. Các task còn lại vẫn chạy, hãy hủy.

```csharp
var fast = Task.Delay(10).ContinueWith(_ => "fast");
var slow = Task.Delay(500).ContinueWith(_ => "slow");
var winner = await Task.WhenAny(fast, slow);
Console.WriteLine(await winner);   // fast
```

`Task.WhenEach` (.NET 9) xử lý theo thứ tự hoàn thành:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
await foreach (var task in Task.WhenEach(slow, fast))
    Console.WriteLine(await task);
// fast
// slow
```

Giới hạn số việc đồng thời:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
await Parallel.ForEachAsync(urls, new ParallelOptions { MaxDegreeOfParallelism = 4 },
    async (url, ct) => await http.GetStringAsync(url, ct));
```

> [!warning]
> `DbContext` không cho chạy song song hai truy vấn trên cùng instance.

`ContinueWith` là cách cũ; dùng `await`. Child task (`TaskCreationOptions.AttachedToParent`) hiếm khi cần.

## 5. Cancellation và timeout

```csharp
using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(100));

try
{
    await LongAsync(cts.Token);
}
catch (OperationCanceledException)
{
    Console.WriteLine("đã hủy");       // đã hủy
}

static async Task LongAsync(CancellationToken ct)
{
    for (var i = 0; i < 100; i++)
    {
        ct.ThrowIfCancellationRequested();
        await Task.Delay(20, ct);       // truyền token xuống
    }
}
```

- `CancellationTokenSource` phát lệnh (`Cancel`, `CancelAfter`); `CancellationToken` chỉ nhận.
- Code phải **tự kiểm tra**: `IsCancellationRequested` hoặc `ThrowIfCancellationRequested`.
- Liên kết nhiều token: `CancellationTokenSource.CreateLinkedTokenSource(a, b)`.
- Chỉ muốn thôi chờ (việc vẫn chạy): `await task.WaitAsync(TimeSpan.FromSeconds(5))` → `TimeoutException`.
- ASP.NET Core: nhận `CancellationToken` ở endpoint, nó bị hủy khi client ngắt kết nối.

## 6. ConfigureAwait và deadlock

Deadlock kinh điển trong WinForms, WPF, ASP.NET (Framework) — nơi có `SynchronizationContext` chỉ cho một thread:

```csharp
// trên UI thread
var text = GetAsync().Result;        // ❌ chặn UI thread

async Task<string> GetAsync()
{
    await Task.Delay(100);           // muốn quay lại UI thread → đang bị chặn
    return "x";
}
```

UI chờ task, task chờ UI: kẹt. Cách sửa: **async all the way** (`var text = await GetAsync();`).

`ConfigureAwait(false)` bảo không cần quay lại context:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
var data = await stream.ReadAsync(buffer).ConfigureAwait(false);
```

- **Thư viện** dùng chung: nên dùng.
- Code UI cần đụng control sau `await`: không dùng.
- **ASP.NET Core không có SynchronizationContext**, nên không deadlock kiểu này; nhưng `.Result` vẫn làm **cạn thread pool** (thread starvation).

.NET 8 có `ConfigureAwaitOptions` (ví dụ `SuppressThrowing`, `ForceYielding`).

## 7. Lỗi thường gặp

```csharp
// Đoạn trích: lược using, biến và type liên quan.
// ❌ async void: không await được, exception làm sập process
async void SaveBad() => await repo.SaveAsync();
// ✅
async Task SaveAsync() => await repo.SaveAsync();

// ❌ fire-and-forget: lỗi bị nuốt, scope DI đã đóng
_ = SendEmailAsync();
// ✅ đẩy vào hàng đợi cho BackgroundService

// ❌ lambda async trong Parallel.For: là async void, vòng lặp xong trước khi việc xong
Parallel.For(0, 10, async i => await Task.Delay(10));
// ✅
await Parallel.ForEachAsync(Enumerable.Range(0, 10), async (i, ct) => await Task.Delay(10, ct));

// ❌ List.ForEach(async ...) cũng là async void
// ❌ Task.Run bọc IO async trong server: tốn thread vô ích
```

- Quên `await`: compiler cảnh báo CS4014.
- `Thread.Sleep` trong async. ✅ `await Task.Delay`.
- Method chỉ chuyển tiếp task có thể `return` thẳng, nhưng nếu nằm trong `using` hay `try` thì **phải** `await`.

## 8. Async stream

```csharp
static async IAsyncEnumerable<int> CountAsync(
    [EnumeratorCancellation] CancellationToken ct = default)
{
    for (var i = 1; i <= 3; i++)
    {
        await Task.Delay(10, ct);
        yield return i;
    }
}

await foreach (var n in CountAsync())
    Console.Write(n);            // 123
```

Nhận từng phần tử ngay khi có, không phải chờ cả danh sách. `[EnumeratorCancellation]` thuộc `System.Runtime.CompilerServices`.

## 9. Câu hỏi phỏng vấn

> [!question]- await có tạo thread mới không?
> Không. Nó đăng ký continuation và trả quyền điều khiển cho người gọi.

> [!question]- Vì sao .Result có thể deadlock?
> Thread giữ context bị chặn, trong khi continuation cần chính context đó.

> [!question]- Concurrency và parallelism?
> Concurrency: nhiều việc cùng tiến triển. Parallelism: chạy thật sự cùng lúc trên nhiều nhân.

> [!question]- Task và Thread?
> Task là đơn vị công việc trừu tượng, thường chạy trên thread pool hoặc không cần thread (IO). Thread là tài nguyên của OS.

> [!question]- WhenAll có nhiều lỗi thì sao?
> `await` ném lỗi đầu; đọc `Exception.InnerExceptions` để lấy hết.

## Tham khảo

- [Asynchronous programming](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/)
- [Task-based Asynchronous Pattern](https://learn.microsoft.com/en-us/dotnet/standard/asynchronous-programming-patterns/task-based-asynchronous-pattern-tap)
- [ConfigureAwait FAQ](https://devblogs.microsoft.com/dotnet/configureawait-faq/)
- [Cancellation](https://learn.microsoft.com/en-us/dotnet/standard/threading/cancellation-in-managed-threads)

---

[← GC và Dispose](16-memory-gc-dispose-span.md) · [Đa luồng →](18-threading-concurrency.md)
