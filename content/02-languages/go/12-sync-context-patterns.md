---
title: "Go: sync, context, worker pool và race detector"
status: done
---

# Go: sync, context, worker pool và race detector

> [!summary] Tóm tắt
> - **Data race**: hai goroutine truy cập cùng một biến, ít nhất một bên ghi, và không có quan hệ happens-before giữa chúng. Đây là lỗi của chương trình, không có race "vô hại": compiler và CPU được phép giả định không có race, nên kết quả có thể sai theo cách không thể đoán.
> - Ba cách sửa: **mutex** (`sync.Mutex`, `RWMutex`), **atomic** (`sync/atomic`) cho một biến đơn lẻ, hoặc **chỉ một goroutine sở hữu dữ liệu** và giao tiếp qua channel.
> - `context.Context` truyền **tín hiệu huỷ, deadline** và value theo request. Huỷ là cooperative: context chỉ đóng channel `Done()`, còn goroutine phải tự nhận ra và return.
> - Giới hạn số goroutine đồng thời bằng **worker pool** hoặc semaphore. Không mở goroutine không giới hạn theo số phần tử đầu vào.
> - `go test -race` phát hiện race thực sự xảy ra trong lần chạy đó, và cần cgo. Trên máy đã kiểm tra bài này không có gcc nên chưa chạy được race detector.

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
// ❌ count++ không phải một thao tác: nó là đọc, cộng, ghi.
// Các goroutine đè lên nhau, kết quả thường nhỏ hơn 1000.
count := 0
var wg sync.WaitGroup
for range 1000 {
	wg.Go(func() { count++ })
}
wg.Wait()
```

`count++` được compiler dịch thành ba bước: đọc giá trị vào thanh ghi, cộng 1, ghi lại vào bộ nhớ. Nếu hai goroutine cùng đọc `5` trước khi ai ghi, cả hai đều ghi `6`, và một lần tăng bị mất. Lỗi này không xảy ra mỗi lần, nên chương trình có thể chạy đúng nhiều lần rồi mới sai, và sai theo kiểu khó tái hiện.

Go Memory Model định nghĩa điều chương trình được phép giả định. Nếu chương trình không có data race, nó hành xử như thể các goroutine chạy xen kẽ theo một thứ tự tuần tự nào đó. Khi có race, không có gì được đảm bảo: compiler được phép giữ biến trong thanh ghi và không ghi ra bộ nhớ, sắp xếp lại các thao tác, và race trên các kiểu nhiều word như interface, slice hay string có thể làm hỏng cả pointer lẫn độ dài, dẫn tới đọc sai bộ nhớ.

Ba cách sửa tương ứng với ba cách tổ chức dữ liệu. Mutex khi nhiều goroutine cần đọc và ghi cùng một cấu trúc phức tạp. Atomic khi chỉ có một biến số hoặc một pointer cần cập nhật độc lập. Channel khi dữ liệu có thể được chuyển từ goroutine này sang goroutine khác, và mỗi thời điểm chỉ một goroutine giữ nó. Câu nổi tiếng của Go là "Do not communicate by sharing memory; share memory by communicating", tức là ưu tiên chuyển quyền sở hữu qua channel, nhưng thực tế mutex vẫn là công cụ đúng cho nhiều bài toán.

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

Mutex bảo vệ **dữ liệu**, không phải **đoạn code**. Mọi chỗ truy cập `m` đều phải giữ cùng một mutex. Ví dụ trên có `Inc` và `Get` đều khoá `mu`; nếu một hàm khác đọc `c.m` mà không khoá, race vẫn còn dù hai hàm trên đúng. Gắn mutex ngay cạnh dữ liệu nó bảo vệ, như trong struct, giúp người đọc thấy quan hệ đó.

Các quy tắc cần nhớ khi dùng mutex:

- Mutex **không reentrant**. Goroutine đã giữ `Lock` mà gọi `Lock` lần nữa sẽ block mãi, tức là deadlock. Điều này khác với `lock` trong C#, nơi cùng một luồng được khoá lại nhiều lần.
- Không copy struct chứa mutex. Mutex là một giá trị có trạng thái; copy nó tạo ra một mutex khác đang ở trạng thái đã khoá hoặc chưa khoá một cách sai. Dùng receiver là pointer. `go vet` có kiểm tra lỗi này.
- `RWMutex` cho phép nhiều reader giữ `RLock` cùng lúc, nhưng writer `Lock` thì độc quyền. Nó chỉ có lợi khi đọc áp đảo và vùng được khoá đủ dài để chi phí quản lý reader đáng kể. Nếu không, `Mutex` thường nhanh hơn. Hai lưu ý nữa: không thể nâng `RLock` thành `Lock` (phải `RUnlock` trước), và không `RLock` lồng nhau: nếu có một writer đang chờ, nó chặn reader mới, và reader đã giữ lock sẽ chờ writer, tạo deadlock.
- Giữ lock trong thời gian ngắn. Không gọi I/O, không gửi channel, không gọi callback do người khác cung cấp khi đang giữ lock, vì những thao tác đó có thể block lâu và kéo theo mọi goroutine khác đang chờ lock.
- Nếu một hàm cần hai lock, luôn lấy chúng theo cùng một thứ tự trên toàn bộ chương trình. Hai goroutine lấy hai lock theo thứ tự ngược nhau là cách kinh điển để deadlock.

Mutex của Go có hai chế độ. Ở chế độ bình thường, goroutine vừa được đánh thức có thể cạnh tranh lock với goroutine mới đến, và goroutine mới thường thắng vì đã nằm sẵn trên CPU. Nếu một goroutine chờ quá 1 ms, mutex chuyển sang chế độ **starvation**: lock được trao trực tiếp cho người đang chờ đầu tiên, để không có goroutine nào bị đói mãi.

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

	cfg.Store(&Config{2}) // thay cả pointer: đọc cũ vẫn an toàn vì Config không bị sửa tại chỗ
	fmt.Println(hits.Load(), ready.Load(), cfg.Load().Version) // 500 true 2
	fmt.Println(hits.CompareAndSwap(500, 0), hits.Load())      // true 0
}
```

Atomic thực hiện một thao tác đọc-sửa-ghi thành một bước không thể bị chen ngang. Trên x86 và ARM, điều này dựa vào các lệnh CPU như `LOCK XADD` hoặc `LDXR/STXR`. `CompareAndSwap(old, new)` ghi `new` chỉ khi giá trị hiện tại vẫn là `old`, và trả về việc đã ghi hay chưa. Đây là nền tảng của mọi cấu trúc lock-free: đọc, tính giá trị mới, thử ghi bằng CAS, nếu thất bại thì lặp lại.

Hai kiểu trong ví dụ trên tiêu biểu cho các cách dùng atomic. `atomic.Int64` và `atomic.Bool` là counter và cờ. `atomic.Pointer[Config]` cho phép hoán đổi toàn bộ cấu hình một cách nguyên tử. Cách này đi theo mẫu **copy-on-write**: không sửa struct đang được chia sẻ, mà tạo bản mới rồi thay pointer. Goroutine đang đọc bản cũ vẫn dùng được, và không cần khoá khi đọc.

Atomic chỉ bảo vệ **một** biến. Nếu bất biến liên quan đến nhiều biến, ví dụ `count` và `total` phải luôn cập nhật cùng nhau, atomic riêng lẻ không đủ, vì giữa hai lệnh atomic goroutine khác có thể nhìn thấy trạng thái trung gian. Trường hợp đó dùng mutex.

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
	buf.Reset() // buffer lấy ra có thể còn dữ liệu của lần dùng trước
	buf.WriteString("hi " + name)
	return buf.String()
}

func main() {
	loadConfig := sync.OnceValue(func() string {
		fmt.Println("đang load") // đang load
		return "cfg"
	})
	fmt.Println(loadConfig()) // cfg
	fmt.Println(loadConfig()) // cfg, không load lại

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

`sync.Once` đảm bảo hàm chỉ chạy một lần, dù nhiều goroutine gọi đồng thời. Các goroutine đến sau sẽ block đến khi lần chạy đầu tiên kết thúc, rồi thoát ngay. `OnceFunc` và `OnceValue` (Go 1.21) bọc việc này quanh một hàm và trả về hàm đã bọc, rất tiện để khởi tạo lười một giá trị đắt. Khác biệt về panic: với `Once.Do`, nếu hàm panic thì coi như đã chạy xong, các lần sau không chạy lại và không báo lỗi. Với `OnceFunc` và `OnceValue`, panic được ném lại mỗi lần gọi sau.

`sync.Pool` cho phép tái sử dụng object tạm để giảm áp lực lên garbage collector. Pool có thể xoá object bất cứ lúc nào, đặc biệt là trong mỗi chu kỳ GC, nên không được dùng nó để giữ tài nguyên có vòng đời (connection, file). Vì object lấy ra có thể còn dữ liệu cũ, luôn reset trước khi dùng, như `buf.Reset()` trong ví dụ.

`sync.Map` phù hợp khi key được ghi một lần rồi đọc rất nhiều lần, hoặc khi mỗi goroutine làm việc với một tập key riêng. Với mẫu đọc-ghi xen kẽ thông thường, `map` có mutex thường nhanh hơn và dễ suy luận hơn. Đây là điểm nhiều người hiểu nhầm: `sync.Map` không phải là map an toàn luôn luôn nhanh hơn.

| Công cụ | Khi nào dùng |
|---|---|
| `WaitGroup` | chờ một nhóm goroutine kết thúc |
| `Once`, `OnceFunc`, `OnceValue`, `OnceValues` | khởi tạo lười đúng một lần |
| `Cond` | chờ một điều kiện trên trạng thái được mutex bảo vệ; hiếm khi cần, channel thường rõ hơn |
| `Pool` | tái sử dụng object tạm để giảm cấp phát; object có thể bị xoá bất kỳ lúc nào, không dùng làm connection pool |
| `Map` | key ghi một lần đọc nhiều, hoặc tập key rời nhau giữa các goroutine |

## 5. context

Một request HTTP thường gọi nhiều thứ: database, service khác, cache. Nếu client ngắt kết nối, mọi thao tác đó vô nghĩa và nên dừng. `context` là cách truyền tín hiệu này xuống toàn bộ cây lời gọi mà không phải thêm tham số vào từng hàm theo cách riêng.

```mermaid
flowchart TD
    B["context.Background()"] --> R["request ctx"]
    R --> T["WithTimeout 2s"]
    T --> D["gọi DB"]
    T --> H["gọi HTTP khác"]
    R -. "client ngắt kết nối → huỷ cả nhánh" .-> T
```

Context tạo thành một cây. Huỷ một context thì đóng channel `Done()` của nó và của mọi context con, nên toàn bộ nhánh được thông báo. Huỷ một context con không ảnh hưởng đến cha. Cơ chế này tương tự `CancellationToken` trong C# và `AbortSignal` trong JavaScript, nhưng có thêm deadline và value.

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

type ctxKey struct{} // kiểu riêng: không thể trùng key với package khác

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel() // LUÔN gọi, kể cả khi đã có timeout, để giải phóng timer

	v, err := slowQuery(ctx, time.Millisecond)
	fmt.Println(v, err) // rows <nil>

	_, err = slowQuery(ctx, time.Second)
	fmt.Println(err)                                      // context deadline exceeded
	fmt.Println(errors.Is(err, context.DeadlineExceeded)) // true

	c2, cancel2 := context.WithCancelCause(context.Background())
	cancel2(errors.New("shutting down"))
	fmt.Println(c2.Err())          // context canceled
	fmt.Println(context.Cause(c2)) // shutting down

	vctx := context.WithValue(context.Background(), ctxKey{}, "req-1")
	id, ok := vctx.Value(ctxKey{}).(string)
	fmt.Println(id, ok) // req-1 true
}
```

Hàm `slowQuery` minh hoạ đúng quy ước: nó không tự biết context bị huỷ, mà phải đưa `ctx.Done()` vào `select` cùng với công việc của mình. Nếu công việc là một lời gọi thư viện, thư viện đó phải nhận `ctx` (ví dụ `db.QueryContext`). Đó là lý do huỷ được gọi là **hợp tác**: `cancel()` không làm gì với goroutine, nó chỉ đóng channel, và việc dừng là trách nhiệm của code bên trong.

Khi deadline hết, `ctx.Err()` trả về `context.DeadlineExceeded`, nên bạn kiểm tra bằng `errors.Is`. `WithCancelCause` (Go 1.20) thêm lý do huỷ, lấy bằng `context.Cause`. Điều này hữu ích khi cần phân biệt "bị huỷ vì client ngắt" với "bị huỷ vì server đang tắt" mà không cần thêm tham số.

`WithValue` gắn dữ liệu theo request như trace id hay thông tin người dùng đã xác thực. Không dùng nó để truyền tham số nghiệp vụ: đó làm hàm phụ thuộc vào thứ không nhìn thấy trong chữ ký. Key nên là kiểu riêng như `ctxKey{}` để tránh đụng key với package khác (dùng `string` làm key sẽ dễ trùng).

| Hàm | Ý nghĩa |
|---|---|
| `Background()` / `TODO()` | gốc của cây; `TODO` là chỗ tạm khi chưa biết truyền gì |
| `WithCancel` | huỷ thủ công |
| `WithTimeout`, `WithDeadline` | tự huỷ theo thời gian |
| `WithCancelCause` (1.20) | huỷ kèm nguyên nhân |
| `WithValue` | dữ liệu theo request |
| `WithoutCancel` (1.21) | giữ value nhưng tách khỏi việc huỷ, dùng cho công việc cần chạy nốt sau khi request kết thúc |
| `AfterFunc` (1.21) | chạy một hàm khi context bị huỷ |

Quy ước: `ctx` là tham số đầu tiên, không lưu vào struct, không truyền `nil` (dùng `context.TODO()` nếu chưa rõ), và luôn gọi `cancel` để giải phóng tài nguyên ngay khi xong việc. Gọi `cancel` sớm không phải là lỗi; không gọi là rò rỉ timer và node trong cây context.

## 6. Worker pool

Worker pool cố định số goroutine xử lý. Producer đưa việc vào channel `jobs`, các worker lấy việc ra, và kết quả đi vào channel `results`. Số worker không phụ thuộc số việc, nên bộ nhớ và số kết nối tới hệ thống đích có giới hạn rõ ràng.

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
			if !ok { // jobs đã đóng và rỗng: không còn việc
				return
			}
			select { // gửi kết quả cũng phải lắng nghe ctx, nếu không có thể kẹt mãi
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

	go func() { // đóng results khi mọi worker đã thoát
		wg.Wait()
		close(results)
	}()

	var out []Result
	for r := range results {
		out = append(out, r)
	}
	// Worker chạy song song nên thứ tự kết quả không cố định; sắp xếp để kết quả ổn định.
	slices.SortFunc(out, func(a, b Result) int { return a.Input - b.Input })
	return out
}

func main() {
	fmt.Println(process(context.Background(), []int{3, 1, 2}, 2)) // [{1 1} {2 4} {3 9}]
}
```

Ai đóng channel nào được quy định rõ. `jobs` được đóng bởi producer, vì producer biết khi nào hết việc. `results` được đóng bởi một goroutine riêng sau `wg.Wait()`, vì có nhiều worker cùng gửi vào nó, và không worker nào biết mình có phải người cuối cùng không. Nếu worker tự đóng `results`, worker khác gửi tiếp sẽ panic. Thứ tự đóng này là điều kiện để vòng `for r := range results` kết thúc.

Hai `select` lồng với `ctx.Done()` là phần dễ bỏ sót. Nếu consumer đã dừng đọc `results` vì huỷ, worker đang `results <- ...` sẽ block mãi, và `wg.Wait()` không bao giờ trả về. Thêm nhánh `ctx.Done()` cho mọi thao tác gửi hoặc nhận là cách làm cho pool thoát được khi có huỷ.

```mermaid
flowchart LR
    P["producer"] -->|jobs| W1["worker 1"]
    P -->|jobs| W2["worker 2"]
    W1 -->|results| C["consumer"]
    W2 -->|results| C
```

Chọn N: với việc CPU-bound, khoảng `runtime.GOMAXPROCS(0)` là hợp lý, vì thêm worker không làm nhanh hơn khi đã đủ CPU song song. Với việc I/O, số worker nên theo giới hạn của hệ thống đích, như kích thước connection pool hoặc rate limit của API bên ngoài, vì worker chờ I/O không tốn CPU nhưng vẫn chiếm slot kết nối.

## 7. Fan-out, errgroup, pipeline

Fan-out là khi nhiều goroutine cùng làm việc trên những phần tử độc lập. Vấn đề thực tế là gom lỗi và dừng sớm: khi một việc thất bại, các việc còn lại thường không cần chạy tiếp. `golang.org/x/sync/errgroup` (không nằm trong stdlib) làm đúng việc này: nó lấy lỗi đầu tiên, huỷ context chung, và có thể giới hạn số goroutine đồng thời.

```go
// Đoạn minh hoạ, không biên dịch độc lập: cần fetch, Page, urls và ctx từ ngữ cảnh gọi.
g, ctx := errgroup.WithContext(ctx)
g.SetLimit(10)
pages := make([]Page, len(urls))
for i, url := range urls {
	g.Go(func() error {
		p, err := fetch(ctx, url)
		if err != nil {
			return fmt.Errorf("fetch %s: %w", url, err)
		}
		pages[i] = p // mỗi goroutine ghi một ô riêng nên không cần khoá
		return nil
	})
}
if err := g.Wait(); err != nil {
	return nil, err
}
```

`SetLimit(10)` là giới hạn đồng thời: `g.Go` block khi đã có 10 goroutine đang chạy, nên không bao giờ có hơn 10 request cùng lúc. Lỗi đầu tiên huỷ `ctx`, và các `fetch` còn lại nhận được huỷ qua context nếu chúng dùng nó đúng cách.

Bản dùng stdlib, chỉ với `context` và `sync`, cho cùng ý tưởng:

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
				cancel(err) // chỉ lỗi đầu tiên được giữ làm cause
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

`WithCancelCause` chỉ ghi nhận lần huỷ **đầu tiên**, nên `context.Cause(ctx)` trả về đúng lỗi gây ra việc dừng. `defer cancel(nil)` đảm bảo context được giải phóng khi hàm trả về, kể cả khi không có lỗi. Nếu không có lỗi, `Cause` trả về `nil` vì không có lần huỷ nào với lý do khác.

`golang.org/x/sync/singleflight` giải quyết một vấn đề khác: nhiều request cùng hỏi một key khi cache vừa hết hạn sẽ cùng gọi xuống database, gây **cache stampede**. `singleflight` gộp các lời gọi trùng key đang chạy thành một, và mọi người chờ đều nhận cùng kết quả.

## 8. Race detector

Race detector là công cụ dynamic analysis, được tích hợp vào toolchain. Nó theo dõi mọi lần đọc và ghi vào bộ nhớ trong lúc chương trình chạy, và ghi lại thời điểm logic (vector clock) của từng goroutine để biết hai thao tác có happens-before với nhau hay không. Nếu hai truy cập không có quan hệ đó và ít nhất một là ghi, nó báo race.

```bash
go test -race ./...
go run -race .
go build -race -o app .
```

Đầu ra khi phát hiện race có dạng:

```
WARNING: DATA RACE
Write at 0x... by goroutine 8:
  main.main.func1()
Previous read at 0x... by goroutine 7:
  ...
```

Ba đặc điểm cần nắm:

- Chỉ phát hiện race **thực sự xảy ra** trong lần chạy đó. Nếu test không tạo ra tải đồng thời hay không đi qua đoạn code có race, nó không báo. Vì vậy test có race detector nên chạy với nhiều goroutine và nhiều lần lặp.
- Đây là công cụ về cơ bản không báo dương tính giả: nếu nó báo race, thì trong lần chạy đó có hai truy cập không đồng bộ thật sự.
- Chi phí lớn. Theo tài liệu race detector, nó tốn thêm khoảng 5 đến 10 lần bộ nhớ và 2 đến 20 lần thời gian chạy. Vì vậy hợp lý nhất là bật trong CI và staging, và hiếm khi bật ở production.

Race detector cần cgo, nên trên Windows phải có C compiler (ví dụ mingw-w64) trong PATH. Khi thử trên máy có Go 1.25.4 nhưng không có gcc, lệnh `go run -race` in ra `go: -race requires cgo; enable cgo by setting CGO_ENABLED=1` và không chạy chương trình. Bài này vì vậy chưa kiểm chứng đầu ra cảnh báo trên máy đó; đoạn trích đầu ra ở trên là dạng tham khảo từ tài liệu, không phải kết quả đã chạy.

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| `wg.Add(1)` bên trong goroutine | gọi `Add` trước câu lệnh `go`, hoặc dùng `wg.Go` | `Wait` có thể return trước khi goroutine kịp đăng ký |
| Truyền `sync.WaitGroup` theo giá trị | truyền `*sync.WaitGroup` | copy tạo bộ đếm riêng, `Done` không ảnh hưởng bản gốc |
| Quên `cancel()` | `defer cancel()` ngay sau khi tạo | rò rỉ timer và node trong cây context |
| Tạo goroutine không giới hạn theo số request hoặc số phần tử | worker pool, semaphore, `SetLimit` | bộ nhớ và số kết nối tăng theo đầu vào |
| Ghi biến `err` chung từ nhiều goroutine | mỗi goroutine có biến riêng, hoặc gửi lỗi qua channel | đó là data race |
| `append` vào cùng một slice từ nhiều goroutine | ghi theo chỉ số đã cấp sẵn, hoặc dùng mutex | `append` có thể cấp backing array mới và làm mất ghi của goroutine khác |
| Sửa race bằng `time.Sleep` | đồng bộ thật bằng WaitGroup, channel, mutex | sleep chỉ đổi thời điểm xảy ra race, không loại bỏ nó |

## 10. Câu hỏi phỏng vấn

> [!question]- Data race khác race condition như thế nào?
> Data race là truy cập bộ nhớ không đồng bộ, tức hai truy cập không có happens-before và ít nhất một là ghi. Race detector bắt được loại này. Race condition là lỗi logic do thứ tự thực thi: ví dụ kiểm tra "chưa có" rồi mới ghi, với hai lần khoá riêng biệt. Mỗi lần truy cập có khoá nên không có data race, nhưng chương trình vẫn sai vì khoảng giữa hai lần khoá. Race detector không bắt được race condition.

> [!question]- `context` huỷ goroutine như thế nào?
> Không huỷ trực tiếp. `cancel` chỉ đóng channel `Done()` và cập nhật `Err()`. Goroutine phải tự lắng nghe `Done()` trong `select` hoặc kiểm tra `ctx.Err()` định kỳ, rồi return. Nếu nó không làm vậy, nó vẫn chạy tiếp.

> [!question]- Vì sao phải gọi `cancel` dù đã có timeout?
> Context với timeout giữ một timer và một node trong cây context của cha. Gọi `cancel` ngay khi xong việc giải phóng hai thứ này, không phải đợi đến khi timeout hết. Trong một service có hàng nghìn request mỗi giây, việc này khác biệt rõ rệt.

> [!question]- Thiết kế crawler giới hạn 10 request đồng thời?
> Worker pool 10 goroutine, hoặc `errgroup` với `SetLimit(10)`. Dùng context có timeout để mọi request dừng khi cần. Lỗi được gom bằng `errgroup` hoặc `WithCancelCause`. Tập URL đã thăm được bảo vệ bằng mutex, vì nhiều worker cùng kiểm tra và thêm vào nó.

> [!question]- Vì sao `RWMutex` không phải lúc nào cũng nhanh hơn `Mutex`?
> `RWMutex` có chi phí quản lý số reader và xử lý writer đang chờ. Nếu vùng khoá ngắn hoặc có nhiều ghi, chi phí đó lớn hơn lợi ích cho phép đọc song song. Chỉ dùng khi đọc áp đảo và vùng đọc đủ dài; đo bằng benchmark để chắc chắn.

## Tham khảo

- [Package sync](https://pkg.go.dev/sync)
- [Package context](https://pkg.go.dev/context)
- [Blog: Go Concurrency Patterns: Context](https://go.dev/blog/context)
- [Data Race Detector](https://go.dev/doc/articles/race_detector)
- [The Go Memory Model](https://go.dev/ref/mem)

**Bài trước:** [Goroutine và channel](11-goroutines-channels.md) · **Bài tiếp:** [Scheduler, bộ nhớ và GC](13-scheduler-memory-gc.md)
