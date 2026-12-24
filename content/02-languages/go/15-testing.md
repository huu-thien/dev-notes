---
title: "Go: testing, benchmark và fuzz"
status: done
---

# Go: testing, benchmark và fuzz

> [!summary] Tóm tắt
> - Test nằm trong file `*_test.go`, có dạng `func TestXxx(t *testing.T)`, chạy bằng `go test`. Toolchain tự tìm và chạy mọi test trong package, không cần khai báo ở đâu khác.
> - Phong cách chuẩn: **table-driven test** kết hợp `t.Run` để mỗi case có tên và có thể chạy riêng.
> - Stdlib không có assert. So sánh bằng `if` rồi gọi `t.Errorf("got %v, want %v", ...)`. Lỗi được báo với đúng giá trị nhận được và giá trị mong đợi.
> - Fake bằng interface viết tay, `httptest` cho HTTP, và `testing/synctest` (GA từ Go 1.25) cho code có thời gian và goroutine, với đồng hồ giả.
> - Benchmark `BenchmarkXxx` dùng `for b.Loop()` (từ Go 1.24). Fuzz `FuzzXxx` để tìm input làm vi phạm một tính chất bạn khẳng định.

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

// Reverse đảo chuỗi theo rune, không theo byte, nên ký tự tiếng Việt không bị vỡ.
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

Go tìm test bằng tên, không bằng attribute. Hàm phải bắt đầu bằng `Test`, và ký tự sau `Test` không phải chữ thường (`TestAdd` hợp lệ, `Testadd` bị bỏ qua). Hàm nhận `*testing.T`, và báo lỗi bằng `t.Errorf` (ghi lỗi nhưng chạy tiếp) hoặc `t.Fatalf` (ghi lỗi và dừng test này). Không có kết quả trả về; test pass khi không có lỗi nào được ghi.

```bash
go test ./...
go test -v -run TestAdd ./mathx
```

`-run` nhận biểu thức chính quy. `-v` in từng test. Khi một test pass và không có thay đổi, kết quả có thể hiện `(cached)`: đó là cache của toolchain, chi tiết ở mục 9.

Tên package trong file test quyết định phạm vi thấy được:

| Tên package trong file test | Thấy được | Dùng cho |
|---|---|---|
| `package mathx` | cả identifier chữ thường | white-box: kiểm tra hàm nội bộ |
| `package mathx_test` | chỉ API export | black-box: kiểm tra đúng cách người dùng gọi, và tránh import vòng khi test cần import package khác |

## 2. Table-driven test và subtest

Thay vì viết một hàm test cho mỗi trường hợp, bạn khai báo một bảng các case và chạy cùng một logic kiểm tra trên từng dòng. Cách này làm thêm case chỉ cần thêm một dòng, và khi test lỗi, tên case cho biết ngay dữ liệu nào gây lỗi.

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

`t.Run` tạo một subtest với tên đã cho. Lệnh `go test -run 'TestReverse/ascii'` chỉ chạy case đó. Subtest cũng cô lập lỗi: `t.Fatal` trong một subtest không dừng các subtest khác.

`t.Parallel()` đánh dấu subtest chạy song song với các subtest khác cùng cha. Trước Go 1.22, biến vòng lặp `tc` được dùng chung giữa các lần lặp, nên người ta phải viết `tc := tc` để chụp giá trị. Từ Go 1.22, mỗi lần lặp có biến riêng khi go.mod khai báo phiên bản đủ mới, nên dòng đó không còn cần thiết.

Ghi chú về chuỗi `"Gò"`: nếu file nguồn lưu `ò` ở dạng tổ hợp (`o` cộng dấu combining), `[]rune` sẽ tách thành hai rune và kết quả đảo sẽ khác. Đây là lý do test nên dùng dữ liệu biết rõ dạng chuẩn hoá, và nếu cần, dùng package `golang.org/x/text/unicode/norm` để chuẩn hoá trước khi so sánh.

## 3. Các hàm của testing.T

| Hàm | Ý nghĩa |
|---|---|
| `t.Errorf` | đánh dấu lỗi, **chạy tiếp** để thấy nhiều lỗi |
| `t.Fatalf` | đánh dấu lỗi và **dừng** test này; chỉ gọi từ goroutine của test |
| `t.Helper()` | đánh dấu hàm là helper, để báo lỗi trỏ về dòng gọi thay vì dòng trong helper |
| `t.Cleanup(f)` | đăng ký hàm dọn dẹp, chạy khi test xong, theo thứ tự LIFO |
| `t.TempDir()` | thư mục tạm, tự xoá khi test xong |
| `t.Setenv(k, v)` | đặt biến môi trường cho test, tự khôi phục sau đó; không dùng được với `t.Parallel()` |
| `t.Context()` (1.24) | context bị huỷ trước khi các hàm `Cleanup` chạy |
| `t.Skip` | bỏ qua test |

```go
func writeTemp(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "f.txt")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write: %v", err)
	}
	return path
}

func TestMain(m *testing.M) { // setup và teardown cho cả package
	// setup
	code := m.Run()
	// teardown
	os.Exit(code)
}
```

`t.Helper()` cần thiết vì nếu không có nó, khi `writeTemp` báo lỗi, dòng được in ra sẽ là dòng trong `writeTemp`, và bạn không biết test nào đã gọi nó với dữ liệu sai. Với `Helper`, dòng báo lỗi trỏ về test gọi `writeTemp`.

`TestMain` thay thế cơ chế chạy mặc định. Phải gọi `m.Run()` để chạy các test, và `os.Exit` với kết quả đó, vì `os.Exit` không chạy `defer`. Dùng `TestMain` khi cả package cần một setup tốn kém như khởi động container database.

Để so sánh cấu trúc phức tạp: `slices.Equal`, `maps.Equal`, `reflect.DeepEqual`, hoặc `github.com/google/go-cmp/cmp` (cho diff dễ đọc khi lỗi). `testify` (`assert`, `require`) phổ biến ở nhiều nhóm; nó đơn giản hoá cú pháp nhưng thêm một dependency, và phải nhớ `require` dừng test còn `assert` thì không.

**Example test** vừa là tài liệu vừa được chạy. Phần `// Output:` là kết quả mong đợi, và `go test` so sánh stdout với nó:

```go
func ExampleAdd() {
	fmt.Println(Add(2, 3))
	// Output: 5
}
```

## 4. Test double

Interface nhỏ khai báo ở phía dùng giúp viết fake vài dòng, không cần framework mock. Đây là lợi ích thực tế của thiết kế ở [bài tổ chức dự án](14-packages-project-layout.md): service nhận interface `Repository` có một method, nên fake chỉ cần một method.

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

Fake này là một kiểu map, không phải struct với trường trạng thái, nên mỗi test tự tạo một bản riêng, không có trạng thái dùng chung giữa các test. Nó còn kiểm tra đường lỗi: `Get(2)` phải trả về lỗi được bọc bằng `%w`, nên `errors.Is` phải thấy `ErrNotFound`.

Khi interface có nhiều method hoặc cần ghi lại lời gọi để kiểm tra, mock sinh tự động như `go.uber.org/mock` (`mockgen`) hoặc `mockery` đáng cân nhắc. Với test database thật, dùng `testcontainers-go` để chạy container thật, và gắn build tag `//go:build integration` để test chậm không chạy trong lần `go test` thường.

## 5. Test HTTP

```go
func TestHealth(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "ok")
	})

	// 1. Gọi handler trực tiếp, không qua mạng
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest("GET", "/health", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "ok" {
		t.Errorf("got %d %q", rec.Code, rec.Body.String())
	}

	// 2. Server thật trên cổng ngẫu nhiên, kiểm tra cả client và transport
	srv := httptest.NewServer(handler)
	defer srv.Close()
	resp, err := srv.Client().Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
}
```

Cách 1 nhanh nhất và đủ cho phần lớn handler: `httptest.NewRecorder` ghi lại status và body mà không mở cổng mạng. Cách 2 cần khi bạn muốn kiểm tra cách client và server tương tác, như timeout, header, hay middleware chạy trên đường truyền thật. `httptest.NewServer` chọn cổng trống, nên test không đụng cổng cố định và không lỗi khi chạy song song. `srv.Close` chờ các request đang chạy kết thúc.

Lưu ý `defer resp.Body.Close()`: nếu quên, kết nối không được trả về pool và test sau có thể bị treo hoặc hết file descriptor.

## 6. Test code đồng thời

Luôn chạy `go test -race` cho code đồng thời. Đừng dựa vào `time.Sleep` để chờ goroutine: test sẽ chậm khi chạy lâu, và vẫn flaky khi máy bận.

`testing/synctest` là package để test code có thời gian và goroutine mà không phải chờ thời gian thật. Từ Go 1.25 nó là chính thức (trước đó là thử nghiệm qua `GOEXPERIMENT=synctest`). `synctest.Test` tạo một **bubble**: bên trong bubble, `time.Now` và timer dùng đồng hồ giả. Khi mọi goroutine trong bubble đều đang bị block, đồng hồ giả nhảy tới thời điểm timer gần nhất, nên một test chờ một giờ vẫn chạy trong tích tắc.

```go
func TestTimeout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		start := time.Now()
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()

		<-ctx.Done() // trả về ngay khi đồng hồ giả nhảy, không chờ một giờ thật

		if d := time.Since(start); d != time.Hour {
			t.Errorf("elapsed = %v", d)
		}
		synctest.Wait() // chờ đến khi mọi goroutine khác trong bubble đã block hẳn
	})
}
```

Hai điều cần hiểu. Thứ nhất, đồng hồ chỉ nhảy khi **mọi** goroutine trong bubble bị block. Nếu có một goroutine đang chạy tính toán, đồng hồ đứng yên cho đến khi nó block. Thứ hai, `synctest.Wait` không sleep: nó đợi cho tới khi các goroutine khác trong bubble đều bị block, nên bạn kiểm tra được trạng thái ổn định mà không đoán thời gian. Khi cần kết hợp cả hai, Go 1.27 thêm `synctest.Sleep`, là gộp `time.Sleep` và `synctest.Wait` (đã xác minh trong release notes 1.27).

## 7. Benchmark

```go
func BenchmarkJoin(b *testing.B) {
	words := []string{"a", "b", "c", "d"} // setup này không bị tính giờ
	b.ReportAllocs()
	for b.Loop() { // từ Go 1.24
		Join(words)
	}
}
```

```bash
go test -bench=. -benchmem -run=^$ ./...
go test -bench=Join -count=10 > old.txt
```

`-run=^$` không chạy test thường, chỉ chạy benchmark, để kết quả không bị lẫn. `-count=10` chạy lại nhiều lần để thấy độ dao động. `-benchmem` thêm cột cấp phát.

Ví dụ dòng kết quả (số thực tế tuỳ máy):

```
BenchmarkJoin-8    32000000    36.5 ns/op    8 B/op    1 allocs/op
```

| Cột | Nghĩa |
|---|---|
| `-8` | `GOMAXPROCS` khi chạy |
| `32000000` | số lần lặp mà framework chọn |
| `ns/op` | thời gian trung bình một lần chạy |
| `B/op` | byte cấp phát mỗi lần |
| `allocs/op` | số lần cấp phát mỗi lần |

`b.Loop()` thay cho `for i := 0; i < b.N; i++`, và có hai lợi ích. Setup trước vòng lặp không bị đo. Các giá trị dùng trong vòng lặp được giữ sống, nên compiler không tối ưu mất lời gọi `Join` vì kết quả bị bỏ đi. Đó là lỗi phổ biến của benchmark cũ: compiler loại bỏ phần tính toán không ai dùng và kết quả đo không phản ánh thực tế.

So sánh trước và sau một thay đổi bằng `benchstat` (`golang.org/x/perf/cmd/benchstat`) trên hai file kết quả. Đừng kết luận từ một lần chạy: dao động vài phần trăm là bình thường, và `benchstat` cho biết khác biệt có ý nghĩa thống kê hay không.

## 8. Fuzzing

Fuzzing khác với test thông thường ở chỗ bạn không viết input cụ thể. Bạn khẳng định một **tính chất** (property) đúng với mọi input hợp lệ, và fuzzer sinh input từ một tập seed, đột biến chúng, và tìm input làm tính chất bị vi phạm.

```go
func FuzzReverse(f *testing.F) {
	f.Add("hello")
	f.Add("Việt Nam")
	f.Fuzz(func(t *testing.T, s string) {
		if !utf8.ValidString(s) {
			t.Skip() // Reverse chỉ được định nghĩa cho chuỗi UTF-8 hợp lệ
		}
		if got := Reverse(Reverse(s)); got != s {
			t.Errorf("đảo hai lần: %q → %q", s, got)
		}
	})
}
```

Tính chất ở đây là "đảo hai lần thì trả về chuỗi ban đầu". Đó không cần biết kết quả đảo đúng là gì, nên fuzzer có thể tìm input bất kỳ. `f.Add` đưa seed vào corpus để fuzzer bắt đầu từ các giá trị có ý nghĩa.

```bash
go test -fuzz=FuzzReverse -fuzztime=30s
```

- `go test` thường chỉ chạy các seed và các file trong `testdata/fuzz/`, không sinh input mới. Chỉ khi có `-fuzz` mới bắt đầu sinh input.
- Mỗi lần chạy `-fuzz` chỉ được chọn một package và một fuzz target.
- Khi tìm được input gây lỗi, fuzzer ghi nó vào `testdata/fuzz/FuzzReverse/`. Từ đó, mỗi lần `go test` thường, input đó được chạy lại như một regression test. Nên commit file này vào repo.
- Fuzzing hợp với parser, encoder và decoder, và các hàm validate input. Tính chất hay dùng: round-trip (encode rồi decode thì trả về giá trị gốc), không panic với mọi input, và so sánh với một cài đặt tham chiếu đơn giản nhưng chậm.

## 9. Coverage, cờ và cache

```bash
go test -cover ./...
go test -coverprofile=cover.out ./... && go tool cover -html=cover.out
go test -race -shuffle=on ./...
go test -count=1 ./...     # bỏ qua cache kết quả
go test -short ./...       # testing.Short() trả về true
go test -failfast -timeout 2m ./...
```

Toolchain cache kết quả test. Khi code và input không đổi, `go test` không chạy lại mà in `(cached)`. Điều này an toàn vì nó xét đến mọi file được đọc, kể cả file trong `testdata` và biến môi trường mà test đọc qua `os.Getenv`. Nếu test đọc thứ gì ngoài các file đó, như một endpoint bên ngoài hay file nằm ngoài module, cache có thể trả về kết quả cũ. Khi nghi ngờ điều này, dùng `-count=1`.

`-shuffle=on` xáo trộn thứ tự chạy test. Nếu test pass khi chạy theo thứ tự cố định nhưng fail khi xáo trộn, có một test đang phụ thuộc trạng thái của test trước đó. Đây là cách nhanh để tìm test không độc lập.

Coverage cho biết dòng nào đã được chạy. Nó không cho biết kết quả có đúng không, và không phát hiện race.

| So sánh | Go | C# | JS |
|---|---|---|---|
| Runner | `go test` | xUnit, NUnit | Jest, Vitest |
| Tham số hoá | bảng và `t.Run` | `[Theory]` | `test.each` |
| Setup | hàm thường, `t.Cleanup`, `TestMain` | constructor, fixture | `beforeEach` |

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao dùng table-driven test?
> Thêm case là thêm một dòng, logic kiểm tra chỉ viết một lần, và mỗi case có tên khi báo lỗi. Kết hợp với `t.Run` và `-run 'TestX/tên'` để chạy đúng case đang lỗi.

> [!question]- `t.Error` và `t.Fatal` khác nhau thế nào?
> `Error` ghi lỗi và chạy tiếp, nên thấy nhiều lỗi trong một lần chạy. `Fatal` dừng test ngay, vì phần sau phụ thuộc vào điều vừa kiểm tra (ví dụ `err != nil` thì không có giá trị để dùng). `Fatal` phải được gọi từ goroutine của test; gọi từ goroutine con không dừng được test và có thể gây hành vi không xác định.

> [!question]- Mock thế nào khi không có framework?
> Định nghĩa interface nhỏ ở phía dùng, rồi viết một struct hoặc map fake thoả interface đó. Đây là lý do nên giữ interface nhỏ: một method thì fake cũng chỉ một method.

> [!question]- Coverage 100% có đủ không?
> Không. Coverage chỉ cho biết dòng đã chạy, không cho biết giá trị kiểm tra có đúng không. Test có thể chạy qua mọi dòng mà không assert gì. Coverage cũng không bắt được race hay thiếu case biên.

> [!question]- Vì sao test không nên dùng `time.Sleep` để chờ goroutine?
> Thời gian chờ là một con số đoán. Quá ngắn thì test flaky khi máy bận, quá dài thì test chậm. Cách đúng là đồng bộ thật bằng WaitGroup, channel, hoặc với code có timer, dùng `testing/synctest` để đồng hồ giả nhảy đúng lúc.

## Tham khảo

- [Package testing](https://pkg.go.dev/testing)
- [Tutorial: Fuzzing](https://go.dev/doc/tutorial/fuzz)
- [Blog: More predictable benchmarking with testing.B.Loop](https://go.dev/blog/testing-b-loop)
- [Package testing/synctest](https://pkg.go.dev/testing/synctest)
- [Go 1.25 release notes](https://go.dev/doc/go1.25) (synctest GA)

**Bài trước:** [Tổ chức dự án](14-packages-project-layout.md) · **Bài tiếp:** [Thư viện chuẩn và HTTP](16-standard-library.md)
