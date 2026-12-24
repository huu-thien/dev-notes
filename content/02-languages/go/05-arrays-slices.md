---
title: "Go: array và slice (len, cap, backing array)"
status: done
---

# Go: array và slice (len, cap, backing array)

> [!summary] Tóm tắt
> - **Array** `[N]T`: độ dài cố định, là một phần của kiểu (`[3]int` và `[4]int` khác nhau), gán là copy toàn bộ.
> - **Slice** `[]T` là một header gồm **(pointer, len, cap)** trỏ vào một **backing array**. Gán và truyền slice chỉ copy header.
> - `append` còn chỗ (`len < cap`) thì **ghi vào backing array cũ**. Hết chỗ thì cấp backing array mới, copy dữ liệu sang, và header mới trỏ vào chỗ mới.
> - Cắt slice `s[i:j]` **không copy**: nhiều slice có thể cùng trỏ vào một vùng dữ liệu và ghi đè lên nhau.

## Mục lục

- [1. Array](#1-array)
- [2. Cấu trúc của slice](#2-cấu-trúc-của-slice)
- [3. Tạo slice](#3-tạo-slice)
- [4. append và tăng capacity](#4-append-và-tăng-capacity)
- [5. Bẫy chia sẻ backing array](#5-bẫy-chia-sẻ-backing-array)
- [6. Full slice expression, copy, Clone](#6-full-slice-expression-copy-clone)
- [7. Giữ bộ nhớ ngoài ý muốn](#7-giữ-bộ-nhớ-ngoài-ý-muốn)
- [8. Các thao tác thường dùng](#8-các-thao-tác-thường-dùng)
- [9. nil slice và slice rỗng](#9-nil-slice-và-slice-rỗng)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Array

```go
package main

import "fmt"

func main() {
	var arr [3]int = [3]int{1, 2, 3}
	auto := [...]string{"a", "b"} // compiler đếm số phần tử
	sparse := [5]int{1: 10, 4: 40}
	fmt.Println(arr, len(auto), sparse) // [1 2 3] 2 [0 10 0 0 40]

	b := arr // COPY toàn bộ 3 phần tử
	b[0] = 99
	fmt.Println(arr[0], b[0])           // 1 99
	fmt.Println(arr == [3]int{1, 2, 3}) // true: so sánh được từng phần tử
	fmt.Printf("%T\n", arr)             // [3]int
}
```

Độ dài của array là một phần của **kiểu**: `[3]int` và `[4]int` là hai kiểu khác nhau, không gán cho nhau được. Đây là lý do array hiếm khi dùng trực tiếp làm tham số hàm: mỗi kích thước là một kiểu riêng. Array xuất hiện ở những chỗ độ dài cố định là bản chất: hash như `[32]byte` (SHA-256), key của map, hay buffer cố định.

Gán array copy toàn bộ dữ liệu, nên `b := arr` cho hai vùng nhớ độc lập. Điều này khác hẳn với slice, và là nguồn gốc của hầu hết các bẫy trong bài này. Truy cập ngoài phạm vi với chỉ số hằng là lỗi biên dịch, còn chỉ số là biến thì panic lúc chạy.

## 2. Cấu trúc của slice

Slice không chứa dữ liệu. Nó là một header nhỏ mô tả một cửa sổ nhìn vào backing array:

```go
// Khái niệm (runtime), không phải code bạn viết
type sliceHeader struct {
	ptr *T  // địa chỉ của phần tử đầu tiên trong cửa sổ
	len int // số phần tử đang nhìn thấy, giới hạn khi đọc và ghi theo chỉ số
	cap int // số phần tử từ ptr tới cuối backing array, giới hạn khi cắt lại và append
}
```

```mermaid
flowchart LR
    subgraph H["s := arr[1:3]"]
        P["ptr"]
        L["len = 2"]
        C["cap = 4"]
    end
    subgraph A["backing array [5]int"]
        a0["0: 10"]
        a1["1: 20"]
        a2["2: 30"]
        a3["3: 40"]
        a4["4: 50"]
    end
    P --> a1
```

Header có kích thước 24 byte trên hệ 64-bit (pointer, len, cap, mỗi cái 8 byte). Khi truyền slice vào hàm, 24 byte này được copy, còn dữ liệu bên dưới không được copy.

```go
package main

import "fmt"

func main() {
	arr := [5]int{10, 20, 30, 40, 50}
	s := arr[1:3] // header mới: ptr trỏ arr[1], len 2, cap 4
	fmt.Println(s, len(s), cap(s)) // [20 30] 2 4

	s[0] = 21 // ghi qua header, sửa thẳng backing array
	fmt.Println(arr) // [10 21 30 40 50]

	wider := s[:cap(s)] // cắt lại tới cap: nhìn thấy phần "ẩn" của array
	fmt.Println(wider)  // [21 30 40 50]
}
```

`s[2]` sẽ panic vì `len(s)` là 2, dù backing array vẫn có phần tử ở vị trí đó. `cap` là giới hạn ở hai chỗ: khi cắt lại `s[:cap(s)]` và khi `append` không cần cấp phát mới. Hai con số này là hai ranh giới khác nhau, và nhầm lẫn giữa chúng là nguồn gốc của nhiều bug.

| | Array | Slice | JS `Array` | C# `List<T>` |
|---|---|---|---|---|
| Độ dài | Cố định, thuộc kiểu | Co giãn qua `append` | Co giãn | Co giãn |
| Gán | Copy toàn bộ | Copy header, chia sẻ dữ liệu | Tham chiếu | Tham chiếu |
| Thêm phần tử | Không | `s = append(s, x)` | `push` | `Add` |
| Cắt một đoạn | Không có | Không copy | `slice()` **copy** | `GetRange` copy, `AsSpan` không copy |

Khác `List<T>`, độ dài của slice nằm trong header được copy, không nằm trong object dùng chung. Hai biến slice có thể cùng backing array nhưng có `len` khác nhau. Slice của Go gần với `Span<T>` hoặc `ArraySegment<T>` của C#, nhưng có thêm khả năng tự cấp phát lại khi `append`.

## 3. Tạo slice

```go
package main

import "fmt"

func main() {
	lit := []int{1, 2, 3}          // len 3, cap 3
	zeroed := make([]int, 3)       // len 3, cap 3, toàn 0
	reserved := make([]int, 0, 10) // len 0, cap 10: chỗ đã cấp sẵn
	var nilSlice []int             // nil: không có backing array
	fmt.Println(lit, zeroed, reserved, nilSlice) // [1 2 3] [0 0 0] [] []

	// ❌ bẫy: make([]T, n) đã có n phần tử, append sẽ nối thêm sau chúng
	bad := make([]int, 3)
	bad = append(bad, 1)
	fmt.Println(bad) // [0 0 0 1]

	// ✅ make với len 0 và cap n, rồi append
	good := make([]int, 0, 3)
	good = append(good, 1)
	fmt.Println(good) // [1]
}
```

`make([]int, n)` và `make([]int, 0, n)` khác nhau ở **len**. Bẫy `bad` xảy ra khi viết `make` với độ dài và mong `append` điền vào vị trí đó. Biết trước số phần tử thì dùng dạng `make(T, 0, n)`, để `append` không cấp phát lại nhiều lần.

## 4. append và tăng capacity

`append(s, x)` kiểm tra `len < cap`. Nếu còn chỗ, nó ghi `x` vào backing array hiện có và trả về header mới với `len+1`. Nếu hết chỗ, nó cấp một backing array lớn hơn, copy phần tử cũ sang, ghi `x`, và trả về header trỏ tới vùng mới:

```mermaid
flowchart TD
    A["append(s, x)"] --> B{"len < cap?"}
    B -->|có| C["ghi x vào array cũ<br/>trả header mới len+1"]
    B -->|không| D["cấp array lớn hơn<br/>copy phần tử cũ<br/>ghi x"]
    D --> E["trả header trỏ array MỚI"]
```

Đoạn code dưới đây theo dõi cap qua từng lần append trên hai trường hợp, trên Go 1.25.4 (toolchain đang có trên máy kiểm tra):

```go
package main

import "fmt"

var sink []int // biến toàn cục: làm slice thoát ra ngoài hàm

func localGrow() {
	var s []int
	last := -1
	for range 10 {
		s = append(s, 0)
		if cap(s) != last {
			last = cap(s)
			fmt.Print(len(s), "->", last, " ")
		}
	}
	fmt.Println(" (không thoát ra ngoài)")
}

func escGrow() {
	var s []int
	last := -1
	for range 10 {
		s = append(s, 0)
		if cap(s) != last {
			last = cap(s)
			fmt.Print(len(s), "->", last, " ")
		}
	}
	sink = s // slice thoát ra biến toàn cục
	fmt.Println(" (thoát ra ngoài)")
}

func main() {
	localGrow()
	escGrow()
}
```

Kết quả đo được:

```
1->4 5->8 9->16  (không thoát ra ngoài)
1->1 2->2 3->4 5->8 9->16  (thoát ra ngoài)
```

Hai dòng khác nhau ở lần append đầu tiên. Trong `escGrow`, slice được lưu vào biến toàn cục nên phải nằm trên heap, và cap đi theo dãy `1, 2, 4, 8, 16`. Trong `localGrow`, slice không thoát ra ngoài hàm, nên compiler cấp sẵn một buffer trên stack đủ cho 4 `int` (32 byte), và cap đầu tiên là 4. Đây là tối ưu của compiler, Go 1.25 mở rộng nó cho nhiều trường hợp hơn, nên đừng coi con số cap là hợp đồng.

Khi vượt ngưỡng, thuật toán tăng trưởng thay đổi. Với slice `int` trên Go 1.25.4, lần đo cho thấy cap tăng gấp đôi khi còn nhỏ, sau đó tăng chậm dần, rồi làm tròn theo size class của allocator:

```
17->32 33->64 65->128 129->256 257->512 513->848 849->1280 1281->1792 1793->2560
```

Khi append phần tử thứ 513 vào slice đang có cap 512, cap nhảy lên 848 chứ không phải 1024. Đây là kết quả của công thức tăng trưởng giảm dần sau 256 phần tử, cộng làm tròn lên kích thước vùng nhớ mà allocator cung cấp. Spec chỉ đảm bảo `cap` đủ chứa phần tử, không đảm bảo con số cụ thể, và con số này có thể đổi giữa các phiên bản và kiểu phần tử.

`append` **luôn phải nhận lại kết quả**: `s = append(s, x)`. Vì header có thể thay đổi, nếu bỏ qua kết quả, biến cũ vẫn giữ header với `len` cũ. Append nhiều phần tử hoặc nối slice dùng `append(a, 1, 2)`, `append(a, b...)`, hoặc `append([]byte("go "), "lang"...)`.

Nhờ cap tăng theo cấp số nhân, số lần cấp phát và copy là logarit theo số phần tử, nên chi phí trung bình của một `append` là **O(1) amortized**. Một lần `append` riêng lẻ có thể là O(n) khi phải copy, nhưng trung bình trên dãy thao tác thì không.

## 5. Bẫy chia sẻ backing array

Ba bẫy sau đều xuất phát từ một nguyên nhân: nhiều slice có thể cùng trỏ vào một backing array.

### Bẫy 1: append ghi đè dữ liệu của slice khác

```go
package main

import "fmt"

func main() {
	a := []int{1, 2, 3, 4}
	b := a[:2] // len 2, cap 4: b vẫn còn chỗ trong backing array của a
	b = append(b, 99)
	fmt.Println(a) // [1 2 99 4]: a[2] đã bị ghi đè
	fmt.Println(b) // [1 2 99]
}
```

`b` không cấp phát mới vì `len(b) < cap(b)`. Ghi `99` vào vị trí 2 chính là ghi vào `a[2]`, nên `a` đổi mà không có dòng nào gán vào `a`.

### Bẫy 2: hai append từ cùng một gốc

```go
package main

import "fmt"

func main() {
	base := make([]string, 0, 4)
	base = append(base, "api")
	users := append(base, "users") // ghi "users" vào vị trí 1 của backing array
	posts := append(base, "posts") // ghi "posts" vào CÙNG vị trí 1
	fmt.Println(users) // [api posts]
	fmt.Println(posts) // [api posts]
}
```

`base` có len 1 và cap 4. Hai lần append đều không cấp phát mới, nên cả `users` và `posts` cùng ghi vào ô số 1 của một array. Lần ghi sau thắng, và `users` bị đổi ngầm. Đây là bẫy hay gặp khi xây dựng đường dẫn hoặc danh sách con từ một prefix chung: cách sửa là dùng full slice expression ở mục 6, hoặc tạo bản copy cho mỗi nhánh.

### Bẫy 3: lúc chung, lúc không

```go
package main

import "fmt"

func addAndModify(s []int) {
	s = append(s, 0) // có thể cấp array mới, hoặc ghi vào array của caller
	s[0] = -1        // nếu s là header mới, sửa array mới; nếu cùng array, sửa cả caller
}

func main() {
	full := []int{1, 2, 3} // len == cap: append cấp array mới
	addAndModify(full)
	fmt.Println(full) // [1 2 3]

	spare := make([]int, 3, 10) // còn chỗ: append ghi vào chung array
	addAndModify(spare)
	fmt.Println(spare) // [-1 0 0]
}
```

Với `full`, `append` cấp array mới nên `s[0] = -1` không chạm vào `full`. Với `spare`, `append` ghi vào vị trí 3 của cùng array, và `s[0] = -1` ghi thẳng vào array dùng chung. Cùng một hàm cho hai kết quả, tuỳ vào `cap` lúc chạy. Bug dạng này thường chỉ xuất hiện với một số kích thước dữ liệu nhất định, nên khó tái hiện trong test.

## 6. Full slice expression, copy, Clone

Cú pháp `s[low:high:max]` cắt slice và đặt `cap` của kết quả thành `max - low`. Khi `len` bằng `cap`, `append` buộc phải cấp array mới, và không còn chia sẻ:

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	a := []int{1, 2, 3, 4}

	// s[low:high:max] → cap = max - low. Ép append phải cấp array mới
	b := a[:2:2]
	b = append(b, 99)
	fmt.Println(a, b) // [1 2 3 4] [1 2 99]

	// copy: chép min(len(dst), len(src)) phần tử, trả về số đã chép
	dst := make([]int, 2)
	n := copy(dst, a)
	fmt.Println(n, dst) // 2 [1 2]

	var empty []int
	fmt.Println(copy(empty, a)) // 0: dst có len 0 nên không chép gì

	c := slices.Clone(a[1:3]) // bản sao độc lập, backing array mới
	c[0] = 100
	fmt.Println(a, c) // [1 2 3 4] [100 3]
}
```

| Nhu cầu | Dùng |
|---|---|
| Bản sao độc lập | `slices.Clone(s)` |
| Trả về slice để người khác dùng, nhưng không cho họ `append` đè lên dữ liệu của mình | `s[i:j:j]` hoặc `slices.Clip(s)` |
| Chép vào buffer có sẵn | `copy(dst, src)` |

`slices.Clone` là **shallow copy**. Nó copy các phần tử, nhưng nếu phần tử là pointer, slice hay map thì các phần tử đó vẫn trỏ về dữ liệu cũ. Clone một `[]*User` chỉ cho slice mới, các `*User` vẫn là cùng object.

`copy` không tự cấp phát và không tự tăng `len`. Nó chỉ chép tới giới hạn `len` của đích, nên với đích rỗng kết quả là 0. Đây là lỗi hay gặp khi dev quên `make`.

## 7. Giữ bộ nhớ ngoài ý muốn

GC giữ **toàn bộ backing array** nếu còn bất kỳ slice nào trỏ vào bất kỳ đâu trong nó, không chỉ vùng slice đó nhìn thấy:

```go
// ❌ đọc file 100 MB, chỉ giữ 10 byte đầu → 100 MB không được giải phóng
header := data[:10]

// ✅ chỉ giữ một bản copy 10 byte, backing array lớn có thể được GC
header := slices.Clone(data[:10])
```

GC không biết bạn chỉ cần vài byte đầu. Nó chỉ theo dõi pointer, và pointer từ `header` trỏ vào đầu array lớn. Cùng nguyên nhân, khi xoá phần tử pointer khỏi slice, phần đuôi vẫn giữ tham chiếu tới object cũ nếu không được xoá tường minh.

`slices.Delete` và `slices.Compact` (Go 1.22) ghi zero value vào phần đuôi thừa, nên object bị bỏ được GC:

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	s := []int{0, 1, 2, 3, 4}
	out := slices.Delete(s, 1, 3) // xoá phần tử ở [1, 3)
	fmt.Println(out)              // [0 3 4]
	fmt.Println(s)                // [0 3 4 0 0]: phần đuôi đã được ghi zero
}
```

Lưu ý `s` vẫn có `len` 5 và đã bị dịch chuyển nội dung. Vì vậy luôn viết `s = slices.Delete(s, i, j)`, và không dùng bản gốc sau khi gọi.

## 8. Các thao tác thường dùng

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	s := []int{3, 1, 2}
	slices.Sort(s)
	idx, found := slices.BinarySearch(s, 2) // yêu cầu s đã sort
	fmt.Println(s, idx, found)                             // [1 2 3] 1 true
	fmt.Println(slices.Index(s, 3), slices.Contains(s, 9)) // 2 false
	s = slices.Insert(s, 1, 7, 8)
	fmt.Println(s)             // [1 7 8 2 3]
	s = slices.Delete(s, 1, 3) // [1 2 3]
	slices.Reverse(s)
	fmt.Println(s, slices.Max(s), slices.Min(s)) // [3 2 1] 3 1

	// stack: push bằng append, pop bằng cắt đuôi
	stack := []int{}
	stack = append(stack, 1, 2)
	top := stack[len(stack)-1]
	stack = stack[:len(stack)-1]
	fmt.Println(top, stack) // 2 [1]

	// filter tại chỗ, không cấp phát: ghi đè lên chính backing array
	nums := []int{1, 2, 3, 4, 5}
	even := nums[:0] // len 0, cùng backing array với nums
	for _, n := range nums {
		if n%2 == 0 {
			even = append(even, n)
		}
	}
	fmt.Println(even, nums) // [2 4] [2 4 3 4 5]: nums bị đè, chỉ dùng even

	// ma trận: mỗi hàng là một slice riêng
	grid := make([][]int, 2)
	for i := range grid {
		grid[i] = make([]int, 3)
	}
	grid[1][2] = 5
	fmt.Println(grid) // [[0 0 0] [0 0 5]]
}
```

Ví dụ filter là mẫu hữu ích nhưng dễ dùng sai. Vì `even` và `nums` chung backing array, sau vòng lặp `nums` có nội dung lộn xộn. Sau vòng lặp, chỉ dùng `even`, không dùng `nums`. Nếu cần giữ dữ liệu gốc, hãy `slices.Clone` trước khi lọc.

Queue có thể làm bằng `q = q[1:]` và `append` vào đuôi. Cách này chạy đúng, nhưng phần đầu của backing array không được thu hồi cho đến khi một `append` phải cấp array mới. Với queue dài hạn, ring buffer dùng bộ nhớ ổn định hơn.

## 9. nil slice và slice rỗng

```go
package main

import (
	"encoding/json"
	"fmt"
)

func main() {
	var a []int
	b := []int{}
	fmt.Println(a == nil, b == nil, len(a) == len(b)) // true false true
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	fmt.Println(string(ja), string(jb)) // null []
}
```

Hai giá trị khác nhau về bộ nhớ: `a` không có backing array, còn `b` trỏ tới một array có độ dài 0. Hầu hết code không phân biệt chúng, vì `len`, `range` và `append` đều hoạt động giống nhau. Khác biệt lộ ra ở chỗ **so sánh với nil** và **encoding JSON**.

Kiểm tra rỗng bằng `len(s) == 0`, không bằng `s == nil`. API trả JSON thì khởi tạo `[]T{}` để client nhận `[]` thay vì `null`. Slice chỉ so sánh được với `nil`. Muốn so nội dung hai slice thì dùng `slices.Equal`.

## 10. Câu hỏi phỏng vấn

> [!question]- Slice gồm những gì? Truyền vào hàm thì copy cái gì?
> Pointer, len, cap, tổng cộng 24 byte trên 64-bit. Khi truyền vào hàm, chỉ header được copy. Phần tử nằm trong backing array và không được copy.

> [!question]- Vì sao hàm sửa `s[0]` caller thấy, còn `append` thì không (trừ khi có chỗ trống)?
> Sửa phần tử đi qua pointer chung, nên mọi header trỏ vào cùng array đều thấy. `append` làm thay đổi `len`, và khi hết chỗ còn đổi cả `ptr`, nhưng những thay đổi đó chỉ nằm trên bản copy header của hàm. Caller giữ header cũ.

> [!question]- Làm sao tránh một hàm vô tình ghi đè dữ liệu khi append?
> Truyền `s[:len(s):len(s)]` để ép `append` phải cấp array mới, hoặc truyền `slices.Clone(s)` để hàm có bản sao hoàn toàn độc lập.

> [!question]- Slice có thread-safe không?
> Không. Nhiều goroutine cùng `append` vào một biến slice là data race, có thể mất phần tử hoặc làm hỏng header. Ghi vào **các chỉ số khác nhau** của slice đã cấp đủ độ dài thì không có data race, vì mỗi goroutine ghi vào ô nhớ riêng. Vẫn cần `sync.WaitGroup` để đảm bảo đọc sau khi ghi xong.

## Tham khảo

- [Blog: Go Slices: usage and internals](https://go.dev/blog/slices-intro)
- [Blog: Arrays, slices: the mechanics of append](https://go.dev/blog/slices)
- [Package slices](https://pkg.go.dev/slices)
- [Go 1.25 Release Notes](https://go.dev/doc/go1.25)

**Bài trước:** [Hàm và closure](04-functions-closures.md) · **Bài tiếp:** [Map, string, rune, byte](06-maps-strings.md)
