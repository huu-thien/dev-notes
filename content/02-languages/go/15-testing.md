---
title: "Go: testing, benchmark và fuzz"
status: done
---

# Go: testing, benchmark và fuzz

> [!summary] Tóm tắt 30 giây
> - Test nằm trong file `*_test.go`, hàm `TestXxx(t *testing.T)`, chạy bằng `go test`.
> - Phong cách chuẩn: **table-driven test** + `t.Run`.
> - Không có assert trong stdlib: so sánh bằng `if` rồi `t.Errorf("got %v, want %v", ...)`.
> - Fake bằng interface viết tay; `httptest` cho HTTP; `testing/synctest` cho code có thời gian và goroutine.
> - Benchmark `BenchmarkXxx` với `for b.Loop()`; fuzz `FuzzXxx` để tìm input gây lỗi.

## Mục lục

- [1. Test đầu tiên](#1-test-đầu-tiên)
- [2. Table-driven test và subtest](#2-table-driven-test-và-subtest)
- [3. Các hàm của testing.T](#3-các-hàm-của-testingt)
- [4. Test double](#4-test-double)
- [5. Test HTTP](#5-test-http)
- [6. Test code đồng thời](#6-test-code-đồng-thời)
- [7. Benchmark](#7-benchmark)
- [8. Fuzzing](#8-fuzzing)
- [9. Coverage, cờ và cache](#9-coverage-cờ-và-cache)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Test đầu tiên

```go
// mathx.go
package mathx

import "strings"

func Add(a, b int) int { return a + b }

// Reverse đảo chuỗi theo rune.
func Reverse(s string) string {
	r := []rune(s)
	for i, j := 0, len(r)-1; i < j; i, j = i+1, j-1 {
		r[i], r[j] = r[j], r[i]
	}
	return string(r)
}

func Join(words []string) string {
	var sb strings.Builder
	for _, w := range words {
		sb.WriteString(w)
	}
	return sb.String()
}
```

```go
// mathx_test.go
package mathx

import "testing"

func TestAdd(t *testing.T) {
	if got := Add(1, 2); got != 3 {
		t.Errorf("Add(1,2) = %d, want 3", got)
	}
}
```

```bash
go test ./...
go test -v -run TestAdd ./mathx
```

| Tên package trong file test | Thấy được | Dùng cho |
|---|---|---|
| `package mathx` | cả tên chữ thường | white-box |
| `package mathx_test` | chỉ API export | black-box, tránh import vòng |

## 2. Table-driven test và subtest

```go
func TestReverse(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{"rỗng", "", ""},
		{"ascii", "abc", "cba"},
		{"tiếng Việt", "Gò", "òG"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := Reverse(tc.in); got != tc.want {
				t.Errorf("Reverse(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}
```

`-run 'TestReverse/ascii'` chạy riêng một case. Từ Go 1.22, `t.Parallel()` không còn cần `tc := tc`.

## 3. Các hàm của testing.T

| Hàm | Ý nghĩa |
|---|---|
| `t.Errorf` | Đánh dấu lỗi, **chạy tiếp** |
| `t.Fatalf` | Lỗi và **dừng** test này (chỉ gọi từ goroutine của test) |
| `t.Helper()` | Báo lỗi ở dòng gọi helper |
| `t.Cleanup(f)` | Dọn dẹp khi test xong |
| `t.TempDir()` | Thư mục tạm tự xoá |
| `t.Setenv(k, v)` | Đặt env trong test (không dùng cùng `Parallel`) |
| `t.Context()` (1.24) | Context bị huỷ trước khi cleanup chạy |
| `t.Skip` | Bỏ qua |

```go
func writeTemp(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "f.txt")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write: %v", err)
	}
	return path
}

func TestMain(m *testing.M) { // setup/teardown cho cả package
	// setup
	code := m.Run()
	// teardown
	os.Exit(code)
}
```

So sánh cấu trúc: `slices.Equal`, `maps.Equal`, `reflect.DeepEqual`, hoặc `github.com/google/go-cmp/cmp` để in diff. `testify` phổ biến nếu nhóm thích `assert`/`require`.

**Example test** vừa là tài liệu vừa được chạy và so output:

```go
func ExampleAdd() {
	fmt.Println(Add(2, 3))
	// Output: 5
}
```

## 4. Test double

Interface nhỏ ở phía dùng giúp viết fake vài dòng, không cần mocking framework.

```go
type fakeRepo map[int]User

func (f fakeRepo) FindByID(_ context.Context, id int) (User, error) {
	u, ok := f[id]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

func TestService_Get(t *testing.T) {
	s := NewService(fakeRepo{1: {ID: 1, Name: "An"}})

	u, err := s.Get(t.Context(), 1)
	if err != nil || u.Name != "An" {
		t.Fatalf("Get(1) = %+v, %v", u, err)
	}
	if _, err := s.Get(t.Context(), 2); !errors.Is(err, ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}
```

Cần sinh mock: `go.uber.org/mock` (`mockgen`) hoặc `mockery`. Test với database thật: `testcontainers-go`, gắn `//go:build integration`.

## 5. Test HTTP

```go
func TestHealth(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "ok")
	})

	// 1. Gọi handler trực tiếp
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest("GET", "/health", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "ok" {
		t.Errorf("got %d %q", rec.Code, rec.Body.String())
	}

	// 2. Server thật trên cổng ngẫu nhiên
	srv := httptest.NewServer(handler)
	defer srv.Close()
	resp, err := srv.Client().Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
}
```

## 6. Test code đồng thời

Luôn chạy `go test -race`. Đừng dựa vào `time.Sleep`.

`testing/synctest` (chính thức từ **Go 1.25**) chạy test trong một "bubble" có **đồng hồ giả**: thời gian nhảy ngay khi mọi goroutine trong bubble đều đang chờ.

```go
func TestTimeout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		start := time.Now()
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()

		<-ctx.Done() // trả về ngay, không chờ một giờ thật

		if d := time.Since(start); d != time.Hour {
			t.Errorf("elapsed = %v", d)
		}
		synctest.Wait() // chờ goroutine khác trong bubble block hẳn
	})
}
```

## 7. Benchmark

```go
func BenchmarkJoin(b *testing.B) {
	words := []string{"a", "b", "c", "d"} // setup không bị tính giờ
	b.ReportAllocs()
	for b.Loop() { // 1.24+
		Join(words)
	}
}
```

```bash
go test -bench=. -benchmem -run=^$ ./...
go test -bench=Join -count=10 > old.txt
```

Ví dụ dòng kết quả (số tuỳ máy):

```
BenchmarkJoin-8    32000000    36.5 ns/op    8 B/op    1 allocs/op
```

| Cột | Nghĩa |
|---|---|
| `-8` | GOMAXPROCS |
| `32000000` | số lần lặp |
| `ns/op`, `B/op`, `allocs/op` | thời gian, byte cấp phát, số lần cấp phát mỗi lần |

`b.Loop` thay cho `for i := 0; i < b.N; i++`: setup trước vòng lặp không bị đo, tham số và kết quả được giữ sống nên compiler không tối ưu mất. So sánh trước/sau bằng `benchstat` (`golang.org/x/perf`), đừng kết luận từ một lần chạy.

## 8. Fuzzing

Fuzzer sinh input từ seed, tìm trường hợp vi phạm **tính chất** bạn khẳng định (không cần biết kết quả đúng cụ thể).

```go
func FuzzReverse(f *testing.F) {
	f.Add("hello")
	f.Add("Việt Nam")
	f.Fuzz(func(t *testing.T, s string) {
		if !utf8.ValidString(s) {
			t.Skip()
		}
		if got := Reverse(Reverse(s)); got != s {
			t.Errorf("đảo hai lần: %q → %q", s, got)
		}
	})
}
```

```bash
go test -fuzz=FuzzReverse -fuzztime=30s
```

- `go test` thường chỉ chạy các seed; `-fuzz` mới sinh input mới (mỗi lần một package, một fuzz target).
- Input gây lỗi được lưu vào `testdata/fuzz/FuzzReverse/` và thành regression test.
- Hợp với parser, encoder/decoder, validate input. Tính chất hay dùng: round-trip, không panic, so với cài đặt tham chiếu.

## 9. Coverage, cờ và cache

```bash
go test -cover ./...
go test -coverprofile=cover.out ./... && go tool cover -html=cover.out
go test -race -shuffle=on ./...
go test -count=1 ./...     # bỏ qua cache kết quả test
go test -short ./...       # testing.Short() == true
go test -failfast -timeout 2m ./...
```

Kết quả test được cache; thấy `(cached)` nghĩa là không chạy lại vì code và input không đổi.

| So sánh | Go | C# | JS |
|---|---|---|---|
| Runner | `go test` | xUnit/NUnit | Jest/Vitest |
| Tham số hoá | bảng + `t.Run` | `[Theory]` | `test.each` |
| Setup | hàm thường, `t.Cleanup`, `TestMain` | constructor/fixture | `beforeEach` |

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao table-driven test?
> Thêm case là thêm một dòng, logic kiểm tra viết một lần, mỗi case có tên khi báo lỗi.

> [!question]- `t.Error` và `t.Fatal` khác nhau?
> `Error` chạy tiếp để thấy nhiều lỗi; `Fatal` dừng ngay vì phần sau vô nghĩa. `Fatal` không được gọi từ goroutine con.

> [!question]- Mock thế nào khi không có framework?
> Định nghĩa interface nhỏ nơi dùng, viết struct fake.

> [!question]- Coverage 100% có đủ không?
> Không: chỉ nói dòng đã chạy, không nói đã kiểm tra đúng, không bắt race hay thiếu case.

## Tham khảo

- [Package testing](https://pkg.go.dev/testing)
- [Tutorial: Fuzzing](https://go.dev/doc/tutorial/fuzz)
- [Blog: More predictable benchmarking with testing.B.Loop](https://go.dev/blog/testing-b-loop)
- [Package testing/synctest](https://pkg.go.dev/testing/synctest)

**Bài trước:** [Tổ chức dự án](14-packages-project-layout.md) · **Bài tiếp:** [Thư viện chuẩn và HTTP](16-standard-library.md)
