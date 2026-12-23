---
title: "Go: biến, kiểu dữ liệu, zero value, hằng và iota"
status: done
---

# Go: biến, kiểu dữ liệu, zero value, hằng và iota

> [!summary] Tóm tắt 30 giây
> - Khai báo bằng `var` hoặc `:=` (chỉ trong hàm). Kiểu cố định từ lúc khai báo.
> - Mọi biến đều có **zero value**, không có `undefined`.
> - **Không ép kiểu ngầm**: `int` cộng `int64` là lỗi biên dịch.
> - Hằng **untyped** có độ chính xác cao và tự nhận kiểu theo ngữ cảnh. `iota` sinh dãy số trong khối `const`.

## Mục lục

- [1. Khai báo biến](#1-khai-báo-biến)
- [2. Các kiểu dữ liệu](#2-các-kiểu-dữ-liệu)
- [3. Zero value](#3-zero-value)
- [4. Chuyển kiểu](#4-chuyển-kiểu)
- [5. Toán tử và tràn số](#5-toán-tử-và-tràn-số)
- [6. Hằng số](#6-hằng-số)
- [7. iota](#7-iota)
- [8. Kiểu tự định nghĩa và alias](#8-kiểu-tự-định-nghĩa-và-alias)
- [9. In ra màn hình với fmt](#9-in-ra-màn-hình-với-fmt)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Khai báo biến

```go
package main

import "fmt"

var appName = "shop" // cấp package: chỉ dùng được var, không dùng :=

func main() {
	var a int = 10
	var b = 20 // suy ra int
	c := 30    // short declaration, dùng nhiều nhất trong hàm
	var d int  // không gán: zero value
	var x, y = 1, "hai"
	var (
		host = "localhost"
		port = 8080
	)
	fmt.Println(a, b, c, d)          // 10 20 30 0
	fmt.Println(x, y)                // 1 hai
	fmt.Println(appName, host, port) // shop localhost 8080

	a, b = b, a       // hoán đổi, không cần biến tạm
	fmt.Println(a, b) // 20 10
}
```

`:=` yêu cầu **ít nhất một biến mới** ở vế trái; biến đã có trong cùng scope thì chỉ được gán lại.

### Shadowing

`:=` trong block con tạo biến **mới** che biến ngoài. Đây là nguồn bug kinh điển với `err`.

```go
package main

import (
	"fmt"
	"strconv"
)

func main() {
	n := 0
	if true {
		n, err := strconv.Atoi("42") // ❌ n mới, chỉ sống trong if
		_ = err
		_ = n
	}
	fmt.Println(n) // 0

	if true {
		var err error
		n, err = strconv.Atoi("42") // ✅ gán vào n bên ngoài
		_ = err
	}
	fmt.Println(n) // 42
}
```

`_` là **blank identifier**: nhận giá trị rồi bỏ đi.

### Phạm vi và quyền truy cập

Go không có `public`/`private`. Tên bắt đầu bằng **chữ hoa** được export khỏi package, chữ thường thì chỉ trong package. Quy ước đặt tên là `MixedCaps` / `mixedCaps`, không dùng `snake_case` hay `SCREAMING_CASE`; từ viết tắt giữ cùng kiểu chữ (`userID`, `HTTPServer`).

## 2. Các kiểu dữ liệu

| Nhóm | Kiểu | Ghi chú |
|---|---|---|
| Boolean | `bool` | Không có truthy/falsy |
| Số nguyên có dấu | `int`, `int8`, `int16`, `int32`, `int64` | `int` rộng 32 hoặc 64 bit theo nền tảng |
| Số nguyên không dấu | `uint`, `uint8`, `uint16`, `uint32`, `uint64`, `uintptr` | |
| Alias | `byte` = `uint8`, `rune` = `int32`, `any` = `interface{}` | |
| Số thực | `float32`, `float64` | Mặc định `float64` |
| Số phức | `complex64`, `complex128` | |
| Chuỗi | `string` | Bất biến, chuỗi byte, thường là UTF-8 |
| Tổng hợp | array `[N]T`, `struct` | Gán là **copy toàn bộ** |
| Tham chiếu tới dữ liệu dùng chung | slice `[]T`, `map[K]V`, `chan T`, pointer `*T`, `func` | Gán copy "tay cầm", dữ liệu bên dưới dùng chung |
| Interface | `interface{...}`, `error`, `any` | Chứa (kiểu động, giá trị) |

> [!note] Mọi thứ đều truyền theo giá trị
> Go luôn **copy giá trị** khi gán và truyền tham số. Với slice hay map, giá trị được copy là một cấu trúc nhỏ chứa con trỏ, nên hai bản cùng nhìn thấy một dữ liệu.

## 3. Zero value

Biến khai báo mà không khởi tạo luôn nhận zero value, kể cả phần tử array, field struct, bộ nhớ do `new`/`make` cấp.

| Kiểu | Zero value | Dùng ngay được không? |
|---|---|---|
| số | `0` | ✅ |
| `bool` | `false` | ✅ |
| `string` | `""` | ✅ |
| struct | mỗi field là zero value | ✅ |
| array | mỗi phần tử là zero value | ✅ |
| slice | `nil` | ✅ `len`, `range`, `append` đều được |
| map | `nil` | ⚠️ đọc được, **ghi thì panic** |
| channel | `nil` | ⚠️ gửi/nhận bị block mãi |
| pointer, func, interface | `nil` | ❌ dereference/gọi sẽ panic |

```go
package main

import (
	"bytes"
	"fmt"
	"sync"
)

func main() {
	var (
		i int
		s string
		b bool
		p *int
		sl []int
		m map[string]int
		e error
	)
	fmt.Println(i, b, p == nil, sl == nil, m == nil, e == nil) // 0 false true true true true
	fmt.Printf("%q\n", s)                                      // ""
	fmt.Println(len(sl), len(m), m["x"])                       // 0 0 0

	// Thiết kế kiểu Go: "làm cho zero value hữu dụng"
	var mu sync.Mutex
	var buf bytes.Buffer
	mu.Lock()
	buf.WriteString("không cần constructor")
	mu.Unlock()
	fmt.Println(buf.String()) // không cần constructor
}
```

## 4. Chuyển kiểu

Cú pháp `T(v)`. Không có chuyển đổi ngầm giữa các kiểu khác nhau.

```go
package main

import (
	"fmt"
	"strconv"
)

func main() {
	var i int = 65
	var f float64 = float64(i) / 2
	fmt.Println(f, int(f))     // 32.5 32
	fmt.Println(string(rune(i))) // A
	fmt.Println(strconv.Itoa(i)) // 65

	n, err := strconv.Atoi("12a")
	fmt.Println(n, err) // 0 strconv.Atoi: parsing "12a": invalid syntax

	b, _ := strconv.ParseBool("true")
	x, _ := strconv.ParseFloat("3.5", 64)
	fmt.Println(b, x, strconv.Quote("hi")) // true 3.5 "hi"
}
```

- `int(f)` **cắt phần thập phân** (về phía 0), không làm tròn.
- `string(65)` cho ra `"A"`, không phải `"65"`; `go vet` sẽ cảnh báo nếu viết `string(i)` với `i` kiểu `int`.

## 5. Toán tử và tràn số

| Nhóm | Toán tử |
|---|---|
| Số học | `+ - * / %` |
| So sánh | `== != < <= > >=` |
| Logic | `&& \|\| !` (short-circuit) |
| Bit | `& \| ^ &^ << >>` (`&^` là AND NOT) |
| Gán gộp | `+= -= *= /= %= &= \|= ^= <<= >>=` |
| Tăng giảm | `x++`, `x--` là **câu lệnh**, không phải biểu thức |

Không có `?:`, `===`, `??`, `?.`. Dùng `if` hoặc `cmp.Or(a, b)` (trả giá trị đầu tiên khác zero, từ 1.22).

```go
package main

import (
	"cmp"
	"fmt"
	"math"
)

func main() {
	var u8 uint8 = 255
	u8++
	fmt.Println(u8) // 0

	var i32 int32 = math.MaxInt32
	i32++
	fmt.Println(i32) // -2147483648

	fmt.Println(-7/2, -7%2) // -3 -1

	a, b := 0.1, 0.2
	fmt.Println(a+b == 0.3)                // false
	fmt.Println(math.Abs(a+b-0.3) < 1e-9) // true

	zero := 0.0
	fmt.Println(1/zero, -1/zero) // +Inf -Inf

	fmt.Println(cmp.Or("", "mặc định"))            // mặc định
	fmt.Println(min(3, 1, 2), max(3, 1, 2)) // 1 3
}
```

Tràn số nguyên **không báo lỗi**, giá trị quay vòng. Chia số nguyên cho 0 thì panic. Tiền tệ không dùng `float`: lưu số nguyên đơn vị nhỏ nhất (đồng, cent) hoặc thư viện decimal.

## 6. Hằng số

`const` phải tính được **lúc biên dịch**: số, chuỗi, bool. Không có hằng kiểu slice, map, struct.

```go
package main

import (
	"fmt"
	"time"
)

const Pi = 3.14 // untyped float constant

const (
	StatusOK         = 200
	StatusBadRequest = 400
)

const Big = 1 << 100 // hợp lệ khi chưa gán vào biến

func main() {
	var f32 float32 = Pi // untyped nên tự thành float32
	var f64 float64 = Pi
	fmt.Println(f32, f64)                     // 3.14 3.14
	fmt.Println(StatusOK, StatusBadRequest)   // 200 400
	fmt.Println(Big >> 98)                    // 4
	const timeout = 5
	fmt.Println(timeout * time.Second) // 5s
}
```

| | Untyped `const x = 5` | Typed `const x int = 5` |
|---|---|---|
| Gán cho `float64`, `int8`... | ✅ nếu giá trị biểu diễn được | ❌ phải chuyển kiểu |
| Độ chính xác | Tuỳ ý (tối thiểu 256 bit cho số nguyên) | Theo kiểu |

## 7. iota

`iota` là chỉ số của dòng (ConstSpec) trong khối `const`, bắt đầu từ 0. Dòng bỏ trống biểu thức sẽ **lặp lại biểu thức trước**.

```go
package main

import "fmt"

type Color int

const (
	Red Color = iota
	Green
	Blue
)

func (c Color) String() string {
	switch c {
	case Red:
		return "Red"
	case Green:
		return "Green"
	case Blue:
		return "Blue"
	}
	return fmt.Sprintf("Color(%d)", int(c))
}

const (
	_  = iota // bỏ 0
	KB = 1 << (10 * iota)
	MB
	GB
)

type Perm uint8

const (
	Read Perm = 1 << iota // 1
	Write                 // 2
	Exec                  // 4
)

func main() {
	fmt.Println(Red, Green, Blue) // Red Green Blue
	fmt.Println(Color(9))         // Color(9)
	fmt.Println(KB, MB, GB)       // 1024 1048576 1073741824

	p := Read | Write
	fmt.Println(p&Write != 0, p&Exec != 0) // true false
	p &^= Write                            // tắt bit Write
	fmt.Println(p)                         // 1
}
```

> [!warning] Go không có enum thật
> `type Color int` vẫn nhận `Color(9)`. Hãy validate ở ranh giới (parse input) và dùng linter `exhaustive` nếu cần kiểm tra `switch`. Với giá trị lưu vào DB hay gửi qua API, đừng dựa vào thứ tự `iota`: chèn một dòng là lệch toàn bộ. Để `0` làm `Unknown` giúp phát hiện biến chưa gán. Công cụ `stringer` sinh sẵn `String()`.

## 8. Kiểu tự định nghĩa và alias

```go
package main

import "fmt"

type UserID int64 // kiểu MỚI, có thể gắn method
type ID = int64   // alias: chỉ là tên khác

func find(id UserID) string { return fmt.Sprintf("user %d", id) }

func main() {
	var raw int64 = 7
	var alias ID = raw // cùng kiểu
	// find(raw)       // compile error: cannot use raw (int64) as UserID
	fmt.Println(find(UserID(alias))) // user 7
	fmt.Println(find(8))             // user 8
}
```

Định nghĩa kiểu mới giống "branded type" trong TypeScript nhưng được compiler hỗ trợ sẵn. Hằng untyped (`find(8)`) vẫn truyền được.

## 9. In ra màn hình với fmt

| Hàm | Kết quả |
|---|---|
| `Print` / `Println` / `Printf` | Ra stdout |
| `Sprint` / `Sprintln` / `Sprintf` | Trả về string |
| `Fprint...` | Ghi vào `io.Writer` |
| `Errorf` | Tạo `error` |

| Verb | Ý nghĩa |
|---|---|
| `%v` | Định dạng mặc định |
| `%+v` | Struct kèm tên field |
| `%#v` | Cú pháp Go |
| `%T` | Kiểu |
| `%s` `%q` | Chuỗi, chuỗi có nháy |
| `%d` `%x` `%b` | Thập phân, hex, nhị phân |
| `%f` `%.2f` | Số thực |
| `%t` | bool |
| `%p` | Địa chỉ |
| `%w` | Bọc error (chỉ trong `Errorf`) |

```go
package main

import "fmt"

type User struct {
	Name string
	Age  int
}

func main() {
	u := User{"An", 30}
	fmt.Printf("Name: %s, Age: %d\n", u.Name, u.Age) // Name: An, Age: 30
	fmt.Printf("%v\n", u)                            // {An 30}
	fmt.Printf("%+v\n", u)                           // {Name:An Age:30}
	fmt.Printf("%#v\n", u)                           // main.User{Name:"An", Age:30}
	fmt.Printf("%T %T\n", u, &u)                     // main.User *main.User
	fmt.Printf("[%6.2f] [%-4d] [%04d]\n", 3.14159, 7, 7) // [  3.14] [7   ] [0007]
}
```

## 10. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `err :=` trong block con rồi tưởng đã gán biến ngoài | Khai báo trước, dùng `=` |
| `string(65)` để đổi số thành chữ số | `strconv.Itoa(65)` |
| So sánh `float` bằng `==` | So sai số, hoặc dùng số nguyên |
| Ghi vào `var m map[string]int` | `m := map[string]int{}` hoặc `make` |
| Giả định `int` luôn 64 bit | Dùng `int64` khi serialize hoặc lưu trữ |

## 11. Câu hỏi phỏng vấn

> [!question]- `var x []int` khác `x := []int{}` thế nào?
> Cái đầu là nil slice (`x == nil`), cái sau là slice rỗng không nil. Cả hai `len` 0 và `append` được. Khác biệt lộ ra khi marshal JSON: `null` so với `[]`.

> [!question]- Vì sao Go không ép kiểu ngầm?
> Để tránh mất dữ liệu và hành vi bất ngờ. Hằng untyped bù lại sự tiện lợi: `x * 2` vẫn viết được với mọi kiểu số của `x`.

> [!question]- `new` và `make` khác nhau thế nào?
> `new(T)` cấp một `T` zero và trả `*T`. `make` chỉ dùng cho slice, map, channel, khởi tạo cấu trúc bên trong và trả về `T` (không phải con trỏ). Từ Go 1.26, `new` nhận cả biểu thức: `new(30)` trả `*int` trỏ tới 30.

## Tham khảo

- [Go spec: Types](https://go.dev/ref/spec#Types)
- [Go spec: Constants](https://go.dev/ref/spec#Constants)
- [Blog: Constants](https://go.dev/blog/constants)
- [Package fmt](https://pkg.go.dev/fmt)

**Bài trước:** [Cài đặt và go mod](01-setup-modules.md) · **Bài tiếp:** [Control flow và defer](03-control-flow-defer.md)
