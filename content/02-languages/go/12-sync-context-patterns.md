---
title: "Go: sync, context, worker pool và race detector"
status: done
---

# Go: sync, context, worker pool và race detector

> [!summary] Tóm tắt 30 giây
> - **Data race**: hai goroutine truy cập cùng biến, ít nhất một bên ghi, không đồng bộ. Phải sửa, không có race "vô hại".
> - `sync.Mutex`, `RWMutex`, `WaitGroup`, `Once`, `Pool` và `sync/atomic` là công cụ đồng bộ cơ bản.
> - `context.Context` truyền **tín hiệu huỷ, deadline** và giá trị theo request; luôn là tham số đầu tiên tên `ctx`.
> - Giới hạn số goroutine bằng **worker pool** hoặc semaphore.
> - `go test -race` phát hiện race xảy ra khi chạy.

## Mục lục

- [1. Data race](#1-data-race)
- [2. Mutex và RWMutex](#2-mutex-và-rwmutex)
- [3. atomic](#3-atomic)
- [4. WaitGroup, Once, Cond, Pool, Map](#4-waitgroup-once-cond-pool-map)
- [5. context](#5-context)
- [6. Worker pool](#6-worker-pool)
- [7. Fan-out, errgroup, pipeline](#7-fan-out-errgroup-pipeline)
- [8. Race detector](#8-race-detector)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Data race

```go
// ❌ count++ là đọc - cộng - ghi: các goroutine đè lên nhau, kết quả thường < 1000
count := 0
var wg sync.WaitGroup
for range 1000 {
	wg.Go(func() { count++ })
}
wg.Wait()
```

Go Memory Model: chương trình không có data race hành xử như thể các goroutine xen kẽ tuần tự. Có race thì không đảm bảo gì: compiler được phép cache, sắp xếp lại; race trên interface, slice, string (nhiều word) có thể làm hỏng bộ nhớ.

Ba cách sửa: **mutex**, **atomic**, hoặc **chỉ một goroutine sở hữu dữ liệu** và giao tiếp qua channel ("Do not communicate by sharing memory; share memory by communicating").

## 2. Mutex và RWMutex

```go
package main

import (
	"fmt"
	"sync"
)

type Counter struct {
	mu sync.Mutex // bảo vệ m
	m  map[string]int
}

func NewCounter() *Counter { return &Counter{m: map[string]int{}} }

func (c *Counter) Inc(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.m[key]++
}

func (c *Counter) Get(key string) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.m[key]
}

func main() {
	c := NewCounter()
	var wg sync.WaitGroup
	for range 1000 {
		wg.Go(func() { c.Inc("a") })
	}
	wg.Wait()
	fmt.Println(c.Get("a")) // 1000
}
```

- Mutex **không reentrant**: `Lock` hai lần trong một goroutine là deadlock (khác `lock` của C#).
- Không copy struct chứa mutex; dùng pointer receiver.
- `RWMutex` cho nhiều reader hoặc một writer. Chỉ lợi khi đọc áp đảo và vùng găng đủ dài; nếu không, `Mutex` nhanh hơn. Không nâng cấp `RLock` thành `Lock` được, và không `RLock` lồng nhau (writer đang chờ sẽ chặn reader mới).
- Giữ lock ngắn; không gọi I/O hay gửi channel khi đang giữ lock.
- Nhiều lock thì luôn khoá theo **cùng một thứ tự** để tránh deadlock.
- Mutex Go có chế độ **starvation**: goroutine chờ quá 1 ms được trao lock trực tiếp.

## 3. atomic

```go
package main

import (
	"fmt"
	"sync"
	"sync/atomic"
)

type Config struct{ Version int }

func main() {
	var hits atomic.Int64
	var ready atomic.Bool
	var cfg atomic.Pointer[Config]
	cfg.Store(&Config{1})

	var wg sync.WaitGroup
	for range 500 {
		wg.Go(func() { hits.Add(1) })
	}
	wg.Wait()
	ready.Store(true)

	cfg.Store(&Config{2}) // thay nguyên bản: copy-on-write
	fmt.Println(hits.Load(), ready.Load(), cfg.Load().Version) // 500 true 2
	fmt.Println(hits.CompareAndSwap(500, 0), hits.Load())      // true 0
}
```

Atomic hợp với counter, cờ, hoán đổi con trỏ. Bất biến liên quan **nhiều biến** thì dùng mutex.

## 4. WaitGroup, Once, Cond, Pool, Map

```go
package main

import (
	"bytes"
	"fmt"
	"sync"
)

var bufPool = sync.Pool{New: func() any { return new(bytes.Buffer) }}

func render(name string) string {
	buf := bufPool.Get().(*bytes.Buffer)
	defer bufPool.Put(buf)
	buf.Reset() // object lấy ra có thể còn dữ liệu cũ
	buf.WriteString("hi " + name)
	return buf.String()
}

func main() {
	loadConfig := sync.OnceValue(func() string {
		fmt.Println("đang load") // đang load
		return "cfg"
	})
	fmt.Println(loadConfig()) // cfg
	fmt.Println(loadConfig()) // cfg

	var once sync.Once
	n := 0
	for range 3 {
		once.Do(func() { n++ })
	}
	fmt.Println(n) // 1

	fmt.Println(render("An")) // hi An

	var m sync.Map
	m.Store("a", 1)
	v, loaded := m.LoadOrStore("a", 2)
	fmt.Println(v, loaded) // 1 true
}
```

| Công cụ | Khi nào |
|---|---|
| `WaitGroup` | Chờ một nhóm goroutine |
| `Once`, `OnceFunc`, `OnceValue(s)` | Khởi tạo lười đúng một lần (panic được lặp lại cho lần gọi sau với `OnceFunc`/`OnceValue`; với `Once.Do` thì coi như đã chạy) |
| `Cond` | Chờ điều kiện; hiếm khi cần, channel thường rõ hơn |
| `Pool` | Tái sử dụng object tạm để giảm GC; object có thể bị bỏ bất kỳ lúc nào, không dùng làm connection pool |
| `Map` | Key ghi một lần đọc nhiều, hoặc tập key rời nhau giữa goroutine |

## 5. context

```mermaid
flowchart TD
    B["context.Background()"] --> R["request ctx"]
    R --> T["WithTimeout 2s"]
    T --> D["gọi DB"]
    T --> H["gọi HTTP khác"]
    R -. "client ngắt kết nối → huỷ cả nhánh" .-> T
```

Huỷ context cha thì mọi context con bị huỷ. Huỷ con không ảnh hưởng cha. Tương tự `CancellationToken` (C#) và `AbortSignal` (JS), kèm deadline và value.

```go
package main

import (
	"context"
	"errors"
	"fmt"
	"time"
)

func slowQuery(ctx context.Context, d time.Duration) (string, error) {
	select {
	case <-time.After(d):
		return "rows", nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

type ctxKey struct{} // kiểu riêng tránh đụng key giữa các package

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel() // LUÔN gọi để giải phóng timer

	v, err := slowQuery(ctx, time.Millisecond)
	fmt.Println(v, err) // rows <nil>

	_, err = slowQuery(ctx, time.Second)
	fmt.Println(err)                                      // context deadline exceeded
	fmt.Println(errors.Is(err, context.DeadlineExceeded)) // true

	c2, cancel2 := context.WithCancelCause(context.Background())
	cancel2(errors.New("shutting down"))
	fmt.Println(c2.Err())           // context canceled
	fmt.Println(context.Cause(c2)) // shutting down

	vctx := context.WithValue(context.Background(), ctxKey{}, "req-1")
	id, ok := vctx.Value(ctxKey{}).(string)
	fmt.Println(id, ok) // req-1 true
}
```

| Hàm | Ý nghĩa |
|---|---|
| `Background()` / `TODO()` | Gốc / "chưa biết dùng gì" |
| `WithCancel` | Huỷ thủ công |
| `WithTimeout`, `WithDeadline` | Tự huỷ theo thời gian |
| `WithCancelCause` | Kèm nguyên nhân |
| `WithValue` | Dữ liệu theo request (trace id, user), **không** dùng truyền tham số nghiệp vụ |
| `WithoutCancel` (1.21) | Giữ value nhưng tách khỏi việc huỷ |
| `AfterFunc` (1.21) | Chạy hàm khi context bị huỷ |

Quy ước: `ctx` là tham số đầu, không lưu vào struct, không truyền `nil`. Huỷ là **hợp tác**: code phải tự kiểm tra `ctx.Done()`/`ctx.Err()` hoặc gọi API nhận `ctx` (`QueryContext`, `NewRequestWithContext`).

## 6. Worker pool

Cố định N goroutine cùng đọc một channel việc.

```go
package main

import (
	"context"
	"fmt"
	"slices"
	"sync"
)

type Result struct {
	Input, Output int
}

func worker(ctx context.Context, jobs <-chan int, results chan<- Result) {
	for {
		select {
		case <-ctx.Done():
			return
		case j, ok := <-jobs:
			if !ok {
				return
			}
			select {
			case results <- Result{j, j * j}:
			case <-ctx.Done():
				return
			}
		}
	}
}

func process(ctx context.Context, inputs []int, n int) []Result {
	jobs := make(chan int)
	results := make(chan Result)

	var wg sync.WaitGroup
	for range n {
		wg.Go(func() { worker(ctx, jobs, results) })
	}

	go func() { // producer
		defer close(jobs)
		for _, in := range inputs {
			select {
			case jobs <- in:
			case <-ctx.Done():
				return
			}
		}
	}()

	go func() { // đóng results khi mọi worker xong
		wg.Wait()
		close(results)
	}()

	var out []Result
	for r := range results {
		out = append(out, r)
	}
	slices.SortFunc(out, func(a, b Result) int { return a.Input - b.Input })
	return out
}

func main() {
	fmt.Println(process(context.Background(), []int{3, 1, 2}, 2)) // [{1 1} {2 4} {3 9}]
}
```

```mermaid
flowchart LR
    P["producer"] -->|jobs| W1["worker 1"]
    P -->|jobs| W2["worker 2"]
    W1 -->|results| C["consumer"]
    W2 -->|results| C
```

Chọn N: việc CPU-bound khoảng `runtime.GOMAXPROCS(0)`; việc I/O theo giới hạn của hệ thống đích (connection pool, rate limit).

## 7. Fan-out, errgroup, pipeline

`golang.org/x/sync/errgroup` (không nằm trong stdlib) gom lỗi đầu tiên, huỷ context và giới hạn đồng thời:

```go
g, ctx := errgroup.WithContext(ctx)
g.SetLimit(10)
pages := make([]Page, len(urls))
for i, url := range urls {
	g.Go(func() error {
		p, err := fetch(ctx, url)
		if err != nil {
			return fmt.Errorf("fetch %s: %w", url, err)
		}
		pages[i] = p
		return nil
	})
}
if err := g.Wait(); err != nil {
	return nil, err
}
```

Bản chỉ dùng stdlib:

```go
package main

import (
	"context"
	"errors"
	"fmt"
	"sync"
)

func all(ctx context.Context, items []int, f func(context.Context, int) error) error {
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	var wg sync.WaitGroup
	for _, it := range items {
		wg.Go(func() {
			if err := f(ctx, it); err != nil {
				cancel(err) // chỉ nguyên nhân đầu tiên được giữ
			}
		})
	}
	wg.Wait()
	return context.Cause(ctx)
}

func main() {
	check := func(_ context.Context, n int) error {
		if n == 2 {
			return errors.New("item 2 lỗi")
		}
		return nil
	}
	fmt.Println(all(context.Background(), []int{1, 2, 3}, check)) // item 2 lỗi
	fmt.Println(all(context.Background(), []int{1, 3}, check))    // <nil>
}
```

`golang.org/x/sync/singleflight` gộp các lời gọi trùng key đang chạy, chống cache stampede.

## 8. Race detector

```bash
go test -race ./...
go run -race .
go build -race -o app .
```

```
WARNING: DATA RACE
Write at 0x... by goroutine 8:
  main.main.func1()
Previous read at 0x... by goroutine 7:
  ...
```

- Chỉ phát hiện race **thực sự xảy ra** trong lần chạy đó: cần test có tải đồng thời. Không báo dương tính giả.
- Tốn thêm khoảng 5–10× bộ nhớ và 2–20× thời gian: dùng trong CI và staging, hiếm khi ở production.
- Cần cgo; trên Windows phải có C compiler (mingw-w64) trong PATH.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `wg.Add(1)` bên trong goroutine | `Add` trước `go`, hoặc `wg.Go` |
| Truyền `sync.WaitGroup` theo giá trị | Truyền `*sync.WaitGroup` |
| Quên `cancel()` | `defer cancel()` |
| Tạo goroutine không giới hạn theo số request/phần tử | Worker pool, semaphore, `SetLimit` |
| Ghi biến `err` chung từ nhiều goroutine | Mỗi goroutine biến riêng, hoặc channel |
| `append` chung một slice | Ghi theo chỉ số, hoặc mutex |
| Sửa race bằng `time.Sleep` | Đồng bộ thật |

## 10. Câu hỏi phỏng vấn

> [!question]- Data race khác race condition?
> Data race là truy cập bộ nhớ không đồng bộ (race detector bắt được). Race condition là lỗi logic do thứ tự, ví dụ check-then-act với hai lần khoá riêng: không có data race nhưng vẫn sai.

> [!question]- `context` huỷ goroutine thế nào?
> Không huỷ. Nó đóng channel `Done()`; goroutine phải tự lắng nghe và return.

> [!question]- Vì sao phải gọi `cancel` dù đã có timeout?
> Để giải phóng timer và gỡ context con khỏi cha ngay khi xong việc, không đợi hết hạn.

> [!question]- Thiết kế crawler giới hạn 10 request đồng thời?
> Worker pool 10 goroutine hoặc semaphore 10, context có timeout, gom lỗi, mutex cho tập URL đã thăm.

## Tham khảo

- [Package sync](https://pkg.go.dev/sync)
- [Package context](https://pkg.go.dev/context)
- [Blog: Go Concurrency Patterns: Context](https://go.dev/blog/context)
- [Data Race Detector](https://go.dev/doc/articles/race_detector)

**Bài trước:** [Goroutine và channel](11-goroutines-channels.md) · **Bài tiếp:** [Scheduler, bộ nhớ và GC](13-scheduler-memory-gc.md)
