---
title: Đa luồng, lock, Parallel và Channel
status: done
---

# Đa luồng, lock, Parallel và Channel

> [!summary] Tóm tắt 30 giây
> - Nhiều thread cùng sửa một dữ liệu mà không đồng bộ là **race condition**.
> - Đồng bộ bằng `lock` (dùng `System.Threading.Lock` từ .NET 9), `Interlocked`, `SemaphoreSlim` (cho async), concurrent collections.
> - **Parallel / PLINQ** cho việc nặng CPU; `Parallel.ForEachAsync` cho nhiều việc IO có giới hạn.
> - **Channel** là hàng đợi producer–consumer bất đồng bộ.

## Mục lục

- [1. Thread và thread pool](#1-thread-và-thread-pool)
- [2. Race condition](#2-race-condition)
- [3. lock và Monitor](#3-lock-và-monitor)
- [4. Công cụ đồng bộ khác](#4-công-cụ-đồng-bộ-khác)
- [5. Concurrent collections](#5-concurrent-collections)
- [6. Parallel](#6-parallel)
- [7. PLINQ](#7-plinq)
- [8. Channel](#8-channel)
- [9. Deadlock](#9-deadlock)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Thread và thread pool

```csharp
var thread = new Thread(() => Console.WriteLine("worker")) { IsBackground = true };
thread.Start();
thread.Join();               // worker
```

Tạo thread tốn kém (stack mặc định khoảng 1 MB). **Thread pool** tái sử dụng thread; `Task.Run`, `Parallel`, continuation của `await` đều chạy trên đó. Thread **background** không giữ process sống.

Chặn thread pool bằng `.Result` hay `Thread.Sleep` hàng loạt gây **starvation**: request xếp hàng chờ thread.

## 2. Race condition

```csharp
var count = 0;
Parallel.For(0, 100_000, _ => count++);
Console.WriteLine(count);          // thường nhỏ hơn 100000, mỗi lần một khác
```

`count++` gồm đọc, cộng, ghi; hai thread xen kẽ làm mất cập nhật.

```csharp
var safe = 0;
Parallel.For(0, 100_000, _ => Interlocked.Increment(ref safe));
Console.WriteLine(safe);           // 100000
```

## 3. lock và Monitor

```csharp
public class Account
{
    private readonly Lock _gate = new();    // .NET 9 / C# 13
    private decimal _balance;

    public void Credit(decimal amount)
    {
        lock (_gate) _balance += amount;
    }

    public decimal Balance
    {
        get { lock (_gate) return _balance; }
    }
}
```

- Với `System.Threading.Lock`, `lock` dịch thành `using (_gate.EnterScope())`.
- Với object khác, dịch thành `Monitor.Enter` / `Monitor.Exit` trong `try/finally`.
- Lock **reentrant**: cùng thread vào lại được.
- ❌ Không lock `this`, `typeof(X)`, string: người ngoài cũng lock được.
- ❌ Không `await` trong `lock` (lỗi biên dịch).

Cần timeout:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
if (_gate.TryEnter(TimeSpan.FromSeconds(1)))
{
    try { /* ... */ }
    finally { _gate.Exit(); }
}
```

Với object thường: `Monitor.TryEnter(obj, timeout)`.

## 4. Công cụ đồng bộ khác

| Công cụ | Dùng khi |
|---|---|
| `Interlocked` | Một biến: tăng, cộng, `CompareExchange` |
| `Lock` / `Monitor` | Vùng găng ngắn, đồng bộ |
| `SemaphoreSlim` | Giới hạn N người vào; **dùng được với async** |
| `ReaderWriterLockSlim` | Đọc nhiều, ghi ít |
| `Mutex` | Đồng bộ **giữa các process** |
| `volatile` / `Volatile` | Đảm bảo nhìn thấy giá trị mới, không làm phép ghép nguyên tử |
| `Lazy<T>` | Khởi tạo một lần, thread safe |

```csharp
// Đoạn trích: các member này nằm trong một class (lược phần còn lại).
private static readonly SemaphoreSlim s_gate = new(1, 1);

static async Task RefreshAsync()
{
    await s_gate.WaitAsync();
    try { await Task.Delay(10); }
    finally { s_gate.Release(); }
}
```

`SemaphoreSlim` không reentrant.

## 5. Concurrent collections

| Kiểu | Ghi chú |
|---|---|
| `ConcurrentDictionary<K,V>` | `GetOrAdd`, `AddOrUpdate`, `TryRemove` |
| `ConcurrentQueue<T>`, `ConcurrentStack<T>` | FIFO, LIFO |
| `ConcurrentBag<T>` | Không thứ tự, hợp khi thread tự lấy đồ mình thêm |
| `BlockingCollection<T>` | Producer–consumer kiểu chặn thread |

```csharp
using System.Collections.Concurrent;

var hits = new ConcurrentDictionary<string, int>();
Parallel.For(0, 1000, _ => hits.AddOrUpdate("home", 1, (_, old) => old + 1));
Console.WriteLine(hits["home"]);   // 1000
```

> [!warning]
> Factory của `GetOrAdd` / `AddOrUpdate` **có thể chạy nhiều lần** khi tranh chấp. Việc đắt thì lưu `Lazy<T>` làm value. Nhiều thao tác rời rạc (`ContainsKey` rồi `TryAdd`) không nguyên tử khi gộp.

## 6. Parallel

```csharp
var squares = new int[5];
Parallel.For(0, 5, i => squares[i] = i * i);
Console.WriteLine(string.Join(",", squares));    // 0,1,4,9,16

Parallel.ForEach(new[] { "a", "b" }, s => Console.WriteLine(s));  // thứ tự không đảm bảo

Parallel.Invoke(
    () => Console.WriteLine("việc 1"),
    () => Console.WriteLine("việc 2"));          // thứ tự không đảm bảo
```

- **Data parallelism**: cùng thao tác trên nhiều phần tử (`For`, `ForEach`). **Task parallelism**: nhiều việc khác nhau (`Invoke`, `Task`).
- Lời gọi **chặn** tới khi mọi vòng xong.
- Dừng sớm: `state.Stop()` (dừng càng sớm càng tốt) hoặc `state.Break()` (vẫn chạy các index nhỏ hơn); kết quả `ParallelLoopResult`.

```csharp
var result = Parallel.For(0, 1000, (i, state) =>
{
    if (i == 10) state.Stop();
});
Console.WriteLine(result.IsCompleted);   // False
```

Hủy và giới hạn:

```csharp
// Đoạn trích: lược using, biến và type liên quan.
var options = new ParallelOptions
{
    MaxDegreeOfParallelism = Environment.ProcessorCount,
    CancellationToken = token,
};
```

Exception được gom vào `AggregateException`:

```csharp
try
{
    Parallel.Invoke(() => throw new InvalidOperationException("x"),
                    () => throw new ArgumentException("y"));
}
catch (AggregateException ae)
{
    Console.WriteLine(ae.Flatten().InnerExceptions.Count);  // 2
}
```

Tổng có biến cục bộ mỗi thread (ít tranh chấp):

```csharp
long total = 0;
Parallel.For(1, 101, () => 0L,
    (i, _, local) => local + i,
    local => Interlocked.Add(ref total, local));
Console.WriteLine(total);   // 5050
```

## 7. PLINQ

```csharp
var evens = Enumerable.Range(1, 20)
    .AsParallel()
    .AsOrdered()               // giữ thứ tự nguồn
    .Where(n => n % 2 == 0)
    .ToArray();
Console.WriteLine(evens.Length);   // 10
```

Toán tử: `AsSequential`, `AsUnordered`, `ForAll` (xử lý không gộp kết quả), `WithCancellation`, `WithDegreeOfParallelism` (mặc định theo số CPU, tối đa 512).

Chỉ có lợi khi mỗi phần tử tốn CPU đáng kể. Việc nhỏ thì overhead chia việc làm chậm hơn. Không dùng cho IO.

## 8. Channel

```csharp
using System.Threading.Channels;

var channel = Channel.CreateBounded<int>(capacity: 2);

var producer = Task.Run(async () =>
{
    for (var i = 1; i <= 5; i++)
        await channel.Writer.WriteAsync(i);    // đầy thì chờ (backpressure)
    channel.Writer.Complete();
});

var sum = 0;
await foreach (var item in channel.Reader.ReadAllAsync())
    sum += item;

await producer;
Console.WriteLine(sum);   // 15
```

Dùng làm hàng đợi nền trong một process (kèm `BackgroundService`). Cần bền vững qua restart thì dùng message broker.

`BoundedChannelFullMode`: `Wait`, `DropWrite`, `DropOldest`, `DropNewest`.

## 9. Deadlock

```csharp
// Thread 1: lock(a) → lock(b)
// Thread 2: lock(b) → lock(a)   ← chờ nhau mãi
```

Phòng:

1. Luôn lấy lock theo **cùng một thứ tự** (cách chính).
2. Giữ lock ngắn, không gọi code lạ (event, callback) khi đang giữ.
3. Dùng `TryEnter` với timeout để phát hiện và lùi lại.
4. Không trộn chặn đồng bộ với async, xem [deadlock trong async](17-async-await.md#6-configureawait-và-deadlock).

## 10. Lỗi thường gặp

- ❌ Dùng `List<T>`, `Dictionary` từ nhiều thread khi có ghi.
- ❌ Lock khi ghi nhưng không lock khi đọc.
- ❌ `Parallel` cho việc IO.
- ❌ Tự tạo `new Thread` cho việc ngắn.
- ❌ Nghĩ `volatile` làm `++` an toàn.

## 11. Câu hỏi phỏng vấn

> [!question]- lock hoạt động thế nào?
> Loại trừ tương hỗ: `Monitor.Enter/Exit` trong `try/finally`, hoặc `Lock.EnterScope` với kiểu `Lock`.

> [!question]- Vì sao không await được trong lock?
> Lock gắn với thread; sau `await` có thể ở thread khác. Dùng `SemaphoreSlim`.

> [!question]- Parallel.ForEach và Task.WhenAll?
> `Parallel` cho CPU-bound, chặn người gọi. `WhenAll` cho các việc async.

> [!question]- Deadlock cần điều kiện gì?
> Loại trừ tương hỗ, giữ và chờ, không tước đoạt, chờ vòng tròn. Phá một điều kiện là tránh được.

## Tham khảo

- [Managed threading](https://learn.microsoft.com/en-us/dotnet/standard/threading/)
- [lock statement](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/lock)
- [Parallel programming](https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/)
- [Channels](https://learn.microsoft.com/en-us/dotnet/core/extensions/channels)

---

[← async/await](17-async-await.md) · [File, stream, HTTP →](19-files-streams-http.md)
