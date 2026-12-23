---
title: "Go: câu hỏi phỏng vấn và bài đoán output"
status: done
---

# Go: câu hỏi phỏng vấn và bài đoán output

> [!summary] Tóm tắt 30 giây
> - Trọng tâm phỏng vấn Go: **slice, map, interface, error, goroutine/channel, context, GC/scheduler**.
> - Trả lời tốt = nêu cơ chế, chỉ ra bẫy, đưa cách sửa.
> - Tự đoán output trước khi mở đáp án.

## Mục lục

- [1. Bài đoán output](#1-bài-đoán-output)
- [2. Ngôn ngữ cơ bản](#2-ngôn-ngữ-cơ-bản)
- [3. Kiểu dữ liệu và interface](#3-kiểu-dữ-liệu-và-interface)
- [4. Concurrency](#4-concurrency)
- [5. Runtime](#5-runtime)
- [6. Thiết kế và thực chiến](#6-thiết-kế-và-thực-chiến)
- [7. Bài viết code](#7-bài-viết-code)
- [8. Ôn nhanh cho người biết JS và C#](#8-ôn-nhanh-cho-người-biết-js-và-c)

## 1. Bài đoán output

### Bài 1: slice

```go
a := []int{1, 2, 3, 4, 5}
b := a[1:3]
b = append(b, 100)
fmt.Println(a, b, len(b), cap(b))
```

> [!question]- Đáp án
> `[1 2 3 100 5] [2 3 100] 3 4`. `b` còn capacity nên `append` ghi đè `a[3]`.

### Bài 2: defer

```go
func f() (r int) {
	x := 1
	defer func() { r += x }()
	x = 2
	return 10
}
```

> [!question]- f() trả gì?
> `12`. `return 10` gán `r = 10`; closure đọc `x` lúc chạy (2) và cộng vào `r`.

### Bài 3: nil interface

```go
var p *bytes.Buffer
var w io.Writer = p
fmt.Println(p == nil, w == nil)
```

> [!question]- Đáp án
> `true false`. `w` có kiểu động `*bytes.Buffer`.

### Bài 4: string

```go
for i := range "né" {
	fmt.Print(i)
}
fmt.Println(" ", len("né"))
```

> [!question]- Đáp án (chuỗi ở dạng NFC)
> `01  3`. `é` chiếm 2 byte, bắt đầu ở vị trí 1. `Println(" ", 3)` in thêm một dấu cách giữa hai tham số.

### Bài 5: channel

```go
ch := make(chan int, 3)
ch <- 1
close(ch)
for range 3 {
	v, ok := <-ch
	fmt.Print(v, ok, ";")
}
```

> [!question]- Đáp án
> `1 true;0 false;0 false;` — `Print` chỉ chèn dấu cách giữa hai toán hạng khi **cả hai** không phải string, ở đây giữa `v` và `ok`.

### Bài 6: map chứa struct

```go
type P struct{ N int }
m := map[string]P{"a": {1}}
p := m["a"]
p.N = 2
fmt.Println(m["a"].N, p.N)
```

> [!question]- Đáp án
> `1 2`. Lấy từ map là copy. `m["a"].N = 2` thì không biên dịch.

## 2. Ngôn ngữ cơ bản

> [!question]- Vì sao Go không có class và kế thừa?
> Go chọn composition (embedding) + interface ngầm định: ít ghép chặt, không có cây kế thừa sâu.

> [!question]- `:=` và `var`?
> `:=` chỉ trong hàm, suy kiểu, cần ít nhất một biến mới, dễ gây shadowing. `var` dùng được ở cấp package và khi muốn zero value.

> [!question]- defer, panic, recover chạy theo thứ tự nào?
> Panic chạy các defer LIFO từ hàm hiện tại lên; `recover` trong một defer dừng việc lan truyền; hàm đó return bình thường.

> [!question]- `init()` chạy khi nào?
> Sau khi biến cấp package được khởi tạo, trước `main`; package phụ thuộc chạy trước.

## 3. Kiểu dữ liệu và interface

> [!question]- Array và slice?
> Array: kích thước thuộc kiểu, copy khi gán. Slice: header (ptr, len, cap) nhìn vào array.

> [!question]- nil map và nil slice khác nhau ở đâu?
> Cả hai đọc được. `append` vào nil slice được; ghi vào nil map panic.

> [!question]- Value receiver hay pointer receiver?
> Pointer khi sửa dữ liệu, struct lớn hoặc chứa mutex; giữ nhất quán trong một kiểu. Method set của `T` không gồm method pointer receiver.

> [!question]- Interface được cài đặt thế nào lúc chạy?
> Cặp (itab hoặc type, data). Gọi method đi qua itab.

> [!question]- Khi nào dùng generics thay interface?
> Khi cần giữ kiểu cụ thể giữa đầu vào và đầu ra, hoặc viết container/thuật toán. Chỉ gọi method thì interface đủ.

> [!question]- Wrap error để làm gì?
> Thêm ngữ cảnh mà vẫn cho `errors.Is`/`As` nhìn thấy lỗi gốc.

## 4. Concurrency

> [!question]- Unbuffered và buffered channel?
> Unbuffered đồng bộ gửi–nhận. Buffered tách rời tới khi đầy.

> [!question]- Liệt kê các cách một goroutine bị leak.
> Gửi/nhận không ai đáp; chờ nil channel; `range` channel không bao giờ close; không nghe `ctx.Done()`; chờ lock không ai mở; I/O không timeout.

> [!question]- Dừng nhiều goroutine cùng lúc thế nào?
> `context` huỷ, hoặc `close` một channel `done` (broadcast).

> [!question]- Mutex hay channel?
> Mutex bảo vệ trạng thái; channel chuyển quyền sở hữu và phối hợp luồng.

> [!question]- `select` nhiều case cùng sẵn sàng?
> Chọn ngẫu nhiên đồng đều. Không có ưu tiên theo thứ tự viết.

> [!question]- Ghi map đồng thời xảy ra gì?
> Runtime có thể dừng chương trình với `concurrent map writes`, không recover được.

## 5. Runtime

> [!question]- GMP là gì?
> Xem [bài scheduler](13-scheduler-memory-gc.md#1-mô-hình-gmp).

> [!question]- Work stealing?
> P rảnh lấy bớt goroutine từ run queue của P khác để cân tải.

> [!question]- GC Go hoạt động ra sao?
> Concurrent tri-color mark-sweep với write barrier, STW ngắn; không thế hệ, không compact; chỉnh bằng `GOGC`, `GOMEMLIMIT`.

> [!question]- Cách giảm áp lực GC?
> Cấp sẵn capacity, tái sử dụng buffer, ít con trỏ, stream thay vì đọc hết, đo bằng pprof.

## 6. Thiết kế và thực chiến

> [!question]- Cấu trúc một service Go?
> `cmd/` lắp ráp, `internal/` chia theo domain, interface ở phía dùng, context xuyên suốt, log ở ranh giới.

> [!question]- Checklist HTTP server production?
> Timeout, giới hạn body, graceful shutdown, recover middleware, structured log, metrics, health check, không lộ pprof.

> [!question]- Service chậm dần theo thời gian, điều tra thế nào?
> Xem số goroutine và heap theo thời gian, lấy profile `goroutine` và `heap` hai thời điểm để so, kiểm tra connection pool và `Body` chưa đóng.

> [!question]- p99 latency cao bất thường?
> Trace để xem GC/mark assist, lock contention (mutex profile), CPU throttling trong container, phụ thuộc bên ngoài thiếu timeout.

## 7. Bài viết code

### In xen kẽ hai goroutine

```go
package main

import (
	"fmt"
	"sync"
)

func main() {
	odd, even := make(chan struct{}), make(chan struct{})
	var wg sync.WaitGroup

	print := func(start int, my, other chan struct{}) {
		for i := start; i <= 6; i += 2 {
			<-my
			fmt.Print(i)
			if i < 6 {
				other <- struct{}{}
			}
		}
	}
	wg.Go(func() { print(1, odd, even) })
	wg.Go(func() { print(2, even, odd) })
	odd <- struct{}{}
	wg.Wait()
	fmt.Println() // 123456
}
```

### Cache an toàn có TTL

```go
package main

import (
	"fmt"
	"sync"
	"time"
)

type entry[V any] struct {
	val V
	exp time.Time
}

type Cache[K comparable, V any] struct {
	mu   sync.RWMutex
	data map[K]entry[V]
	ttl  time.Duration
}

func New[K comparable, V any](ttl time.Duration) *Cache[K, V] {
	return &Cache[K, V]{data: map[K]entry[V]{}, ttl: ttl}
}

func (c *Cache[K, V]) Set(k K, v V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.data[k] = entry[V]{v, time.Now().Add(c.ttl)}
}

func (c *Cache[K, V]) Get(k K) (V, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	e, ok := c.data[k]
	if !ok || time.Now().After(e.exp) {
		var zero V
		return zero, false
	}
	return e.val, true
}

func main() {
	c := New[string, int](20 * time.Millisecond)
	c.Set("a", 1)
	v, ok := c.Get("a")
	fmt.Println(v, ok) // 1 true
	time.Sleep(40 * time.Millisecond)
	v, ok = c.Get("a")
	fmt.Println(v, ok) // 0 false
}
```

Bản này không tự xoá entry hết hạn: câu hỏi tiếp theo thường là thêm goroutine dọn dẹp bằng `time.Ticker` và cách dừng nó (`Close` hoặc context).

## 8. Ôn nhanh cho người biết JS và C#

| Bạn quen | Trong Go |
|---|---|
| `async/await` | Gọi thẳng; `go` khi cần đồng thời |
| `Promise.all` | `errgroup` / `WaitGroup` |
| `try/catch` | `if err != nil` |
| `finally`, `using` | `defer` |
| `CancellationToken`, `AbortSignal` | `context.Context` |
| LINQ, `map/filter` | vòng `for`, `slices`, iterator |
| `null`, `?.` | `nil`, kiểm tra tường minh |
| `class` + kế thừa | `struct` + embedding + interface |
| `private` / `public` | chữ thường / chữ hoa (theo package) |
| `enum` | `type` + `const` + `iota` |
| Lộ trình ưu tiên | ⭐ interface, goroutine, channel (5/5); pointer (4/5) |

## Tham khảo

- [Go FAQ](https://go.dev/doc/faq)
- [Effective Go](https://go.dev/doc/effective_go)
- [A Tour of Go](https://go.dev/tour/)

**Bài trước:** [Thay đổi theo phiên bản](17-version-changes.md) · **Về đầu:** [Cài đặt và go mod](01-setup-modules.md)
