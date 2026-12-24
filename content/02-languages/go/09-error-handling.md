---
title: "Go: xử lý lỗi, wrap, errors.Is/As, panic và recover"
status: done
---

# Go: xử lý lỗi, wrap, errors.Is/As, panic và recover

> [!summary] Tóm tắt
> - Lỗi là **giá trị** kiểu `error`, là một interface có một method `Error() string`. Hàm trả lỗi ở vị trí cuối, và caller phải kiểm tra.
> - Thêm ngữ cảnh bằng `fmt.Errorf("...: %w", err)`. Kiểm tra bằng `errors.Is` (so sánh giá trị trong chuỗi wrap) và `errors.As` (tìm lỗi theo kiểu).
> - Mỗi lỗi chỉ **xử lý một lần**: hoặc trả lên với ngữ cảnh, hoặc log ở ranh giới, không làm cả hai.
> - `panic` dành cho lỗi lập trình và trạng thái không thể tiếp tục. `recover` chỉ có tác dụng trong deferred function, và chỉ cho goroutine đang panic.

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

Đây là toàn bộ định nghĩa. Bất kỳ kiểu nào có method `Error() string` đều là lỗi. Điều này có hai hệ quả. Lỗi là giá trị bình thường: có thể lưu trong biến, trả về, gán vào field, so sánh (với điều kiện so sánh được). Và đường lỗi nằm ngay trong code, không có luồng nhảy ẩn.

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
		log.Fatal(err) // chỉ dùng ở main: log.Fatal gọi os.Exit nên bỏ qua mọi defer
	}
	fmt.Println(res) // 5

	_, err = divide(1, 0)
	fmt.Println(err) // divide by zero
}
```

Quy ước của Go là khi `err != nil`, các giá trị còn lại không đáng tin, trừ khi tài liệu nói khác. Có ngoại lệ: `io.Reader` có thể trả về `n > 0` kèm lỗi, nên luôn xử lý byte đã đọc trước khi kiểm tra lỗi, như tài liệu của `io.Reader` quy định.

So với exception: đường lỗi hiện rõ ngay tại chỗ gọi. Người đọc thấy mọi điểm có thể thất bại, và không có lỗi nào "bay" lên tầng trên mà không ai biết. Đổi lại là code dài hơn. Khác với exception, lỗi kiểu `error` **không có stack trace** mặc định. Vì vậy thông điệp wrap, mỗi tầng thêm một đoạn ngữ cảnh, đóng vai trò là đường dẫn lỗi.

## 2. Wrap lỗi

Wrap là tạo lỗi mới chứa lỗi cũ bên trong, và thêm ngữ cảnh ở tầng hiện tại. Lỗi gốc vẫn còn đó để code phía trên kiểm tra bằng `errors.Is` hoặc `errors.As`.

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
		return fmt.Errorf("read config: %w", err) // %w: giữ lỗi gốc bên trong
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
	fmt.Println(errors.Is(err, fs.ErrNotExist)) // true: lỗi gốc vẫn nằm trong chuỗi wrap

	var pe *fs.PathError
	if errors.As(err, &pe) {
		fmt.Println(pe.Op, pe.Path) // open không-tồn-tại.yaml
	}

	lost := fmt.Errorf("start: %v", err)         // %v chỉ lấy chuỗi, không giữ lỗi
	fmt.Println(errors.Is(lost, fs.ErrNotExist)) // false: chuỗi wrap đã bị cắt
	fmt.Println(errors.Unwrap(lost) == nil)      // true
}
```

`%w` tạo một liên kết: lỗi mới có method `Unwrap() error` trả về lỗi gốc. `errors.Is` và `errors.As` đi theo chuỗi `Unwrap` này để tìm. Ví dụ `lost` dùng `%v`, nên không có `Unwrap`, và `errors.Is` không tìm thấy `fs.ErrNotExist` dù thông điệp vẫn chứa cùng nội dung.

Thông điệp đọc như một chuỗi: `start server: read config: open không-tồn-tại.yaml: no such file or directory` (phần cuối tuỳ hệ điều hành). Quy ước là chữ thường, không dấu chấm cuối, và không lặp "failed to" ở mọi tầng. Khi đọc log, mỗi tầng đóng góp một đoạn, nên chuỗi đọc được từ ngoài vào trong.

> [!note] `%w` là một cam kết API
> Wrap bằng `%w` cho phép caller phụ thuộc vào lỗi bên trong. Nếu không muốn lộ chi tiết cài đặt (ví dụ `sql.ErrNoRows` là chi tiết của database), dùng `%v` hoặc đổi sang lỗi của domain. Việc đổi sau này sẽ phá code của caller đang kiểm tra lỗi đó.

## 3. Sentinel error và errors.Is

Sentinel error là biến cấp package giữ một giá trị lỗi cố định, để caller so sánh có tên:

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
	fmt.Println(err == ErrNotFound)          // false: err là lỗi wrap, không phải ErrNotFound
	fmt.Println(errors.Is(err, ErrNotFound)) // true

	a, b := errors.New("x"), errors.New("x")
	fmt.Println(a == b) // false: errors.New trả về pointer tới struct mới, so sánh theo địa chỉ
}
```

`errors.New` tạo một giá trị mới mỗi lần gọi. Vì so sánh `==` với pointer so sánh địa chỉ, hai lỗi cùng thông điệp vẫn không bằng nhau. Đây là lý do sentinel phải là biến cấp package được tạo một lần.

`err == ErrNotFound` thất bại khi lỗi đã được wrap, vì `err` là một lỗi mới. `errors.Is` duyệt chuỗi `Unwrap` của `err`, và so sánh từng lỗi với `ErrNotFound` bằng `==`. Nếu lỗi định nghĩa method `Is(target error) bool`, `errors.Is` gọi method đó để cho phép so sánh tuỳ biến, ví dụ hai lỗi cùng mã nhưng khác thông điệp.

## 4. Custom error type và errors.As

Dùng custom type khi lỗi cần mang dữ liệu có cấu trúc, và caller cần đọc dữ liệu đó:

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
		fmt.Println(ve.Field) // name: lấy được field dữ liệu của lỗi bên trong
	}
	fmt.Println(errors.Is(err, ErrRequired)) // true: Unwrap của ValidationError trả về ErrRequired

	_, direct := err.(*ValidationError)
	fmt.Println(direct) // false: err là lỗi wrap, không phải *ValidationError
}
```

`errors.As(err, &ve)` duyệt chuỗi wrap, và với mỗi lỗi trong chuỗi, kiểm tra xem nó có gán được vào kiểu của `ve` không. Nếu có, nó gán lỗi đó vào `ve` và trả về `true`. Vì vậy `As` cần một pointer tới biến kiểu lỗi, và `target` phải là pointer khác `nil` tới một kiểu implement `error` hoặc một interface. Truyền sai sẽ panic lúc chạy, không phải lỗi biên dịch.

Lưu ý `err.(*ValidationError)` không tìm được lỗi, vì type assertion chỉ nhìn lớp ngoài cùng. Đây là lý do `As` tồn tại: nó đi sâu vào chuỗi wrap.

Từ Go 1.26, có thêm `errors.AsType`, bản generic của `As`. Theo [release notes 1.26](https://go.dev/doc/go1.26), nó type-safe và nhanh hơn, và không cần khai báo biến trước. Đoạn dưới đây là cú pháp theo tài liệu, **chưa chạy được trên toolchain 1.25.4 của máy kiểm tra**:

```go
if ve, ok := errors.AsType[*ValidationError](err); ok {
	fmt.Println(ve.Field)
}
```

| Cần | Dùng |
|---|---|
| Biết "có phải lỗi X không" | sentinel và `errors.Is` |
| Lấy dữ liệu trong lỗi | custom type và `errors.As`, hoặc `errors.AsType` từ Go 1.26 |
| Chỉ ghi ngữ cảnh cho người đọc log | `fmt.Errorf` với `%w` |

## 5. Gộp nhiều lỗi

Đôi khi một thao tác có nhiều lỗi độc lập, như validate nhiều field và muốn báo tất cả cùng lúc:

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
	err := errors.Join(ErrName, nil, ErrAge) // bỏ qua nil
	fmt.Println(errors.Is(err, ErrName), errors.Is(err, ErrAge)) // true true
	fmt.Println(errors.Join(nil, nil) == nil)                    // true: không có lỗi thì trả về nil

	both := fmt.Errorf("a=%w b=%w", ErrName, ErrAge) // nhiều %w (từ Go 1.20)
	fmt.Println(both)                                // a=tên rỗng b=tuổi âm
}
```

`errors.Join` tạo một lỗi có method `Unwrap() []error`, trả về nhiều lỗi con. `errors.Is` và `errors.As` duyệt tất cả các nhánh. Khi in, mỗi lỗi nằm trên một dòng. `errors.Unwrap` chỉ trả về một lỗi, nên với lỗi gộp nó trả về `nil`. Đây là lý do nên dùng `Is` và `As` thay vì tự duyệt chuỗi.

## 6. Chiến lược xử lý theo tầng

Lỗi đi qua nhiều tầng: repository, service, handler. Mỗi tầng có trách nhiệm khác nhau với lỗi:

```mermaid
flowchart LR
    R["Repository<br/>sql.ErrNoRows → ErrNotFound"] --> S["Service<br/>thêm ngữ cảnh %w"]
    S --> H["Handler<br/>log MỘT lần,<br/>map sang HTTP status"]
```

Repository dịch lỗi của database thành lỗi của domain, để tầng trên không phụ thuộc vào database cụ thể. Service thêm ngữ cảnh, nhưng không log, vì log ở mỗi tầng tạo ra nhiều dòng trùng cho cùng một lỗi. Handler là ranh giới: nó log một lần và chuyển lỗi thành mã HTTP.

```go
// Đoạn minh hoạ, thiếu import để tập trung vào logic
func (r *Repo) FindByID(ctx context.Context, id int) (User, error) {
	var u User
	err := r.db.QueryRowContext(ctx, q, id).Scan(&u.ID, &u.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound // dịch lỗi database sang lỗi domain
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
		return // client đã ngắt kết nối, không còn ai nhận phản hồi
	default:
		slog.Error("request failed", "err", err) // log một lần, ở ranh giới
		http.Error(w, "internal error", http.StatusInternalServerError) // không lộ chi tiết nội bộ
	}
}
```

Thứ tự các case trong `writeError` quan trọng: `errors.As` và `errors.Is` đi sâu vào chuỗi, nên một lỗi `ErrNotFound` bị wrap nhiều lần vẫn khớp. Nhánh `default` là nơi duy nhất log lỗi chưa xác định, và trả về thông điệp chung để không lộ câu SQL hay đường dẫn file ra ngoài.

Khi ghi nhiều lần liên tiếp và mỗi lần đều có thể lỗi, lặp `if err != nil` rất dài. Một cách gọn là gói lỗi vào trạng thái của object, như `bufio.Writer` làm: ghi lỗi đầu tiên vào field, các lời gọi sau kiểm tra field đó và bỏ qua, và lỗi được trả về một lần ở cuối.

```go
package main

import (
	"errors"
	"fmt"
)

type writer struct {
	out []string
	err error // lỗi đầu tiên; các lời gọi sau bỏ qua khi đã có lỗi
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
	w.write("b") // bị bỏ qua vì đã có lỗi
	fmt.Println(w.out, w.err) // [a] chuỗi rỗng
}
```

Mẫu này giữ lỗi đầu tiên và không đi tiếp, đúng với ngữ nghĩa "lỗi đầu tiên dừng chuỗi thao tác". Nếu cần thu thập tất cả lỗi, dùng `errors.Join` thay vì giữ một field.

## 7. panic

`panic(v)` dừng luồng bình thường. Runtime bắt đầu **unwinding**: chạy các deferred call của hàm hiện tại, rồi của hàm gọi nó, và cứ thế lên đến đỉnh của goroutine. Nếu không có ai recover, runtime in stack trace và thoát process, kể cả khi đó là goroutine con.

Runtime tự panic trong các tình huống sau: truy cập ngoài phạm vi slice hoặc array, dereference pointer nil, ghi vào map nil, type assertion dạng một giá trị thất bại, chia số nguyên cho 0, và đóng channel đã đóng. Các lỗi này là lỗi lập trình, nên panic là phản ứng hợp lý.

Nên dùng `panic` khi:

- Lỗi lập trình, hoặc một bất biến bị vi phạm (trường hợp "không thể xảy ra").
- Khởi động thất bại không thể tiếp tục: `regexp.MustCompile`, `template.Must`. Quy ước tiền tố `Must` báo hiệu hàm panic khi lỗi.

Không dùng `panic` cho lỗi bình thường: input sai, không tìm thấy bản ghi, mạng lỗi. Những lỗi này là một phần của luồng đúng, và caller cần xử lý chúng như giá trị. Panic cho lỗi thường làm mất khả năng để caller quyết định.

## 8. recover

`recover()` trả về giá trị đã truyền cho `panic`, và dừng việc lan truyền. Có hai điều kiện để nó hoạt động: phải được gọi **trực tiếp** trong một deferred function, và phải chạy trong goroutine đang panic.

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
	fmt.Println(safe(func() { panic("boom") }))      // recovered: boom
	fmt.Println(safe(func() { index([]int{1}, 5) })) // recovered: runtime error: index out of range [5] with length 1
	fmt.Println(safe(func() {}))                     // <nil>
	fmt.Println(recover())                           // <nil>: không panic thì recover trả về nil
}
```

Sau khi `recover` bắt được panic, hàm đang panic **không tiếp tục** từ chỗ lỗi. Nó trả về ngay, với giá trị của named result nếu có. Trong `safe`, `err` được đặt bởi deferred function, nên caller nhận được lỗi. Đây là cách biến panic thành giá trị lỗi tại một ranh giới rõ ràng.

Lưu ý `recover` chỉ hoạt động khi được gọi trực tiếp trong deferred function. Gọi nó từ một hàm con của deferred function sẽ trả về `nil`, và panic tiếp tục lan lên.

> [!warning] recover không xuyên goroutine
> ```go
> defer func() { recover() }()
> go func() { panic("x") }() // vẫn làm chết cả chương trình
> ```
> Goroutine chạy độc lập, và panic của nó không lan sang goroutine cha. Defer và recover của goroutine cha không nhìn thấy nó. Mỗi goroutine tự mở phải tự recover nếu muốn sống sót. `net/http` recover panic trong handler hộ bạn, nhưng goroutine nào bạn tự tạo thì không.

Mẫu hay gặp nhất là middleware HTTP. Nó bắt panic của handler, log kèm stack trace, và trả về 500 thay vì để process chết:

```go
func recoverMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v) // giá trị đặc biệt của net/http: phải để lan lên, không được nuốt
				}
				slog.Error("panic", "value", v, "stack", string(debug.Stack()))
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}
```

Lỗi `fatal error` của runtime (ghi map đồng thời, deadlock toàn bộ chương trình, hết bộ nhớ, tràn stack) **không** recover được, vì chúng không phải panic thường. Điều này được thiết kế có chủ đích: runtime đã ở trạng thái không tin cậy, nên không cho chương trình tiếp tục.

Từ Go 1.21, `panic(nil)` được đổi thành `*runtime.PanicNilError`, nên `recover() != nil` vẫn đúng khi ai đó panic với `nil`. Trước đó, `recover` trả về `nil` cho cả trường hợp không panic lẫn trường hợp panic với `nil`, và hai trường hợp không phân biệt được.

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| `_ = doSomething()` hoặc `v, _ := f()` | Kiểm tra, hoặc ghi rõ lý do bỏ qua bằng comment | Lỗi bị nuốt, và lỗi phát sinh sau đó khó truy về gốc |
| `log.Println(err); return err` ở mọi tầng | Trả lên kèm ngữ cảnh, log ở ranh giới | Một lỗi xuất hiện nhiều dòng log, khó đếm và khó lọc |
| `if err.Error() == "not found"` | `errors.Is` | So chuỗi bị vỡ ngay khi ai đó đổi thông điệp |
| `err == ErrX` hoặc `err.(*T)` | `errors.Is` và `errors.As` | Hai cách này không nhìn qua được lỗi đã wrap |
| `%v` khi caller cần kiểm tra lỗi gốc | `%w` | `%v` cắt chuỗi wrap, caller không còn kiểm tra được |
| Trả `*MyError` nil qua `error` | `return nil` | Interface khác nil dù pointer là nil, xem [bài interface](08-interfaces.md) |
| Dùng panic và recover như try/catch | Trả `error` | Panic bỏ qua kiểm tra của caller, và recover ở khắp nơi làm code khó hiểu |
| `log.Fatal` trong thư viện | Trả `error` | `log.Fatal` thoát process, caller không có cơ hội xử lý |

## 10. Câu hỏi phỏng vấn

> [!question]- `errors.Is` và `errors.As` khác nhau thế nào?
> `Is` hỏi "trong chuỗi wrap có lỗi **này** không", so sánh theo giá trị. `As` hỏi "có lỗi **kiểu này** không", và nếu có thì gán nó ra để đọc dữ liệu. Dùng `Is` với sentinel, `As` với custom type.

> [!question]- Vì sao Go không dùng exception?
> Để đường lỗi tường minh, buộc người viết nghĩ về lỗi ngay tại chỗ gọi, và tránh luồng điều khiển ẩn. Đánh đổi là code lặp `if err != nil`. Với Go, đây là lựa chọn có chủ đích, không phải thiếu sót.

> [!question]- Khi nào recover hợp lý?
> Ở ranh giới, như middleware HTTP hay vòng lặp của worker, để một request hoặc một job lỗi không giết cả service. Hoặc trong thư viện, để đổi panic nội bộ thành error trước khi trả ra ngoài. Không dùng recover để che lỗi lập trình trong luồng bình thường.

> [!question]- Lỗi nào không recover được?
> Các fatal error của runtime, như ghi map đồng thời, deadlock toàn bộ, hết bộ nhớ, và tràn stack. Panic ở goroutine khác cũng không được recover từ goroutine cha.

## Tham khảo

- [Package errors](https://pkg.go.dev/errors)
- [Blog: Working with Errors in Go 1.13](https://go.dev/blog/go1.13-errors)
- [Blog: Errors are values](https://go.dev/blog/errors-are-values)
- [Effective Go: Recover](https://go.dev/doc/effective_go#recover)
- [Go 1.26 Release Notes](https://go.dev/doc/go1.26)

**Bài trước:** [Interface](08-interfaces.md) · **Bài tiếp:** [Generics và iterator](10-generics-iterators.md)
