---
title: "Go: struct, pointer, method receiver và embedding"
status: done
---

# Go: struct, pointer, method receiver và embedding

> [!summary] Tóm tắt
> - `struct` gom các field thành một kiểu **giá trị**: gán và truyền là copy toàn bộ field.
> - Pointer giữ **địa chỉ** của một giá trị. `&` lấy địa chỉ, `*` dereference, và truy cập field qua pointer được compiler tự dereference. Không có số học pointer.
> - **Method** là hàm có receiver. **Value receiver** làm việc trên bản copy, **pointer receiver** làm việc trên bản gốc.
> - Method set của `T` chỉ gồm method với receiver `T`; của `*T` gồm cả hai loại. Quy tắc này quyết định `T` hay `*T` thoả một interface.
> - **Embedding** là composition có "thăng cấp" field và method. Nó **không phải inheritance**: không có override đa hình, và kiểu nhúng không trở thành kiểu cha.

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
	u := User{ID: 1, Name: "An"} // khuyến nghị: ghi tên field để không lệch khi thêm field
	var zero User                // mọi field nhận zero value
	p := &User{ID: 2}            // pointer tới một struct mới cấp phát
	fmt.Println(u.Name, zero.ID, p.ID) // An 0 2

	c := u // copy từng field; field Tags là slice nên hai bản cùng backing array
	c.Name = "Bình"
	c.Tags = append(c.Tags, "x") // không ảnh hưởng u.Tags vì header đã tách
	fmt.Println(u.Name, c.Name)  // An Bình

	anon := struct{ X, Y int }{1, 2} // struct vô danh, dùng cho bảng test hoặc dữ liệu tạm
	fmt.Println(anon)                // {1 2}

	a, b := struct{ N int }{1}, struct{ N int }{1}
	fmt.Println(a == b) // true: so sánh được vì mọi field so sánh được
}
```

Gán `c := u` copy hai field `ID` và `Name` hoàn toàn. Field `Tags` là slice, nên chỉ header được copy, và hai struct cùng trỏ vào một backing array. Đây là cùng quy tắc của slice ([bài slice](05-arrays-slices.md)). Muốn độc lập hoàn toàn phải `slices.Clone` field đó.

Struct so sánh được bằng `==` khi mọi field so sánh được. `User` có slice nên `u == c` là lỗi biên dịch. Đây là lý do một struct có slice không dùng được làm key map, dù ta nghĩ đến nó như một giá trị thuần.

Thứ tự field ảnh hưởng đến kích thước do **padding**: CPU đọc tốt nhất khi mỗi field nằm ở địa chỉ chia hết cho kích thước của nó, nên compiler chèn byte đệm. `struct{bool; int64; bool}` chiếm 24 byte, còn `struct{int64; bool; bool}` chiếm 16 byte, cùng các field. Điều này chỉ đáng để ý khi có hàng triệu phần tử. `struct{}` có kích thước 0 byte.

## 2. Struct tag

Tag là một chuỗi gắn vào field, đọc được bằng reflection. Thư viện như `encoding/json` dùng tag để quyết định tên field và cách encode. Tag chỉ là chuỗi thô, không được compiler kiểm tra, nên không có attribute kiểu như C#.

```go
package main

import (
	"encoding/json"
	"fmt"
)

type User struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email,omitempty"` // bỏ qua nếu là zero value
	Password string `json:"-"`              // không bao giờ encode
	note     string // chữ thường: package json không thấy field này
}

func main() {
	b, _ := json.Marshal(User{ID: 1, Name: "An", Password: "x", note: "y"})
	fmt.Println(string(b)) // {"id":1,"name":"An"}
}
```

`json:"-"` là cách an toàn để giữ field nhạy cảm không bị rò qua API. Field chữ thường không bao giờ được encode, vì `json` không thể truy cập field không export. Hai lưu ý: gõ sai cú pháp tag (ví dụ thiếu dấu hai chấm) không gây lỗi biên dịch, chỉ bị bỏ qua lặng lẽ; `go vet` có kiểm tra cú pháp tag và bắt được lỗi này.

## 3. Pointer

Pointer là một địa chỉ. Gán pointer copy địa chỉ, không copy giá trị được trỏ tới, nên hai pointer cùng trỏ vào một ô nhớ.

```go
package main

import "fmt"

func updateAge(age *int) {
	*age = 30 // ghi qua pointer: sửa ô nhớ của caller
}

func newInt(v int) *int {
	return &v // an toàn: v thoát ra ngoài hàm, compiler đặt nó trên heap
}

func reassign(p *int) {
	other := 100
	p = &other // chỉ đổi bản copy của pointer trong hàm; caller giữ địa chỉ cũ
	_ = p
}

func main() {
	a := 10
	var p *int = &a
	fmt.Println(a, *p) // 10 10
	*p = 11
	fmt.Println(a, p == &a) // 11 true: p và &a cùng địa chỉ

	age := 20
	updateAge(&age)
	fmt.Println(age) // 30

	fmt.Println(*newInt(5)) // 5

	reassign(p)
	fmt.Println(*p) // 11: reassign không đổi được p của caller

	var np *int
	fmt.Println(np == nil) // true
}
```

Có ba điều cần nhớ. Thứ nhất, `&` lấy địa chỉ của biến và `*` đọc hoặc ghi qua địa chỉ. Thứ hai, `return &v` với biến cục bộ là hợp lệ. Compiler phân tích escape, thấy `v` sống lâu hơn hàm, nên đặt nó trên heap. C và C++ không có đảm bảo này, nên trả pointer tới biến cục bộ là lỗi ở đó. Thứ ba, `reassign` cho thấy pointer cũng được truyền theo giá trị: muốn hàm đổi được *biến pointer* của caller, phải truyền `**int`, và thường đó là dấu hiệu nên trả về giá trị mới.

Dereference pointer nil gây panic `invalid memory address or nil pointer dereference`. Với struct, không cần viết `*p` để truy cập field: `p.Name` là `(*p).Name` được compiler viết sẵn.

```mermaid
flowchart LR
    P["p : *int<br/>(giữ địa chỉ)"] --> A["a : int = 10"]
```

Helper tạo pointer tới hằng cho field tuỳ chọn là mẫu hay gặp trong JSON PATCH, vì Go không cho lấy địa chỉ của hằng:

```go
func ptr[T any](v T) *T { return &v }

req := Update{Age: ptr(30)}

// Go 1.26+: new nhận biểu thức, không cần helper. Chưa kiểm chứng chạy được trên toolchain 1.25 của máy kiểm tra
req = Update{Age: new(30)}
```

## 4. Khi nào dùng pointer

| Lý do | Ví dụ |
|---|---|
| Hàm cần **sửa** giá trị gốc | `updateAge(&a)` |
| Struct **lớn**, tránh copy mỗi lần truyền | Config nhiều field, buffer |
| Kiểu **không được copy** | Struct chứa `sync.Mutex`, `strings.Builder` |
| Cần phân biệt "không có" với zero value | `*int` cho field tuỳ chọn trong JSON PATCH: `nil` là không gửi, `0` là gửi số 0 |
| Cần chung **một định danh** | Entity, cache, connection: mọi nơi phải thấy cùng một object |

**Không** cần pointer cho slice, map, channel, func, interface. Các kiểu này đã là header nhỏ trỏ vào dữ liệu chia sẻ, thêm pointer chỉ tạo thêm một lớp gián tiếp. Cũng không cần cho struct nhỏ và bất biến như `time.Time` hay toạ độ.

> [!note] Pointer không tự động nhanh hơn
> Pointer có thể khiến giá trị thoát lên heap, tăng việc cho GC, và làm dữ liệu nằm rải rác trong bộ nhớ, gây cache miss. Một struct vài chục byte copy thường rẻ hơn tra theo pointer. Đo bằng benchmark trước khi tối ưu.

## 5. Method và receiver

Method là hàm có một receiver đứng trước tên hàm. Receiver là tham số đặc biệt, và có thể là giá trị hoặc pointer:

```go
package main

import "fmt"

type User struct{ Name string }

func (u User) SayHello()          { fmt.Println("Hello", u.Name) }
func (u User) TryRename(n string) { u.Name = n } // sửa bản copy: không có tác dụng ra ngoài
func (u *User) Rename(n string)   { u.Name = n } // sửa bản gốc qua pointer

type Celsius float64 // method gắn được vào mọi kiểu tự định nghĩa, không chỉ struct

func (c Celsius) F() float64 { return float64(c)*9/5 + 32 }

func main() {
	u := User{Name: "An"}
	u.SayHello() // Hello An
	u.TryRename("X")
	fmt.Println(u.Name) // An
	u.Rename("Bình")    // compiler viết thành (&u).Rename("Bình")
	fmt.Println(u.Name) // Bình

	p := &u
	p.SayHello() // Hello Bình: gọi value receiver qua pointer, compiler dereference

	fmt.Println(Celsius(100).F()) // 212
}
```

Receiver giá trị là một tham số copy, nên `TryRename` sửa bản copy và bị bỏ đi khi hàm kết thúc. Receiver pointer nhận địa chỉ, nên `Rename` sửa được `u`. Khi gọi `u.Rename`, compiler tự viết thành `(&u).Rename` vì `u` là biến có địa chỉ. Chiều ngược lại cũng đúng: `p.SayHello()` với `p` là pointer được viết thành `(*p).SayHello()`.

Method phải khai báo trong **cùng package** với kiểu. Vì vậy không thể thêm method cho `int` hay kiểu của thư viện khác, khác với extension method của C#. Muốn thêm hành vi cho kiểu ngoài package, dùng hàm thường hoặc kiểu bọc: `type MyInt int` rồi gắn method vào `MyInt`.

Tên receiver nên ngắn và nhất quán giữa các method của cùng kiểu (`u`, `s`), không dùng `this` hay `self`.

Receiver nil là hợp lệ với pointer receiver nếu method tự xử lý được:

```go
package main

import "fmt"

type Node struct {
	Val  int
	Next *Node
}

func (n *Node) Sum() int {
	if n == nil { // base case: danh sách rỗng
		return 0
	}
	return n.Val + n.Next.Sum() // Next có thể là nil, method vẫn chạy và trả về 0
}

func main() {
	var empty *Node
	list := &Node{1, &Node{2, nil}}
	fmt.Println(empty.Sum(), list.Sum()) // 0 3
}
```

Đây là cách Go viết danh sách liên kết và cây mà không cần kiểm tra nil ở mọi chỗ gọi. Lời gọi `empty.Sum()` không dereference gì, nên không panic. Ngược lại, nếu method là value receiver, gọi trên pointer nil sẽ panic ngay tại lời gọi, vì compiler phải dereference để copy receiver.

## 6. Chọn value hay pointer receiver

Dùng **pointer receiver** khi:

1. Method cần sửa dữ liệu.
2. Struct chứa mutex hoặc thứ không được copy.
3. Struct lớn, và copy mỗi lần gọi là lãng phí.
4. Các method khác của kiểu đã dùng pointer receiver. Giữ nhất quán để người đọc không phải đoán.

Dùng **value receiver** khi kiểu nhỏ và hành xử như một giá trị (`time.Time`, `Money`), hoặc khi bản thân là kiểu không cần thay header (map, func, slice không thay đổi độ dài).

```go
type Counter struct {
	mu sync.Mutex
	n  int
}

// ❌ mỗi lần gọi copy cả mutex: lock trên bản copy, không bảo vệ gì. go vet báo "passes lock by value"
func (c Counter) Inc() { c.mu.Lock(); defer c.mu.Unlock(); c.n++ }

// ✅ receiver pointer: mọi lời gọi cùng khoá một mutex
func (c *Counter) Inc() { c.mu.Lock(); defer c.mu.Unlock(); c.n++ }
```

Lỗi trong bản đầu rất khó thấy: code chạy, không panic, và kết quả sai thỉnh thoảng khi có nhiều goroutine. Mutex được copy ở mỗi lần gọi, nên các goroutine khoá các mutex khác nhau. Đây là lý do cần `go vet` trong CI, vì nó bắt được lỗi này bằng analyzer `copylocks`.

Một quy tắc thực tế: nếu một method của kiểu cần pointer receiver, các method còn lại cũng nên dùng pointer receiver, dù chúng không sửa dữ liệu. Trộn hai loại làm method set của `T` và `*T` khác nhau, và điều này gây bất ngờ khi gán vào interface ([bài interface](08-interfaces.md)).

## 7. Method set

Method set quyết định một giá trị có thoả mãn interface hay không:

| Kiểu | Method trong method set |
|---|---|
| `T` | chỉ method với receiver `T` |
| `*T` | method với receiver `T` **và** `*T` |

Gọi `u.Rename()` trên biến `u` được vì compiler tự lấy `&u`, như đã thấy ở mục 5. Nhưng khi gán giá trị vào **interface**, compiler không tự lấy địa chỉ, vì giá trị bên trong interface không addressable:

```go
package main

import "fmt"

type Renamer interface{ Rename(string) }

type User struct{ Name string }

func (u *User) Rename(n string) { u.Name = n }

func main() {
	u := User{Name: "An"}
	// var r Renamer = u // compile error: User does not implement Renamer (Rename has pointer receiver)
	var r Renamer = &u // ✅ *User có Rename trong method set
	r.Rename("Bo")
	fmt.Println(u.Name) // Bo

	m := map[string]User{"a": {}}
	// m["a"].Rename("x") // compile error: cannot call pointer method on m["a"]
	tmp := m["a"]
	tmp.Rename("x")
	m["a"] = tmp
	fmt.Println(m["a"].Name) // x
}
```

Lý do của quy tắc: nếu cho phép gán `User` vào `Renamer`, lời gọi `r.Rename` sẽ sửa một bản copy nằm trong interface, và caller không bao giờ thấy thay đổi. Compiler chặn lỗi này từ đầu. Tương tự, phần tử map không addressable, nên `m["a"].Rename` không được phép. Cách sửa là lấy ra, sửa, gán lại, như trong ví dụ.

## 8. Embedding

Embedding là khai báo field chỉ có kiểu, không có tên. Field và method của kiểu được nhúng được **promote** lên struct ngoài, nên gọi được trực tiếp:

```go
package main

import "fmt"

type Logger struct{ prefix string }

func (l Logger) Log(msg string) { fmt.Println(l.prefix + msg) }
func (l Logger) Describe()      { l.Log("I am Logger") }

type Service struct {
	Logger // embedded: field tên Logger
	Name   string
}

func (s Service) Log(msg string) { s.Logger.Log("[" + s.Name + "] " + msg) }

func main() {
	s := Service{Logger: Logger{"> "}, Name: "auth"}
	s.Log("start")                // > [auth] start: Service.Log được gọi, vì nó nằm trên Service
	s.Logger.Log("trực tiếp")     // > trực tiếp: gọi Logger.Log rõ ràng
	s.Describe()                  // > I am Logger: promote từ Logger
	fmt.Println(s.prefix == "> ") // true: field của Logger được promote
}
```

Điểm quan trọng nhất nằm ở `Describe`. Nó được promote từ `Logger`, và bên trong nó gọi `l.Log`, trong đó `l` là `Logger`. Vì vậy kết quả là `I am Logger` không có tiền tố `[auth]`, chứ không phải `[auth] I am Logger`. Không có virtual dispatch: một method được promote luôn chạy với receiver là kiểu nhúng, không phải kiểu ngoài. Đây là khác biệt cốt lõi với inheritance, nơi method của lớp cha gọi method ảo và chạy override của lớp con.

Hệ quả thứ hai: `Service` không thể dùng ở chỗ cần kiểu `Logger`. Embedding không tạo quan hệ "là một". Nó chỉ là cách viết tắt để truy cập.

Khi hai field hoặc method trùng tên, quy tắc là: tên ở độ sâu nông hơn thắng. Nếu hai tên ở cùng độ sâu, cả hai bị ẩn và chỉ báo lỗi khi code thực sự dùng đến tên đó.

Quy tắc promote theo kiểu nhúng:

| Nhúng | Method được promote vào `S` | Method được promote vào `*S` |
|---|---|---|
| `T` | receiver `T` | `T` và `*T` |
| `*T` | `T` và `*T` | `T` và `*T` |

Cũng nhúng được interface vào struct, để override một phần hành vi. Đây là mẫu hay dùng trong test:

```go
type fakeRepo struct {
	UserRepository // nil: các method không override mà gọi tới sẽ panic
}

func (fakeRepo) FindByID(id int) (*User, error) { return &User{ID: id}, nil }
```

Mẫu này tiện, nhưng có bẫy: method nào không được override sẽ gọi vào interface nil và panic. Nếu test gọi nhầm method đó, lỗi sẽ là nil pointer dereference, không phải thông báo rõ ràng.

> [!warning] Embedding làm lộ API
> Nhúng `sync.Mutex` vào struct export sẽ khiến người ngoài gọi được `Lock` và `Unlock` trực tiếp, và họ có thể lock theo cách làm hỏng invariant của bạn. Nhúng kiểu có `MarshalJSON` hay `String` sẽ làm struct ngoài mượn luôn cách encode hoặc in đó, và có thể không phải điều bạn muốn. Ưu tiên field có tên khi không cố ý promote.

## 9. Constructor và đóng gói

Go không có constructor. Quy ước là một hàm `NewXxx` trả về pointer hoặc giá trị, đặc biệt khi cần validate hoặc khi zero value không dùng được. Nếu zero value hợp lệ, như `sync.Mutex`, thì không cần `New`.

```go
package user

import "errors"

type User struct {
	name string // chỉ code trong package user truy cập được
}

func New(name string) (*User, error) {
	if name == "" {
		return nil, errors.New("name rỗng")
	}
	return &User{name: name}, nil
}

// Getter không đặt tiền tố Get, theo quy ước của Go
func (u *User) Name() string { return u.name }
```

Với `User` ở trên, không ai ngoài package có thể tạo `User{name: ""}` vì field `name` không export. Hàm `New` là nơi duy nhất validate, nên invariant "tên không rỗng" luôn đúng cho mọi `User` tồn tại. Đây là cách Go đạt được đóng gói mà không có `private` trong struct.

Đơn vị đóng gói là **package**, không phải struct. Code cùng package đọc và ghi được mọi field chữ thường, dù nằm trong file khác. Đây là lý do test trong cùng package (`package user`) có thể kiểm tra trạng thái nội bộ, còn test ở package khác (`package user_test`) chỉ thấy API công khai.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao `var r Renamer = User{}` không biên dịch khi `Rename` có pointer receiver?
> Method set của `User` không chứa method có receiver `*User`. Giá trị bên trong interface không addressable, nên compiler không thể tự lấy địa chỉ để gọi. Dùng `&User{}` thay thế.

> [!question]- Embedding khác inheritance thế nào?
> Không có quan hệ "là một", nên `Service` không thay được `Logger`. Không có override đa hình: method của kiểu nhúng luôn chạy với receiver là kiểu nhúng, nên lời gọi từ bên trong nó không đi qua method của struct ngoài.

> [!question]- Trả `&x` của biến cục bộ có nguy hiểm không?
> Không. Compiler phân tích escape, thấy `x` sống lâu hơn hàm, nên cấp `x` trên heap và GC quản lý. Khác C và C++, nơi trả địa chỉ biến cục bộ là lỗi.

> [!question]- Khi nào copy struct gây bug?
> Khi struct chứa mutex, `sync.WaitGroup`, hoặc `strings.Builder` mà bị copy, vì bản copy có trạng thái riêng và có thể khoá hoặc ghi sai object. Cũng xảy ra khi lập trình viên tưởng đang sửa bản gốc, nhưng thực chất đang làm việc trên bản copy: value receiver, biến của `range`, hoặc phần tử lấy từ map.

## Tham khảo

- [Go spec: Method sets](https://go.dev/ref/spec#Method_sets)
- [Go FAQ: value hay pointer receiver](https://go.dev/doc/faq#methods_on_values_or_pointers)
- [Effective Go: Embedding](https://go.dev/doc/effective_go#embedding)

**Bài trước:** [Map và string](06-maps-strings.md) · **Bài tiếp:** [Interface](08-interfaces.md)
