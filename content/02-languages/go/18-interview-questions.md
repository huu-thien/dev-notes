---
title: "Go: câu hỏi phỏng vấn và bài đoán output"
status: done
---

# Go: câu hỏi phỏng vấn và bài đoán output

> [!summary] Tóm tắt
> - Trọng tâm phỏng vấn Go: **slice, map, interface, error, goroutine và channel, context, GC và scheduler**. Các câu này thường đi theo chuỗi: hỏi hiện tượng, hỏi nguyên nhân, rồi hỏi cách sửa.
> - Trả lời tốt là nêu cơ chế bên trong, chỉ ra bẫy thường gặp, và đưa cách sửa hoặc cách kiểm chứng. Câu trả lời chỉ có định nghĩa thường không đủ.
> - Tự đoán output trước khi mở đáp án. Các đáp án trong bài đã được chạy trên Go 1.25.4, trừ khi ghi chú khác.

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
> `[1 2 3 100 5] [2 3 100] 3 4`. `b` là slice nhìn vào `a` từ chỉ số 1, có `len` 2 và `cap` 4 (tính từ chỉ số 1 đến hết mảng gốc). Vì `cap` còn đủ chỗ, `append` không cấp mảng mới mà ghi thẳng vào `a[3]`, nên `a` cũng thay đổi.
>
> Bẫy thường gặp: `append` chỉ cấp mảng mới khi vượt `cap`. Lúc đó `b` và `a` tách ra, và sửa một bên không ảnh hưởng bên kia. Hành vi phụ thuộc vào capacity, nên code dựa vào nó dễ sai khi dữ liệu đầu vào đổi.

### Bài 2: defer và named result

```go
func f() (r int) {
	x := 1
	defer func() { r += x }()
	x = 2
	return 10
}
```

> [!question]- f() trả gì?
> `12`. `return 10` gán `r = 10` trước khi các `defer` chạy. Closure đọc `x` lúc nó chạy, và `x` đã là 2, nên `r` thành `12`.
>
> Điểm mấu chốt là closure capture biến `x` và `r` chứ không capture giá trị. Nếu `f` không có named result (`func f() int`), `return 10` không có chỗ để gán, và defer không thể sửa giá trị trả về.

### Bài 3: nil interface

```go
var p *bytes.Buffer
var w io.Writer = p
fmt.Println(p == nil, w == nil)
```

> [!question]- Đáp án
> `true false`. Interface gồm cặp (kiểu động, pointer dữ liệu). Khi gán `p` (kiểu `*bytes.Buffer`, giá trị nil) vào `w`, kiểu động của `w` là `*bytes.Buffer` có giá trị khác nil, nên `w == nil` là `false`.
>
> Đây là bẫy hay gặp khi một hàm trả về `error` mà thực tế trả về pointer nil đã được gói trong interface. Cách tránh: trả về `nil` trực tiếp khi không có lỗi, không trả về biến pointer kiểu cụ thể.

### Bài 4: string và rune

```go
for i := range "né" {
	fmt.Print(i)
}
fmt.Println(" ", len("né"))
```

> [!question]- Đáp án (chuỗi ở dạng NFC)
> `01  3`. `range` trên string duyệt theo rune và cho chỉ số **byte** của mỗi rune. `n` là một rune ở byte 0, `é` là một rune ở byte 1 và chiếm 2 byte. `len` đếm byte, nên `len("né")` là 3. `Println(" ", 3)` in hai dấu cách vì `Println` luôn chèn một khoảng trắng giữa các đối số, và đối số đầu là chuỗi có một dấu cách.
>
> Nếu file lưu `é` ở dạng tổ hợp (chữ `e` cộng dấu combining), `len` sẽ là 4 và `range` sẽ cho ba vị trí. Vì vậy khi xử lý tiếng Việt, cần chuẩn hoá Unicode trước khi so sánh hoặc đếm ký tự.

### Bài 5: channel đã đóng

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
> `1 true;0 false;0 false;`. Nhận từ channel đã đóng trước tiên trả các giá trị còn trong buffer, rồi trả zero value với `ok == false`. `Print` chỉ chèn dấu cách giữa hai toán hạng khi **cả hai** đều không phải string. Ở đây có khoảng trắng giữa `v` và `ok` vì cả hai đều không phải string, còn `ok` và `";"` không có khoảng trắng vì `";"` là string.

### Bài 6: map chứa struct

```go
type P struct{ N int }
m := map[string]P{"a": {1}}
p := m["a"]
p.N = 2
fmt.Println(m["a"].N, p.N)
```

> [!question]- Đáp án
> `1 2`. `m["a"]` trả về một bản copy của struct. Sửa `p` không ảnh hưởng đến giá trị trong map. Muốn sửa, phải gán lại: `m["a"] = p`. Lệnh `m["a"].N = 2` không biên dịch, vì phần tử của map không phải biến có địa chỉ và không gán được field trực tiếp. Nếu cần sửa tại chỗ, dùng map với giá trị là pointer (`map[string]*P`).

## 2. Ngôn ngữ cơ bản

> [!question]- Vì sao Go không có class và inheritance?
> Go dùng composition bằng embedding và interface ngầm định. Một kiểu thoả interface khi có đủ method, không cần khai báo `implements`. Cách này giảm ghép chặt, tránh cây inheritance sâu, và cho phép interface được khai báo ở phía dùng. Đổi lại, không có override kiểu OOP, nên đôi khi phải viết thêm một method forwarding.

> [!question]- `:=` và `var` khác nhau như thế nào?
> `:=` chỉ dùng trong hàm, suy ra kiểu từ vế phải, và cần ít nhất một biến mới ở vế trái. Dễ gây shadowing: khai báo lại biến cùng tên trong block con tạo một biến mới, và gán nhầm vào biến mới đó không báo lỗi. `var` dùng được ở cấp package và khi muốn zero value rõ ràng.

> [!question]- defer, panic và recover chạy theo thứ tự nào?
> Khi panic, các `defer` của hàm hiện tại chạy theo thứ tự LIFO, rồi panic lan lên hàm gọi, và các `defer` của hàm đó chạy tiếp. `recover` chỉ có tác dụng khi được gọi trực tiếp trong một `defer`; nó dừng việc lan truyền và trả về giá trị panic. Hàm chứa `defer` đó sau đó return bình thường với giá trị trả về hiện tại.

> [!question]- `init()` chạy khi nào?
> Sau khi các biến cấp package của package đó đã được khởi tạo, và trước `main`. Các package phụ thuộc được khởi tạo trước. Nhiều `init()` trong cùng package chạy theo thứ tự xuất hiện trong file, và các file theo thứ tự tên file mà toolchain đưa vào. Nên giữ `init()` tối thiểu, vì không trả được lỗi.

## 3. Kiểu dữ liệu và interface

> [!question]- Array và slice khác nhau thế nào?
> Array có kích thước là một phần của kiểu, `[3]int` và `[4]int` là hai kiểu khác nhau, và gán array là copy toàn bộ. Slice là một header gồm pointer tới mảng, `len` và `cap`. Gán slice chỉ copy header, nên hai slice có thể cùng nhìn vào một mảng.

> [!question]- nil map và nil slice khác nhau ở đâu?
> Cả hai đều đọc được và có `len` bằng 0. `append` vào nil slice hợp lệ, vì runtime cấp mảng mới. Ghi vào nil map panic, vì không có bảng băm để ghi. Dùng `make(map[K]V)` trước khi ghi.

> [!question]- Value receiver hay pointer receiver?
> Dùng pointer receiver khi method cần sửa dữ liệu, khi struct lớn (tránh copy), hoặc khi struct chứa thứ không được copy như mutex. Giữ nhất quán trong một kiểu. Method set của `T` không gồm các method có pointer receiver, nên `T` không thoả interface mà đòi method đó, còn `*T` thì có.

> [!question]- Interface được cài đặt thế nào lúc chạy?
> Một giá trị interface là cặp (pointer tới bảng method, pointer tới dữ liệu). Bảng method (itab) chứa kiểu động và pointer tới từng method. Gọi method đi qua itab, nên có chi phí dispatch nhỏ so với gọi trực tiếp.

> [!question]- Khi nào dùng generics thay interface?
> Khi cần giữ kiểu cụ thể giữa đầu vào và đầu ra, như `Reverse` trả về đúng kiểu `IDs`, hoặc khi viết container và thuật toán áp dụng cho nhiều kiểu. Nếu chỉ cần gọi method, interface đủ và đơn giản hơn.

> [!question]- Wrap error để làm gì?
> Thêm ngữ cảnh vào lỗi bằng `fmt.Errorf("...: %w", err)` mà vẫn giữ lỗi gốc. Khi đó `errors.Is` và `errors.As` tìm được lỗi gốc qua chuỗi wrap, và người gọi có thể phân loại lỗi mà không cần so sánh chuỗi thông báo.

## 4. Concurrency

> [!question]- Unbuffered và buffered channel khác nhau thế nào?
> Unbuffered đồng bộ: gửi xong nghĩa là bên nhận đã lấy giá trị. Buffered tách rời cho tới khi buffer đầy: gửi xong chỉ nghĩa là giá trị đã vào queue.

> [!question]- Liệt kê các cách một goroutine bị leak.
> Gửi hoặc nhận mà không có ai đáp lại; chờ trên channel nil; `range` trên channel không bao giờ được đóng; không lắng nghe `ctx.Done()`; chờ lock không ai mở; I/O không có timeout. Phát hiện bằng profile goroutine và kiểm tra số goroutine trước và sau khi chạy.

> [!question]- Dừng nhiều goroutine cùng lúc thế nào?
> Huỷ một `context` (cách chuẩn, có cây và có lý do), hoặc đóng một channel `done` (broadcast). Dù cách nào, mỗi goroutine phải tự kiểm tra tín hiệu và return.

> [!question]- Mutex hay channel?
> Mutex để bảo vệ trạng thái dùng chung, như cache hoặc counter. Channel để chuyển quyền sở hữu dữ liệu, phát tín hiệu và phối hợp các giai đoạn của pipeline. Chọn theo bài toán, không theo sở thích.

> [!question]- `select` nhiều case cùng sẵn sàng thì sao?
> Runtime chọn ngẫu nhiên đồng đều giữa các case sẵn sàng. Không có ưu tiên theo thứ tự viết. Nếu cần ưu tiên, kiểm tra case ưu tiên trước bằng một `select` có `default`, rồi mới `select` đầy đủ.

> [!question]- Ghi map đồng thời xảy ra gì?
> Runtime phát hiện và dừng chương trình với thông báo `concurrent map writes`. Đây là lỗi fatal, không recover được bằng `defer`, khác với panic thông thường. Bảo vệ map bằng mutex, hoặc dùng `sync.Map` khi phù hợp.

## 5. Runtime

> [!question]- GMP là gì?
> Xem [bài scheduler](13-scheduler-memory-gc.md#1-mô-hình-gmp). Tóm lại: G là goroutine, M là thread, P là quyền chạy code Go và giữ run queue. Số P bằng `GOMAXPROCS`.

> [!question]- Work stealing là gì?
> Một P rảnh lấy một phần goroutine từ run queue của P khác để cân tải, thay vì để một thread bận trong khi các thread khác rỗi. Nhờ đó không cần một queue toàn cục bị khoá liên tục.

> [!question]- GC của Go hoạt động ra sao?
> Concurrent tri-color mark-and-sweep với write barrier. Chương trình dừng toàn bộ (STW) rất ngắn ở đầu và cuối chu kỳ. Không theo thế hệ, không compact. Điều chỉnh bằng `GOGC` và `GOMEMLIMIT`.

> [!question]- Cách giảm áp lực GC?
> Cấp sẵn capacity cho slice và map, tái sử dụng buffer, giảm pointer trong các cấu trúc lớn, stream thay vì đọc hết vào bộ nhớ, và giữ tham chiếu ngắn. Luôn đo bằng heap profile trước khi sửa.

## 6. Thiết kế và thực chiến

> [!question]- Cấu trúc một service Go?
> `cmd/` chứa điểm vào và lắp ráp dependency. `internal/` chia theo domain. Interface khai báo ở phía dùng. Context truyền xuyên suốt từ handler xuống tầng dữ liệu. Log ở ranh giới, như handler và worker, không rải khắp nơi.

> [!question]- Checklist HTTP server production?
> Timeout cho server và client, giới hạn kích thước body, graceful shutdown, middleware recover, structured log, metrics, health check, và không để lộ pprof ra ngoài. Xem chi tiết ở [bài thư viện chuẩn](16-standard-library.md).

> [!question]- Service chậm dần theo thời gian, điều tra thế nào?
> Theo dõi số goroutine và heap theo thời gian. Lấy goroutine profile và heap profile ở hai thời điểm, rồi so sánh để thấy cái gì tăng. Kiểm tra connection pool có cạn không, và có `resp.Body` hoặc `rows` nào chưa đóng không.

> [!question]- p99 latency cao bất thường, nguyên nhân có thể là gì?
> Xem trace để thấy GC pause và mark assist, mutex profile để tìm lock contention, và CPU throttling trong container (kiểm tra GOMAXPROCS và cgroup limit). Ngoài ra, một phụ thuộc bên ngoài thiếu timeout có thể kéo dài toàn bộ request.

## 7. Bài viết code

### In xen kẽ hai goroutine

Viết hai goroutine, một in số lẻ và một in số chẵn, sao cho kết quả luôn là `123456`.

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

Hai channel không buffer đóng vai trò "lượt": goroutine chỉ in khi nhận được lượt, rồi trao lượt cho bên kia. Thứ tự in được đảm bảo bởi việc đồng bộ, không phải bởi thời gian. Đoạn `odd <- struct{}{}` trong `main` trao lượt đầu tiên cho goroutine in số lẻ. Đây là mẫu cơ bản của ping-pong giữa hai goroutine.

### Cache an toàn có TTL

Viết cache có key là kiểu comparable, value là kiểu bất kỳ, và entry tự hết hạn sau một khoảng thời gian.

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

Cache này có ba điểm cần nói khi phỏng vấn. Thứ nhất, `Get` dùng `RLock` vì chỉ đọc, nên nhiều reader chạy song song. Thứ hai, entry hết hạn không bị xoá khỏi map: `Get` chỉ trả về `false`, và bộ nhớ không được giải phóng. Thứ ba, khi cần dọn dẹp, thêm một goroutine dùng `time.Ticker` để xoá định kỳ, và phải có cách dừng nó qua `Close` hoặc context, nếu không goroutine này leak mỗi khi tạo cache.

## 8. Ôn nhanh cho người biết JS và C#

| Bạn quen | Trong Go |
|---|---|
| `async/await` | gọi thẳng hàm đồng bộ; dùng `go` khi cần đồng thời |
| `Promise.all` | `errgroup` (x/sync), hoặc `WaitGroup` |
| `try/catch` | trả `error` và kiểm tra `if err != nil` |
| `finally`, `using` | `defer` |
| `CancellationToken`, `AbortSignal` | `context.Context` |
| LINQ, `map/filter` | vòng `for`, package `slices`, iterator |
| `null`, `?.` | `nil`, kiểm tra tường minh |
| `class` và inheritance | `struct`, embedding và interface |
| `private` và `public` | chữ thường và chữ hoa, theo package |
| `enum` | `type` kiểu nền cộng với `const` và `iota` |
| Lộ trình ưu tiên | interface, goroutine, channel là trọng tâm; pointer quan trọng không kém |

Khác biệt tư duy lớn nhất khi chuyển từ JS hoặc C#: Go không có exception để xử lý lỗi theo lối tập trung. Lỗi là giá trị và được kiểm tra ngay tại chỗ. Điều này tạo nhiều dòng `if err != nil`, nhưng luồng lỗi luôn nhìn thấy được trong code.

## Tham khảo

- [Go FAQ](https://go.dev/doc/faq)
- [Effective Go](https://go.dev/doc/effective_go)
- [A Tour of Go](https://go.dev/tour/)

**Bài trước:** [Thay đổi theo phiên bản](17-version-changes.md) · **Về đầu:** [Cài đặt và go mod](01-setup-modules.md)
