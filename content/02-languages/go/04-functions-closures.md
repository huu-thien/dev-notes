---
title: "Go: hàm, nhiều giá trị trả về và closure"
status: done
---

# Go: hàm, nhiều giá trị trả về và closure

> [!summary] Tóm tắt 30 giây
> - Hàm trả được **nhiều giá trị**; quy ước `(kết quả, error)` với `error` đứng cuối.
> - Không có overload, tham số mặc định hay tham số đặt tên. Thay bằng variadic, struct config hoặc **functional options**.
> - Hàm là **giá trị**: gán, truyền, trả về được.
> - **Closure** bắt **biến**, không bắt bản sao giá trị.

## Mục lục

- [1. Khai báo hàm](#1-khai-báo-hàm)
- [2. Nhiều giá trị trả về và named result](#2-nhiều-giá-trị-trả-về-và-named-result)
- [3. Variadic](#3-variadic)
- [4. Truyền tham số](#4-truyền-tham-số)
- [5. Hàm là giá trị](#5-hàm-là-giá-trị)
- [6. Closure](#6-closure)
- [7. Đệ quy](#7-đệ-quy)
- [8. Thay cho tham số tuỳ chọn](#8-thay-cho-tham-số-tuỳ-chọn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Khai báo hàm

```go
func add(a int, b int) int {
	return a + b
}

func add(a, b int) int { ... } // các tham số liền nhau cùng kiểu gộp được
```

Tên viết hoa thì export. Không cần khai báo trước khi dùng (thứ tự trong package không quan trọng).

## 2. Nhiều giá trị trả về và named result

```go
package main

import (
	"errors"
	"fmt"
)

func swap(a, b int) (int, int) {
	return b, a
}

func divide(a, b int) (int, error) {
	if b == 0 {
		return 0, errors.New("divide by zero")
	}
	return a / b, nil
}

// Named result: là biến cục bộ khởi tạo zero value, đồng thời làm tài liệu
func split(total int) (half, rest int) {
	half = total / 2
	rest = total - half
	return // "naked return", chỉ nên dùng ở hàm rất ngắn
}

func main() {
	x, y := swap(1, 2)
	fmt.Println(x, y) // 2 1

	q, err := divide(10, 0)
	fmt.Println(q, err) // 0 divide by zero

	h, r := split(7)
	fmt.Println(h, r) // 3 4

	_, only := swap(5, 6)
	fmt.Println(only) // 5
}
```

Khác với tuple của C#, các giá trị trả về **không phải một object**: phải nhận đủ (hoặc bỏ bằng `_`). Có thể chuyển thẳng cho hàm khác: `fmt.Println(swap(1, 2))`.

Mẫu "comma ok" cũng là nhiều giá trị: `v, ok := m[k]`, `v, ok := x.(T)`, `v, ok := <-ch`.

## 3. Variadic

Tham số cuối dạng `...T` nhận không hoặc nhiều giá trị, bên trong hàm là `[]T`.

```go
package main

import "fmt"

func sum(label string, nums ...int) {
	total := 0
	for _, n := range nums {
		total += n
	}
	fmt.Println(label, total, len(nums), nums == nil)
}

func mutate(nums ...int) { nums[0] = 99 }

func main() {
	sum("a")          // a 0 0 true
	sum("b", 1, 2, 3) // b 6 3 false

	s := []int{4, 5}
	sum("c", s...) // c 9 2 false

	mutate(s...)   // truyền CHÍNH slice đó, không copy
	fmt.Println(s) // [99 5]
}
```

> [!warning]
> `f(s...)` không tạo bản sao: hàm sửa phần tử thì slice gốc đổi theo. Ngược lại `f(1, 2)` tạo slice mới.

## 4. Truyền tham số

Luôn là **pass by value**. Muốn hàm sửa được biến của caller thì truyền con trỏ.

```go
package main

import "fmt"

type Point struct{ X int }

func byValue(p Point)    { p.X = 100 }
func byPointer(p *Point) { p.X = 100 }
func mapWrite(m map[string]int) { m["a"] = 1 }
func grow(s []int)       { s = append(s, 4) }

func main() {
	p := Point{X: 1}
	byValue(p)
	fmt.Println(p.X) // 1
	byPointer(&p)
	fmt.Println(p.X) // 100

	m := map[string]int{}
	mapWrite(m)
	fmt.Println(m) // map[a:1]

	s := []int{1, 2, 3}
	grow(s)
	fmt.Println(s) // [1 2 3]
}
```

`map` sửa được vì giá trị được copy là con trỏ tới bảng băm. `append` không ảnh hưởng caller vì độ dài nằm trong bản copy của slice header ([bài slice](05-arrays-slices.md)). Muốn thay đổi thì **return** slice mới.

Go không tối ưu tail call. Giá trị trả con trỏ tới biến cục bộ là an toàn: compiler tự đưa biến lên heap ([bộ nhớ](13-scheduler-memory-gc.md)).

## 5. Hàm là giá trị

```go
package main

import (
	"fmt"
	"slices"
	"strings"
)

type Op func(int, int) int

var ops = map[string]Op{
	"+": func(a, b int) int { return a + b },
	"*": func(a, b int) int { return a * b },
}

func apply(nums []int, f func(int) int) []int {
	out := make([]int, len(nums))
	for i, n := range nums {
		out[i] = f(n)
	}
	return out
}

type Greeter struct{ prefix string }

func (g Greeter) Greet(name string) string { return g.prefix + name }

func main() {
	fmt.Println(ops["+"](2, 3), ops["*"](2, 3))                   // 5 6
	fmt.Println(apply([]int{1, 2}, func(n int) int { return n * 10 })) // [10 20]

	// Method value: receiver được "đóng gói" vào hàm
	hello := Greeter{"hi "}.Greet
	fmt.Println(hello("An")) // hi An

	// Method expression: receiver thành tham số đầu
	g := Greeter.Greet
	fmt.Println(g(Greeter{"yo "}, "Bo")) // yo Bo

	words := []string{"b", "A", "c"}
	slices.SortFunc(words, func(a, b string) int {
		return strings.Compare(strings.ToLower(a), strings.ToLower(b))
	})
	fmt.Println(words) // [A b c]

	var fn func()
	fmt.Println(fn == nil) // true
}
```

Hàm chỉ so sánh được với `nil`, nên không làm key của map được. Gọi hàm `nil` sẽ panic. Method value `x.M` trên con trỏ nil với value receiver panic ngay lúc lấy giá trị.

## 6. Closure

Closure là hàm tham chiếu biến bên ngoài thân nó. Biến đó sống chừng nào closure còn sống.

```go
package main

import "fmt"

func counter() func() int {
	n := 0
	return func() int {
		n++
		return n
	}
}

func main() {
	a, b := counter(), counter()
	fmt.Println(a(), a(), a()) // 1 2 3
	fmt.Println(b())           // 1

	x := 1
	show := func() { fmt.Println(x) }
	x = 2
	show() // 2

	// Muốn chốt giá trị: truyền làm tham số
	frozen := func(v int) func() { return func() { fmt.Println(v) } }(x)
	x = 3
	frozen() // 2
}
```

```mermaid
flowchart LR
    A["func value a"] --> C["closure: code + &n"]
    C --> N["n = 3 (trên heap)"]
    B["func value b"] --> D["closure: code + &n"]
    D --> M["n = 1 (biến khác)"]
```

### Ứng dụng: middleware, memoize

```go
package main

import "fmt"

type Handler func(string) string

type Middleware func(Handler) Handler

func tag(name string) Middleware {
	return func(next Handler) Handler {
		return func(req string) string {
			return "<" + name + ">" + next(req) + "</" + name + ">"
		}
	}
}

func chain(h Handler, mws ...Middleware) Handler {
	for i := len(mws) - 1; i >= 0; i-- {
		h = mws[i](h)
	}
	return h
}

func memoize[K comparable, V any](f func(K) V) func(K) V {
	cache := map[K]V{}
	return func(k K) V {
		if v, ok := cache[k]; ok {
			return v
		}
		v := f(k)
		cache[k] = v
		return v
	}
}

func main() {
	h := chain(func(s string) string { return s }, tag("log"), tag("auth"))
	fmt.Println(h("ok")) // <log><auth>ok</auth></log>

	calls := 0
	sq := memoize(func(n int) int { calls++; return n * n })
	fmt.Println(sq(4), sq(4), calls) // 16 16 1
}
```

`memoize` này **không an toàn** khi gọi từ nhiều goroutine; cần `sync.Mutex` hoặc `sync.Map` ([bài sync](12-sync-context-patterns.md)).

## 7. Đệ quy

Hàm cấp package đệ quy bình thường. Closure đệ quy phải khai báo biến trước:

```go
package main

import "fmt"

func main() {
	var fib func(int) int
	fib = func(n int) int {
		if n < 2 {
			return n
		}
		return fib(n-1) + fib(n-2)
	}
	fmt.Println(fib(10)) // 55
}
```

Stack của goroutine tự giãn (mặc định tối đa 1 GB trên 64-bit), nên đệ quy sâu ít khi tràn, nhưng đệ quy vô hạn vẫn làm chết chương trình với `stack overflow` (không recover được).

## 8. Thay cho tham số tuỳ chọn

| Cách | Khi nào dùng |
|---|---|
| Nhiều hàm tên khác nhau (`New`, `NewWithTimeout`) | 1–2 biến thể |
| Struct config, zero value = mặc định | Nhiều tuỳ chọn, rõ ràng, dễ đọc |
| **Functional options** | Thư viện công khai cần mở rộng mà không phá API |

```go
package main

import (
	"fmt"
	"time"
)

type Server struct {
	addr    string
	timeout time.Duration
}

type Option func(*Server)

func WithTimeout(d time.Duration) Option {
	return func(s *Server) { s.timeout = d }
}

func NewServer(addr string, opts ...Option) *Server {
	s := &Server{addr: addr, timeout: 30 * time.Second}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

func main() {
	a := NewServer(":8080")
	b := NewServer(":9090", WithTimeout(time.Second))
	fmt.Println(a.addr, a.timeout) // :8080 30s
	fmt.Println(b.addr, b.timeout) // :9090 1s
}
```

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Bỏ qua error: `v, _ := f()` | Xử lý hoặc trả lên |
| `append` vào tham số slice và mong caller thấy | Return slice mới |
| Naked return trong hàm dài | Return tường minh |
| Closure dùng chung biến giữa nhiều goroutine không đồng bộ | Truyền tham số, dùng mutex hoặc channel |
| Trả `bool` + nhiều cờ tham số `f(true, false)` | Struct config hoặc kiểu riêng |

## 10. Câu hỏi phỏng vấn

> [!question]- Go truyền tham số theo giá trị hay tham chiếu?
> Luôn theo giá trị. Slice, map, channel, func trông như tham chiếu vì giá trị của chúng chứa con trỏ.

> [!question]- Closure bắt giá trị hay biến?
> Bắt biến. Thay đổi sau khi tạo closure vẫn được nhìn thấy, và closure làm biến đó thoát lên heap nếu nó sống lâu hơn hàm.

> [!question]- Functional options giải quyết gì?
> Tham số tuỳ chọn có mặc định, thêm tuỳ chọn mới không đổi chữ ký hàm, mỗi option tự validate được.

## Tham khảo

- [Go spec: Function declarations](https://go.dev/ref/spec#Function_declarations)
- [Effective Go: Functions](https://go.dev/doc/effective_go#functions)

**Bài trước:** [Control flow và defer](03-control-flow-defer.md) · **Bài tiếp:** [Array và slice](05-arrays-slices.md)
