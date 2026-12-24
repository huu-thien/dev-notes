---
title: "Go: những thay đổi từ 1.21 đến 1.27"
status: done
---

# Go: những thay đổi từ 1.21 đến 1.27

> [!summary] Tóm tắt
> - Go ra bản lớn mỗi 6 tháng (tháng 2 và tháng 8), và giữ **lời hứa tương thích Go 1**: code cũ thường biên dịch trên bản mới mà không sửa.
> - Mới nhất là **Go 1.27**, phát hành ngày 19/08/2026. Theo chính sách hỗ trợ trên go.dev, một bản lớn được hỗ trợ cho đến khi có hai bản lớn mới hơn, nên đến cuối tháng 12/2026, **1.27 và 1.26** được hỗ trợ; 1.25 đã hết hỗ trợ khi 1.27 phát hành.
> - Các mốc quan trọng: **1.22** biến vòng lặp mới và router mới; **1.23** range-over-func và `iter`; **1.24** Swiss map và generic type alias; **1.25** `WaitGroup.Go` và GOMAXPROCS theo cgroup; **1.26** Green Tea GC mặc định và `new(expr)`; **1.27** generic method trên kiểu cụ thể và `encoding/json/v2`.
> - Tính năng ngôn ngữ thay đổi theo dòng `go` trong `go.mod`: một module khai báo `go 1.21` sẽ không nhận các thay đổi ngữ nghĩa của 1.22 trừ khi bạn nâng dòng đó.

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

Ngày phát hành dưới đây lấy từ trang [Release History](https://go.dev/doc/devel/release). Cột "Ngôn ngữ" chỉ ghi thay đổi về cú pháp và ngữ nghĩa; mọi thứ khác nằm ở cột còn lại.

| Phiên bản | Phát hành | Ngôn ngữ | Thư viện, runtime, công cụ |
|---|---|---|---|
| 1.21 | 08/08/2023 | `min`, `max`, `clear` | `slices`, `maps`, `cmp`, `log/slog`, `sync.OnceFunc`, `context.AfterFunc`, PGO chính thức, toolchain directive |
| 1.22 | 06/02/2024 | biến vòng lặp mới mỗi lần lặp; `range` số nguyên | `ServeMux` có method và wildcard, `math/rand/v2`, `cmp.Or`, `reflect.TypeFor` |
| 1.23 | 13/08/2024 | range-over-func | package `iter`, `unique`; timer thu hồi được; channel timer không đệm |
| 1.24 | 11/02/2025 | generic type alias được hỗ trợ đầy đủ | Swiss Tables cho map, `tool` directive, `B.Loop`, `T.Context`, `omitzero`, `strings.Lines` và các hàm `Seq`, `weak`, `AddCleanup`, `os.Root` |
| 1.25 | 12/08/2025 | (không kiểm tra đầy đủ trong bài này) | `WaitGroup.Go`, `testing/synctest` chính thức, GOMAXPROCS theo cgroup; Green Tea GC và `encoding/json/v2` ở dạng thử nghiệm |
| 1.26 | 10/02/2026 | `new(expr)`; constraint tự tham chiếu | Green Tea GC mặc định, `errors.AsType`, `slog.NewMultiHandler`, redirect của `ServeMux` dùng 307 |
| 1.27 | 19/08/2026 | generic method trên kiểu cụ thể; suy luận kiểu mở rộng | `encoding/json/v2`, package `uuid`, `crypto/mldsa`, profile goroutine leak chính thức |

## 2. Go 1.21

Ngôn ngữ thêm ba builtin: `min` và `max` trả về giá trị nhỏ nhất và lớn nhất của một số đối số cố định, và `clear` xoá map hoặc đặt slice về zero value.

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

Đoạn trên đã chạy trên Go 1.25.4 và cho đúng đầu ra. Các thay đổi thư viện đáng nhớ: `slices` và `maps` cung cấp thao tác generic cho slice và map, thay cho việc viết lại vòng lặp; `cmp` định nghĩa `Ordered` và `Compare`; `log/slog` là structured logging chuẩn. Trong `context`, `WithoutCancel` tạo context giữ value nhưng không bị huỷ theo cha, và `AfterFunc` chạy một hàm khi context bị huỷ. `sync.OnceFunc`, `OnceValue` và `OnceValues` là dạng gọn của `sync.Once` để khởi tạo lười một giá trị.

PGO (profile-guided optimization) chuyển từ thử nghiệm sang sử dụng chính thức. Cờ `-pgo` mặc định là `auto`, nên nếu có file `default.pgo` trong thư mục của package `main`, toolchain dùng nó tự động. Theo release notes 1.21, các chương trình trong bộ thử nghiệm được cải thiện khoảng 2 đến 7%.

Toolchain management: lệnh `go` có thể chạy toolchain khác với toolchain đi kèm. Nếu dòng `go` hoặc directive `toolchain` trong `go.mod` yêu cầu phiên bản mới hơn, `go` tìm hoặc tải phiên bản đó. Đây là lý do một module có thể yêu cầu bản Go mới hơn mà không cần máy nhà phát triển cài trước.

## 3. Go 1.22

Hai thay đổi lớn nhất đều ảnh hưởng tới code hằng ngày.

Thứ nhất, **mỗi lần lặp của `for` có biến riêng**. Trước 1.22, mọi lần lặp dùng chung một biến, nên closure hoặc goroutine capture biến lặp sẽ thấy giá trị cuối. Từ 1.22 mỗi lần lặp có biến mới. Theo trang release 1.22, `vet` không còn báo lỗi capture biến lặp trong closure khi file yêu cầu Go 1.22 trở lên. Hành vi runtime thay đổi theo dòng `go` trong `go.mod`, nên module cũ khai báo phiên bản thấp hơn vẫn giữ ngữ nghĩa cũ. Phần này dựa trên tài liệu về GODEBUG `loopvar`, chưa mở trực tiếp trang đó trong lần kiểm tra này.

Thứ hai, `range` nhận số nguyên:

```go
for i := range 10 { // i chạy 0..9
	fmt.Println(10 - i)
}
```

`ServeMux` có method và wildcard trong pattern, đã dùng trong [bài thư viện chuẩn](16-standard-library.md):

```go
mux.HandleFunc("GET /users/{id}", h)  // method + path parameter; r.PathValue("id")
```

Registering `GET` cũng đăng ký `HEAD`. Có thể trở về hành vi cũ tạm thời bằng `GODEBUG=httpmuxgo121=1`, theo trang release 1.22.

Thêm vào thư viện: `math/rand/v2` là package `v2` đầu tiên trong stdlib, với tên gọn hơn như `IntN`, và hàm generic `rand.N` chấp nhận mọi kiểu số nguyên, kể cả `time.Duration`. `Read` không được chuyển sang v2; theo release notes, hầu hết lời gọi `Read` nên dùng `crypto/rand`. `cmp.Or` trả về giá trị khác zero đầu tiên, và `reflect.TypeFor[T]()` thay cho `reflect.TypeOf((*T)(nil)).Elem()`.

## 4. Go 1.23

**Range-over-func** là thay đổi ngôn ngữ chính: `range` nhận hàm có dạng `func(yield func() bool)`, `func(yield func(V) bool)` và `func(yield func(K, V) bool)`. Cơ chế, hợp đồng với `yield`, và cách viết pipeline được trình bày chi tiết ở [bài generics và iterator](10-generics-iterators.md).

Package `iter` định nghĩa `iter.Seq[V]` và `iter.Seq2[K, V]`, và trang pkg.go.dev xác nhận có các identifier `Seq`, `Seq2`, `Pull`, `Pull2` trong package này. Trang pkg.go.dev không hiển thị "Added in" cho từng identifier, nên phiên bản cụ thể của `Pull` được ghi là 1.23 theo kiến thức chung, chưa xác minh trực tiếp từ trang đó. Package `unique` (`unique.Make`) intern giá trị: hai handle bằng nhau khi và chỉ khi giá trị dùng để tạo chúng bằng nhau. Các hàm `slices.Chunk`, `maps.Keys` và các hàm tương tự trả về iterator.

Timer và ticker thay đổi về bộ nhớ và ngữ nghĩa, theo release notes 1.23:

- Timer và ticker không còn được chương trình tham chiếu sẽ đủ điều kiện cho GC **ngay lập tức**, dù chưa gọi `Stop`. Trước đây chúng được giữ cho đến khi hết hạn, gây leak khi tạo nhiều timer ngắn.
- Channel của timer trở thành **unbuffered** (dung lượng 0). Hệ quả là `len` và `cap` của channel timer đều trả về 0.
- Các hành vi này chỉ có khi `go.mod` khai báo từ 1.23 trở lên. GODEBUG `asynctimerchan=1` khôi phục hành vi cũ, và Go 1.27 đã bỏ hẳn tuỳ chọn này.

## 5. Go 1.24

Ngôn ngữ: generic type alias được hỗ trợ đầy đủ. Ví dụ `type Set[T comparable] = map[T]struct{}` đã dùng trong [bài generics](10-generics-iterators.md).

Runtime và map: map được dựng lại trên **Swiss Tables**, theo trang release 1.24. Kiến trúc này lưu key và value trong các nhóm kích thước cố định và dò bằng metadata, cải thiện hiệu năng tra cứu và sử dụng bộ nhớ trong nhiều trường hợp. Bạn không cần đổi code để có lợi ích này.

Công cụ và thư viện:

- `tool` directive trong `go.mod` thay cho file `tools.go` cũ: `go get -tool <pkg>` thêm công cụ vào module, và `go tool <tên>` chạy nó.
- `testing.B.Loop` thay vòng lặp `b.N` cũ, và `T.Context` cho context bị huỷ trước cleanup, như đã dùng trong bài testing.
- Tag JSON `omitzero`, đã giải thích ở [bài thư viện chuẩn](16-standard-library.md).
- `strings.Lines`, `strings.SplitSeq`, `strings.FieldsSeq` trả về iterator, nên tách chuỗi không cần cấp phát slice trung gian.
- `weak` package cho pointer yếu, `runtime.AddCleanup` cho cleanup khi object bị thu hồi, và `os.Root` để thao tác file chỉ trong một thư mục gốc.
- `testing/synctest` ở dạng thử nghiệm, phải bật bằng `GOEXPERIMENT=synctest` khi build.

## 6. Go 1.25

Trang release 1.25 không mang thay đổi ngôn ngữ đáng kể cần lưu ý trong bài này. Phần chưa kiểm tra đầy đủ là các thay đổi cú pháp nhỏ, nếu có, cần đọc trực tiếp trang release.

Các thay đổi đã xác minh:

- `sync.WaitGroup.Go` được thêm vào để khởi chạy goroutine và tự động đếm:

```go
var wg sync.WaitGroup
for _, url := range urls {
	wg.Go(func() { fetch(url) })
}
wg.Wait()
```

- `testing/synctest` chính thức, không còn là thử nghiệm. Chi tiết ở [bài testing](15-testing.md).
- Trên Linux, `GOMAXPROCS` mặc định theo CPU bandwidth limit của cgroup và tự cập nhật. Trang release nói rõ CPU request không được xét. Chi tiết ở [bài scheduler](13-scheduler-memory-gc.md).
- Green Tea GC và `encoding/json/v2` là thử nghiệm, bật bằng `GOEXPERIMENT=greenteagc` và `GOEXPERIMENT=jsonv2` khi build.
- Compiler cấp phát backing store của slice trên stack trong nhiều trường hợp hơn, theo mô tả chung của trang release. Trang này không nêu cụ thể trường hợp `make` có kích thước biến nhỏ, nên không khẳng định điều đó.

## 7. Go 1.26

Ngôn ngữ thêm hai thay đổi:

```go
age := new(30)                     // *int trỏ tới giá trị 30: new nhận một biểu thức
p := Person{Age: new(yearsSince(born))}

// Constraint tự tham chiếu: không còn bị cấm như trước
type Adder[A Adder[A]] interface {
	Add(A) A
}
```

Đoạn này không chạy được trên Go 1.25.4 đang dùng để kiểm tra. Cú pháp dựa trên trang release 1.26, nhưng chưa biên dịch thực tế trong bài này.

Các thay đổi khác đã xác minh:

- **Green Tea GC** bật mặc định. Theo release notes, GC này đã là thử nghiệm ở 1.25, và có thể tắt lúc build bằng `GOEXPERIMENT=nogreenteagc`. Chi tiết ở [bài scheduler](13-scheduler-memory-gc.md).
- `errors.AsType` là phiên bản generic, an toàn kiểu, của `errors.As`, theo trang release.
- `slog.NewMultiHandler` gửi một bản ghi tới nhiều handler.
- Redirect của `ServeMux` do thiếu dấu `/` cuối dùng mã 307 thay vì 301.
- `io.ReadAll` cấp phát ít bộ nhớ trung gian hơn và trả về slice có kích thước tối thiểu.
- `go mod init` ghi `go 1.25.0`, thấp hơn phiên bản đang dùng một bản. Release candidate của 1.26 từng ghi `go 1.24.0`.
- Profile **goroutine leak** là thử nghiệm, bật bằng `GOEXPERIMENT=goroutineleakprofile`. Chi tiết ở [bài goroutine](11-goroutines-channels.md).

Các khẳng định khác từng xuất hiện trong bản nháp của bài này, như cgo nhanh hơn khoảng 30%, hay `go fix` viết lại với modernizer, chưa được xác minh trong lần kiểm tra này nên không đưa vào.

## 8. Go 1.27

Ngôn ngữ:

```go
// Generic method: method khai báo tham số kiểu riêng trên kiểu cụ thể
func (r *Rand) N[Int intType](n Int) Int   // đây là chữ ký trong math/rand/v2
```

Theo release notes 1.27:

- **Generic method** được phép. Interface method vẫn không được khai báo tham số kiểu, và method generic không thoả mãn được interface. Chi tiết ở [bài generics](10-generics-iterators.md#5-giới-hạn-của-generics).
- **Key trong struct literal** có thể là bất kỳ field selector hợp lệ nào, kể cả field được promote từ struct nhúng, không chỉ field trực tiếp.
- **Suy luận kiểu** cho hàm generic áp dụng trong mọi ngữ cảnh gán hoặc chuyển đổi sang kiểu hàm khớp, không chỉ ở lời gọi.

Runtime và công cụ:

- Profile **goroutine leak** chính thức, có ở `/debug/pprof/goroutineleak` và trong `runtime/pprof`.
- Cấp phát object nhỏ (dưới 80 byte) rẻ hơn tới 30% nhờ allocator theo kích thước. Release notes ước tính lợi ích tổng thể khoảng 1% trong chương trình nhiều cấp phát, và binary lớn thêm khoảng 60 KB. Có thể tắt bằng `GOEXPERIMENT=nosizespecializedmalloc`, theo trang release sẽ bị bỏ ở 1.28.
- Traceback của module nhắm tới 1.27 có kèm goroutine label trong dòng đầu. Tắt bằng `tracebacklabels=0`.
- `GODEBUG=asynctimerchan` bị bỏ: channel của `time` luôn unbuffered.

Thư viện chuẩn:

- `encoding/json/v2` và `encoding/json/jsontext` là package mới. `json/v2` nghiêm ngặt hơn mặc định, từ chối UTF-8 không hợp lệ và key trùng. `encoding/json` (v1) được xây trên lõi v2 nhưng vẫn giữ hành vi cũ.
- Package `uuid` tạo và phân tích UUID.
- `crypto/mldsa` triển khai ML-DSA (FIPS 204), và `crypto/x509`, `crypto/tls` hỗ trợ thêm ML-DSA.
- `strings.CutLast` và `bytes.CutLast` cắt quanh lần xuất hiện cuối của separator. `url.Values.Clone` và `url.URL.Clone` được thêm.
- `testing/synctest.Sleep` gộp `time.Sleep` và `synctest.Wait`.
- Unicode nâng từ 15 lên 17. Lệnh `go` không còn hỗ trợ hệ quản lý phiên bản `bzr`.
- `go test` chạy thêm vet check `stdversion` mặc định.

Các chi tiết trên đã kiểm tra trên trang release 1.27. Tuy nhiên bài này chưa chạy được code 1.27 trên máy kiểm tra (Go 1.25.4), nên hành vi cụ thể của các API mới chưa được kiểm chứng bằng chạy thực tế.

## 9. Cách nâng cấp

Lệnh nâng module lên 1.27 tuỳ thuộc vào cách quản lý toolchain của bạn, nên không đưa một lệnh cố định vào đây. Quy trình an toàn:

```bash
go mod tidy          # dọn dependency trước khi đổi phiên bản
go test -race ./...  # chạy test với phiên bản hiện tại làm mốc
# nâng dòng go và toolchain trong go.mod, rồi:
go mod tidy
go vet ./...
go test -race ./...  # chạy lại trên phiên bản mới
```

Điểm quan trọng nhất: đổi dòng `go` trong `go.mod` có thể bật các thay đổi ngữ nghĩa, như biến vòng lặp mới (từ 1.22) hay timer không đệm (từ 1.23). Khi nâng qua nhiều phiên bản, hãy đọc release notes của mọi bản bạn đi qua, không chỉ bản đích. Trang [go.dev/doc/devel/release](https://go.dev/doc/devel/release) liệt kê các bản vá cho từng phiên bản, nên nâng cả bản vá để có sửa lỗi bảo mật.

`GODEBUG` cho phép giữ hành vi cũ tạm thời khi một thay đổi làm hỏng chương trình. Giá trị mặc định phụ thuộc vào dòng `go` của module chính. Một số công tắc bị bỏ hẳn sau vài phiên bản, như `asynctimerchan` ở 1.27, nên đừng dựa vào chúng lâu dài.

> [!tip]
> Đọc release notes của **mọi** bản bạn nhảy qua, không chỉ bản đích. Thay đổi ở bản trung gian có thể là lý do code bị lỗi sau khi nâng.

## 10. Câu hỏi phỏng vấn

> [!question]- Nâng Go có phá code cũ không?
> Hiếm. Go giữ lời hứa tương thích Go 1. Các thay đổi ngữ nghĩa có thể phá code, như biến vòng lặp mới ở 1.22 hay timer không đệm ở 1.23, được gate theo dòng `go` trong `go.mod`, nên module cũ không tự đổi hành vi khi toolchain được nâng.

> [!question]- Tính năng nào gần đây ảnh hưởng nhất tới service chạy trong Kubernetes?
> `GOMAXPROCS` theo cgroup (1.25), vì nó quyết định số P và tránh cgroup throttling. Green Tea GC mặc định (1.26) làm đổi chi phí GC. `GOMEMLIMIT` (từ 1.19) là công cụ giữ bộ nhớ dưới memory limit của container.

> [!question]- Vì sao phải kiểm tra lại code sau khi nâng phiên bản dù tương thích ngược?
> Tương thích ngược không có nghĩa là hành vi không đổi. Một thay đổi runtime như allocator hay GC, hoặc một lỗi vốn bị che giấu bởi compiler trước đó, có thể làm chương trình chạy khác đi. Chạy test với `-race` và đo lại benchmark quan trọng là cách kiểm tra thực tế.

## Tham khảo

- [Release History](https://go.dev/doc/devel/release)
- [Go 1.21](https://go.dev/doc/go1.21) · [1.22](https://go.dev/doc/go1.22) · [1.23](https://go.dev/doc/go1.23) · [1.24](https://go.dev/doc/go1.24) · [1.25](https://go.dev/doc/go1.25) · [1.26](https://go.dev/doc/go1.26) · [1.27](https://go.dev/doc/go1.27)
- [Go, Backwards Compatibility, and GODEBUG](https://go.dev/doc/godebug)

**Bài trước:** [Thư viện chuẩn](16-standard-library.md) · **Bài tiếp:** [Câu hỏi phỏng vấn](18-interview-questions.md)
