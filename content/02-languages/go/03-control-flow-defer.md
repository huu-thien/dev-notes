---
title: "Go: if, for, switch và defer"
status: done
---

# Go: if, for, switch và defer

> [!summary] Tóm tắt 30 giây
> - `if` và `switch` có thể có câu lệnh khởi tạo, biến chỉ sống trong khối đó.
> - Go chỉ có **một từ khoá lặp**: `for` (kiểu C, kiểu while, vô hạn, `range`).
> - `switch` **không tự rơi** xuống case sau, không cần `break`.
> - `defer` hoãn một lời gọi tới khi **hàm** kết thúc, chạy theo thứ tự **LIFO**; tham số được tính **ngay lúc defer**.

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

Không có ngoặc quanh điều kiện, bắt buộc có `{}`, điều kiện phải là `bool`.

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

	// Câu lệnh khởi tạo: x chỉ sống trong chuỗi if/else
	if x := 10; x > 5 {
		fmt.Println(x) // 10
	}
}
```

Phong cách Go: **return sớm**, giữ nhánh thành công sát lề trái.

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

## 2. for

```go
package main

import "fmt"

func main() {
	sum := 0
	for i := 0; i < 5; i++ { // kiểu C
		sum += i
	}
	fmt.Println(sum) // 10

	x := 0
	for x < 10 { // kiểu while
		x++
	}
	fmt.Println(x) // 10

	n := 0
	for { // vô hạn
		n++
		if n == 3 {
			break
		}
	}
	fmt.Println(n) // 3
}
```

## 3. range

| Biểu thức sau `range` | Giá trị 1 | Giá trị 2 |
|---|---|---|
| array, `*array`, slice | chỉ số | **bản copy** phần tử |
| string | vị trí byte | `rune` (đã giải mã UTF-8) |
| map | key | value (thứ tự ngẫu nhiên) |
| channel | giá trị nhận được, tới khi close | |
| số nguyên `n` (1.22+) | 0 … n-1 | |
| hàm iterator (1.23+) | do hàm `yield` | |

```go
package main

import "fmt"

func main() {
	nums := []int{10, 20, 30}
	for i, v := range nums {
		v += 1 // chỉ sửa bản copy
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

	// Biểu thức range của slice chỉ tính MỘT lần trước vòng lặp
	s := []int{1, 2, 3}
	for range s {
		s = append(s, 0)
	}
	fmt.Println(len(s)) // 6
}
```

### Sửa phần tử khi lặp

```go
type Item struct{ Price int }

// ❌ it là bản copy
for _, it := range items {
	it.Price *= 2
}

// ✅ truy cập qua chỉ số
for i := range items {
	items[i].Price *= 2
}
```

## 4. Biến vòng lặp từ Go 1.22

Trước Go 1.22, biến `i`, `v` được **dùng chung** cho mọi vòng lặp, nên closure hay goroutine thường thấy giá trị cuối cùng. Từ module khai báo `go 1.22` trở lên, **mỗi vòng lặp có biến riêng**.

```go
package main

import "fmt"

func main() {
	var funcs []func() int
	for i := range 3 {
		funcs = append(funcs, func() int { return i })
	}
	fmt.Println(funcs[0](), funcs[1](), funcs[2]()) // 0 1 2
}
```

Code cũ hay có dòng `v := v` để né bug này; từ 1.22 không cần nữa. So sánh: giống `let` trong `for` của JavaScript; trong C#, `foreach` đã cấp biến mới từ C# 5 nhưng `for` thì không.

## 5. switch

```go
package main

import "fmt"

func kind(day int) string {
	switch day {
	case 1, 2, 3, 4, 5: // nhiều giá trị
		return "weekday"
	case 6, 7:
		return "weekend"
	default:
		return "unknown"
	}
}

func grade(score int) string {
	switch { // không biểu thức: thay cho chuỗi if/else if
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

	switch n := 1; n {
	case 1:
		fmt.Println("một") // một
		fallthrough        // rơi xuống case kế, KHÔNG kiểm tra điều kiện
	case 2:
		fmt.Println("hai") // hai
	case 3:
		fmt.Println("ba")
	}
}
```

Case được xét từ trên xuống, dừng ở case đầu tiên khớp. Case không nhất thiết là hằng số. **Type switch** (`switch v := x.(type)`) nằm ở [bài interface](08-interfaces.md).

## 6. break, continue, label, goto

`break` chỉ thoát khỏi `for`, `switch` hoặc `select` **trong cùng**. Muốn thoát vòng lặp từ trong `switch`/`select`, dùng label.

```go
package main

import "fmt"

func main() {
outer:
	for i := range 5 {
		switch {
		case i == 1:
			continue // tiếp vòng for
		case i == 3:
			break outer // thoát for; `break` trơn chỉ thoát switch
		}
		fmt.Println("i =", i)
	}
	fmt.Println("done") // done
}
```

Output của chương trình là `i = 0`, `i = 2`, rồi `done`. `goto` tồn tại nhưng hiếm khi cần.

## 7. defer

`defer f(x)` đăng ký một lời gọi, được chạy khi hàm bao quanh kết thúc: `return` bình thường, chạy hết thân hàm, hoặc **panic**. Dùng để đóng tài nguyên ngay cạnh chỗ mở, tương đương `try/finally` hay `using` của C# nhưng gắn với **hàm**, không phải block.

```go
f, err := os.Open(path)
if err != nil {
	return err
}
defer f.Close() // đặt SAU khi kiểm tra lỗi

mu.Lock()
defer mu.Unlock()
```

### Ba quy tắc

**Quy tắc 1: LIFO.**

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

**Quy tắc 2: tham số (và receiver) được tính ngay tại dòng `defer`.** Closure thì đọc biến lúc chạy.

```go
package main

import "fmt"

type Counter struct{ n int }

func (c Counter) Show()     { fmt.Println("value receiver:", c.n) }
func (c *Counter) ShowPtr() { fmt.Println("pointer receiver:", c.n) }

func main() {
	x := 1
	c := Counter{n: 1}
	defer func() { fmt.Println("closure:", x) }() // closure: 2
	defer fmt.Println("argument:", x)             // argument: 1
	defer c.ShowPtr()                             // pointer receiver: 2
	defer c.Show()                                // value receiver: 1
	x = 2
	c.n = 2
}
```

Output theo thứ tự LIFO: `value receiver: 1`, `pointer receiver: 2`, `argument: 1`, `closure: 2`.

**Quy tắc 3: deferred closure đọc và sửa được named return value.**

```go
package main

import (
	"errors"
	"fmt"
)

func double() (result int) {
	defer func() { result *= 2 }()
	return 5 // gán result = 5, rồi chạy defer, rồi mới trả về
}

type file struct{}

func (file) Close() error { return errors.New("flush thất bại") }

// Không nuốt lỗi của Close khi ghi file
func save() (err error) {
	f := file{}
	defer func() {
		err = errors.Join(err, f.Close())
	}()
	return nil
}

func main() {
	fmt.Println(double()) // 10
	fmt.Println(save())   // flush thất bại
}
```

```mermaid
sequenceDiagram
    participant F as Hàm
    participant R as Biến kết quả
    participant D as Deferred calls
    F->>R: return expr: tính expr, gán vào kết quả
    F->>D: chạy lần lượt theo LIFO
    D->>R: có thể đọc hoặc sửa (named result)
    F-->>F: trả kết quả cho caller
```

### defer trong vòng lặp

```go
// ❌ file chỉ đóng khi cả hàm kết thúc: hết file descriptor nếu lặp nhiều
for _, p := range paths {
	f, err := os.Open(p)
	if err != nil {
		return err
	}
	defer f.Close()
	process(f)
}

// ✅ tách thành hàm, defer chạy sau mỗi file
for _, p := range paths {
	if err := processOne(p); err != nil {
		return err
	}
}
```

> [!warning] defer KHÔNG chạy khi
> - Gọi `os.Exit` hoặc `log.Fatal` (bên trong gọi `os.Exit`).
> - Process bị kill, hoặc lỗi fatal của runtime (ví dụ ghi map đồng thời, deadlock toàn chương trình).
> - Goroutine khác `panic` mà không recover: cả process chết, defer của các goroutine còn lại không chạy.
>
> Vì vậy `main` thường viết `func main() { if err := run(); err != nil { log.Fatal(err) } }`, mọi defer nằm trong `run`.

Chi phí của `defer` rất nhỏ từ Go 1.14 (open-coded defers), không cần tránh vì hiệu năng trong code thông thường.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Sửa `v` trong `for _, v := range` | Sửa `s[i]` |
| `break` trong `switch` để thoát `for` | `break label` |
| `defer f.Close()` trước khi check `err` | Check `err` trước |
| `defer` trong vòng lặp dài | Tách hàm |
| `defer log.Println(time.Since(start))` | `defer func() { log.Println(time.Since(start)) }()` (nếu không, `time.Since` tính ngay) |

## 9. Câu hỏi phỏng vấn

> [!question]- Đoạn `for i := 0; i < 3; i++ { defer fmt.Print(i) }` in gì?
> `210`. Tham số `i` được tính tại mỗi lần `defer`, chạy theo LIFO.

> [!question]- Thay bằng `defer func() { fmt.Print(i) }()` thì sao?
> Từ Go 1.22 vẫn là `210` vì mỗi vòng có `i` riêng. Trước 1.22 in `333`.

> [!question]- `return` hay `defer` chạy trước?
> Giá trị trả về được tính và gán vào biến kết quả trước, rồi deferred call chạy, rồi hàm mới thực sự trả về.

> [!question]- Khác gì `using` / `try-finally`?
> `defer` gắn với phạm vi hàm, đăng ký động lúc chạy (đăng ký bao nhiêu lần thì chạy bấy nhiêu), và là nơi duy nhất `recover` hoạt động.

## Tham khảo

- [Go spec: Defer statements](https://go.dev/ref/spec#Defer_statements)
- [Blog: Defer, Panic, and Recover](https://go.dev/blog/defer-panic-and-recover)
- [Blog: Fixing For Loops in Go 1.22](https://go.dev/blog/loopvar-preview)

**Bài trước:** [Biến và kiểu dữ liệu](02-syntax-types.md) · **Bài tiếp:** [Hàm và closure](04-functions-closures.md)
