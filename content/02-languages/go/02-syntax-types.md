---
title: "Go: biến, kiểu dữ liệu, zero value, hằng và iota"
status: done
---

# Go: biến, kiểu dữ liệu, zero value, hằng và iota

> [!summary] Tóm tắt
> - Khai báo bằng `var` hoặc `:=` (`:=` chỉ dùng trong hàm). Kiểu được cố định ngay lúc khai báo, và mọi phép gán phải khớp kiểu.
> - Mọi biến đều có **zero value** xác định: `0`, `false`, `""`, `nil`. Không có `undefined`, nhưng `nil` ở map, channel và pointer thì không dùng được như slice.
> - **Không ép kiểu ngầm**: `int` cộng `int64` là lỗi biên dịch. Phải viết `T(v)` tường minh.
> - Hằng **untyped** được tính với độ chính xác cao lúc biên dịch và nhận kiểu theo ngữ cảnh. `iota` sinh dãy số trong khối `const`.

## Mục lục

- [1. Khai báo biến](#1-khai-báo-biến)
- [2. Các kiểu dữ liệu và cách lưu trong bộ nhớ](#2-các-kiểu-dữ-liệu-và-cách-lưu-trong-bộ-nhớ)
- [3. Zero value](#3-zero-value)
- [4. Chuyển kiểu](#4-chuyển-kiểu)
- [5. Toán tử và tràn số](#5-toán-tử-và-tràn-số)
- [6. Hằng số và untyped constant](#6-hằng-số-và-untyped-constant)
- [7. iota](#7-iota)
- [8. Kiểu tự định nghĩa và alias](#8-kiểu-tự-định-nghĩa-và-alias)
- [9. In ra màn hình với fmt](#9-in-ra-màn-hình-với-fmt)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Khai báo biến

Trong Go, một biến là một vùng nhớ có kiểu cố định. Khai báo chỉ là việc đặt tên cho vùng nhớ đó và gán giá trị ban đầu:

```go
package main

import "fmt"

var appName = "shop" // cấp package: chỉ dùng được var, không dùng :=

func main() {
	var a int = 10
	var b = 20 // suy ra int từ vế phải
	c := 30    // short declaration, dùng nhiều nhất trong hàm
	var d int  // không gán: nhận zero value (0)
	var x, y = 1, "hai"
	var (
		host = "localhost"
		port = 8080
	)
	fmt.Println(a, b, c, d)          // 10 20 30 0
	fmt.Println(x, y)                // 1 hai
	fmt.Println(appName, host, port) // shop localhost 8080

	a, b = b, a       // hoán đổi nhờ vế phải được tính xong trước khi gán
	fmt.Println(a, b) // 20 10
}
```

`:=` là sự kết hợp của khai báo và gán, và yêu cầu **ít nhất một biến mới** ở vế trái. Nếu mọi biến đã tồn tại trong cùng scope, `:=` báo lỗi, vì không có gì để khai báo. Ở cấp package không có `:=` vì không có câu lệnh để chạy.

### Shadowing

`:=` trong một block con luôn tạo biến **mới** nếu tên chưa có trong block đó, và biến mới này che biến ngoài. Đây là nguồn bug kinh điển với `err`:

```go
package main

import (
	"fmt"
	"strconv"
)

func main() {
	n := 0
	if true {
		n, err := strconv.Atoi("42") // ❌ n và err đều là biến mới, chỉ sống trong if
		_ = err
		_ = n
	}
	fmt.Println(n) // 0

	if true {
		var err error
		n, err = strconv.Atoi("42") // ✅ dùng = để gán vào n của block ngoài
		_ = err
	}
	fmt.Println(n) // 42
}
```

Trong ví dụ đầu, `n` bên trong là biến mới. Compiler không báo lỗi vì `n` được dùng (`_ = n`), nhưng `n` bên ngoài vẫn là `0`. Lỗi này khó thấy vì code trông như đã gán. Cách an toàn là khai báo biến trước, rồi dùng `=` khi cần ghi vào nó. Analyzer `shadow` của `golang.org/x/tools` bắt kiểu này, nhưng nó không nằm trong bộ kiểm tra mặc định của `go vet`, phải cài riêng.

`_` là **blank identifier**: nhận giá trị rồi bỏ đi, không tạo biến và không chiếm tên.

### Phạm vi và quyền truy cập

Go không có `public` hay `private`. Tên bắt đầu bằng **chữ hoa** được export ra ngoài package, tên bắt đầu bằng chữ thường chỉ dùng được trong package. Đây là kiểm tra lúc biên dịch, và nó áp dụng cho cả field của struct.

Quy ước đặt tên là `MixedCaps` hoặc `mixedCaps`, không dùng `snake_case`. Từ viết tắt giữ cùng kiểu chữ: `userID`, `HTTPServer`, không phải `userId` hay `HttpServer`.

## 2. Các kiểu dữ liệu và cách lưu trong bộ nhớ

Kiểu quyết định hai thứ: kích thước vùng nhớ và cách phép gán hoạt động. Phần này quan trọng hơn bảng liệt kê, vì nó giải thích vì sao một số gán "copy" và một số gán "chia sẻ".

| Nhóm | Kiểu | Kích thước và ghi chú |
|---|---|---|
| Boolean | `bool` | 1 byte. Không có truthy hay falsy: điều kiện phải là `bool` thật |
| Số nguyên có dấu | `int`, `int8`, `int16`, `int32`, `int64` | `int` rộng 64 bit trên máy 64-bit, 32 bit trên máy 32-bit |
| Số nguyên không dấu | `uint`, `uint8`, `uint16`, `uint32`, `uint64`, `uintptr` | `uintptr` chỉ dùng cho code unsafe, không giữ pointer sống |
| Alias | `byte` = `uint8`, `rune` = `int32`, `any` = `interface{}` | Alias là cùng một kiểu, không phải kiểu mới |
| Số thực | `float32`, `float64` | Mặc định là `float64`. Theo IEEE 754 |
| Số phức | `complex64`, `complex128` | Hiếm gặp trong backend |
| Chuỗi | `string` | Header gồm pointer và độ dài. Nội dung là chuỗi byte bất biến, thường là UTF-8 |
| Tổng hợp giá trị | array `[N]T`, `struct` | Gán là **copy toàn bộ** nội dung |
| Header trỏ vùng dữ liệu | slice `[]T`, `map[K]V`, `chan T`, `func` | Giá trị là một header nhỏ chứa pointer. Gán chỉ copy header, dữ liệu bên dưới dùng chung |
| Pointer | `*T` | Một địa chỉ. Gán copy địa chỉ, không copy object được trỏ tới |
| Interface | `interface{...}`, `error`, `any` | Một cặp (kiểu động, giá trị), xem [bài interface](08-interfaces.md) |

> [!note] Mọi thứ đều truyền theo giá trị
> Go luôn **copy giá trị** khi gán và truyền tham số. Với slice hay map, thứ được copy là header chứa pointer, nên hai bản cùng nhìn thấy một dữ liệu. Đây không phải truyền tham chiếu. Nếu gán lại biến slice trong hàm (`s = append(...)`), caller không thấy thay đổi đó, vì caller giữ header cũ. Chi tiết ở [bài slice](05-arrays-slices.md).

## 3. Zero value

Biến khai báo mà không khởi tạo luôn nhận zero value. Điều này áp dụng cho cả phần tử array, field struct, và bộ nhớ do `new` hay `make` cấp. Runtime xoá vùng nhớ về 0 trước khi trả cho chương trình, nên không có giá trị rác từ bộ nhớ cũ.

| Kiểu | Zero value | Dùng ngay được không? |
|---|---|---|
| số | `0` | ✅ |
| `bool` | `false` | ✅ |
| `string` | `""` | ✅ |
| struct | mỗi field là zero value của kiểu field | ✅ |
| array | mỗi phần tử là zero value | ✅ |
| slice | `nil` (header với pointer rỗng, len 0, cap 0) | ✅ `len`, `range`, `append` đều được |
| map | `nil` | ⚠️ đọc được, **ghi thì panic** |
| channel | `nil` | ⚠️ gửi và nhận bị block mãi mãi |
| pointer, func, interface | `nil` | ❌ dereference, gọi, hoặc gọi method sẽ panic |

```go
package main

import (
	"bytes"
	"fmt"
	"sync"
)

func main() {
	var (
		i  int
		s  string
		b  bool
		p  *int
		sl []int
		m  map[string]int
		e  error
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

Ví dụ này cho thấy hai kiểu khác nhau về zero value. Slice nil dùng được vì `len`, `range` và `append` đều chấp nhận header rỗng. Map nil thì `m["x"]` vẫn trả zero value (đọc không đụng vào bảng băm, vì không có bảng), nhưng `m["x"] = 1` cần bảng băm để ghi, nên panic. `sync.Mutex` và `bytes.Buffer` được thiết kế để zero value là trạng thái hợp lệ, nên không cần hàm `New`. Đây là lý do thư viện chuẩn của Go hiếm khi có constructor bắt buộc.

Với struct có field là map, zero value của struct vẫn "hợp lệ" nhưng map field là nil. Gán vào map đó sẽ panic, nên constructor vẫn cần khi struct chứa map.

## 4. Chuyển kiểu

Cú pháp là `T(v)`. Go không có chuyển đổi ngầm giữa hai kiểu khác nhau, kể cả `int` và `int64`, hay `int` và `float64`:

```go
package main

import (
	"fmt"
	"strconv"
)

func main() {
	var i int = 65
	var f float64 = float64(i) / 2
	fmt.Println(f, int(f))       // 32.5 32
	fmt.Println(string(rune(i))) // A
	fmt.Println(strconv.Itoa(i)) // 65

	n, err := strconv.Atoi("12a")
	fmt.Println(n, err) // 0 strconv.Atoi: parsing "12a": invalid syntax

	b, _ := strconv.ParseBool("true")
	x, _ := strconv.ParseFloat("3.5", 64)
	fmt.Println(b, x, strconv.Quote("hi")) // true 3.5 "hi"
}
```

- `int(f)` **cắt phần thập phân** về phía 0 (truncation), không làm tròn. `int(-2.7)` cho `-2`.
- `string(65)` cho ra `"A"` vì nó coi số là code point. Để ra chuỗi `"65"` phải dùng `strconv.Itoa`. `go vet` cảnh báo khi `string(i)` với `i` có kiểu `int`.
- Chuyển `float64` sang kiểu nguyên khi giá trị ngoài phạm vi có kết quả phụ thuộc cài đặt, không được đặc tả đầy đủ trong spec. Kiểm tra phạm vi trước khi chuyển.

Với chuỗi số, `strconv` báo lỗi rõ ràng. Với `Atoi("12a")`, trả về `0` cùng một `error`, và `0` không phân biệt được với giá trị `"0"` nếu bỏ qua `err`.

## 5. Toán tử và tràn số

| Nhóm | Toán tử |
|---|---|
| Số học | `+ - * / %` |
| So sánh | `== != < <= > >=` |
| Logic | `&& \|\| !` (short-circuit: vế sau không chạy nếu kết quả đã rõ) |
| Bit | `& \| ^ &^ << >>` (`&^` là AND NOT) |
| Gán gộp | `+= -= *= /= %= &= \|= ^= <<= >>=` |
| Tăng giảm | `x++`, `x--` là **câu lệnh**, không phải biểu thức |

Không có `?:`, `===`, `??`, `?.`. Thay ternary bằng `if`, hoặc dùng `cmp.Or(a, b)` (từ Go 1.22) để lấy giá trị đầu tiên khác zero.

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
	fmt.Println(u8) // 0: quay vòng, không báo lỗi

	var i32 int32 = math.MaxInt32
	i32++
	fmt.Println(i32) // -2147483648

	fmt.Println(-7/2, -7%2) // -3 -1: chia nguyên cắt về 0, % cùng dấu với số bị chia

	a, b := 0.1, 0.2
	fmt.Println(a+b == 0.3)               // false: float64 không biểu diễn đúng 0.1
	fmt.Println(math.Abs(a+b-0.3) < 1e-9) // true

	zero := 0.0
	fmt.Println(1/zero, -1/zero) // +Inf -Inf: float chia 0 không panic

	fmt.Println(cmp.Or("", "mặc định"))     // mặc định
	fmt.Println(min(3, 1, 2), max(3, 1, 2)) // 1 3
}
```

Có ba điều cần nhớ về số học:

- **Tràn số nguyên không báo lỗi**. Phép cộng và nhân được thực hiện theo bù hai, nên giá trị quay vòng. Điều này đúng lúc chạy, cả khi giá trị là hằng số biên dịch được (nếu hằng không vừa kiểu, compiler báo lỗi).
- **Chia số nguyên cho 0 thì panic** lúc chạy. Chia `float` cho 0 cho ra `Inf` hoặc `NaN`, không panic.
- **Float không biểu diễn đúng số thập phân**. Vì vậy tiền tệ không nên dùng `float`: lưu số nguyên đơn vị nhỏ nhất (đồng, cent) hoặc dùng thư viện decimal. Khi so sánh float phải có sai số, hoặc so sánh số nguyên.

## 6. Hằng số và untyped constant

`const` phải tính được **lúc biên dịch**. Hằng có thể là số, chuỗi, hoặc bool. Không có hằng kiểu slice, map hay struct, vì các giá trị đó luôn cần cấp phát lúc chạy.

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

const Big = 1 << 100 // hợp lệ, vì hằng chưa được gán vào biến nào

func main() {
	var f32 float32 = Pi // untyped nên tự thành float32
	var f64 float64 = Pi
	fmt.Println(f32, f64)                   // 3.14 3.14
	fmt.Println(StatusOK, StatusBadRequest) // 200 400
	fmt.Println(Big >> 98)                  // 4: phép tính xảy ra trên hằng, không tràn

	const timeout = 5
	fmt.Println(timeout * time.Second) // 5s
}
```

Hằng **untyped** là hằng không gắn kiểu cố định. Spec yêu cầu hằng nguyên được biểu diễn chính xác với ít nhất 256 bit, nên phép tính trên hằng không bị tràn. Điều này giải thích vì sao `1 << 100` hợp lệ trong khi `int` không chứa nổi nó: phép tính chỉ được hạ xuống kiểu cụ thể khi gán vào biến, và tại điểm đó giá trị phải vừa kiểu.

| | Untyped `const x = 5` | Typed `const x int = 5` |
|---|---|---|
| Gán cho `float64`, `int8`… | ✅ nếu giá trị biểu diễn được trong kiểu đích | ❌ phải chuyển kiểu |
| Độ chính xác | Tính với độ chính xác cao lúc biên dịch | Theo kiểu đã chọn |
| Giá trị không vừa kiểu | Báo lỗi biên dịch ngay lúc gán | Báo lỗi biên dịch khi biểu thức vượt kiểu |

Ví dụ `timeout * time.Second` chạy được vì `timeout` là untyped nên nhận kiểu `time.Duration` của phía bên kia. Nếu `timeout` là `int` có kiểu, phép nhân sẽ báo lỗi kiểu không khớp.

## 7. iota

`iota` là chỉ số của dòng (ConstSpec) trong khối `const`, bắt đầu từ `0` ở dòng đầu. Trong cùng khối, dòng nào bỏ trống biểu thức sẽ **lặp lại biểu thức của dòng trước**, với `iota` được tăng lên.

```go
package main

import "fmt"

type Color int

const (
	Red Color = iota // 0
	Green            // lặp "Color = iota": 1
	Blue             // 2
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
	_  = iota // bỏ 0 bằng blank identifier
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
	p &^= Write                            // xoá bit Write bằng AND NOT
	fmt.Println(p)                         // 1
}
```

Mẫu `1 << iota` tạo các bit đơn lẻ (1, 2, 4, 8…), để kết hợp nhiều quyền bằng `|` rồi kiểm tra bằng `&`. Trong `KB = 1 << (10 * iota)`, `iota` là 1 ở dòng `KB` (dòng thứ hai của khối, sau `_`), nên `KB = 1 << 10`, `MB` lặp lại biểu thức với `iota = 2`, cho `1 << 20`.

> [!warning] Go không có enum thật
> `type Color int` vẫn nhận `Color(9)`, vì kiểu và tập giá trị hợp lệ không liên kết với nhau trong runtime. Hai hệ quả:
> - Validate ở ranh giới (khi parse input từ HTTP, file, DB) và từ chối giá trị ngoài tập hợp lệ.
> - Đừng dựa vào số `iota` khi lưu xuống DB hay gửi qua API. Chèn một hằng vào giữa khối làm mọi giá trị phía sau đổi số, và dữ liệu cũ bị hiểu sai. Với giá trị cần ổn định, gán số tường minh (`Green Color = 10`).
> - Để `0` làm `Unknown` hoặc `Invalid` giúp phát hiện biến chưa được gán, vì zero value sẽ rơi vào trường hợp đó.
> - Linter `exhaustive` kiểm tra `switch` có bỏ sót case của enum không. `stringer` sinh sẵn `String()` từ khối `const`.

## 8. Kiểu tự định nghĩa và alias

```go
package main

import "fmt"

type UserID int64 // kiểu MỚI: có tập method riêng, không gán lẫn được với int64
type ID = int64   // alias: chỉ là một tên khác cho int64

func find(id UserID) string { return fmt.Sprintf("user %d", id) }

func main() {
	var raw int64 = 7
	var alias ID = raw // OK: alias cùng kiểu với int64
	// find(raw)       // compile error: cannot use raw (variable of type int64) as UserID value
	fmt.Println(find(UserID(alias))) // user 7
	fmt.Println(find(8))             // user 8: hằng untyped nhận kiểu UserID
}
```

`type UserID int64` tạo một kiểu mới với cùng nền tảng bộ nhớ. Kiểu này không inheritance method của `int64` (vì `int64` không có method), và có thể gắn method riêng. Đây là cách làm "branded type" mà TypeScript phải giả lập bằng trick, còn Go có sẵn trong compiler. Alias `type ID = int64` thì không tạo kiểu mới: nó chỉ đổi tên, dùng khi refactor từng bước từ kiểu cũ sang kiểu mới mà không phá các call site.

## 9. In ra màn hình với fmt

| Hàm | Kết quả |
|---|---|
| `Print` / `Println` / `Printf` | Ghi ra stdout |
| `Sprint` / `Sprintln` / `Sprintf` | Trả về `string` |
| `Fprint...` | Ghi vào `io.Writer` bất kỳ (file, HTTP response, buffer) |
| `Errorf` | Tạo `error`, hỗ trợ `%w` để wrap |

| Verb | Ý nghĩa |
|---|---|
| `%v` | Định dạng mặc định của giá trị |
| `%+v` | Struct kèm tên field |
| `%#v` | Biểu diễn theo cú pháp Go, dùng khi debug |
| `%T` | Kiểu của giá trị |
| `%s` `%q` | Chuỗi, chuỗi có nháy kép và escape |
| `%d` `%x` `%b` | Số thập phân, hex, nhị phân |
| `%f` `%.2f` | Số thực, có thể chỉ định số chữ số thập phân |
| `%t` | `bool` |
| `%p` | Địa chỉ pointer |
| `%w` | Bọc `error` để `errors.Is` và `errors.As` đọc được (chỉ trong `Errorf`) |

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

`fmt` nhận giá trị dạng `any` nên dùng reflection để đọc kiểu và field lúc chạy. Vì vậy `%v` không kiểm tra verb với kiểu: `Printf("%d", "x")` in ra `%!d(string=x)` thay vì panic, còn `go vet` báo lỗi lúc build. Đây là lý do nên chạy `go vet` trong CI.

## 10. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `err :=` trong block con rồi tưởng đã gán biến ngoài | Khai báo trước, dùng `=` |
| `string(65)` để đổi số thành chữ số | `strconv.Itoa(65)` |
| So sánh `float` bằng `==` sau phép tính | So sánh với sai số, hoặc dùng số nguyên |
| Ghi vào `var m map[string]int` | `m := map[string]int{}` hoặc `make` |
| Giả định `int` luôn 64 bit | Dùng `int64` khi serialize hoặc lưu trữ, vì code chạy trên máy 32-bit sẽ khác |
| Lưu tiền bằng `float64` | Số nguyên đơn vị nhỏ nhất, hoặc decimal |

## 11. Câu hỏi phỏng vấn

> [!question]- `var x []int` khác `x := []int{}` thế nào?
> Cái đầu là nil slice (`x == nil`, không có backing array). Cái sau là slice rỗng non-nil, trỏ tới một backing array có độ dài 0. Cả hai đều có `len` 0 và `append` được. Khác biệt lộ ra khi marshal JSON: `null` so với `[]`.

> [!question]- Vì sao Go không ép kiểu ngầm?
> Ép kiểu ngầm làm mất dữ liệu không báo lỗi (`int64` sang `int32` cắt bit) và khiến biểu thức có thể đổi kiểu theo ngữ cảnh khó đoán. Hằng untyped bù lại sự tiện lợi: `x * 2` viết được với mọi kiểu số của `x`, vì `2` tự nhận kiểu của `x`.

> [!question]- `new` và `make` khác nhau thế nào?
> `new(T)` cấp một `T` với zero value và trả về `*T`. `make` chỉ dùng cho slice, map và channel. Nó khởi tạo cấu trúc bên trong (backing array, bảng băm, buffer) và trả về chính `T`, không phải pointer. Từ Go 1.26, `new` nhận cả biểu thức, nên `new(30)` cho `*int` trỏ tới `30`. Ví dụ này chưa chạy được trên toolchain 1.25 đang có ở máy kiểm tra.

> [!question]- Tại sao `1 << 100` hợp lệ trong khi `int` không chứa được?
> Vì đó là hằng untyped, được tính lúc biên dịch với độ chính xác đủ lớn. Chỉ khi gán vào biến có kiểu thì giá trị mới phải vừa kiểu, và nếu không vừa compiler báo lỗi.

## Tham khảo

- [Go spec: Types](https://go.dev/ref/spec#Types)
- [Go spec: Constants](https://go.dev/ref/spec#Constants)
- [Blog: Constants](https://go.dev/blog/constants)
- [Package fmt](https://pkg.go.dev/fmt)
- [Go 1.26 Release Notes](https://go.dev/doc/go1.26)

**Bài trước:** [Cài đặt và go mod](01-setup-modules.md) · **Bài tiếp:** [Control flow và defer](03-control-flow-defer.md)
