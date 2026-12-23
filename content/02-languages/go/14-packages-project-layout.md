---
title: "Go: package, tổ chức dự án và Clean Architecture"
status: done
---

# Go: package, tổ chức dự án và Clean Architecture

> [!summary] Tóm tắt 30 giây
> - Một thư mục = một package. Export bằng chữ hoa. **Cấm import vòng**.
> - `cmd/` chứa điểm vào, `internal/` chứa code không cho module ngoài import. Bắt đầu phẳng, tách khi cần.
> - Đặt tên package theo **thứ nó cung cấp** (`user`, `postgres`), không đặt `utils`, `common`.
> - Clean Architecture: phụ thuộc **hướng vào trong**; interface khai báo ở phía dùng; lắp ráp ở `main`.

## Mục lục

- [1. Package](#1-package)
- [2. Import](#2-import)
- [3. Đặt tên](#3-đặt-tên)
- [4. internal và import vòng](#4-internal-và-import-vòng)
- [5. Bố cục dự án](#5-bố-cục-dự-án)
- [6. Clean Architecture](#6-clean-architecture)
- [7. Ví dụ đầy đủ](#7-ví-dụ-đầy-đủ)
- [8. Dependency injection](#8-dependency-injection)
- [9. Build constraint, embed, generate](#9-build-constraint-embed-generate)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Package

- Mọi file trong thư mục khai báo cùng tên `package` (ngoại lệ: file test có thể dùng `xxx_test`).
- Tên viết hoa = export; chữ thường = nội bộ package.
- Doc comment đặt ngay trên khai báo, bắt đầu bằng tên đối tượng; comment package đặt trên dòng `package`.

```go
// Package money xử lý số tiền theo đơn vị nhỏ nhất.
package money

// Amount là số tiền tính bằng đồng.
type Amount int64

// Add cộng hai số tiền.
func (a Amount) Add(b Amount) Amount { return a + b }
```

## 2. Import

```go
import (
	"context" // stdlib
	"fmt"

	"github.com/acme/shop/internal/user" // module của mình
	pg "github.com/acme/shop/internal/postgres" // alias
	_ "github.com/jackc/pgx/v5/stdlib"   // chỉ lấy side effect: init() đăng ký driver
)
```

`goimports` / gopls tự thêm và xoá import. Tránh dot import (`. "pkg"`).

## 3. Đặt tên

| ❌ | ✅ | Vì sao |
|---|---|---|
| `package utils`, `helpers`, `common` | `package slug`, `retry` | Tên phải nói nội dung |
| `user.UserService` | `user.Service` | Người dùng đã viết `user.` |
| `http_client`, `userService` | `httpclient` | Tên package: chữ thường, liền |
| `models/`, `controllers/`, `services/` chứa mọi thứ | gói theo domain: `user/`, `order/` | Giảm phụ thuộc chéo, thay đổi gọn một chỗ |

Tên file: chữ thường, gạch dưới (`user_handler.go`). Hậu tố `_test`, `_linux`, `_amd64` có ý nghĩa đặc biệt với toolchain.

## 4. internal và import vòng

`a/b/internal/c` chỉ import được bởi code nằm dưới `a/b/`. Compiler cưỡng chế.

Import vòng (`a` import `b`, `b` import `a`) là lỗi biên dịch. Cách gỡ:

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

`user` khai báo interface nó cần, `order` cài đặt, `main` nối lại. Cách khác: tách kiểu chung sang package thứ ba, hoặc gộp hai package nếu chúng thật sự là một.

## 5. Bố cục dự án

Dự án nhỏ, đủ dùng:

```
go-backend/
├── go.mod
├── main.go
├── user_handler.go
└── user_service.go
```

Dự án lớn hơn:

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

Không có bố cục "chính thức" bắt buộc; hướng dẫn chính thức chỉ nói về `cmd/` và `internal/`. Thư mục `pkg/` là thói quen của một số dự án, không cần thiết.

## 6. Clean Architecture

Tư tưởng: **phụ thuộc đi vào trong**, core không phụ thuộc framework hay database.

```mermaid
flowchart TB
  H["Handler (HTTP)<br/>chuyển request, response"] --> S["Service (nghiệp vụ)<br/>không biết HTTP hay SQL"]
  S -->|qua interface| R["Repository (dữ liệu)<br/>SQL, cache"]
  R --> DB[(Database)]
```

Luồng **gọi** đi từ trên xuống, nhưng phụ thuộc **mã nguồn** của repository lại trỏ ngược vào core (dependency inversion):

```mermaid
flowchart LR
    H["httpapi"] --> S["user (Service + interface Repository)"]
    P["postgres"] --> S
    Main["cmd/api"] --> H
    Main --> P
    Main --> S
```

Lợi ích: đổi DB không sửa service; test service không cần HTTP server hay DB; ranh giới rõ khi code lớn. Cái giá: nhiều file và chuyển đổi kiểu; CRUD đơn giản không cần đủ tầng.

## 7. Ví dụ đầy đủ

Viết gọn một file để chạy được; trong dự án thật, mỗi khối là một package.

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

Kết quả:

```
200 {"id":1,"name":"Thien"}
404 not found
400 invalid id
```

Bản dùng Gin của cùng API có ở [bài stdlib và HTTP](16-standard-library.md#7-rest-api-với-gin).

## 8. Dependency injection

Truyền dependency qua **constructor**, lắp ráp thủ công trong `main`. Không cần container như ASP.NET Core; dự án rất lớn có thể dùng công cụ sinh code (`google/wire`, đã ngừng phát triển tính năng mới) hoặc container runtime (`uber-go/fx`).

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

Tránh biến global kiểu `var DB *sql.DB` và khởi tạo trong `init()`: khó test, khó thấy phụ thuộc.

## 9. Build constraint, embed, generate

```go
//go:build linux && !integration

package sys
```

```go
import "embed"

//go:embed templates/*.html
var templates embed.FS // nhúng file vào binary

//go:generate stringer -type=Color
type Color int
```

Không có khoảng trắng sau `//` trong directive.

## 10. Câu hỏi phỏng vấn

> [!question]- Xử lý import cycle thế nào?
> Đảo phụ thuộc bằng interface ở phía dùng, tách kiểu chung, hoặc gộp package.

> [!question]- `internal` dùng làm gì?
> Cho phép chia nhiều package mà không biến chúng thành API công khai.

> [!question]- Interface repository nên đặt ở đâu?
> Cùng package với service dùng nó, không đặt cạnh cài đặt. Core không phải import adapter.

> [!question]- Vì sao tránh package `utils`?
> Không có ranh giới, hút mọi thứ, dễ tạo import vòng.

## Tham khảo

- [Organizing a Go module](https://go.dev/doc/modules/layout)
- [Blog: Package names](https://go.dev/blog/package-names)
- [Code Review Comments](https://go.dev/wiki/CodeReviewComments)

**Bài trước:** [Scheduler và GC](13-scheduler-memory-gc.md) · **Bài tiếp:** [Testing](15-testing.md)
