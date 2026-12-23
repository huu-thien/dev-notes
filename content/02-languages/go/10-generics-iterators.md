---
title: "Go: generics và iterator (range-over-func)"
status: done
---

# Go: generics và iterator (range-over-func)

> [!summary] Tóm tắt 30 giây
> - **Generics** (1.18+): tham số kiểu trong `[]`, ràng buộc bằng **constraint** (là interface).
> - `comparable` cho phép `==`; `cmp.Ordered` cho phép `<`. `~int` nghĩa là mọi kiểu có underlying type `int`.
> - **Iterator** (1.23+): `for range` chạy được trên hàm `func(yield func(V) bool)`; kiểu chuẩn là `iter.Seq`, `iter.Seq2`.
> - Iterator phải **dừng** khi `yield` trả `false`.

## Mục lục

- [1. Vì sao cần generics](#1-vì-sao-cần-generics)
- [2. Hàm generic](#2-hàm-generic)
- [3. Constraint](#3-constraint)
- [4. Kiểu generic](#4-kiểu-generic)
- [5. Giới hạn](#5-giới-hạn)
- [6. Generics hay interface](#6-generics-hay-interface)
- [7. Iterator và range-over-func](#7-iterator-và-range-over-func)
- [8. Viết pipeline iterator](#8-viết-pipeline-iterator)
- [9. Pull iterator](#9-pull-iterator)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần generics

Không có generics thì phải chọn: viết `SumInts`, `SumFloats`… hoặc dùng `any` rồi type assertion (mất an toàn kiểu). Generics cho một bản code, vẫn kiểm tra kiểu lúc biên dịch.

## 2. Hàm generic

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
		m = max(m, v)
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

`Zero[int]()` phải chỉ rõ kiểu vì không có tham số nào để suy luận.

## 3. Constraint

Constraint là interface; ngoài method nó có thể liệt kê **type set**.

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
		total += v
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
	seen := map[T]bool{}
	var out []string
	for _, it := range items {
		if !seen[it] {
			seen[it] = true
			out = append(out, it.Name())
		}
	}
	return out
}

// Ràng buộc kiểu qua quan hệ: S là slice của E, giữ nguyên kiểu S khi trả về
func Reverse[S ~[]E, E any](s S) S {
	out := make(S, len(s))
	for i, v := range s {
		out[len(s)-1-i] = v
	}
	return out
}

type IDs []int

func main() {
	fmt.Println(Sum([]int{1, 2, 3}))        // 6
	fmt.Println(Sum([]Celsius{1.5, 2}))     // 3.5
	fmt.Println(Names([]City{"hue", "hue", "vinh"})) // [HUE VINH]
	fmt.Printf("%T %v\n", Reverse(IDs{1, 2}), Reverse(IDs{1, 2})) // main.IDs [2 1]
}
```

| Constraint | Cho phép |
|---|---|
| `any` | gán, truyền; không so sánh |
| `comparable` | `==`, `!=`, làm key map |
| `cmp.Ordered` | `< <= > >=` và `==` |
| `~T` | mọi kiểu có underlying type `T` |
| `A \| B` | hợp các kiểu; chỉ dùng được thao tác chung của tất cả |
| interface có method | gọi method |

## 4. Kiểu generic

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
	s.items[len(s.items)-1] = zero // không giữ tham chiếu
	s.items = s.items[:len(s.items)-1]
	return v, true
}

type Result[T any] struct {
	Value T
	Err   error
}

type Set[T comparable] = map[T]struct{} // generic type alias (1.24+)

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

## 5. Giới hạn

- **Method không có tham số kiểu riêng** tới hết Go 1.26. Phải viết thành hàm cấp package: `MapStack[T, U](s Stack[T], f)`. **Go 1.27** cho phép generic method trên kiểu cụ thể, nhưng interface vẫn không khai báo được method generic và method generic không dùng để thoả interface.
- Không có specialization, không có variance: `Stack[Dog]` không phải `Stack[Animal]`.
- Không truy cập field chung qua type parameter; cần method.
- Type switch trên tham số kiểu phải qua `any(v).(type)`.
- Go **1.26** cho phép constraint tự tham chiếu: `type Adder[A Adder[A]] interface{ Add(A) A }`.

```go
// Go 1.27+
func (r *Rand) N[Int intType](n Int) Int
```

Cài đặt của compiler là lai giữa sinh code riêng và dùng chung theo "GC shape" kèm dictionary, nên generic không chắc nhanh hơn hay chậm hơn bản viết tay: đo nếu quan trọng.

## 6. Generics hay interface

| Tình huống | Chọn |
|---|---|
| Container, thuật toán trên mọi kiểu (`slices`, `maps`) | Generics |
| Cần giữ nguyên kiểu vào/ra | Generics |
| Chỉ cần **gọi method** | Interface (đơn giản hơn) |
| Các phần tử khác kiểu trong cùng một slice | Interface |
| Hành vi khác nhau hẳn theo kiểu | Interface hoặc type switch |

```go
// ❌ generics thừa
func Print[T fmt.Stringer](v T) { fmt.Println(v.String()) }

// ✅
func Print(v fmt.Stringer) { fmt.Println(v.String()) }
```

## 7. Iterator và range-over-func

Ba dạng hàm mà `range` chấp nhận:

```go
func(yield func() bool)
func(yield func(V) bool)       // iter.Seq[V]
func(yield func(K, V) bool)    // iter.Seq2[K, V]
```

Thân vòng `for` được compiler biến thành hàm `yield`. `break` trong vòng lặp làm `yield` trả `false`.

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
				return // BẮT BUỘC dừng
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
	fmt.Println("xong") // xong
}
```

Chương trình in `3`, `2`, `dọn dẹp`, `xong`. Nếu iterator gọi `yield` tiếp sau khi nó đã trả `false`, chương trình panic.

```mermaid
sequenceDiagram
    participant L as for v := range seq
    participant S as hàm iterator
    L->>S: gọi seq(yield)
    S->>L: yield(3)
    L-->>S: true
    S->>L: yield(2)
    L-->>S: false (break)
    S-->>L: return
```

So sánh: `yield return` của C# và generator của JavaScript là **pull** (bên dùng kéo, hàm tạm dừng). Iterator Go là **push**: iterator gọi callback, không cần coroutine hay state machine.

## 8. Viết pipeline iterator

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

| Hàm chuẩn | Ý nghĩa |
|---|---|
| `slices.All`, `slices.Values`, `slices.Backward` | slice → iterator |
| `slices.Collect`, `slices.Sorted` | iterator → slice |
| `slices.Chunk` | chia khối |
| `maps.Keys`, `maps.Values`, `maps.All`, `maps.Collect`, `maps.Insert` | map ↔ iterator |
| `strings.SplitSeq`, `FieldsSeq`, `Lines` (1.24+) | tách chuỗi không cấp slice |

Iterator trả lỗi thường dùng `iter.Seq2[T, error]`:

```go
for row, err := range repo.Stream(ctx) {
	if err != nil {
		return err
	}
	handle(row)
}
```

## 9. Pull iterator

Khi cần lấy từng phần tử theo ý mình (ví dụ ghép hai dãy), dùng `iter.Pull`. Phải gọi `stop`.

```go
package main

import (
	"fmt"
	"iter"
	"slices"
)

func main() {
	next, stop := iter.Pull(slices.Values([]int{1, 2, 3}))
	defer stop()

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

In ra `1 2 true` rồi `3 0 false`.

## 10. Câu hỏi phỏng vấn

> [!question]- `~string` khác `string` trong constraint?
> `string` chỉ nhận đúng kiểu `string`; `~string` nhận cả `type City string`.

> [!question]- Vì sao iterator phải kiểm tra giá trị `yield` trả về?
> `false` nghĩa là vòng lặp đã `break`/`return`; gọi tiếp sẽ panic và làm phí tài nguyên.

> [!question]- Iterator có chạy trên goroutine riêng không?
> Không. Push iterator là lời gọi hàm bình thường trên cùng goroutine. `iter.Pull` dùng coroutine nội bộ, không chạy song song.

> [!question]- Khi nào không nên dùng generics?
> Khi interface đủ dùng, hoặc chỉ có một kiểu cụ thể. Viết code trước, tổng quát hoá khi thấy lặp.

## Tham khảo

- [Tutorial: Generics](https://go.dev/doc/tutorial/generics)
- [Blog: When To Use Generics](https://go.dev/blog/when-generics)
- [Blog: Range Over Function Types](https://go.dev/blog/range-functions)
- [Package iter](https://pkg.go.dev/iter)

**Bài trước:** [Error handling](09-error-handling.md) · **Bài tiếp:** [Goroutine, channel, select](11-goroutines-channels.md)
