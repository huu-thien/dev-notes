---
title: "Go: struct, pointer, method receiver và embedding"
status: done
---

# Go: struct, pointer, method receiver và embedding

> [!summary] Tóm tắt 30 giây
> - `struct` gom dữ liệu, là **value type**: gán là copy mọi field.
> - Pointer giữ **địa chỉ** của một giá trị. `&` lấy địa chỉ, `*` dereference. Không có số học con trỏ.
> - **Method** là hàm có receiver. **Value receiver** làm việc trên bản copy, **pointer receiver** trên bản gốc.
> - Method set của `T` chỉ gồm value receiver; của `*T` gồm cả hai. Điều này quyết định `T` hay `*T` thoả interface.
> - **Embedding** là composition có "thăng cấp" field/method, **không phải kế thừa**.

## Mục lục

- [1. Struct](#1-struct)
- [2. Struct tag](#2-struct-tag)
- [3. Pointer](#3-pointer)
- [4. Khi nào dùng pointer](#4-khi-nào-dùng-pointer)
- [5. Method và receiver](#5-method-và-receiver)
- [6. Chọn value hay pointer receiver](#6-chọn-value-hay-pointer-receiver)
- [7. Method set](#7-method-set)
- [8. Embedding](#8-embedding)
- [9. Constructor và đóng gói](#9-constructor-và-đóng-gói)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Struct

```go
package main

import "fmt"

type User struct {
	ID   int
	Name string
	Tags []string
}

func main() {
	u := User{ID: 1, Name: "An"} // khuyến nghị: ghi tên field
	var zero User
	p := &User{ID: 2} // con trỏ tới struct mới
	fmt.Println(u.Name, zero.ID, p.ID) // An 0 2

	c := u // copy field; Tags vẫn chung backing array
	c.Name = "Bình"
	fmt.Println(u.Name, c.Name) // An Bình

	anon := struct{ X, Y int }{1, 2} // struct vô danh
	fmt.Println(anon)                // {1 2}

	a, b := struct{ N int }{1}, struct{ N int }{1}
	fmt.Println(a == b) // true
}
```

Struct so sánh được bằng `==` khi mọi field comparable. `User` ở trên có slice nên `u == c` là lỗi biên dịch.

Thứ tự field ảnh hưởng kích thước do padding: `{bool, int64, bool}` chiếm 24 byte, `{int64, bool, bool}` chiếm 16 byte. Chỉ đáng quan tâm khi có hàng triệu phần tử. `struct{}` chiếm 0 byte.

## 2. Struct tag

Metadata dạng chuỗi gắn vào field, đọc bằng reflection; tương tự attribute của C# nhưng chỉ là chuỗi.

```go
package main

import (
	"encoding/json"
	"fmt"
)

type User struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email,omitempty"`
	Password string `json:"-"`
	note     string // chữ thường: package json không thấy
}

func main() {
	b, _ := json.Marshal(User{ID: 1, Name: "An", Password: "x", note: "y"})
	fmt.Println(string(b)) // {"id":1,"name":"An"}
}
```

Gõ sai cú pháp tag thì không báo lỗi biên dịch, chỉ bị bỏ qua; `go vet` phát hiện được.

## 3. Pointer

```go
package main

import "fmt"

func updateAge(age *int) {
	*age = 30
}

func newInt(v int) *int {
	return &v // an toàn: v được cấp trên heap
}

func reassign(p *int) {
	other := 100
	p = &other // chỉ đổi bản copy con trỏ
	_ = p
}

func main() {
	a := 10
	var p *int = &a
	fmt.Println(a, *p) // 10 10
	*p = 11
	fmt.Println(a, p == &a) // 11 true

	age := 20
	updateAge(&age)
	fmt.Println(age) // 30

	fmt.Println(*newInt(5)) // 5

	reassign(p)
	fmt.Println(*p) // 11

	var np *int
	fmt.Println(np == nil) // true
}
```

`fmt.Println(p)` in địa chỉ dạng `0xc000012345`. Dereference con trỏ nil gây panic `invalid memory address or nil pointer dereference`.

```mermaid
flowchart LR
    P["p : *int<br/>(giữ địa chỉ)"] --> A["a : int = 10"]
```

Với struct, compiler tự dereference: `p.Name` chính là `(*p).Name`.

Helper tạo con trỏ cho field tuỳ chọn:

```go
func ptr[T any](v T) *T { return &v }

req := Update{Age: ptr(30)}
// Go 1.26+: new nhận biểu thức, không cần helper
req = Update{Age: new(30)}
```

## 4. Khi nào dùng pointer

| Lý do | Ví dụ |
|---|---|
| Hàm cần **sửa** giá trị gốc | `updateAge(&a)` |
| Struct **lớn**, tránh copy | Config nhiều field, buffer |
| Kiểu **không được copy** | chứa `sync.Mutex`, `strings.Builder` |
| Cần phân biệt "không có" với zero | `*int` cho field tuỳ chọn trong JSON PATCH |
| Cần chung **một định danh** | entity, cache, connection |

**Không** cần con trỏ cho: slice, map, channel, func, interface (bản thân đã nhẹ và chia sẻ dữ liệu), struct nhỏ bất biến (`time.Time`, toạ độ).

> [!note] Pointer không tự động nhanh hơn
> Con trỏ có thể khiến giá trị thoát lên heap, tăng việc cho GC, và làm dữ liệu rải rác (cache miss). Struct vài chục byte copy thường rẻ hơn. Đo bằng benchmark trước khi tối ưu.

## 5. Method và receiver

```go
package main

import "fmt"

type User struct{ Name string }

func (u User) SayHello()         { fmt.Println("Hello", u.Name) }
func (u User) TryRename(n string) { u.Name = n } // sửa bản copy
func (u *User) Rename(n string)   { u.Name = n } // sửa bản gốc

type Celsius float64 // method gắn được vào mọi kiểu tự định nghĩa

func (c Celsius) F() float64 { return float64(c)*9/5 + 32 }

func main() {
	u := User{Name: "An"}
	u.SayHello() // Hello An
	u.TryRename("X")
	fmt.Println(u.Name) // An
	u.Rename("Bình")    // compiler viết thành (&u).Rename
	fmt.Println(u.Name) // Bình

	p := &u
	p.SayHello() // Hello Bình

	fmt.Println(Celsius(100).F()) // 212
}
```

Method phải khai báo trong **cùng package** với kiểu: không thêm được method cho `int` hay kiểu của thư viện (khác extension method của C#). Tên receiver ngắn và nhất quán (`u`, `s`), không dùng `this`/`self`.

Receiver nil là hợp lệ với pointer receiver nếu method tự xử lý:

```go
package main

import "fmt"

type Node struct {
	Val  int
	Next *Node
}

func (n *Node) Sum() int {
	if n == nil {
		return 0
	}
	return n.Val + n.Next.Sum()
}

func main() {
	var empty *Node
	list := &Node{1, &Node{2, nil}}
	fmt.Println(empty.Sum(), list.Sum()) // 0 3
}
```

## 6. Chọn value hay pointer receiver

Dùng **pointer receiver** khi:

1. Method sửa dữ liệu.
2. Struct chứa mutex hoặc thứ không được copy.
3. Struct lớn.
4. Các method khác của kiểu đã dùng pointer receiver: **giữ nhất quán**.

Dùng **value receiver** khi kiểu nhỏ, hành xử như giá trị (`time.Time`, `Money`), hoặc bản thân là map/slice/func không cần thay header.

```go
type Counter struct {
	mu sync.Mutex
	n  int
}

// ❌ mỗi lần gọi copy cả mutex: lock trên bản copy, không bảo vệ gì. go vet báo "passes lock by value"
func (c Counter) Inc() { c.mu.Lock(); defer c.mu.Unlock(); c.n++ }

// ✅
func (c *Counter) Inc() { c.mu.Lock(); defer c.mu.Unlock(); c.n++ }
```

## 7. Method set

| Kiểu | Method trong method set |
|---|---|
| `T` | chỉ method với receiver `T` |
| `*T` | method với receiver `T` **và** `*T` |

Gọi `u.Rename()` trên biến `u` được vì compiler tự lấy `&u`. Nhưng khi gán vào **interface** thì không có chuyện tự lấy địa chỉ:

```go
package main

import "fmt"

type Renamer interface{ Rename(string) }

type User struct{ Name string }

func (u *User) Rename(n string) { u.Name = n }

func main() {
	u := User{Name: "An"}
	// var r Renamer = u // compile error: User does not implement Renamer
	var r Renamer = &u // ✅
	r.Rename("Bo")
	fmt.Println(u.Name) // Bo

	m := map[string]User{"a": {}}
	// m["a"].Rename("x") // compile error: phần tử map không lấy địa chỉ được
	tmp := m["a"]
	tmp.Rename("x")
	m["a"] = tmp
	fmt.Println(m["a"].Name) // x
}
```

Lý do: giá trị nằm trong interface không addressable; nếu cho phép, `Rename` sẽ sửa một bản copy mà không ai thấy.

## 8. Embedding

Khai báo field chỉ có kiểu. Field và method của kiểu được nhúng được **promote** lên struct ngoài.

```go
package main

import "fmt"

type Logger struct{ prefix string }

func (l Logger) Log(msg string) { fmt.Println(l.prefix + msg) }
func (l Logger) Describe()      { l.Log("I am Logger") }

type Service struct {
	Logger // embedded
	Name   string
}

func (s Service) Log(msg string) { s.Logger.Log("[" + s.Name + "] " + msg) }

func main() {
	s := Service{Logger: Logger{"> "}, Name: "auth"}
	s.Log("start")          // > [auth] start
	s.Logger.Log("trực tiếp") // > trực tiếp
	s.Describe()            // > I am Logger
	fmt.Println(s.prefix == "> ") // true
}
```

Chú ý `Describe` gọi `Logger.Log`, **không** gọi `Service.Log`: receiver của method được promote vẫn là `Logger` bên trong. Không có virtual dispatch. Đây là khác biệt cốt lõi với kế thừa: `Service` cũng **không** dùng được ở chỗ cần kiểu `Logger`.

Xung đột tên: tên ở độ sâu nông hơn thắng; hai tên cùng độ sâu thì chỉ lỗi khi bạn dùng đến.

| Nhúng | Method được promote vào `S` | vào `*S` |
|---|---|---|
| `T` | receiver `T` | `T` và `*T` |
| `*T` | `T` và `*T` | `T` và `*T` |

Cũng nhúng được interface vào struct để chỉ override một phần (hay dùng trong test):

```go
type fakeRepo struct {
	UserRepository // nil: method không override mà gọi tới sẽ panic
}

func (fakeRepo) FindByID(id int) (*User, error) { return &User{ID: id}, nil }
```

> [!warning] Embedding làm lộ API
> Nhúng `sync.Mutex` vào struct export sẽ khiến người ngoài gọi được `Lock`/`Unlock`. Nhúng kiểu có `MarshalJSON`/`String` sẽ làm struct ngoài "mượn" luôn cách marshal đó. Ưu tiên field có tên khi không cố ý promote.

## 9. Constructor và đóng gói

Không có constructor. Quy ước là hàm `NewXxx`, đặc biệt khi cần validate hoặc zero value không dùng được.

```go
package user

import "errors"

type User struct {
	name string // chỉ package này truy cập
}

func New(name string) (*User, error) {
	if name == "" {
		return nil, errors.New("name rỗng")
	}
	return &User{name: name}, nil
}

// Getter không đặt tiền tố Get
func (u *User) Name() string { return u.name }
```

Đơn vị đóng gói là **package**, không phải struct: code cùng package đọc được field chữ thường.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao `var r Renamer = User{}` không biên dịch khi `Rename` có pointer receiver?
> Method set của `User` không chứa method pointer receiver. Giá trị trong interface không addressable nên compiler không thể tự lấy địa chỉ.

> [!question]- Embedding khác kế thừa thế nào?
> Không có quan hệ is-a, không có override đa hình: method của kiểu nhúng chỉ biết kiểu nhúng.

> [!question]- Trả `&x` của biến cục bộ có nguy hiểm không?
> Không. Escape analysis đưa `x` lên heap. Khác C/C++.

> [!question]- Khi nào copy struct gây bug?
> Khi struct chứa mutex, `WaitGroup`, `Builder`, hoặc khi tưởng đang sửa bản gốc (value receiver, biến `range`, phần tử lấy từ map).

## Tham khảo

- [Go spec: Method sets](https://go.dev/ref/spec#Method_sets)
- [Go FAQ: value hay pointer receiver](https://go.dev/doc/faq#methods_on_values_or_pointers)
- [Effective Go: Embedding](https://go.dev/doc/effective_go#embedding)

**Bài trước:** [Map và string](06-maps-strings.md) · **Bài tiếp:** [Interface](08-interfaces.md)
