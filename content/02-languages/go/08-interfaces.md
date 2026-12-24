---
title: "Go: interface, type assertion và bẫy nil interface"
status: done
---

# Go: interface, type assertion và bẫy nil interface

> [!summary] Tóm tắt
> - Interface mô tả **hành vi** bằng một tập method. Kiểu nào có đủ method thì **tự động** thoả interface, không cần khai báo `implements`.
> - Đây là **structural typing** được kiểm tra lúc biên dịch. Khác TypeScript, interface của Go tồn tại lúc chạy, nên type assertion và type switch có thể hỏi kiểu động.
> - Giá trị interface là cặp **(kiểu động, giá trị)**. Nó chỉ `== nil` khi **cả hai** đều rỗng. Đây là nguồn bẫy nil interface kinh điển.
> - Giữ interface **nhỏ**, khai báo ở **phía dùng**. Nguyên tắc: nhận interface, trả kiểu cụ thể.

## Mục lục

- [1. Khai báo và thoả mãn](#1-khai-báo-và-thoả-mãn)
- [2. Bên trong giá trị interface](#2-bên-trong-giá-trị-interface)
- [3. Bẫy nil interface](#3-bẫy-nil-interface)
- [4. any và empty interface](#4-any-và-empty-interface)
- [5. Type assertion và type switch](#5-type-assertion-và-type-switch)
- [6. Interface chuẩn trong stdlib](#6-interface-chuẩn-trong-stdlib)
- [7. Ghép interface và kiểm tra tuỳ chọn](#7-ghép-interface-và-kiểm-tra-tuỳ-chọn)
- [8. Thiết kế interface](#8-thiết-kế-interface)
- [9. So sánh giá trị interface](#9-so-sánh-giá-trị-interface)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Khai báo và thoả mãn

```go
package main

import (
	"fmt"
	"strings"
)

type Speaker interface {
	Speak() string
}

type Human struct{}

func (Human) Speak() string { return "Hello" }

type Dog struct{ name string }

func (d *Dog) Speak() string { return d.name + ": gâu" }

func saySomething(s Speaker) { fmt.Println(s.Speak()) }

// Kiểm tra lúc biên dịch rằng *Dog thoả Speaker. Không tạo biến, không tốn bộ nhớ
var _ Speaker = (*Dog)(nil)

type SpeakerFunc func() string

func (f SpeakerFunc) Speak() string { return f() } // kiểu hàm cũng có thể có method

func main() {
	saySomething(Human{})           // Hello
	saySomething(&Dog{name: "Mic"}) // Mic: gâu
	saySomething(SpeakerFunc(func() string {
		return strings.Repeat("la", 3)
	})) // lalala
}
```

Không cần khai báo `implements`. `Human` thoả `Speaker` vì nó có method `Speak()` với đúng chữ ký, và `*Dog` thoả vì nó có `Speak()` với receiver pointer. Compiler kiểm tra điều này tại mỗi chỗ gán, nên lỗi xuất hiện ở đúng nơi vi phạm.

Vì không cần khai báo, bạn có thể định nghĩa interface cho kiểu của thư viện người khác **sau khi** kiểu đó đã tồn tại. Đây là lý do thư viện chuẩn của Go đặt cạnh nhau được nhiều package mà không phụ thuộc lẫn nhau: `os.File`, `bytes.Buffer`, `http.Response.Body` đều thoả `io.Reader` mà không ai khai báo gì.

Dòng `var _ Speaker = (*Dog)(nil)` là mẫu để kiểm tra thoả interface lúc biên dịch. Nếu sau này `Dog` bỏ method, lỗi báo ngay tại dòng này, không đợi đến chỗ dùng thực sự.

So với C#: C# là nominal, class phải ghi rõ `: ISpeaker`. Go là structural, nên bên định nghĩa interface không cần biết các kiểu cài đặt nó.

## 2. Bên trong giá trị interface

```mermaid
flowchart LR
    subgraph I["var s Speaker = &Dog{}"]
        T["kiểu động: *Dog<br/>(itab: bảng method)"]
        V["dữ liệu: pointer"]
    end
    V --> D["Dog{name: ...}"]
```

Một giá trị interface là hai pointer:

- Với interface có method, phần đầu là **itab**: pointer tới bảng gồm kiểu cụ thể và địa chỉ của từng method của kiểu đó, đã resolve sẵn. Phần sau là pointer tới dữ liệu.
- Với `any` (interface rỗng), phần đầu là **kiểu** (pointer tới descriptor của kiểu), không có bảng method.

Gọi method qua interface là **dynamic dispatch**: runtime đọc địa chỉ method từ itab rồi gọi gián tiếp. Chi phí này lớn hơn gọi trực tiếp một chút, và compiler thường không inline được hàm đó. Compiler đôi khi có thể **devirtualize** nếu biết kiểu cụ thể lúc biên dịch.

Gán một giá trị không phải pointer vào interface thì giá trị đó được **copy** vào một vùng nhớ mới (gọi là boxing), và có thể cấp phát trên heap:

```go
package main

import "fmt"

type P struct{ N int }

func main() {
	p := P{1}
	var v any = p // copy P vào interface
	p.N = 2       // không ảnh hưởng bản đã copy trong v
	fmt.Println(v.(P).N, p.N) // 1 2

	var s fmt.Stringer
	fmt.Println(s == nil) // true: cả kiểu và giá trị đều rỗng

	var e any = 42
	fmt.Printf("%T %v\n", e, e) // int 42
}
```

Một interface có zero value là `nil` khi cả hai phần đều rỗng. Khi gán giá trị cụ thể, phần kiểu được điền, và interface không còn là `nil` nữa dù giá trị bên trong có thể là `nil`. Điều này dẫn đến bẫy ở mục 3.

## 3. Bẫy nil interface

Một interface chứa **pointer nil** thì **không** bằng `nil`, vì phần kiểu đã được điền:

```go
package main

import "fmt"

type MyError struct{ msg string }

func (e *MyError) Error() string { return e.msg }

// ❌ trả biến pointer cụ thể qua kiểu error
func bad(fail bool) error {
	var e *MyError // pointer nil
	if fail {
		e = &MyError{"boom"}
	}
	return e // interface (kiểu *MyError, giá trị nil): KHÔNG bằng nil
}

// ✅ trả nil "trần" khi không có lỗi
func good(fail bool) error {
	if fail {
		return &MyError{"boom"}
	}
	return nil
}

func main() {
	err := bad(false)
	fmt.Println(err == nil)         // false
	fmt.Printf("%T %v\n", err, err) // *main.MyError <nil>
	me, ok := err.(*MyError)
	fmt.Println(ok, me == nil) // true true

	fmt.Println(good(false) == nil) // true
}
```

Trong `bad`, biến `e` có kiểu `*MyError` và giá trị `nil`. Khi `return e` với kiểu trả về là `error`, compiler đóng gói thành interface `(*MyError, nil)`. Phần kiểu là `*MyError`, không rỗng, nên interface khác `nil`. Caller viết `if err != nil` và nhận lỗi giả, rồi thường gọi `err.Error()`, và method này sẽ dereference pointer nil ở `e.msg` và panic.

```mermaid
flowchart TD
    A["return nil"] --> B["(kiểu: trống, giá trị: trống)<br/>== nil ✅"]
    C["return (*MyError)(nil)"] --> D["(kiểu: *MyError, giá trị: nil)<br/>!= nil ❌"]
```

`fmt` in `<nil>` vì nó bắt được panic khi gọi `Error()` trên receiver nil, và in giá trị thay thế. Điều này làm bug càng khó thấy khi debug, vì log có vẻ bình thường.

**Quy tắc:** hàm trả lỗi khai báo kiểu `error` và trả trực tiếp `nil`. Không khai báo biến kiểu cụ thể rồi trả nó ra qua `error`. Với hàm có nhiều đường trả về, luôn trả `nil` tường minh ở đường thành công.

## 4. any và empty interface

`any` là alias của `interface{}` (từ Go 1.18). Mọi kiểu đều thoả `any`, vì nó không có method nào để kiểm tra. Dùng khi thật sự không biết kiểu lúc biên dịch: JSON động, `fmt.Println`, field log.

```go
func printAnything(v any) {
	fmt.Println(v)
}
```

`any` mất kiểm tra kiểu lúc biên dịch. Bạn không gọi được method tuỳ ý trên nó, và phải dùng type assertion để lấy lại kiểu. Điều này giống `object` của C#, không giống `any` của TypeScript, vì TypeScript cho phép truy cập thuộc tính với kiểm tra mềm, còn Go bắt buộc assertion tường minh.

Một bẫy hay gặp: `[]int` **không** gán được cho `[]any`. Hai slice có bố cục bộ nhớ khác nhau: `[]int` là các số liền nhau, còn `[]any` là các cặp (kiểu, pointer). Muốn chuyển phải tạo slice mới và chép từng phần tử. Go không tự làm điều này vì nó tốn chi phí và có thể gây ngạc nhiên.

Ưu tiên generics khi cần giữ kiểu: `func Map[T any](xs []T, f func(T) T) []T` giữ kiểu tại compile time, không dựa vào assertion. Xem [bài generics](10-generics-iterators.md).

## 5. Type assertion và type switch

Type assertion `x.(T)` lấy giá trị kiểu `T` ra khỏi interface. Có hai dạng: dạng một giá trị panic nếu sai kiểu, dạng hai giá trị trả về cờ `ok`.

```go
package main

import (
	"errors"
	"fmt"
)

type Shape interface{ Area() float64 }
type Rect struct{ W, H float64 }
type Circle struct{ R float64 }

func (r Rect) Area() float64   { return r.W * r.H }
func (c Circle) Area() float64 { return 3 * c.R * c.R }

func describe(x any) string {
	switch v := x.(type) { // type switch: v có kiểu tương ứng trong từng case
	case nil:
		return "nil"
	case int, int64: // nhiều kiểu trong một case: v giữ kiểu any
		return fmt.Sprintf("số nguyên %v", v)
	case string:
		return "chuỗi dài " + fmt.Sprint(len(v))
	case error: // interface cũng là case hợp lệ; thứ tự case quan trọng
		return "lỗi " + v.Error()
	case Shape:
		return fmt.Sprintf("hình %.0f", v.Area())
	default:
		return fmt.Sprintf("kiểu %T", v)
	}
}

func main() {
	var data any = "hello"

	s, ok := data.(string)
	fmt.Println(s, ok) // hello true
	n, ok := data.(int)
	fmt.Println(n, ok) // 0 false: dạng hai giá trị không panic

	fmt.Println(describe(nil))             // nil
	fmt.Println(describe(7))               // số nguyên 7
	fmt.Println(describe("go"))            // chuỗi dài 2
	fmt.Println(describe(errors.New("x"))) // lỗi x
	fmt.Println(describe(Rect{2, 3}))      // hình 6
	fmt.Println(describe(1.5))             // kiểu float64

	defer func() {
		fmt.Println(recover()) // interface conversion: interface {} is string, not int
	}()
	_ = data.(int) // dạng một giá trị: panic vì data không phải int
}
```

Type switch đi qua các case từ trên xuống, và dừng ở case đầu tiên khớp. Thứ tự quan trọng khi các case lồng nhau: nếu đặt `Shape` trước `error`, một kiểu vừa là `error` vừa là `Shape` sẽ rơi vào case đầu. Với `case nil` phải đặt riêng, vì type switch không có kiểu cho giá trị nil.

Trong type switch, `v` có kiểu cụ thể ở mỗi case đơn. Ở case có nhiều kiểu như `int, int64`, `v` giữ kiểu `any`, nên `%v` vẫn in được nhưng không gọi được method của `int`.

Dạng hai giá trị `s, ok := data.(string)` là cách an toàn cho mọi trường hợp không chắc kiểu. Dạng một giá trị dùng khi bạn có một bất biến đảm bảo kiểu, và panic là phản ứng đúng nếu bất biến đó bị vi phạm.

## 6. Interface chuẩn trong stdlib

| Interface | Method | Dùng cho |
|---|---|---|
| `error` | `Error() string` | Lỗi |
| `fmt.Stringer` | `String() string` | Cách in khi `fmt` gặp giá trị |
| `io.Reader` | `Read([]byte) (int, error)` | Nguồn dữ liệu |
| `io.Writer` | `Write([]byte) (int, error)` | Đích dữ liệu |
| `io.Closer` | `Close() error` | Tài nguyên cần giải phóng |
| `sort.Interface` | `Len`, `Less`, `Swap` | Sort kiểu cũ (nay dùng `slices.SortFunc`) |
| `http.Handler` | `ServeHTTP(w, r)` | Xử lý HTTP request |
| `json.Marshaler` | `MarshalJSON() ([]byte, error)` | Tuỳ biến cách encode JSON |

Sức mạnh của interface nhỏ nằm ở chỗ chúng kết hợp được. File, socket, body của HTTP request, buffer trong bộ nhớ, và stream nén gzip đều là `io.Reader`. Vì vậy một hàm nhận `io.Reader` xử lý được tất cả chúng mà không cần biết nguồn là gì.

```go
package main

import (
	"fmt"
	"io"
	"os"
	"strings"
)

// upper là một Reader bọc Reader khác, biến chữ thường thành chữ hoa
type upper struct{ r io.Reader }

func (u upper) Read(p []byte) (int, error) {
	n, err := u.r.Read(p)
	for i := range n {
		if p[i] >= 'a' && p[i] <= 'z' {
			p[i] -= 32
		}
	}
	return n, err
}

type Money int

func (m Money) String() string { return fmt.Sprintf("%dđ", int(m)) }

func main() {
	_, _ = io.Copy(os.Stdout, upper{strings.NewReader("hello\n")}) // HELLO
	fmt.Println(Money(5000), []Money{1, 2})                        // 5000đ [1đ 2đ]
}
```

`upper` là một decorator: nó thoả `io.Reader` và bọc một `io.Reader` khác. `io.Copy` không biết gì về `upper`, chỉ gọi `Read`. Mẫu này xuất hiện khắp thư viện chuẩn, như `gzip.NewReader(f)` hay `bufio.NewReader(conn)`.

> [!warning] Recursion trong String
> Trong `String()`, gọi `fmt.Sprintf("%v", m)` với chính `m` sẽ gọi lại `String()`, và recursion vô hạn. Chuyển về kiểu gốc trước: `fmt.Sprintf("%d", int(m))`.

Nếu `String` khai báo pointer receiver thì chỉ `*Money` là `fmt.Stringer`. In một giá trị `Money` sẽ không dùng nó, vì `Money` không có `String` trong method set. Đây là cùng quy tắc method set ở [bài struct và method](07-structs-pointers-methods.md).

## 7. Ghép interface và kiểm tra tuỳ chọn

Interface có thể nhúng interface khác để ghép method:

```go
type ReadCloser interface {
	io.Reader
	io.Closer
}
```

Một tính năng hay dùng là **kiểm tra khả năng lúc chạy**. Một hàm nhận interface cơ bản, và nếu giá trị truyền vào còn hỗ trợ thêm method nào đó thì dùng nó:

```go
// Hỏi thêm khả năng lúc chạy: nếu w có Flush thì gọi
func flush(w io.Writer) error {
	if f, ok := w.(interface{ Flush() error }); ok {
		return f.Flush()
	}
	return nil
}
```

`bufio.Writer` có `Flush`, còn `bytes.Buffer` thì không. Hàm `flush` dùng được với cả hai mà không cần hai đường code. Mẫu này là cách thư viện chuẩn mở rộng khả năng mà không làm interface cơ bản phình ra.

Interface còn dùng làm ràng buộc generic, và khi đó có thể chứa **tập kiểu** như `~int | ~float64`. Loại interface này không dùng làm kiểu cho biến được, chỉ dùng làm ràng buộc. Xem [bài generics](10-generics-iterators.md).

## 8. Thiết kế interface

**Khai báo ở phía tiêu thụ.** Package cần gì thì tự định nghĩa interface tối thiểu đó. Package cài đặt không cần biết interface tồn tại.

```go
// package order (người dùng): định nghĩa đúng những gì order cần
type UserFinder interface {
	FindByID(ctx context.Context, id int) (User, error)
}

type Service struct{ users UserFinder }

// nhận interface, trả kiểu cụ thể
func NewService(u UserFinder) *Service { return &Service{users: u} }
```

```go
// package postgres (người cài đặt): không import package order, không khai báo gì
type UserRepo struct{ db *sql.DB }

func (r *UserRepo) FindByID(ctx context.Context, id int) (order.User, error) { ... }
```

`UserRepo` thoả `UserFinder` vì có đúng method đó, không cần biết `order` tồn tại. Điều này đảo ngược hướng phụ thuộc: `order` không phụ thuộc `postgres`, và test có thể thay `UserRepo` bằng fake chỉ với một struct cài đặt `FindByID`.

Nguyên tắc **nhận interface, trả kiểu cụ thể** giải thích vì sao `NewService` nhận interface nhưng trả `*Service`. Trả interface làm caller không biết kiểu thực, khó tìm method khác và khó nâng cấp mà không phá vỡ. Caller có thể tự định nghĩa interface nhỏ hơn cho nhu cầu của họ.

| ❌ | ✅ |
|---|---|
| Tạo interface trước khi có nhu cầu (`IUserService` với một cài đặt duy nhất) | Viết struct trước, trích interface khi cần thay thế |
| Interface 20 method | 1 đến 3 method, ghép lại khi cần |
| Constructor trả interface | Trả kiểu cụ thể, caller tự thu hẹp nếu cần |
| Tiền tố `I` như C# | Tên theo hành vi: `Reader`, `Notifier` |

Trả interface vẫn hợp lý khi có nhiều cài đặt được chọn lúc chạy, hoặc khi trả `error`. `error` là interface và đó là lý do không có gì sai khi trả nó.

## 9. So sánh giá trị interface

Hai giá trị interface bằng nhau khi **cùng kiểu động** và **giá trị bằng nhau**. Điều này kéo theo hai bẫy: khác kiểu thì không bằng nhau dù giá trị giống nhau, và so sánh giá trị không so sánh được sẽ panic.

```go
package main

import "fmt"

func main() {
	var a, b any = 1, 1
	var c any = int64(1)
	fmt.Println(a == b, a == c, a == 1) // true false true: kiểu khác nhau thì không bằng

	defer func() {
		fmt.Println(recover()) // runtime error: comparing uncomparable type []int
	}()
	var s any = []int{1}
	fmt.Println(s == s) // panic: slice không so sánh được, và lỗi chỉ xuất hiện lúc chạy
}
```

`a == 1` là true vì hằng `1` được chuyển thành `any` với kiểu `int`, trùng với kiểu của `a`. `a == c` là false vì `int` và `int64` là hai kiểu khác nhau, dù giá trị đều là 1.

Lỗi thứ hai khó thấy hơn. Compiler không biết kiểu động của giá trị trong `any`, nên không thể báo lỗi lúc biên dịch. Vì vậy đưa một slice, map hay func vào interface rồi so sánh sẽ panic lúc chạy. Cùng lý do, dùng interface làm key map có thể panic khi key chứa giá trị không hash được ([bài map](06-maps-strings.md)).

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao `err != nil` đúng dù hàm "trả nil"?
> Hàm trả pointer nil có kiểu cụ thể, ví dụ `*MyError`. Khi chuyển sang `error`, interface có phần kiểu không rỗng nên không bằng `nil`. Cách sửa là trả `nil` tường minh ở kiểu `error`.

> [!question]- Interface Go khác interface C# thế nào?
> Go thoả ngầm định theo tập method, nên bên định nghĩa interface không cần biết bên cài đặt. C# yêu cầu class khai báo tường minh. Go không có default method, nên không thể cung cấp cài đặt mặc định trong interface.

> [!question]- Chi phí của interface?
> Gọi method qua itab là gián tiếp, mất cơ hội inline. Gán giá trị không phải pointer vào interface có thể copy và cấp phát trên heap. Với code thông thường thì không đáng kể, nhưng trong vòng lặp nóng nên đo bằng benchmark.

> [!question]- `interface{}` và `any` khác nhau không?
> Không, `any` là alias của `interface{}` từ Go 1.18. Hai cách viết cho cùng một kiểu.

## Tham khảo

- [Go spec: Interface types](https://go.dev/ref/spec#Interface_types)
- [Go FAQ: Why is my nil error value not equal to nil?](https://go.dev/doc/faq#nil_error)
- [Effective Go: Interfaces](https://go.dev/doc/effective_go#interfaces_and_types)
- [Code Review Comments: Interfaces](https://go.dev/wiki/CodeReviewComments#interfaces)

**Bài trước:** [Struct và method](07-structs-pointers-methods.md) · **Bài tiếp:** [Error handling](09-error-handling.md)
