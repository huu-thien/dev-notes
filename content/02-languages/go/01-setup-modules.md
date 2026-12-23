---
title: "Go: cài đặt, go mod và toolchain"
status: done
---

# Go: cài đặt, go mod và toolchain

> [!summary] Tóm tắt 30 giây
> - Go là ngôn ngữ **static typed**, biên dịch ra **một file binary native**, có garbage collector. Không cần cài runtime trên máy chạy.
> - **Module** là đơn vị quản lý dependency, khai báo bằng `go.mod` (tương đương `package.json` / `.csproj`). `go.sum` lưu checksum.
> - Một lệnh `go` làm hết: build, run, test, format, vet, quản lý dependency.
> - Từ Go 1.21, dòng `go` trong `go.mod` là **yêu cầu tối thiểu**, và lệnh `go` có thể tự tải toolchain mới hơn (`GOTOOLCHAIN`).

## Mục lục

- [1. Go khác gì JavaScript và C#](#1-go-khác-gì-javascript-và-c)
- [2. Cài đặt](#2-cài-đặt)
- [3. Chương trình đầu tiên](#3-chương-trình-đầu-tiên)
- [4. Module và go.mod](#4-module-và-gomod)
- [5. Quản lý dependency](#5-quản-lý-dependency)
- [6. Phiên bản và toolchain](#6-phiên-bản-và-toolchain)
- [7. Các lệnh hay dùng](#7-các-lệnh-hay-dùng)
- [8. Build và cross-compile](#8-build-và-cross-compile)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Go khác gì JavaScript và C#

| | JavaScript / TypeScript | C# (.NET) | Go |
|---|---|---|---|
| Chạy trên | Engine (V8) + runtime | CLR (JIT) hoặc Native AOT | Binary native, runtime nhúng sẵn |
| Kiểu | Dynamic / structural (TS) | Static, nominal | Static; interface kiểu **structural** |
| Đồng thời | Event loop, một thread | Thread pool + `async`/`await` | **Goroutine** + channel |
| Lỗi | `throw` / `try` | Exception | **Trả về giá trị** `error` |
| Kế thừa | Prototype / class | Class | **Không có**, dùng composition |
| Bộ nhớ | GC | GC theo thế hệ | GC concurrent, không theo thế hệ |

Go cố tình ít tính năng: không kế thừa, không overload hàm, không tham số mặc định, không toán tử ba ngôi. Đổi lại code của mọi người trông giống nhau và biên dịch rất nhanh.

## 2. Cài đặt

Tải bộ cài tại [go.dev/dl](https://go.dev/dl/), hoặc dùng package manager (`winget install GoLang.Go`, `brew install go`). Editor phổ biến: VS Code với extension **Go** (của Go team tại Google), dùng language server `gopls`; hoặc GoLand.

```bash
go version   # phiên bản đang dùng
go env       # toàn bộ biến môi trường của Go
```

Chính sách hỗ trợ: mỗi bản lớn (1.N) được vá lỗi cho tới khi có **hai** bản lớn mới hơn. Tính đến tháng 12/2026 hai bản còn hỗ trợ là **1.27** và **1.26**; 1.25 trở về trước đã hết hỗ trợ.

| Biến | Ý nghĩa |
|---|---|
| `GOROOT` | Nơi cài Go (compiler, stdlib) |
| `GOPATH` | Thư mục làm việc của Go, mặc định `~/go`; chứa module cache và `bin` |
| `GOBIN` | Nơi `go install` đặt binary, mặc định `$GOPATH/bin` |
| `GOMODCACHE` | Cache mã nguồn dependency |
| `GOCACHE` | Cache kết quả build và test |
| `GOPROXY` | Proxy tải module, mặc định `https://proxy.golang.org,direct` |
| `GOPRIVATE` | Danh sách module riêng, không qua proxy và checksum database công khai |

> [!note] GOPATH mode là chuyện cũ
> Trước Go 1.11, code phải nằm trong `$GOPATH/src`. Với module, project đặt ở đâu cũng được.

## 3. Chương trình đầu tiên

```bash
mkdir hello && cd hello
go mod init example.com/hello
```

```go
// main.go
package main

import "fmt"

func main() {
	fmt.Println("Hello, Go") // Hello, Go
}
```

```bash
go run .            # build vào thư mục tạm rồi chạy
go build -o app .   # ra file binary
```

- `package main` + `func main()` = chương trình chạy được. Package tên khác là thư viện.
- Mỗi **thư mục là một package**; mọi file `.go` trong đó dùng chung phạm vi tên, không cần import lẫn nhau.
- Import thừa và biến cục bộ không dùng là **lỗi biên dịch**, không phải cảnh báo.
- Dấu `{` phải cùng dòng với `if`, `for`, `func`: trình phân tích tự chèn `;` ở cuối dòng.
- Định dạng code do `gofmt` quyết định (thụt bằng tab). Không tranh cãi về style.

### Thứ tự khởi tạo

```mermaid
flowchart LR
    A["Package được import<br/>(đệ quy, mỗi package một lần)"] --> B["Biến cấp package<br/>(theo thứ tự phụ thuộc)"]
    B --> C["Các hàm init()"]
    C --> D["main.main()"]
```

```go
package main

import "fmt"

var greeting = build()

func build() string {
	fmt.Println("1. biến package") // 1. biến package
	return "hi"
}

func init() {
	fmt.Println("2. init") // 2. init
}

func main() {
	fmt.Println("3. main", greeting) // 3. main hi
}
```

Một file có thể có nhiều `init()`, không gọi tay được. Hạn chế dùng cho việc có side effect (mở kết nối, đọc config) vì khó test.

## 4. Module và go.mod

- **Module**: cây thư mục có `go.mod` ở gốc, được đánh version và phát hành cùng nhau.
- **Package**: một thư mục trong module. Import path = module path + đường dẫn thư mục.

```
module github.com/acme/shop

go 1.26.0

toolchain go1.27.5

require (
	github.com/gin-gonic/gin v1.11.0
	golang.org/x/sync v0.17.0
)

require github.com/bytedance/sonic v1.14.0 // indirect

replace github.com/acme/lib => ../lib

tool golang.org/x/tools/cmd/stringer
```

| Directive | Ý nghĩa |
|---|---|
| `module` | Tên module, cũng là tiền tố import |
| `go` | Phiên bản Go **tối thiểu**; đồng thời quyết định ngữ nghĩa ngôn ngữ được bật |
| `toolchain` | Toolchain đề xuất khi làm việc trong module này |
| `require` | Dependency và version tối thiểu. `// indirect`: không được module này import trực tiếp |
| `replace` | Thay module bằng bản khác (thư mục local, fork). Chỉ có hiệu lực ở module chính |
| `exclude` | Cấm một version cụ thể |
| `retract` | Tác giả module thu hồi version đã phát hành lỗi |
| `tool` | (1.24+) Khai báo công cụ dùng trong dự án, chạy bằng `go tool <tên>` |

### go.sum không phải lock file

`go.sum` chứa hash của nội dung module để phát hiện bị tráo đổi. Version được chọn đã xác định bởi `go.mod` theo thuật toán **Minimal Version Selection (MVS)**: lấy version **cao nhất trong số các version tối thiểu được yêu cầu**, không tự nhảy lên bản mới nhất.

```mermaid
flowchart LR
  App --> A["A v1.2"]
  App --> B["B v1.0"]
  A -->|cần| C3["C v1.3"]
  B -->|cần| C5["C v1.5<br/>được chọn"]
  C9["C v1.9<br/>đã phát hành, không dùng"]
```

→ Build dùng C v1.5, dù C v1.9 đã phát hành.

So với npm: không có range `^1.2.0`, không có hai bản minor của cùng một module trong một build, kết quả build lặp lại được mà không cần lock file.

### Semantic import versioning

Major version ≥ 2 phải nằm trong import path, nên v1 và v2 là hai module khác nhau và dùng song song được:

```go
import (
	"github.com/jackc/pgx/v5"
	"github.com/go-chi/chi/v5"
)
```

## 5. Quản lý dependency

```bash
go get github.com/gin-gonic/gin@latest   # thêm hoặc đổi version
go get github.com/gin-gonic/gin@v1.11.0  # version cụ thể
go get -u ./...                          # nâng cả dependency gián tiếp
go get example.com/lib@none              # gỡ
go mod tidy                              # đồng bộ go.mod/go.sum với import thật
go list -m -u all                        # xem bản mới hơn
go mod why -m golang.org/x/sys           # vì sao module này có mặt
go mod vendor                            # chép dependency vào ./vendor
go install golang.org/x/tools/gopls@latest  # cài công cụ, không sửa go.mod
```

> [!tip] Làm việc với nhiều module cùng lúc
> Thay vì thêm `replace` tạm rồi quên xoá, dùng **workspace**: `go work init ./app ./lib` tạo `go.work`. Thường không commit `go.work` trừ khi cả repo thiết kế theo nó.

## 6. Phiên bản và toolchain

Từ Go 1.21:

- Dòng `go 1.26.0` là bắt buộc tối thiểu: toolchain cũ hơn sẽ không build module này.
- `GOTOOLCHAIN=auto` (mặc định): nếu module yêu cầu bản mới hơn bản đang cài, lệnh `go` **tự tải** toolchain đó về module cache và chạy nó.
- `GOTOOLCHAIN=local`: chỉ dùng bản đã cài, báo lỗi nếu không đủ.
- `GOTOOLCHAIN=go1.27.5`: ép dùng đúng bản này.

```bash
go get go@1.27          # nâng dòng go
go get toolchain@go1.27.5
```

Dòng `go` còn là công tắc ngữ nghĩa. Ví dụ biến vòng lặp tạo mới mỗi lần lặp chỉ áp dụng khi module khai báo `go 1.22` trở lên, dù bạn build bằng Go 1.27.

> [!note]
> Từ Go 1.26, `go mod init` ghi phiên bản thấp hơn toolchain một bậc (toolchain 1.26 ghi `go 1.25.0`) để module dùng được với cả hai bản đang hỗ trợ.

## 7. Các lệnh hay dùng

| Lệnh | Việc | Tương đương gần đúng |
|---|---|---|
| `go run .` | Build và chạy | `node app.js`, `dotnet run` |
| `go build ./...` | Build mọi package | `dotnet build`, `tsc` |
| `go test ./...` | Chạy test | `dotnet test`, `npm test` |
| `go fmt ./...` | Định dạng | Prettier |
| `go vet ./...` | Phân tích tĩnh, bắt lỗi hay gặp | ESLint, Roslyn analyzers |
| `go fix ./...` | Tự hiện đại hoá code (viết lại mạnh ở 1.26) | codemod |
| `go doc strings.Builder` | Xem tài liệu | |
| `go generate ./...` | Chạy các lệnh `//go:generate` | Source generator |
| `go clean -cache -testcache` | Xoá cache | |

`./...` nghĩa là "thư mục này và mọi thư mục con".

Linter ngoài phổ biến: `golangci-lint` (gộp nhiều linter), `staticcheck`, `govulncheck` (quét lỗ hổng theo hàm thực sự được gọi).

## 8. Build và cross-compile

```bash
GOOS=linux GOARCH=amd64 go build -o app ./cmd/api
GOOS=windows GOARCH=arm64 go build -o app.exe ./cmd/api
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=1.2.3" -o app ./cmd/api
```

PowerShell:

```powershell
$env:GOOS = 'linux'; $env:GOARCH = 'amd64'; go build -o app ./cmd/api
```

| Cờ | Tác dụng |
|---|---|
| `CGO_ENABLED=0` | Không gọi C, binary tĩnh, chạy được trong image `scratch`/distroless |
| `-ldflags="-s -w"` | Bỏ symbol table và thông tin debug, giảm kích thước |
| `-X pkg.var=value` | Gán biến string lúc link (nhúng version) |
| `-trimpath` | Bỏ đường dẫn tuyệt đối của máy build |
| `-race` | Bật race detector (cần cgo) |
| `-tags integration` | Bật file có `//go:build integration` |

Dockerfile nhiều tầng:

```dockerfile
FROM golang:1.27 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -o /app ./cmd/api

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /app /app
ENTRYPOINT ["/app"]
```

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| `go run main.go` khi package có nhiều file | `go run .` | Chỉ liệt kê `main.go` thì các file khác không được biên dịch |
| `go get -u` để cài một thư viện | `go get path@latest` | `-u` còn nâng luôn các dependency gián tiếp |
| `go get` để cài CLI tool | `go install path@version` | `go get` chỉ quản lý dependency trong `go.mod` |
| Commit `replace` trỏ thư mục local | Dùng `go.work` | Máy khác và CI sẽ hỏng |
| Không commit `go.sum` | Commit cả `go.mod` và `go.sum` | Cần để kiểm tra tính toàn vẹn |

## 10. Câu hỏi phỏng vấn

> [!question]- go.sum có phải lock file không?
> Không. Nó lưu checksum để xác minh nội dung. Version được chọn xác định bởi các `require` trong `go.mod` (của module chính và dependency) theo MVS.

> [!question]- MVS khác cách npm giải version thế nào?
> MVS chọn version cao nhất trong các **mức tối thiểu** được khai báo, không lấy bản mới nhất thoả range. Kết quả tất định mà không cần lock file, và chỉ nâng khi ai đó chủ động yêu cầu.

> [!question]- Vì sao binary Go không cần cài runtime?
> Runtime (scheduler, GC, quản lý stack) được link thẳng vào binary. Đổi lại binary tối thiểu cũng khoảng vài MB.

> [!question]- `internal/` và `vendor/` để làm gì?
> `internal/` giới hạn quyền import trong cây thư mục cha của nó (compiler cưỡng chế). `vendor/` chứa bản sao dependency để build không cần mạng.

## Tham khảo

- [Cài đặt Go](https://go.dev/doc/install)
- [Go Modules Reference](https://go.dev/ref/mod)
- [Go Toolchains](https://go.dev/doc/toolchain)
- [Release History](https://go.dev/doc/devel/release)

**Bài tiếp:** [Cú pháp và kiểu dữ liệu](02-syntax-types.md)
