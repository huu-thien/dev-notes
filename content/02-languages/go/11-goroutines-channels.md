---
title: "Go: goroutine, channel và select"
status: done
---

# Go: goroutine, channel và select

> [!summary] Tóm tắt
> - `go f()` chạy `f` trên một **goroutine**: luồng nhẹ do runtime Go lập lịch, stack khởi đầu chỉ vài KB và tự lớn lên khi cần. Chạy hàng trăm nghìn goroutine là bình thường; cái giá thật nằm ở tài nguyên chúng giữ.
> - `main` kết thúc là cả chương trình kết thúc, không chờ goroutine khác.
> - **Channel** truyền dữ liệu và đồng bộ hai goroutine. **Unbuffered**: gửi và nhận phải gặp nhau cùng lúc. **Buffered**: gửi chỉ block khi buffer đầy, nhận chỉ block khi buffer rỗng.
> - **Bên gửi** đóng channel, không phải bên nhận. Gửi vào channel đã đóng gây panic.
> - `select` chờ nhiều thao tác channel cùng lúc. Khi nhiều case cùng sẵn sàng, runtime chọn **ngẫu nhiên**.
> - Goroutine không bị kill từ bên ngoài. Nếu nó đang chờ một thứ không bao giờ đến, nó sẽ nằm đó mãi: đó là **goroutine leak**.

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

Một thread của hệ điều hành có stack cố định thường khoảng 1 MB, và việc chuyển đổi giữa các thread do kernel thực hiện. Một goroutine bắt đầu với stack vài KB, stack này tự lớn lên khi hàm lồng sâu hơn, và việc chuyển đổi giữa các goroutine do runtime Go thực hiện trong user space, không cần vào kernel.

| | OS thread | Goroutine | `Task` (C#) | Promise (JS) |
|---|---|---|---|---|
| Lập lịch bởi | Kernel | Go runtime | Thread pool | Event loop |
| Bộ nhớ khởi đầu | khoảng 1 MB stack | vài KB, tự giãn | object và state machine | object |
| Cách chờ | join | channel, WaitGroup | `await` | `await` |
| Chạy song song thật | Có | Có, tối đa `GOMAXPROCS` | Có | Không |

Go không có `async`/`await` và không có vấn đề "function coloring" (hàm async không gọi được từ hàm đồng bộ mà không lan ra toàn bộ call chain). Bạn viết code dạng **blocking** bình thường. Khi một goroutine đợi channel hoặc I/O mạng, runtime đặt nó sang trạng thái chờ và chạy goroutine khác trên cùng thread. Chi tiết cơ chế này nằm ở [bài scheduler](13-scheduler-memory-gc.md).

Goroutine phục vụ **concurrency** (làm nhiều việc đan xen). Có chạy **song song** (parallelism) hay không tuỳ số P, tức `GOMAXPROCS`, mặc định bằng số CPU khả dụng.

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
	// ❌ chỉ để minh hoạ: 100 ms không đảm bảo goroutine đã chạy xong
	time.Sleep(100 * time.Millisecond)
	fmt.Println("main xong")
}
```

Trong đoạn này, `go sayHello()` chỉ đặt một goroutine mới vào queue chạy và trả về ngay. Hàm `main` tiếp tục và gọi `Sleep`. Nếu `main` return trước khi `sayHello` kịp chạy, chương trình kết thúc và `sayHello` không có cơ hội in gì. Đây là lý do `Sleep` không phải là cách đồng bộ: nó chỉ đoán thời gian, và đoán sai khi máy bận.

Goroutine không có ID công khai, không có giá trị trả về, và không có cách nào để một goroutine khác "giết" nó. Muốn dừng goroutine, bạn phải truyền tín hiệu (channel đóng, hoặc `context` bị huỷ) và để hàm tự return.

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
			results[i] = i * i // mỗi goroutine ghi vào một ô riêng: không có data race
		})
	}
	wg.Wait()
	fmt.Println(results) // [0 1 4 9 16]
}
```

`sync.WaitGroup` đếm số goroutine đang chạy. `wg.Go(f)` từ Go 1.25 là cách gọn: nó tự gọi `Add(1)` trước khi khởi chạy goroutine và `Done()` khi `f` return. Trước 1.25, bạn phải viết đầy đủ: gọi `wg.Add(1)` **trước** câu lệnh `go`, rồi `defer wg.Done()` ở đầu goroutine. Nếu đặt `Add` bên trong goroutine, `Wait` có thể đã thấy bộ đếm bằng 0 và return trước khi goroutine kịp đăng ký.

Thứ tự chạy của các goroutine không xác định. Ví dụ trên vẫn in đúng `[0 1 4 9 16]` vì mỗi goroutine ghi vào một phần tử khác nhau, và `Wait` đảm bảo mọi ghi đã xong trước khi `Println` đọc.

## 3. Channel unbuffered

Channel là queue có đồng bộ. Một channel unbuffered không có chỗ chứa: để gửi thành công, phải có một goroutine khác đang nhận cùng lúc.

```go
package main

import "fmt"

func worker(ch chan int) {
	ch <- 42 // block tới khi có người nhận
}

func main() {
	ch := make(chan int)
	go worker(ch)
	v := <-ch      // block tới khi có người gửi
	fmt.Println(v) // 42

	done := make(chan struct{}) // dùng để báo tín hiệu, không mang dữ liệu
	msg := ""
	go func() {
		msg = "đã chuẩn bị"
		close(done)
	}()
	<-done
	fmt.Println(msg) // đã chuẩn bị
}
```

Hãy đọc cơ chế bên trong. Mỗi channel trong runtime (cấu trúc `hchan`) có một khoá, một queue các goroutine đang chờ gửi (`sendq`) và một queue các goroutine đang chờ nhận (`recvq`). Khi `worker` chạy `ch <- 42` mà `main` chưa nhận, runtime đưa goroutine `worker` vào `sendq` và chuyển nó sang trạng thái chờ. Khi `main` chạy `<-ch`, runtime thấy có người đang chờ gửi, copy giá trị `42` trực tiếp từ stack của `worker` sang biến của `main`, rồi đánh thức `worker`. Không có buffer trung gian nào.

Chiều ngược lại cũng đối xứng: nếu `main` nhận trước, nó được đưa vào `recvq` và chờ; khi `worker` gửi, runtime copy trực tiếp rồi đánh thức `main`.

```mermaid
sequenceDiagram
    participant S as Sender
    participant C as chan (unbuffered)
    participant R as Receiver
    S->>C: ch <- v (block trong sendq)
    R->>C: <-ch
    C->>R: copy v trực tiếp, đánh thức Sender
    Note over S,R: cả hai cùng đi tiếp
```

Hệ quả quan trọng: việc gửi trên channel **happens-before** việc nhận tương ứng hoàn tất (theo The Go Memory Model). Mọi ghi vào biến trước câu lệnh gửi đều hiển thị với goroutine nhận sau khi nhận xong. Trong ví dụ `done`, `msg = ...` xảy ra trước `close(done)`, và `<-done` trả về sau `close`, nên `Println(msg)` luôn thấy giá trị mới. Chính đảm bảo này làm channel đóng vai trò đồng bộ, không chỉ là đường truyền dữ liệu.

## 4. Buffered channel

```go
package main

import "fmt"

func main() {
	ch := make(chan int, 2)
	ch <- 1
	ch <- 2
	fmt.Println(len(ch), cap(ch)) // 2 2
	// ch <- 3  // buffer đầy: goroutine này sẽ block
	fmt.Println(<-ch, <-ch) // 1 2
}
```

Buffered channel có một mảng vòng (ring buffer) bên trong `hchan`. Gửi vào khi còn chỗ thì chỉ copy vào buffer và return, không cần receiver. Gửi khi buffer đầy thì goroutine vào `sendq` và chờ. Nhận khi buffer có dữ liệu thì lấy từ đầu buffer; nếu lúc đó có sender đang chờ, runtime đưa dữ liệu của sender vào cuối buffer và đánh thức sender.

| | Unbuffered | Buffered |
|---|---|---|
| Gửi block khi | chưa có người nhận | buffer đầy |
| Nhận block khi | chưa có người gửi | buffer rỗng |
| Khi gửi xong, bảo đảm gì | bên nhận **đã lấy** giá trị | giá trị mới chỉ **vào buffer** |
| Dùng cho | đồng bộ, trao quyền sở hữu | đệm chênh lệch tốc độ, semaphore, biết trước số kết quả |

Buffer không làm consumer nhanh hơn. Nếu producer luôn nhanh hơn consumer, buffer sẽ đầy, và producer block. Buffer chỉ **trì hoãn** backpressure: nó hấp thụ các đợt tăng tải ngắn. Nếu buffer lớn, tải kéo dài vẫn gây block, nhưng lúc đó lượng việc đang chờ trong bộ nhớ cũng lớn hơn, và bạn thường không thấy vấn đề cho tới khi hết RAM hoặc độ trễ tăng vọt.

Buffered channel còn làm **semaphore** để giới hạn số việc chạy đồng thời:

```go
package main

import (
	"fmt"
	"sync"
	"sync/atomic"
)

func main() {
	sem := make(chan struct{}, 3) // tối đa 3 slot
	var wg sync.WaitGroup
	var running, peak atomic.Int32
	for range 20 {
		sem <- struct{}{} // lấy slot: block nếu đã đủ 3
		wg.Go(func() {
			defer func() { <-sem }() // trả slot
			n := running.Add(1)
			for { // cập nhật peak bằng CAS, không dùng lock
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

Vòng `for range 20` chạy trên goroutine chính. Mỗi lần lặp, `sem <- struct{}{}` block khi đã có 3 slot đang dùng, nên tối đa 3 goroutine con tồn tại cùng lúc trong phần thân. `struct{}` không tốn bộ nhớ, nên channel này chỉ dùng để đếm. `peak` ghi lại số lượng cao nhất đã quan sát; giá trị này luôn ≤ 3, và đó là điều chương trình kiểm tra.

## 5. close và range

```go
package main

import "fmt"

func produce(n int) <-chan int {
	ch := make(chan int)
	go func() {
		defer close(ch) // bên gửi đóng khi đã gửi hết
		for i := range n {
			ch <- i
		}
	}()
	return ch
}

func main() {
	for v := range produce(3) { // vòng lặp thoát khi channel đóng và buffer đã rút hết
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

`close` đánh thức **mọi** goroutine đang chờ nhận trên channel đó, và các lần nhận sau đó trả về zero value với `ok == false` ngay lập tức. Đây là broadcast, nên `close(done)` là cách phổ biến nhất để báo "dừng" cho nhiều goroutine cùng lúc.

Không bắt buộc phải close mọi channel. Garbage collector thu hồi channel không còn ai tham chiếu, dù nó chưa đóng. Chỉ close khi bên nhận cần biết "hết rồi", ví dụ để thoát vòng `range`. Khi có nhiều bên gửi, không ai trong số họ nên tự close, vì bên này close thì bên kia gửi tiếp sẽ panic. Cách an toàn là một goroutine điều phối đợi tất cả bên gửi xong (thường bằng `wg.Wait()`) rồi mới close.

## 6. Channel một chiều

```go
package main

import "fmt"

func producer(out chan<- int) { // chỉ được gửi
	out <- 1
	close(out)
}

func consumer(in <-chan int) { // chỉ được nhận
	for v := range in {
		fmt.Println(v)
	}
}

func main() {
	ch := make(chan int)
	go producer(ch)
	consumer(ch)
}
```

Kiểu `chan<- int` chỉ cho phép gửi và `<-chan int` chỉ cho phép nhận. Compiler chặn lỗi gửi nhầm chiều và cũng chặn `close` trên channel chỉ nhận, vì chỉ bên gửi mới có quyền đóng. Khi một hàm nhận tham số `chan int` hai chiều, bạn nên thu hẹp nó xuống một chiều ở chữ ký hàm: người đọc hàm biết ngay hàm đó là producer hay consumer.

## 7. Bảng hành vi của channel

| Thao tác | channel nil | channel đang mở | channel đã đóng |
|---|---|---|---|
| Gửi | block mãi | block nếu chưa gửi được | **panic** |
| Nhận | block mãi | block nếu trống | rút hết buffer, sau đó trả zero value và `ok == false` ngay |
| `close` | **panic** | đóng và đánh thức mọi người chờ | **panic** |

Channel nil là zero value của kiểu channel, tức channel chưa được `make`. Gửi và nhận trên channel nil không bao giờ thành công. Đây không phải lỗi; nó được dùng có chủ đích trong `select`, như mục dưới sẽ cho thấy.

## 8. select

`select` chờ đến khi có một case sẵn sàng, rồi thực hiện case đó. Nếu có nhiều case sẵn sàng cùng lúc, runtime chọn **ngẫu nhiên đồng đều**, không theo thứ tự viết. Nếu có `default`, `select` không block: nếu không case nào sẵn sàng, `default` chạy ngay.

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

Ở lần `select` đầu tiên không có gì sẵn sàng nên `default` chạy. Lần thứ hai, `ch1` có dữ liệu và `ch2` không có ai gửi, nên chỉ case `ch1` sẵn sàng. Lần thứ ba không ai gửi lên `ch2`, và sau 20 ms thì `time.After` trả về, nên case timeout được chọn.

### Tắt case bằng nil channel

Một cách dùng quen thuộc: đặt biến channel thành `nil` để `select` bỏ qua case đó, vì nhận từ channel nil không bao giờ sẵn sàng. Ví dụ dưới gộp hai nguồn cho tới khi cả hai đóng.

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
	slices.Sort(all) // thứ tự giữa hai nguồn không cố định, nên sắp xếp trước khi in
	fmt.Println(all) // [1 2 3]
}
```

Khi `a` đóng, `<-a` trả về ngay với `ok == false`. Nếu không đặt `a = nil`, `select` sẽ luôn chọn case này và vòng lặp quay mãi, vì channel đã đóng luôn "sẵn sàng". Gán `nil` biến nó thành channel không bao giờ sẵn sàng, và `select` chỉ còn chờ nguồn kia. Khi cả hai thành `nil`, vòng lặp kết thúc và `out` được đóng.

Vòng lặp xử lý sự kiện điển hình trong server trông như sau:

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

`time.After` trong vòng lặp tạo một timer mới mỗi lần chạy. Từ Go 1.23, timer không còn được tham chiếu bởi runtime sẽ được garbage collector thu hồi ngay, nên không còn leak như trước. Tuy vậy vẫn có chi phí cấp phát, nên trong vòng lặp nóng, người ta thường dùng một `time.Timer` duy nhất và `Reset` nó.

## 9. Deadlock và goroutine leak

Deadlock và leak là hai lỗi khác nhau và cần cách xử lý khác nhau.

**Deadlock** là khi mọi goroutine đều đang chờ và không ai có thể đánh thức ai:

```go
package main

import "fmt"

func main() {
	ch := make(chan int)
	fmt.Println("before")
	ch <- 1
}
```

Chạy chương trình này (đã kiểm tra với Go 1.25.4) cho đầu ra:

```
before
fatal error: all goroutines are asleep - deadlock!

goroutine 1 [chan send]:
main.main()
```

Runtime tự phát hiện deadlock khi không còn goroutine nào có thể chạy và không có timer nào có thể đánh thức chúng. Nó in trạng thái của từng goroutine, ở đây là `[chan send]` (đang chờ gửi), rồi thoát với exit code 2. Trạng thái này là cơ chế, không phải thông báo ngẫu nhiên: mỗi goroutine bị block có một lý do cụ thể như `chan receive`, `select`, `sync.Mutex.Lock`, `sleep`, và đó là manh mối đầu tiên khi debug.

Nhưng runtime chỉ phát hiện deadlock khi **mọi** goroutine đều kẹt. Trong một server, có goroutine khác đang lắng nghe kết nối, nên goroutine kẹt sẽ nằm đó mãi mà runtime không báo gì. Đó là **goroutine leak**: tài nguyên mà goroutine đang giữ (bộ nhớ của stack, biến nó tham chiếu, kết nối, file descriptor) không bao giờ được giải phóng.

```go
// ❌ nếu timeout xảy ra trước, goroutine con kẹt ở dòng gửi vĩnh viễn
func query(ctx context.Context) (string, error) {
	ch := make(chan string)
	go func() { ch <- slowCall() }()
	select {
	case v := <-ch:
		return v, nil
	case <-ctx.Done():
		return "", ctx.Err() // không ai nhận ch nữa: goroutine con leak
	}
}

// ✅ buffer 1: gửi luôn thành công ngay cả khi không ai nhận, goroutine thoát được
ch := make(chan string, 1)
```

Chạy thử 5 lần với timeout 5 ms, và `slowCall` mất 50 ms, bản lỗi để lại 5 goroutine thừa, còn bản có buffer không để lại goroutine nào (kết quả đã kiểm tra trên Go 1.25.4). Điểm mấu chốt là goroutine con không được phép block vô thời hạn trên một thao tác mà không ai đảm bảo sẽ đến. Buffer 1 giải quyết trường hợp này vì người gửi không cần người nhận. Cách tổng quát hơn là truyền `ctx` xuống `slowCall` để nó tự dừng khi huỷ.

Nguyên tắc: **đừng mở goroutine khi chưa biết nó kết thúc bằng cách nào.** Mỗi goroutine cần ít nhất một đường thoát chắc chắn: nhận được tín hiệu từ `ctx.Done()`, channel được đóng, hoặc công việc tự hoàn thành.

Phát hiện leak trong thực tế có vài cách. `runtime.NumGoroutine()` cho số lượng tại một thời điểm, hữu ích khi so sánh trước và sau một thao tác trong test. Profile `goroutine` của pprof cho biết mọi goroutine đang đứng ở đâu. Thư viện `goleak` (go.uber.org/goleak) kiểm tra goroutine thừa khi test kết thúc. Profile `goroutineleak` dùng garbage collector để tìm goroutine đang kẹt trên channel hoặc primitive đồng bộ mà không còn ai có thể đánh thức nó. Profile này là thử nghiệm ở Go 1.26 và trở thành chính thức ở Go 1.27.

## 10. Câu hỏi phỏng vấn

> [!question]- Goroutine khác thread như thế nào?
> Goroutine được runtime lập lịch lên một số ít OS thread. Stack bắt đầu nhỏ và tự lớn lên, còn chuyển ngữ cảnh giữa các goroutine diễn ra trong user space, không qua kernel. Vì vậy có thể có hàng trăm nghìn goroutine, trong khi số thread thường chỉ vài chục.

> [!question]- Đọc channel đã đóng được gì?
> Trước tiên là các giá trị còn nằm trong buffer, theo đúng thứ tự. Khi buffer rỗng, mọi lần nhận đều trả về zero value với `ok == false` ngay lập tức, không block.

> [!question]- Ai nên close channel?
> Bên gửi, hoặc một goroutine điều phối đã đợi mọi bên gửi kết thúc. Bên nhận không nên close, vì bên gửi vẫn có thể gửi tiếp và gây panic.

> [!question]- Khi nào dùng channel, khi nào dùng mutex?
> Channel để chuyển quyền sở hữu dữ liệu, phát tín hiệu, hoặc nối các giai đoạn trong pipeline. Mutex để bảo vệ trạng thái dùng chung đơn giản, như cache hay counter, nơi nhiều goroutine cần đọc và ghi cùng một cấu trúc.

> [!question]- `select {}` làm gì?
> Không có case nào, nên goroutine hiện tại block mãi mãi. Thường dùng để giữ một goroutine không thoát, nhưng nếu không có ai khác có thể đánh thức nó, và không có goroutine nào khác đang chạy, runtime sẽ báo deadlock.

> [!question]- Vì sao gửi trên channel đã đóng gây panic còn nhận thì không?
> Gửi trên channel đã đóng không có nghĩa gì, vì không còn người nhận hợp lệ để nhận giá trị. Nhận chỉ đọc những gì còn lại, rồi trả zero value với `ok == false`, nên nó luôn có kết quả xác định.

## Tham khảo

- [Effective Go: Concurrency](https://go.dev/doc/effective_go#concurrency)
- [The Go Memory Model](https://go.dev/ref/mem)
- [Blog: Pipelines and cancellation](https://go.dev/blog/pipelines)
- [Go spec: Select statements](https://go.dev/ref/spec#Select_statements)
- [Go 1.27 release notes](https://go.dev/doc/go1.27) (goroutineleak profile là chính thức)

**Bài trước:** [Generics và iterator](10-generics-iterators.md) · **Bài tiếp:** [sync, context và pattern](12-sync-context-patterns.md)
