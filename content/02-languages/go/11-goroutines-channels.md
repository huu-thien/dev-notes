---
title: "Go: goroutine, channel và select"
status: done
---

# Go: goroutine, channel và select

> [!summary] Tóm tắt 30 giây
> - `go f()` chạy `f` trên một **goroutine**: luồng nhẹ do runtime Go lập lịch, stack khởi đầu vài KB.
> - `main` kết thúc là cả chương trình kết thúc, không chờ goroutine khác.
> - **Channel** truyền dữ liệu và đồng bộ. Unbuffered: gửi và nhận gặp nhau. Buffered: gửi chỉ block khi đầy.
> - **Bên gửi** đóng channel, không phải bên nhận.
> - `select` chờ nhiều thao tác channel cùng lúc.

## Mục lục

- [1. Goroutine](#1-goroutine)
- [2. Chờ goroutine](#2-chờ-goroutine)
- [3. Channel unbuffered](#3-channel-unbuffered)
- [4. Buffered channel](#4-buffered-channel)
- [5. close và range](#5-close-và-range)
- [6. Channel một chiều](#6-channel-một-chiều)
- [7. Bảng hành vi của channel](#7-bảng-hành-vi-của-channel)
- [8. select](#8-select)
- [9. Deadlock và goroutine leak](#9-deadlock-và-goroutine-leak)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Goroutine

| | OS thread | Goroutine | `Task` C# | Promise JS |
|---|---|---|---|---|
| Lập lịch bởi | Kernel | Go runtime | Thread pool | Event loop |
| Bộ nhớ khởi đầu | ~1 MB stack (thường) | vài KB, tự giãn | object + state machine | object |
| Cú pháp chờ | join | channel, WaitGroup | `await` | `await` |
| Song song thật | Có | Có (`GOMAXPROCS`) | Có | Không |

Go không có `async`/`await` và không có "function coloring": code viết kiểu **blocking**, runtime tự chuyển goroutine khác lên thread khi một goroutine chờ I/O.

Goroutine cho **concurrency**; có chạy **song song** hay không tuỳ số CPU và `GOMAXPROCS`.

```go
package main

import (
	"fmt"
	"time"
)

func sayHello() {
	fmt.Println("Hello from goroutine")
}

func main() {
	go sayHello()
	// ❌ chỉ để minh hoạ: không có gì đảm bảo 100 ms là đủ
	time.Sleep(100 * time.Millisecond)
	fmt.Println("main xong") // main xong
}
```

Goroutine không có ID công khai, không có giá trị trả về và **không bị kill từ bên ngoài**: nó phải tự return.

## 2. Chờ goroutine

```go
package main

import (
	"fmt"
	"sync"
)

func main() {
	var wg sync.WaitGroup
	results := make([]int, 5)
	for i := range 5 {
		wg.Go(func() { // Go 1.25+
			results[i] = i * i // mỗi goroutine một ô riêng: không race
		})
	}
	wg.Wait()
	fmt.Println(results) // [0 1 4 9 16]
}
```

Trước 1.25 viết `wg.Add(1)` **trước** `go`, và `defer wg.Done()` bên trong. Thứ tự chạy của goroutine không xác định.

## 3. Channel unbuffered

```go
package main

import "fmt"

func worker(ch chan int) {
	ch <- 42 // block tới khi có người nhận
}

func main() {
	ch := make(chan int)
	go worker(ch)
	v := <-ch       // block tới khi có người gửi
	fmt.Println(v)  // 42

	done := make(chan struct{}) // chỉ để báo tín hiệu
	msg := ""
	go func() {
		msg = "đã chuẩn bị"
		close(done)
	}()
	<-done
	fmt.Println(msg) // đã chuẩn bị
}
```

```mermaid
sequenceDiagram
    participant S as Sender
    participant C as chan (unbuffered)
    participant R as Receiver
    S->>C: ch <- v (block)
    R->>C: <-ch
    C->>R: trao v trực tiếp
    Note over S,R: cả hai cùng đi tiếp
```

Gửi trên channel **happens-before** việc nhận tương ứng hoàn tất, nên dữ liệu ghi trước khi gửi/close được bên nhận thấy an toàn.

## 4. Buffered channel

```go
package main

import "fmt"

func main() {
	ch := make(chan int, 2)
	ch <- 1
	ch <- 2
	fmt.Println(len(ch), cap(ch)) // 2 2
	// ch <- 3  // đầy: sẽ block
	fmt.Println(<-ch, <-ch) // 1 2
}
```

| | Unbuffered | Buffered |
|---|---|---|
| Gửi block khi | chưa có người nhận | buffer đầy |
| Nhận block khi | chưa có người gửi | buffer rỗng |
| Đảm bảo | bên nhận **đã lấy** khi gửi xong | chỉ là đã vào hàng đợi |
| Dùng cho | đồng bộ, trao tay | đệm chênh lệch tốc độ, semaphore, biết trước số kết quả |

Buffer không chữa được việc tiêu thụ chậm hơn sản xuất; nó chỉ trì hoãn **backpressure**.

Buffered channel làm semaphore giới hạn đồng thời:

```go
package main

import (
	"fmt"
	"sync"
	"sync/atomic"
)

func main() {
	sem := make(chan struct{}, 3)
	var wg sync.WaitGroup
	var running, peak atomic.Int32
	for range 20 {
		sem <- struct{}{} // lấy slot
		wg.Go(func() {
			defer func() { <-sem }() // trả slot
			n := running.Add(1)
			for {
				old := peak.Load()
				if n <= old || peak.CompareAndSwap(old, n) {
					break
				}
			}
			running.Add(-1)
		})
	}
	wg.Wait()
	fmt.Println(peak.Load() <= 3) // true
}
```

## 5. close và range

```go
package main

import "fmt"

func produce(n int) <-chan int {
	ch := make(chan int)
	go func() {
		defer close(ch) // bên gửi đóng
		for i := range n {
			ch <- i
		}
	}()
	return ch
}

func main() {
	for v := range produce(3) { // thoát khi channel đóng và đã rút hết
		fmt.Print(v)
	}
	fmt.Println() // 012

	ch := make(chan int, 1)
	ch <- 7
	close(ch)
	v, ok := <-ch
	fmt.Println(v, ok) // 7 true
	v, ok = <-ch
	fmt.Println(v, ok) // 0 false
}
```

`close` là phát **broadcast**: mọi goroutine đang chờ nhận đều được đánh thức. Không bắt buộc phải close mọi channel: GC thu hồi channel không còn ai tham chiếu. Chỉ close khi bên nhận cần biết "hết rồi". Nhiều bên gửi thì để một goroutine điều phối close sau `wg.Wait()`.

## 6. Channel một chiều

```go
func producer(out chan<- int) { out <- 1; close(out) } // chỉ gửi
func consumer(in <-chan int) {                         // chỉ nhận
	for v := range in {
		fmt.Println(v)
	}
}
```

Compiler chặn gửi nhầm chiều và chặn `close` trên channel chỉ nhận.

## 7. Bảng hành vi của channel

| Thao tác | nil channel | đang mở | đã đóng |
|---|---|---|---|
| Gửi | block mãi | block nếu chưa nhận được | **panic** |
| Nhận | block mãi | block nếu trống | rút hết buffer, rồi trả zero + `ok=false` ngay |
| `close` | **panic** | đóng | **panic** |

## 8. select

`select` chờ case đầu tiên sẵn sàng. Nhiều case cùng sẵn sàng thì chọn **ngẫu nhiên**. Có `default` thì không block.

```go
package main

import (
	"fmt"
	"time"
)

func main() {
	ch1 := make(chan string, 1)
	ch2 := make(chan string)

	select {
	case v := <-ch1:
		fmt.Println(v)
	case v := <-ch2:
		fmt.Println(v)
	default:
		fmt.Println("no data") // no data
	}

	ch1 <- "từ ch1"
	select {
	case v := <-ch1:
		fmt.Println(v) // từ ch1
	case v := <-ch2:
		fmt.Println(v)
	}

	select {
	case v := <-ch2:
		fmt.Println(v)
	case <-time.After(20 * time.Millisecond):
		fmt.Println("timeout") // timeout
	}
}
```

### Tắt case bằng nil channel

Gộp hai nguồn cho tới khi cả hai đóng:

```go
package main

import (
	"fmt"
	"slices"
)

func merge(a, b <-chan int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for a != nil || b != nil {
			select {
			case v, ok := <-a:
				if !ok {
					a = nil // case này không bao giờ được chọn nữa
					continue
				}
				out <- v
			case v, ok := <-b:
				if !ok {
					b = nil
					continue
				}
				out <- v
			}
		}
	}()
	return out
}

func gen(vals ...int) <-chan int {
	ch := make(chan int, len(vals))
	for _, v := range vals {
		ch <- v
	}
	close(ch)
	return ch
}

func main() {
	var all []int
	for v := range merge(gen(1, 3), gen(2)) {
		all = append(all, v)
	}
	slices.Sort(all)
	fmt.Println(all) // [1 2 3]
}
```

Vòng lặp xử lý sự kiện điển hình:

```go
for {
	select {
	case job := <-jobs:
		handle(job)
	case <-ticker.C:
		flush()
	case <-ctx.Done():
		return ctx.Err()
	}
}
```

`time.After` trong vòng lặp tạo timer mới mỗi lần; từ Go 1.23 timer không còn tham chiếu được GC thu hồi nên không còn leak, nhưng vẫn tốn cấp phát.

## 9. Deadlock và goroutine leak

```go
ch := make(chan int)
ch <- 1 // fatal error: all goroutines are asleep - deadlock!
```

Runtime chỉ phát hiện deadlock khi **mọi** goroutine đều kẹt. Server có goroutine khác đang chạy thì goroutine kẹt cứ nằm đó mãi: **goroutine leak**.

```go
// ❌ nếu timeout xảy ra trước, goroutine con kẹt ở dòng gửi vĩnh viễn
func query(ctx context.Context) (string, error) {
	ch := make(chan string)
	go func() { ch <- slowCall() }()
	select {
	case v := <-ch:
		return v, nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

// ✅ buffer 1: gửi luôn thành công, goroutine thoát được
ch := make(chan string, 1)
```

Nguyên tắc: **đừng mở goroutine khi chưa biết nó kết thúc thế nào.**

Phát hiện: `runtime.NumGoroutine()`, profile `goroutine` của pprof, thư viện `goleak` trong test. Profile `goroutineleak` dùng GC để tìm goroutine kẹt trên primitive không ai chạm tới được: thử nghiệm ở 1.26, chính thức từ **1.27**.

## 10. Câu hỏi phỏng vấn

> [!question]- Goroutine khác thread thế nào?
> Do runtime lập lịch trên ít OS thread, stack nhỏ co giãn, chuyển ngữ cảnh ở user space. Chạy được hàng trăm nghìn goroutine.

> [!question]- Đọc channel đã đóng được gì?
> Giá trị còn trong buffer, sau đó là zero value với `ok == false`, không block.

> [!question]- Ai nên close channel?
> Bên gửi (hoặc bên điều phối các bên gửi), vì gửi vào channel đã đóng gây panic.

> [!question]- Khi nào dùng channel, khi nào dùng mutex?
> Channel để chuyển quyền sở hữu dữ liệu, phát tín hiệu, pipeline. Mutex để bảo vệ trạng thái dùng chung đơn giản như cache, counter.

> [!question]- `select {}` làm gì?
> Block vĩnh viễn goroutine hiện tại.

## Tham khảo

- [Effective Go: Concurrency](https://go.dev/doc/effective_go#concurrency)
- [The Go Memory Model](https://go.dev/ref/mem)
- [Blog: Pipelines and cancellation](https://go.dev/blog/pipelines)
- [Go spec: Select statements](https://go.dev/ref/spec#Select_statements)

**Bài trước:** [Generics và iterator](10-generics-iterators.md) · **Bài tiếp:** [sync, context và pattern](12-sync-context-patterns.md)
