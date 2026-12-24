---
title: "Go: package, tổ chức dự án và Clean Architecture"
status: done
---

# Go: package, tổ chức dự án và Clean Architecture

> [!summary] Tóm tắt
> - Một thư mục là một package. Mọi file trong thư mục khai báo cùng tên `package`. Tên viết hoa là exported, chữ thường là nội bộ package. **Import vòng là lỗi biên dịch**, và đó là ràng buộc định hình cách chia package.
> - `cmd/` chứa điểm vào, `internal/` chứa code mà module khác không import được, do chính toolchain cưỡng chế. Bắt đầu với bố cục phẳng và tách khi có lý do cụ thể.
> - Đặt tên package theo **thứ nó cung cấp** (`user`, `postgres`), không đặt `utils`, `common`. Tên package xuất hiện ở mọi chỗ gọi, nên nó phải đọc được như một câu: `user.Service`, không phải `user.UserService`.
> - Clean Architecture trong Go: phụ thuộc **hướng vào trong** về mã nguồn; interface khai báo ở phía dùng; mọi thứ được lắp ráp ở `main`.

## Mục lục

- [1. Package](#1-package)
- [2. Import và thứ tự khởi tạo](#2-import-và-thứ-tự-khởi-tạo)
- [3. Đặt tên](#3-đặt-tên)
- [4. internal và import vòng](#4-internal-và-import-vòng)
- [5. Bố cục dự án](#5-bố-cục-dự-án)
- [6. Clean Architecture](#6-clean-architecture)
- [7. Ví dụ đầy đủ](#7-ví-dụ-đầy-đủ)
- [8. Dependency injection](#8-dependency-injection)
- [9. Build constraint, embed, generate](#9-build-constraint-embed-generate)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Package

Một package là đơn vị biên dịch và là đơn vị phạm vi tên. Toolchain biên dịch cả thư mục như một đơn vị; mọi file trong đó thấy được nhau, kể cả các biến chữ thường. Điều này khác với Java hay C#, nơi file là đơn vị tổ chức nhưng phạm vi `private` bị giới hạn trong class.

Quy tắc export rất đơn giản: tên bắt đầu bằng chữ hoa thì package khác dùng được, chữ thường thì không. Không có từ khoá `public` hay `private`. Điều này có hệ quả thiết kế: bạn quyết định API công khai bằng cách chọn chữ hoa cho đúng những thứ cần giữ lại, và mọi thứ khác đều có thể thay đổi mà không phá code bên ngoài.

Doc comment đặt ngay trên khai báo và bắt đầu bằng tên object, đó là chuẩn của `go doc` và pkg.go.dev. Comment package đặt ngay trên dòng `package`.

```go
// Package money xử lý số tiền theo đơn vị nhỏ nhất.
package money

// Amount là số tiền tính bằng đồng.
type Amount int64

// Add cộng hai số tiền.
func (a Amount) Add(b Amount) Amount { return a + b }
```

Một file test có thể khai báo `package money` (white-box, thấy được cả chữ thường) hoặc `package money_test` (black-box, chỉ thấy API export). Xem thêm ở [bài testing](15-testing.md).

## 2. Import và thứ tự khởi tạo

```go
import (
	"context" // stdlib
	"fmt"

	"github.com/acme/shop/internal/user"        // module của mình
	pg "github.com/acme/shop/internal/postgres" // alias
	_ "github.com/jackc/pgx/v5/stdlib"         // chỉ lấy side effect: init() đăng ký driver
)
```

Import chỉ có tác dụng với các identifier export của package đó. Import có alias `pg` để tránh trùng tên hoặc rút gọn. Import với dấu gạch dưới `_` không dùng tên nào, chỉ để chạy các hàm `init()` của package, đây là cách phổ biến để đăng ký driver `database/sql`. Compiler báo lỗi nếu bạn import một package mà không dùng nó, nên không có import thừa âm thầm.

Thứ tự khởi tạo của chương trình được xác định rõ ràng. Với mỗi package, các biến cấp package được khởi tạo trước theo thứ tự phụ thuộc (biến nào phụ thuộc biến nào thì được khởi tạo sau), rồi đến các hàm `init()` theo thứ tự xuất hiện trong các file. Package được import trước sẽ được khởi tạo xong trước package nhập khẩu nó. Vì vậy, khi `init()` của một package chạy, các package nó phụ thuộc đã sẵn sàng. `main` chạy cuối cùng.

Điều này giải thích vì sao `init()` nên giữ tối thiểu. Khi `init()` đọc cấu hình, mở kết nối database hay đọc biến môi trường, lỗi xảy ra trước khi `main` có cơ hội báo lỗi đẹp, và không có chỗ nào để truyền `error` ra ngoài. Phần sau, mục 8, trình bày cách làm thay thế.

`goimports` và gopls tự thêm và xoá import. Tránh dot import (`. "pkg"`), vì nó đưa mọi identifier của package vào phạm vi file và làm người đọc không biết một tên đến từ đâu.

## 3. Đặt tên

| ❌ | ✅ | Vì sao |
|---|---|---|
| `package utils`, `helpers`, `common` | `package slug`, `retry` | tên phải nói nội dung; `utils` không có ranh giới nên mọi thứ dồn vào |
| `user.UserService` | `user.Service` | người gọi đã thấy `user.` ở đầu; lặp lại tên là nhiễu |
| `http_client`, `userService` | `httpclient` | tên package: chữ thường, liền, ngắn |
| `models/`, `controllers/`, `services/` chứa mọi thứ | gói theo domain: `user/`, `order/` | thay đổi một tính năng chỉ chạm một thư mục, và phụ thuộc chéo ít hơn |

Tên file dùng chữ thường và gạch dưới (`user_handler.go`). Các hậu tố `_test`, `_linux`, `_amd64` có ý nghĩa đặc biệt với toolchain: `_test` chỉ biên dịch khi chạy test, `_linux` và `_amd64` chỉ biên dịch khi đúng hệ điều hành và kiến trúc đó. Tránh đặt tên file mang hậu tố này một cách vô tình.

## 4. internal và import vòng

Thư mục `internal/` là một quy ước được toolchain thi hành. Package `a/b/internal/c` chỉ có thể được import bởi code nằm dưới cây thư mục `a/b/`. Module khác không import được, dù các identifier bên trong có tên viết hoa. Đây là cách để tách nhiều package cho dự án mà không biến chúng thành API công khai mà bạn phải giữ tương thích.

Import vòng là khi `a` import `b`, và `b` import `a` (có thể qua nhiều package trung gian). Đây là lỗi biên dịch, và lý do là Go không thể khởi tạo hai package theo thứ tự phụ thuộc khi chúng phụ thuộc lẫn nhau. Thông báo lỗi thường là `import cycle not allowed`. Cách gỡ:

```mermaid
flowchart LR
    subgraph Sai["❌"]
        O1["order"] --> U1["user"]
        U1 --> O1
    end
    subgraph Dung["✅ interface ở phía dùng"]
        U2["user<br/>interface OrderCounter"]
        O2["order"] --> U2
        M["main"] --> O2
        M --> U2
    end
```

Cách làm thường gặp nhất là **khai báo interface ở phía cần nó**. Nếu `user` cần đếm đơn hàng, `user` định nghĩa `OrderCounter` với đúng method nó cần. `order` cài đặt method đó mà không cần import `user`. `main` nối hai bên lại. Lúc này phụ thuộc chỉ đi một chiều: `order` phụ thuộc `user` qua interface, `user` không phụ thuộc gì ở `order`.

Hai cách khác: tách kiểu chung ra package thứ ba mà cả hai cùng import, hoặc gộp hai package nếu chúng thật sự là một khái niệm. Gộp là lựa chọn đúng khi hai bên luôn thay đổi cùng nhau; tách là đúng khi chúng thay đổi độc lập.

## 5. Bố cục dự án

Dự án nhỏ, đủ dùng:

```
go-backend/
├── go.mod
├── main.go
├── user_handler.go
└── user_service.go
```

Với dự án đủ lớn để có nhiều thành phần chạy độc lập, một bố cục thường gặp:

```
shop/
├── go.mod
├── cmd/
│   ├── api/main.go        # go run ./cmd/api
│   └── worker/main.go
├── internal/
│   ├── user/              # domain + use case
│   │   ├── user.go
│   │   ├── service.go
│   │   └── service_test.go
│   ├── postgres/          # cài đặt repository
│   ├── httpapi/           # handler, routing, middleware
│   └── config/
├── migrations/
└── Dockerfile
```

Hai thư mục `cmd/` và `internal/` có vai trò rõ ràng. `cmd/` chứa các điểm vào: mỗi thư mục con là một binary, và `main` của nó chỉ lắp ráp dependency rồi chạy. `internal/` chứa toàn bộ logic, và không ai bên ngoài module import được, nên bạn có thể đổi cấu trúc bên trong mà không lo phá một module khác.

Không có bố cục "chính thức" bắt buộc. Hướng dẫn chính thức của Go chỉ nói về `cmd/` và `internal/` như hai quy ước có ý nghĩa. Thư mục `pkg/` là thói quen của một số dự án, không cần thiết, và dễ biến thành nơi chứa code mà không ai muốn quyết định vị trí. Một dự án nhỏ không cần `cmd/` hay `internal/` ngay từ đầu; thêm khi có nhiều binary hoặc khi muốn giấu API.

## 6. Clean Architecture

Tư tưởng: **phụ thuộc đi vào trong**, core (nghiệp vụ) không biết gì về framework HTTP hay database. Trong Go, tư tưởng này được thể hiện qua interface và cách lắp ráp.

```mermaid
flowchart TB
  H["Handler (HTTP)<br/>chuyển request, response"] --> S["Service (nghiệp vụ)<br/>không biết HTTP hay SQL"]
  S -->|qua interface| R["Repository (dữ liệu)<br/>SQL, cache"]
  R --> DB[(Database)]
```

Luồng **gọi** đi từ trên xuống: handler gọi service, service gọi repository. Nhưng luồng **phụ thuộc mã nguồn** thì đảo ngược. Service khai báo interface `Repository` trong package của nó. Package `postgres` cài đặt interface đó, và import `user` để biết kiểu. Service không import `postgres`:

```mermaid
flowchart LR
    H["httpapi"] --> S["user (Service + interface Repository)"]
    P["postgres"] --> S
    Main["cmd/api"] --> H
    Main --> P
    Main --> S
```

Trong sơ đồ trên, mũi tên là import. `user` không có mũi tên ra ngoài, nên nó không phụ thuộc ai. Đây là **dependency inversion**: cái cao (nghiệp vụ) định nghĩa hợp đồng, cái thấp (database) tuân theo. Đổi từ PostgreSQL sang một storage khác chỉ thay package `postgres`, không sửa `user`.

Lợi ích cụ thể: đổi DB không cần sửa service; test service không cần HTTP server hay database thật, chỉ cần một fake repository; và ranh giới rõ ràng khi code lớn, vì mỗi package có một lý do để thay đổi. Cái giá là nhiều file, nhiều chỗ chuyển đổi kiểu giữa tầng HTTP và tầng domain, và nhiều code lắp ráp. Với CRUD đơn giản, đủ cả bốn tầng là quá tay; một package `user` gồm handler và truy vấn trực tiếp có thể là lựa chọn tốt hơn.

## 7. Ví dụ đầy đủ

Ví dụ dưới gom mọi tầng vào một file để chạy được. Trong dự án thật, mỗi khối `// =====` là một package riêng.

```go
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
)

// ===== package user (core) =====
type User struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

var ErrNotFound = errors.New("user not found")

type Repository interface {
	FindByID(ctx context.Context, id int) (User, error)
}

type Service struct{ repo Repository }

func NewService(r Repository) *Service { return &Service{repo: r} }

func (s *Service) Get(ctx context.Context, id int) (User, error) {
	u, err := s.repo.FindByID(ctx, id)
	if err != nil {
		return User{}, fmt.Errorf("get user %d: %w", id, err)
	}
	return u, nil
}

// ===== package memory / postgres (adapter) =====
type MemoryRepo map[int]User

func (m MemoryRepo) FindByID(_ context.Context, id int) (User, error) {
	u, ok := m[id]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

// ===== package httpapi =====
func GetUser(s *Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			http.Error(w, "invalid id", http.StatusBadRequest)
			return
		}
		u, err := s.Get(r.Context(), id)
		switch {
		case errors.Is(err, ErrNotFound):
			http.Error(w, "not found", http.StatusNotFound)
		case err != nil:
			http.Error(w, "internal error", http.StatusInternalServerError)
		default:
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(u)
		}
	}
}

// ===== cmd/api: lắp ráp =====
func main() {
	repo := MemoryRepo{1: {ID: 1, Name: "Thien"}}
	service := NewService(repo)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /users/{id}", GetUser(service))

	// Thật thì: http.ListenAndServe(":8080", mux). Ở đây gọi thử trong bộ nhớ.
	for _, path := range []string{"/users/1", "/users/2", "/users/x"} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		fmt.Println(rec.Code, strings.TrimSpace(rec.Body.String()))
	}
}
```

Kết quả đã chạy trên Go 1.25.4:

```
200 {"id":1,"name":"Thien"}
404 not found
400 invalid id
```

Đi theo một request để thấy các ranh giới hoạt động. `/users/2` được `ServeMux` khớp với pattern `GET /users/{id}`, `r.PathValue("id")` trả về `"2"`, và `strconv.Atoi` chuyển thành `2`. Handler gọi `s.Get`, service gọi `repo.FindByID`, và `MemoryRepo` trả `ErrNotFound`. Service bọc lỗi bằng `%w` để thêm ngữ cảnh mà vẫn giữ được lỗi gốc. Handler dùng `errors.Is` để phân loại và chọn status code. Không có tầng nào biết về các tầng khác ngoài interface nó cần.

Nếu thay `MemoryRepo` bằng một struct dùng `database/sql`, chỉ cần cài đặt `FindByID` cho struct mới. Handler và service không đổi. Bản dùng Gin của cùng API có ở [bài stdlib và HTTP](16-standard-library.md#7-rest-api-với-gin).

## 8. Dependency injection

Trong Go, dependency injection thường là truyền dependency qua **constructor** và lắp ráp thủ công trong `main`. Không cần container như ASP.NET Core. Với dự án rất lớn, có thể dùng công cụ sinh code (ví dụ `google/wire`) để tự sinh đoạn lắp ráp này lúc build, hoặc container chạy lúc runtime như `uber-go/fx`. Lựa chọn nào cũng vẫn dựa trên constructor, nên code nghiệp vụ không thay đổi.

```go
func run(ctx context.Context) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	db, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()

	repo := postgres.NewUserRepo(db)
	svc := user.NewService(repo)
	return httpapi.Serve(ctx, cfg.Addr, svc)
}
```

Hàm `run` trả về `error`, nên mọi lỗi khởi tạo được báo về `main` và in ra đầy đủ. `defer db.Close()` đóng connection pool khi chương trình thoát. Thứ tự lắp ráp thể hiện đồ thị phụ thuộc: config trước, database kế tiếp, repository dùng database, service dùng repository, và HTTP server dùng service.

Tránh biến global kiểu `var DB *sql.DB` khởi tạo trong `init()`. Lý do: không test được khi không có database, không thấy được phụ thuộc khi đọc chữ ký hàm, và lỗi khởi tạo không có đường báo về. Biến global cũng làm hai test chạy song song có thể ghi đè trạng thái của nhau.

## 9. Build constraint, embed, generate

```go
//go:build linux && !integration

package sys
```

Dòng `//go:build` quyết định file có được biên dịch hay không. Điều kiện trên nghĩa là chỉ biên dịch trên Linux và khi không đặt tag `integration`. Tag tuỳ chỉnh được truyền bằng `go test -tags integration`. Cú pháp này phải đứng ngay đầu file, trước `package`, và sau nó phải có một dòng trống.

```go
import "embed"

//go:embed templates/*.html
var templates embed.FS // nhúng các file vào binary khi build

//go:generate stringer -type=Color
type Color int
```

`go:embed` đưa nội dung file vào binary, nên chương trình không cần đọc file từ đĩa lúc chạy. Hữu ích cho template, file tĩnh và migration. `go:generate` không tự chạy khi build; nó là chỉ dẫn để chạy `go generate ./...` khi cần sinh code, như `stringer` tạo method `String()` cho kiểu enum.

Không có khoảng trắng sau `//` trong các directive này. `//go:build` và `//go:embed` bị toolchain bỏ qua nếu có khoảng trắng.

## 10. Câu hỏi phỏng vấn

> [!question]- Xử lý import cycle như thế nào?
> Đảo phụ thuộc bằng interface khai báo ở phía dùng, tách kiểu chung ra package thứ ba mà cả hai cùng import, hoặc gộp hai package nếu chúng thật sự là một khái niệm. Không nên giải quyết bằng cách copy code.

> [!question]- `internal` dùng để làm gì?
> Cho phép chia dự án thành nhiều package mà không biến chúng thành API công khai. Toolchain chặn module khác import, nên bạn có thể đổi code bên trong mà không lo phá tương thích với bên ngoài.

> [!question]- Interface repository nên đặt ở đâu?
> Trong package của service dùng nó, không đặt cạnh cài đặt. Như vậy core không phải import adapter, và phụ thuộc đi đúng hướng vào trong.

> [!question]- Vì sao tránh package `utils`?
> Không có ranh giới, nên mọi thứ tiện tay đều được thêm vào. Package hút hết hàm và kiểu, dễ tạo import vòng khi các phần khác nhau cùng import nó, và người đọc không biết tìm gì ở đó.

> [!question]- Vì sao `init()` nên ít việc?
> Lỗi trong `init()` không có đường báo về `main` để in đẹp, nên hàm không trả được `error`. Hàm này cũng chạy trước khi `main` bắt đầu, nên test khó kiểm soát thứ tự và trạng thái. Đưa việc khởi tạo vào hàm có chữ ký rõ ràng như `run() error` tốt hơn.

## Tham khảo

- [Organizing a Go module](https://go.dev/doc/modules/layout)
- [Blog: Package names](https://go.dev/blog/package-names)
- [Code Review Comments](https://go.dev/wiki/CodeReviewComments)
- [Go spec: Program initialization and package initialization](https://go.dev/ref/spec#Package_initialization)

**Bài trước:** [Scheduler và GC](13-scheduler-memory-gc.md) · **Bài tiếp:** [Testing](15-testing.md)
