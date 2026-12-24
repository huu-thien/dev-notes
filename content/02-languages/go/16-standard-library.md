---
title: "Go: thư viện chuẩn, HTTP server, JSON, slog và Gin"
status: done
---

# Go: thư viện chuẩn, HTTP server, JSON, slog và Gin

> [!summary] Tóm tắt
> - `net/http` đủ để làm REST API. Từ Go 1.22, `ServeMux` hỗ trợ method và path parameter (`GET /users/{id}`), nên không cần router bên ngoài cho nhiều trường hợp.
> - Production phải đặt **timeout** cho server và client, đóng `resp.Body`, và có **graceful shutdown**. Thiếu timeout, một client chậm có thể giữ kết nối và goroutine vô thời hạn.
> - `encoding/json` chỉ đọc và ghi field export, và kiểm soát hình dạng JSON bằng struct tag. Số trong `any` thành `float64`, nên ID lớn bị mất chính xác.
> - `log/slog` (Go 1.21) là structured logging chuẩn: mỗi bản ghi là cặp key-value, có handler JSON hoặc text.
> - Gin là framework phổ biến khi cần nhóm route, binding và validate có sẵn. Đổi lại, nó thêm dependency và một cách viết handler riêng.

## Mục lục

- [1. Bản đồ stdlib](#1-bản-đồ-stdlib)
- [2. HTTP server](#2-http-server)
- [3. Timeout và graceful shutdown](#3-timeout-và-graceful-shutdown)
- [4. HTTP client](#4-http-client)
- [5. encoding/json](#5-encodingjson)
- [6. slog](#6-slog)
- [7. REST API với Gin](#7-rest-api-với-gin)
- [8. time, io, bufio, database/sql](#8-time-io-bufio-databasesql)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bản đồ stdlib

Thư viện chuẩn của Go đủ rộng để làm được hầu hết việc của một service, nhưng nó được tổ chức theo lớp. Biết lớp nào làm việc gì giúp bạn không kéo dependency ngoài cho việc đã có sẵn.

| Package | Việc |
|---|---|
| `fmt`, `strings`, `strconv`, `bytes` | chuỗi, định dạng, chuyển đổi số |
| `slices`, `maps`, `cmp` | thao tác collection, có generic (từ 1.21) |
| `io`, `bufio`, `os`, `io/fs`, `path/filepath` | file và stream |
| `net/http`, `net/url` | HTTP client và server |
| `encoding/json` | serialize JSON; `encoding/json/v2` có từ Go 1.27 |
| `database/sql` | giao diện chung cho database; cần driver riêng |
| `context`, `sync`, `errors`, `time` | nền tảng của concurrency và lỗi |
| `log/slog` | structured logging |
| `flag`, `embed`, `os/signal`, `os/exec` | chương trình CLI và tương tác với hệ điều hành |
| `crypto/...` | mật mã; dùng `crypto/rand` cho token và khoá |
| `math/rand/v2` | số ngẫu nhiên thường; không dùng cho mục đích bảo mật |

Điểm cần nhớ là `database/sql` không đi kèm driver. Nó chỉ định nghĩa interface (`driver.Driver`, `driver.Conn`, ...), và driver như `pgx` đăng ký chính nó qua hàm `init()`, đó là lý do import `_ "github.com/jackc/pgx/v5/stdlib"` như đã thấy ở [bài package](14-packages-project-layout.md).

## 2. HTTP server

```go
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
)

type Todo struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json") // header phải đặt TRƯỚC WriteHeader
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func createTodo(w http.ResponseWriter, r *http.Request) {
	var t Todo
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&t); err != nil || t.Title == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return
	}
	t.ID = "1"
	writeJSON(w, http.StatusCreated, t)
}

func logging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Println("->", r.Method, r.URL.Path)
		next.ServeHTTP(w, r)
	})
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ping", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"message": "pong"})
	})
	mux.HandleFunc("POST /todos", createTodo)
	mux.HandleFunc("GET /todos/{id}", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, Todo{ID: r.PathValue("id"), Title: "x"})
	})

	srv := httptest.NewServer(logging(mux))
	defer srv.Close()

	call := func(method, path, body string) {
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		resp, err := srv.Client().Do(req)
		if err != nil {
			fmt.Println(err)
			return
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		fmt.Println(resp.StatusCode, strings.TrimSpace(string(b)))
	}

	call("GET", "/ping", "")
	call("GET", "/todos/7", "")
	call("POST", "/todos", `{"title":"học Go"}`)
	call("POST", "/todos", `{"oops":1}`)
	call("DELETE", "/ping", "")
}
```

Chương trình này đã chạy với Go 1.25.4 và cho đúng đầu ra:

```
-> GET /ping
200 {"message":"pong"}
-> GET /todos/7
200 {"id":"7","title":"x"}
-> POST /todos
201 {"id":"1","title":"học Go"}
-> POST /todos
400 {"error":"invalid body"}
-> DELETE /ping
405 Method Not Allowed
```

Ba chi tiết đáng chú ý. Thứ nhất, `writeJSON` đặt header trước `WriteHeader`. Sau khi `WriteHeader` hoặc `Write` được gọi, header đã gửi đi và các thay đổi sau đó bị bỏ qua. Thứ hai, `http.MaxBytesReader` giới hạn body ở 1 MB; nếu không có nó, một client có thể gửi body vô hạn và làm hết bộ nhớ. Thứ ba, `DisallowUnknownFields` làm body `{"oops":1}` bị từ chối, nên client gửi sai tên field nhận được lỗi rõ ràng thay vì một object rỗng được tạo âm thầm.

Cú pháp pattern từ Go 1.22 là `"[METHOD ][HOST]/path"`. `{id}` khớp một đoạn của path, `{path...}` khớp phần còn lại, và `{$}` khớp đúng dấu `/` cuối. Khi nhiều pattern khớp, pattern **cụ thể hơn** thắng. Pattern `GET` cũng khớp `HEAD`. Request tới `DELETE /ping` không khớp method nào, nên mux trả `405 Method Not Allowed`.

Mỗi request chạy trên **goroutine riêng**. Điều này có nghĩa là dữ liệu dùng chung giữa các handler phải được đồng bộ, như đã nói ở [bài sync và context](12-sync-context-patterns.md). `r.Context()` bị huỷ khi client ngắt kết nối, nên công việc dài trong handler nên truyền context này xuống để dừng đúng lúc.

## 3. Timeout và graceful shutdown

`http.ListenAndServe` là hàm tiện lợi nhưng không có timeout nào. Một client gửi header chậm từng byte có thể giữ một goroutine và một kết nối mãi (đây là dạng tấn công Slowloris). Cấu hình tường minh bằng `http.Server` khắc phục điều này:

```go
func run() error {
	srv := &http.Server{
		Addr:              ":8080",
		Handler:           routes(),
		ReadHeaderTimeout: 5 * time.Second,  // thời gian tối đa đọc header
		ReadTimeout:       15 * time.Second, // thời gian tối đa đọc cả request
		WriteTimeout:      30 * time.Second, // thời gian tối đa ghi response
		IdleTimeout:       60 * time.Second, // kết nối keep-alive rảnh tối đa
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() { errCh <- srv.ListenAndServe() }()

	select {
	case err := <-errCh:
		return err // không mở được cổng, hoặc lỗi khác của listener
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx) // ngừng nhận kết nối mới, chờ request đang chạy xong
}
```

`signal.NotifyContext` biến tín hiệu SIGTERM (Kubernetes gửi khi dừng pod) thành một context bị huỷ. `Shutdown` đóng listener để không nhận request mới, rồi chờ các request đang xử lý. Nếu hết 10 giây mà vẫn còn request, `Shutdown` trả lỗi, và chương trình thoát, các kết nối còn lại bị cắt.

Chú ý `errCh` có buffer 1. Nếu không có buffer và `select` đã chọn `ctx.Done()`, goroutine `ListenAndServe` khi trả lỗi sẽ block vĩnh viễn khi gửi vào `errCh`, và đó là goroutine leak. Buffer 1 cho phép gửi xong mà không cần ai nhận.

Thứ tự dừng quan trọng: nên `Shutdown` HTTP server trước, rồi mới đóng database và worker. Nếu đóng database trước, các request đang chạy sẽ lỗi vì không còn connection.

## 4. HTTP client

```go
var client = &http.Client{Timeout: 10 * time.Second} // tạo một lần và dùng lại, KHÔNG tạo mỗi request

func fetchUser(ctx context.Context, url string) (User, error) {
	var u User
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return u, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return u, fmt.Errorf("do request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK { // 4xx và 5xx KHÔNG phải err trong Go
		return u, fmt.Errorf("unexpected status %s", resp.Status)
	}
	return u, json.NewDecoder(resp.Body).Decode(&u)
}
```

`http.Client` giữ connection pool bên trong. Tạo client mới cho mỗi request nghĩa là mỗi request mở kết nối TCP và TLS mới, và pool không có tác dụng. Dùng một client chung cho cả chương trình là cách đúng.

Quy ước khác với nhiều ngôn ngữ: một response 404 hay 500 **không** là lỗi ở tầng `client.Do`. `err` chỉ khác `nil` khi không có response nào (lỗi mạng, timeout, DNS). Bạn phải tự kiểm tra `StatusCode`, như trong ví dụ.

`resp.Body` phải được đóng, kể cả khi không đọc nó. Nếu không đóng, connection không được trả về pool và không dùng lại được, và dần dần bạn hết file descriptor. `http.DefaultClient` không có timeout, nên một server treo sẽ giữ goroutine mãi. Đây là hai lỗi thường gặp nhất khi gọi API ngoài.

## 5. encoding/json

```go
package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

type Item struct {
	ID      int       `json:"id"`
	Name    string    `json:"name,omitempty"`
	Count   int       `json:"count,string"`
	Created time.Time `json:"created,omitzero"` // từ Go 1.24
	Note    *string   `json:"note"`
	secret  string    // chữ thường: không được marshal
}

type Status int

func (s Status) MarshalJSON() ([]byte, error) {
	return json.Marshal([]string{"new", "done"}[s])
}

func main() {
	b, _ := json.Marshal(Item{ID: 1, Count: 2})
	fmt.Println(string(b)) // {"id":1,"count":"2","note":null}

	var it Item
	err := json.Unmarshal([]byte(`{"ID":5,"name":"a","extra":true}`), &it)
	fmt.Println(err, it.ID, it.Name) // <nil> 5 a

	var anyv map[string]any
	_ = json.Unmarshal([]byte(`{"n":10}`), &anyv)
	fmt.Printf("%T\n", anyv["n"]) // float64

	d := json.NewDecoder(strings.NewReader(`{"n":9007199254740993}`))
	d.UseNumber()
	_ = d.Decode(&anyv)
	fmt.Println(anyv["n"]) // 9007199254740993

	s, _ := json.Marshal(map[string]Status{"b": 1, "a": 0})
	fmt.Println(string(s)) // {"a":"new","b":"done"}

	pretty, _ := json.MarshalIndent(map[string]int{"x": 1}, "", "  ")
	fmt.Println(strings.ReplaceAll(string(pretty), "\n", "⏎")) // {⏎  "x": 1⏎}
}
```

Chương trình đã chạy và cho đúng các dòng chú thích. Các điểm cần hiểu:

- **Struct tag** quyết định tên và hình dạng JSON. `json:"count,string"` ghi số thành chuỗi `"2"`. `omitempty` bỏ field khi giá trị là zero, nhưng với struct như `time.Time{}` thì `omitempty` không bỏ được vì struct không được coi là rỗng. `omitzero` (Go 1.24) bỏ field khi giá trị là zero theo `IsZero`, nên giải quyết trường hợp đó.
- **Không phân biệt hoa thường khi unmarshal.** Trong ví dụ, `"ID"` khớp với field `ID` dù JSON có thể dùng `id`. Field không có trong struct bị bỏ qua, trừ khi bạn bật `DisallowUnknownFields`.
- **Số trong `any` thành `float64`.** Số `9007199254740993` không biểu diễn chính xác được trong `float64` (53 bit mantissa), nên bị làm tròn. Với ID lớn, dùng `UseNumber` để giữ dạng chuỗi, hoặc khai báo kiểu cụ thể.
- **Phân biệt "thiếu" và "zero".** Field thiếu trong JSON giữ nguyên giá trị cũ của struct. Field có `null` hoặc không có khác zero value thường. Muốn biết field có được gửi hay không, dùng pointer (`*string`) hoặc một kiểu riêng.
- **`MarshalJSON`** cho phép kiểu tuỳ chỉnh hình dạng JSON. Ở đây `Status` ghi thành chuỗi `"new"`, `"done"` thay vì số. Lưu ý map trong ví dụ được in theo thứ tự key đã sắp xếp: `encoding/json` luôn sắp key của map để đầu ra ổn định.

### json/v2 (Go 1.27)

Go 1.27 thêm `encoding/json/v2` và `encoding/json/jsontext` là package chính thức. Thử nghiệm bắt đầu ở Go 1.25 qua `GOEXPERIMENT=jsonv2`. Ở v2, mặc định nghiêm ngặt hơn: từ chối UTF-8 không hợp lệ và object có key trùng lặp, trong khi v1 chấp nhận. `encoding/json` (v1) từ 1.27 được xây trên lõi của v2 nhưng vẫn giữ hành vi cũ cho code hiện có. Đây là các thông tin đã xác minh trong release notes 1.27. Chưa chạy được ví dụ v2 trên máy kiểm tra (đang dùng Go 1.25.4), nên chưa kiểm chứng cú pháp API của v2 trong bài này.

## 6. slog

```go
package main

import (
	"log/slog"
	"os"
)

func main() {
	h := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
		ReplaceAttr: func(groups []string, a slog.Attr) slog.Attr {
			if a.Key == slog.TimeKey && len(groups) == 0 {
				return slog.Attr{} // bỏ thời gian để đầu ra ổn định khi so sánh
			}
			return a
		},
	})
	log := slog.New(h).With("service", "api")
	log.Debug("không in")
	log.Info("request", "method", "GET", slog.Int("status", 200))
	log.Error("db", slog.Group("conn", "host", "db1", "retry", 3))
}
```

Đầu ra đã chạy:

```
{"level":"INFO","msg":"request","service":"api","method":"GET","status":200}
{"level":"ERROR","msg":"db","service":"api","conn":{"host":"db1","retry":3}}
```

Tách hai khái niệm: **logger** là nơi bạn gọi (`Info`, `Error`), còn **handler** quyết định định dạng và đích ghi. Cùng một lệnh log có thể ra JSON cho production và text cho máy dev, chỉ bằng cách đổi handler. `Level` lọc bản ghi: `Debug` bị bỏ vì dưới ngưỡng `Info`. `ReplaceAttr` cho phép đổi hoặc xoá từng thuộc tính trước khi ghi.

Các đối số đi theo cặp key-value. Có thể viết `"method", "GET"` (đoán kiểu lúc chạy) hoặc `slog.Int("status", 200)` (kiểu được khai báo rõ). Kiểu khai báo rõ nhanh hơn một chút và tránh được việc đặt sai key/value thành lệch cặp. `slog.Group` gom các thuộc tính thành object lồng.

`InfoContext(ctx, ...)` cho phép handler lấy thông tin từ context, như trace id, và thêm vào bản ghi. Đó là cách nối log với trace mà không phải truyền logger qua mọi hàm. `slog.SetDefault(log)` đặt logger mặc định cho các package khác.

Go 1.26 thêm `slog.NewMultiHandler` để gửi một bản ghi tới nhiều handler, ví dụ vừa ghi file vừa gửi đi nơi khác (đã xác minh trong release notes 1.26). Đừng log mật khẩu, token, hay dữ liệu cá nhân. Handler không tự che những thứ đó.

## 7. REST API với Gin

Gin là framework HTTP có sẵn routing theo nhóm, binding JSON và validate qua struct tag, và hệ middleware riêng. Nó dùng cùng ý tưởng handler với `net/http` nhưng nhận một `*gin.Context` thay cho hai tham số.

```bash
go get github.com/gin-gonic/gin@latest
```

```go
package main

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
)

type User struct {
	ID   int    `json:"id"`
	Name string `json:"name" binding:"required"`
}

func main() {
	r := gin.Default() // kèm middleware Logger và Recovery

	r.GET("/ping", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"message": "pong"})
	})

	api := r.Group("/users")
	api.GET("/:id", func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return // c.JSON không tự dừng hàm: thiếu return thì code bên dưới vẫn chạy
		}
		c.JSON(http.StatusOK, User{ID: id, Name: "Thien"})
	})
	api.POST("", func(c *gin.Context) {
		var u User
		if err := c.ShouldBindJSON(&u); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusCreated, u)
	})

	if err := r.Run(":8080"); err != nil {
		panic(err)
	}
}
```

```bash
go run .
curl http://localhost:8080/ping        # {"message":"pong"}
curl http://localhost:8080/users/1     # {"id":1,"name":"Thien"}
```

Ví dụ này **chưa được chạy trên máy kiểm tra**: module `github.com/gin-gonic/gin` không có trong `go.mod` và bài này không cài thêm dependency. Đoạn kiểm tra cho thấy lỗi `no required module provides package github.com/gin-gonic/gin`, đúng như kỳ vọng khi thiếu dependency. Cú pháp và hành vi mô tả ở đây dựa trên API công khai của Gin; cần chạy `go get` trong một module thật để xác minh đầu ra.

Điểm dễ sai nhất là `c.JSON` không dừng hàm. Quên `return` sau khi trả lỗi thì phần còn lại của handler vẫn chạy, và có thể ghi thêm response thứ hai.

Gin thường được ghép với tầng service của [Clean Architecture](14-packages-project-layout.md#6-clean-architecture): handler chỉ chuyển request và response, còn nghiệp vụ nằm trong service:

```go
func GetUserHandler(s *user.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		u, err := s.Get(c.Request.Context(), 1)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
			return
		}
		c.JSON(http.StatusOK, u)
	}
}
```

Một số điểm cần nhớ khi dùng Gin trong production. Truyền `c.Request.Context()` xuống tầng dưới để request bị huỷ khi client ngắt. `*gin.Context` được tái sử dụng sau khi request kết thúc, nên goroutine nền không được giữ nó; cần dùng `c.Copy()` trước khi chuyển sang goroutine. Đặt `GIN_MODE=release` để tắt chế độ debug. Và chạy Gin qua một `http.Server` có timeout như mục 3, thay vì `r.Run` mặc định, để có timeout và graceful shutdown.

| Lựa chọn | Đặc điểm |
|---|---|
| `net/http` | không có dependency; đủ cho đa số service, nhờ routing từ 1.22 |
| `chi` | router nhẹ, tương thích `http.Handler`, giữ được middleware chuẩn |
| Gin, Echo | binding, validate, nhóm route và hệ middleware riêng |
| Fiber | dựa trên `fasthttp`, không tương thích trực tiếp với `net/http` |

## 8. time, io, bufio, database/sql

```go
package main

import (
	"bufio"
	"fmt"
	"io"
	"strings"
	"time"
)

func main() {
	// Layout là mốc "2006-01-02 15:04:05", không phải yyyy-MM-dd
	t := time.Date(2026, 3, 9, 14, 5, 0, 0, time.UTC)
	fmt.Println(t.Format("02/01/2006 15:04")) // 09/03/2026 14:05
	p, err := time.Parse(time.DateOnly, "2026-01-31")
	fmt.Println(p.AddDate(0, 1, 0).Format(time.DateOnly), err) // 2026-03-03 <nil>
	d := 90 * time.Minute
	fmt.Println(d, d.Hours()) // 1h30m0s 1.5

	sc := bufio.NewScanner(strings.NewReader("a\nb\n"))
	n := 0
	for sc.Scan() {
		n++
	}
	fmt.Println(n, sc.Err()) // 2 <nil>

	b, _ := io.ReadAll(io.LimitReader(strings.NewReader("abcdef"), 3))
	fmt.Println(string(b)) // abc
}
```

Layout của `time` là một mốc cố định, `Mon Jan 2 15:04:05 MST 2006`, không phải mẫu tuỳ ý. Đó là lý do bạn viết `02/01/2006` để ra ngày/tháng/năm. `AddDate(0, 1, 0)` từ 31/1 sang tháng 2 không tồn tại ngày 31, nên Go chuẩn hoá thành 3/3 (năm 2026 không nhuận). Đây là hành vi cần biết khi tính hạn thanh toán.

`time.Duration` là số nguyên nano giây. `90 * time.Minute` in ra `1h30m0s`, và `Hours()` trả về `float64`. Nhân với hằng số `time.Second` khi cần, không nhân với số trần: `time.Sleep(10)` ngủ 10 nano giây, không phải 10 giây.

`bufio.Scanner` đọc theo dòng và có giới hạn 64 KB mỗi dòng. Dòng dài hơn khiến `Scan` trả về `false` và `sc.Err()` báo `bufio.Scanner: token too long`. Muốn xử lý dòng dài, dùng `sc.Buffer` để tăng giới hạn, hoặc `bufio.Reader`.

`io.LimitReader` giới hạn số byte đọc, một lớp bảo vệ khi đọc dữ liệu không tin cậy. Khi so sánh thời gian, dùng `t.Equal(u)` thay vì `t == u`: hai `time.Time` cùng thời điểm nhưng khác location hoặc monotonic clock có thể không bằng nhau khi dùng `==`.

Đoạn `database/sql` dưới đây cho thấy cách làm việc với pool. Nó không chạy được vì thiếu driver và database thật, nên được trình bày như mẫu:

```go
db, err := sql.Open("pgx", dsn) // chưa kết nối; db là POOL, chỉ tạo MỘT lần cho cả chương trình
db.SetMaxOpenConns(20)
db.SetConnMaxLifetime(30 * time.Minute)
if err := db.PingContext(ctx); err != nil { ... }

rows, err := db.QueryContext(ctx, "SELECT id, name FROM users WHERE age > $1", 18) // tham số, không nối chuỗi
if err != nil {
	return err
}
defer rows.Close()
for rows.Next() {
	if err := rows.Scan(&u.ID, &u.Name); err != nil {
		return err
	}
}
return rows.Err() // lỗi xảy ra giữa chừng khi duyệt không hiện qua Next, phải kiểm tra ở đây

tx, err := db.BeginTx(ctx, nil)
if err != nil {
	return err
}
defer tx.Rollback() // vô hại sau khi Commit đã thành công
// ... tx.ExecContext
return tx.Commit()
```

`sql.Open` không mở kết nối. Nó chỉ tạo pool. Lỗi kết nối thật chỉ lộ ra khi `Ping` hoặc truy vấn đầu tiên, nên gọi `PingContext` lúc khởi động để báo lỗi sớm. `SetMaxOpenConns` giới hạn số kết nối tới database, và `SetConnMaxLifetime` buộc pool thay kết nối cũ, để tránh dùng kết nối mà load balancer hay database đã đóng.

Tham số `$1` do driver đưa vào, nên không có SQL injection. Nối chuỗi trực tiếp vào câu SQL thì có. `rows.Err()` phải được kiểm tra vì lỗi trong lúc duyệt không xuất hiện qua giá trị trả về của `Next`.

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| `http.Error` rồi không `return` | `return` ngay sau khi ghi lỗi | code phía sau vẫn chạy và có thể ghi response thứ hai |
| Đặt header sau `WriteHeader` hoặc `Write` | đặt header trước | header đã gửi đi, thay đổi sau đó bị bỏ qua |
| Server hoặc client không có timeout | cấu hình tường minh | một peer chậm có thể giữ goroutine và kết nối vô thời hạn |
| Field JSON chữ thường | viết hoa và thêm tag | `encoding/json` chỉ đọc được field export |
| Bỏ error: `user, _ := s.GetUser(1)` trong handler | kiểm tra và trả status phù hợp | lỗi bị nuốt, client nhận dữ liệu rỗng với status 200 |
| `time.Sleep(10)` tưởng là 10 giây | `10 * time.Second` | số trần là nano giây |
| Quên đóng `resp.Body` | `defer resp.Body.Close()` ngay sau khi kiểm tra err | connection không về pool, file descriptor cạn dần |

## 10. Câu hỏi phỏng vấn

> [!question]- Có cần framework không?
> Không bắt buộc. Từ Go 1.22, `net/http` đã có routing theo method và path param. Framework giúp binding và validate sẵn, nhóm route, và hệ middleware. Với service nhỏ hoặc vừa, stdlib thường đủ và không thêm dependency.

> [!question]- Graceful shutdown làm thế nào?
> Bắt SIGTERM bằng `signal.NotifyContext`, rồi gọi `Server.Shutdown` với một deadline. `Shutdown` đóng listener và chờ request đang chạy xong. Sau đó mới đóng database và các worker, vì request đang chạy vẫn cần chúng.

> [!question]- Vì sao phải đọc và đóng `resp.Body`?
> Đóng `Body` trả kết nối về pool để dùng lại. Nếu không đóng, kết nối bị giữ, và dần dần hết connection và file descriptor. Đọc hết body trước khi đóng cũng giúp kết nối được tái sử dụng.

> [!question]- Middleware trong `net/http` là gì?
> Một hàm nhận `http.Handler` và trả về `http.Handler`, có dạng `func(http.Handler) http.Handler`. Nó bọc handler gốc, làm việc trước và sau lời gọi `ServeHTTP`, như đo thời gian, ghi log, hay kiểm tra xác thực.

> [!question]- Vì sao `sql.Open` không báo lỗi khi sai địa chỉ database?
> `sql.Open` chỉ kiểm tra tham số và tạo pool, không mở kết nối. Lỗi kết nối xuất hiện ở `PingContext` hoặc truy vấn đầu tiên. Vì vậy nên Ping lúc khởi động để thất bại sớm và rõ ràng.

## Tham khảo

- [Standard library](https://pkg.go.dev/std)
- [Blog: Routing Enhancements for Go 1.22](https://go.dev/blog/routing-enhancements)
- [Blog: Structured Logging with slog](https://go.dev/blog/slog)
- [Go 1.27 release notes](https://go.dev/doc/go1.27) (json/v2)
- [Gin documentation](https://gin-gonic.com/en/docs/)
- [Accessing a relational database](https://go.dev/doc/database/)

**Bài trước:** [Testing](15-testing.md) · **Bài tiếp:** [Thay đổi theo phiên bản](17-version-changes.md)
