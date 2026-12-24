---
title: "Go: if, for, switch và defer"
status: done
---

# Go: if, for, switch và defer

> [!summary] Tóm tắt
> - `if` và `switch` có thể có câu lệnh khởi tạo, biến khai báo ở đó chỉ sống trong khối đó.
> - Go chỉ có **một từ khoá lặp**: `for`. Dạng kiểu C, dạng kiểu while, vô hạn và `range` đều là `for`.
> - `switch` **không tự rơi** xuống case sau, nên không cần `break`. Muốn rơi phải viết `fallthrough` tường minh.
> - `defer` đăng ký một lời gọi để chạy khi **hàm** bao quanh kết thúc, theo thứ tự **LIFO**. Đối số và receiver được **tính ngay tại dòng `defer`**, còn closure đọc biến lúc chạy.

## Mục lục

- [1. if](#1-if)
- [2. for](#2-for)
- [3. range](#3-range)
- [4. Biến vòng lặp từ Go 1.22](#4-biến-vòng-lặp-từ-go-122)
- [5. switch](#5-switch)
- [6. break, continue, label, goto](#6-break-continue-label-goto)
- [7. defer](#7-defer)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. if

Điều kiện không cần ngoặc tròn, thân `if` bắt buộc có `{}`, và điều kiện phải có kiểu `bool` thật. Không có chuyển đổi từ số hay chuỗi sang `bool`, nên `if n` với `n int` là lỗi biên dịch, khác với JavaScript hay C.

```go
package main

import "fmt"

func main() {
	age := 20
	if age >= 18 {
		fmt.Println("Adult") // Adult
	} else {
		fmt.Println("Kid")
	}

	// Câu lệnh khởi tạo: x chỉ tồn tại trong chuỗi if/else này
	if x := 10; x > 5 {
		fmt.Println(x) // 10
	} else {
		fmt.Println(x < 0) // x vẫn nhìn thấy được ở đây, nhưng không ngoài if
	}
}
```

Câu lệnh khởi tạo đặt biến đúng chỗ dùng nó, nên không bị rò ra ngoài. Đây là lý do mẫu `if err := f(); err != nil` phổ biến trong Go: `err` không làm ô nhiễm scope của hàm.

Phong cách Go ưu tiên **return sớm** để nhánh thành công nằm sát lề trái, thay vì lồng nhiều `else`:

```go
// ✅ happy path không bị lồng
user, err := repo.Find(id)
if err != nil {
	return fmt.Errorf("find user %d: %w", id, err)
}
if !user.Active {
	return ErrInactive
}
return notify(user)
```

Mỗi điều kiện lỗi thoát sớm, nên người đọc chỉ cần theo dõi một đường thẳng từ trên xuống. Với code lồng `if/else` sâu, mỗi tầng phải giữ trong đầu một điều kiện nữa.

## 2. for

`for` có ba dạng, và trình biên dịch sinh cùng một loại vòng lặp cho cả ba:

```go
package main

import "fmt"

func main() {
	sum := 0
	for i := 0; i < 5; i++ { // dạng kiểu C: khởi tạo; điều kiện; bước
		sum += i
	}
	fmt.Println(sum) // 10

	x := 0
	for x < 10 { // dạng kiểu while: chỉ có điều kiện
		x++
	}
	fmt.Println(x) // 10

	n := 0
	for { // vô hạn, thoát bằng break hoặc return
		n++
		if n == 3 {
			break
		}
	}
	fmt.Println(n) // 3
}
```

Trong dạng kiểu C, `i` được khai báo trong phần khởi tạo nên chỉ tồn tại trong vòng lặp. Điều kiện được kiểm tra trước mỗi lần lặp, và bước (`i++`) chạy sau thân vòng lặp, trước khi kiểm tra điều kiện lại.

## 3. range

`range` duyệt một tập hợp, và giá trị trả về phụ thuộc vào loại object:

| Biểu thức sau `range` | Giá trị 1 | Giá trị 2 |
|---|---|---|
| array, `*array`, slice | chỉ số | **bản copy** phần tử |
| string | vị trí byte của rune | `rune` đã giải mã UTF-8 |
| map | key | value (thứ tự không xác định) |
| channel | giá trị nhận được (duyệt tới khi channel được close) | (không có) |
| số nguyên `n` (từ 1.22) | 0 … n-1 | (không có) |
| hàm iterator (từ 1.23) | do hàm `yield` truyền ra | do hàm `yield` truyền ra |

```go
package main

import "fmt"

func main() {
	nums := []int{10, 20, 30}
	for i, v := range nums {
		v += 1     // chỉ sửa bản copy của phần tử, không ảnh hưởng nums
		nums[i] += 100
		_ = v
	}
	fmt.Println(nums) // [110 120 130]

	for i, r := range "Gò!" {
		fmt.Print(i, ":", string(r), " ")
	}
	fmt.Println() // 0:G 1:ò 3:!

	for i := range 3 {
		fmt.Print(i)
	}
	fmt.Println() // 012

	// Biểu thức range của slice chỉ được tính MỘT lần, trước vòng lặp
	s := []int{1, 2, 3}
	for range s {
		s = append(s, 0)
	}
	fmt.Println(len(s)) // 6
}
```

Ví dụ đầu cho thấy `v` là bản copy: `v += 1` không đổi gì trong `nums`, nhưng `nums[i]` thì đổi. Phần tử được copy khi vòng lặp lấy nó, nên nếu phần tử là struct lớn, mỗi lần lặp copy cả struct đó.

Chuỗi `"Gò!"` cho thấy vì sao index không phải số thứ tự của ký tự: `ò` là 2 byte trong UTF-8, nên ký tự sau nó bắt đầu ở byte 3. `range` giải mã UTF-8 và trả về **vị trí byte**, không phải vị trí rune ([bài map và string](06-maps-strings.md)).

Ví dụ cuối cho thấy `range` đánh giá biểu thức một lần. Slice `s` được thay trong thân vòng, nhưng vòng lặp vẫn chạy đúng 3 lần, vì nó giữ header cũ.

### Sửa phần tử khi lặp

Vì giá trị thứ hai là bản copy, muốn sửa phần tử phải đi qua chỉ số hoặc pointer:

```go
type Item struct{ Price int }

// ❌ it là bản copy của phần tử: không sửa được gì trong items
for _, it := range items {
	it.Price *= 2
}

// ✅ truy cập phần tử qua chỉ số
for i := range items {
	items[i].Price *= 2
}
```

Với struct lớn, `for i := range items` tránh copy, và `items[i]` là addressable nên sửa được field trực tiếp.

## 4. Biến vòng lặp từ Go 1.22

Trước Go 1.22, biến của `for` (như `i` và `v`) được **dùng chung** cho mọi lần lặp. Closure hay goroutine tạo ra trong vòng lặp đều tham chiếu tới cùng một biến, nên khi chạy chúng thường thấy giá trị cuối cùng. Từ Go 1.22, mỗi lần lặp có biến riêng. Quy tắc này được bật theo **module**: chỉ module khai báo `go 1.22` trở lên mới có hành vi mới ([bài setup và go.mod](01-setup-modules.md)).

```go
package main

import "fmt"

func main() {
	var funcs []func() int
	for i := range 3 {
		funcs = append(funcs, func() int { return i })
	}
	fmt.Println(funcs[0](), funcs[1](), funcs[2]()) // 0 1 2 (Go 1.22+)
}
```

Trên toolchain 1.22 trở lên với `go 1.22` trong `go.mod`, đoạn này in `0 1 2`. Hành vi cũ hiện rõ hơn với vòng lặp kiểu C `for i := 0; i < 3; i++`: nếu module khai báo `go 1.21`, các closure đều đọc một biến `i` đã kết thúc ở `3`, nên in `3 3 3`. Đã kiểm chứng trên Go 1.25.4 với `go 1.21` trong `go.mod`.

Code cũ hay có dòng `v := v` để né bug này bằng cách tạo biến mới trong thân vòng. Từ 1.22 dòng đó không còn cần thiết. So sánh với JavaScript: `let` trong `for` cũng cấp biến mới cho mỗi vòng. C# `foreach` đã làm điều này từ C# 5, còn `for` thì không.

## 5. switch

`switch` so sánh biểu thức với từng case, từ trên xuống, và **dừng ở case đầu tiên khớp**. Không có chuyện rơi xuống case dưới như C, nên không cần `break` ở cuối mỗi case.

```go
package main

import "fmt"

func kind(day int) string {
	switch day {
	case 1, 2, 3, 4, 5: // nhiều giá trị trong một case
		return "weekday"
	case 6, 7:
		return "weekend"
	default:
		return "unknown"
	}
}

func grade(score int) string {
	switch { // không có biểu thức: mỗi case là một điều kiện bool
	case score >= 80:
		return "A"
	case score >= 50:
		return "B"
	default:
		return "C"
	}
}

func main() {
	fmt.Println(kind(2), kind(7), kind(9)) // weekday weekend unknown
	fmt.Println(grade(90), grade(60))      // A B

	switch n := 1; n { // câu lệnh khởi tạo giống if
	case 1:
		fmt.Println("một") // một
		fallthrough        // rơi xuống case kế TIẾP, không kiểm tra điều kiện của nó
	case 2:
		fmt.Println("hai") // hai
	case 3:
		fmt.Println("ba")
	}
}
```

Trong `grade`, `switch` không có biểu thức nên nó tương đương chuỗi `if / else if`, nhưng vẫn gọn và thứ tự được đảm bảo từ trên xuống. Trong ví dụ cuối, `fallthrough` đẩy điều khiển sang nhánh `case 2` mà không kiểm tra `2 == n`, nên `hai` được in dù `n` là `1`. Đây là lý do `fallthrough` hiếm dùng: người đọc phải nhớ rằng `case` sau không có điều kiện.

Case không nhất thiết là hằng số, và biểu thức trong `case` được đánh giá theo thứ tự từ trên xuống, dừng khi khớp. Điều này có nghĩa là nếu `case` có lời gọi hàm có tác dụng phụ, chỉ những case đến được mới chạy. **Type switch** (`switch v := x.(type)`) nằm ở [bài interface](08-interfaces.md).

## 6. break, continue, label, goto

`break` thoát khỏi `for`, `switch` hoặc `select` **gần nhất** chứa nó. Nếu `break` nằm trong `switch` bên trong `for`, nó chỉ thoát `switch`, không thoát `for`. Muốn thoát vòng lặp ngoài từ trong `switch` hay `select`, đặt label cho vòng lặp và dùng `break label`:

```go
package main

import "fmt"

func main() {
outer:
	for i := range 5 {
		switch {
		case i == 1:
			continue // tiếp tục vòng for (continue không áp dụng cho switch)
		case i == 3:
			break outer // thoát hẳn for có label outer
		}
		fmt.Println("i =", i)
	}
	fmt.Println("done") // done
}
```

Chương trình in `i = 0`, `i = 2`, rồi `done`. Nếu viết `break` trơn ở case `i == 3`, nó chỉ thoát `switch`, và vòng `for` chạy tiếp tới `i = 4`, in thêm `i = 4`. Đây là bug phổ biến khi dev quen với C hoặc Java. `goto` có trong ngôn ngữ nhưng gần như không cần dùng: vòng lặp có label và `return` đủ cho mọi trường hợp thực tế.

## 7. defer

`defer f(x)` đăng ký một lời gọi vào danh sách của **hàm đang chạy**. Danh sách này được chạy khi hàm kết thúc, bằng một trong ba cách: `return` bình thường, kết thúc thân hàm, hoặc **panic** đang lan truyền qua hàm. Dùng để đóng tài nguyên ngay cạnh chỗ mở, nên khó quên. Về cơ chế, `defer` tương đương `try/finally` của C# hay JavaScript, nhưng gắn với **hàm**, không phải block: một `defer` trong vòng lặp vẫn chờ tới khi cả hàm kết thúc.

```go
f, err := os.Open(path)
if err != nil {
	return err
}
defer f.Close() // đặt SAU khi kiểm tra lỗi, vì khi err != nil thì f có thể là nil

mu.Lock()
defer mu.Unlock() // lock và unlock nằm ngay cạnh nhau
```

Vị trí của `defer` có ý nghĩa. Nếu `defer f.Close()` đặt trước kiểm tra lỗi, khi `Open` thất bại `f` là giá trị không hợp lệ và lời gọi `Close` có thể panic hoặc che lỗi gốc. Đặt `defer` ngay sau khi đã chắc chắn thành công là quy ước.

### Ba quy tắc

**Quy tắc 1: LIFO.** Các lời gọi được đẩy vào một ngăn xếp, nên chạy theo thứ tự ngược với lúc đăng ký. Điều này tự nhiên cho việc đóng tài nguyên: tài nguyên mở sau được đóng trước, và thường nó phụ thuộc vào tài nguyên mở trước.

```go
package main

import "fmt"

func main() {
	defer fmt.Println("A")
	defer fmt.Println("B")
	defer fmt.Println("C")
	fmt.Println("body") // body
}
```

Sau `body`, chương trình in `C`, `B`, `A`.

**Quy tắc 2: đối số và receiver được tính ngay tại dòng `defer`.** Đây là chỗ bất ngờ nhất. Giá trị của đối số được đánh giá và lưu lại lúc đăng ký, nên thay đổi sau đó không ảnh hưởng. Ngược lại, closure không nhận giá trị mà tham chiếu tới biến, nên đọc được giá trị mới nhất lúc chạy.

```go
package main

import "fmt"

type Counter struct{ n int }

func (c Counter) Show()     { fmt.Println("value receiver:", c.n) }
func (c *Counter) ShowPtr() { fmt.Println("pointer receiver:", c.n) }

func main() {
	x := 1
	c := Counter{n: 1}
	defer func() { fmt.Println("closure:", x) }() // closure đọc x lúc chạy: 2
	defer fmt.Println("argument:", x)             // đối số x đã copy lúc defer: 1
	defer c.ShowPtr()                             // receiver là pointer, trỏ tới c: đọc c.n lúc chạy
	defer c.Show()                                // receiver là giá trị, copy c lúc defer: n = 1
	x = 2
	c.n = 2
}
```

Output theo thứ tự LIFO:

```
value receiver: 1
pointer receiver: 2
argument: 1
closure: 2
```

`c.Show()` có receiver là giá trị, nên `c` được copy ngay tại dòng `defer`, lúc `n` còn là `1`. `c.ShowPtr()` có receiver là `*Counter`, nên thứ được lưu là địa chỉ của `c`, và khi chạy nó đọc `c.n` mới nhất là `2`. Nếu receiver là giá trị và struct chứa thứ không được copy như `sync.Mutex`, bản copy đó bị khoá rồi mở khoá trên một vùng nhớ khác, nên `go vet` báo lỗi.

**Quy tắc 3: deferred closure đọc và sửa được named result.** Khi hàm có named result, `return expr` gán `expr` vào biến kết quả, rồi các deferred call chạy, và cuối cùng hàm trả về giá trị của biến kết quả. Vì deferred call thấy được biến này, nó có thể sửa kết quả trước khi caller nhận.

```go
package main

import (
	"errors"
	"fmt"
)

func double() (result int) {
	defer func() { result *= 2 }()
	return 5 // gán result = 5, chạy defer (result = 10), rồi mới trả về
}

type file struct{}

func (file) Close() error { return errors.New("flush thất bại") }

// Không nuốt lỗi của Close khi ghi file
func save() (err error) {
	f := file{}
	defer func() {
		err = errors.Join(err, f.Close())
	}()
	return nil // err = nil, nhưng defer gộp lỗi của Close vào
}

func main() {
	fmt.Println(double()) // 10
	fmt.Println(save())   // flush thất bại
}
```

Nếu `double` không có named result và viết `return 5` như thường, defer không có biến nào để sửa và kết quả chỉ là 5. Với `save`, lỗi từ `Close` là một trong những lỗi dễ bị bỏ sót nhất khi ghi file: `Close` có thể báo lỗi flush dữ liệu, nhưng nếu viết `defer f.Close()` thì lỗi đó bị mất. Quy tắc này cho phép gộp nó vào `err` được trả về.

```mermaid
sequenceDiagram
    participant F as Hàm
    participant R as Biến kết quả
    participant D as Deferred calls
    F->>R: return expr: tính expr, gán vào kết quả
    F->>D: chạy lần lượt theo LIFO
    D->>R: có thể đọc hoặc sửa (named result)
    F-->>F: trả giá trị của biến kết quả cho caller
```

### defer trong vòng lặp

Một `defer` trong vòng lặp không chạy sau mỗi lần lặp. Nó đăng ký thêm một lời gọi, và tất cả chỉ chạy khi cả hàm kết thúc:

```go
// ❌ mọi file chỉ đóng khi cả hàm kết thúc; với nhiều file, file descriptor cạn kiệt
for _, p := range paths {
	f, err := os.Open(p)
	if err != nil {
		return err
	}
	defer f.Close()
	process(f)
}

// ✅ tách mỗi lần lặp thành một hàm: defer chạy sau mỗi file
for _, p := range paths {
	if err := processOne(p); err != nil {
		return err
	}
}
```

Trong `processOne`, `defer f.Close()` chạy khi `processOne` trả về, nên file đóng đúng lúc. Với `paths` dài hàng nghìn phần tử, bản đầu giữ hàng nghìn file mở cùng lúc, và có thể chạm giới hạn file descriptor của hệ điều hành.

> [!warning] defer KHÔNG chạy khi
> - Gọi `os.Exit`, hoặc `log.Fatal` (bên trong nó gọi `os.Exit`). Process thoát ngay, không có gì được chạy.
> - Process bị kill, máy mất điện, hoặc gặp lỗi fatal của runtime (ghi map đồng thời, deadlock toàn chương trình).
> - Một goroutine khác panic mà không recover: toàn bộ process chết, nên defer của các goroutine còn lại không chạy.
>
> Vì vậy `main` thường được viết như `func main() { if err := run(); err != nil { log.Fatal(err) } }`. Mọi defer nằm trong `run`, và `run` trả về trước khi `log.Fatal` gọi `os.Exit`.

Chi phí của `defer` rất nhỏ từ Go 1.14 nhờ kỹ thuật **open-coded defer**: với defer không nằm trong vòng lặp, compiler sinh code gọi trực tiếp ở các điểm thoát của hàm thay vì xây danh sách lúc chạy. Không cần tránh `defer` vì lý do hiệu năng trong code thông thường. Nếu đo thấy cần, benchmark trên code thật.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Sửa `v` trong `for _, v := range` và kỳ vọng slice đổi | Sửa qua chỉ số `s[i]` |
| `break` trong `switch` bên trong `for` để thoát vòng lặp | `break label` |
| `defer f.Close()` trước khi kiểm tra `err` | Kiểm tra `err` trước, rồi mới `defer` |
| `defer` trong vòng lặp dài | Tách thân vòng lặp thành hàm |
| `defer log.Println(time.Since(start))` | `defer func() { log.Println(time.Since(start)) }()`: đối số `time.Since(start)` được tính ngay tại dòng `defer`, nên bản đầu luôn in khoảng thời gian gần bằng 0 |
| Viết `if n { ... }` với `n` kiểu `int` | Viết điều kiện so sánh tường minh: `if n != 0 { ... }` |

## 9. Câu hỏi phỏng vấn

> [!question]- Đoạn `for i := 0; i < 3; i++ { defer fmt.Print(i) }` in gì?
> `210`. Đối số `i` được tính ngay tại mỗi `defer`, nên các lời gọi mang giá trị `0`, `1`, `2`. Chạy theo LIFO nên ra `2`, `1`, `0`.

> [!question]- Thay bằng `defer func() { fmt.Print(i) }()` thì sao?
> Từ Go 1.22 vẫn là `210`, vì mỗi lần lặp có biến `i` riêng và closure giữ đúng biến của lần lặp đó. Module khai báo `go 1.21` trở về trước sẽ in `333`, vì closure cùng đọc một biến `i` đã kết thúc ở `3`.

> [!question]- `return` hay `defer` chạy trước?
> Biểu thức trong `return` được tính và gán vào biến kết quả trước, rồi các deferred call chạy, rồi hàm mới thực sự trả về. Vì vậy defer có thể sửa kết quả khi là named result, nhưng không sửa được khi là kết quả không có tên.

> [!question]- Khác gì `using` hay `try-finally` của C#?
> `defer` gắn với phạm vi hàm, không phải block. Nó đăng ký động lúc chạy, nên đăng ký bao nhiêu lần thì chạy bấy nhiêu lần, và đây là nơi duy nhất `recover` có tác dụng.

## Tham khảo

- [Go spec: Defer statements](https://go.dev/ref/spec#Defer_statements)
- [Blog: Defer, Panic, and Recover](https://go.dev/blog/defer-panic-and-recover)
- [Blog: Fixing For Loops in Go 1.22](https://go.dev/blog/loopvar-preview)

**Bài trước:** [Biến và kiểu dữ liệu](02-syntax-types.md) · **Bài tiếp:** [Hàm và closure](04-functions-closures.md)
