---
title: "Go: interface, type assertion và bẫy nil interface"
status: done
---

# Go: interface, type assertion và bẫy nil interface

> [!summary] Tóm tắt 30 giây
> - Interface mô tả **hành vi** (tập method). Kiểu nào đủ method thì **tự động** thoả, không có `implements`.
> - Đây là **structural typing kiểm tra lúc biên dịch**, thường gọi là "duck typing tĩnh".
> - Giá trị interface là cặp **(kiểu động, giá trị)**. Nó chỉ `== nil` khi **cả hai** rỗng.
> - Giữ interface **nhỏ**, khai báo ở **phía dùng**; "nhận interface, trả struct".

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

// Kiểm tra lúc biên dịch rằng *Dog thoả Speaker
var _ Speaker = (*Dog)(nil)

type SpeakerFunc func() string

func (f SpeakerFunc) Speak() string { return f() } // hàm cũng implement được

func main() {
	saySomething(Human{})          // Hello
	saySomething(&Dog{name: "Mic"}) // Mic: gâu
	saySomething(SpeakerFunc(func() string {
		return strings.Repeat("la", 3)
	})) // lalala
}
```

Vì không cần khai báo, bạn định nghĩa được interface cho kiểu của thư viện người khác **sau khi** nó đã tồn tại. TypeScript cũng structural nhưng kiểu bị xoá lúc chạy; interface Go tồn tại lúc chạy. C# thì nominal: class phải ghi rõ interface.

## 2. Bên trong giá trị interface

```mermaid
flowchart LR
    subgraph I["var s Speaker = &Dog{}"]
        T["kiểu động: *Dog<br/>(itab: bảng method)"]
        V["dữ liệu: con trỏ"]
    end
    V --> D["Dog{name: ...}"]
```

- Interface có method: `(itab, data)`. `itab` chứa kiểu cụ thể và bảng con trỏ method.
- `any`: `(type, data)`.
- Gọi method là **dynamic dispatch** qua itab: tốn hơn gọi trực tiếp một chút và thường không inline được (trừ khi compiler devirtualize).
- Gán giá trị không phải con trỏ vào interface thì giá trị được **copy**, có thể cấp phát trên heap.

```go
package main

import "fmt"

type P struct{ N int }

func main() {
	p := P{1}
	var v any = p // copy
	p.N = 2
	fmt.Println(v.(P).N, p.N) // 1 2

	var s fmt.Stringer
	fmt.Println(s == nil) // true
	var e any = 42
	fmt.Printf("%T %v\n", e, e) // int 42
}
```

## 3. Bẫy nil interface

Một interface chứa **con trỏ nil** thì **không** bằng `nil`, vì phần kiểu đã được điền.

```go
package main

import "fmt"

type MyError struct{ msg string }

func (e *MyError) Error() string { return e.msg }

// ❌ trả biến con trỏ cụ thể qua kiểu error
func bad(fail bool) error {
	var e *MyError // nil
	if fail {
		e = &MyError{"boom"}
	}
	return e // interface (*MyError, nil) != nil
}

// ✅ trả nil "trần"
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

```mermaid
flowchart TD
    A["return nil"] --> B["(kiểu: trống, giá trị: trống)<br/>== nil ✅"]
    C["return (*MyError)(nil)"] --> D["(kiểu: *MyError, giá trị: nil)<br/>!= nil ❌"]
```

`fmt` in `<nil>` vì nó bắt được panic khi gọi `Error()` trên receiver nil, khiến bug càng khó thấy.

**Quy tắc:** hàm trả lỗi khai báo kiểu `error`, không khai báo `*MyError`; không lưu kết quả vào biến kiểu cụ thể rồi trả ra.

## 4. any và empty interface

`any` là alias của `interface{}` (từ 1.18): mọi kiểu đều thoả. Dùng khi thật sự không biết kiểu (JSON động, `fmt.Println`, log field).

```go
func printAnything(v any) {
	fmt.Println(v)
}
```

`any` mất kiểm tra kiểu lúc biên dịch, giống `object` của C# (không giống `any` của TypeScript: Go không cho gọi method tuỳ ý trên nó). Ưu tiên generics khi cần giữ kiểu.

`[]int` **không** gán được cho `[]any`: hai bố cục bộ nhớ khác nhau, phải chép từng phần tử.

## 5. Type assertion và type switch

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
	switch v := x.(type) {
	case nil:
		return "nil"
	case int, int64: // nhiều kiểu: v giữ kiểu any
		return fmt.Sprintf("số nguyên %v", v)
	case string:
		return "chuỗi dài " + fmt.Sprint(len(v))
	case error: // interface cũng được; thứ tự case quan trọng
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
	fmt.Println(n, ok) // 0 false

	fmt.Println(describe(nil))                // nil
	fmt.Println(describe(7))                  // số nguyên 7
	fmt.Println(describe("go"))               // chuỗi dài 2
	fmt.Println(describe(errors.New("x")))    // lỗi x
	fmt.Println(describe(Rect{2, 3}))         // hình 6
	fmt.Println(describe(1.5))                // kiểu float64

	defer func() {
		fmt.Println(recover()) // interface conversion: interface {} is string, not int
	}()
	_ = data.(int) // không có ok: panic
}
```

## 6. Interface chuẩn trong stdlib

| Interface | Method | Dùng cho |
|---|---|---|
| `error` | `Error() string` | Lỗi |
| `fmt.Stringer` | `String() string` | Cách in |
| `io.Reader` | `Read([]byte) (int, error)` | Nguồn dữ liệu |
| `io.Writer` | `Write([]byte) (int, error)` | Đích dữ liệu |
| `io.Closer` | `Close() error` | Tài nguyên |
| `sort.Interface` | `Len`, `Less`, `Swap` | Sort kiểu cũ (nay dùng `slices`) |
| `http.Handler` | `ServeHTTP(w, r)` | Xử lý HTTP |
| `json.Marshaler` | `MarshalJSON() ([]byte, error)` | Tuỳ biến JSON |

Sức mạnh của interface nhỏ: file, socket, HTTP body, buffer, gzip đều là `io.Reader`, nên ghép được với nhau.

```go
package main

import (
	"fmt"
	"io"
	"os"
	"strings"
)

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
	fmt.Println(Money(5000), []Money{1, 2}) // 5000đ [1đ 2đ]
}
```

> [!warning]
> Trong `String()`, gọi `fmt.Sprintf("%v", m)` với chính `m` sẽ đệ quy vô hạn. Chuyển về kiểu gốc trước: `int(m)`.

Nếu `String` khai báo pointer receiver thì chỉ `*T` là `Stringer`; in một giá trị `T` sẽ không dùng nó.

## 7. Ghép interface và kiểm tra tuỳ chọn

```go
type ReadCloser interface {
	io.Reader
	io.Closer
}

// Hỏi thêm khả năng lúc chạy
func flush(w io.Writer) error {
	if f, ok := w.(interface{ Flush() error }); ok {
		return f.Flush()
	}
	return nil
}
```

Interface dùng làm ràng buộc generic có thể chứa **tập kiểu** (`~int | ~float64`); loại đó không dùng làm kiểu biến được. Xem [generics](10-generics-iterators.md).

## 8. Thiết kế interface

**Khai báo ở phía tiêu thụ.** Package cần gì thì tự định nghĩa interface tối thiểu đó.

```go
// package order (người dùng)
type UserFinder interface {
	FindByID(ctx context.Context, id int) (User, error)
}

type Service struct{ users UserFinder }

func NewService(u UserFinder) *Service { return &Service{users: u} } // nhận interface, trả struct
```

```go
// package postgres (người cài đặt) không cần biết interface trên tồn tại
type UserRepo struct{ db *sql.DB }

func (r *UserRepo) FindByID(ctx context.Context, id int) (order.User, error) { ... }
```

| ❌ | ✅ |
|---|---|
| Tạo interface trước khi có nhu cầu (`IUserService` + một cài đặt duy nhất) | Viết struct trước, trích interface khi cần thay thế |
| Interface 20 method | 1–3 method, ghép lại khi cần |
| Constructor trả interface | Trả kiểu cụ thể, caller tự thu hẹp |
| Tiền tố `I` như C# | Tên theo hành vi: `Reader`, `Notifier` |

Trả interface vẫn hợp lý khi có nhiều cài đặt chọn lúc chạy, hoặc trả `error`.

## 9. So sánh giá trị interface

Hai interface bằng nhau khi cùng kiểu động và giá trị bằng nhau.

```go
package main

import "fmt"

func main() {
	var a, b any = 1, 1
	var c any = int64(1)
	fmt.Println(a == b, a == c, a == 1) // true false true

	defer func() {
		fmt.Println(recover()) // runtime error: comparing uncomparable type []int
	}()
	var s any = []int{1}
	fmt.Println(s == s)
}
```

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao `err != nil` đúng dù hàm "trả nil"?
> Hàm trả con trỏ nil kiểu cụ thể; khi đổi sang `error`, interface có kiểu động khác rỗng nên không bằng `nil`.

> [!question]- Interface Go khác interface C# thế nào?
> Thoả ngầm định theo tập method (structural), nên bên dùng định nghĩa được interface mà bên cài đặt không cần biết. C# phải khai báo tường minh. Go không có default method.

> [!question]- Chi phí của interface?
> Gọi gián tiếp qua itab, mất cơ hội inline, giá trị không phải con trỏ có thể bị cấp phát khi đóng hộp. Thường không đáng kể ngoài vòng lặp nóng.

> [!question]- `interface{}` và `any` khác nhau không?
> Không, `any` là alias.

## Tham khảo

- [Go spec: Interface types](https://go.dev/ref/spec#Interface_types)
- [Go FAQ: Why is my nil error value not equal to nil?](https://go.dev/doc/faq#nil_error)
- [Effective Go: Interfaces](https://go.dev/doc/effective_go#interfaces_and_types)
- [Code Review Comments: Interfaces](https://go.dev/wiki/CodeReviewComments#interfaces)

**Bài trước:** [Struct và method](07-structs-pointers-methods.md) · **Bài tiếp:** [Error handling](09-error-handling.md)
