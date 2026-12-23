---
title: "Go: những thay đổi từ 1.21 đến 1.27"
status: done
---

# Go: những thay đổi từ 1.21 đến 1.27

> [!summary] Tóm tắt 30 giây
> - Go ra bản lớn mỗi 6 tháng (khoảng tháng 2 và tháng 8), giữ **lời hứa tương thích Go 1**.
> - Tháng 12/2026: mới nhất là **1.27** (19/08/2026); còn được hỗ trợ: 1.27 và 1.26.
> - Mốc đáng nhớ: **1.22** biến vòng lặp và router mới, **1.23** iterator, **1.24** Swiss map, **1.25** `WaitGroup.Go` và `GOMAXPROCS` theo container, **1.26** Green Tea GC, **1.27** generic method và `json/v2`.
> - Tính năng ngôn ngữ chỉ bật khi dòng `go` trong `go.mod` đủ cao.

## Mục lục

- [1. Bảng tổng quan](#1-bảng-tổng-quan)
- [2. Go 1.21](#2-go-121)
- [3. Go 1.22](#3-go-122)
- [4. Go 1.23](#4-go-123)
- [5. Go 1.24](#5-go-124)
- [6. Go 1.25](#6-go-125)
- [7. Go 1.26](#7-go-126)
- [8. Go 1.27](#8-go-127)
- [9. Cách nâng cấp](#9-cách-nâng-cấp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bảng tổng quan

| Phiên bản | Phát hành | Ngôn ngữ | Runtime / công cụ nổi bật |
|---|---|---|---|
| 1.21 | 08/2023 | `min`, `max`, `clear` | `slices`, `maps`, `cmp`, `slog`, quản lý toolchain |
| 1.22 | 02/2024 | biến vòng lặp mỗi lần lặp, `range` số nguyên | router `ServeMux` mới, `math/rand/v2` |
| 1.23 | 08/2024 | range-over-func | `iter`, `unique`, timer thu hồi được |
| 1.24 | 02/2025 | generic type alias | Swiss map, `tool` directive, `B.Loop`, `weak`, `os.Root` |
| 1.25 | 08/2025 | không đổi | `WaitGroup.Go`, `synctest`, GOMAXPROCS theo cgroup |
| 1.26 | 02/2026 | `new(expr)`, constraint tự tham chiếu | Green Tea GC mặc định, `go fix` mới, `errors.AsType` |
| 1.27 | 08/2026 | generic method | `json/v2`, `uuid`, `crypto/mldsa`, profile goroutine leak |

## 2. Go 1.21

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	m := map[string]int{"a": 1}
	clear(m)
	fmt.Println(len(m), min(2.5, 1), max("a", "b")) // 0 1 b
	s := []int{3, 1, 2}
	slices.Sort(s)
	fmt.Println(s) // [1 2 3]
}
```

Thêm `context.WithoutCancel`, `AfterFunc`, `sync.OnceFunc/OnceValue`, PGO chính thức.

## 3. Go 1.22

```go
for i := range 10 { ... }                 // range số nguyên
mux.HandleFunc("GET /users/{id}", h)      // method + path parameter
```

Mỗi vòng lặp có biến riêng ([chi tiết](03-control-flow-defer.md#4-biến-vòng-lặp-từ-go-122)). `cmp.Or`, `reflect.TypeFor`.

## 4. Go 1.23

```go
for k := range maps.Keys(m) { ... }       // iterator
```

- Package `iter`; hàm iterator trong `slices`, `maps`.
- `time.Timer`/`Ticker` không còn tham chiếu được GC thu hồi dù chưa `Stop`; channel của timer thành unbuffered.
- `unique.Make` để intern giá trị.

## 5. Go 1.24

- Map dựng lại trên **Swiss Table**, nhanh và gọn hơn.
- Generic type alias: `type Set[T comparable] = map[T]struct{}`.
- `tool` directive trong `go.mod` thay cho file `tools.go`: `go get -tool ...`, `go tool <tên>`.
- `testing.B.Loop`, `T.Context`, `T.Chdir`.
- `json` tag `omitzero`; `strings.SplitSeq`, `Lines`, `FieldsSeq`.
- `weak`, `runtime.AddCleanup`, `os.Root` (truy cập file không thoát khỏi thư mục), hỗ trợ FIPS 140-3.

## 6. Go 1.25

- Không đổi ngôn ngữ.
- `sync.WaitGroup.Go`.
- `testing/synctest` chính thức.
- `GOMAXPROCS` theo CPU limit của cgroup và tự cập nhật.
- Thử nghiệm: Green Tea GC (`GOEXPERIMENT=greenteagc`), `encoding/json/v2` (`GOEXPERIMENT=jsonv2`).
- `runtime/trace.FlightRecorder`, `net/http.CrossOriginProtection` (chống CSRF).
- `go.mod` có directive `ignore`; `go vet` thêm analyzer `waitgroup`, `hostport`.
- Sửa lỗi compiler 1.21–1.24 trì hoãn nil check: code dùng kết quả trước khi kiểm tra `err` nay panic đúng chỗ.

```go
var wg sync.WaitGroup
for _, url := range urls {
	wg.Go(func() { fetch(url) })
}
wg.Wait()
```

## 7. Go 1.26

Ngôn ngữ:

```go
age := new(30)                        // *int trỏ tới 30
p := Person{Age: new(yearsSince(born))}

type Adder[A Adder[A]] interface {    // constraint tự tham chiếu
	Add(A) A
}
```

- **Green Tea GC** bật mặc định (tắt bằng `GOEXPERIMENT=nogreenteagc` lúc build).
- `go fix` viết lại, chứa các "modernizer" và inliner theo `//go:fix inline`.
- `go mod init` ghi `go 1.25.0` (thấp hơn một bản).
- `errors.AsType`, `slog.NewMultiHandler`, `testing` `ArtifactDir`.
- Cgo nhanh hơn khoảng 30%; nhiều slice được cấp trên stack hơn.
- `io.ReadAll` và `fmt.Errorf("x")` cấp phát ít hơn.
- `ServeMux` chuyển hướng thêm dấu `/` bằng 307 thay vì 301.
- `net/url.Parse` chặt hơn với dấu `:` trong host; `httputil.ReverseProxy.Director` bị deprecated, dùng `Rewrite`.
- Profile `goroutineleak` ở dạng thử nghiệm.

## 8. Go 1.27

Ngôn ngữ:

```go
// Generic method (interface method vẫn không được có type parameter)
func (r *Rand) N[Int intType](n Int) Int

// Key trong struct literal có thể là field được promote (mọi field selector hợp lệ)
// Suy luận kiểu cho hàm generic ở mọi ngữ cảnh gán/chuyển sang kiểu hàm khớp
```

Runtime và công cụ:

- Profile **goroutine leak** chính thức (`/debug/pprof/goroutineleak`).
- Cấp phát object nhỏ (< 80 byte) rẻ hơn tới 30% nhờ allocator theo kích thước.
- Traceback kèm goroutine label.
- Bỏ `GODEBUG=asynctimerchan`: channel của `time` luôn unbuffered.
- `go mod tidy` gom `require` thành tối đa hai khối; `go test` chạy thêm vet check `stdversion`; `go vet` cảnh báo `%w` với con trỏ `*E` khi `E` implement `error`.
- macOS cần 13 Ventura trở lên.

Stdlib:

- `encoding/json/v2`, `encoding/json/jsontext`; `encoding/json` chạy trên lõi v2.
- Package `uuid`; `crypto/mldsa` (chữ ký hậu lượng tử).
- `strings.CutLast`, `bytes.CutLast`, `url.Values.Clone`, `synctest.Sleep`, `httptest.NewTestServer`.
- Thử nghiệm: `simd`.

## 9. Cách nâng cấp

```bash
go get go@1.27 toolchain@go1.27.5
go mod tidy
go fix ./...      # 1.26+: hiện đại hoá tự động, xem diff trước khi commit
go vet ./...
go test -race ./...
```

`GODEBUG` cho phép giữ hành vi cũ tạm thời khi một thay đổi làm hỏng chương trình; giá trị mặc định phụ thuộc dòng `go` của module chính. Một số công tắc bị bỏ hẳn sau vài bản.

> [!tip]
> Đọc release notes của **mọi** bản bạn nhảy qua, không chỉ bản đích.

## 10. Câu hỏi phỏng vấn

> [!question]- Nâng Go có phá code cũ không?
> Hiếm. Có lời hứa tương thích Go 1; thay đổi ngữ nghĩa (như biến vòng lặp) được gate theo dòng `go` trong `go.mod`.

> [!question]- Tính năng nào gần đây ảnh hưởng nhất tới service chạy trong Kubernetes?
> GOMAXPROCS theo cgroup (1.25), Green Tea GC (1.26), và `GOMEMLIMIT` (1.19).

## Tham khảo

- [Release History](https://go.dev/doc/devel/release)
- [Go 1.21](https://go.dev/doc/go1.21) · [1.22](https://go.dev/doc/go1.22) · [1.23](https://go.dev/doc/go1.23) · [1.24](https://go.dev/doc/go1.24) · [1.25](https://go.dev/doc/go1.25) · [1.26](https://go.dev/doc/go1.26) · [1.27](https://go.dev/doc/go1.27)
- [Go, Backwards Compatibility, and GODEBUG](https://go.dev/doc/godebug)

**Bài trước:** [Thư viện chuẩn](16-standard-library.md) · **Bài tiếp:** [Câu hỏi phỏng vấn](18-interview-questions.md)
