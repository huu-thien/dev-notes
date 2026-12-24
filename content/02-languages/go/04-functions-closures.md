---
title: "Go: hàm, nhiều giá trị trả về và closure"
status: done
---

# Go: hàm, nhiều giá trị trả về và closure

> [!summary] Tóm tắt
> - Hàm trả được **nhiều giá trị**. Quy ước là `(kết quả, error)` với `error` đứng cuối, và caller phải nhận hoặc bỏ có chủ đích.
> - Không có overload, tham số mặc định hay tham số đặt tên khi gọi. Thay bằng variadic, struct config hoặc **functional options**.
> - Mọi tham số truyền theo **giá trị**. Muốn hàm sửa được biến của caller, truyền pointer.
> - Hàm là **giá trị**: gán, truyền và trả về được. **Closure** bắt **biến** (tham chiếu tới ô nhớ), không bắt bản sao giá trị tại thời điểm tạo.

## Mục lục

- [1. Khai báo hàm](#1-khai-báo-hàm)
- [2. Nhiều giá trị trả về và named result](#2-nhiều-giá-trị-trả-về-và-named-result)
- [3. Variadic](#3-variadic)
- [4. Truyền tham số](#4-truyền-tham-số)
- [5. Hàm là giá trị](#5-hàm-là-giá-trị)
- [6. Closure](#6-closure)
- [7. Recursion](#7-đệ-quy)
- [8. Thay cho tham số tuỳ chọn](#8-thay-cho-tham-số-tuỳ-chọn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Khai báo hàm

```go
func add(a int, b int) int {
	return a + b
}

func add2(a, b int) int { // các tham số liền nhau cùng kiểu được gộp
	return a + b
}
```

Tên bắt đầu bằng chữ hoa thì được export khỏi package, như đã nói ở [bài cú pháp](02-syntax-types.md). Thứ tự khai báo hàm trong package không quan trọng: compiler đọc toàn bộ package trước khi kiểm tra tên, nên hàm có thể gọi một hàm được khai báo phía dưới.

Tham số có kiểu bắt buộc. Không có tham số mặc định, và không có cách gọi `add(b=2, a=1)`. Thứ tự tham số là hợp đồng duy nhất giữa caller và hàm. Lý do thiết kế này: khi đọc `f(true, false, nil)`, không có gì nói cho người đọc biết mỗi giá trị nghĩa là gì. Phần 8 nói cách Go giải quyết điều này.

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

// Named result: là biến cục bộ được khởi tạo zero value, đồng thời làm tài liệu
func split(total int) (half, rest int) {
	half = total / 2
	rest = total - half
	return // "naked return": trả về hai biến đã đặt tên, chỉ nên dùng trong hàm rất ngắn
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

Nhiều giá trị trả về không tạo ra một object như tuple trong C#. Caller phải nhận đủ số giá trị, hoặc bỏ có chủ đích bằng `_`. Không có cách lấy giá trị đầu mà bỏ qua phần còn lại một cách ngầm định. Trình biên dịch báo lỗi nếu số lượng không khớp. Ngoài ra, một lời gọi có nhiều giá trị có thể được truyền thẳng vào hàm khác khi số lượng và kiểu khớp: `fmt.Println(swap(1, 2))` hợp lệ.

**Named result** làm hai việc. Một là làm tài liệu: `(half, rest int)` cho người đọc biết giá trị nào là gì mà không cần đọc thân hàm. Hai là khởi tạo biến cục bộ với zero value, và defer có thể đọc hay sửa biến đó ([bài defer](03-control-flow-defer.md)). Naked return là `return` không có đối số, trả về giá trị hiện tại của các biến đã đặt tên. Trong hàm dài, naked return khiến người đọc phải lần ngược lên để biết trả về cái gì, nên giới hạn ở hàm ngắn.

Mẫu **comma ok** cũng là nhiều giá trị, và đây là cách Go thay cho exception khi không tìm thấy thứ gì. `v, ok := m[k]`, `v, ok := x.(T)`, và `v, ok := <-ch` đều trả về một cờ bool để caller biết giá trị có tồn tại hay không, thay vì phải bắt lỗi.

## 3. Variadic

Tham số cuối có dạng `...T` nhận không hoặc nhiều giá trị. Bên trong hàm, tham số này có kiểu `[]T`:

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
	sum("a")          // a 0 0 true: không truyền gì thì nums là nil
	sum("b", 1, 2, 3) // b 6 3 false: compiler tạo một slice mới từ các đối số

	s := []int{4, 5}
	sum("c", s...) // c 9 2 false: truyền slice có sẵn bằng ...

	mutate(s...)   // truyền CHÍNH slice đó, không copy
	fmt.Println(s) // [99 5]
}
```

Điểm dễ nhầm nằm ở `s...`. Khi viết `f(s...)`, hàm nhận **chính backing array** của `s`, không phải bản sao. Hàm sửa phần tử thì slice gốc cũng đổi. Ngược lại, `f(1, 2)` để compiler tạo slice mới, nên không có chuyện chia sẻ. Trong ví dụ, `mutate(s...)` sửa `s[0]` thành `99`.

Nếu hàm không muốn sửa đầu vào của caller, sao chép trước: `f(slices.Clone(s)...)`.

## 4. Truyền tham số

Go luôn truyền **theo giá trị**: hàm nhận bản copy của đối số. Muốn hàm sửa được biến của caller, truyền pointer.

```go
package main

import "fmt"

type Point struct{ X int }

func byValue(p Point)           { p.X = 100 }
func byPointer(p *Point)        { p.X = 100 }
func mapWrite(m map[string]int) { m["a"] = 1 }
func grow(s []int)              { s = append(s, 4) }

func main() {
	p := Point{X: 1}
	byValue(p)
	fmt.Println(p.X) // 1: bản copy bị sửa, bản gốc không đổi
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

Ví dụ này phân biệt ba trường hợp, và chúng xuất phát từ cùng một quy tắc:

- **Struct** được copy toàn bộ. `byValue` sửa bản copy, nên `p.X` của caller vẫn là `1`.
- **Map** được copy là một header chứa pointer tới bảng băm. Hàm sửa qua pointer đó, nên caller thấy thay đổi.
- **Slice** cũng là header, nhưng `append` có thể cần cấp backing array mới và thay `ptr` trong header. Khi đó chỉ bản copy trong `grow` được cập nhật. Caller giữ header cũ với `len` 3, nên `s` vẫn là `[1 2 3]`. Muốn thay đổi thì **return** slice mới, như `s = grow(s)` ([bài slice](05-arrays-slices.md) mô tả chi tiết hơn).

Hai điều thường bị nhầm với "truyền tham chiếu": hàm sửa **phần tử** của slice, hoặc sửa **field** qua map của struct, thì caller thấy. Hàm gán lại **toàn bộ** biến slice hay map (ví dụ `m = make(...)`), thì caller không thấy.

Về pointer trả về từ hàm: `return &x` với `x` là biến cục bộ là an toàn. Compiler phân tích **escape** và nhận ra `x` sống lâu hơn hàm, nên đặt nó trên heap và GC quản lý ([bài bộ nhớ](13-scheduler-memory-gc.md)). Go không làm tail call optimization, nên recursion sâu vẫn tốn stack.

## 5. Hàm là giá trị

Hàm có kiểu, và giá trị hàm có thể gán vào biến, truyền làm đối số, lưu trong map hay struct:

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
	fmt.Println(ops["+"](2, 3), ops["*"](2, 3))                       // 5 6
	fmt.Println(apply([]int{1, 2}, func(n int) int { return n * 10 })) // [10 20]

	// Method value: receiver được copy (hoặc lấy địa chỉ) và đóng gói vào hàm
	hello := Greeter{"hi "}.Greet
	fmt.Println(hello("An")) // hi An

	// Method expression: receiver thành tham số đầu tiên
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

Có ba điểm kỹ thuật ở đây. Thứ nhất, `Op` là kiểu có tên, nên `map[string]Op` gọn hơn viết lại chữ ký. Thứ hai, `hello := Greeter{"hi "}.Greet` là **method value**: receiver được tính và lưu lại lúc tạo, giống quy tắc 2 của defer. Thứ ba, `Greeter.Greet` là **method expression**, biến receiver thành tham số đầu, nên hàm có chữ ký `func(Greeter, string) string`.

Hàm chỉ so sánh được với `nil`, nên không làm key của map được. Gọi hàm `nil` sẽ panic. Method value `x.M` trên pointer nil với receiver là giá trị sẽ panic ngay lúc lấy giá trị, vì compiler phải dereference pointer để copy receiver.

## 6. Closure

Closure là hàm tham chiếu tới biến ở phạm vi bao quanh nó. Về cơ chế, một giá trị hàm có closure gồm hai phần: pointer tới code của hàm, và pointer tới các biến được bắt. Biến được bắt bằng **tham chiếu tới ô nhớ**, không phải copy giá trị. Khi closure sống lâu hơn hàm tạo ra nó, các biến đó được compiler đưa lên heap.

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
	fmt.Println(b())           // 1: mỗi lần gọi counter() tạo một biến n riêng

	x := 1
	show := func() { fmt.Println(x) }
	x = 2
	show() // 2: closure đọc x tại thời điểm chạy, không phải lúc tạo

	// Muốn chốt giá trị tại thời điểm tạo: truyền làm tham số, hàm bên trong nhận bản copy
	frozen := func(v int) func() { return func() { fmt.Println(v) } }(x)
	x = 3
	frozen() // 2
}
```

Trong `counter`, biến `n` tồn tại vì closure trả về còn giữ tham chiếu tới nó. Mỗi lần gọi `counter()` tạo một `n` mới, nên `a` và `b` độc lập. Đây là cách Go làm state riêng cho từng closure mà không cần class.

Ví dụ `show` và `frozen` cho thấy khác biệt quan trọng nhất. `show` thấy giá trị mới nhất của `x`, vì nó tham chiếu biến. `frozen` truyền `x` vào tham số của hàm bao ngoài, nên hàm bên trong bắt biến `v` có giá trị copy tại thời điểm đó.

```mermaid
flowchart LR
    A["func value a"] --> C["closure: code + &n"]
    C --> N["n = 3 (trên heap)"]
    B["func value b"] --> D["closure: code + &n"]
    D --> M["n = 1 (biến khác)"]
```

### Ứng dụng: middleware và memoize

Closure cho phép kết hợp hàm mà không cần interface. Ví dụ dưới đây là mẫu middleware của HTTP handler:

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

// chain bọc từ trong ra ngoài: mws[0] là lớp ngoài cùng khi chạy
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
	first, second := sq(4), sq(4) // tách riêng: Go không đặc tả thứ tự đọc biến so với lời gọi hàm trong cùng biểu thức
	fmt.Println(first, second, calls) // 16 16 1: lần 2 lấy từ cache, không gọi f
}
```

`chain` duyệt từ cuối lên đầu, vì mỗi middleware nhận handler bên trong và trả về handler bọc nó. Vì bọc từ trong ra ngoài, `tag("log")` là lớp ngoài cùng khi chạy, và kết quả là `<log><auth>ok</auth></log>`.

`memoize` là closure có state: `cache` được giữ bởi closure trả về. Hàm này **không an toàn** khi nhiều goroutine gọi cùng lúc, vì ghi vào map đồng thời là lỗi fatal. Cần `sync.Mutex` hoặc `sync.Map` ([bài sync](12-sync-context-patterns.md)).

## 7. Recursion

Hàm cấp package recursion bình thường, vì tên của nó đã có trong phạm vi package. Closure recursion phải khai báo biến trước, rồi mới gán hàm vào, vì tại thời điểm viết `func(...)` tên `fib` chưa tồn tại:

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

Recursion phải có **base case** (`n < 2` ở đây) để dừng. Mỗi lời gọi chiếm một khung trên stack của goroutine. Stack này tự giãn khi cần, với giới hạn mặc định tối đa 1 GB trên hệ 64-bit. Vì vậy recursion sâu vài trăm nghìn tầng thường vẫn chạy, nhưng recursion vô hạn sẽ làm process chết với `stack overflow`, và không thể recover. Với dữ liệu lớn, vòng lặp với stack tường minh an toàn hơn.

## 8. Thay cho tham số tuỳ chọn

Go không có tham số mặc định, nên có ba cách phổ biến để hàm nhận nhiều tuỳ chọn:

| Cách | Khi nào dùng |
|---|---|
| Nhiều hàm tên khác nhau (`New`, `NewWithTimeout`) | 1–2 biến thể, ít khả năng mở rộng |
| Struct config, zero value là mặc định | Nhiều tuỳ chọn, cần rõ ràng và dễ đọc |
| **Functional options** | Thư viện công khai cần thêm tuỳ chọn mà không phá chữ ký của `New` |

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
	s := &Server{addr: addr, timeout: 30 * time.Second} // mặc định đặt trước
	for _, opt := range opts {
		opt(s) // mỗi option tự sửa server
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

Functional options kết hợp ba tính chất: có giá trị mặc định, thêm tuỳ chọn mới không đổi chữ ký `NewServer` nên không phá caller cũ, và mỗi option là một hàm nên có thể validate khi áp dụng. Đổi lại, code phức tạp hơn struct config, nên với ứng dụng nội bộ thường chọn struct config là đủ.

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| Bỏ qua error: `v, _ := f()` | Xử lý hoặc trả lên | Lỗi bị nuốt, hàm trả về zero value mà không ai biết |
| `append` vào tham số slice và mong caller thấy | Return slice mới | Header của caller không đổi, xem mục 4 |
| Naked return trong hàm dài | Return tường minh | Người đọc phải lần ngược để biết trả về gì |
| Closure dùng chung biến giữa nhiều goroutine không đồng bộ | Truyền tham số, dùng mutex hoặc channel | Có data race, và kết quả không xác định |
| Gọi `f(true, false, nil)` với nhiều cờ | Struct config hoặc kiểu riêng (`type Mode int`) | Không đọc được ý nghĩa của từng giá trị |

## 10. Câu hỏi phỏng vấn

> [!question]- Go truyền tham số theo giá trị hay tham chiếu?
> Luôn theo giá trị. Slice, map, channel và func trông như tham chiếu vì giá trị của chúng là một header chứa pointer. Hàm sửa phần tử hoặc sửa qua pointer thì caller thấy. Hàm gán lại chính header thì caller không thấy.

> [!question]- Closure bắt giá trị hay biến?
> Bắt biến, tức là tham chiếu tới ô nhớ. Thay đổi sau khi tạo closure vẫn được nhìn thấy. Nếu closure sống lâu hơn hàm tạo ra nó, compiler đưa biến đó lên heap.

> [!question]- Functional options giải quyết vấn đề gì?
> Tham số tuỳ chọn có mặc định, thêm tuỳ chọn mới không đổi chữ ký hàm, và mỗi option tự validate được. Đây là lý do thư viện công khai thường dùng mẫu này.

> [!question]- Vì sao `var fib func(int) int` phải khai báo trước khi gán closure recursion?
> Vì khi compiler đọc biểu thức `func(n int) int {...}`, tên `fib` chưa được gán. Khai báo trước đưa tên vào scope, và closure bắt chính biến đó, nên khi chạy `fib` đã có giá trị.

## Tham khảo

- [Go spec: Function declarations](https://go.dev/ref/spec#Function_declarations)
- [Effective Go: Functions](https://go.dev/doc/effective_go#functions)

**Bài trước:** [Control flow và defer](03-control-flow-defer.md) · **Bài tiếp:** [Array và slice](05-arrays-slices.md)
