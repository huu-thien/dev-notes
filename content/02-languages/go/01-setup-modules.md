---
title: "Go: cài đặt, go mod và toolchain"
status: done
---

# Go: cài đặt, go mod và toolchain

> [!summary] Tóm tắt
> - Go là ngôn ngữ **static typed**, biên dịch ra **một file binary native** có nhúng runtime (scheduler, garbage collector). Máy chạy binary không cần cài Go.
> - **Module** là đơn vị quản lý dependency, khai báo bằng `go.mod`. `go.sum` lưu checksum của nội dung module, không phải danh sách version đã khoá.
> - Version dependency được chọn theo **Minimal Version Selection (MVS)**: lấy bản **thấp nhất thoả mãn mọi yêu cầu**, nên build lặp lại được mà không cần lock file.
> - Từ Go 1.21, dòng `go` trong `go.mod` là **yêu cầu tối thiểu** với toolchain. Nếu máy đang dùng toolchain cũ hơn, lệnh `go` có thể tự tải toolchain mới hơn (`GOTOOLCHAIN=auto`).

## Mục lục

- [1. Go khác gì JavaScript và C#](#1-go-khác-gì-javascript-và-c)
- [2. Cài đặt và biến môi trường](#2-cài-đặt-và-biến-môi-trường)
- [3. Chương trình đầu tiên và thứ tự khởi tạo](#3-chương-trình-đầu-tiên-và-thứ-tự-khởi-tạo)
- [4. Module và go.mod](#4-module-và-gomod)
- [5. Quản lý dependency và MVS](#5-quản-lý-dependency-và-mvs)
- [6. Phiên bản và toolchain](#6-phiên-bản-và-toolchain)
- [7. Các lệnh hay dùng](#7-các-lệnh-hay-dùng)
- [8. Build và cross-compile](#8-build-và-cross-compile)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Go khác gì JavaScript và C#

Go được thiết kế cho codebase lớn có nhiều người cùng sửa: build phải nhanh, binary phải dễ triển khai, và code của người khác phải đọc hiểu được mà không cần học nhiều cú pháp. Đó là lý do ngôn ngữ cố tình ít tính năng.

| | JavaScript / TypeScript | C# (.NET) | Go |
|---|---|---|---|
| Chạy trên | Engine (V8) + runtime | CLR (JIT) hoặc Native AOT | Binary native, runtime được link vào trong file |
| Kiểu | Dynamic (JS), structural (TS, bị xoá lúc chạy) | Static, nominal | Static; interface là **structural** và tồn tại lúc chạy |
| Đồng thời | Event loop trên một thread | Thread pool + `async`/`await` | **Goroutine** được scheduler của runtime quản lý + channel |
| Lỗi | `throw` / `try` | Exception | **Giá trị** kiểu `error` được trả về |
| Inheritance | Prototype / class | Class | Không có, dùng composition và embedding |
| Bộ nhớ | GC | GC theo thế hệ | GC concurrent, không chia thế hệ |

Hệ quả thực tế của việc không có inheritance và không có overload: một hàm chỉ có một chữ ký, và đọc một lời gọi là biết ngay nó gọi gì. Hệ quả của việc lỗi là giá trị: đường lỗi nằm ngay trong code, không có luồng nhảy ẩn lên tầng trên như exception. Cái giá là code lặp `if err != nil` nhiều hơn ([bài error handling](09-error-handling.md)).

## 2. Cài đặt và biến môi trường

Tải bộ cài tại [go.dev/dl](https://go.dev/dl/), hoặc dùng package manager (`winget install GoLang.Go` trên Windows, `brew install go` trên macOS). Editor phổ biến là VS Code với extension Go (dùng language server `gopls`), hoặc GoLand.

```bash
go version   # phiên bản toolchain đang chạy
go env       # toàn bộ biến môi trường mà lệnh go đang dùng
```

Chính sách hỗ trợ: mỗi bản lớn (1.N) được vá lỗi cho tới khi có **hai** bản lớn mới hơn ra đời. Đối chiếu [trang release](https://go.dev/doc/devel/release) ngày 24/12/2026: hai bản còn hỗ trợ là **Go 1.27** (phát hành 19/08/2026) và **Go 1.26** (phát hành 10/02/2026). Go 1.25 và cũ hơn đã hết hỗ trợ.

Các biến quan trọng và vai trò của chúng:

| Biến | Ý nghĩa |
|---|---|
| `GOROOT` | Nơi cài Go: compiler, stdlib, công cụ |
| `GOPATH` | Gốc của thư mục làm việc, mặc định `~/go`; chứa module cache và `bin` |
| `GOBIN` | Nơi `go install` đặt binary, mặc định `$GOPATH/bin` |
| `GOMODCACHE` | Cache mã nguồn dependency đã tải, mỗi version một thư mục bất biến |
| `GOCACHE` | Cache kết quả build và test; build lại chỉ biên dịch package thay đổi |
| `GOPROXY` | Nơi tải module, mặc định `https://proxy.golang.org,direct` |
| `GOPRIVATE` | Module khớp mẫu này không đi qua proxy và checksum database công khai |

Với `GOPROXY`, nếu proxy công khai không truy cập được (mạng nội bộ, CI bị giới hạn), có thể đặt `GOPROXY` về proxy nội bộ hoặc dùng `go mod vendor` để commit dependency vào repo. Binary build ra không phụ thuộc vào mạng, chỉ quá trình build cần mạng.

> [!note] GOPATH mode là chuyện cũ
> Trước Go 1.11, mọi code phải nằm trong `$GOPATH/src`, và không có khái niệm version cho dependency. Module được thêm vào để giải quyết cả hai vấn đề. Với module, project đặt ở đâu cũng được.

## 3. Chương trình đầu tiên và thứ tự khởi tạo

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
go run .            # build vào thư mục tạm rồi chạy, không để lại file
go build -o app .   # build ra file binary tên app trong thư mục hiện tại
```

`go run .` làm ba việc: đọc `go.mod` để biết module và dependency, biên dịch **package** ở thư mục hiện tại (mọi file `.go` trong đó), rồi link với stdlib và các dependency thành một binary tạm và chạy nó. `go build` làm hai bước đầu rồi ghi binary ra file.

Một số quy tắc mà trình biên dịch cưỡng chế:

- `package main` cùng `func main()` tạo chương trình chạy được. Package có tên khác là thư viện, không link thành binary.
- Mỗi **thư mục là một package**. Mọi file `.go` trong cùng thư mục chia sẻ phạm vi tên, không cần import lẫn nhau. Nếu `go run main.go` thay vì `go run .`, các file khác trong package sẽ không được biên dịch và báo lỗi `undefined`.
- Import thừa và biến cục bộ không dùng là **lỗi biên dịch**, không phải cảnh báo. Đây là lý do code Go hiếm khi có import rác.
- Dấu `{` phải nằm cùng dòng với `if`, `for`, `func`. Lexer tự chèn `;` ở cuối dòng nếu dòng đó có thể kết thúc câu lệnh, nên `{` xuống dòng sẽ tạo ra `if` trống theo sau bởi một khối.
- `gofmt` quyết định định dạng (thụt bằng tab), nên không có tranh cãi về style.

### Thứ tự khởi tạo

Khi chương trình chạy, runtime khởi tạo theo thứ tự cố định:

```mermaid
flowchart LR
    A["Package được import<br/>(recursion, mỗi package một lần)"] --> B["Biến cấp package<br/>(theo thứ tự phụ thuộc)"]
    B --> C["Các hàm init()<br/>(theo thứ tự xuất hiện)"]
    C --> D["main.main()"]
```

Package phụ thuộc được khởi tạo trước. Trong cùng một package, biến được khởi tạo theo **phụ thuộc dữ liệu**, không theo thứ tự viết trong file: biến `greeting` phụ thuộc vào `build()`, nên `build()` chạy trước khi gán.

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

Một file có thể chứa nhiều `init()`, và chúng không gọi tay được. Điều này rất hữu ích cho việc đăng ký (ví dụ driver database đăng ký chính nó bằng `init`), nhưng nguy hiểm khi `init` mở kết nối hay đọc config: lỗi xảy ra trước `main`, không có `error` để trả về, và test khó cô lập. Ưu tiên truyền dependency qua hàm khởi tạo tường minh.

## 4. Module và go.mod

- **Module**: cây thư mục có `go.mod` ở gốc, được đánh version và phát hành cùng nhau.
- **Package**: một thư mục trong module. Import path bằng module path cộng đường dẫn thư mục.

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
| `go` | Phiên bản Go **tối thiểu**. Đồng thời bật ngữ nghĩa ngôn ngữ tương ứng (ví dụ biến vòng lặp, xem [bài control flow](03-control-flow-defer.md)) |
| `toolchain` | Toolchain đề xuất khi làm việc trong module này |
| `require` | Dependency và version tối thiểu. `// indirect`: module chính không import trực tiếp |
| `replace` | Thay module bằng nguồn khác (thư mục local, fork). Chỉ có hiệu lực ở module chính, không lan sang module dùng nó |
| `exclude` | Cấm một version cụ thể |
| `retract` | Tác giả thu hồi version đã phát hành có lỗi nghiêm trọng |
| `tool` | (từ Go 1.24) Khai báo công cụ dùng trong dự án, chạy bằng `go tool <tên>` |

### go.sum không phải lock file

`go.sum` chứa hash của nội dung module (zip) và hash của `go.mod` của từng version. Khi tải về, `go` tính lại hash và so sánh; sai khác nghĩa là nội dung đã bị tráo đổi, và build dừng lại. Đây là kiểm tra **tính toàn vẹn**, không quyết định version nào được dùng. Version được chọn đã được xác định bởi các `require` trong `go.mod`.

## 5. Quản lý dependency và MVS

Đây là chỗ khác biệt lớn nhất so với npm. Giả sử module ứng dụng `app` cần hai thư viện:

```mermaid
flowchart LR
  App --> A["A v1.2"]
  App --> B["B v1.0"]
  A -->|cần| C3["C v1.3"]
  B -->|cần| C5["C v1.5<br/>được chọn"]
  C9["C v1.9<br/>đã phát hành, không dùng"]
```

Quy trình của MVS:

1. Đọc `require` của mọi module trong đồ thị. Tập hợp các yêu cầu cho C là `{v1.3, v1.5}`.
2. Chọn **version lớn nhất trong các yêu cầu tối thiểu**: `v1.5`.
3. Không tự nâng lên `v1.9` dù nó đã phát hành.

Kết quả: build dùng C v1.5. Nếu `A` sau này nâng yêu cầu lên `C v1.6`, build sẽ dùng `v1.6` ngay, vì đó là `require` mới. Nhưng nếu không ai sửa `go.mod`, build luôn cho cùng một kết quả, trên mọi máy, mà không cần lock file.

So với npm, nơi `^1.2.0` cho phép npm chọn bản mới nhất trong khoảng khi cài lần đầu, MVS không có range. Đổi lại, nâng dependency là thao tác chủ động (`go get`), và không thể có hai version minor của cùng một module trong một build.

### Semantic import versioning

Khi major version ≥ 2, module path phải có hậu tố `/vN`. Nhờ vậy v1 và v2 là hai module khác nhau và có thể dùng song song trong cùng một build:

```go
import (
	"github.com/jackc/pgx/v5"
	"github.com/go-chi/chi/v5"
)
```

Quy tắc này cho phép phá vỡ API mà không buộc mọi caller phải nâng cùng lúc: caller dùng v1 vẫn chạy, caller mới dùng v2.

Lệnh quản lý thường dùng:

```bash
go get github.com/gin-gonic/gin@latest   # thêm hoặc đổi version
go get github.com/gin-gonic/gin@v1.11.0  # version cụ thể
go get -u ./...                          # nâng cả dependency gián tiếp (cẩn thận)
go get example.com/lib@none              # gỡ
go mod tidy                              # đồng bộ go.mod/go.sum với import thật trong code
go list -m -u all                        # xem các module có bản mới hơn
go mod why -m golang.org/x/sys           # vì sao module này có mặt trong build
go mod vendor                            # chép dependency vào ./vendor
go install golang.org/x/tools/gopls@latest  # cài CLI, không ghi vào go.mod của project
```

> [!tip] Làm việc với nhiều module cùng lúc
> Thay vì thêm `replace` tạm rồi quên xoá, dùng **workspace**: `go work init ./app ./lib` tạo `go.work`. Workspace chỉ có hiệu lực trên máy đang làm việc. Thường không commit `go.work`, trừ khi cả repo được thiết kế quanh nó.

## 6. Phiên bản và toolchain

Từ Go 1.21, mỗi lệnh `go` làm việc trong một module theo quy trình sau:

1. Đọc dòng `go` và `toolchain` trong `go.mod`.
2. Nếu version toolchain đang chạy đủ mới, dùng nó.
3. Nếu không, và `GOTOOLCHAIN=auto` (mặc định), tải đúng toolchain đó về module cache rồi chạy lại lệnh bằng bản mới.

Các giá trị `GOTOOLCHAIN` thường gặp:

- `auto` (mặc định): tự tải toolchain khi module yêu cầu.
- `local`: chỉ dùng bản đã cài. Thiếu thì báo lỗi, phù hợp cho CI cần kiểm soát chính xác.
- `go1.27.5`: ép dùng đúng bản này.

```bash
go get go@1.27          # nâng dòng go trong go.mod
go get toolchain@go1.27.5
```

Dòng `go` còn là **công tắc ngữ nghĩa** của ngôn ngữ. Ví dụ, biến vòng lặp được tạo mới cho mỗi lần lặp chỉ bật khi module khai báo `go 1.22` trở lên, dù bạn build bằng toolchain 1.27. Code cũ không bị đổi hành vi khi nâng toolchain.

Từ Go 1.26, `go mod init` ghi dòng `go` thấp hơn toolchain một bậc. Theo [release notes 1.26](https://go.dev/doc/go1.26), toolchain 1.26 tạo `go.mod` với `go 1.25.0`, để module đó vẫn build được với cả hai bản đang hỗ trợ. Muốn ghi version khác, chạy `go get go@1.26` sau khi init.

## 7. Các lệnh hay dùng

| Lệnh | Việc | Tương đương gần đúng |
|---|---|---|
| `go run .` | Build và chạy | `node app.js`, `dotnet run` |
| `go build ./...` | Build mọi package | `dotnet build`, `tsc` |
| `go test ./...` | Chạy test | `dotnet test`, `npm test` |
| `go fmt ./...` | Định dạng theo `gofmt` | Prettier |
| `go vet ./...` | Phân tích tĩnh, bắt lỗi hay gặp (format sai với `Printf`, copy lock…) | ESLint, Roslyn analyzers |
| `go fix ./...` | Hiện đại hoá code và API. Từ Go 1.26, lệnh này được viết lại và chạy trên cùng framework phân tích với `go vet` | codemod |
| `go doc strings.Builder` | Xem tài liệu ngay trong terminal | |
| `go generate ./...` | Chạy các lệnh `//go:generate` | Source generator |
| `go clean -cache -testcache` | Xoá cache build và test | |

`./...` nghĩa là "thư mục này và mọi thư mục con".

Linter ngoài phổ biến: `golangci-lint` (gộp nhiều linter), `staticcheck`, và `govulncheck`. Điểm khác của `govulncheck` là nó chỉ báo lỗ hổng khi **hàm có lỗ hổng thực sự được code của bạn gọi tới**, nên ít báo động giả hơn quét theo tên package.

## 8. Build và cross-compile

Go cross-compile mà không cần toolchain riêng cho từng nền tảng, vì compiler của Go hỗ trợ nhiều cặp `GOOS`/`GOARCH` sẵn:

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
| `CGO_ENABLED=0` | Không link với C. Binary tĩnh, chạy được trong image `scratch` hoặc distroless. Khi bật cgo, `net` và `os/user` có thể dùng thư viện hệ thống, và cross-compile thường phải có toolchain C cho nền tảng đích |
| `-ldflags="-s -w"` | Bỏ symbol table và DWARF, giảm kích thước binary. Mất khả năng debug bằng symbol |
| `-X pkg.var=value` | Gán giá trị cho biến `string` cấp package lúc link. Chỉ hoạt động với biến kiểu string, chưa khởi tạo |
| `-trimpath` | Bỏ đường dẫn tuyệt đối của máy build khỏi stack trace và binary, giúp build tái lập |
| `-race` | Bật race detector. Cần cgo, chậm hơn và tốn bộ nhớ hơn |
| `-tags integration` | Bật các file có dòng `//go:build integration` |

Dockerfile nhiều tầng, tách build khỏi runtime:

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

Thứ tự `COPY go.mod go.sum` rồi mới `COPY . .` là có chủ đích: Docker chỉ chạy lại `go mod download` khi `go.mod` hoặc `go.sum` đổi, nên thay đổi code thông thường không phải tải lại dependency.

## 9. Lỗi thường gặp

| ❌ | ✅ | Vì sao |
|---|---|---|
| `go run main.go` khi package có nhiều file | `go run .` | Chỉ liệt kê `main.go` thì các file khác không được biên dịch |
| `go get -u` để cài một thư viện | `go get path@latest` | `-u` còn nâng luôn các dependency gián tiếp, có thể làm đổi hành vi không liên quan |
| `go get` để cài CLI tool | `go install path@version` | `go get` quản lý dependency trong `go.mod`; `go install` cài binary ra `GOBIN` |
| Commit `replace` trỏ thư mục local | Dùng `go.work` | `replace` đường dẫn máy cá nhân làm máy khác và CI hỏng |
| Không commit `go.sum` | Commit cả `go.mod` và `go.sum` | Thiếu `go.sum`, build vẫn chạy nhưng không kiểm tra được tính toàn vẹn |

## 10. Câu hỏi phỏng vấn

> [!question]- go.sum có phải lock file không?
> Không. Nó lưu checksum để xác minh nội dung đã tải. Version được chọn được quyết định bởi các `require` trong `go.mod` (của module chính và các dependency) theo MVS.

> [!question]- MVS khác cách npm giải version thế nào?
> npm chọn bản mới nhất thoả range khi cài lần đầu, nên cần lock file để tái lập. MVS chọn version cao nhất trong các **mức tối thiểu** đã khai báo, không chọn bản mới nhất có thể. Kết quả tất định mà không cần lock file, và version chỉ tăng khi có `require` mới.

> [!question]- Vì sao binary Go không cần cài runtime?
> Runtime (scheduler, GC, quản lý stack, map, channel) được link thẳng vào binary. Đổi lại, binary tối thiểu vài MB, và mỗi binary mang một bản runtime riêng.

> [!question]- `internal/` và `vendor/` để làm gì?
> `internal/` giới hạn quyền import: package trong `a/internal/x` chỉ được import từ cây thư mục gốc `a/`, và compiler cưỡng chế điều này. `vendor/` chứa bản sao dependency trong repo để build không cần mạng; `go` dùng nó khi có `vendor/modules.txt` khớp với `go.mod`.

## Tham khảo

- [Cài đặt Go](https://go.dev/doc/install)
- [Go Modules Reference](https://go.dev/ref/mod)
- [Go Toolchains](https://go.dev/doc/toolchain)
- [Release History](https://go.dev/doc/devel/release)
- [Go 1.26 Release Notes](https://go.dev/doc/go1.26)

**Bài tiếp:** [Cú pháp và kiểu dữ liệu](02-syntax-types.md)
