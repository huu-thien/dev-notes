---
title: "Go: array và slice (len, cap, backing array)"
status: done
---

# Go: array và slice (len, cap, backing array)

> [!summary] Tóm tắt 30 giây
> - **Array** `[N]T`: độ dài cố định, là một phần của kiểu, gán là copy toàn bộ.
> - **Slice** `[]T`: "cửa sổ" nhìn vào một array, gồm **(con trỏ, len, cap)**.
> - `append` còn chỗ (`len < cap`) thì **ghi vào array cũ**; hết chỗ thì cấp array mới và copy.
> - Cắt slice **không copy**: nhiều slice có thể đè lên dữ liệu của nhau.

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
	auto := [...]string{"a", "b"} // compiler đếm
	sparse := [5]int{1: 10, 4: 40}
	fmt.Println(arr, len(auto), sparse) // [1 2 3] 2 [0 10 0 0 40]

	b := arr // COPY cả mảng
	b[0] = 99
	fmt.Println(arr[0], b[0]) // 1 99
	fmt.Println(arr == [3]int{1, 2, 3}) // true
	fmt.Printf("%T\n", arr)             // [3]int
}
```

`[3]int` và `[4]int` là hai kiểu khác nhau. Array ít dùng trực tiếp; gặp trong hash (`[32]byte`), làm key của map, buffer cố định. Truy cập ngoài phạm vi với chỉ số hằng là lỗi biên dịch, chỉ số biến thì panic.

## 2. Cấu trúc của slice

```go
// Khái niệm (runtime), không phải code bạn viết
type sliceHeader struct {
	ptr *T  // phần tử đầu tiên của cửa sổ
	len int // số phần tử đang thấy
	cap int // số phần tử từ ptr tới cuối array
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

```go
package main

import "fmt"

func main() {
	arr := [5]int{10, 20, 30, 40, 50}
	s := arr[1:3]
	fmt.Println(s, len(s), cap(s)) // [20 30] 2 4

	s[0] = 21
	fmt.Println(arr) // [10 21 30 40 50]

	wider := s[:cap(s)] // cắt lại tới cap: thấy phần "ẩn"
	fmt.Println(wider)  // [21 30 40 50]
}
```

`len` là giới hạn khi đọc/ghi theo chỉ số (`s[2]` ở trên sẽ panic), `cap` là giới hạn khi cắt lại và khi `append` không cần cấp phát.

| | Array | Slice | JS `Array` | C# `List<T>` |
|---|---|---|---|---|
| Độ dài | Cố định | Co giãn | Co giãn | Co giãn |
| Gán | Copy | Dùng chung dữ liệu | Tham chiếu | Tham chiếu |
| Thêm phần tử | Không | `s = append(s, x)` | `push` | `Add` |
| Cắt | | Không copy | `slice()` **copy** | `GetRange` copy, `AsSpan` không copy |

Khác `List<T>`: độ dài nằm trong header được copy, không nằm trong object dùng chung. Slice Go gần với `Span<T>`/`ArraySegment<T>` cộng khả năng tự giãn.

## 3. Tạo slice

```go
package main

import "fmt"

func main() {
	lit := []int{1, 2, 3}
	zeroed := make([]int, 3)     // len 3, cap 3, toàn 0
	reserved := make([]int, 0, 10) // len 0, cap 10
	var nilSlice []int
	fmt.Println(lit, zeroed, reserved, nilSlice) // [1 2 3] [0 0 0] [] []

	// ❌ bẫy: make([]T, n) rồi append
	bad := make([]int, 3)
	bad = append(bad, 1)
	fmt.Println(bad) // [0 0 0 1]

	// ✅
	good := make([]int, 0, 3)
	good = append(good, 1)
	fmt.Println(good) // [1]
}
```

Biết trước số phần tử thì cấp `cap` sẵn để tránh cấp phát lại nhiều lần.

## 4. append và tăng capacity

```mermaid
flowchart TD
    A["append(s, x)"] --> B{"len < cap?"}
    B -->|có| C["ghi x vào array cũ<br/>trả header mới len+1"]
    B -->|không| D["cấp array lớn hơn<br/>copy phần tử cũ<br/>ghi x"]
    D --> E["trả header trỏ array MỚI"]
```

```go
package main

import "fmt"

func main() {
	var s []int
	last := -1
	for range 10 {
		s = append(s, 0)
		if cap(s) != last {
			last = cap(s)
			fmt.Print(len(s), "->", last, "  ")
		}
	}
	fmt.Println() // 1->4  5->8  9->16
}
```

> [!warning] Đừng phụ thuộc con số cap
> Thuật toán hiện tại: nhân đôi khi còn nhỏ, chuyển dần sang khoảng 1,25 lần khi vượt 256 phần tử, rồi làm tròn theo size class của allocator; compiler còn có thể cho buffer ban đầu trên stack (kết quả `4` ở trên là một ví dụ). Spec chỉ hứa cap đủ chứa. Con số thay đổi giữa các phiên bản và kiểu phần tử.

`append` **luôn phải nhận lại kết quả**: `s = append(s, x)`. Append nhiều phần tử hoặc nối slice: `append(a, 1, 2)`, `append(a, b...)`, `append([]byte("go "), "lang"...)`.

Nhờ tăng theo cấp số, `append` có chi phí **amortized O(1)**.

## 5. Bẫy chia sẻ backing array

### Bẫy 1: append ghi đè dữ liệu của slice khác

```go
package main

import "fmt"

func main() {
	a := []int{1, 2, 3, 4}
	b := a[:2] // len 2, cap 4
	b = append(b, 99)
	fmt.Println(a) // [1 2 99 4]
	fmt.Println(b) // [1 2 99]
}
```

### Bẫy 2: hai append từ cùng một gốc

```go
package main

import "fmt"

func main() {
	base := make([]string, 0, 4)
	base = append(base, "api")
	users := append(base, "users")
	posts := append(base, "posts")
	fmt.Println(users) // [api posts]
	fmt.Println(posts) // [api posts]
}
```

`users` và `posts` cùng ghi vào ô số 1 của một array.

### Bẫy 3: lúc chung, lúc không

```go
package main

import "fmt"

func addAndModify(s []int) {
	s = append(s, 0)
	s[0] = -1
}

func main() {
	full := []int{1, 2, 3} // len == cap: append cấp array mới
	addAndModify(full)
	fmt.Println(full) // [1 2 3]

	spare := make([]int, 3, 10) // còn chỗ: vẫn chung array
	addAndModify(spare)
	fmt.Println(spare) // [-1 0 0]
}
```

Hành vi phụ thuộc `cap` lúc chạy, nên bug dạng này thường chỉ xuất hiện với một số kích thước dữ liệu.

## 6. Full slice expression, copy, Clone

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

	// copy: chép min(len(dst), len(src)) phần tử, trả số đã chép
	dst := make([]int, 2)
	n := copy(dst, a)
	fmt.Println(n, dst) // 2 [1 2]

	var empty []int
	fmt.Println(copy(empty, a)) // 0

	c := slices.Clone(a[1:3]) // bản sao độc lập
	c[0] = 100
	fmt.Println(a, c) // [1 2 3 4] [100 3]
}
```

| Nhu cầu | Dùng |
|---|---|
| Bản sao độc lập | `slices.Clone(s)` |
| Cho người khác xem nhưng không cho `append` đè | `s[i:j:j]` hoặc `slices.Clip(s)` |
| Chép vào buffer có sẵn | `copy(dst, src)` |

`Clone` là **shallow**: phần tử là con trỏ/slice/map thì vẫn dùng chung.

## 7. Giữ bộ nhớ ngoài ý muốn

GC giữ **cả array** nếu còn bất kỳ slice nào trỏ vào.

```go
// ❌ đọc file 100 MB, giữ lại 10 byte đầu → 100 MB không được giải phóng
header := data[:10]

// ✅
header := slices.Clone(data[:10])
```

Tương tự khi xoá phần tử con trỏ: phần đuôi vẫn tham chiếu object. `slices.Delete`, `slices.Compact` từ Go 1.22 tự ghi zero vào phần đuôi thừa.

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	s := []int{0, 1, 2, 3, 4}
	out := slices.Delete(s, 1, 3) // xoá [1,3)
	fmt.Println(out)              // [0 3 4]
	fmt.Println(s)                // [0 3 4 0 0]
}
```

Luôn viết `s = slices.Delete(s, i, j)`: slice cũ giữ độ dài cũ và nội dung đã bị dịch.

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
	idx, found := slices.BinarySearch(s, 2)
	fmt.Println(s, idx, found)                             // [1 2 3] 1 true
	fmt.Println(slices.Index(s, 3), slices.Contains(s, 9)) // 2 false
	s = slices.Insert(s, 1, 7, 8)
	fmt.Println(s)             // [1 7 8 2 3]
	s = slices.Delete(s, 1, 3) // [1 2 3]
	slices.Reverse(s)
	fmt.Println(s, slices.Max(s), slices.Min(s)) // [3 2 1] 3 1

	// stack
	stack := []int{}
	stack = append(stack, 1, 2)
	top := stack[len(stack)-1]
	stack = stack[:len(stack)-1]
	fmt.Println(top, stack) // 2 [1]

	// filter tại chỗ, không cấp phát
	nums := []int{1, 2, 3, 4, 5}
	even := nums[:0]
	for _, n := range nums {
		if n%2 == 0 {
			even = append(even, n)
		}
	}
	fmt.Println(even, nums) // [2 4] [2 4 3 4 5]

	// ma trận: mỗi hàng là một slice riêng
	grid := make([][]int, 2)
	for i := range grid {
		grid[i] = make([]int, 3)
	}
	grid[1][2] = 5
	fmt.Println(grid) // [[0 0 0] [0 0 5]]
}
```

Queue bằng `q = q[1:]` chạy được nhưng array cũ chỉ được thu hồi khi `append` cấp array mới; queue dài hạn lớn nên dùng ring buffer.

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

Kiểm tra rỗng bằng `len(s) == 0`, không bằng `s == nil`. API trả JSON thì khởi tạo `[]T{}` để client nhận `[]`. Slice chỉ so sánh được với `nil`; so nội dung bằng `slices.Equal`.

## 10. Câu hỏi phỏng vấn

> [!question]- Slice gồm những gì? Truyền vào hàm thì copy cái gì?
> Con trỏ, len, cap (24 byte trên 64-bit). Copy header, không copy phần tử.

> [!question]- Vì sao hàm sửa `s[0]` caller thấy, còn `append` thì không?
> Sửa phần tử đi qua con trỏ chung. `append` đổi `len` (và có thể `ptr`) trên bản copy header của hàm.

> [!question]- Làm sao tránh một hàm vô tình ghi đè dữ liệu khi append?
> Truyền `s[:len(s):len(s)]` hoặc `slices.Clone(s)`.

> [!question]- Slice có thread-safe không?
> Không. Nhiều goroutine `append` vào cùng biến slice là data race, mất phần tử. Ghi vào **các chỉ số khác nhau** của slice đã cấp đủ độ dài thì an toàn.

## Tham khảo

- [Blog: Go Slices: usage and internals](https://go.dev/blog/slices-intro)
- [Blog: Arrays, slices: the mechanics of append](https://go.dev/blog/slices)
- [Package slices](https://pkg.go.dev/slices)

**Bài trước:** [Hàm và closure](04-functions-closures.md) · **Bài tiếp:** [Map, string, rune, byte](06-maps-strings.md)
