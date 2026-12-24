---
title: "Go: generics và iterator (range-over-func)"
status: done
---

# Go: generics và iterator (range-over-func)

> [!summary] Tóm tắt
> - **Generics** (từ Go 1.18): hàm và kiểu có tham số kiểu trong `[]`, compiler kiểm tra kiểu lúc biên dịch. Ràng buộc là một **constraint**, về cú pháp là một interface nhưng dùng để lọc kiểu lúc biên dịch.
> - `comparable` cho phép `==` và làm key map; `cmp.Ordered` cho phép `<`. `~int` nghĩa là mọi kiểu có underlying type `int`, kể cả kiểu đặt tên mới như `type Celsius int`.
> - **Range-over-func** (từ Go 1.23): `for range` chạy được trên hàm có dạng `func(yield func(V) bool)`. Kiểu chuẩn là `iter.Seq[V]` và `iter.Seq2[K, V]`. Đây là mô hình **push**: iterator gọi `yield` cho từng phần tử, không cần goroutine hay channel.
> - Hợp đồng quan trọng nhất: khi `yield` trả `false` (vòng lặp đã `break`, `return` hoặc `goto` ra ngoài), iterator **phải return** ngay. Gọi `yield` thêm một lần nữa làm chương trình panic.
> - Generic method trên kiểu cụ thể mới được phép từ **Go 1.27**. Trước đó method không có tham số kiểu riêng.

## Mục lục

- [1. Vì sao cần generics](#1-vì-sao-cần-generics)
- [2. Hàm generic và suy luận kiểu](#2-hàm-generic-và-suy-luận-kiểu)
- [3. Constraint và type set](#3-constraint-và-type-set)
- [4. Kiểu generic](#4-kiểu-generic)
- [5. Giới hạn của generics](#5-giới-hạn-của-generics)
- [6. Generics hay interface](#6-generics-hay-interface)
- [7. Iterator và range-over-func](#7-iterator-và-range-over-func)
- [8. Viết pipeline iterator](#8-viết-pipeline-iterator)
- [9. Pull iterator](#9-pull-iterator)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần generics

Trước Go 1.18, muốn cộng một slice số nguyên và một slice số thực, bạn phải viết hai hàm `SumInts` và `SumFloats` gần như giống hệt nhau. Cách còn lại là viết một hàm nhận `[]any` rồi dùng type assertion. Cách này chạy được, nhưng lỗi kiểu chỉ lộ ra lúc chạy: truyền nhầm `[]string` vào là panic ở dòng assertion, không có gì báo khi biên dịch.

Generics giải quyết đúng chỗ này. Bạn viết thân hàm một lần với tham số kiểu `T`, và compiler kiểm tra mọi lệnh gọi tại thời điểm biên dịch: `Sum([]string{...})` không biên dịch được nếu `string` không thoả constraint. Về cách thực thi, compiler sinh code riêng cho từng nhóm kiểu có cùng cách lưu trữ (gọi là GC shape), và dùng một **dictionary** chứa thông tin kiểu cho phần còn lại. Chi tiết này là cài đặt nội bộ, có thể đổi giữa các phiên bản, nên khi cần hiệu năng thì đo bằng benchmark thay vì giả định generic luôn nhanh hơn hay chậm hơn bản viết tay.

## 2. Hàm generic và suy luận kiểu

```go
package main

import (
	"cmp"
	"fmt"
	"strconv"
)

func Map[T, U any](s []T, f func(T) U) []U {
	out := make([]U, len(s))
	for i, v := range s {
		out[i] = f(v)
	}
	return out
}

func MaxOf[T cmp.Ordered](first T, rest ...T) T {
	m := first
	for _, v := range rest {
		m = max(m, v) // max là builtin từ Go 1.21, nhận kiểu thoả cmp.Ordered
	}
	return m
}

func Index[T comparable](s []T, target T) int {
	for i, v := range s {
		if v == target {
			return i
		}
	}
	return -1
}

func Zero[T any]() T {
	var z T
	return z
}

func main() {
	strs := Map([]int{1, 2}, strconv.Itoa) // T, U được suy luận
	fmt.Printf("%q\n", strs)               // ["1" "2"]
	fmt.Println(MaxOf(3, 9, 2), MaxOf("a", "b")) // 9 b
	fmt.Println(Index([]string{"x", "y"}, "y"))  // 1
	fmt.Println(Zero[int](), Zero[*int]())       // 0 <nil>
}
```

Compiler suy luận kiểu từ đối số. Với `Map([]int{1, 2}, strconv.Itoa)`, nó đọc `T = int` từ slice, rồi đọc `U = string` từ kiểu của `strconv.Itoa` là `func(int) string`. Suy luận chỉ dùng được khi có đối số mang thông tin kiểu. `Zero[T]()` không có đối số nào, nên bạn phải chỉ rõ `Zero[int]()`; nếu viết `Zero()` thì compiler báo không suy luận được `T`.

Trong `MaxOf`, phép `m = max(m, v)` chỉ biên dịch vì `cmp.Ordered` đảm bảo mọi kiểu trong tập đó hỗ trợ `<`. Nếu bạn đổi constraint thành `any`, dòng này sẽ lỗi ngay khi biên dịch, không đợi đến lúc chạy.

## 3. Constraint và type set

Constraint là một interface, nhưng ngoài method nó còn có thể liệt kê **type set**: tập các kiểu được phép làm đối số. Một interface chỉ có union như `~int | ~float64` không cài đặt được method nào; nó chỉ là một bộ lọc kiểu lúc biên dịch.

```go
package main

import (
	"fmt"
	"strings"
)

type Number interface {
	~int | ~int64 | ~float64
}

func Sum[T Number](s []T) (total T) {
	for _, v := range s {
		total += v // toán tử + có ở mọi kiểu trong type set
	}
	return
}

type Celsius float64

type Named interface {
	comparable
	Name() string
}

type City string

func (c City) Name() string { return strings.ToUpper(string(c)) }

func Names[T Named](items []T) []string {
	seen := map[T]bool{} // T phải comparable để làm key map
	var out []string
	for _, it := range items {
		if !seen[it] {
			seen[it] = true
			out = append(out, it.Name())
		}
	}
	return out
}

// S là slice của E. Nhờ tách hai tham số, Reverse trả về đúng kiểu S ban đầu
// (ví dụ IDs), không bị đổi thành []E.
func Reverse[S ~[]E, E any](s S) S {
	out := make(S, len(s))
	for i, v := range s {
		out[len(s)-1-i] = v
	}
	return out
}

type IDs []int

func main() {
	fmt.Println(Sum([]int{1, 2, 3}))                  // 6
	fmt.Println(Sum([]Celsius{1.5, 2}))               // 3.5
	fmt.Println(Names([]City{"hue", "hue", "vinh"}))  // [HUE VINH]
	fmt.Printf("%T %v\n", Reverse(IDs{1, 2}), Reverse(IDs{1, 2})) // main.IDs [2 1]
}
```

Hai chỗ cần để ý. Thứ nhất, `Sum([]Celsius{...})` chạy được nhờ `~float64`: `Celsius` không phải `float64`, nhưng underlying type của nó là `float64`. Nếu viết `float64` không có dấu `~`, lệnh gọi này không biên dịch. Thứ hai, `Named` nhúng `comparable` để `map[T]bool` hợp lệ. Hai constraint phải được thoả đồng thời: `City` vừa comparable (vì là kiểu string) vừa có method `Name`.

Bảng dưới tóm tắt những gì một constraint cho phép bạn làm với giá trị kiểu `T`:

| Constraint | Cho phép |
|---|---|
| `any` | gán, truyền, đưa vào `fmt`; không so sánh bằng `==` |
| `comparable` | `==`, `!=`, dùng làm key map |
| `cmp.Ordered` | `<`, `<=`, `>`, `>=`, và `==` |
| `~T` | mọi kiểu có underlying type là `T` |
| `A \| B` | hợp các kiểu; chỉ dùng được thao tác chung của tất cả các kiểu trong tập |
| interface có method | gọi method đó |

Với union, compiler chỉ cho dùng thao tác mà mọi kiểu trong union đều hỗ trợ. Nếu `Number` gồm cả `string` thì `total += v` sẽ vẫn có `+`, nhưng phép `*` sẽ lỗi biên dịch vì `string` không có `*`.

## 4. Kiểu generic

Kiểu cũng có thể có tham số kiểu. Ví dụ dưới đây là một stack, và một kiểu `Result` mang kết quả cùng lỗi.

```go
package main

import "fmt"

type Stack[T any] struct{ items []T }

func (s *Stack[T]) Push(v T) { s.items = append(s.items, v) }

func (s *Stack[T]) Pop() (T, bool) {
	var zero T
	if len(s.items) == 0 {
		return zero, false
	}
	v := s.items[len(s.items)-1]
	// Ghi zero vào ô vừa bỏ để slice không giữ tham chiếu tới object đã pop.
	// Nếu không, GC vẫn thấy object đó còn sống qua backing array.
	s.items[len(s.items)-1] = zero
	s.items = s.items[:len(s.items)-1]
	return v, true
}

type Result[T any] struct {
	Value T
	Err   error
}

// Generic type alias: từ Go 1.24 được hỗ trợ đầy đủ.
type Set[T comparable] = map[T]struct{}

func main() {
	var s Stack[string]
	s.Push("a")
	s.Push("b")
	v, ok := s.Pop()
	fmt.Println(v, ok) // b true

	r := Result[int]{Value: 1}
	fmt.Printf("%T\n", r) // main.Result[int]

	set := Set[int]{1: {}}
	fmt.Println(len(set)) // 1
}
```

Mỗi cách khởi tạo kiểu generic như `Stack[string]` là một kiểu riêng biệt. `Stack[string]` và `Stack[int]` không gán cho nhau được, và `%T` in ra tên có tham số kiểu, như `main.Result[int]`. Đây là lý do thư viện có thể viết một lần và dùng được cho nhiều kiểu mà không mất an toàn kiểu.

Việc zero hoá ô trong `Pop` không phải chi tiết nhỏ. Garbage collector theo dõi các pointer còn sống trong backing array, kể cả những ô nằm ngoài `len`. Nếu bỏ qua bước này, một stack dài có thể giữ các object đã pop rất lâu, và đó là một dạng leak bộ nhớ dù code không sai logic.

## 5. Giới hạn của generics

Các giới hạn sau có hiệu lực đến hết Go 1.26:

- **Method không được khai báo tham số kiểu riêng.** Bạn không viết được `func (s *Stack[T]) Map[U any](f func(T) U) U` ở các bản đó. Cách làm là viết hàm cấp package: `func MapStack[T, U any](s *Stack[T], f func(T) U) ...`.
- **Từ Go 1.27**, method khai báo được tham số kiểu riêng trên kiểu cụ thể, ví dụ `func (r *Rand) N[Int intType](n Int) Int` trong `math/rand/v2`. Giới hạn vẫn còn: interface method không được có tham số kiểu, và method generic không dùng để thoả mãn một interface.
- **Không có variance.** `Stack[Dog]` không phải `Stack[Animal]`, dù `Dog` implement `Animal`. Đây là khác biệt lớn với C# (có `in`/`out` trên interface) và với cách Java dùng wildcard.
- **Không truy cập field chung qua type parameter.** Compiler không biết `T` có field nào. Muốn đọc dữ liệu chung, bạn phải khai báo method trong constraint.
- **Type switch trên tham số kiểu** phải đi qua interface: `switch x := any(v).(type) { ... }`.
- **Constraint tự tham chiếu** được cho phép từ Go 1.26: `type Adder[A Adder[A]] interface { Add(A) A }`. Trước đó, một kiểu generic không được tham chiếu chính nó trong danh sách tham số kiểu.

```go
// Go 1.27+: generic method trên kiểu cụ thể
func (r *Rand) N[Int intType](n Int) Int
```

## 6. Generics hay interface

Generics và interface đều cho phép viết code chung cho nhiều kiểu, nhưng cơ chế khác nhau. Interface dùng **dynamic dispatch**: một giá trị interface lưu cặp (kiểu động, pointer dữ liệu), và lời gọi method đi qua bảng method (itab) lúc chạy. Generics thì compiler biết kiểu cụ thể lúc biên dịch, nên có thể giữ nguyên kiểu vào và kiểu ra mà không boxing.

Chọn theo tình huống:

| Tình huống | Chọn |
|---|---|
| Container, thuật toán áp dụng cho mọi kiểu (`slices`, `maps`) | Generics |
| Cần giữ nguyên kiểu vào và ra, ví dụ `Reverse` trả về `IDs` chứ không phải `[]int` | Generics |
| Chỉ cần gọi method | Interface, đơn giản hơn |
| Các phần tử có kiểu khác nhau trong cùng một slice | Interface |
| Hành vi khác nhau hẳn theo kiểu | Interface, hoặc type switch |

```go
// ❌ generics thừa: chỉ gọi method, không cần giữ kiểu
func Print[T fmt.Stringer](v T) { fmt.Println(v.String()) }

// ✅ interface đủ dùng và đơn giản hơn
func Print(v fmt.Stringer) { fmt.Println(v.String()) }
```

Quy tắc thực tế: viết code cụ thể trước. Khi thấy hai hàm chỉ khác nhau ở kiểu, mới cân nhắc generics. Nếu chỉ có một kiểu được dùng, generics thêm cú pháp mà không mang lại lợi ích nào.

## 7. Iterator và range-over-func

Trước Go 1.23, `for range` chỉ làm việc với slice, array, string, map, channel và số nguyên. Muốn duyệt một cây hay một tập kết quả từ database, bạn phải trả về slice (tốn bộ nhớ) hoặc tự viết cấu trúc `Next()/HasNext()`. Từ Go 1.23, `range` nhận thêm ba dạng hàm:

```go
func(yield func() bool)           // không có giá trị
func(yield func(V) bool)          // iter.Seq[V]
func(yield func(K, V) bool)       // iter.Seq2[K, V]
```

Hàm iterator nhận một callback `yield`. Với mỗi phần tử, nó gọi `yield(v)`. Thân vòng `for` được compiler biến thành một closure và truyền làm `yield`. Nếu vòng lặp tiếp tục, `yield` trả `true`; nếu có `break`, `return` hoặc `goto` ra ngoài, `yield` trả `false`.

```go
package main

import (
	"fmt"
	"iter"
)

func Countdown(n int) iter.Seq[int] {
	return func(yield func(int) bool) {
		defer fmt.Println("dọn dẹp")
		for i := n; i > 0; i-- {
			if !yield(i) {
				return // BẮT BUỘC: vòng lặp đã dừng, không gọi yield nữa
			}
		}
	}
}

func main() {
	for v := range Countdown(3) {
		fmt.Println(v)
		if v == 2 {
			break
		}
	}
	fmt.Println("xong")
}
```

Chương trình in `3`, `2`, `dọn dẹp`, `xong`, theo đúng thứ tự sau. Khi `break` xảy ra ở `v == 2`, `yield` trả `false`, iterator `return`, và lệnh `defer` của nó mới chạy. Vì vậy `dọn dẹp` in ra trước `xong`: `defer` trong iterator chạy đúng lúc vòng lặp kết thúc, và đây là cách an toàn để đóng file, giải phóng lock hay connection được mở bên trong iterator.

```mermaid
sequenceDiagram
    participant L as for v := range seq
    participant S as hàm iterator
    L->>S: gọi seq(yield)
    S->>L: yield(3)
    L-->>S: true
    S->>L: yield(2)
    L-->>S: false (break)
    S-->>L: return (defer chạy)
```

Hợp đồng này bị vi phạm dễ hơn bạn nghĩ. Đoạn code dưới đây cố gọi `yield` sau khi nó đã trả `false`:

```go
func bad(yield func(int) bool) {
	yield(1)
	yield(2) // yield đã trả false ở vòng lặp: vi phạm hợp đồng
}
```

Khi chạy với vòng `for v := range bad { ...; break }`, chương trình panic với thông báo `range function continued iteration after function for loop body returned false`. Runtime bắt được lỗi này, nên nó không âm thầm làm hỏng dữ liệu, nhưng vẫn là lỗi của người viết iterator.

Về mô hình, đây là **push**: iterator điều khiển tiến trình và gọi callback. Generator của JavaScript và `yield return` của C# là **pull**: bên tiêu thụ gọi `next()` và hàm bị tạm dừng giữa chừng. Push đơn giản hơn vì không cần coroutine hay state machine. Đổi lại, bên tiêu thụ không chủ động lấy từng phần tử theo ý mình; muốn làm vậy phải dùng `iter.Pull` (mục 9).

Iterator chạy trên cùng goroutine với vòng lặp. Không có gì song song ở đây; `yield` chỉ là một lời gọi hàm.

## 8. Viết pipeline iterator

Vì iterator là giá trị hàm, bạn có thể ghép chúng như pipeline. Mỗi bước là một hàm nhận `iter.Seq` và trả `iter.Seq`, không tạo slice trung gian.

```go
package main

import (
	"fmt"
	"iter"
	"maps"
	"slices"
	"strings"
)

func Filter[T any](seq iter.Seq[T], keep func(T) bool) iter.Seq[T] {
	return func(yield func(T) bool) {
		for v := range seq {
			if keep(v) && !yield(v) {
				return
			}
		}
	}
}

func Take[T any](seq iter.Seq[T], n int) iter.Seq[T] {
	return func(yield func(T) bool) {
		if n <= 0 {
			return
		}
		i := 0
		for v := range seq {
			if !yield(v) {
				return
			}
			if i++; i == n {
				return
			}
		}
	}
}

func Naturals() iter.Seq[int] { // vô hạn, lười
	return func(yield func(int) bool) {
		for i := 0; yield(i); i++ {
		}
	}
}

func main() {
	even := Filter(Naturals(), func(n int) bool { return n%2 == 0 })
	fmt.Println(slices.Collect(Take(even, 3))) // [0 2 4]

	m := map[string]int{"b": 2, "a": 1}
	fmt.Println(slices.Sorted(maps.Keys(m))) // [a b]

	for i, v := range slices.Backward([]string{"x", "y"}) {
		fmt.Print(i, v, " ")
	}
	fmt.Println() // 1y 0x

	for line := range strings.Lines("a\nb\n") {
		fmt.Printf("%q ", line)
	}
	fmt.Println() // "a\n" "b\n"
}
```

Hãy đi theo `Take(even, 3)`. `Naturals()` không có điểm kết thúc, nhưng nó chỉ tính giá trị tiếp theo khi có `yield` gọi nó. `Filter` nhận `0`, kiểm tra chẵn, rồi gọi `yield(0)`. `Take` nhận giá trị đó, gọi `yield` tiếp đến khi đếm đủ 3 thì `return`. Lúc đó `yield` trả `false` về `Filter`, `Filter` cũng return, và `Naturals` không chạy thêm. Vì mọi bước đều là lời gọi lồng nhau, dừng ở đầu ra sẽ dừng cả chuỗi. Không có buffer, không có goroutine, không có leak.

`slices.Collect` và `slices.Sorted` là chỗ duy nhất trong ví dụ này cấp phát slice. Các hàm dạng `All`, `Values`, `Backward` chỉ tạo iterator.

Bảng dưới liệt kê các hàm chuẩn hay dùng. Các hàm này có từ Go 1.23 trở lên, trừ `strings.Lines`, `SplitSeq`, `FieldsSeq` có từ Go 1.24:

| Hàm chuẩn | Ý nghĩa |
|---|---|
| `slices.All`, `slices.Values`, `slices.Backward` | slice sang iterator |
| `slices.Collect`, `slices.Sorted` | iterator sang slice |
| `slices.Chunk` | chia thành các khối con liên tiếp |
| `maps.Keys`, `maps.Values`, `maps.All`, `maps.Collect`, `maps.Insert` | map và iterator qua lại |
| `strings.SplitSeq`, `strings.FieldsSeq`, `strings.Lines` (Go 1.24) | tách chuỗi mà không cấp phát slice |

Khi nguồn có thể lỗi, iterator thường trả `iter.Seq2[T, error]`. Mỗi lần lặp mang theo cả giá trị lẫn lỗi, và người gọi quyết định dừng:

```go
for row, err := range repo.Stream(ctx) {
	if err != nil {
		return err // return ở đây cũng gọi yield(...) trả false, iterator dừng và đóng cursor
	}
	handle(row)
}
```

Cách này tránh được hai lựa chọn xấu: trả về slice rất lớn đã đọc hết, hoặc trả về một `Rows` cần phải nhớ `Close`. `defer rows.Close()` nằm bên trong hàm iterator, nên mọi đường thoát của vòng lặp đều đi qua nó.

## 9. Pull iterator

Push iterator không cho bạn lấy hai phần tử từ hai dãy cùng lúc. Khi cần ghép hai dãy theo cặp, hoặc khi phải so sánh dãy này với dãy khác, dùng `iter.Pull`. Hàm này trả về `next` và `stop`. Bên trong, nó chạy iterator trên một coroutine và chuyển quyền qua lại mỗi lần gọi `next`; nó không chạy song song.

```go
package main

import (
	"fmt"
	"iter"
	"slices"
)

func main() {
	next, stop := iter.Pull(slices.Values([]int{1, 2, 3}))
	defer stop() // bắt buộc: giải phóng coroutine nếu chưa duyệt hết

	for {
		a, ok := next()
		if !ok {
			break
		}
		b, ok := next()
		fmt.Println(a, b, ok)
	}
}
```

Chương trình in `1 2 true` rồi `3 0 false`. Lần thứ hai, `next()` đầu tiên trả `3` và `true`; `next()` thứ hai hết dãy nên trả `0` và `false`. Ví dụ này cho thấy điều cần nhớ: khi `ok` là `false`, giá trị trả về là zero value và không có ý nghĩa.

`stop` phải được gọi. Nếu bạn dừng giữa chừng mà không gọi `stop`, coroutine nội bộ không được giải phóng. Gọi `defer stop()` ngay sau `Pull` là cách an toàn nhất.

## 10. Câu hỏi phỏng vấn

> [!question]- `~string` khác `string` trong constraint như thế nào?
> `string` chỉ nhận đúng kiểu `string`. `~string` nhận cả `type City string`, vì underlying type của `City` là `string`. Khi viết thư viện generic nhận chuỗi, thường nên dùng `~string` để không buộc người gọi phải chuyển kiểu.

> [!question]- Vì sao iterator phải kiểm tra giá trị `yield` trả về?
> `false` nghĩa là vòng lặp đã `break`, `return` hoặc `goto` ra ngoài. Nếu iterator tiếp tục gọi `yield`, runtime panic với thông báo về việc tiếp tục iteration sau khi thân vòng lặp đã trả `false`. Việc kiểm tra còn giúp dừng sớm, tránh tính toán và đọc dữ liệu vô ích.

> [!question]- Iterator có chạy trên goroutine riêng không?
> Không. Push iterator là lời gọi hàm bình thường trên cùng goroutine với vòng lặp. `iter.Pull` dùng coroutine nội bộ để đảo chiều điều khiển, nhưng hai bên không chạy song song.

> [!question]- Khi nào không nên dùng generics?
> Khi interface đủ dùng, hoặc khi chỉ có một kiểu cụ thể được dùng. Ngoài ra, nếu cần method có tham số kiểu riêng, hãy kiểm tra phiên bản Go: trước 1.27 không làm được trực tiếp. Viết code cụ thể trước, tổng quát hoá khi thấy lặp lại.

> [!question]- Vì sao `Pop` phải gán zero value vào ô vừa lấy ra?
> Backing array vẫn giữ pointer đến object đã bỏ khỏi slice. GC coi những pointer còn nằm trong backing array là tham chiếu sống, nên object đó không được thu hồi. Gán zero value cắt tham chiếu này.

## Tham khảo

- [Tutorial: Generics](https://go.dev/doc/tutorial/generics)
- [Blog: When To Use Generics](https://go.dev/blog/when-generics)
- [Blog: Range Over Function Types](https://go.dev/blog/range-functions)
- [Package iter](https://pkg.go.dev/iter)
- [Go 1.23 release notes](https://go.dev/doc/go1.23) (range-over-func, timer)
- [Go 1.27 release notes](https://go.dev/doc/go1.27) (generic method)

**Bài trước:** [Error handling](09-error-handling.md) · **Bài tiếp:** [Goroutine, channel, select](11-goroutines-channels.md)
