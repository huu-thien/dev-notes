---
title: "Go: thư viện chuẩn, HTTP server, JSON, slog và Gin"
status: done
---

# Go: thư viện chuẩn, HTTP server, JSON, slog và Gin

> [!summary] Tóm tắt 30 giây
> - `net/http` đủ làm REST API: từ Go 1.22, `ServeMux` hỗ trợ method và path parameter.
> - Production phải đặt **timeout**, đóng `Body`, và **graceful shutdown**.
> - `encoding/json` chỉ thấy field export; kiểm soát bằng struct tag.
> - `log/slog` là structured logging chuẩn (1.21+).
> - Gin là framework phổ biến khi muốn routing nhóm, binding, validate sẵn.

## Mục lục

- [1. Bản đồ stdlib](#1-bản-đồ-stdlib)
- [2. HTTP server](#2-http-server)
- [3. Timeout và graceful shutdown](#3-timeout-và-graceful-shutdown)
- [4. HTTP client](#4-http-client)
- [5. encoding/json](#5-encodingjson)
- [6. slog](#6-slog)
- [7. REST API với Gin](#7-rest-api-với-gin)
- [8. time, io, os, database/sql](#8-time-io-os-databasesql)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bản đồ stdlib

| Package | Việc |
|---|---|
| `fmt`, `strings`, `strconv`, `bytes` | Chuỗi |
| `slices`, `maps`, `cmp` | Thao tác collection |
| `io`, `bufio`, `os`, `io/fs`, `path/filepath` | File và stream |
| `net/http`, `net/url` | HTTP |
| `encoding/json` (và `json/v2` từ 1.27) | Serialize |
| `database/sql` | DB (cần driver) |
| `context`, `sync`, `errors`, `time` | Nền tảng |
| `log/slog` | Log |
| `flag`, `embed`, `os/signal`, `os/exec` | Chương trình |
| `crypto/...` | Mật mã (`crypto/rand` cho token) |
| `math/rand/v2` | Số ngẫu nhiên thường (không dùng cho bảo mật) |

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
	w.Header().Set("Content-Type", "application/json") // header TRƯỚC WriteHeader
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

Output:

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

Cú pháp pattern (1.22+): `"[METHOD ][HOST]/path"`, `{id}` khớp một đoạn, `{path...}` khớp phần còn lại, `{$}` khớp đúng dấu `/` cuối. Pattern **cụ thể hơn** thắng. `GET` cũng khớp `HEAD`.

Mỗi request chạy trên **goroutine riêng**: dữ liệu dùng chung trong handler phải đồng bộ. `r.Context()` bị huỷ khi client ngắt.

## 3. Timeout và graceful shutdown

```go
func run() error {
	srv := &http.Server{
		Addr:              ":8080",
		Handler:           routes(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() { errCh <- srv.ListenAndServe() }()

	select {
	case err := <-errCh:
		return err // không mở được cổng
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx) // ngừng nhận mới, chờ request đang chạy
}
```

`http.ListenAndServe` không có timeout nào: client chậm có thể giữ kết nối mãi (Slowloris).

## 4. HTTP client

```go
var client = &http.Client{Timeout: 10 * time.Second} // dùng lại, KHÔNG tạo mỗi request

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
	if resp.StatusCode != http.StatusOK { // 4xx/5xx KHÔNG phải err
		return u, fmt.Errorf("unexpected status %s", resp.Status)
	}
	return u, json.NewDecoder(resp.Body).Decode(&u)
}
```

`http.DefaultClient` không có timeout. Quên đóng `Body` làm rò kết nối.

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
	Created time.Time `json:"created,omitzero"` // 1.24+
	Note    *string   `json:"note"`
	secret  string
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

Điểm cần nhớ:

- So khớp tên khi unmarshal **không phân biệt hoa thường**; field lạ bị bỏ qua (trừ khi `DisallowUnknownFields`).
- `omitempty` không bỏ được struct rỗng như `time.Time{}`; dùng `omitzero`.
- Số vào `any` thành `float64`: ID lớn mất chính xác.
- Field thiếu giữ nguyên giá trị cũ; phân biệt "thiếu" và zero bằng con trỏ.

**json/v2**: thử nghiệm ở 1.25 (`GOEXPERIMENT=jsonv2`), thành package chính thức `encoding/json/v2` và `encoding/json/jsontext` ở **1.27**. v2 mặc định từ chối UTF-8 sai và key trùng. `encoding/json` (v1) từ 1.27 chạy trên lõi v2 nhưng giữ hành vi cũ.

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
				return slog.Attr{} // bỏ thời gian cho output ổn định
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

Output:

```
{"level":"INFO","msg":"request","service":"api","method":"GET","status":200}
{"level":"ERROR","msg":"db","service":"api","conn":{"host":"db1","retry":3}}
```

`slog.SetDefault(log)` đặt logger mặc định. Dùng `InfoContext(ctx, ...)` để handler lấy trace id từ context. `TextHandler` cho dev, `JSONHandler` cho production. Go 1.26 thêm `slog.NewMultiHandler`. Không log mật khẩu, token.

## 7. REST API với Gin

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
			return // c.JSON không tự dừng hàm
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

Ghép với tầng service ([Clean Architecture](14-packages-project-layout.md#6-clean-architecture)):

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

Lưu ý: truyền `c.Request.Context()` xuống tầng dưới; `*gin.Context` được tái sử dụng sau request nên goroutine nền phải dùng `c.Copy()`; production đặt `GIN_MODE=release` và chạy qua `http.Server` để có timeout.

| Lựa chọn | Đặc điểm |
|---|---|
| `net/http` | Không dependency, đủ cho đa số |
| `chi` | Router nhẹ, tương thích `http.Handler` |
| Gin, Echo | Binding, validate, nhóm route, hệ middleware riêng |
| Fiber | Dựa trên `fasthttp`, không tương thích `net/http` trực tiếp |

## 8. time, io, os, database/sql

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

`bufio.Scanner` mặc định giới hạn mỗi dòng 64 KB; so sánh thời gian bằng `t.Equal`, không `==`.

```go
db, err := sql.Open("pgx", dsn) // chưa kết nối; db là POOL, tạo một lần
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
return rows.Err() // đừng quên

tx, err := db.BeginTx(ctx, nil)
if err != nil {
	return err
}
defer tx.Rollback() // vô hại sau Commit
// ... tx.ExecContext
return tx.Commit()
```

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `http.Error` rồi không `return` | `return` ngay |
| Đặt header sau `WriteHeader`/`Write` | Đặt trước |
| Server/client không timeout | Cấu hình tường minh |
| `json` field chữ thường | Viết hoa + tag |
| Bỏ error: `user, _ := s.GetUser(1)` trong handler | Kiểm tra và trả status phù hợp |
| `time.Sleep(10)` tưởng là 10 giây | `10 * time.Second` (10 trần là 10 ns) |

## 10. Câu hỏi phỏng vấn

> [!question]- Có cần framework không?
> Không bắt buộc: `net/http` từ 1.22 đã có routing theo method và path param. Framework giúp binding/validate và nhóm middleware.

> [!question]- Graceful shutdown làm thế nào?
> Bắt SIGTERM bằng `signal.NotifyContext`, gọi `Server.Shutdown` với deadline, đóng DB và worker sau đó.

> [!question]- Vì sao phải đọc và đóng `resp.Body`?
> Để trả kết nối về pool và tránh leak goroutine/file descriptor.

> [!question]- Middleware trong `net/http` là gì?
> Hàm `func(http.Handler) http.Handler`.

## Tham khảo

- [Standard library](https://pkg.go.dev/std)
- [Blog: Routing Enhancements for Go 1.22](https://go.dev/blog/routing-enhancements)
- [Blog: Structured Logging with slog](https://go.dev/blog/slog)
- [Gin documentation](https://gin-gonic.com/en/docs/)
- [Accessing a relational database](https://go.dev/doc/database/)

**Bài trước:** [Testing](15-testing.md) · **Bài tiếp:** [Thay đổi theo phiên bản](17-version-changes.md)
