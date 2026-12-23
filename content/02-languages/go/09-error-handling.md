---
title: "Go: xử lý lỗi, wrap, errors.Is/As, panic và recover"
status: done
---

# Go: xử lý lỗi, wrap, errors.Is/As, panic và recover

> [!summary] Tóm tắt 30 giây
> - Lỗi là **giá trị** kiểu `error`, trả về cuối cùng và phải được kiểm tra.
> - Thêm ngữ cảnh bằng `fmt.Errorf("...: %w", err)`; kiểm tra bằng `errors.Is` (so giá trị) và `errors.As` (lấy theo kiểu).
> - Mỗi lỗi chỉ **xử lý một lần**: hoặc trả lên, hoặc log, không cả hai.
> - `panic` dành cho lỗi lập trình / trạng thái không thể tiếp tục. `recover` chỉ có tác dụng trong deferred function, cùng goroutine.

## Mục lục

- [1. Kiểu error](#1-kiểu-error)
- [2. Wrap lỗi](#2-wrap-lỗi)
- [3. Sentinel error và errors.Is](#3-sentinel-error-và-errorsis)
- [4. Custom error type và errors.As](#4-custom-error-type-và-errorsas)
- [5. Gộp nhiều lỗi](#5-gộp-nhiều-lỗi)
- [6. Chiến lược xử lý theo tầng](#6-chiến-lược-xử-lý-theo-tầng)
- [7. panic](#7-panic)
- [8. recover](#8-recover)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Kiểu error

```go
type error interface {
	Error() string
}
```

```go
package main

import (
	"errors"
	"fmt"
	"log"
)

func divide(a, b int) (int, error) {
	if b == 0 {
		return 0, errors.New("divide by zero")
	}
	return a / b, nil
}

func main() {
	res, err := divide(10, 2)
	if err != nil {
		log.Fatal(err) // chỉ dùng ở main: gọi os.Exit, bỏ qua defer
	}
	fmt.Println(res) // 5

	_, err = divide(1, 0)
	fmt.Println(err) // divide by zero
}
```

Khi `err != nil`, coi các giá trị còn lại là không dùng được, trừ khi tài liệu nói khác (`io.Reader` có thể trả `n > 0` kèm lỗi).

So với exception: đường lỗi hiện rõ trong code, không có luồng điều khiển ẩn, đổi lại dài dòng. Không có stack trace mặc định, nên **thông điệp wrap** đóng vai trò đường dẫn.

## 2. Wrap lỗi

```go
package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
)

func readConfig(path string) error {
	_, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("read config: %w", err)
	}
	return nil
}

func start() error {
	if err := readConfig("không-tồn-tại.yaml"); err != nil {
		return fmt.Errorf("start server: %w", err)
	}
	return nil
}

func main() {
	err := start()
	fmt.Println(errors.Is(err, fs.ErrNotExist)) // true

	var pe *fs.PathError
	if errors.As(err, &pe) {
		fmt.Println(pe.Op, pe.Path) // open không-tồn-tại.yaml
	}

	lost := fmt.Errorf("start: %v", err)        // %v: chỉ giữ chuỗi
	fmt.Println(errors.Is(lost, fs.ErrNotExist)) // false
	fmt.Println(errors.Unwrap(lost))             // <nil>
}
```

Thông điệp đọc như chuỗi: `start server: read config: open x: no such file...` (phần sau cùng tuỳ hệ điều hành). Quy ước: **chữ thường, không dấu chấm cuối**, không thêm "failed to" lặp lại ở mọi tầng.

> [!note] `%w` là một cam kết API
> Wrap bằng `%w` cho phép caller dựa vào lỗi bên trong. Nếu không muốn lộ chi tiết cài đặt (ví dụ `sql.ErrNoRows`), dùng `%v` hoặc đổi sang lỗi của domain.

## 3. Sentinel error và errors.Is

```go
package main

import (
	"errors"
	"fmt"
)

var ErrNotFound = errors.New("not found")

func find(id int) error {
	if id != 1 {
		return fmt.Errorf("user %d: %w", id, ErrNotFound)
	}
	return nil
}

func main() {
	err := find(2)
	fmt.Println(err)                         // user 2: not found
	fmt.Println(err == ErrNotFound)          // false
	fmt.Println(errors.Is(err, ErrNotFound)) // true

	a, b := errors.New("x"), errors.New("x")
	fmt.Println(a == b) // false
}
```

`errors.Is` duyệt cả cây wrap, so bằng `==` hoặc gọi method `Is(target) bool` nếu lỗi có định nghĩa.

## 4. Custom error type và errors.As

Dùng khi lỗi cần mang dữ liệu.

```go
package main

import (
	"errors"
	"fmt"
)

type ValidationError struct {
	Field string
	Err   error
}

func (e *ValidationError) Error() string {
	return fmt.Sprintf("field %s: %v", e.Field, e.Err)
}

func (e *ValidationError) Unwrap() error { return e.Err }

var ErrRequired = errors.New("required")

func validate(name string) error {
	if name == "" {
		return &ValidationError{Field: "name", Err: ErrRequired}
	}
	return nil
}

func main() {
	err := fmt.Errorf("create user: %w", validate(""))
	fmt.Println(err) // create user: field name: required

	var ve *ValidationError
	if errors.As(err, &ve) {
		fmt.Println(ve.Field) // name
	}
	fmt.Println(errors.Is(err, ErrRequired)) // true

	_, direct := err.(*ValidationError)
	fmt.Println(direct) // false
}
```

`errors.As(err, target)` yêu cầu `target` là con trỏ khác nil tới một kiểu implement `error` (hoặc interface), nếu sai sẽ panic.

Go **1.26** thêm `errors.AsType`, bản generic không cần khai báo biến trước và nhanh hơn:

```go
if ve, ok := errors.AsType[*ValidationError](err); ok {
	fmt.Println(ve.Field)
}
```

| Cần | Dùng |
|---|---|
| Biết "có phải lỗi X không" | sentinel + `errors.Is` |
| Lấy dữ liệu trong lỗi | custom type + `errors.As` / `AsType` |
| Chỉ báo cho người đọc log | `fmt.Errorf` |

## 5. Gộp nhiều lỗi

```go
package main

import (
	"errors"
	"fmt"
)

var (
	ErrName = errors.New("tên rỗng")
	ErrAge  = errors.New("tuổi âm")
)

func main() {
	err := errors.Join(ErrName, nil, ErrAge)
	fmt.Println(errors.Is(err, ErrName), errors.Is(err, ErrAge)) // true true
	fmt.Println(errors.Join(nil, nil) == nil)                    // true

	both := fmt.Errorf("a=%w b=%w", ErrName, ErrAge) // nhiều %w (1.20+)
	fmt.Println(both)                                // a=tên rỗng b=tuổi âm
}
```

`errors.Join` in mỗi lỗi một dòng. `errors.Unwrap` trả `nil` với lỗi gộp (vì nó có `Unwrap() []error`).

## 6. Chiến lược xử lý theo tầng

```mermaid
flowchart LR
    R["Repository<br/>sql.ErrNoRows → ErrNotFound"] --> S["Service<br/>thêm ngữ cảnh %w"]
    S --> H["Handler<br/>log MỘT lần,<br/>map sang HTTP status"]
```

```go
func (r *Repo) FindByID(ctx context.Context, id int) (User, error) {
	var u User
	err := r.db.QueryRowContext(ctx, q, id).Scan(&u.ID, &u.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("query user %d: %w", id, err)
	}
	return u, nil
}

func writeError(w http.ResponseWriter, err error) {
	var ve *ValidationError
	switch {
	case errors.As(err, &ve):
		http.Error(w, ve.Error(), http.StatusBadRequest)
	case errors.Is(err, ErrNotFound):
		http.Error(w, "not found", http.StatusNotFound)
	case errors.Is(err, context.Canceled):
		return // client đã bỏ
	default:
		slog.Error("request failed", "err", err)
		http.Error(w, "internal error", http.StatusInternalServerError) // không lộ chi tiết
	}
}
```

Giảm lặp `if err != nil` khi ghi nhiều lần: gói lỗi vào trạng thái (cách `bufio.Writer` và `bufio.Scanner` làm).

```go
package main

import (
	"errors"
	"fmt"
)

type writer struct {
	out []string
	err error
}

func (w *writer) write(s string) {
	if w.err != nil {
		return
	}
	if s == "" {
		w.err = errors.New("chuỗi rỗng")
		return
	}
	w.out = append(w.out, s)
}

func main() {
	w := &writer{}
	w.write("a")
	w.write("")
	w.write("b")
	fmt.Println(w.out, w.err) // [a] chuỗi rỗng
}
```

## 7. panic

`panic(v)` dừng luồng bình thường: chạy các deferred call của hàm hiện tại, rồi của hàm gọi, lan lên đến đỉnh goroutine. Nếu không ai recover, **cả process** thoát và in stack trace.

Runtime tự panic khi: truy cập ngoài phạm vi, dereference nil, ghi nil map, ép kiểu không có `ok`, chia nguyên cho 0, đóng channel hai lần.

Nên `panic` khi:

- Lỗi lập trình, bất biến bị vi phạm ("không thể xảy ra").
- Khởi động thất bại không thể tiếp tục: `regexp.MustCompile`, `template.Must` (quy ước tiền tố `Must`).

Không panic cho lỗi bình thường: input sai, không tìm thấy, mạng lỗi.

## 8. recover

`recover()` trả giá trị panic và dừng việc lan truyền, **chỉ khi gọi trực tiếp trong deferred function** của goroutine đang panic.

```go
package main

import "fmt"

// Biến panic thành error tại ranh giới
func safe(f func()) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("recovered: %v", r)
		}
	}()
	f()
	return nil
}

func index(s []int, i int) int { return s[i] }

func main() {
	fmt.Println(safe(func() { panic("boom") }))     // recovered: boom
	fmt.Println(safe(func() { index([]int{1}, 5) })) // recovered: runtime error: index out of range [5] with length 1
	fmt.Println(safe(func() {}))                     // <nil>
	fmt.Println(recover())                           // <nil>
}
```

Sau recover, hàm đang panic **không chạy tiếp** dòng sau chỗ lỗi; nó return (với named result do defer đặt).

> [!warning] recover không xuyên goroutine
> ```go
> defer func() { recover() }()
> go func() { panic("x") }() // vẫn làm chết cả chương trình
> ```
> Mỗi goroutine tự mở phải tự recover nếu muốn sống sót. `net/http` recover panic trong handler hộ bạn, nhưng goroutine handler tự tạo thì không.

```go
func recoverMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				slog.Error("panic", "value", v, "stack", string(debug.Stack()))
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}
```

Lỗi `fatal error` của runtime (ghi map đồng thời, deadlock toàn bộ, hết bộ nhớ, tràn stack) **không** recover được. Từ 1.21, `panic(nil)` được đổi thành `*runtime.PanicNilError` nên `recover() != nil` vẫn đúng.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `_ = doSomething()` hoặc `v, _ :=` | Kiểm tra, hoặc ghi rõ lý do bỏ qua |
| `log.Println(err); return err` ở mọi tầng | Trả lên kèm ngữ cảnh, log ở ranh giới |
| `if err.Error() == "not found"` | `errors.Is` |
| `err == ErrX` / `err.(*T)` | `errors.Is` / `errors.As` (chịu được wrap) |
| `%v` khi caller cần kiểm tra | `%w` |
| Trả `*MyError` nil qua `error` | `return nil` |
| Dùng panic/recover như try/catch | Trả `error` |
| `log.Fatal` trong thư viện | Trả `error` |

## 10. Câu hỏi phỏng vấn

> [!question]- `errors.Is` và `errors.As` khác nhau?
> `Is` hỏi "trong chuỗi có lỗi **này** không" (giá trị). `As` hỏi "có lỗi **kiểu này** không" và gán nó ra để đọc dữ liệu.

> [!question]- Vì sao Go không dùng exception?
> Để đường lỗi tường minh, buộc nghĩ về lỗi tại chỗ gọi, tránh luồng điều khiển ẩn. Đánh đổi là code lặp.

> [!question]- Khi nào recover hợp lý?
> Ở ranh giới (middleware HTTP, vòng lặp worker) để một request lỗi không giết cả service; hoặc thư viện đổi panic nội bộ thành error trước khi trả ra ngoài.

> [!question]- Lỗi nào không recover được?
> Fatal error của runtime, và panic ở goroutine khác.

## Tham khảo

- [Package errors](https://pkg.go.dev/errors)
- [Blog: Working with Errors in Go 1.13](https://go.dev/blog/go1.13-errors)
- [Blog: Errors are values](https://go.dev/blog/errors-are-values)
- [Effective Go: Recover](https://go.dev/doc/effective_go#recover)

**Bài trước:** [Interface](08-interfaces.md) · **Bài tiếp:** [Generics và iterator](10-generics-iterators.md)
